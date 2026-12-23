import * as T from 'three';

// Each piece has a little chart on its two long axes. The original part ID and
// rest coordinates survive batching, fracture, rigid motion and cloth draping.
// Only the two bytes per chart cell change over time (char, incandescent edge).
const width=256;
const profiles={
  // Seconds to catch at full exposure, seconds of fuel, flame height in metres.
  timber:[2.55,17,.46],parquet:[3.4,14,.32],paper:[.49,5.1,.35],cloth:[1.12,10,.53],
  wool:[1.29,11,.43],needles:[.92,12,1.36],resin:[1.08,18,.89],greens:[.52,7,.56],
  polymer:[3.7,10,.28],
};
function fuel(p){
  // The upper slab is fireproof. The volume and its wicks are downstairs.
  if(p.winter?.loft)return;
  const type=p.winter?.type;
  if(type==='bough')return 'needles';
  if(type==='trunk')return 'resin';
  if(type==='wire'||p.study==='tv'&&p.kind==='plastic'&&
    ['housing','bezel','circuit','backlight','lightGuide'].includes(p.role))return 'polymer';
  if(['swag','wreath','holly','cone'].includes(type))return 'greens';
  if(p.kind==='wood')return p.role==='tile'?'parquet':'timber';
  if(p.kind==='fabric')return p.role==='rug'||type==='stocking'?'wool':'cloth';
  if(p.kind==='paper'&&p.stockKind!=='bread')return 'paper';
}

const chartVertex=`
  int burnSlot=int(partId+.5);
  ivec2 lookup=ivec2((burnSlot%128)*2,burnSlot/128);
  vec4 frame=texelFetch(fuelCharts,lookup,0);
  vec4 limits=texelFetch(fuelCharts,lookup+ivec2(1,0),0);
  vec2 localUV=vec2(frame.z<0.?restPoint.z:restPoint.x,frame.w<0.?restPoint.z:restPoint.y);
  heatCoord=vec4((localUV-frame.xy)*abs(frame.zw)+limits.xy,limits.xy+.5);
  heatEnd=limits.xy+limits.zw-.5;
`;
const charLayer=`
  if(hasScars&&heatEnd.x>=heatCoord.z){
    vec2 burnt=texture2D(burnSheet,clamp(heatCoord.xy,heatCoord.zw,heatEnd)/vec2(textureSize(burnSheet,0))).rg;
    if(burnt.r>0.){
      vec2 fibre=restPoint.xz+restPoint.y*vec2(.49,1.05);
      float curl=pulp(fibre*17.)+.46*pulp(fibre*57.);
      float check=pulp(fibre*vec2(117.,53.)+.65*curl);
      float ash=smoothstep(.31,.84,burnt.r+.19*curl+.12*check);
      float scorch=smoothstep(.025,.42,burnt.r+.11*curl);
      // Mineral residue remains in patches on spent stock, not on the
      // active front. Both patterns stay fixed to the underlying fibres.
      float residue=ash*(1.-burnt.g)*smoothstep(.83,1.21,curl+.22*check);
      vec3 charcoal=vec3(.017,.014,.013)*(.75+.38*curl+.47*check)+vec3(.059,.053,.048)*residue;
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.35,.187,.084),scorch);
      diffuseColor.rgb=mix(diffuseColor.rgb,charcoal+diffuseColor.rgb*.071,ash);
      roughnessFactor=mix(roughnessFactor,.954,scorch);
      // Fresh edges radiate broadly; only broken fissures in the deeper
      // char still glow. Avoid an even net of orange across a whole panel.
      float edge=1.-smoothstep(.0,.135,abs(burnt.r+.19*curl-.64));
      float veins=1.-smoothstep(.0,.082,abs(check+.24*curl-.665));
      float coal=burnt.g*smoothstep(.22,.56,burnt.r)*smoothstep(.59,1.09,curl)
        *(.019+.27*edge+veins*veins*(.86+.58*edge));
      totalEmissiveRadiance=totalEmissiveRadiance*(1.-scorch)+vec3(1.,.063+.083*coal,.006)*coal;
    }
  }
`;

