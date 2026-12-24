import {MathUtils} from 'three';

// Times in seconds. The loaded elbow, contact, and recovery all use the
// same clock as the collision query, including on a skipped render frame.
// Reach is where the feet commit, not a hit radius. A player can leave the
// line once the shoulder is loaded. Drive is the maximum forward step.
export const attacks={
  chop:  {wind:.64,draw:.69,stroke:.52,contact:.46,rest:.17,lead:-1,reach:1.22,drive:.38,across:0,    damage:55},
  sweep: {wind:.43,draw:.61,stroke:.48,contact:.39,rest:.29,lead: 1,reach:1.16,drive:.32,across:0,    damage:45},
  thrust:{wind:.49,draw:.75,stroke:.46,contact:.42,rest:.23,lead: 1,reach:1.59,drive:.73,across:0,    damage:58},
  cross: {wind:.54,draw:.78,stroke:.48,contact:.42,rest:.31,lead: 1,reach:1.31,drive:.48,across:.275, damage:48},
  rise:  {wind:.52,draw:.72,stroke:.45,contact:.47,rest:.26,lead:-1,reach:1.18,drive:.38,across:-.17, damage:42},
  hook:  {wind:.39,draw:.62,stroke:.40,contact:.43,rest:.19,lead: 1,reach:1.10,drive:.29,across:0,    damage:36},
  plunge:{wind:.76,draw:.69,stroke:.56,contact:.49,rest:.39,lead:-1,reach:1.48,drive:.64,across:0,    damage:62},
  reap:  {wind:.61,draw:.71,stroke:.52,contact:.42,rest:.33,lead: 1,reach:1.17,drive:.39,across:.195, damage:39},
};
export const rebound=.14,parryTime=.46;
const ease=t=>MathUtils.smoothstep(t,0,1);
const names=Object.keys(attacks),all=(1<<names.length)-1;

// A successful defence teaches him to try a different line. Forget the
// lesson after a clean hit; if all lines were read, keep just the last.
export function blocked(p){
  const bit=1<<names.indexOf(p.attack);
  p.reads|=bit;if(p.reads===all)p.reads=bit;
  p.streak++;p.deflected=true;
}

// Prefer opposite lines after a sidestep, a reach weapon after pursuit,
// a level change under a raised guard, a short return on a clean hit.
// No random stream to rewind and no switch on a swing number.
export function choose(p,d,slip){
  const chase=p.runIn>.85||d>1.34&&p.swings>0,burst=canFollow(p,d);
  let best=-Infinity,next;
  for(let i=0;i<names.length;i++){
    const name=names[i],a=attacks[name];
    if(p.reads&(1<<i))continue;
    let score=-2*Math.abs(d-a.reach);
    if(p.swings&&p.attack===name)score-=8;
    if(chase)score+=name==='thrust'?6:name==='plunge'?5:0;
    else if(burst)score+=name==='sweep'?6:name==='hook'?5:0;
    else if(Math.abs(slip)>.27)score+=slip>0?(name==='cross'?6:name==='reap'?5:0):(name==='rise'?6:name==='sweep'?5:0);
    else if(p.blocking)score+=name==='reap'?6:name==='rise'?5:name==='plunge'?4:0;
    else if(p.missed)score+=name==='hook'?5:name==='rise'?4:0;
    else if(!p.streak)score+=name==='chop'?6:0;
    if(p.streak){
      const last=attacks[p.attack];
      if(last.lead!==a.lead)score+=.7;
      score+=Math.abs(last.wind-a.wind)*3;
    }
    if(score>best){best=score;next=name}
  }
  return next;
}
export const windTime=p=>attacks[p.attack].wind*(p.burst?.82:1);
export const flankTime=p=>p.bait?.57:.39;
export const canFollow=(p,d)=>!!p.contact&&!p.deflected&&!p.burst&&!p.blocking&&p.runIn<=.85&&d<=1.34;

// The light hand tools can punish an exposed guard. Heavy tools need no
// opening. Contact on steel jars the grip, not the full force of the motor.
const force={spray:0,cane:1,pry:1.5,mallet:2,drill:2.5,saw:3};
const openingBonus=tool=>tool==='cane'||tool==='pry'?1:0;
export function weaponHint(tool){
  const n=force[tool],bonus=openingBonus(tool);
  if(tool==='spray')return 'Blinds · No damage';
  return bonus?`${n} HP · Counter ${n+bonus}`:`${n} HP per hit`;
}
export function takeHit(actor,event,interrupt,counter){
  const {tool,steel,zone,side}=event;
  const points=force[tool]+(interrupt||counter?openingBonus(tool):0);
  if(interrupt)actor.interrupted++;
  actor.taken=event.damage=Math.min(actor.hp,steel?Math.min(points,2):points);
  actor.hp-=actor.taken;
  actor.thump=.25;actor.zone=zone;actor.side=side;
}

