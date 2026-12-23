import * as T from 'three';
import {extension} from './stroke-speed.js';

const {degToRad, smoothstep} = T.MathUtils;
const tau = 2*Math.PI;
const socket = new T.Vector3(-.006,.032,-.081);
const angles = (x,y,z) => new T.Quaternion().setFromEuler(
  new T.Euler(degToRad(x),degToRad(y),degToRad(z),'YXZ'));

export const caneGrip = [.755,.85,socket.x,socket.z];
export const caneHold = {
  at:new T.Vector3(.235,-.154,-.421),
  rest:angles(-12,20,-3), work:angles(-55,24,10),
};

// The high cut and rising return in the two POV takes cross the sight
// in opposite directions. Rotate the work pose about the *view* axis:
// the same vertex still leads the crook at contact for all four lines.
const Z=new T.Vector3(0,0,1);
function stroke(speed,draw,turn,from,loaded,to,loose){
  const contact=new T.Quaternion().setFromAxisAngle(Z,degToRad(turn)).multiply(caneHold.work);
  return {speed,draw,contact,from:new T.Vector3(...from),loaded,to:new T.Vector3(...to),loose};
}
const strokes=[
  stroke('diagonal',.176,11, [.273,-.031,-.405],angles(-12,10,-22), [.006,-.159,-.465],angles(-31,11,73)),
  stroke('return',.217,32, [.021,-.133,-.437],angles(-34,16,78), [.256,-.04,-.451],angles(-19,11,-18)),
  stroke('thrust',.164,-9, [.247,-.166,-.341],angles(-45,24,6), [.145,-.083,-.541],angles(-58,14,3)),
  stroke('sweep',.194,24, [.302,-.113,-.411],angles(-21,3,-27), [-.019,-.062,-.47],angles(-30,18,51)),
];
const crown=new T.Vector3();
export function strikeCane(index,phase,contact,wrist,rotation,idle,tip,recoil){
  if(phase>=1){wrist.copy(idle);rotation.copy(caneHold.rest);return}
  const p=strokes[index],follow=.66;
  crown.copy(tip).applyQuaternion(p.contact).negate();crown.z-=.77;
  if(phase<p.draw){
    const t=smoothstep(phase,0,p.draw);
    wrist.lerpVectors(idle,p.from,t);rotation.slerpQuaternions(caneHold.rest,p.loaded,t);
  }else if(phase<contact){
    const t=extension(p.speed,(phase-p.draw)/(contact-p.draw));
    wrist.lerpVectors(p.from,crown,t);rotation.slerpQuaternions(p.loaded,p.contact,t);
  }else if(phase<follow){
    const t=smoothstep(phase,contact,follow)*(1-.38*recoil);
    wrist.lerpVectors(crown,p.to,t);rotation.slerpQuaternions(p.contact,p.loose,t);
    wrist.z+=.054*recoil;
  }else{
    const t=smoothstep(phase,follow,1);
    wrist.lerpVectors(p.to,idle,t);wrist.y-=.032*Math.sin(Math.PI*t);
    rotation.slerpQuaternions(p.loose,caneHold.rest,t);
  }
}

// Cut the stripes through the silhouette, so the glass of either wheel shows through.
export const caneIcon = `<g transform="translate(-4 0) rotate(30 32 32)">
  <path fill-rule="evenodd" d="M48 55a5.5 5.5 0 0 1-11 0V21a7 7 0 0 0-14 0v4a5.5 5.5 0 0 1-11 0v-4a18 18 0 0 1 36 0Z
    M38 51l9-5v5l-9 5Zm0-10 9-5v5l-9 5Zm0-10 9-5v5l-9 5Zm0-10 8-5 1 5-9 5Z
    M36 15l2-9 5 4-4 7Zm-6-2-6-8 6-1 4 9ZM23 16l-9-1 3-5 9 3ZM13 26v-5l9-4v5Z"/>
</g>`;

