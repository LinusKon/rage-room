import {DataArrayTexture,ImageLoader,LinearFilter,LinearMipmapLinearFilter,RepeatWrapping} from 'three';
import stock from '../../content/christmas/stock.webp?url';

// Separate repeating layers, not an atlas: a long, nearly edge-on footprint
// can never pick up the neighbouring material, even at the coarsest mip.
export const stockRolls={value:null};
export async function loadStock(){
  if(stockRolls.value)return;
  const image=await new ImageLoader().loadAsync(stock);
  await image.decode();
  const canvas=document.createElement('canvas');
  canvas.width=image.width;canvas.height=image.height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0);
  const {data}=ctx.getImageData(0,0,image.width,image.height);
  const map=new DataArrayTexture(new Uint8Array(data.buffer),image.width,image.width,4);
  map.wrapS=map.wrapT=RepeatWrapping;
  map.minFilter=LinearMipmapLinearFilter;map.magFilter=LinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  stockRolls.value=map;
}

// One read on *both* sides of the saw. The end turns the same sheet around
// the heart used by splinterFace. Never take derivatives of the face choice
// or of a piece ID; the rest footprint is continuous across the cut.
const timber=`
  {
    float axis=grainAxis(code);
    vec3 v=axis==1.?restPoint.yxz:axis==2.?restPoint.zyx:restPoint;
    vec3 crossSection=abs(cross(dx,dy));
    float end=axis==1.?crossSection.y:axis==2.?crossSection.z:crossSection.x;
    vec2 boardMetres=vec2(v.x,v.y+v.z+.013*v.x);
    if(end>.91*length(crossSection))boardMetres=vec2(v.y-v.z,length(v.yz-vec2(.19,.09)));
    #ifdef PARQUET
      boardMetres+=fract(floor(partNumber+.5)*vec2(.2749,.1493));
    #endif
    #ifdef LOFT
      float species=0.; // ribbon walnut
    #else
      float species=1.; // straight, ring-porous oak
    #endif
    float footprint=float(textureSize(stockRolls,0).x)*max(length(dx),length(dy));
    sawn=textureLod(stockRolls,vec3(boardMetres,species),log2(max(1.,footprint))).rgb-.5;
    // The varnish parts along the fibres. Without this the lip of a dent
    // is a chain of mesh edges, however finely the stock was refined.
    torn=exterior;
    if(exterior>.01&&exterior<.99)torn+=1.6*sawn.g+.95*sawn.r;
    if(torn<.5)drawn=textureLod(stockRolls,vec3(vec2(v.x,v.y+v.z+.013*v.x)*vec2(1.35,4.7),species),
      log2(max(1.,footprint*3.6))).rgb-.5;
  }
`;

// W3: pulled bundles over dark splits. The finish is gone, so there is no
// sheen, oil or stain here: only dry, pale fibre, a little darker where the
// ends of the cells face the light. Below zero the slit itself is in shade.
const fresh=`
            float cells=1.-smoothstep(.0009,.0034,pixel), run=1.-.94*end;
            float bundle=mix(drawn.b,.62*pulp(v.yz*vec2(263.,241.))-.31,.76*end);
            float fibre=mix(.62*drawn.g+.46*drawn.r,(pulp(v.yz*1190.)-.5)*.72*cells,.76*end);
            // Layers let go at different depths. Their open edges are contour
            // lines of one slow field along the grain: long, wandering, wide
            // where two layers part at a shallow angle, and never parallel.
            float sheaf=sawn.b+.21*fibre;
            float lip=smoothstep(-.012,.075,sheaf);
            float gap=1.-smoothstep(.004,.041,abs(sheaf+.012));
            gap=max(gap,.62*(1.-smoothstep(.008,.052,abs(drawn.b+.13+.24*fibre))));
            gap=run*max(gap,smoothstep(.13,.34,-bundle-.42*fibre));
            float recess=clamp(-exterior,0.,1.);
            vec3 straw=mix(vec3(.57,.342,.148),vec3(1.12,.825,.462),clamp(.57+.72*bundle+.88*fibre,0.,1.));
            #ifdef LOFT
              // Walnut heart runs through the paler wood in broad brown bands.
              straw*=mix(vec3(.92,.86,.79),vec3(.62,.47,.36),smoothstep(-.04,.27,sawn.r+.3*sawn.b));
            #endif
            straw*=mix(vec3(1.),vec3(.86,.77,.67),end)*(.9+.17*lip*run);
            straw*=1.-.72*gap;
            diffuseColor.rgb=straw*mix(vec3(1.),vec3(.17,.105,.066),recess);
            #ifdef USE_COLOR
              // The tint is the stain on the board, not the fibre below it.
              diffuseColor.rgb/=max(vColor.rgb,vec3(.03));
            #endif
            cutHeight=(.46*fibre+.34*bundle-.42*gap+.38*lip*run)*(1.-.62*recess);`;

