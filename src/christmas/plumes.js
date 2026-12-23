import * as T from 'three';
import {gasGrid} from './fire-field.js';

// Trace at most 512 x 320 rays. Sample a real depth texel even if the ratio
// to the frame isn't integral; the reconstruction must use the same texel.
const depth=`
  uniform highp sampler2D depthMap;
  uniform vec2 resolution,traceSize,clipRange;
  vec2 pixelAt(vec2 p){return floor(p*resolution/traceSize-.5)+.5;}
  float distanceAt(vec2 pixel){
    float z=texture(depthMap,pixel/resolution).r;
    return clipRange.x*clipRange.y/mix(clipRange.y,clipRange.x,z);
  }
`;
// World-space flow, shared by the volume, lifted cinders and light probes.
const scaleXZ=2.37,scaleY=1.58,updraft=1.83;
const flow=`
  uniform highp sampler3D air;
  uniform float seconds;
  vec3 streamAt(vec3 p){
    return vec3(${scaleXZ}*p.x,${scaleY}*p.y-${updraft}*seconds,${scaleXZ}*p.z);
  }
  vec4 wind(vec3 q){return textureLod(air,q/64.,0.)-.5;}
`;
const medium=depth+flow+`
  uniform highp sampler3D mixture,smog,flame,tree;
  uniform mat4 basis,projectionMatrix;
  uniform vec3 low,high,origin,extent,canopy;
  uniform float interpolation;
  vec2 heatAt(vec3 uvw){
    vec4 s=textureLod(mixture,uvw,0.);
    return mix(s.ba,s.rg,interpolation);
  }
  float sootAt(vec3 uvw){
    vec2 s=textureLod(smog,uvw,0.).rg;
    return mix(s.g,s.r,interpolation);
  }
  void main(){
    vec2 pixel=pixelAt(gl_FragCoord.xy);
    vec3 eye=vec3((pixel*2./resolution-1.)/vec2(projectionMatrix[0][0],projectionMatrix[1][1]),-1.);
    vec3 ray=mat3(basis)*normalize(eye);
    vec3 inv=1./mix(vec3(.000001),ray,greaterThan(abs(ray),vec3(.000001)));
    vec3 a=(low-cameraPosition)*inv,b=(high-cameraPosition)*inv;
    vec3 enter=min(a,b),leave=max(a,b);
    float start=max(clipRange.x,max(enter.x,max(enter.y,enter.z)));
    float stop=min(length(eye)*distanceAt(pixel),min(leave.x,min(leave.y,leave.z)));
    gl_FragColor=vec4(0.);
    if(stop<=start)return;
    // No temporal samples: a moving shard or Undo cannot leave a trail.
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
    // Bound sub-step jitter: a whole step is wider than a tongue when
    // looking into the next room. Filter detail along those longer rays.
    jitter=.32+.36*jitter;
    float stride=clamp(.035,(stop-start)/52.,(stop-start)*.25);
    float detail=1.-smoothstep(.035,.098,stride);
    float t=start,through=1.,previous=-2.;
    vec3 light=vec3(0.);
    for(int i=0;i<52;i++,t+=stride){
      if(t>=stop||through<.03)break;
      float ds=min(stride,stop-t);
      vec3 p=cameraPosition+(t+ds*jitter)*ray;
      vec3 uvw=(p-origin)/extent;
      vec2 heat=heatAt(uvw);
      float soot=sootAt(uvw);
      float drop=2.735-p.y;
      vec2 delta=p.xz-canopy.xy;
      float r2=dot(delta,delta);
      float roll=0.;
      if(drop<.83&&canopy.z>.001){
        float wall=min(2.35-abs(p.x),min(p.z-1.02,5.36-p.z));
        float reach=.63+1.64*canopy.z;
        roll=canopy.z*(1.-smoothstep(.18*reach,reach,sqrt(r2)))*smoothstep(0.,.18,wall);
      }
      if(max(max(heat.x,soot),roll)<.009){
        previous=-2.;
        if(stride<.058)t+=stride;
        continue;
      }

      // Transport the folds in the same rising stream. Only the soot
      // turns and slows as the column hits the underside of the slab.
      vec3 q=streamAt(p);
      vec4 gust=wind(q);
      vec4 curl=wind(q*2.32+1.24*gust.xyz);
      vec3 drift=gust.xyz+.52*curl.xyz;
      float cap=1.-smoothstep(.045,.52,drop-.31*drift.y);
      if(soot>.008){
        vec3 plume=p+drift*vec3(.48,.27,.48);
        soot=mix(soot,sootAt((plume-origin)/extent),.76);
      }
      if(roll>.001){
        // A black reservoir gathers *above* the thin flame that runs
        // radially along its turbulent lower edge, not on the plaster.
        float billow=wind(vec3(delta*2.65,sqrt(r2)*3.4-2.6*drop-2.73*seconds)+drift).w;
        float edge=drop-(.12+.24*roll+.24*billow+.12*drift.y);
        float roof=roll*(1.-smoothstep(-.055,.11,edge));
        soot=max(soot,roof*(1.44-.53*roll));
        float flare=roll*(1.-smoothstep(.015,.19,abs(edge-.028)))*(.77+.52*billow);
        if(flare>heat.x)heat=vec2(flare,.61*flare);
      }
      float billows=smoothstep(.06,.79,soot+.57*drift.y+.52*curl.w);
      float smokeDepth=soot*(.15+1.17*billows)*(1.04+3.24*cap+1.25*roll);
      float flameDepth=0.,temp=0.;
      if(heat.x>.022){
        // Fold the rising part of the sheet much more than the foot.
        // Height and volatility come from the winning patch, not world y.
        float lift=heat.y/heat.x;
        vec3 stream=q+1.12*drift;
        stream.y*=.59;
        vec4 ripple=wind(4.72*stream);
        vec3 fold=(drift+.21*ripple.xyz)*vec3(.49,.19,.49)*(.16+1.56*lift);
        vec2 sheet=mix(heat,heatAt(uvw+fold/extent),.88-.61*roll);
        float fuel=sheet.x;
        lift=sheet.y/max(.015,fuel);

        // The photographed curls modulate the reaction, never its
        // silhouette. Keep phase coherent across a rising column.
        vec3 f=p+fold+.017*ripple.xyz;
        float phase=dot(f.xz,vec2(-.31,.27))+.071*gust.z;
        vec2 st=vec2(dot(f.xz,vec2(1.43,.93)),.81-1.09*f.y+.79*phase);
        float film=textureLod(flame,vec3(st+.052*ripple.xy,seconds*.386+phase),0.).r;
        float crown=canopy.z*(1.-smoothstep(.23,1.35,r2));
        if(crown>.001){
          vec2 uv=vec2(.51+dot(delta+fold.xz,vec2(.66,.41)),1.08-.38*f.y)+.095*curl.xy+.11*gust.zx;
          film=mix(film,textureLod(tree,vec3(uv,seconds*.373+.18*phase),0.).r,crown);
        }

        float lace=0.;
        if(detail>.001)lace=detail*wind(9.24*stream+1.05*ripple.xyz).w;
        float tear=.35*curl.w+(.13+.087*detail)*ripple.y+.12*lace;
        float front=fuel-.436+(.59+.82*lift)*tear+.163*film;
        // Integrate a thin parabolic reaction sheet *between* ray samples.
        // Its primitive is smoothstep. A fold seen edge on burns bright;
        // a head-on crossing lets us see through into the cooler pocket.
        // Point samples would either miss it or turn it into a fuzzy cloud.
        float a=previous< -1.5?front:previous;
        previous=front;
        float width=.057-.014*lift+.014*(1.-detail),span=abs(front-a);
        float mid=.5*(front+a)/width;
        float skin=span<.002?max(0.,1.-mid*mid):
          1.3333*width*abs(smoothstep(-width,width,front)-smoothstep(-width,width,a))/span;
        // Hot gas stays connected to its supply. Eddies can tear the
        // cooler tips free, but cannot snuff an entire burning surface.
        float root=1.-smoothstep(.15,.81,lift);
        float core=smoothstep(.02,.34,front)*root;
        float oxygen=smoothstep(-.19,.25,gust.w+.47*curl.z+.21*film+.08-.19*lift);
        float supply=smoothstep(.055,.34,fuel);
        float ridge=smoothstep(-.19,.25,ripple.w+.39*lace+.21*film);
        float burning=mix(.035+.27*root,1.,oxygen)*(1.-.36*lift);
        float jet=1.-.86*roll*(1.-smoothstep(.075,.23,drop));
        flameDepth=(13.4*skin*(.48+.91*ridge)+.58*core*(.33+.67*ridge))*supply*burning*jet;
        temp=clamp(.24+.29*root+.14*fuel+.24*film+.17*sqrt(skin)+.28*ripple.w+.13*lace-.12*lift,0.,1.);
        smokeDepth*=1.-.76*supply*burning;
      }else previous=-2.;
      float extinction=flameDepth+smokeDepth;
      if(extinction<.0001)continue;
      float hot=temp*temp;
      vec3 emission=vec3(2.54+5.64*hot,.057+3.53*hot*temp,.002+.55*hot*hot*hot);
      float rim=1.-smoothstep(.28,.89,soot);
      vec3 scatter=vec3(.007,.006,.007)+vec3(.024,.023,.022)*rim
        +vec3(.38,.087,.016)*min(1.,heat.x+.55*roll)*(.3+.7*rim)*(1.-.67*cap);
      float transmission=exp(-ds*extinction);
      light+=through*(1.-transmission)*(emission*flameDepth+scatter*smokeDepth)/extinction;
      through*=transmission;
    }
    // In the dry-tree footage, overlapping hot folds run to sensor white
    // while the thin edges stay orange. Apply this to integrated radiance,
    // not density. Pure soot scatter has at most .116 in green.
    vec3 exposed=1.-exp(-light)+vec3(.17,.51,.855)*smoothstep(.13,.99,light.g);
    gl_FragColor=vec4(exposed,1.-through);
  }
`;

