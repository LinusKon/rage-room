import * as T from 'three';

// The fire's tiled 3D field has a filtered random fourth channel. Keep
// the fissure and the roots of the falling threads on the same contour.
const film=`
  uniform highp sampler3D air;
  uniform float seconds;
  varying vec3 world;
  varying vec2 q;
  varying vec4 info;
  float grain(vec2 p){return textureLod(air,vec3(p/64.,.35),0.).a;}
  float crack(vec2 p){
    return .029*(grain(p*6.1)-.5)+.015*(grain(p*21.)-.5)+.008*(grain(p*71.)-.5);
  }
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
      float s=.5*run.x+uv.x*(.5*run.x+.42);
      q=vec2(s,uv.y*.42);
      world=vec3(site.x,2.7375,site.y);
      world.xz+=d*s+vec2(-d.y,d.x)*q.y;
      if(site.x>2.2||site.x==2.2&&d.x==0.)world.y=2.7635;
      info=vec4(run.y+s,run.x,d.x+d.y,-1.);
    }else{
      q=uv*run.x;
      world=vec3(site.x+q.x,site.z+.0015,site.y+q.y);
      info=vec4(run.x,run.y,run.z,site.w);
    }
    gl_Position=projectionMatrix*modelViewMatrix*vec4(world,1.);
  }`;
const stainFragment=film+`
  uniform float front,pressure;
  void main(){
    vec2 p=world.xz;
    vec3 eye=normalize(cameraPosition-world);
    float a=grain(p*5.1),b=grain(14.7*p+.83*a),c=grain(58.*p);
    float rag=.49*a+.32*b+.19*c-.5;
    float px=max(.00025,length(fwidth(p)));
    vec3 colour;
    float alpha;
    if(info.w<0.){
      float wake=front-info.x;
      float growth=smoothstep(-.06,.74,wake);
      float width=(.041+.194*pressure)*(.53+.54*growth)*(.72+.42*a);
      float s=q.y+info.z*crack(p);
      float beyond=max(0.,max(-q.x,max(q.x-info.y,-wake)));
      float d=length(vec2(s,beyond))/width-.84*rag;
      // Show the original lit plaster through a narrow, darker tide
      // line. The wet core reflects a broken window and warm lamp light.
      float rim=1.-smoothstep(.017,.09,abs(d-.89));
      float seam=1.-smoothstep(.0,.013,beyond);
      float chip=grain(p*183.);
      float core=seam*(1.-smoothstep(.0005,.0019+.003*chip+px,abs(s)));
      float lip=seam*(1.-smoothstep(.0004,.002+px,abs(s-.004-.002*chip)));
      vec2 reflection=p+.88*eye.xz+.17*vec2(b,c);
      float sky=grain(vec2(2.2,3.6)*reflection);
      float polish=smoothstep(.35,.98,sky+.24*chip+.16*c-.18);
      float wet=(1.-smoothstep(.13,.86,d))*polish;
      float light=wet*(.13+.46*smoothstep(.49,.82,chip+.24*b));
      float glint=lip*smoothstep(.39,.82,b+.19*c)*(.42+.58*chip)+light;
      vec3 tint=mix(vec3(.012,.009,.006),vec3(.069,.049,.031),.52*b+.48*chip);
      colour=mix(tint,vec3(.002,.002,.001),core);
      colour=mix(colour,mix(vec3(.64,.74,.79),vec3(1.,.78,.48),a),min(1.,glint));
      alpha=(.14+.13*b+.13*rim+.32*core+.46*glint)*(1.-smoothstep(.87,1.02,d))*growth;
    }else{
      // A short packet of slopes, not continuously drawn circles.
      // The sharp reflection switches sides across a passing crest.
      float r=length(q),d=r/info.x-.52*rag;
      vec2 radial=q/max(.0001,r);
      float age=info.w+mod(seconds,.125);
      float speed=.43+.22*grain((p-q)*7.);
      float offset=r-(.012+speed*age)+.012*rag+.003*(c-.5);
      float wave=offset/(.0045+.015*age+px);
      float packet=(1.-smoothstep(.085,.53,age))*info.y;
      float slope=packet*(exp(-wave*wave)-.64*exp(-(wave+1.85)*(wave+1.85))
        +.28*exp(-(wave+4.)*(wave+4.)));
      float lip=1.-smoothstep(.001,.004+px,abs(d-.747)*info.x);
      vec2 grad=radial*(.41*slope+.18*lip)+.046*(vec2(a,b)-.5);
      vec3 n=normalize(vec3(grad.x,1.,grad.y));
      vec3 reflected=reflect(-eye,n);
      float edge=1.-clamp(dot(n,eye),0.,1.);
      float fresnel=.021+.979*edge*edge*edge*edge*edge;
      float light=grain((p+1.23*reflected.xz)*vec2(1.4,2.3));
      float pane=smoothstep(.52,.88,light+.28*reflected.y);
      // A crest only flashes where it tips a window or lamp toward us.
      float facing=dot(radial,eye.xz+vec2(-.48,.18));
      float caustic=smoothstep(.16,.83,slope*facing+.19*(c-.5)+.12*b);
      float sparkle=(.22+.78*pane)*caustic+.22*pane*lip;
      float glint=(.055+.43*fresnel)*pane+.82*sparkle;
      colour=mix(vec3(.012,.008,.004),vec3(.98,.82,.56),min(1.,glint));
      alpha=(.34+.26*fresnel+.31*sparkle+.055*lip)*(1.-smoothstep(.74,.77+px/info.x,d))*info.z;
    }
    gl_FragColor=vec4(colour,min(1.,alpha));
    #include <colorspace_fragment>
  }`;

