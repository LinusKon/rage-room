import {Color,Vector3} from 'three';
import {floorShade,shadeLoft} from './loft-light.js';
import {followLamps} from './loose-light.js';
import {roomGlint} from './room-glint.js';

// One bit per local emitter, one mask per square metre of floor. Keep the
// native shadowed lights in Three. Registering another two dozen there also
// expands their BRDF in every unrelated material, even the debris pools.
function bank(columns=6,rows=14,west=-3,north=-5){
  const cells=columns*rows;
  const cluster=`
 {
  ivec2 bin=clamp(ivec2(floor(roomPoint.xz))-ivec2(${west},${north}),ivec2(0),ivec2(${columns-1},${rows-1}));
  int tile=bin.y*${columns}+bin.x;
  highp uint mask=lampBins[tile>>2][tile&3];
  // Transform the receiver once, not every overlapping candle and fire pool.
  vec3 worldV=geometryViewDir*mat3(viewMatrix);
  while(mask!=0u){
    // The lowest bit is an exact power of two. Its exponent is the light
    // index; GLSL ES 3.00 doesn't have findLSB.
    highp uint bit=mask&(~mask+1u);
    mask^=bit;
    int k=int(floatBitsToUint(float(bit))>>23u)-127;
    vec4 source=lampCentres[k];
    vec3 delta=source.xyz-roomPoint;
    float d2=dot(delta,delta),reach=d2*source.w;
    if(reach>=1.)continue;
    float facingLamp=dot(delta,worldN);
    float cutoff=1.-reach*reach;
    #if defined(LOFT) || defined(RESIDENT)
      // One broad return off the plaster around each lit fitting. Unlike
      // the direct term it can reach the back of a hand or a chair.
      vec3 power=lampFlux[k]*(cutoff*cutoff);
      lampReturn+=power/(d2+1.1);
      #ifdef RESIDENT
        float invRange=inversesqrt(max(.00001,d2));
        vec3 towards=delta*invRange;
        float nl=facingLamp*invRange;
        vec3 incident=1.42*power/(d2+.078);
        keyVector+=towards*incident.r*(.3+.7*max(nl,0.));
        if(nl<=-.24*skinWeight)continue;
        // Subsurface transport across the terminator, warmer in the red
        // channel. Subtract Lambert, which RE_Direct supplies below.
        float wrapped=max(0.,nl+.24)/(1.24*1.24);
        reflectedLight.directDiffuse+=material.diffuseColor*incident*RECIPROCAL_PI*
          vec3(.62,.32,.19)*skinWeight*(wrapped-max(nl,0.));
        if(nl<=0.)continue;
        directLight.direction=towards;
        directLight.color=incident;
      #else
        if(facingLamp<=0.)continue;
        directLight.direction=delta*inversesqrt(d2);
        #ifdef EVERGREEN
          directLight.color=power/(d2+.31);
        #else
          directLight.color=1.13*power/(d2+.079);
        #endif
      #endif
    #else
      #ifdef RAW_TIMBER
        if(torn<.5)lampReturn+=lampFlux[k]*(cutoff*cutoff/(d2+.9));
      #endif
      if(facingLamp<=0.)continue;
      directLight.direction=delta*inversesqrt(d2);
      directLight.color=lampFlux[k]*(cutoff*cutoff/max(.01,d2));
      #ifdef APARTMENT
        // The field's alpha is visibility toward the ceiling. Use it for
        // elevated pools, not a flame alongside the receiver on the floor.
        directLight.color*=1.-.54*(1.-hall)*(1.-visibility.a)*smoothstep(.20,.89,delta.y);
      #endif
    #endif
    #ifdef EVERGREEN
      // Many rough needles per card. A single sharp specular lobe on the
      // card would flash like sheet metal next to a string or a flame.
      reflectedLight.directDiffuse+=material.diffuseColor*RECIPROCAL_PI*directLight.color*(facingLamp*inversesqrt(d2));
    #else
      directLight.visible=true;
      RE_Direct(directLight,roomPoint,worldN,worldV,geometryClearcoatNormal*mat3(viewMatrix),material,reflectedLight);
    #endif
  }
  #ifdef RAW_TIMBER
    // Pale fibre lights its own crevices. A splinter turned away from the
    // lamp is brown, not a black hole in the broken end.
    if(torn<.5)reflectedLight.indirectDiffuse+=material.diffuseColor*lampReturn*.075;
  #endif
 }
`;

  const lamps=[],bins=new Uint32Array(cells);
  const centres=new Float32Array(32*4),flux=new Float32Array(32*3);
  function add(tint,distance){
    if(lamps.length===32)throw Error('Christmas light grid is full');
    const lamp={position:new Vector3(),color:new Color(tint),intensity:0,distance,on:false,x:0,z:0};
    lamps.push(lamp);
    return lamp;
  }
  function update(){
    for(let i=0;i<lamps.length;i++){
      const lamp=lamps[i],{position,color,intensity,distance:r}=lamp;
      if(intensity){
        position.toArray(centres,i*4);centres[4*i+3]=1/(r*r);
        flux[3*i]=color.r*intensity;flux[3*i+1]=color.g*intensity;flux[3*i+2]=color.b*intensity;
      }
      // A flickering candle changes radiance but not its footprint. Only a
      // moving fire pool, a release or Undo normally changes a bin mask.
      if(lamp.on===!!intensity&&(!intensity||lamp.x===position.x&&lamp.z===position.z&&lamp.r===r))continue;
      const bit=1<<i;
      if(lamp.on)for(let j=0;j<cells;j++)bins[j]&=~bit;
      lamp.on=!!intensity;
      if(!lamp.on)continue;
      lamp.x=position.x;lamp.z=position.z;lamp.r=r;
      // The outer bins extend beyond the flat into the entrance and hall.
      const x=position.x-west,z=position.z-north;
      for(let j=0;j<rows;j++){
        const dz=j&&z<j?j-z:j<rows-1&&z>j+1?z-j-1:0;
        if(dz>=r)continue;
        for(let k=0;k<columns;k++){
          const dx=k&&x<k?k-x:k<columns-1&&x>k+1?x-k-1:0;
          if(dx*dx+dz*dz<r*r)bins[j*columns+k]|=bit;
        }
      }
    }
  }
  function bind(shader){
    const n=lamps.length,anchor='#include <lights_fragment_end>';
    if(!n||!shader.fragmentShader.includes(anchor))throw Error('Missing apartment lighting pass');
    Object.assign(shader.uniforms,{lampBins:{value:bins},lampCentres:{value:centres.subarray(0,4*n)},
      lampFlux:{value:flux.subarray(0,3*n)}});
    shader.fragmentShader=`uniform highp uvec4 lampBins[${cells/4}];
      uniform vec4 lampCentres[${n}]; uniform vec3 lampFlux[${n}];\n`+
      shader.fragmentShader.replace(anchor,`vec3 lampReturn=vec3(0.);\n${cluster}${anchor}`);
  }
  return {add,update,bind,bins,centres,flux,grid:[west,north,columns,rows]};
}