// Reconstruct onto the contact pass's half-size grid. Only rays ending at
// similar depths contribute, so a hot plume behind a cabinet stays behind it.
const resolveGas=depth+`
  uniform highp sampler2D rays;
  void main(){
    vec2 pixel=gl_FragCoord.xy*2.-.5;
    vec2 centre=floor(pixel*traceSize/resolution)+.5;
    float z=distanceAt(pixel),scale=1./(.012+.018*z);
    float weight=0.;
    vec4 total=vec4(0.);
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
      vec2 q=clamp(centre+vec2(x,y),vec2(.5),traceSize-.5);
      vec2 p=pixelAt(q);
      float gap=(distanceAt(p)-z)*scale;
      vec2 d=(p-pixel)*traceSize/resolution;
      float kernel=max(0.,1.-.513*dot(d,d));
      float w=kernel*kernel/(1.+gap*gap);
      total+=texelFetch(rays,ivec2(q),0)*w;
      weight+=w;
    }
    gl_FragColor=total/max(.08,weight);
  }
`;

function volumePass(grid,fields,seconds,canopy){
  const uniforms={...grid.uniforms,seconds,canopy:{value:canopy},
    air:{value:fields.air},flame:{value:fields.flame},tree:{value:fields.tree},
    depthMap:{value:null},resolution:{value:new T.Vector2()},traceSize:{value:new T.Vector2()},
    clipRange:{value:new T.Vector2()},basis:{value:null}};
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const pass=fragmentShader=>new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',fragmentShader});
  const march=pass(medium),resolve=pass(resolveGas),triangle=new T.Mesh(geometry,march);
  triangle.frustumCulled=false;
  let raw,target;
  return (renderer,camera,frame)=>{
    if(!raw){
      const scale=Math.min(.5,512/frame.width,320/frame.height);
      raw=new T.WebGLRenderTarget(Math.floor(frame.width*scale),Math.floor(frame.height*scale),{depthBuffer:false});
      target=new T.WebGLRenderTarget(frame.width/2,frame.height/2,{depthBuffer:false});
      uniforms.traceSize.value.set(raw.width,raw.height);
      uniforms.rays={value:raw.texture};
    }
    uniforms.basis.value=camera.matrixWorld;
    uniforms.resolution.value.set(frame.width,frame.height);
    uniforms.clipRange.value.set(camera.near,camera.far);
    uniforms.depthMap.value=frame.depthTexture;
    triangle.material=march;
    renderer.setRenderTarget(raw);renderer.render(triangle,camera);
    triangle.material=resolve;
    renderer.setRenderTarget(target);renderer.render(triangle,camera);
    return target;
  };
}

