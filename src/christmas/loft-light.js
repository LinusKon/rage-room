import {DataTexture,LinearFilter,RGFormat} from 'three';
import {seatedShadow,settingsShade} from './rest-shade.js';

// The apartment's daylight volume ends at the slab. Project the *standing*
// furniture onto the marble and the pile. Dynamic debris has its own shadow
// pass. A detached object must not leave a footprint after a hit or Undo.
export function floorShade(parts,level){
  const scale=20,width=240,height=320,tables=settingsShade(parts,level);
  const {pixels}=tables,map=new DataTexture(pixels,tables.width,tables.height,RGFormat);
  map.magFilter=map.minFilter=LinearFilter;
  const shapes=[];
  function stamp(u,v,rx,rz,blur,density){
    return {u,v,rx,rz,blur,density,
      x0:Math.max(0,Math.floor(u-rx-blur)),x1:Math.min(width,Math.ceil(u+rx+blur)),
      y0:Math.max(0,Math.floor(v-rz-blur)),y1:Math.min(height,Math.ceil(v+rz+blur))};
  }
  for(const p of parts){
    const {x,z}=p.size,h=Math.max(0,p.box.min.y-level);
    if(h>.87||p.box.max.y<level+.038||p.winter.mount==='wall'||p.winter.type==='glazing'||
      p.winter.type==='bough'||p.size.y<.012||Math.min(x,z)<.018)continue;
    const blur=scale*(.095+.55*h+.13*Math.min(.94,x,z));
    const u=scale*(p.center.x+3),v=scale*(p.center.z+7);
    const rx=.43*scale*x,rz=.43*scale*z;
    const density=157*Math.min(1,.46+3*Math.min(x,z))/(1+2.4*h);
    // The second channel follows the west window. A lifted seat casts
    // further and softer than a leg at the marble.
    const lift=scale*Math.min(.96,p.center.y-level);
    shapes.push({p,loose:p.loose,foot:stamp(u,v,rx,rz,blur,density),
      west:stamp(u+.64*lift,v+.16*lift,rx+.28*lift,rz,blur+.58*lift,density*1.26)});
  }
  let left=0,top=0,right=width,bottom=height;
  function footprint(channel,s){
    const x0=Math.max(left,s.x0),x1=Math.min(right,s.x1);
    const y0=Math.max(top,s.y0),y1=Math.min(bottom,s.y1);
    if(x1<=x0||y1<=y0)return;
    const {u,v,rx,rz,blur,density}=s;
    for(let j=y0;j<y1;j++){
      const dz=Math.max(0,Math.abs(j+.5-v)-rz)/blur;
      for(let i=x0;i<x1;i++){
        const dx=Math.max(0,Math.abs(i+.5-u)-rx)/blur;
        const w=Math.max(0,1-dx*dx-dz*dz),index=2*(j*tables.width+i)+channel;
        pixels[index]=Math.max(pixels[index],density*w*w);
      }
    }
  }
  function paint(){
    // Shadows combine by max, so repaint overlapping neighbours too,
    // but only within the area uncovered by a hit or restored by Undo.
    for(let j=top;j<bottom;j++)pixels.fill(0,(j*tables.width+left)*2,(j*tables.width+right)*2);
    for(const s of shapes)if(!s.loose){footprint(0,s.foot);footprint(1,s.west)}
    map.needsUpdate=true;
  }
  paint();
  return {map,update(){
    left=width;top=height;right=bottom=0;
    for(const s of shapes)if(s.loose!==s.p.loose){
      s.loose=s.p.loose;
      left=Math.min(left,s.foot.x0,s.west.x0);right=Math.max(right,s.foot.x1,s.west.x1);
      top=Math.min(top,s.foot.y0,s.west.y0);bottom=Math.max(bottom,s.foot.y1,s.west.y1);
    }
    if(right>left&&bottom>top)paint();
    if(tables.update())map.needsUpdate=true;
  }};
}

// Reduce the long oblique path through opal to a warm edge.
const relief=`
  #ifdef CLEAR_GLASS
    // The solid stem bends the light much more than the almost parallel
    // walls of a bowl. Estimate its tight radius in actual metres.
    float focus=smoothstep(32.,82.,length(fwidth(normal))/max(.00001,length(fwidth(vViewPosition))));
  #endif
  #ifndef FILAMENT
    if(STOCK_KIND==MAT_GLASS){
      float face=abs(dot(normal,normalize(vViewPosition)));
      totalEmissiveRadiance*=mix(vec3(.68,.49,.34),vec3(1.61,1.50,1.37),face*face);
    }
  #endif
`;