// Use the native tangent-plane gradient and the same *post-gradient* mask
// for the skin. The clear coat doesn't continue across a split or a spray.
const veneer=`
    #ifdef USE_MAP
      float open=1.-.68*smoothstep(.49,.81,luminanceOf(albedo));
    #else
      float open=.36;
    #endif
    float axis=grainAxis(code);
    float end=axis==1.?face.y:axis==2.?face.z:face.x;
    float pore=1.-smoothstep(-.32,-.1,sawn.g+.23*sawn.r);
    float edge=1.-abs(dot(n,normalize(view)));
    float buff=face.y*(1.-smoothstep(.39,.66,baseFinish));
    // A curl changes from light to dark as the viewer crosses it. Pores
    // stay open under the varnish; the polished flats carry the window.
    // The finer pitch resolves narrow vessels. Keep their colour contrast
    // but shallow their relief so polished tops don't sparkle in motion.
    height=open*(.00032*sawn.g+.00013*sawn.r-.00006*pore);
    tone+=open*(.84*sawn.r+.20*sawn.g-.135*pore+(.25-.82*edge)*sawn.b);
    height*=1.-.74*buff;
    polish=open*((.14*sawn.g-.078*pore)*(1.-.49*buff)-.092*sawn.b+.04-.061*end)+.044*buff;
`;

const stone=`
    vec2 plane=face.y>.7?restPoint.xz:vec2(restPoint.x-restPoint.z,restPoint.y);
    float footprint=pixel*float(textureSize(stockRolls,0).x);
    if(baseFinish>.8){
      // Same registration on the courses above and below the dado. Keep
      // the scuff just over the skirting, not on the loft's ceiling.
      float chalk=textureLod(stockRolls,vec3(plane,2.),log2(max(1.,footprint))).r-.5;
      float cloud=textureLod(stockRolls,vec3(mat2(.38,.23,-.23,.38)*plane,2.),log2(max(1.,footprint*.4442))).r-.5;
      float wash=pulp(plane*vec2(3.8,8.6))-.5;
      float pit=detail*(1.-smoothstep(-.41,-.24,chalk));
      float rub=(1.-smoothstep(.10,.27+.13*wash,restPoint.y))*smoothstep(.16,.46,cloud+.34*wash);
      height=.0012*wash+.00061*chalk+.00049*cloud-.00014*pit;
      tone+=.079*wash+.36*chalk+.175*cloud-.11*pit-.095*rub;
      polish=.14*chalk-.12*cloud-.09*pit+.13*rub;
      #ifdef LIME_COAT
        vec2 sweep=mat2(.83,.557,-.557,.83)*plane;
        float slurry=pulp(sweep*vec2(2.1,3.7)+.13*wash)-.5;
        float lip=pulp(sweep*vec2(3.7,28.)+slurry*1.6)-.5;
        float lime=smoothstep(.12,.39,slurry+.32*wash);
        height+=.0019*slurry+.00068*lip;
        tone+=.124*slurry+.076*lip-.041*lime;
        albedo*=mix(vec3(1.),vec3(1.045,1.009,.962),lime*outside*(1.-wear)*(1.-paintCover));
        polish+=.083*lip-.058*lime;
      #endif
    }else{
      // Subsurface inclusions under the existing breccia. Cross the beds
      // at different pitches so a vein never stamps a grid across the slab.
      vec2 bed=textureLod(stockRolls,vec3(plane*1.77778,2.),log2(max(1.,footprint*1.77778))).gb-.5;
      float slip=textureLod(stockRolls,vec3(mat2(.81,.52,-.52,.81)*plane,2.),log2(max(1.,footprint*.9625))).g-.5;
      float porous=smoothstep(.3,.69,baseFinish);
      float body=smoothstep(.18,.26,baseFinish);
      float fleck=bed.x+.62*slip;
      height=.00014*slip+.00012*bed.x+.00018*porous*bed.y;
      tone+=(.069+.25*body)*fleck+.27*porous*bed.y;
      polish=.72*(finish-baseFinish)*(1.-porous)+(.072+.155*body)*fleck+.09*porous*bed.y;
    }
`;

