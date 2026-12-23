import * as T from 'three';
import {nearestSurface} from '../game/picking.js';
import {footfall,penumbra} from './ringside.js';
import {sparkling} from './sparkling.js';
import {reactionTrack} from './party-reactions.js';
import {boxingStep} from './santa-motion.js';

const {smoothstep,clamp,lerp}=T.MathUtils;
const approach=(a,b,k)=>Math.abs(a-b)<.0005?b:a+(b-a)*k;
const stride=1.34,transfer=.52,stepOut=.29,riseTime=1.04;

// Face diagonally into the gap at the short end of the coffee table. First
// bring the hips over both planted boots, then step clear of the sofa rail.
function rise(a,t){
  a.stand=t;a.sit=1-smoothstep(t,.13,.62);a.stepOut=smoothstep(t,.57,1);
  const distance=transfer*(1-a.sit)+stepOut*a.stepOut;
  a.x=3.33+Math.sin(a.yaw)*distance;a.z=2.165+Math.cos(a.yaw)*distance;
}
function plant(foot,a,j,shadow,path,boxing){
  if(!boxing){
    const phase=(a.phase+.5*j)%1,u=Math.max(0,(phase-.36)/.64);
    const arc=Math.sin(Math.PI*u)*a.run;
    const z=u?-.18+.36*u*u*(3-2*u)-.64*u*(1-u)*(1-2*u):.18-phase;
    foot.forward=lerp(foot.z,100*a.stride*z,a.run);
    foot.roll=arc*(.83-1.24*u);foot.lift=arc*14*(1.41-.82*u);
    foot.spread=foot.turn=0;
  }
  if(a.stand<1){
    const step=j?smoothstep(a.stand,.56,.79):smoothstep(a.stand,.77,1);
    foot.forward+=100*(transfer*a.sit+stepOut*(step-a.stepOut));
    foot.lift+=3.8*Math.sin(Math.PI*step);
  }
  const yaw=a.yaw+foot.turn;
  const x=(foot.x+foot.spread)*.01,d=foot.forward*.01;
  const sin=Math.sin(a.yaw),cos=Math.cos(a.yaw);
  const sx=a.x+cos*x+sin*d+.07*(foot.turn?Math.sin(yaw):sin);
  const sz=a.z-sin*x+cos*d+.07*(foot.turn?Math.cos(yaw):cos);
  const floor=path.floorAt(sx,sz,a.floor),height=100*(floor-a.floor),changed=height!==foot.rise;
  foot.rise=height;
  shadow.position.set(sx,floor+.002,sz);shadow.rotation.z=yaw+Math.PI*.5;
  const size=.46*(1-smoothstep(foot.lift,3,35));
  shadow.visible=!a.escaped&&size>0;
  shadow.scale.set(size,.8*size,1);
  return changed;
}

