import {CubeUVReflectionMapping,DataTexture,DataUtils,HalfFloatType,ImageLoader,LinearFilter,RGBAFormat,SRGBColorSpace,TextureLoader} from 'three';
import cells from '../../content/christmas/probe-boxes.json';
import atlas from '../../content/christmas/rooms.webp?url';
import cube from '../../content/christmas/room-filtered.webp?url';

const zones=Object.values(cells);
const box=(name,column)=>`const vec3 ${name}[9]=vec3[9](${zones.map(c=>`vec3(${c[column]})`)});`;

// Both lobes replace the stock bedroom PMREM, rather than adding another lit
// layer over the top. Matte receivers need only the cosine integral. Glossy
// rays meet the local box before being reprojected into the photograph.
const helpers=`
  uniform sampler2D roomReturn;
  uniform float undisturbed[9];
  ${box('pupil',0)}
  ${box('roomLo',1)}
  ${box('roomHi',2)}
  vec2 octUv(vec3 d){
    vec2 uv=d.xy/dot(abs(d),vec3(1.));
    if(d.z<0.)uv=(1.-abs(uv.yx))*mix(vec2(-1.),vec2(1.),greaterThanEqual(d.xy,vec2(0.)));
    return uv;
  }
  vec2 roomDirection(int k,vec3 p,vec3 ray){
    vec3 start=clamp(p,roomLo[k]+.012,roomHi[k]-.012);
    vec3 wall=mix(roomLo[k],roomHi[k],greaterThanEqual(ray,vec3(0.)));
    vec3 t=abs(wall-start)/max(abs(ray),vec3(.00001));
    return octUv(start+ray*min(min(t.x,t.y),t.z)-pupil[k]);
  }
  void gatherRoom(int k,vec3 p,vec3 n,vec3 ray,float roughness,float weight,
                  inout vec3 matte,inout vec3 sheen){
    vec2 base=vec2(k%3,k/3)*vec2(256.,272.);
    const vec2 texel=1./vec2(768.,816.);
    vec3 broad=textureLod(roomReturn,(base+vec2(8.,264.)+7.*octUv(n))*texel,0.).rgb;
    float fresh=undisturbed[k];
    matte+=weight*broad*(.82+.18*fresh);
    float clarity=(1.-smoothstep(.29,.60,roughness))*fresh;
    #ifndef EVERGREEN
    if(clarity>.001){
      vec2 uv=(base+128.+112.*roomDirection(k,p,ray))*texel;
      // At mip four the 16-texel apron still includes the folded neighbour.
      float level=clamp((roughness-.105)*12.+(1.-fresh)*3.,0.,4.);
      vec3 image=textureLod(roomReturn,uv,level).rgb*4.;
      float bright=2.54+3.2*(1.-smoothstep(.11,.32,roughness));
      broad=mix(broad,bright*image,clarity);
    }
    #endif
    sheen+=weight*broad;
  }
`;

const maps='#include <lights_fragment_maps>';
const sample=`
  #if defined(ENVMAP_TYPE_CUBE_UV) && defined(STANDARD) && !defined(USE_LIGHTMAP) && !defined(USE_CLEARCOAT) && !defined(USE_ANISOTROPY)
  if(envMapIntensity>0.){
    vec3 p=cameraPosition+geometryPosition*mat3(viewMatrix);
    vec3 n=geometryNormal*mat3(viewMatrix);
    vec3 ray=reflect(-geometryViewDir,geometryNormal)*mat3(viewMatrix);
    int k;float crossfade=0.;
    // The studio and spa have solid walls. Within either open floor, fade
    // continuously between photographs while crossing the dining area.
    #ifdef RESIDENT
      vec3 q=guardCast[1].xyz;
    #else
      vec3 q=p;
    #endif
    bool hall=q.x>2.32&&q.z>3.08&&q.z<6.27;
    if(hall&&(q.y<2.8||q.x>4.82))k=4;
    else if(hall&&q.x>3.93){k=4;crossfade=1.-smoothstep(3.93,4.82,q.x);}
    else if(q.y>2.8){
      if(q.x>4.4)k=q.z< -2.87?8:7;
      else{k=5;crossfade=1.-smoothstep(-1.43,-.35,q.z);}
    }else if(q.z<1.06)k=0;
    else if(q.z>=6.65&&q.x>.09)k=3;
    else{k=1;crossfade=smoothstep(4.73,5.56,q.z);}
    vec3 matte=vec3(0.),sheen=vec3(0.);
    if(crossfade==1.){k++;crossfade=0.;}
    gatherRoom(k,p,n,ray,material.roughness,1.-crossfade,matte,sheen);
    if(crossfade>0.)gatherRoom(k+1,p,n,ray,material.roughness,crossfade,matte,sheen);
    iblIrradiance+=PI*envMapIntensity*matte;
    #ifdef PLATE_GLASS
      sheen*=.62;
    #endif
    radiance+=envMapIntensity*sheen;
  }
  #else
  ${maps}
  #endif
`;