const fabric=`
    // The warp lives on the drape, not in world space. On the seat roll
    // the pressed pile reverses, while the gold cord and dye remain legible.
    vec2 cloth=restPoint.xz+restPoint.y*vec2(.673,-.849);
    float pile=smoothstep(.48,.62,baseFinish)*(1.-smoothstep(.73,.84,baseFinish));
    vec2 pitch=mix(vec2(3.694,3.686),vec2(3.518,3.656),pile);
    vec3 nap=texture(stockRolls,vec3(cloth*pitch,3.)).rgb-.5;
    float yarn=mix(nap.b,nap.r,pile);
    float lay=nap.g*pile;
    height=.00032*yarn+.00055*lay;
    tone+=.66*yarn+.31*lay;
    polish=.104*yarn+.18*lay;
    pileReturn=(.22+pile*(.51-.88*nap.g+.39*yarn))*outside*(1.-wear)*(1.-paintCover);
`;

// A needle card has air between the blades and a waxy, partly transmitting
// skin. It is still *wood* for fracture, but has no oak veneer. Reject air
// before evaluating scars. The diffuse solid angle of a bay through the
// spray replaces two LTC polygon integrations per visible blade and bay.
function evergreen(shader){
  const f=shader.fragmentShader,lamps=f.indexOf('if(any(greaterThan(passage,vec4(.003)))){');
  const end=f.indexOf('#pragma unroll_loop_start',lamps);
  if(lamps<0||end<0)throw Error('Missing aperture light');
  shader.fragmentShader=(f.slice(0,lamps)+`
    for(int k=0;k<4;k++){
      if(passage[k]<=.003)continue;
      RectAreaLight bay=rectAreaLights[k];
      vec3 d=bay.position-geometryPosition;
      vec3 area=4.*cross(bay.halfWidth,bay.halfHeight);
      float r2=dot(d,d);
      float facing=dot(geometryNormal,d);
      float green=smoothstep(.0,.055,material.diffuseColor.g-material.diffuseColor.r);
      float through=(.09+.19*green)*(1.-paintCover);
      float flux=max(0.,dot(area,d))*(max(facing,0.)+through*max(-facing,0.));
      reflectedLight.directDiffuse+=bay.color*passage[k]*material.diffuseColor*flux/
        ((PI*r2+length(area))*(r2+.04));
    }
    `+f.slice(end))
    .replace('#include <alphatest_fragment>','')
    .replace('#include <map_fragment>','#include <map_fragment>\n#include <alphatest_fragment>')
    .replace('#if defined(CITRUS) || defined(OPEN_CRUMB) || defined(SOFT_WEAVE)',
             '#if defined(EVERGREEN) || defined(CITRUS) || defined(OPEN_CRUMB) || defined(SOFT_WEAVE)');
}