export function stageParty(group,{water,santa},parts,speech,game,path){
  const {room,reduced,input}=game,{level}=room.loft;
  const furniture=new Map(parts.map(p=>[p.winter.key,p]));
  const intact=(key,third)=>{
    const p=furniture.get(key);
    return !(third===undefined?p:p.shards?.[third]??p).loose;
  };
  const supported=()=>intact('salon-sofa-seat-2')&&intact('salon-sofa-rail');
  water.bind(furniture);
  const drinks=sparkling(group,furniture,level,reduced),{root,legs,fists}=santa;
  const temp={floor:level,yaw:-.93,state:'seated',age:0,phase:0,stride,run:0,bank:0,steps:0,
    escaped:false,waiting:false,berth:-1,spoken:0,called:false,farewell:false,ho:0,hoKey:null,nextHo:0,taunt:false};
  rise(temp,0);
  const home={...temp},boxingPose={};
  const p={time:0,agency:false,startle:null,revealAt:null,wake:null};
  const point=new T.Vector3(),ray=new T.Raycaster(),front=nearestSurface(ray),walls=room.loft.enclosure();
  const shade=penumbra(),shades=[shade,shade.clone()],targets=[],hits=[];
  const head=root.getObjectByName('Head'),pelvis=root.getObjectByName('Pelvis');
  root.traverse(o=>{if(o.isMesh)targets.push(o)});
  water.root.position.y=level;group.add(root,...shades,water.root);
  let track=reactionTrack();
  const rising=()=>temp.state!=='seated'&&temp.stand<1;
  function inSight(){
    const r=ray.ray;
    r.origin.set(0,0,8).applyMatrix4(head.matrixWorld);
    r.direction.subVectors(input.feet,r.origin);
    ray.far=r.direction.length()-.01;
    if(ray.far<=0)return true;
    r.direction.normalize();
    for(const wall of walls)if(r.intersectBox(wall.box,point)&&point.distanceToSquared(r.origin)<ray.far**2)return false;
    return !front(room.scenery)&&!front(room.selected);
  }
  // A swept kick samples both the stance and the moving boot at that
  // instant, not the ankles from the last rendered frame.
  function feet(fight,sweeping=false){
    if(fight)boxingStep(legs,temp,fight,sweeping?null:p.time);
    else temp.planted=false;
    const right=plant(legs[0],temp,0,shades[0],path,fight);
    return plant(legs[1],temp,1,shades[1],path,fight)||right;
  }
  function sample(fight,sweeping=false){
    if(sweeping&&fight.attack==='kick')feet(fight,true);
    root.position.set(temp.x,temp.floor,temp.z);root.rotation.y=temp.yaw;
    Object.assign(boxingPose,track.frame);boxingPose.fight=fight;boxingPose.sit=temp.sit;
    santa.pose(boxingPose);root.updateMatrixWorld(true);
  }
  function animate(eye,restoring=false,boxing=null){
    const time=reduced.matches?0:p.time;
    let changed=water.update(time,intact,reduced.matches?null:p.wake,p.time);
    if(temp.escaped&&!root.visible)return changed;
    root.userData.fleeing=temp.state==='flee';
    root.visible=!temp.escaped;
    const moved=feet(boxing);
    const angle=Math.atan2(eye.x-temp.x,eye.z-temp.z)-temp.yaw;
    const look=clamp(Math.atan2(Math.sin(angle),Math.cos(angle)),-.97,.97);
    if(restoring||track.sample(p.time,time,look,speech,temp,eye)||moved||boxing||temp.state==='flee'||temp.escaped){
      sample(boxing);changed=true;
    }
    return changed||track.active(p.time);
  }
  function reveal(at){p.revealAt=p.time;track.trigger(p.time,'door',at,temp)}
  function notice(){
    if(p.startle!==null)return;
    p.startle=p.time;track.trigger(p.time,'sight',input.feet,temp);
  }
  function react(key,point){
    const at=point??furniture.get(key)?.center??input.feet;
    if(/^spa-(?:jet|tub|grip|headrest|drain|duck|wing|salt)/.test(key)){
      p.wake={x:at.x,z:at.z,time:p.time};
    }
    if(temp.escaped||temp.state==='flee')return;
    if(key.startsWith('santa-')||/^vanity-(?:envelope|pay|seal|case|glove)/.test(key))p.agency=true;
    if(temp.state==='seated'||key==='fight')track.trigger(p.time,key,at,temp);
    if(key!=='fight'&&p.startle!==null)temp.taunt=true;
  }
  // Santa's stance already corrects the boot height at each sole. The
  // root stays on the salon datum; query the pile separately for audio.
  function bootStep(weight){
    footfall(game,temp,++temp.steps,weight,path.floorAt(temp.x,temp.z,temp.floor));
  }
  function advance(dt,eye){
    const a=temp,{x,z}=a;
    a.age+=dt;
    const stairs=a.floor<level-.01?1:z>room.loft.wingEnd?smoothstep(x,room.loft.sill-.12,room.loft.sill+.26):0;
    a.stride=lerp(stride,.84,stairs);
    const pace=lerp(2.27,1.72,stairs)*(.24+.76*smoothstep(a.age,0,.39));
    const moved=path.escape(a,pace*dt,eye);
    if(a.escaped){a.state='escaped';a.run=a.bank=0;speech.stop();return}
    let turn=0;
    if(moved>0){
      const delta=Math.atan2(a.x-x,a.z-z)-a.yaw;
      turn=Math.atan2(Math.sin(delta),Math.cos(delta));
      a.yaw+=turn*(1-Math.exp(-dt*14));
      const before=Math.floor(a.phase*2);
      a.phase+=Math.hypot(a.x-x,a.z-z)/a.stride;
      if(Math.floor(a.phase*2)>before)bootStep(.93);
    }else if(a.waiting){
      const delta=Math.atan2(eye.x-x,eye.z-z)-a.yaw;
      a.yaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-dt*6));
    }
    a.bank=approach(a.bank,clamp(turn,-1,1),1-Math.exp(-dt*10));
    a.run=approach(a.run,moved>0?1:0,1-Math.exp(-dt*12));
  }
  function laugh(){
    // Finish any Ho already playing instead of talking over our own voice.
    if(!speech.call('ho',2))return;
    temp.ho++;temp.spoken++;temp.hoKey=speech.key;temp.taunt=false;
    temp.nextHo=p.time+(temp.state==='flee'?1.62:temp.state==='fight'?3.05:3.9);
    speech.prepare('ho');
  }
  function voices(host,here){
    if(speech.key||temp.escaped||host.key==='entrance'||host.key==='yield'||host.key&&host.elapsed<.43)return;
    const leaving=temp.state==='flee'&&temp.floor>=level/2;
    const seated=temp.state==='seated',boxing=temp.state==='fight';
    const greeting=seated&&p.startle!==null&&!temp.ho;
    const wantsHo=here&&(greeting||(seated||boxing)&&temp.taunt)||leaving&&temp.ho<2;
    if(wantsHo&&p.time>=temp.nextHo){
      laugh();
    }else if(leaving&&temp.ho>=2&&!temp.called){
      temp.called=p.agency?speech.speak('agency',2):speech.call('santaRun',2);
      if(temp.called)temp.spoken++;
    }else if(leaving&&temp.called&&!temp.farewell&&temp.z>4.65){
      temp.farewell=speech.call('santaLeave',2);
      if(temp.farewell)temp.spoken++;
    }
  }
  function drain(dt){
    if(!water.draining)return false;
    p.time+=dt;
    return water.update(reduced.matches?0:p.time,intact,reduced.matches?null:p.wake,p.time);
  }
  function step(dt,eye,host,here){
    drinks.step(dt);p.time+=dt;
    if(rising()){
      const t=temp.stand;
      rise(temp,Math.min(1,t+dt/riseTime));
      if(t<.79&&temp.stand>=.79||temp.stand===1)bootStep(.76);
    }else if(temp.state==='flee')advance(dt,eye);
    if(host)voices(host,here);
  }
  function pick(cast,limit){
    const {x,y,z}=cast.ray.origin;
    if(temp.escaped||y<level&&temp.state!=='flee'||(x-temp.x)**2+(z-temp.z)**2>=10)return;
    const far=cast.far;cast.far=Math.min(far,limit,2.2);hits.length=0;
    cast.intersectObjects(targets,false,hits);cast.far=far;
    const hit=hits[0];
    if(!hit)return;
    if(temp.state!=='flee'&&temp.state!=='yielded'){
      hit.opponent='santa';point.copy(hit.point);root.worldToLocal(point);
      hit.side=point.x<0?-1:1;
      hit.zone=point.y<pelvis.position.y+.15?'belly':'chest';
      for(let j=hit.object;j!==root;j=j.parent){
        if(j===head){hit.zone='head';break}
        if(j.name==='Shoulder'){hit.zone='arm';hit.side=j===fists[0].shoulder?-1:1;break}
        if(j===legs[0].leg||j===legs[1].leg){hit.zone='leg';break}
      }
    }else hit.bystander=true;
    return hit;
  }
  function poseStatus(){
    const {age:stateAge,yaw:heading,...body}=temp;
    const at=joint=>{const e=joint.matrixWorld.elements;return [e[12],e[13]-level,e[14]]};
    return {...track.status(p.time),...body,stateAge,heading,head:at(head),pelvis:at(pelvis),right:at(fists[0].wrist),left:at(fists[1].wrist)};
  }
  function release(){
    temp.state='flee';temp.age=temp.run=temp.bank=0;path.track(temp);
    temp.nextHo=p.time+.63;
  }
  function resetSanta(){
    Object.assign(temp,home);track=reactionTrack();p.startle=null;speech.stop();
    if(!supported()){rise(temp,1);temp.state='ready'}
  }
  return {step,drain,reveal,notice,react,pick,santa,animate,poseStatus,temp,inSight,supported,sample,laugh,release,resetSanta,bootStep,
    get fleeing(){return temp.state==='flee'},
    get moving(){return temp.state==='flee'||rising()||track.active(p.time)},
    status(){const spa=water.status();return {...p,water:spa.filled,spa,pours:drinks.status()}},
    snapshot:()=>({party:{...p},motion:{...temp},track:track.snapshot(),water:water.snapshot(),drinks:drinks.snapshot()}),
    restore(s){
      Object.assign(p,s.party);Object.assign(temp,s.motion);track.restore(s.track);
      if(temp.state==='flee')path.track(temp);
      water.restore(s.water);drinks.restore(s.drinks);
    }};
}