// One luminous wall, shared by the costumes and furniture. The moon sees
// individual piers and the head of the opening. Overcast fill subtends the
// full bank of windows; only a glossy reflection resolves the narrow bars.
export const windowReflection=`
  float courtDepth=max(.0,roomPoint.x+2.32);
  float wing=smoothstep(4.26,4.48,roomPoint.x);
  float aperture=(1.-wing)*smoothstep(2.79,3.01,roomPoint.y)*(1.-shade);
  if(aperture>.001){
    vec3 skyRay=vec3(-courtDepth,5.09-roomPoint.y,clamp(1.275-roomPoint.z,-.62,.62));
    float span=dot(skyRay,skyRay);
    skyRay*=inversesqrt(span+.03);
    float skyFacing=max(0.,dot(worldN,skyRay));
    vec2 hit=roomPoint.zy+courtDepth*vec2(-.32,.31);
    float soft=.033+.044*courtDepth;
    float post=abs(mod(hit.x+6.12,2.68)-1.34);
    float opening=(1.-smoothstep(1.21-soft,1.21+soft,post))*
      (1.-smoothstep(1.47-soft,1.47+soft,abs(hit.y-4.73)))*
      (1.-smoothstep(7.27-soft,7.27+soft,abs(hit.x-1.275)));
    vec3 moon=normalize(vec3(-1.,.31,-.32));
    float slant=max(0.,dot(worldN,moon))*opening;
    float sky=(.155+.845*skyFacing)/(1.+.086*span);
    vec3 cold=vec3(.17,.26,.408)*sky+vec3(.074,.122,.209)*slant;
    #ifdef RESIDENT
      keyVector+=aperture*(skyRay*sky+moon*slant)*.53;
    #endif
    reflectedLight.indirectDiffuse+=material.diffuseColor*cold*aperture;
    vec3 r=reflect(-geometryViewDir,normal)*mat3(viewMatrix);
    if(r.x<-.012&&material.roughness<.58){
      float t=courtDepth/-r.x;
      vec2 q=roomPoint.zy+t*r.zy;
      float blur=.014+t*material.roughness*material.roughness*.49;
      float jamb=abs(mod(q.x+6.12,2.68)-1.34);
      float pane=(1.-smoothstep(1.21-blur,1.21+blur,jamb))*
        (1.-smoothstep(1.47-blur,1.47+blur,abs(q.y-4.73)))*
        (1.-smoothstep(7.27-blur,7.27+blur,abs(q.x-1.275)));
      float mullion=(1.-smoothstep(.018-blur,.018+blur,jamb))*
        (1.-smoothstep(5.66-blur,5.66+blur,q.y));
      float crossbar=1.-smoothstep(.021-blur,.021+blur,abs(q.y-5.68));
      pane*=1.-.93*max(mullion,crossbar)/(1.+18.*blur);
      float edge=pow(1.-clamp(dot(normal,geometryViewDir),0.,1.),5.);
      vec3 polish=mix(material.specularColor,vec3(1.),edge);
      reflectedLight.indirectSpecular+=polish*vec3(.59,.81,1.12)*pane*aperture/(1.+blur*blur);
    }
  }
`;

