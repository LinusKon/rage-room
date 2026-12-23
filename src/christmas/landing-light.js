import {createRng} from '../util/rng.js';
import {swatch} from './craft.js';
import {stockRolls} from './stock.js';

// Object metres throughout. Varnish turns with the leaf and the handrail.
// A tread folds over the lip onto the riser; don't stamp square joints from
// the scan on top of the geometry or cut grooves through polished aggregate.
const surface=`
  float tooth,mottle,grit;
  {
    float height,tone,polish;
    #ifdef ENTRY_LEAF
      // The board UV already turns at each mitre. Undo the print scale,
      // keeping the original grain and paint on the panel underneath.
      vec3 oak=texture(stockRolls,vec3(vMapUv*vec2(2.174,2.564),1.)).rgb-.5;
      tooth=oak.g;
      mottle=oak.b;
      grit=.62*oak.r+.38*oak.g;
      height=.00018*fibre+.00036*tooth+.00012*grit;
      tone=.38*grit-.13*mottle;
      polish=.27*fibre+.17*tooth-.103*mottle;
    #else
      if(landingRail){
        vec2 rail=mat2(.854,.521,-.521,.854)*leafPoint.xy;
        vec3 oak=texture(stockRolls,vec3(rail.x,rail.y+leafPoint.z,1.)).rgb-.5;
        tooth=oak.g;
        mottle=oak.b;
        grit=.59*oak.r+.41*tooth;
        height=.00036*tooth+.00014*grit;
        tone=.56*grit+.16*mottle;
        polish=.046+.21*grit-.081*mottle;
      }else if(landingStep){
        vec2 tread=vec2(leafPoint.z,leafPoint.x-leafPoint.y);
        vec3 bed=texture(stockRolls,vec3(tread*1.18519,2.)).rgb-.5;
        tooth=bed.b;
        mottle=bed.r;
        grit=tooth+.23*mottle;
        float chip=smoothstep(.055,.33,abs(tooth));
        height=.000127*tooth+.00022*mottle;
        tone=.94*tooth+.15*mottle;
        polish=.034+.112*chip+.065*tooth-.084*mottle;
      }else{
        vec3 u=dFdx(leafPoint),v=dFdy(leafPoint);
        vec3 side=abs(cross(u,v));
        vec2 wall=side.y>.7*length(side)?leafPoint.xz:vec2(leafPoint.z-leafPoint.x,leafPoint.y);
        float pixel=max(length(u),length(v));
        // Metallic details keep their original fine swatch. Break up the
        // brushed return at a smaller scale than the neighbouring lime.
        float metal=landingBrass?1.:smoothstep(.21,.61,metalness);
        vec2 pitch=mix(vec2(1.),vec2(1.65,5.8),metal);
        float footprint=pixel*float(textureSize(stockRolls,0).x);
        vec3 skin=textureLod(stockRolls,vec3(wall*pitch,2.),log2(max(1.,footprint*pitch.y))).rgb-.5;
        tooth=mix(skin.r,skin.b,metal);
        mottle=textureLod(stockRolls,vec3(mat2(.39,.25,-.25,.39)*wall,2.),log2(max(1.,footprint*.46325))).r-.5;
        grit=.81*tooth+.38*mottle;
        height=mix(.00077,.000067,metal)*grit;
        tone=mix(.41,.19,metal)*grit;
        polish=.148*tooth-.095*mottle;
      }
    #endif
    vec3 tx=-dFdx(vViewPosition),ty=-dFdy(vViewPosition);
    vec3 a=cross(ty,normal),b=cross(normal,tx);
    float det=dot(tx,a);
    vec3 slope=(dFdx(height)*a+dFdy(height)*b)*(sign(det)/max(abs(det),1.e-10));
    normal=normalize(normal-slope*inversesqrt(1.+32.*dot(slope,slope)));
    diffuseColor.rgb*=1.+tone;
    roughnessFactor=clamp(roughnessFactor-polish,.16,1.);
  }
`;

