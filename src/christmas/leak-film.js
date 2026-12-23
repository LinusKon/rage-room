import * as T from 'three';

// Reuse the filtered, repeating random channel in the fire's air field. A
// metre-locked pattern keeps the tide marks still when a joint gets wetter.
const film=`
  uniform highp sampler3D air;
  uniform float seconds;
  varying vec3 world;
  varying vec2 q;
  varying vec4 info;
  float grain(vec2 p){return textureLod(air,vec3(p/64.,.35),0.).a;}
`;
const stainVertex=`
  attribute vec4 site,run;
  varying vec3 world;
  varying vec2 q;
  varying vec4 info;
  void main(){
    vec2 uv=position.xy;
    if(run.w<0.){
      vec2 d=site.zw;
      // Water wicks around the ends of a plaster bay as well as along
      // it. Include the entire round stain at corners and T-junctions.
      float s=.5*run.x+uv.x*(.5*run.x+.52);
      q=vec2(s,uv.y*.52);
      world=vec3(site.x,2.7375,site.y);
      world.xz+=d*s+vec2(-d.y,d.x)*q.y;
      // The spa wing's bare concrete underside is 26 mm above plaster.
      if(site.x>2.2||site.x==2.2&&d.x==0.)world.y=2.7635;
      info=vec4(run.y+s,run.x,0.,-1.);
    }else{
      q=uv;
      world=vec3(site.x,.0025,site.y);
      world.xz+=q*run.x;
      info=run;
    }
    gl_Position=projectionMatrix*modelViewMatrix*vec4(world,1.);
  }`;
const stainFragment=film+`
  uniform float front,pressure;
  void main(){
    vec2 p=world.xz;
    float a=grain(p*5.1),b=grain(14.7*p+.83*a),c=grain(58.*p);
    float rag=.54*a+.31*b+.15*c-.5;
    vec3 colour;
    float alpha;
    if(info.w<0.){
      float wake=front-info.x;
      float growth=smoothstep(-.06,.85,wake);
      float width=(.054+.218*pressure)*(.51+.59*growth)*(.63+.44*a);
      float s=q.y+.048*(a-.5)+.021*(b-.5)+.008*(c-.5);
      float beyond=max(0.,max(-q.x,max(q.x-info.y,-wake)));
      float d=length(vec2(s,beyond))/width-.68*rag;
      // Tea-coloured mineral rim, dark soaked plaster, a broken specular
      // bead on one side of a much finer black fissure.
      float rim=1.-smoothstep(.02,.12,abs(d-.86));
      float seam=1.-smoothstep(.0,.018,beyond);
      float core=seam*(1.-smoothstep(.001,.007,abs(s)));
      float glint=seam*(1.-smoothstep(.001,.004,abs(s-.007)))*smoothstep(.54,.86,b+.19*c);
      float tooth=.43*c+.57*grain(327.*p);
      float flecks=smoothstep(.65,.94,tooth+.18*b)*(.25+.75*b);
      float spec=(.2+.8*abs(normalize(cameraPosition-world).z))*flecks*exp(-4.*d*d);
      colour=mix(vec3(.023,.025,.022)*(.64+.68*tooth),vec3(.103,.055,.023),rim);
      colour=mix(colour,vec3(.006,.004,.003),core)+(.46*spec+glint)*vec3(.43,.53,.55);
      alpha=(.24+.17*b+.12*tooth+.14*rim+.33*core)*(1.-smoothstep(.8,1.07,d))*growth;
    }else{
      // Puddle on the parquet, never a horizontal disc hanging over the
      // edge of a chair. Furniture and rugs occlude this layer by depth.
      float radius=length(q);
      float d=radius-.47*rag;
      float grazing=1.-abs(normalize(cameraPosition-world).y);
      float ripple=sin(119.*radius*info.x-14.*seconds+.63*b);
      float rings=pow(max(0.,ripple),6.)*(1.-smoothstep(.15,.72,d))*info.y;
      float edge=1.-smoothstep(.01,.042,abs(d-.76));
      float reflection=smoothstep(.66,.84,grain(vec2(p.x*2.5,p.y*13.)+rag));
      float glint=(.15+.6*grazing)*(.6*edge+.38*reflection)+.56*rings;
      colour=mix(vec3(.022,.038,.043),vec3(.53,.71,.81),glint);
      alpha=(.21+.18*grazing+.31*glint)*(1.-smoothstep(.75,.81,d))*info.z;
    }
    gl_FragColor=vec4(colour,alpha);
    #include <colorspace_fragment>
  }`;