// Each outlet uses four narrow fall ribbons, a flared sheet of contiguous
// sectors, a rebound jet and a fan of ballistic beads. All phases come
// from the same 125 ms simulation clock as the slap.
const sectors=20,jetIndex=4+2*sectors,copies=jetIndex+1+12;
const fallVertex=film+`
  attribute vec4 site,run;
  uniform bool reduced;
  varying vec3 shape;
  void main(){
    float i=float(gl_InstanceID%${copies});
    float seed=abs(run.w),age=site.w+mod(seconds,.125);
    vec3 p=site.xyz;
    vec2 side=cameraPosition.xz-p.xz;
    side=vec2(side.y,-side.x)/max(.0001,length(side));
    q=position.xy;
    shape=vec3(0.);
    if(reduced&&((i>0.&&i<4.)||i>=${jetIndex}.)){
      gl_Position=vec4(2.,2.,2.,1.);return;
    }
    if(run.w==0.){
      if(i>2.){gl_Position=vec4(2.,2.,2.,1.);return;}
      float t=.5+.5*q.y;
      float k=i*4.714;
      p.y+=min(2.72-p.y,1.15+.25*cos(k))*t;
      p.xz+=side*(q.x*(.12+.38*t)+.17*sin(k)+.11*sin(5.3*t+k-1.43*seconds)*t);
      info=vec4(k,run.x,t,4.);
    }else if(i<4.){
      float full=2.738-p.y;
      float hit=step(.00001,run.y);
      float span=mix(min(.75,run.z+mod(seconds,.125)),.75,hit);
      float clear=run.x>0.?0.:-run.x+mod(seconds,.125);
      float h=full*mix(clear*clear,span*span,.5-.5*q.y)/.5625;
      float k=seed+i*4.714;
      vec2 axis=run.w>0.?vec2(1,0):vec2(0,1);
      float origin=i==0.?0.:(.026*i+.012*sin(k))*sign(sin(i*4.));
      p.xz+=axis*origin;
      // Slope across the joint. Keep the main pour over the sampled contact.
      float bend=crack(p.xz);
      p.xz+=vec2(axis.y,-axis.x)*bend*(1.-h/full);
      p.xz+=side*q.x*(i==0.?.015:.009);
      p.y=2.738-h;
      info=vec4(k,max(run.x,.81*run.y),h,0.);
      shape=vec3(i,full,hit>.5?run.z-age:.75-span);
    }else{
      if(run.y==0.||age>.41){gl_Position=vec4(2.,2.,2.,1.);return;}
      float power=reduced?.55*run.y:run.y;
      float burst=seed+floor((seconds-age)*8.+.5)*2.39;
      float t=age+.009;
      if(i<${jetIndex}.){
        if(t>.173){gl_Position=vec4(2.,2.,2.,1.);return;}
        float az=burst+(mod(i-4.,${sectors}.)+.5+.5*q.x)*${2*Math.PI/sectors};
        float v=.25+.25*q.y+.5*step(${4+sectors}.,i);
        // A smooth envelope, not one triangular spike per sector. The
        // fragment pass cuts the lobes continuously across the mesh.
        float sheet=smoothstep(.0,.038,t)*(1.-smoothstep(.06,.173,t));
        float h=sheet*(.012+.049*power)*(.94+.13*sin(burst));
        float r=.013+(.055+.11*power)*t+v*(.004*sheet+h*(.06+.71*v));
        p.xz+=vec2(cos(az),sin(az))*r;
        p.y+=.0004+v*h;
        info=vec4(burst,power*(1.-smoothstep(.092,.172,t)),v,1.);
        shape.x=az;
      }else if(i==${jetIndex}.){
        float rise=clamp((t-.032)/.209,0.,1.);
        float jet=4.*rise*(1.-rise);
        p.y+=.0004+(.5+.5*q.y)*jet*(.014+.061*power);
        p.xz+=side*(.014*q.x+.005*jet*q.y*sin(burst));
        info=vec4(burst,power*jet,.5+.5*q.y,2.);
      }else{
        float k=i*2.399+burst;
        vec2 dir=vec2(cos(k),sin(k));
        float speed=(.59+.43*sin(k*3.63))*(.68+.59*power);
        float up=(1.13+.46*cos(k*2.37))*(.59+.54*power);
        float y=(up-4.905*t)*t;
        if(y<0.){gl_Position=vec4(2.,2.,2.,1.);return;}
        p.xz+=dir*(.009+speed*t);
        p.y+=y;
        // Short exposure aligned with velocity instead of upright flecks.
        vec3 velocity=vec3(dir.x*speed,up-9.81*t,dir.y*speed);
        vec3 right=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x);
        vec3 top=vec3(viewMatrix[0].y,viewMatrix[1].y,viewMatrix[2].y);
        vec2 motion=vec2(dot(velocity,right),dot(velocity,top));
        float width=.0014+.0015*(.5+.5*sin(k));
        vec2 axis=motion/max(.0001,length(motion));
        vec2 shift=width*(q.y*axis+q.x*vec2(axis.y,-axis.x))+q.y*.0018*motion;
        p+=right*shift.x+top*shift.y;
        info=vec4(k,power*(1.-smoothstep(.22,.39,t)),t,3.);
      }
    }
    world=p;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`;
