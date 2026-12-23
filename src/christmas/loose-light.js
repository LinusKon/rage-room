// Chips, splinters and torn fibres never pass through the furniture's finish
// pipeline. Without its lamp grid they only caught the blue night key and
// read as slate next to the same wood under a warm bulb. Follow the grid of
// the floor the eye is on: one program per stock, no relink after the knock.
const uniforms={
  looseBins:{value:new Uint32Array(192)},looseLamps:{value:new Float32Array(128)},
  looseFlux:{value:new Float32Array(96)},looseGrid:{value:[-3,-5,6,14]},
};
export function followLamps({bins,centres,flux,grid}){
  uniforms.looseBins.value=bins;uniforms.looseLamps.value=centres;
  uniforms.looseFlux.value=flux;uniforms.looseGrid.value=grid;
}

const header=`
  uniform highp uvec4 looseBins[48];
  uniform vec4 looseLamps[32];
  uniform vec3 looseFlux[32];
  uniform ivec4 looseGrid;
`;
const anchor='#include <lights_fragment_end>';
const cluster=`{
  vec3 at=cameraPosition+geometryPosition*mat3(viewMatrix);
  ivec2 bin=clamp(ivec2(floor(at.xz))-looseGrid.xy,ivec2(0),looseGrid.zw-1);
  int tile=bin.y*looseGrid.z+bin.x;
  highp uint mask=looseBins[tile>>2][tile&3];
  vec3 through=vec3(0.);
  while(mask!=0u){
    highp uint bit=mask&(~mask+1u);
    mask^=bit;
    int k=int(floatBitsToUint(float(bit))>>23u)-127;
    vec4 source=looseLamps[k];
    vec3 delta=source.xyz-at;
    float d2=dot(delta,delta),reach=d2*source.w;
    if(reach>=1.)continue;
    float cutoff=1.-reach*reach;
    // Their table top shades half of a room lamp. Without its field a
    // sliver would glow on the dark board it was torn from.
    vec3 power=looseFlux[k]*(.72*cutoff*cutoff);
    through+=power/(d2+.9);
    directLight.direction=mat3(viewMatrix)*(delta*inversesqrt(max(d2,.00001)));
    directLight.color=power/(d2+.03);
    directLight.visible=true;
    RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
  }
  // A thin flake is never black on the side turned away from its lamp.
  reflectedLight.indirectDiffuse+=material.diffuseColor*through*.075;
}
`;

export function catchLamps(material,winter){
  if(!winter)return material;
  const shade=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=(shader,renderer)=>{
    shade.call(material,shader,renderer);
    if(!shader.fragmentShader.includes(anchor))throw Error('Missing loose stock lighting pass');
    Object.assign(shader.uniforms,uniforms);
    shader.fragmentShader=header+shader.fragmentShader.replace(anchor,cluster+anchor);
  };
  material.customProgramCacheKey=()=>'lamps/'+key;
  return material;
}