// Four neighbouring filaments break up at different rates. Eight much
// shorter ballistic arcs share their impact point. No particles to rewind.
const fallVertex=`
  uniform float seconds;
  attribute vec4 site,run;
  varying vec3 world;
  varying vec2 q;
  varying vec4 info;
  void main(){
    float i=float(gl_InstanceID%12);
    float seed=run.w+i*4.714;
    vec3 p=site.xyz;
    vec2 side=cameraPosition.xz-p.xz;
    side=vec2(side.y,-side.x)/max(.0001,length(side));
    q=position.xy;
    if(site.w<0.){
      float t=.5+.5*q.y;
      float bend=sin(5.3*t+seed-1.43*seconds);
      p.y+=min(2.72-p.y,1.15+.25*cos(seed))*t;
      p.xz+=side*(q.x*(.12+.38*t)+.17*sin(seed)+.11*bend*t);
      info=vec4(seed,run.x,t,2.);
    }else if(i<4.){
      float strength=run.x;
      float offset=i==0.?0.:i*.026;
      float h=min(2.738-p.y,4.905*run.z*run.z)*(.5-.5*q.y);
      p.y=2.738-h;
      p.xz+=side*q.x*(i==0.?.0095:.0074)+offset*vec2(sin(seed),cos(seed));
      info=vec4(seed,strength,h,i==0.?0.:.5);
    }else{
      float t=fract(seconds*(3.55+.69*sin(seed))+seed);
      float r=(.061+.105*run.y)*t;
      p.y+=.004+(.19+.39*run.y+.08*cos(seed))*t*(1.-t);
      p.xz+=vec2(sin(seed),cos(seed))*r+side*q.x*.0035;
      p.y+=q.y*(.0038+.005*abs(t*2.-1.));
      info=vec4(seed,run.y,t,1.);
    }
    world=p;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`;
const fallFragment=film+`
  void main(){
    float seed=info.x,strength=info.y,t=info.z;
    float aa=clamp(fwidth(q.x)*.53,.035,.46);
    vec3 colour;
    float alpha;
    if(info.w>1.5){
      vec2 p=vec2(q.x*2.3+seed,t*4.-seconds*.83);
      float curl=grain(p+.56*grain(p*1.67))+.38*grain(p*3.51);
      float mist=smoothstep(.14,.95,curl)*exp(-4.5*q.x*q.x);
      colour=vec3(.78,.84,.89);
      alpha=strength*.41*mist*smoothstep(0.,.13,t)*(1.-smoothstep(.18,1.,t));
    }else{
      float x=q.x,d=length(q),spark=0.,veil=0.;
      if(info.w<1.){
        // Release packets on a clock at the seam. Their motion trails
        // lengthen with velocity but never form metre-long white rods.
        float elapsed=sqrt(.20387*t);
        // Thinning the stream must not slow or reverse falling drops.
        float frequency=13.4+2.1*sin(seed);
        float u=(seconds-elapsed)*frequency+seed;
        float id=floor(u+.5),wander=sin(id*2.19+seed*.71);
        float jitter=.18*wander+.047*sin(id*1.32+seed);
        float halfExposure=frequency*mix(.0042,.0068,.5+.5*wander);
        float along=(fract(u+.5)-.5-jitter)/(halfExposure+.45*min(.08,fwidth(u)));
        float head=1.-smoothstep(.0,.08,t);
        float mainJet=1.-step(.25,info.w);
        float width=.30+.21*strength+.14*head+.06*wander;
        x=(x+.30*wander*(1.-head))/width;
        float bead=length(vec2(x,along));
        // A fine neck on a saturated joint breaks up within a hand's
        // breadth. Most of what falls below the neck is clear air.
        float neck=abs(x)*1.65+(1.-head*strength*mainJet)*2.;
        d=min(bead,neck);
        spark=(.5+.5*sin(id*6.8-seed))*(.58+.42*strength);
        float threshold=.43+.42*sin(id*7.47+seed);
        strength*=mix(.73,1.,mainJet)*smoothstep(threshold-.22,threshold,strength);
        veil=.041*mainJet*strength*smoothstep(.08,.65,t)*max(0.,1.-abs(x));
      }else strength*=.71*(1.-smoothstep(.68,1.,t));
      float rim=smoothstep(.35,.88,d);
      float shine=1.-smoothstep(.07,.33,abs(x+.32));
      colour=mix(vec3(.022,.065,.085),vec3(.52,.68,.77),rim);
      colour+=vec3(.84,.80,.67)*(shine+.43*spark);
      alpha=veil+(.19+.18*rim+.22*shine+.17*spark)*strength*(1.-smoothstep(.91-aa,1.+aa,d));
    }
    gl_FragColor=vec4(colour,alpha);
    #include <colorspace_fragment>
  }`;