export async function lighting(){
  const lower=bank(),glint=await roomGlint();
  // The slab separates the two sets of emitters. Allocate the larger
  // grid only once the player has knocked and the loft parts exist.
  let upper,shade,residents,casts;
  function bindUpper(shader){
    // The eleven rectangular emitters belong to the lower flat and stairs.
    // Three's unoccluded area integrals shine through the slab (especially
    // on moving faces). 5B has its own lamp grid and window reflections.
    const start='#include <lights_physical_fragment>';
    shader.fragmentShader=shader.fragmentShader.replace(start,`${start}\n#undef RE_Direct_RectArea`);
    upper.bind(shader);
  }
  return {
    glint,
    add:(tint,range,loft=false)=>(loft?upper:lower).add(tint,range),
    mountUpper(parts,level){
      upper=bank(12,16,-3,-7);shade=floorShade(parts,level);
      residents=[];casts=new Float32Array(8);
    },
    clearUpper(){shade.map.dispose();shade=upper=residents=casts=null},
    bindActor(shader,body){
      glint.bind(shader);
      if(!residents.includes(body)){
        body(casts,4*residents.length);
        residents.push(body);
      }
      bindUpper(shader);
    },
    update(eye){
      lower.update();
      followLamps(upper&&eye.y>3.2?upper:lower);
      if(!upper)return;
      upper.update();shade.update();
      // Pose matrices are final here. Share them between the eye and mirror,
      // not an onBeforeRender callback on every mesh in a costume.
      for(let i=0;i<residents.length;i++)residents[i](casts,4*i);
    },
    bind(shader,loft){
      glint.bind(shader);
      if(!loft)return lower.bind(shader);
      shader.uniforms.residentCast={value:casts};
      shadeLoft(shader,shade.map);
      bindUpper(shader);
    },
  };
}
