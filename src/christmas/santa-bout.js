import {MathUtils,Vector3} from 'three';
import {busy,swept,watch} from './duel-space.js';
import {impulse,travel} from './bruno-motion.js';
import {punches} from './santa-motion.js';
import {actorPan} from './ringside.js';

const ease=t=>MathUtils.smoothstep(t,0,1);
const maxHp=10;
const fresh=()=>({mode:'idle',age:0,hp:maxHp,maxHp,attack:'jab',swings:0,aimX:0,aimZ:0,drive:0,
  helping:false,finale:false,fast:false,highKick:false,lastKick:0,follow:'jab',obstacle:null,
  ready:0,drift:0,advance:0,
  combo:false,missed:false,deflected:false,contact:null,warning:0,opening:false,inviting:false,
  thump:0,glance:0,resist:0,impact:null,damage:0,zone:'chest',side:1,blocks:0,evaded:0,interrupted:0,flanks:0});
const circle=.41,rebound=.14,parry=.41,surrender=1.24;

// The guest and the opponent are one person. Only the party owns his
// position, leg phase and escape route. No proxy mesh for the fight.
export function santaBout(game,party,host,space,resolve,voice){
  const {audio,camera,input,room,remember,update}=game,{feet}=input;
  const a=party.temp,s=fresh(),frame={},point=new Vector3(),{fists,legs,kick}=party.santa;
  const limb=()=>s.attack==='kick'?kick:fists[punches[s.attack].hand];
  // Latch the tempo when he commits. Defeating Bruno mid-windup must
  // never skip the visible warning or change the current trajectory.
  const wind=()=>s.combo?.256:punches[s.attack].wind*(s.fast?.92:1);
  const rest=()=>punches[s.attack].rest*(s.fast?.77:1)+(s.deflected?.26:s.missed?.38:s.combo?.16:0);
  function enter(mode,age=0){
    s.mode=mode;s.age=age;s.warning=0;
    s.opening=mode==='recover'&&(s.missed||s.deflected||s.combo);
  }
  const facing=()=>space.facing(a,.87)&&party.inSight();
  function fight(){a.state='fight';a.taunt=true;s.inviting=false;enter('chase')}
  function assist(){
    if(a.state!=='seated'&&a.state!=='ready')return;
    // Part of the contact that started the fight, not another Undo slot.
    s.helping=true;fight();
  }
  function challenge(){
    if(!s.inviting||!facing())return;
    remember();fight();update();
  }
  function dismiss(){
    if(!host.life||!s.inviting||!facing())return false;
    remember();s.inviting=false;enter('flee');party.release();update();return true;
  }
  function action(sample=0){
    if(a.state!=='fight'&&a.state!=='yielded')return null;
    const {mode,age,attack,impact}=s,{stroke}=punches[attack];
    const stun=impact?Math.max(0,1-age/impact.duration):0;
    const caught=mode==='parry'&&age<rebound;
    frame.attack=attack;frame.highKick=s.highKick;frame.drive=s.drive;
    frame.ready=s.ready;frame.drift=s.drift;frame.advance=s.advance;frame.oh=voice.oh;
    frame.caughtPhase=mode==='parry'?s.contact.phase:0;
    frame.side=impact?.side??s.side;frame.zone=impact?.zone??s.zone;frame.impact=impact;
    frame.glance=s.glance&&s.glance*ease((.25-s.thump)/.045)*ease(s.thump/.205);
    const since=mode==='slash'&&s.damage?age-s.contact.phase*stroke:0;
    frame.press=since>0?ease(since/.044)*(1-ease((since-.052)/.128)):0;
    frame.guard=Math.min(MathUtils.smoothstep(a.stand,.59,1),impact?MathUtils.lerp(impact.guard,1,ease(age/.32)):1);
    if(!host.life)frame.guard*=1-MathUtils.smoothstep(host.down,.52,.96);
    frame.windup=stun>.79?impact.windup:mode==='windup'?age/wind():0;
    frame.slash=sample||(stun>.79?impact.slash:mode==='slash'?Math.max(.0001,age/stroke):caught?s.contact.phase:0);
    // A caught glove recoils immediately; the rear boot still has to
    // finish its step, not teleport home as the glove leaves the block.
    frame.stepPhase=mode==='parry'?MathUtils.lerp(s.contact.phase,1,ease(age/parry)):frame.slash;
    frame.parry=caught?ease(age/rebound):mode==='parry'?1-ease((age-rebound)/(parry-rebound)):0;
    // Measure the recoil that actually cleared the furniture. Keep one
    // boot where it was struck until the catching boot has landed.
    const anchor=mode==='parry'&&attack!=='kick'?s.contact:impact;
    frame.retreat=0;
    if(anchor&&a.stand===1&&anchor.standing){
      const dx=anchor.rootX-a.x,dz=anchor.rootZ-a.z,sin=Math.sin(a.yaw),cos=Math.cos(a.yaw);
      frame.retreat=age/(impact?impact.duration:parry);
      frame.back=100*(dx*sin+dz*cos);frame.across=100*(dx*cos-dz*sin);
    }
    frame.weave=mode==='flank'?s.side*Math.sin(Math.PI*age/circle):0;
    frame.recover=mode==='recover'?Math.min(1,age/rest()):0;
    frame.stun=stun;frame.yielded=mode==='yielded'?ease((age-.12)/(surrender-.12)):0;
    return frame;
  }
  function hit(event){
    const spray=event.tool==='spray',stagger=!s.resist&&s.mode!=='slash';
    const interrupt=stagger&&!spray&&s.mode==='windup',counter=stagger&&!spray&&s.opening;
    const amount=spray?0:event.tool==='mallet'||interrupt||counter?2:1;
    if(interrupt)s.interrupted++;
    s.hp=Math.max(0,s.hp-amount);s.thump=.25;s.zone=event.zone;s.side=event.side;
    event.nx=Math.sin(a.yaw);event.nz=Math.cos(a.yaw);event.seed=s.hp*251;
    event.effect=!s.hp?'Santa yields':spray?'Beard misted':interrupt?'Interrupted':counter?'Countered':stagger?'Staggered':'Hit';
    s.glance=stagger||!s.hp||spray?0:event.side;
    if(!spray){
      const pan=actorPan(camera,a);
      audio.neighbour('hit',event.tool,event.side,pan);voice.hurt('santa',event.zone,pan);
    }
    party.react('fight',event.point);
    if(a.state!=='fight'&&s.hp)a.taunt=true;
    if(!s.hp||stagger){
      const pose=action();
      s.impact=impulse(a,event,camera.position,a.floor,interrupt);
      s.impact.rootX=a.x;s.impact.rootZ=a.z;s.impact.standing=a.stand===1;
      s.impact.windup=pose?.windup??0;s.impact.slash=pose?.slash??0;
      s.impact.guard=pose?.guard??0;
      s.combo=s.inviting=false;s.contact=null;
      s.resist=spray?1.32:.66;a.state=s.hp?'fight':'yielded';enter(s.hp?'stun':'yielded');
    }
  }
  // The return glove can be interrupted. The jab opens a fast straight
  // only on a clean hit; missing or getting blocked leads to a roll.
  function nextPunch(d){
    if(s.attack==='kick')return s.follow;
    if(!s.swings)return 'jab';
    if(s.attack==='jab'&&s.contact&&!s.deflected)return 'straight';
    if(d>1.6)return s.attack==='straight'?'jab':'straight';
    if(s.attack==='jab')return 'hook';
    if(s.attack==='hook')return 'upper';
    if(s.attack==='upper')return s.deflected?'straight':'jab';
    return s.combo||s.missed?'hook':'jab';
  }
  function close(d,dt){
    if(d<1.96&&busy(host))return space.wing(a,d,dt);
    const dx=feet.x-a.x,dz=feet.z-a.z,punch=nextPunch(d);
    const chain=punch==='straight'&&s.attack==='jab'&&!!s.contact&&!s.deflected&&d<1.42;
    const kickDue=!s.swings&&s.helping||s.swings-s.lastKick>=(s.finale?2:3);
    const key=kickDue&&!chain?'kick':punch,strike=punches[key];
    if(d<=strike.reach&&space.lane(a)){
      if(watch(a,dx,dz,dt)<.12){
        s.combo=chain&&space.facing(a,.52);s.fast=s.finale;
        s.highKick=key==='kick'&&(s.fast||s.helping&&!s.swings);
        s.attack=key;s.swings++;s.damage=0;s.contact=s.obstacle=null;s.missed=s.deflected=false;
        if(key==='kick'){
          s.lastKick=s.swings;s.follow=punch;a.taunt=true;
        }else if(!(s.swings%2))a.taunt=true;
        s.aimX=feet.x;s.aimZ=feet.z;
        // Set the support foot further back at close range. The rising
        // sole needs room to unfold; the body kick can drive right in.
        s.drive=s.highKick?MathUtils.clamp(d-1.18,-.12,.34):
          Math.min(strike.drive,Math.max(0,d-(key==='jab'||key==='straight'?.91:.74)));
        enter('windup');
      }
      return 0;
    }
    if(s.age>8){s.aimX=feet.x;s.aimZ=feet.z;enter('hold');return 0}
    const side=d<=strike.reach?(s.age%2<1?.87:-.87)/Math.max(.1,d):0;
    const x=a.x,z=a.z,pace=(d>2?2.55:1.71)*(s.finale?1.13:1);
    const moved=space.move(a,feet.x+dz*side,feet.z-dx*side,Math.min(dt*pace,Math.max(0,d-.57)));
    if(d>1.8&&moved)watch(a,a.x-x,a.z-z,dt);else watch(a,dx,dz,dt);
    return moved;
  }
  function probe(phase){
    party.sample(action(phase),true);
    const weapon=limb(),boot=weapon===kick;
    point.setFromMatrixPosition(weapon.knuckle.matrixWorld);
    if(boot){
      const object=space.bootProp(kick,point);
      if(object){
        // Consume the stroke before remembering it. The next tick after
        // Undo cannot shatter the same pane or hit through the new hole.
        s.missed=true;
        game.kickProp(object,point.setFromMatrixPosition(kick.shoulder.matrixWorld));
        s.obstacle=object.object.userData.part.winter.key;a.taunt=true;
        return true;
      }
    }
    if(point.y<input.level+.06||point.y>input.level+1.72||
      (point.x-feet.x)**2+(point.z-feet.z)**2>.30**2||!space.exposed(a,weapon,point))return false;
    s.contact={phase,x:point.x,y:point.y,z:point.z,rootX:a.x,rootZ:a.z,standing:true};
    if(boot)s.contact.boot=0;else s.contact.hand=punches[s.attack].hand;
    if(resolve(s,a,punches[s.attack].damage)){
      s.deflected=true;enter('parry');
      audio.neighbour(boot?'bootBlock':'catch',s.attack,punches[s.attack].hand,actorPan(camera,a));
    }
    return true;
  }
  function strike(before,d){
    const {stroke,contact}=punches[s.attack],end=stroke*contact;
    space.drive(a,.75*s.drive*(ease(s.age/end)-ease(before/end)),0,d);
    const last=contact+.13,lo=Math.max(.07,before/stroke),hi=Math.min(s.age/stroke,last);
    if(!s.contact&&!s.missed&&lo<hi){
      if(swept(probe,lo,hi,stroke,contact))return;
      if(hi===last){s.missed=true;s.evaded++}
    }
    if(s.age>=stroke)enter('recover',s.age-stroke);
  }
  function step(dt,here){
    if(a.state==='flee'||a.escaped)return;
    s.thump=Math.max(0,s.thump-dt);s.resist=Math.max(0,s.resist-dt);
    if(!s.thump)s.glance=0;
    if(!host.life&&s.hp){
      // Let the winning glove or boot come home, or bring a supporting
      // fighter to rest. Never sample another contact during the loss.
      s.age=s.mode==='flank'?Math.min(circle,s.age+dt):s.age+dt;
      a.run*=Math.exp(-dt*14);
      space.cadence(s,a,0,0,dt,false);
      return;
    }
    if(a.state==='seated'&&!party.supported())fight();
    if(!here&&s.hp)return;
    if(a.state==='fight'&&!s.finale&&(!host.hp||s.hp<=maxHp/2)){
      s.finale=true;a.taunt=true;
    }
    const x=a.x,z=a.z,dx=feet.x-x,dz=feet.z-z,d=Math.hypot(dx,dz),before=s.age;
    s.age+=dt;let moved=0;
    if(a.state==='seated'||a.state==='ready'){
      s.inviting=d<3.45&&facing()&&!(host.hp&&space.facing(host,.9)&&Math.hypot(feet.x-host.x,feet.z-host.z)<d);
      if(s.inviting&&s.mode==='idle'){enter('alert');party.notice()}
      return;
    }
    // Finish the transfer from the cushion before applying pursuit or
    // recoil. A second hit changes the reaction, not the planted ankles.
    if(a.stand<1)return;
    switch(s.mode){
      case 'chase': moved=close(d,dt);break;
      case 'hold':
        if((feet.x-s.aimX)**2+(feet.z-s.aimZ)**2>.16||s.age>1.9)enter('chase');
        break;
      case 'flank':
        moved=space.drive(a,0,.32*s.side*(ease(s.age/circle)-ease(before/circle)),d);
        watch(a,feet.x-a.x,feet.z-a.z,dt);
        if(s.age>=circle)enter('chase');
        break;
      case 'windup': {
        const duration=wind(),start=before/duration,end=s.age/duration;
        space.drive(a,.25*s.drive*(ease((end-.55)/.45)-ease((start-.55)/.45)),0,d);
        watch(a,s.aimX-a.x,s.aimZ-a.z,dt);s.warning=Math.min(1,end);
        if(s.age>=duration){
          enter('slash',s.age-duration);
          audio.neighbour(s.attack==='kick'?'boot':'glove',s.attack,punches[s.attack].hand,actorPan(camera,a));
          if(s.age>0)strike(0,Math.hypot(feet.x-a.x,feet.z-a.z));
        }
        break;
      }
      case 'slash': strike(before,d);break;
      case 'parry':
        if(s.attack!=='kick')space.drive(a,-.16*(ease(s.age/rebound)-ease(before/rebound)),0,d);
        if(s.age>=parry)enter('recover',s.age-parry);
        break;
      case 'recover':
        if(s.age>=rest()){
          if((s.deflected||s.missed||s.combo)&&d<1.7){
            const drift=dx*Math.cos(a.yaw)-dz*Math.sin(a.yaw);
            s.side=Math.abs(drift)>.27?Math.sign(drift):-s.side;s.flanks++;enter('flank');
          }else enter('chase');
        }else if(s.age>.31&&busy(host)&&d<1.96)moved=space.wing(a,d,dt);
        break;
      case 'stun': case 'yielded': {
        const {duration,dx,dz}=s.impact,delta=travel(s.age/duration)-travel(before/duration);
        space.recoil(a,dx*delta,dz*delta);
        if(s.mode==='stun'&&s.age>=duration){s.impact=null;enter('chase')}
        else if(!s.hp&&s.age>=surrender){s.impact=null;enter('flee');party.release();return}
        break;
      }
    }
    space.cadence(s,a,moved?a.x-x:0,moved?a.z-z:0,dt,here&&s.hp);
    const half=Math.floor(a.phase*2),moving=moved?Math.min(1,moved/(dt*.94)):0;
    a.phase+=moved/a.stride;a.run+=(moving-a.run)*(1-Math.exp(-dt*14));
    a.floor=room.loft.level;
    if(Math.floor(a.phase*2)>half)party.bootStep(.89);
  }
  function depart(){
    s.inviting=false;s.ready=s.advance=s.drift=0;
    if(a.state==='fight'){
      a.run=0;s.contact=s.impact=null;s.combo=s.missed=s.deflected=false;enter('chase');
    }
  }
  function reset(){
    if(a.state==='fight'){party.resetSanta();Object.assign(s,fresh())}
  }
  return {s,step,hit,assist,challenge,dismiss,limb,action,reset,depart,
    status:()=>({...s,mode:a.escaped?'escaped':s.mode,x:a.x,z:a.z,yaw:a.yaw,pose:party.poseStatus(),
      sole:point.setFromMatrixPosition(kick.knuckle.matrixWorld).toArray(),
      knee:point.setFromMatrixPosition(kick.elbow.matrixWorld).toArray(),
      fists:fists.map(f=>point.setFromMatrixPosition(f.knuckle.matrixWorld).toArray()),
      boots:legs.map(f=>point.setFromMatrixPosition(f.leg.matrixWorld).toArray())})};
}