// Keep the apartment's shadow map, exposure and film shoulder. The high landing
// is above the original light field; replace its flat hall return locally, not
// the lights in the scene (which would also recompile every breakable object).
const landing=`
 {
  vec3 p=roomPoint, N=worldN, V=geometryViewDir*mat3(viewMatrix);
  float stair=smoothstep(1.55,2.76,p.y);
  vec3 R=reflect(-V,N);
  vec3 glass=vec3(4.687,4.41,4.855);
  vec3 L=glass-p;
  float d2=dot(L,L);
  float cosLamp=max(0.,dot(N,L)*inversesqrt(d2+.004));
  // The broad opal diffuser is recessed between two projecting metal caps.
  // Near the right stop the casing intercepts part of its grazing beam.
  float pass=mix(1.,smoothstep(4.515,4.636,glass.x-L.x*.24/max(.24,-L.z)),smoothstep(5.1,5.15,p.z));
  float reach=smoothstep(4.32,4.53,p.x);
  float bulb=landingPower*pass*reach/(.098+d2);
  float side=1.-.41*L.y*L.y/(.025+d2);
  vec3 warm=vec3(1.,.522,.208);
  vec3 lamp=warm*(.76*bulb*side*(.18+.82*cosLamp));
  // The top and bottom plates screen the wall and the rear of the soffit.
  // Penumbra widens with height. The curved sides spill past the two cheeks.
  float h=abs(L.y);
  float shield=(1.-smoothstep(.105+.21*h,.153+.49*h,abs(L.z)))*
    smoothstep(.105,.222,h)*(1.-smoothstep(4.645,4.816,p.x));
  float cheek=1.-smoothstep(.115,.47,abs(L.z));
  float fan=(1.-smoothstep(.032,.136+.34*abs(L.z),h))*cheek;
  lamp*=(1.-.96*shield)*(1.+1.74*fan);
  // Blue skylight and its specular image both come from the return window.
  vec3 bay=vec3(8.12,3.,4.39)-p;
  float sky=max(0.,dot(N,bay)*inversesqrt(.01+dot(bay,bay)));
  vec3 night=vec3(.083,.147,.256)*(.54+.67*sky);
  float travel=max(0.,bay.x)/max(.065,R.x);
  vec2 pane=abs(R.zy*travel-bay.zy);
  float blur=.08+travel*material.roughness*material.roughness*.68;
  vec2 frame=1.-smoothstep(vec2(.92,1.)-blur,vec2(.92,1.)+blur,pane);
  float glint=frame.x*frame.y*smoothstep(.065,.28,R.x)/(1.+blur*blur);
  // View dependent, softened to the angular extent of the glass. Unlike a
  // baked streak the reflection follows both the moving bail and the eye.
  vec3 miss=L-R*max(0.,dot(L,R));
  float spread=.012+d2*pow2(material.roughness+.025);
  float opal=spread/(spread+dot(miss,miss));
  float fresnel=pow(1.-clamp(dot(V,N),0.,1.),5.);
  vec3 polish=mix(material.specularColor,vec3(1.),fresnel);
  vec3 spec=polish*(vec3(.42,.63,.96)*glint+warm*(3.3*bulb*opal*opal*cosLamp));
  float contact=1.;
  float under=0.;
  float z=abs(p.z-5.61);
  float dx=max(0.,p.x-4.51);
  float y=p.y-2.88;
  float aperture=1.-smoothstep(.43+.08*dx,.5+.31*dx,z);
  // The salon illuminates the reveal and the exposed portion of the stair
  // as the trailing edge clears it. The closed door leaks only at its foot.
  float openLight=smoothstep(.02,.9,landingOpen)*aperture/(1.+dx*dx*1.6);
  float crack=1.-smoothstep(.0,.13,landingOpen);
  vec3 salon=vec3(.48,.234,.091)*openLight*(.6+.4*max(0.,N.y-N.x));
  #ifdef ENTRY_LEAF
    vec2 q=leafPoint.zy-vec2(.481,0.);
    float edge=min(.481-abs(q.x),min(q.y,2.013-q.y));
    contact*=mix(.52+.48*smoothstep(.015,.089,edge),1.,landingOpen);
    float projection=max(0.,.04-leafPoint.x);
    vec2 offset=vec2(1.,-.36)*projection;
    float boss=length(q-vec2(0.,1.397)-offset);
    float spy=length(q-vec2(0.,1.625)-offset*.52);
    float bail=abs(length((q-vec2(.044+.043*landingKnock,1.32)-offset)*vec2(1.11,1.))-.071);
    float occluder=min(boss-.051,min(spy-.036,bail-.011));
    float handle=length(q-vec2(clamp(q.x,.319,.442),.966));
    float shadow=1.-smoothstep(-.008,.03,min(occluder,handle-.018));
    float tail=length((q-vec2(.121,1.27))*vec2(.67,1.));
    float umbra=1.-smoothstep(.021,.117,tail);
    contact*=1.-(.6*shadow+.27*umbra*landingPower)*step(.0,leafPoint.x)*(1.-landingOpen);
    // Cool fill reflected by the varnish, then warm bounce inside the flat.
    night+=vec3(.08,.086,.075);
    spec+=polish*warm*(.64*bulb*opal*max(0.,N.x));
    salon=vec3(.52,.32,.172)*(1.-reach)*(.82+.18*N.y);
    lamp*=smoothstep(-.01,.015,leafPoint.x);
  #else
    float ceiling=max(0.,4.9-p.y);
    float corner=min(abs(p.z-6.2),abs(p.z-3.14));
    float joint=min(mix(ceiling,dx,abs(N.y)),mix(corner,dx,abs(N.z)));
    contact*=.66+.34*smoothstep(.008,.21,joint);
    // Contact around the cast base, not a bright disc on top of the fixture.
    vec2 rim=abs(L.zy)-vec2(.153,.2);
    float mount=1.-smoothstep(.0,.044,max(rim.x,rim.y));
    contact*=1.-.8*mount*landingPower;
    spec*=1.-.89*shield*landingPower;
    // Soft image in the stippled limewash on the wall opposite the sign.
    if(p.z>6.17&&N.z<-.92){
      float sheen=clamp(dot(R,L)*inversesqrt(d2+.001),0.,1.);
      spec+=vec3(.16,.095,.048)*landingPower*pow(sheen,26.)*(.91+.56*grit);
    }
    if(landingRail){
      // Approximate the rounded palm of the rail in the plane normal to its
      // pitch. The length of the streak follows the half-vector along the run.
      vec3 H=V+L*inversesqrt(d2+.001);
      H*=inversesqrt(.001+dot(H,H));
      float crossGrain=H.z-(p.z-5.055)*19.+.15*tooth;
      float along=dot(H,vec3(.854,-.521,0.));
      float crown=exp2(-27.*crossGrain*crossGrain-7.*along*along);
      float shine=landingPower*max(0.,N.y)*(.88+.5*grit)/(.68+d2);
      spec+=vec3(1.,.59,.24)*shine*(.09+1.23*crown);
    }
    if(landingStep){
      // A dark bed under the lip, then a broken highlight along the nosing.
      float down=.18*fract((2.881-p.y)/.18);
      float bed=1.-smoothstep(.002,.028,abs(down-.047+.005*grit));
      float nose=1.-smoothstep(.0,.009,abs(down-.013+.004*grit));
      contact*=(.82-.38*bed+.19*nose)*(1.+.17*mottle);
      night*=vec3(.94,.83,.74);
    }
    if(landingBrass&&leafPoint.y>.02&&leafPoint.y<.11){
      // Vertical return of a bright window stile on the planished kick plate.
      float bar=(R.z*travel-bay.z-.68+.046*grit)/.235;
      float streak=exp2(-bar*bar)*glint;
      spec=spec*.47+polish*vec3(1.31,1.04,.63)*streak*(.88+.58*grit);
      lamp*=.38;
    }
    float toe=aperture*crack/(1.+dot(vec2(dx,y)*10.,vec2(dx,y)*10.));
    salon+=vec3(1.43,.53,.12)*toe;
    under=step(4.43,p.x)*(1.-step(4.506,p.x))*step(.004,y)*(1.-step(.015,y))*crack*aperture;
  #endif
  vec3 key=night+lamp+salon;
  float keep=mix(1.,.19,stair);
  reflectedLight.directDiffuse*=keep*contact;
  reflectedLight.directSpecular*=mix(1.,.48,stair);
  reflectedLight.indirectDiffuse=reflectedLight.indirectDiffuse*keep+material.diffuseColor*key*stair;
  reflectedLight.indirectSpecular+=stair*(spec+material.specularColor*key*.24);
  reflectedLight.indirectDiffuse*=contact;
  reflectedLight.indirectSpecular*=contact;
  totalEmissiveRadiance+=vec3(3.7,1.43,.36)*under;
 }
`;