// Only intersect the narrow stack under each outlet. Static contacts use
// the triangle rather than the bounding box (notably the sparse fir crown).
// Keep part references, not shards; releasing the first support immediately
// exposes the next one. Contacts are sorted once on first sight of the drip.
function contacts(parts,x,z){
  const ray=new T.Ray(new T.Vector3(x,2.736,z),new T.Vector3(0,-1,0));
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),hit=new T.Vector3();
  const stack=[];
  for(const p of parts){
    if(!p||p.winter?.loft||p.role==='roof')continue;
    const {min,max}=p.box;
    if(max.y<=.002||min.y>=2.736||x<min.x||x>max.x||z<min.z||z>max.z)continue;
    const {index,attributes:{position}}=p.mesh.geometry;
    let y=0;
    for(let i=0,n=index?.count??position.count;i<n;i+=3){
      a.fromBufferAttribute(position,index?index.getX(i):i);
      b.fromBufferAttribute(position,index?index.getX(i+1):i+1);
      c.fromBufferAttribute(position,index?index.getX(i+2):i+2);
      if(ray.intersectTriangle(a,b,c,false,hit))y=Math.max(y,hit.y);
    }
    if(y)stack.push({p,y});
  }
  return stack.sort((a,b)=>b.y-a.y);
}
function height(stack){
  for(const {p,y} of stack)if(!p.loose&&!p.ash&&!p.shards&&!p.moved)return y;
  return 0;
}

export function leakFilm(scene,parts,{state,joints,taps},air){
  const uniforms={seconds:{value:0},front:{value:0},pressure:{value:0},air:{value:air}};
  function layer(count,repeat,vertexShader,fragmentShader){
    const g=new T.InstancedBufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));
    g.setIndex([0,1,2,2,1,3]);
    const data=()=>new T.InstancedBufferAttribute(new Float32Array(count*4),4,false,repeat).setUsage(T.DynamicDrawUsage);
    const site=data(),run=data();
    g.setAttribute('site',site);g.setAttribute('run',run);
    const mesh=new T.Mesh(g,new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
      side:T.DoubleSide,forceSinglePass:true,vertexShader,fragmentShader}));
    mesh.frustumCulled=mesh.visible=false;mesh.renderOrder=repeat>1?4:3;scene.add(mesh);
    return {mesh,site,run,draw(n){
      g.instanceCount=n*repeat;mesh.visible=n>0;
      if(n)site.needsUpdate=run.needsUpdate=true;
    }};
  }
  const marks=layer(joints.length+taps.length,1,stainVertex,stainFragment);
  const rain=layer(taps.length+1,12,fallVertex,fallFragment);
  const stacks=[];
  let last=-1;
  function update(camera,seconds,revision){
    if(!state.front||camera.position.y>2.77){
      marks.mesh.visible=rain.mesh.visible=false;last=-1;return;
    }
    uniforms.seconds.value=seconds;
    if(last===revision)return;
    last=revision;
    uniforms.front.value=state.front;
    uniforms.pressure.value=Math.min(1,Math.sqrt(state.source/390));
    let m=0,r=0;
    for(const {x,z,dx,dz,start,length} of joints){
      if(state.front<=start)continue;
      marks.site.setXYZW(m,x,z,dx/length,dz/length);
      marks.run.setXYZW(m++,length,start,0,-1);
    }
    for(let i=0;i<taps.length;i++){
      const {x,z,load,flow,hit,fall}=taps[i];
      if(!flow&&!load&&!hit)continue;
      const impact=Math.min(1,Math.sqrt(hit*5));
      if(load){
        marks.site.setXYZW(m,x,z,0,0);
        marks.run.setXYZW(m++,Math.min(.84,.1+.44*Math.sqrt(load)),impact,Math.min(1,load*18),0);
      }
      if(!flow&&!hit)continue;
      const y=height(stacks[i]??=contacts(parts,x,z));
      rain.site.setXYZW(r,x,y,z,1);
      rain.run.setXYZW(r++,Math.min(1,Math.sqrt(flow*6)),impact,fall,7.91*i);
    }
    if(state.steam){
      rain.site.setXYZW(r,state.hotX,Math.max(.012,Math.min(2.68,state.hotY)),state.hotZ,-1);
      rain.run.setXYZW(r++,state.steam,0,0,0);
    }
    marks.draw(m);rain.draw(r);
  }
  return {update};
}