// U follows the pull of the sugar, not the centreline. Keep faint drawn fibres
// in the glaze; the arm shader reads their high-pass relief in packed alpha.
function peppermint() {
  const side=256, pixels=new Uint8Array(side*side*4);
  const band=(x,width)=>1-smoothstep(Math.abs(x),width-.004,width+.004);
  for(let j=0;j<side;j++) {
    const v=(j+.5)/side, shell=smoothstep(Math.min(v,1-v),.001,.017);
    for(let i=0;i<side;i++) {
      const u=(i+.5)/side, a=tau*u;
      const x=u-.5+.007*Math.sin(v*41+a)+.003*Math.sin(v*104-a*3);
      const red=shell*(band(x,.164)+band(x-.257,.022)+band(x-.332,.014));
      const silk=.48*Math.sin(39*a+2*Math.sin(v*28))+.31*Math.cos(73*a-v*29)+.21*Math.sin(14*a+v*44);
      const tone=5*silk+3*Math.cos(a*3+v*31);
      const k=(j*side+i)*4;
      pixels[k]=Math.min(255,254-38*red+tone);
      pixels[k+1]=244-231*red+tone;
      pixels[k+2]=222-191*red+tone;
      pixels[k+3]=192+13*silk+4*red;
    }
  }
  const map=new T.DataTexture(pixels,side,side);
  map.colorSpace=T.SRGBColorSpace;
  map.wrapS=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}

// One continuous sweep in millimetres. Carry the cross-section around the
// bend without a Frenet-frame flip, then tuck the ribbons into both ends.
function crook() {
  const sides=48, stem=217, tail=110, radius=56, arc=Math.PI+.085, end=38;
  const bend=radius*arc, span=tail+stem+bend+end, cap=16.5*Math.PI/2;
  const pos=[], normal=[], uv=[], index=[];
  function ring(s, bevel=0) {
    const t=s-tail-stem, a=T.MathUtils.clamp(t/radius,0,arc);
    const run=t<0?t:Math.max(0,t-bend);
    const c=Math.cos(a), h=Math.sin(a), cs=Math.cos(bevel), sn=Math.sin(bevel);
    const length=s+16.5*bevel, v=(length+cap)/(span+2*cap);
    const twist=length/79+.026*Math.sin(length*.051)+.013*Math.cos(length*.094);
    const width=16.5+.26*Math.sin(s*.073)+.19*Math.cos(s*.115)+.95*smoothstep(s,tail+80,tail+stem);
    const x=radius*(c-1)-h*(run+width*sn), y=stem+radius*h+c*(run+width*sn);
    const start=pos.length/3;
    for(let j=0;j<=sides;j++) {
      const u=j/sides, theta=tau*u, dx=Math.cos(theta), dz=Math.sin(theta);
      const r=cs*(width+.17*cs*Math.sin(theta*2+length*.03));
      pos.push(x+r*c*dx,y+r*h*dx,r*dz);
      normal.push(c*dx*cs-h*sn,h*dx*cs+c*sn,dz*cs);
      uv.push(u+twist,v);
      if(!start||!j) continue;
      const b=start+j, p=b-sides-1;
      if(v<1) index.push(p-1,b-1,b);
      if(start>sides+1) index.push(p-1,b,p);
    }
  }
  for(let i=-7;i<0;i++) ring(0,i*Math.PI/14);
  for(let i=0;i<=48;i++) ring((tail+stem)*i/48);
  for(let i=1;i<=44;i++) ring(tail+stem+bend*i/44);
  for(let i=1;i<=6;i++) ring(tail+stem+bend+end*i/6);
  for(let i=1;i<=7;i++) ring(span,i*Math.PI/14);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(index);
  return g.rotateY(degToRad(-26));
}

export function candyCane(native) {
  const source=native.get('Enamel');
  const glaze=source?source.clone():new T.MeshStandardMaterial();
  if(source) {
    glaze.onBeforeCompile=source.onBeforeCompile;
    glaze.defines={...source.defines,PACKED_HEIGHT:1};
  }
  glaze.color.set(0xffffff);
  glaze.metalness=0;
  glaze.roughness=.19;
  glaze.map=peppermint();
  const root=new T.Group(), geometry=crook();
  root.name='cane';
  root.position.copy(socket);
  root.scale.setScalar(.001);
  root.add(new T.Mesh(geometry,glaze));

  // The crown, not the curled-back end, reaches the target first. Return that
  // exact surface point in wrist space for strikePose's contact and pivot.
  const forward=new T.Vector3(0,0,-1).applyQuaternion(caneHold.work.clone().invert());
  const p=new T.Vector3(), tip=new T.Vector3(), vertices=geometry.attributes.position;
  let far=-Infinity;
  for(let i=0;i<vertices.count;i++) {
    const reach=p.fromBufferAttribute(vertices,i).dot(forward);
    if(reach>far) {far=reach;tip.copy(p)}
  }
  tip.multiply(root.scale).add(socket);
  return {root,tip};
}