const bounce=`
 {
  float y=roomPoint.y-2.88;
  float contact=0.,shade=0.;
  if(abs(y)<.23){
    vec2 at=clamp((roomPoint.xz+vec2(3.,7.))*20.,vec2(.5),vec2(239.5,319.5));
    vec2 footprint=textureLod(loftShade,at/vec2(textureSize(loftShade,0)),0.).rg;
    footprint*=1.-smoothstep(.023,.23,abs(y));
    contact=footprint.r;shade=footprint.g;
  }
  ${seatedShadow}
  // Solid angle of the two live torsos above a receiver. On standing up,
  // the seat loses its contact shadow; the lateral sky shadow travels with
  // the actor. No footprints to repaint on a kick, escape or Undo.
  for(int i=0;i<2;i++){
    vec4 body=residentCast[i];
    vec3 toBody=body.xyz-roomPoint;
    if(body.w<=0.||dot(toBody,toBody)>4.)continue;
    float h=max(0.,toBody.y);
    float gap=max(0.,h-.27);
    vec2 offset=toBody.xz;
    float falloff=smoothstep(-.22,.06,toBody.y)*(1.-smoothstep(.65,1.44,h));
    float ao=1.-smoothstep(.12,.49+.27*gap,length(offset));
    contact=max(contact,ao*falloff*.69*smoothstep(-.12,.13,dot(toBody,worldN)));
    float projectedGap=length(offset+vec2(.72,.21)*gap);
    shade=max(shade,.69*falloff*(1.-smoothstep(.12,.48+.46*gap,projectedGap)));
  }
  float seam=(1.-abs(worldN.y))*(1.-smoothstep(0.,.41,min(y,3.68-y)));
  vec3 plaster=vec3(.037,.024,.016)*(.85+.15*worldN.y);
  vec3 warm=lampReturn*(.027+.009*worldN.y);
  vec3 floorLight=vec3(.028,.014,.007)*(1.-smoothstep(.05,1.12,y));
  reflectedLight.indirectDiffuse+=material.diffuseColor*(plaster+warm+floorLight);
  reflectedLight.directDiffuse*=1.-contact;
  #ifdef PLATE_GLASS
    // Point approximations of broad fixtures are not luminous disks in
    // the window. Keep the reflection of the fixtures from the room map.
    reflectedLight.directSpecular*=1.-exterior*(1.-paintCover)*(1.-wear);
  #else
    reflectedLight.directSpecular*=1.-contact;
  #endif
  reflectedLight.indirectDiffuse*=(1.-.43*seam)*(1.-.86*contact);
  reflectedLight.indirectSpecular*=1.-.74*contact;
  ${windowReflection}
 }
`;

export function shadeLoft(shader,map){
  const finish='sprayFinish(surface,vViewPosition,roughnessFactor,normal);';
  // Apply after the native return, which attenuates the apartment's sky
  // probe and has a ceiling joint at 2.74 m (below the entire loft).
  const anchor='#include <aomap_fragment>';
  if(!shader.fragmentShader.includes(finish)||!shader.fragmentShader.includes(anchor))throw Error('Missing loft finish pass');
  shader.uniforms.loftShade={value:map};
  shader.fragmentShader='uniform sampler2D loftShade; uniform vec4 residentCast[2];\n'+shader.fragmentShader
    .replace('vec4 visibility=texture(dayField,uvw.zyx);','vec4 visibility=vec4(0.,0.,0.,.85);')
    .replace('float hall=smoothstep(2.16,2.42,roomPoint.x);','float hall=0.;')
    .replace('float bath=bathAccess(receiver)*(1.-hall);','float bath=0.;')
    // 5B already integrates window shafts in the shared air pass. Do not
    // also march through the lower flat's daytime shadow volume per surface.
    .replace('float path=min(length(vViewPosition),6.1);','float path=0.;')
    .replace('polish=.094*wipe+(.074+.13*steel)*brush+.16*score+.105*flow;',`
      float satin=mix(.19,1.,smoothstep(.30,.55,baseFinish));
      height*=satin;
      polish=satin*(.094*wipe+(.074+.13*steel)*brush+.16*score+.105*flow);`)
    // Four interfaces of a closed bowl must transmit the real table, not
    // build up four opaque layers of blue. Preserve gilding, fresh edges,
    // spray and crushed lines. Allocate bright highlights enough alpha to
    // survive the exposure shoulder that precedes framebuffer blending.
    .replace('diffuseColor.a=alpha;', `
      if(opacity<.16&&exterior>.5){
        float dye=0.;
        #ifdef USE_COLOR
          dye=smoothstep(.12,.37,vColor.r-vColor.b);
        #endif
        float clear=(1.-dye)*(1.-wear)*(1.-paintCover);
        float glint=max3(totalSpecular);
        scatter*=1.-.78*clear*(1.-.95*focus);
        alpha=mix(alpha,.39+.61*alpha,focus*clear);
        alpha=max(mix(alpha,1.,dye*.86),.71*glint/(.82+glint));
      }
      diffuseColor.a=alpha;`)
    .replace(finish,relief+finish).replace(anchor,bounce+anchor);
}