// Cinders cool to flakes on the same trajectory. Source phases and the
// combustion clock reconstruct their flight without a particle history.
function embers(scene,seconds,air){
  const capacity=256,geometry=new T.BufferGeometry();
  const position=new T.BufferAttribute(new Float32Array(3*capacity),3).setUsage(T.DynamicDrawUsage);
  const detail=new T.BufferAttribute(new Float32Array(2*capacity),2).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position',position);geometry.setAttribute('detail',detail);
  const points=new T.Points(geometry,new T.ShaderMaterial({uniforms:{seconds,air:{value:air}},
    transparent:true,premultipliedAlpha:true,depthWrite:false,
    vertexShader:flow+`
      attribute vec2 detail;
      varying vec4 cinder;
      void main(){
        float seed=detail.x,age=fract(seed*91.+seconds*(.48+.49*seed));
        float lift=age*(1.08+2.12*seed);
        float cool=smoothstep(.24+.29*seed,.74,age);
        float rise=lift*(1.-.43*age*age);
        vec3 p=position;
        float headroom=max(0.,2.664-p.y);
        p.y+=min(rise,headroom)-.09*cool*age;
        vec3 gust=wind(streamAt(p)).xyz;
        float angle=seed*47.+4.1*age;
        float drift=.29*age+.43*max(0.,rise-headroom);
        p.xz+=drift*vec2(sin(angle),cos(angle))+.52*age*gust.xz;
        float life=detail.y*smoothstep(.01,.09,age)*(1.-smoothstep(.71,.99,age));
        cinder=vec4(life*(1.-cool),life*cool,sin(3.7*angle),gust.x);
        vec4 view=viewMatrix*vec4(p,1.);
        gl_PointSize=clamp((5.+8.*seed+4.*cool)/max(.1,-view.z),1.25,14.);
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      varying vec4 cinder;
      void main(){
        vec2 d=gl_PointCoord-.5;
        d.x+=d.y*(.51*cinder.z+cinder.w);
        float spark=1.-smoothstep(.035,.5,length(d*vec2(2.67,1.)));
        float fold=abs(cinder.z);
        float flake=1.-smoothstep(.14,.44,abs(d.y)+abs(d.x)*(.65+1.74*fold));
        float ash=flake*cinder.y*.73;
        // Premultiplied coverage: the hot fleck adds radiance, then
        // the cold flake occludes the wall behind it in this same draw.
        vec3 hot=mix(vec3(1.,.12,.012),vec3(1.62,.61,.11),cinder.x);
        gl_FragColor=vec4(hot*spark*cinder.x+vec3(.146,.119,.098)*ash*(1.-.78*fold),ash);
        #include <colorspace_fragment>
      }`,
  }));
  points.frustumCulled=false;points.renderOrder=7;points.visible=false;scene.add(points);
  return sources=>{
    let n=0;
    for(const c of sources){
      if(n>=capacity)break;
      if(c.salt>(c.tree?.32:c.chart.type==='paper'?.22:.106))continue;
      position.setXYZ(n,c.at.x,c.at.y+c.foot,c.at.z);
      detail.setXY(n,(c.salt*231.49)%1,c.flame);n++;
    }
    points.visible=n>0;geometry.setDrawRange(0,n);
    if(n)position.needsUpdate=detail.needsUpdate=true;
  };
}