// Smoke rises from the moving fuel, spreads under the ceiling and leaves
// soot behind. Plaster receives a stain but is never a propagating fuel.
function deposits(){
  const w=32,h=64,exposure=new Float32Array(w*h),pixels=new Uint8Array(w*h);
  const map=new T.DataTexture(pixels,w,h,T.RedFormat);
  map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true;
  function develop(first=0,end=h){
    let dirty=false;
    for(let i=first*w;i<end*w;i++){
      const stain=Math.round(255*exposure[i]/(exposure[i]+.8));
      if(pixels[i]===stain)continue;
      pixels[i]=stain;dirty=true;
    }
    if(dirty)map.needsUpdate=true;
  }
  function settle(active,dt){
    if(!active.length)return;
    let first=h,end=0;
    for(const {at,flame,tree,chart} of active){
      const u=(at.x+3.5)*4-.5,v=(at.z+5.5)*4-.5;
      const x0=Math.max(0,Math.ceil(u-5)),x1=Math.min(w-1,u+5);
      const y0=Math.max(0,Math.ceil(v-5)),y1=Math.min(h-1,Math.floor(v+5));
      if(x1<x0||y1<y0)continue;
      first=Math.min(first,y0);end=Math.max(end,y1+1);
      const density=dt*flame*(tree?.004:.002)*Math.min(1,chart.du*chart.dv*38);
      for(let j=y0;j<=y1;j++){
        const column=1-(j-v)*(j-v)/25;
        for(let i=x0;i<=x1;i++){
          const f=column-(i-u)*(i-u)/25;
          if(f>0)exposure[j*w+i]+=density*f*f;
        }
      }
    }
    develop(first,end);
  }
  function restore(saved){
    if(saved)exposure.set(saved);else exposure.fill(0);
    develop();
  }
  return {map,settle,restore,snapshot:()=>exposure.slice()};
}
const depositLayer=`
  if(hasScars&&restPoint.y>.41){
    vec2 ceiling=(restPoint.xz+vec2(3.5,5.5))/vec2(8.,16.);
    float deposit=texture2D(smokeFilm,ceiling).r;
    if(deposit>.001){
      vec2 p=restPoint.xz+vec2(.24,.63)*restPoint.y;
      float roll=pulp(p*3.1)+.36*pulp(p*12.)+.17*pulp(p*54.)-.765;
      float rim=smoothstep(1.05,2.79,restPoint.y+.57*roll+.32*deposit);
      float dark=smoothstep(.052,.92,deposit*(rim+.19+.23*roll));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.051,.037,.032),dark);
      roughnessFactor=mix(roughnessFactor,.985,dark);
    }
  }
`;

export function scorchAtlas(parts,pieces){
  const charts=[],materials=new Set(),metadata=new Float32Array(width*Math.ceil((parts.length+1)/128)*4);
  const soot=deposits();
  let x=0,y=0,row=0,total=0;
  for(let slot=1;slot<=parts.length;slot++){
    const p=parts[slot-1],type=fuel(p);
    if(p.role==='wall'||p.role==='roof')pieces.get(slot).material.defines.COLLECT_SOOT=1;
    if(!type)continue;
    const {material,geometry}=pieces.get(slot);
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    const box=geometry.boundingBox,min=box.min,size=box.getSize(new T.Vector3());
    const thin=size.y<=Math.min(size.x,size.z)?'y':size.x<size.z?'x':'z';
    const u=thin==='x'?'z':'x',v=thin==='y'?'z':'y';
    const nx=T.MathUtils.clamp(Math.ceil(size[u]/.214),1,18),ny=T.MathUtils.clamp(Math.ceil(size[v]/.214),1,18);
    if(x+nx>width){y+=row;row=0;x=0}
    const du=Math.max(.0001,size[u])/nx,dv=Math.max(.0001,size[v])/ny;
    metadata.set([min[u],min[v],(u==='z'?-1:1)/du,(v==='z'?-1:1)/dv,x,y,nx,ny],slot*8);
    const [delay,duration,height]=profiles[type];
    // Thin leaders lose their hooks sooner than the heavy lower whorls.
    // Use the same branch mass as Rapier, not a timer per decoration.
    const life=type==='needles'?duration*(.48+.79*p.winter.mass):duration;
    charts.push({slot,type,u,v,thin,du,dv,nx,ny,offset:x+y*width,start:total,box:box.clone(),delay,life,height});
    material.defines.FUEL_CHART=1;
    materials.add(material);total+=nx*ny;x+=nx;row=Math.max(row,ny);
  }
  const frames=new T.DataTexture(metadata,width,metadata.length/(width*4),T.RGBAFormat,T.FloatType);
  const data=new Uint8Array(width*(y+row)*2),sheet=new T.DataTexture(data,width,y+row,T.RGFormat);
  sheet.minFilter=sheet.magFilter=T.LinearFilter;frames.needsUpdate=sheet.needsUpdate=true;
  const hasScars={value:false};
  function bind(shader,source){
    const finish='sprayFinish(surface,vViewPosition,roughnessFactor,normal);';
    if(source.defines.COLLECT_SOOT){
      Object.assign(shader.uniforms,{smokeFilm:{value:soot.map},hasScars});
      shader.fragmentShader='uniform sampler2D smokeFilm; uniform bool hasScars;\n'+
        shader.fragmentShader.replace(finish,finish+depositLayer);
      return;
    }
    if(!materials.has(source))return;
    Object.assign(shader.uniforms,{fuelCharts:{value:frames},burnSheet:{value:sheet},hasScars});
    const coordinates='varying vec4 heatCoord; varying vec2 heatEnd;\n';
    // Two chart fetches per vertex only while a burn or its traces exist.
    shader.vertexShader='uniform highp sampler2D fuelCharts; uniform bool hasScars;\n'+coordinates+
      shader.vertexShader.replace('#include <project_vertex>',`if(hasScars){${chartVertex}}\n#include <project_vertex>`);
    if(!shader.fragmentShader.includes(finish))throw Error('Apartment finish shader missing');
    shader.fragmentShader='uniform sampler2D burnSheet; uniform bool hasScars;\n'+coordinates+
      shader.fragmentShader.replace(finish,finish+charLayer);
  }
  return {charts,soot,data,width,bind,update(active,dirty=true){
    hasScars.value=active;
    if(dirty)sheet.needsUpdate=true;
  }};
}