// A planar silver layer reflects the photographed room, not the offset
// point lights standing in for groups of lamps. The shard normal turns with
// its mesh. Keep the original finish on exposed cuts, brass, scars and paint.
const lookingGlass=`
  {
    int zone=restPoint.z< -2.87?8:7;
    vec3 ray=reflect(-geometryViewDir,silverNormal)*mat3(viewMatrix);
    vec2 uv=.5+(.5-16./1024.)*roomDirection(zone,roomPoint,ray);
    uv.y=(uv.y+float(zone-7))*.5;
    float fresh=undisturbed[zone];
    vec3 image=textureLod(map,uv,3.9*(1.-fresh)).rgb*4.;
    float intact=step(.5,exterior)*(1.-wear)*(1.-paintCover);
    #ifdef USE_COLOR
      intact*=1.-smoothstep(.08,.28,vColor.r-vColor.b);
    #endif
    outgoingLight=mix(outgoingLight,image*vec3(.86,.91,.91)*(.48+.52*fresh),intact);
  }`;

// Match the half-float, linear-filtered CubeUV sampled by the special spill
// and weapon materials. Keep the CPU copy for WebGL context restoration.
async function readFiltered(){
  const image=await new ImageLoader().loadAsync(cube);
  const {width,height}=image,canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
  const {data}=ctx.getImageData(0,0,width,height);
  const lut=new Uint16Array(256),half=new Uint16Array(data.length);
  for(let i=0;i<256;i++)lut[i]=DataUtils.toHalfFloat(3*(i/255)**3);
  for(let i=0;i<data.length;i+=4){
    half[i]=lut[data[i]];half[i+1]=lut[data[i+1]];half[i+2]=lut[data[i+2]];half[i+3]=0x3c00;
  }
  const texture=new DataTexture(half,width,height,RGBAFormat,HalfFloatType);
  texture.minFilter=texture.magFilter=LinearFilter;
  texture.mapping=CubeUVReflectionMapping;texture.needsUpdate=true;
  return texture;
}

export async function roomGlint(){
  const [map,filtered]=await Promise.all([new TextureLoader().loadAsync(atlas),readFiltered()]);
  map.flipY=false;map.colorSpace=SRGBColorSpace;
  const confidence=new Float32Array(9).fill(1);
  const uniforms={roomReturn:{value:map},undisturbed:{value:confidence}};
  return {
    filtered,
    bind(shader){
      if(!shader.fragmentShader.includes(maps))throw Error('Missing apartment IBL');
      Object.assign(shader.uniforms,uniforms);
      shader.fragmentShader=helpers+shader.fragmentShader.replace(maps,sample);
      if(shader.defines?.SILVERED){
        // The RGB map represents incident light, never diffuse pigment.
        shader.fragmentShader=shader.fragmentShader
          .replace('#include <map_fragment>','vec4 sampledDiffuseColor=vec4(1.);')
          .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nvec3 silverNormal=normal;')
          .replace('if(dayExposure>0.){',lookingGlass+'\nif(dayExposure>0.){')
          .replace('gl_FragColor.a=1.-localSpec;', 'gl_FragColor.a=1.;');
      }
    },
    reset(){confidence.fill(1)},
    // Run as part of the existing structural refresh, not per frame or per
    // shard. After a light is broken or the room burns down, keep live light
    // and contact reflections but retire the stale high-frequency return.
    lost(part){
      const {x,y,z}=part.center,d=part.size,w=part.winter;
      if(w?.key==='ph-number'){confidence[4]=0;return}
      const emitter=!!w?.lights||part.role==='bulb';
      const area=Math.max(d.x*d.y,d.y*d.z,d.z*d.x);
      if(!emitter&&area<.05)return;
      for(let i=0;i<zones.length;i++){
        if(!confidence[i])continue;
        const [eye,lo,hi]=zones[i];
        if(x<lo[0]-.05||x>hi[0]+.05||y<lo[1]-.05||y>hi[1]+.05||z<lo[2]-.05||z>hi[2]+.05)continue;
        const range=1+(eye[0]-x)**2+(eye[1]-y)**2+(eye[2]-z)**2;
        const loss=emitter?(.15+2.6*area)/range:.24*area/range;
        confidence[i]=Math.max(0,confidence[i]-loss);
      }
    },
  };
}
