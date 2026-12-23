import {MathUtils,Raycaster,Vector3} from 'three';
import {nearestSurface} from '../game/picking.js';

export const committed=p=>p.mode==='windup'||p.mode==='slash'||p.mode==='parry';
// After a miss or a parry the opening belongs to the player, not the
// second attacker. A challenger can move but cannot steal this window.
export const busy=p=>committed(p)||p.mode==='recover'&&p.age<(p.opening?.31:.16)||
  p.mode==='stun'&&p.age<.18;

export function watch(a,dx,dz,dt){
  const turn=Math.atan2(dx,dz)-a.yaw,angle=Math.atan2(Math.sin(turn),Math.cos(turn));
  if(Math.abs(angle)>.0001)a.yaw+=angle*(1-Math.exp(-dt*10));
  return Math.abs(angle);
}

export function fightSpace({camera,input,room},path,bruno,santa){
  const ray=new Raycaster(),front=nearestSurface(ray),walls=room.loft.enclosure();
  const eye=new Vector3(),socket=new Vector3(),joint=new Vector3(),corner=new Vector3();
  const {feet}=input,level=room.loft.level;
  function facing(a,cos=.33){
    camera.getWorldDirection(eye);
    const x=a.x-feet.x,z=a.z-feet.z;
    return eye.x*x+eye.z*z>cos*Math.hypot(x,z);
  }
  function bearing(a){
    if(facing(a,.66))return '';
    const x=a.x-feet.x,z=a.z-feet.z,side=eye.x*z-eye.z*x;
    return Math.abs(side)<.49*Math.hypot(x,z)?'↓':side<0?'←':'→';
  }
  function rival(a){
    const b=a===bruno?santa:bruno;
    return b.escaped||b.mode==='flee'||b.state==='flee'?null:b;
  }
  // Use the same furniture raster for impulses and steps. Slide around
  // the other fighter's shoulder without putting him in the flood field.
  function recoil(a,dx,dz,pursuing=false){
    const b=rival(a),x=a.x,z=a.z;
    path.recoil(a,dx,dz);
    if(!b||(a.x-b.x)**2+(a.z-b.z)**2>=.69**2)return;
    const rx=x-b.x,rz=z-b.z,d=Math.hypot(rx,rz);
    if((a.x-b.x)**2+(a.z-b.z)**2>=d*d)return;
    a.x=x;a.z=z;
    let side=(dx*rz-dz*rx)/d;
    if(pursuing)side=(side<0?-1:1)*Math.hypot(dx,dz);
    path.recoil(a,side*rz/d,-side*rx/d);
    if((a.x-b.x)**2+(a.z-b.z)**2<Math.min(.69,d)**2){a.x=x;a.z=z}
  }
  function move(a,x,z,distance){
    const b=rival(a),x0=a.x,z0=a.z;
    const moved=path.move(a,x,z,distance);
    if(!moved||!b||(a.x-b.x)**2+(a.z-b.z)**2>=.69**2)return moved;
    const dx=a.x-x0,dz=a.z-z0;
    a.x=x0;a.z=z0;recoil(a,dx,dz,true);
    return Math.hypot(a.x-x0,a.z-z0);
  }
  function drive(a,forward,across,d){
    const sin=Math.sin(a.yaw),cos=Math.cos(a.yaw),advance=Math.min(forward,Math.max(0,d-.61));
    const x=a.x,z=a.z,dx=sin*advance+cos*across,dz=cos*advance-sin*across;
    const towards=(feet.x-x)*dx+(feet.z-z)*dz;
    const scale=towards>0?Math.min(1,Math.max(0,d-.515)*d/towards):1;
    recoil(a,dx*scale,dz*scale);
    return Math.hypot(a.x-x,a.z-z);
  }
  // The partner works from the wing, not from directly behind the blade
  // or all the way behind the player. Open the lane, check the step,
  // then cut back in. Use the visitor's feet, never their camera yaw.
  function wing(a,d,dt){
    const b=rival(a);
    if(!b)return 0;
    const dx=feet.x-a.x,dz=feet.z-a.z,rx=feet.x-b.x,rz=feet.z-b.z;
    const bearing=Math.atan2(dz*rx-dx*rz,dx*rx+dz*rz);
    const boxer=a===santa,side=Math.sign(bearing)||(boxer?1:-1);
    const beat=bruno.time*(boxer?4.6:3.4)+(boxer?1.16:0);
    const angle=side*(.84+.21*Math.sin(beat));
    const radius=(boxer?1.36:1.29)+.14*Math.cos(beat);
    const reach=MathUtils.clamp((d-radius)*4.8,-.93,1.14);
    const across=MathUtils.clamp((angle-bearing)*d*5.5,-1.42,1.42);
    // Don't turn a sideways shuffle into a lunge through the player
    // when they pass close by. Drive owns clearance and live furniture.
    if(watch(a,dx,dz,dt)>1)return 0;
    return drive(a,dt*reach,dt*across,d);
  }
  // Measured travel, not steering intent. A blocked boot stays still;
  // a committed strike or a stagger already has its own planted motion.
  function cadence(f,a,dx,dz,dt,engaged){
    const k=1-Math.exp(-14*dt),moving=engaged&&!committed(f)&&dt>0;
    const sin=Math.sin(a.yaw),cos=Math.cos(a.yaw);
    f.drift+=((moving?(dx*cos-dz*sin)/dt:0)-f.drift)*k;
    f.advance+=((moving?(dx*sin+dz*cos)/dt:0)-f.advance)*k;
    f.ready+=((engaged?1:0)-f.ready)*k;
  }
  function clear(from,x,y,z){
    const r=ray.ray;
    r.origin.copy(from);r.direction.set(x-from.x,y-from.y,z-from.z);
    ray.far=r.direction.length()-.01;
    if(ray.far<=0)return true;
    r.direction.normalize();
    for(const {box} of walls)if(r.intersectBox(box,corner)&&corner.distanceToSquared(from)<ray.far**2)return false;
    return !front(room.selected)&&!front(room.scenery);
  }
  function rivalClear(a,target){
    const b=rival(a);
    if(!b)return true;
    const dx=target.x-a.x,dz=target.z-a.z;
    const t=MathUtils.clamp(((b.x-a.x)*dx+(b.z-a.z)*dz)/Math.max(dx*dx+dz*dz,1e-9),0,1);
    return (a.x+dx*t-b.x)**2+(a.z+dz*t-b.z)**2>=.32**2;
  }
  function lane(a){
    return rivalClear(a,feet)&&clear(socket.set(a.x,level+1.38,a.z),feet.x,level+1.38,feet.z);
  }
  // From the top of the boot down to the tread. A window or fitting
  // reached after a sidestep takes the blow instead of the player.
  function bootProp(boot,point){
    const r=ray.ray;
    r.origin.setFromMatrixPosition(boot.elbow.matrixWorld);
    r.direction.subVectors(point,r.origin);
    ray.far=r.direction.length();r.direction.normalize();
    const hit=front(room.selected),part=hit?.object.userData.part;
    if(!part?.winter?.loft||!rivalClear(santa,hit.point))return;
    const {x,y,z}=hit.point;
    if(clear(socket.setFromMatrixPosition(boot.shoulder.matrixWorld),x,y,z))return hit;
  }
  function exposed(a,{shoulder,elbow,wrist},point){
    // A tip across a door jamb does not count if the elbow, wrist or
    // the body-to-body line would have passed through the solid return.
    if(!lane(a)||!clear(point,feet.x,point.y,feet.z))return false;
    socket.setFromMatrixPosition(shoulder.matrixWorld);
    joint.setFromMatrixPosition(elbow.matrixWorld);
    if(!clear(socket,point.x,point.y,point.z)||!clear(socket,joint.x,joint.y,joint.z))return false;
    socket.setFromMatrixPosition(wrist.matrixWorld);
    return clear(joint,socket.x,socket.y,socket.z)&&clear(socket,point.x,point.y,point.z);
  }
  return {facing,bearing,move,drive,recoil,lane,exposed,bootProp,wing,cadence};
}

// Also test the key of full extension if the display skipped over it.
export function swept(probe,first,last,stroke,contact){
  const count=Math.ceil((last-first)*stroke*80);
  let previous=first;
  for(let i=1;i<=count;i++){
    const phase=first+(last-first)*i/count;
    if(previous<contact&&phase>contact&&probe(contact)||probe(phase))return true;
    previous=phase;
  }
  return false;
}