// Direction is the line of the blow. The offset of that line from the
// body's axis supplies the moment, not the normal of a fold in his gown.
// duration, travel, downward load, torsion, motor frequency
const tools={
  mallet:[.56,.28,1,.87,0], axe:[.47,.19,.57,1.1,0], cane:[.4,.145,.14,1.18,0],
  pry:[.48,.17,.22,1.55,0], saw:[.52,.245,.33,1.43,9], drill:[.42,.165,.12,.96,14],
  spray:[.43,0,0,0,0],
};
const centres={head:1.57,chest:1.26,belly:.91,arm:1.19,leg:.36};
export function impulse(p,{zone,side,tool,point,variant,steel},eye,floor,interrupt){
  const [duration,travel,load,twist,hz]=tools[tool];
  const sin=Math.sin(p.yaw),cos=Math.cos(p.yaw),dx=point.x-eye.x,dz=point.z-eye.z;
  const length=Math.hypot(dx,dz),rx=point.x-p.x,rz=point.z-p.z;
  const high=MathUtils.clamp((point.y-floor-centres[zone])*(zone==='head'?6:3.2),-1,1);
  // The descending cane and its return have opposite cross-body travel.
  // Blend the contact ray with the centre line so grazing a sleeve turns
  // the shoulder rather than pulling the whole body sideways by the cuff.
  const x=p.x-eye.x,z=p.z-eye.z,span=Math.hypot(x,z);
  const across=tool==='cane'?(variant===1?.25:variant===2?0:variant===3?-.29:-.19):0;
  const vx=.64*(span?x/span:-sin)+(length?(.36*dx-across*dz)/length:0);
  const vz=.64*(span?z/span:-cos)+(length?(.36*dz+across*dx)/length:0);
  const speed=Math.hypot(vx,vz),ux=vx/speed,uz=vz/speed;
  const moment=MathUtils.clamp((rz*ux-rx*uz)/.24,-1,1);
  const leverage=(.3*side+.7*moment)*twist;
  // A glancing hit to an extremity turns him more than it propels him.
  // A committed attack has taken his weight off the back foot.
  const distance=travel*(steel?.42:zone==='arm'?.66:zone==='leg'?.82:1)*(interrupt?1.23:1);
  return {tool,zone,side,duration,load,hz,high,leverage,dx:ux*distance,dz:uz*distance,
    lateral:ux*cos-uz*sin,front:-ux*sin-uz*cos};
}

// Stop on the rear foot, then bring up the other foot to catch the mass.
// Incremental displacement lets furniture arrest the body mid-stumble.
export function travel(t){
  // The root already has momentum at impact. Brake on the first plant;
  // only the last few centimetres belong to the catch-up step.
  const u=Math.min(1,t/.44);
  return .86*u*(2-u)+.14*ease((t-.31)/.38);
}

// Capture the current action when a player interrupts a cut. The rig can
// unwind from that exact arm position rather than snapping back to guard.
export function action(p,out={}){
  const {mode,age,attack,missed}=p,{stroke,contact}=attacks[attack];
  const caught=mode==='parry'&&age<rebound;
  const shift=mode==='flank'?Math.sin(Math.PI*age/flankTime(p)):0;
  out.weave=p.direction*shift;
  out.attack=shift&&p.bait?(p.direction>0?'chop':'sweep'):attack;
  out.windup=mode==='windup'?age/windTime(p):p.bait?.49*shift:0;
  const stop=p.contact?.phase??contact,rest=mode==='recover'?age/restTime(p):0;
  // Carry an overextended miss onto the front leg into recovery.
  out.slash=caught?stop:mode==='slash'?Math.min(missed?.78:1,Math.max(.0001,age/stroke)):
    mode==='lost'?Math.min(1,stop+age/stroke):missed&&mode==='recover'?.78+.22*ease(rest/.66):0;
  out.parry=caught?ease(age/rebound):mode==='parry'?1-ease((age-rebound)/(parryTime-rebound)):0;
  out.guard=caught?out.parry:0;
  const since=mode==='lost'?age:age-stop*stroke;
  out.press=p.damage&&(mode==='slash'||mode==='lost')?ease(since/.049)*(1-ease((since-.055)/.144)):0;
  out.recover=Math.sin(Math.PI*rest)*(missed?1.32:.74);
  out.missed=missed;
  return out;
}

// A miss carries the blade past centre. Give the player a longer opening
// while Bruno hauls himself back up over his front knee.
export const restTime=p=>p.contact&&!p.deflected&&!p.burst?.12:
  attacks[p.attack].rest+(p.missed?.46:p.deflected?.24:p.burst?.32:0);
