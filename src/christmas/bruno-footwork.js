import {MathUtils} from 'three';
import {attacks} from './bruno-motion.js';

// A plant is a world-space ankle, not an animation offset travelling with
// the character. Only one sole leaves the floor at a time. The swing foot
// predicts the next plant from actual travel, including a turn round a chair.
export function footwork(legs){
  const feet=legs.map(({home},i)=>({home,s:i?1:-1,x:0,z:0,yaw:0,lift:0,toe:0}));
  const step={index:-1,phase:0,duration:0,fromX:0,fromZ:0,fromYaw:0,toX:0,toZ:0,height:0,roll:0,shuffle:false};
  let planted=false;
  function advance(p,dt,vx,vz){
    const sin=Math.sin(p.yaw),cos=Math.cos(p.yaw),{mode,age,impact}=p;
    const speed=Math.hypot(vx,vz),moving=speed>0,{lead,across}=attacks[p.attack];
    const running=mode==='flee',lunge=mode==='slash'&&(p.attack==='thrust'||p.attack==='plunge');
    const circling=mode==='flank',crossing=mode==='windup'&&across*lead>0;
    const stalking=circling||mode==='chase'||mode==='hold'||mode==='recover';
    const acrossSpeed=vx*cos-vz*sin,forward=vx*sin+vz*cos;
    const shuffle=stalking&&Math.abs(acrossSpeed)>Math.abs(forward);
    // A short explosive drive can peak above running speed. Cap the
    // predicted ankle offset, not the root displacement.
    const predict=Math.min(.115,.235/Math.max(speed,.01));
    const retreat=mode==='parry',hurt=mode==='stun'||mode==='yielded';
    const t=hurt?age/impact.duration:0,stumble=hurt&&impact.tool!=='spray'&&t<.48;
    const brace=mode==='windup'||mode==='slash'||retreat;
    const long=brace&&(p.attack==='thrust'||p.attack==='sweep');
    let furthest=.044**2,index=-1;
    for(let i=0;i<2;i++){
      const f=feet[i],{home,s}=f;
      const x=p.x+cos*home.x+sin*home.z,z=p.z-sin*home.x+cos*home.z;
      if(!planted||mode==='idle'){
        f.x=x;f.z=z;f.yaw=p.yaw;f.lift=f.toe=0;
      }
      // Load the trailing heel before the cut. After a blow step back
      // on the unloaded side first; the other knee takes the compression.
      const catchStep=stumble&&s===p.side,back=retreat&&s===-lead;
      // Step out with the outside foot first. Keep the base wide as the
      // hips sink into the low return, then draw the inside foot after it.
      const outside=shuffle?s*acrossSpeed>0:circling&&s===p.direction;
      const widen=outside?.093:long?.066:brace&&p.attack==='reap'?.084:0;
      const width=s*(widen||(catchStep?.078:crossing?-.052:brace?.038:stalking?.048:0));
      const reach=back?-.15:long?(s===lead?.23:-.17):brace?(s===lead?(lunge?.17:.13):-.095):
        catchStep?-.085:stalking?.068*s*(1-MathUtils.smoothstep(speed,1,2)):0;
      // A lunge already reaches forward in the stance. Adding a full
      // running stride on top would pull the hips down onto a straight knee.
      const anticipation=brace&&reach>0&&forward>0?Math.min(predict,(.33-reach)/forward):predict;
      f.tx=x+cos*width+sin*reach+anticipation*vx;
      f.tz=z-sin*width+cos*reach+anticipation*vz;
      if(catchStep){
        const ahead=Math.max(0,.94-t*2.8);
        f.tx+=impact.dx*ahead;f.tz+=impact.dz*ahead;
      }
      const error=(f.tx-f.x)**2+(f.tz-f.z)**2;
      if(error>furthest){furthest=error;index=i}
    }
    planted=true;
    if(mode==='idle')step.index=-1;
    if(step.index<0&&index>=0){
      const f=feet[index];
      step.index=index;step.phase=0;step.fromX=f.x;step.fromZ=f.z;step.fromYaw=f.yaw;
      step.toX=f.tx;step.toZ=f.tz;step.shuffle=stalking;
      step.duration=moving?MathUtils.clamp(.36/speed,.112,.218):stumble||retreat?.15:.175;
      step.height=stumble&&p.zone==='leg'&&f.s===p.side?.158:moving?(running?.126:shuffle||retreat?.062:.091):stumble?.093:.052;
      step.roll=shuffle?.25:forward<0?-.63:1;
    }
    let landed=false;
    if(step.index>=0){
      const f=feet[step.index];
      if(moving)step.duration=Math.min(step.duration,Math.max(.112,.36/speed));
      const u=step.phase=Math.min(1,step.phase+dt/step.duration),a=MathUtils.smoothstep(u,0,1);
      // Keep the swing ankle's momentum when the root stops or reverses.
      // A hard plant can correct a short step, not teleport a foot in air.
      const steer=step.shuffle||retreat||hurt?1-Math.exp(-26*dt):1;
      step.toX+=steer*(f.tx-step.toX);step.toZ+=steer*(f.tz-step.toZ);
      f.x=MathUtils.lerp(step.fromX,step.toX,a);f.z=MathUtils.lerp(step.fromZ,step.toZ,a);
      const delta=p.yaw-step.fromYaw;
      f.yaw=step.fromYaw+a*Math.atan2(Math.sin(delta),Math.cos(delta));
      const arc=4*u*(1-u),loft=step.shuffle?arc*arc:arc;
      f.lift=step.height*loft;f.toe=step.roll*loft*(.23-.43*u);
      if(u===1){
        landed=(f.x-step.fromX)**2+(f.z-step.fromZ)**2>.12**2;
        step.index=-1;
      }
    }
    for(const f of feet){
      const x=f.x-p.x,z=f.z-p.z;
      f.side=x*cos-z*sin-f.home.x;f.forward=x*sin+z*cos-f.home.z;
      f.turn=f.yaw-p.yaw;
    }
    return landed;
  }
  return {feet,advance,
    stop(){step.index=-1;for(const f of feet)f.lift=f.toe=0},
    snapshot:()=>({planted,step:{...step},feet:feet.map(f=>({...f}))}),
    restore(state){planted=state.planted;Object.assign(step,state.step);feet.forEach((f,i)=>Object.assign(f,state.feet[i]))}};
}