export function bindStock(shader){
  const d=shader.defines;
  if(d.EVERGREEN)return evergreen(shader);
  if(!d.STOCK_KIND||d.LOOP_PILE||d.FIRED_GLAZE||d.WAX_LEAF||d.CITRUS||d.OPEN_CRUMB||d.BARK||
    d.PLANTER||d.POTTING_SOIL||d.TERRAZZO||d.CELADON||d.CAST_IRON||d.TURNED_RING)return;
  // Resolve the world's palette, not a hardcoded substrate ID. Substitute
  // only that branch, once at compile time; other shaders keep their own
  // finishGrain lookup and don't acquire a sampler or a program variant.
  const f=shader.fragmentShader;
  const id=`=${Number(d.STOCK_KIND)}.;`;
  const wood=f.includes('const float MAT_WOOD'+id);
  const ceramic=f.includes('const float MAT_CERAMIC'+id);
  if(!wood&&!ceramic&&!f.includes('const float MAT_FABRIC'+id))return;
  shader.uniforms.stockRolls=stockRolls;
  const header='uniform highp sampler2DArray stockRolls;\n';
  if(d.SOFT_WEAVE){
    // Leave the original fold, quilt, seam and yarn model in charge. Only
    // replace the generic wood-tooth lookup the cloth used for brushed nap.
    const nap='vec3 nap=textureLod(finishGrain,uv*vec2(2.7,3.8),max(0.,log2(pixel*2640.))).rgb-vec3(.47,.51,.51);';
    if(!f.includes(nap))throw Error('Missing native cloth finish');
    shader.fragmentShader=header+f.replace(nap,`vec3 nap=texture(stockRolls,vec3(uv*vec2(3.694,3.686),3.)).grb-.5;`)
      .replace('nap=.35*fibreNap;', 'nap=.46*fibreNap*exterior*(1.-paintCover);');
    return;
  }
  const first=f.indexOf('if(kind==MAT_PLASTIC||kind==MAT_PAPER||kind==MAT_GLASS||kind==MAT_SCREEN){');
  const last=f.indexOf('vec3 sx=-dFdx(view),sy=-dFdy(view);',first);
  if(first<0||last<0)throw Error('Missing native stock finish');
  const body=f.slice(0,first)+(wood?veneer:ceramic?stone:fabric)+'\n  #endif\n'+f.slice(last);
  if(wood){
    const rest='float surface=mod(code,16.),cutHeight=0.,wear=0.;\n        vec3 dx=dFdx(restPoint),dy=dFdy(restPoint);';
    if(!body.includes(rest))throw Error('Missing timber rest coordinates');
    const cut='if(exterior<.5){\n          #ifdef STOCK_KIND',
      face='splinterFace(v,end,1.-smoothstep(.003,.012,pixel),1.-smoothstep(.001,.004,pixel),diffuseColor.rgb,cutHeight);',
      lit='normal=normalize(normal+vec3(relief,0.)*wear);';
    for(const line of [cut,face,lit])if(body.split(line).length!==2)throw Error('Missing timber section');
    shader.fragmentShader='#define RAW_TIMBER\n'+header+'vec3 sawn=vec3(0.),drawn=vec3(0.);float torn=1.;\n'+body
      .replace(rest,rest+timber)
      .replace(cut,cut.replace('exterior','torn'))
      .replace(face,fresh)
      // Splinters break in facets. Vertex normals across one torn end would
      // melt all of its tongues into wax.
      .replace(lit,`${lit}
        vec3 facet=cross(dFdx(vViewPosition),dFdy(vViewPosition));
        if(torn<.5)normal=normalize(normal+.8*facet*(sign(dot(facet,normal))*inversesqrt(max(dot(facet,facet),1.e-20))));`)
      .replace('float lane=radius*399.+.31*sin(v.x*29.);','')
      .replace('float strand=pulp(vec2(v.x*19.,lane));','float strand=clamp(.5-1.33*sawn.g-.36*sawn.r,0.,1.);')
      .replace('float thread=(pulp(vec2(v.x*52.,lane*3.3))-.5)*fine*(1.-end);','float thread=sawn.r*fine*(1.-end);');
  }else if(ceramic){
    shader.fragmentShader=header+body;
  }else{
    shader.fragmentShader=header+'float pileReturn=.18;\n'+body
      .replace('if(kind==MAT_FABRIC)return;','')
      .replace('float nap=.18;', 'float nap=pileReturn;');
  }
}