// Use the actual part as the switch, including a restored part on Undo. No
// second animation clock and no shadow/halo left behind by a loose fixture.
export function landingLight(daylight){
  const rng=createRng(513),grain=swatch(192,192,()=>[0xffffff,.856+.284*(rng()-.5)]);
  let sconce;
  const landingOpen={value:0},landingKnock={value:0};
  const landingPower={get value(){return sconce?.loose?0:1}};
  // Capture the source hook per material: packed relief maps have a separate
  // Z plane. Only the uniforms vary between casts, not the program source.
  function wrap(material,stock,shade=material.onBeforeCompile){
    material.onBeforeCompile=shader=>{
      shade(shader);
      compile(shader,stock);
    };
  }
  function apply(material,stock){wrap(material,stock,daylight)}
  function compile(shader,stock){
    // VideoFrame uploads pre-expand normal_fragment_maps. This next anchor
    // survives both paths and leaves the native normal intact underneath.
    const relief='#include <clearcoat_normal_fragment_maps>';
    Object.assign(shader.uniforms,{landingOpen,landingKnock,landingPower,stockRolls,
      landingRail:{value:stock==='rail'},landingStep:{value:stock==='step'},landingBrass:{value:stock==='brass'}});
    shader.vertexShader='varying vec3 leafPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nleafPoint=position;');
    shader.fragmentShader=`uniform float landingPower,landingOpen,landingKnock;
      uniform bool landingRail,landingStep,landingBrass;
      uniform highp sampler2DArray stockRolls;
      varying vec3 leafPoint;
      `+shader.fragmentShader.replace('#include <aomap_fragment>',landing+'\n#include <aomap_fragment>')
        .replace(relief,relief+'\n'+surface);
    if(shader.defines.ENTRY_LEAF){
      // Retain the fine ridges of the oak but not its brown dye. This is the
      // same grain in the albedo, varnish normal and gloss, mip-filtered once.
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        float fibre=texture2D(map,vMapUv).r-.53;
        diffuseColor.rgb*=1.+1.26*fibre;
      `);
    }
  }
  function bindSconce(part){
    sconce=part;
    const m=part.base,power=m.emissiveIntensity;
    m.onBeforeRender=()=>{m.emissiveIntensity=power*landingPower.value};
  }
  function pose(open,knock){landingOpen.value=open;landingKnock.value=knock}
  return {wrap,apply,pose,bindSconce,grain};
}