const fallFragment=film+`
  varying vec3 shape;
  void main(){
    float seed=info.x,strength=info.y,t=info.z;
    float aa=clamp(fwidth(q.x)*.48,.024,.46);
    vec3 colour;
    float alpha;
    if(info.w>3.5){
      vec2 p=vec2(q.x*2.3+seed,t*4.-seconds*.83);
      float curl=grain(p+.56*grain(p*1.67))+.38*grain(p*3.51);
      float mist=smoothstep(.14,.95,curl)*exp(-4.5*q.x*q.x);
      colour=vec3(.78,.84,.89);
      alpha=strength*mist*smoothstep(0.,.13,t)*(1.-smoothstep(.18,1.,t));
    }else{
      float x=q.x,d=length(q),shine=0.,spark=.5;
      if(info.w<.5){
        // Project release time through the fall. Pinch off asymmetric
        // parcels, with a broad pendant drop feeding a much finer neck.
        float elapsed=.75*sqrt(max(0.,t/shape.y));
        float freq=10.7+2.2*sin(seed);
        float phase=(seconds-elapsed)*freq+seed;
        float id=floor(phase+.5);
        float wobble=sin(id*2.19+seed*.71);
        float along=fract(phase+.5)-.5-.16*wobble;
        float mainJet=1.-step(.5,shape.x);
        float feed=strength*(.63+.37*mainJet);
        float head=1.-smoothstep(.0,.077,t);
        float strand=feed*feed*(1.-smoothstep(.012,.64+.27*wobble,t));
        float width=.17+.145*strength+.054*wobble;
        float trail=.5+.5*sin(id*4.2+seed);
        float fall=along/(freq*(.0019+.0028*trail)+.13*strand);
        float dx=.36*wobble*(1.-head)+.11*sin(phase*4.72+seed)*strand;
        x=(x+dx)/(width*clamp(1.-.38*fall,.43,1.23));
        d=length(vec2(x,fall));
        float open=smoothstep(.11,.64,feed+.26*wobble);
        d+=2.*(1.-open);
        float neck=abs(q.x+.053*sin(37.*t+seed))/(.02+.15*strand)+1.62*(1.-strand);
        d=min(d,neck);
        float fill=.5+.5*sin(seconds*14.6+seed);
        float bulb=(.009+.019*fill+.01*feed)*(.61+.39*mainJet);
        float sx=q.x/(.31+.24*feed+.11*fill);
        float bead=length(vec2(sx,(t-bulb*.67)/(.003+.28*bulb)));
        float root=abs(sx)*1.27+1.57*smoothstep(.0,bulb,t);
        if(min(root,bead)<d){d=min(root,bead);x=sx;}
        // The leading parcel meets the splash on its precise tick, even
        // when a distant, asynchronous strand happens to be in a gap.
        float lead=abs(.75-elapsed-shape.z)/.0049;
        if(mainJet>.5&&lead<1.){
          float nose=length(vec2(q.x*2.12,lead));
          if(nose<d){d=nose;x=q.x*2.12;}
        }
        spark=.5+.5*sin(id*6.8-seed);
        strength*=(.74+.26*mainJet)*smoothstep(.20,.46,length(cameraPosition-world));
      }else if(info.w<1.5){
        float az=shape.x;
        float fingers=.5+.5*sin(5.*az-seed+.67*sin(3.*az));
        float crest=.36+.13*sin(3.*az+seed)+.051*cos(11.*az)+.35*fingers*fingers;
        float lip=t-crest;
        d=t/crest;
        spark=.5+.5*cos(7.*az-2.1*t);
        x=.29+.28*sin(3.*az+2.*t);
        shine=(1.-smoothstep(.002,.064,abs(lip+.032)))*(.26+.61*spark);
        shine+=.35*smoothstep(.42,.99,cos(8.*az+7.*t+seed));
        strength*=.59+.39*smoothstep(.08,.54,fingers+.5*spark);
      }else if(info.w<2.5){
        x=(q.x+.058*sin(12.*t+seed))/(.19+.72*exp(-5.*t)+.037*sin(21.*t-seed));
        float bulb=length(vec2(q.x/.31,(t-.913)/.082));
        d=min(bulb,length(vec2(x,smoothstep(.84,.91,t))));
      }else spark=.5+.5*cos(seed);
      float rim=smoothstep(.67,.98,d)*(.48+.52*spark);
      float key=1.-smoothstep(.03,.23+aa,abs(x+.39));
      float gleam=max(shine,key*(.44+.56*spark));
      float dark=1.-smoothstep(.12,.53,abs(x-.27));
      colour=mix(vec3(.008,.006,.004),vec3(.42,.44,.46),rim);
      colour+=vec3(1.,.91,.71)*(1.21*gleam+.13*spark);
      alpha=(.23+.24*rim+.56*gleam+.24*dark)*strength*(1.-smoothstep(.91-aa,1.+aa,d));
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
  // Inscribe a small wet patch in a flat triangle. Never project a disc
  // from an isolated needle or the corner of a table into the air.
  function clearance(u,v){
    const dx=v.x-u.x,dz=v.z-u.z;
    return Math.abs((x-u.x)*dz-(z-u.z)*dx)/Math.hypot(dx,dz);
  }
  for(const p of parts){
    if(!p||p.winter?.loft||p.role==='roof')continue;
    const {min,max}=p.box;
    if(max.y<=.002||min.y>=2.736||x<min.x||x>max.x||z<min.z||z>max.z)continue;
    const {index,attributes:{position}}=p.mesh.geometry;
    let y=0,radius=0;
    for(let i=0,n=index?.count??position.count;i<n;i+=3){
      a.fromBufferAttribute(position,index?index.getX(i):i);
      b.fromBufferAttribute(position,index?index.getX(i+1):i+1);
      c.fromBufferAttribute(position,index?index.getX(i+2):i+2);
      if(!ray.intersectTriangle(a,b,c,false,hit)||hit.y<=y)continue;
      y=hit.y;
      radius=Math.max(a.y,b.y,c.y)-Math.min(a.y,b.y,c.y)<.001
        ?Math.min(clearance(a,b),clearance(b,c),clearance(c,a)):0;
    }
    if(!y)continue;
    // The intact, flat pile is one continuous receiver across its mesh.
    if(p.weave==='pile')radius=Math.min(x-min.x,max.x-x,z-min.z,max.z-z);
    stack.push({p,y,radius});
  }
  return stack.sort((a,b)=>b.y-a.y);
}
const floor={y:0,radius:.72};
function contact(stack){
  for(const layer of stack){
    const p=layer.p;
    if(!p.loose&&!p.ash&&!p.shards&&!p.moved)return layer;
  }
  return floor;
}

export function leakFilm(scene,parts,{state,joints,taps},air){
  const uniforms={seconds:{value:0},front:{value:0},pressure:{value:0},air:{value:air},reduced:{value:false}};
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
  const rain=layer(taps.length+1,copies,fallVertex,fallFragment);
  const stacks=[],receivers=[];
  function supportChanged(){
    // Furniture can be struck or restored between burn ticks, even after
    // the last drop when the heat clock has gone to sleep.
    for(let i=0;i<stacks.length;i++){
      if((taps[i].flow||taps[i].load)&&contact(stacks[i])!==receivers[i])return true;
    }
    return false;
  }
  let last=-1;
  function update(camera,seconds,revision,reduced=false){
    if(!state.front||camera.position.y>2.77){
      marks.mesh.visible=rain.mesh.visible=false;last=-1;return;
    }
    uniforms.seconds.value=seconds;
    uniforms.reduced.value=reduced;
    if(last===revision&&!supportChanged())return;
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
      const {x,z,alongX,load,flow,hit,fall,age,gap,accent}=taps[i];
      if(!flow&&!load&&!hit)continue;
      receivers[i]=contact(stacks[i]??=contacts(parts,x,z));
      const {y,radius}=receivers[i];
      const impact=hit?Math.min(1,Math.sqrt(accent*9)):0;
      if(load&&radius>.012){
        marks.site.setXYZW(m,x,z,y,age);
        marks.run.setXYZW(m++,Math.min(radius,.083+.48*Math.sqrt(load)),impact,Math.min(1,load*108),0);
      }
      if(!flow&&!hit)continue;
      rain.site.setXYZW(r,x,y,z,age);
      // A negative supply encodes time since the last water left the
      // ceiling: drain the thread from above while its tail is in flight.
      const feed=flow?Math.min(1,Math.sqrt(flow*6)):(state.tail-6)*.125;
      rain.run.setXYZW(r++,feed,impact,hit?gap:fall-.125,(alongX?1:-1)*(i+1)*7.91);
    }
    if(state.steam){
      rain.site.setXYZW(r,state.hotX,Math.max(.012,Math.min(2.68,state.hotY)),state.hotZ,-1);
      rain.run.setXYZW(r++,state.steam,0,0,0);
    }
    marks.draw(m);rain.draw(r);
  }
  return {update};
}