// Trilinear repeat, matching wind(streamAt(p)). Sample at the burning
// cluster's centre, not at the animated light (which would feed back).
function probe(data,p,time,out){
  const x=p.x*scaleXZ-.5,y=p.y*scaleY-time*updraft-.5,z=p.z*scaleXZ-.5;
  const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
  const u=x-i,v=y-j,w=z-k;
  out.set(-.5,-.5,-.5,-.5);
  for(let c=0;c<2;c++)for(let b=0;b<2;b++)for(let a=0;a<2;a++){
    const index=4*(((i+a)&63)+64*((j+b)&63)+4096*((k+c)&63));
    const f=(a?u:1-u)*(b?v:1-v)*(c?w:1-w)/255;
    out.x+=data[index]*f;out.y+=data[index+1]*f;
    out.z+=data[index+2]*f;out.w+=data[index+3]*f;
  }
}

export function plumes(scene,fire,fields,lights){
  const seconds={value:0},canopy=new T.Vector3(),grid=gasGrid();
  const render=volumePass(grid,fields,seconds,canopy),sparks=embers(scene,seconds,fields.air);
  // Four pools with one additional bounce at the crown's ceiling jet.
  // A pair of power-weighted centres follows the two gas lattice ticks.
  const pools=Array.from({length:5},(_,k)=>({
    lamp:k===4?lights.add(0xffb668,3.2):lights.add(0xff9243,3.8),
    from:new T.Vector4(0,0,0,0),to:new T.Vector4(0,0,0,0),
  }));
  const centre=new T.Vector3(),flowAtLight=new T.Vector4(),bounce=pools[4];
  let revision=-1,previousTime=0;
  function rebuild(){
    const sequential=fire.revision===revision+1&&fire.time>previousTime&&!!fire.active.length;
    for(const {from,to} of pools){from.copy(to);to.set(0,0,0,0)}
    if(fire.active.length)grid.clear(sequential);
    centre.set(0,0,0);
    let weight=0;
    for(const c of fire.active)if(c.chart.type==='needles'&&!c.part.loose){
      centre.addScaledVector(c.at,c.flame);weight+=c.flame;
    }
    if(weight)centre.divideScalar(weight);
    for(const c of fire.active){
      const {at,chart,flame}=c;
      const tree=chart.type==='needles'&&!c.part.loose;
      const h=c.tree&&!tree?.47:chart.height;
      const draft=tree?.72+.83*fire.flash:1.31+.26*Math.sin(5.2*at.x+3.1*at.z)*Math.cos(1.81*at.x-3.7*at.z);
      const height=h*(.68+.81*c.salt)*(.54+.78*flame)*draft;
      grid.column(c,height,tree,centre);
      const energy=flame*Math.min(1,.13+chart.du*chart.dv*26);
      if(tree&&at.y+height>2.26){
        const plume=energy*Math.min(1,at.y+height-2.26);
        bounce.to.x+=at.x*plume;bounce.to.z+=at.z*plume;bounce.to.w+=plume;
      }
      const root=pools[at.z<1?0:at.z>5.35?3:at.x>.05?2:1].to;
      const light=(tree?1.8:.43)*energy*flame;
      root.x+=at.x*light;root.z+=at.z*light;
      root.y+=light*Math.min(2.46,at.y+c.foot+.062+.32*height);
      root.w+=light;
    }
    for(const pool of pools){
      const {from,to}=pool;
      if(to.w){
        const power=to.w;
        to.divideScalar(power);
        if(pool===bounce){to.y=2.35;to.w=1-Math.exp(-power*.026)}
        else to.w=1-Math.exp(-power/7.2);
      }
      if(!sequential)from.copy(to);
      else if(!to.w)to.copy(from).setW(0);
      else if(!from.w)from.copy(to).setW(0);
    }
    if(fire.active.length)grid.finish(bounce.to,bounce.to.w);
    sparks(fire.active);
    revision=fire.revision;previousTime=fire.active.length?fire.time:Infinity;
  }
  function update(t){
    seconds.value=t;
    if(revision!==fire.revision)rebuild();
    const f=fire.fraction;
    grid.blend(f);
    for(const pool of pools){
      const {lamp,from,to}=pool,jet=pool===bounce;
      const power=from.w+(to.w-from.w)*f;
      if(!power){lamp.intensity=0;continue}
      const p=lamp.position.lerpVectors(from,to,f);
      if(jet)canopy.set(p.x,p.z,power);
      else lamp.distance=2.35+2.45*Math.min(1,1.21*power);
      probe(fields.air.image.data,p,t,flowAtLight);
      const movement=.086+.14*power;
      p.addScaledVector(flowAtLight,movement);
      // Local oxygen drives the bright pulses independently in each room.
      lamp.intensity=(jet?3.1:8.9)*power*(.93+.43*flowAtLight.w+.18*flowAtLight.y);
    }
    if(!bounce.lamp.intensity)canopy.z=0;
  }
  return {update,render,get visible(){return fire.active.length>0}};
}
