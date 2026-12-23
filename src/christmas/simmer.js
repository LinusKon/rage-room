import {BufferGeometry,Float32BufferAttribute,Mesh,ShaderMaterial,DoubleSide,Vector3} from 'three';

// Two thin jets escaping the lid, a fuller one when uncovered and faint
// wisps from the roasting tin. Camera-facing ribbons widen and turn into
// broken curls as the vapour cools. Their sources are the actual game parts.
export function simmer(scene,parts){
  const pot=parts.find(p=>p?.nativePart===15176),lid=parts.find(p=>p?.nativePart===15179);
  const hob=parts.find(p=>p?.nativePart===15174),bird=parts.find(p=>p?.winter?.type==='roast');
  const position=[],uv=[],id=[],index=[];
  function plume(owner,dx,dz,y,style){
    const i=position.length/3,at=owner.center;
    for(let row=0;row<=32;row++)for(let side=0;side<=1;side++){
      position.push(at.x+dx,y,at.z+dz);uv.push(side,row/32);id.push(style,i*.013);
      if(row&&side){const k=i+row*2;index.push(k-2,k-1,k,k,k-1,k+1)}
    }
  }
  plume(pot,.078,-.073,.991,0);plume(pot,-.093,-.051,.991,0);
  plume(pot,.012,.011,.967,1);plume(pot,-.025,-.027,.966,1);
  plume(bird,-.018,.073,1.105,2);plume(bird,.07,-.052,1.076,2);plume(bird,-.084,-.097,1.053,2);
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(position,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setAttribute('jet',new Float32BufferAttribute(id,2));geometry.setIndex(index);
  geometry.computeBoundingSphere();geometry.boundingSphere.radius+=.65;
  const heat=new Vector3(),time={value:0};
  const vapor=new Mesh(geometry,new ShaderMaterial({
    uniforms:{heat:{value:heat},time},transparent:true,depthWrite:false,side:DoubleSide,forceSinglePass:true,
    vertexShader:`
      attribute vec2 jet; uniform vec3 heat; uniform float time;
      varying vec3 steam;
      void main(){
        float t=uv.y,phase=jet.y*4.84+time*(1.72+.26*sin(jet.y));
        float loose=jet.x==0.?0.:1.;
        float age=t*8.7-phase;
        float bend=sin(age)+.46*sin(1.91*age+.81*phase);
        vec3 p=position;
        p.y+=t*(jet.x==2.?.265:.455);
        p.x+=t*(.066*bend+.054*t);
        p.z+=t*(.057*cos(.74*age+.3*phase)-.038*t);
        vec4 eye=modelViewMatrix*vec4(p,1.);
        eye.x+=(uv.x-.5)*(.018+.022*loose+t*(.143+.027*bend));
        steam=vec3(uv,heat[int(jet.x)]*(.73+.27*sin(age+.63*bend)));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec3 steam;
      void main(){
        float y=steam.y,x=2.*steam.x-1.;
        float density=exp(-4.8*x*x)*smoothstep(0.,.073,y)*(1.-smoothstep(.16,.97,y));
        gl_FragColor=vec4(.83,.865,.89,steam.z*density);
        #include <colorspace_fragment>
      }`,
  }));
  vapor.renderOrder=4;scene.add(vapor);
  const seated=p=>!p.loose&&!p.free&&!p.moved;
  function update(clock){
    const on=seated(pot)&&seated(hob),closed=seated(lid);
    heat.set(on&&closed?.16:0,on&&!closed?.24:0,seated(bird)?.098:0);
    time.value=clock;vapor.visible=on||heat.z>0;
  }
  return {update,get stove(){return heat.x?'covered':heat.y?'open':'off'},get roast(){return heat.z>0}};
}
