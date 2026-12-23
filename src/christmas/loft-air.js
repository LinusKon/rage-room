import * as T from 'three';

// Local half-axes (m) and integrated axial radiance. These are the sockets,
// not the displaced point lights that stand in for the illuminated shades.
function profile({p,size,group}){
  switch(group){
    case 'salonLamp': return [1.19,.98,1.19,.32];
    case 'salonSide': return [.57,.55,.57,.16];
    case 'suiteDinner': return [.49,.65,.49,.112];
    case 'suiteKitchen': return [.77,.35,.49,.104];
    case 'suiteBar': return size>.3?[1.28,1.28,.85,.39]:[.9,.26,.41,.075];
    case 'phEast': return [.55,.83,.55,.223];
    case 'phGate': return p.winter.type==='lamp'?[.33,.41,.51,.13]:[.18,.18,.18,.097];
    case 'spaTub': return [1.23,1.03,1.23,.35];
    case 'spaMirror': return [.51,.78,.48,.18];
    case 'santaMirror': return [.285,.285,.285,.169];
    default: {
      const r=size*1.65;
      return [r,r,r,size>.2?.17:.116];
    }
  }
}

// One back face per ray and box. Integrate the compact profile
// (1-r²)² / (1+16r²) over the visible chord, not the whole halo at the
// projected bulb. The front of the haze survives an opaque shade. An object
// in front of the volume, or the wall separating two rooms, cuts it off.
const vertexShader=`
  varying vec3 offset,centre,axes,flux;
  void main(){
    centre=instanceMatrix[3].xyz;
    axes=vec3(instanceMatrix[0].x,instanceMatrix[1].y,instanceMatrix[2].z);
    flux=instanceColor;
    vec3 p=centre+position*axes;
    offset=p-cameraPosition;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`;
const fragmentShader=`
  varying vec3 offset,centre,axes,flux;
  uniform highp sampler2D depthMap;
  uniform vec2 resolution,clipRange;
  uniform float level;
  float integral(float u,float s){
    float k=sqrt(s);
    return 1.12890625*atan(u/k)/k+u*(s-2.125+u*u/3.);
  }
  void main(){
    vec3 ray=offset/axes;
    float span=length(ray);
    vec3 dir=ray/span,origin=(cameraPosition-centre)/axes;
    float closest=-dot(dir,origin);
    vec3 lateral=origin+closest*dir;
    float r2=dot(lateral,lateral);
    if(r2>=1.)discard;
    float z=texture2D(depthMap,(2.*gl_FragCoord.xy-.5)/resolution).x;
    float depth=clipRange.x*clipRange.y/mix(clipRange.y,clipRange.x,z);
    vec3 low=vec3(-2.32,level,-6.2),high=vec3(4.34,level+3.68,8.75);
    if(centre.x>4.41){
      low.x=4.48;high.x=8.76;
      if(centre.z< -2.87)high.z=-2.93;
      else{low.z=-2.81;high.z=2.82;}
    }
    vec3 inv=span/mix(vec3(.000001),offset,greaterThan(abs(offset),vec3(.000001)));
    vec3 a=(low-cameraPosition)*inv,b=(high-cameraPosition)*inv;
    vec3 into=min(a,b),outOf=max(a,b);
    float start=max(0.,max(into.x,max(into.y,into.z)));
    float stop=min(span*gl_FragCoord.w*depth,min(outOf.x,min(outOf.y,outOf.z)));
    float chord=sqrt(1.-r2);
    float front=max(-chord,start-closest),back=min(chord,stop-closest);
    if(front>=back)discard;
    float s=r2+.0625;
    float path=max(0.,integral(back,s)-integral(front,s))*.1006;
    // Add radiance only: the alpha channel belongs to smoke transmittance.
    gl_FragColor=vec4(flux*path,0.);
  }`;

export function loftAir(sources,level){
  const uniforms={level:{value:level},depthMap:{value:null},resolution:{value:new T.Vector2()},clipRange:{value:new T.Vector2()}};
  const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,side:T.BackSide,
    transparent:true,depthWrite:false,depthTest:false,blending:T.AdditiveBlending,premultipliedAlpha:true});
  const lobes=[];
  function lobe(source,x,y,z,power,drop=0){
    const {at,p,color}=source;
    const transform=new T.Matrix4().makeScale(x,y,z).setPosition(at.x,at.y-drop,at.z);
    const tint=color.clone().multiplyScalar(power);
    tint.g*=.84;tint.b*=.67;
    lobes.push({p,transform,tint});
  }
  for(const source of sources){
    lobe(source,...profile(source));
    // Broad downward spill from the open ends of the fittings.
    if(source.group==='spaTub')lobe(source,.89,1.52,.89,.034,1.02);
    if(source.group==='phEast')lobe(source,.37,.94,.39,.037,.69);
    if(source.group==='suiteDinner')lobe(source,.39,1.32,.39,.006,.87);
  }
  const haze=new T.InstancedMesh(new T.BoxGeometry(2,2,2),material,lobes.length);
  haze.frustumCulled=false;
  haze.instanceMatrix.setUsage(T.DynamicDrawUsage);
  haze.setColorAt(0,lobes[0].tint);
  haze.instanceColor.setUsage(T.DynamicDrawUsage);
  const projection=new T.Matrix4(),view=new T.Frustum(),box=new T.Box3(),clear=new T.Color();
  let target;
  function render(renderer,camera,frame,smoke){
    if(camera.position.y<level-.2)return smoke;
    view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    let count=0;
    for(const {p,transform,tint} of lobes){
      if(p.loose)continue;
      const m=transform.elements;
      box.min.set(m[12]-m[0],m[13]-m[5],m[14]-m[10]);
      box.max.set(m[12]+m[0],m[13]+m[5],m[14]+m[10]);
      if(!view.intersectsBox(box))continue;
      haze.setMatrixAt(count,transform);haze.setColorAt(count++,tint);
    }
    if(!count)return smoke;
    haze.count=count;haze.instanceColor.needsUpdate=haze.instanceMatrix.needsUpdate=true;
    uniforms.resolution.value.set(frame.width,frame.height);
    uniforms.clipRange.value.set(camera.near,camera.far);
    uniforms.depthMap.value=frame.depthTexture;
    // Fire and lamp haze share the depth-aware upsampler and bloom. Do not
    // overwrite a burning room seen through the stairs during the same visit.
    const output=smoke??(target??=new T.WebGLRenderTarget(frame.width/2,frame.height/2,{depthBuffer:false}));
    renderer.setRenderTarget(output);
    const auto=renderer.autoClear;
    try{
      renderer.autoClear=false;
      if(!smoke){
        renderer.getClearColor(clear);const alpha=renderer.getClearAlpha();
        renderer.setClearColor(0,0);renderer.clear(true,false,false);renderer.setClearColor(clear,alpha);
      }
      renderer.render(haze,camera);
    }finally{renderer.autoClear=auto}
    return output;
  }
  return {render,dispose(){haze.dispose();haze.geometry.dispose();material.dispose();target?.dispose()}};
}