// Ballistic paths are functions of age. Undo only needs a handful of source
// positions and ages, never copies of the complete instance buffers.
export function sugarBurst(scene) {
  const perHit=28, lifetime=.54;
  const bursts=Array.from({length:4},()=>({age:lifetime}));
  const capacity=perHit*bursts.length;
  const geometry=new T.OctahedronGeometry(1);
  const pos=geometry.attributes.position;
  for(let i=0;i<pos.count;i++) {
    const y=pos.getY(i);
    pos.setXYZ(i,pos.getX(i)+.32*y,y>0?1.3*y:.57*y,.62*pos.getZ(i));
  }
  geometry.computeVertexNormals();
  const colors=new T.InstancedBufferAttribute(new Float32Array(4*capacity),4).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('color',colors);
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.24,transparent:true,depthWrite:false});
  const chips=new T.InstancedMesh(geometry,material,capacity);
  chips.instanceMatrix.setUsage(T.DynamicDrawUsage);
  chips.name='sugar';
  chips.frustumCulled=false;
  chips.count=0;
  chips.visible=false;
  scene.add(chips);
  const pose=new T.Object3D(), red=new T.Color(0xeb1028), ivory=new T.Color(0xfff4e0);
  const paths=Array.from({length:perHit},(_,i)=>({
    angle:2.399963*i, radius:.55+1.5*((i*.414214)%1),
    speed:.36+.93*((i*.732051)%1), life:lifetime-.19*((i*.323607)%1),
    size:.003+.008*((i*.618034)%1)**2, spin:13+22*((i*.236068)%1),
    color:i%5<2?red:ivory,
  }));

  function draw() {
    let n=0;
    for(const b of bursts) {
      const t=b.age;
      if(t>=lifetime) continue;
      for(const p of paths) {
        if(t>=p.life) continue;
        const a=p.angle+b.turn, side=p.radius*Math.cos(a), up=.84+p.radius*Math.sin(a);
        const run=.009+p.speed*t, across=(t+.004)*side;
        pose.position.set(b.x+run*b.nx+across*b.nz,b.y+up*(t+.004)-4.905*t*t,b.z+run*b.nz-across*b.nx);
        pose.rotation.set(a+t*p.spin,t*21-a,.72*a-t*p.spin);
        const fade=1-smoothstep(t,.58*p.life,p.life), size=p.size*(.62+.38*fade);
        pose.scale.set(size,size*(.63+p.speed),size);
        pose.updateMatrix();
        chips.setMatrixAt(n,pose.matrix);
        colors.setXYZW(n++,p.color.r,p.color.g,p.color.b,fade);
      }
    }
    chips.count=n;
    chips.visible=n>0;
    if(n) chips.instanceMatrix.needsUpdate=colors.needsUpdate=true;
  }
  function hit({point,nx,nz,seed=0}) {
    let b=bursts[0];
    for(const slot of bursts) if(slot.age>b.age) b=slot;
    b.age=0;
    b.x=point.x;b.y=point.y;b.z=point.z;
    b.nx=nx;b.nz=nz;
    b.turn=seed%97+b.x*21+b.y*33+b.z*13;
    draw();
  }
  function step(dt) {
    if(!chips.count) return;
    for(const b of bursts) b.age=Math.min(lifetime,b.age+dt);
    draw();
  }
  function clear() {
    for(const b of bursts) b.age=lifetime;
    chips.count=0;
    chips.visible=false;
  }
  function snapshot() {
    return bursts.map(b=>b.age<lifetime?{...b}:null);
  }
  function restore(state) {
    clear();
    for(let i=0;i<bursts.length;i++) if(state[i]) Object.assign(bursts[i],state[i]);
    draw();
  }
  return {hit,step,clear,snapshot,restore,get count(){return chips.count}};
}
