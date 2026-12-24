import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import bruno from '../../content/christmas/5b-bruno.bin?url&no-inline';
import {busy,committed,fightSpace,swept,watch as turn} from './duel-space.js';
import {santaBout} from './santa-bout.js';
import {createNeighbour} from './neighbour.js';
import {createSanta} from './santa.js';
import {spaWater} from './spa-tub.js';
import {pursuit} from './pursuit.js';
import {action,attacks,blocked,canFollow,choose,flankTime,impulse,parryTime,rebound,restTime,takeHit,travel,weaponHint,windTime} from './bruno-motion.js';
import {actorPan,footfall,lightActor,stageResident} from './ringside.js';
import {stageParty} from './party.js';
import {clockwork} from './clockwork.js';
import {loftAir} from './loft-air.js';

async function loadBruno(signal,progress){
  const res=await fetch(bruno,{signal});
  if(!res.ok)throw Error(`5B character: HTTP ${res.status}`);
  // Count the compressed scan in flight. Without a comparable length,
  // chunks still keep the door alive, but don't claim a percentage.
  const size=res.headers.has('content-encoding')?0:Number(res.headers.get('content-length'));
  let bytes=0;
  const stream=res.body.pipeThrough(new TransformStream({transform(chunk,out){
    bytes+=chunk.byteLength;
    progress(size?bytes/size:0);
    out.enqueue(chunk);
  }}));
  const data=await new Response(stream.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  signal.throwIfAborted();
  const {scene}=await new GLTFLoader().parseAsync(data,'');
  // Embedded images decode independently of fetch. Dispose a late result
  // even if Undo already closed the door or another knock has started.
  function discard(){release(scene)}
  if(signal.aborted){discard();signal.throwIfAborted()}
  signal.addEventListener('abort',discard,{once:true});
  const body=scene.getObjectByProperty('isSkinnedMesh',true);
  if(!body?.material.map||!body.material.normalMap||!body.material.roughnessMap)throw Error('Incomplete 5B character');
  return {actor:createNeighbour(scene),discard};
}

// Build Santa while the scan decodes and the fitout worker builds the rooms.
export async function cast(signal,progress){
  progress(0);
  const [{actor,discard},santa]=await Promise.all([loadBruno(signal,progress),new Promise(requestAnimationFrame).then(()=>{
    signal.throwIfAborted();return createSanta();
  })]);
  signal.throwIfAborted();
  progress(1);
  const water=spaWater();
  return (game,parts,speech,santaVoice)=>{
    signal.removeEventListener('abort',discard);
    return encounter(game,parts,speech,santaVoice,{actor,santa,water});
  };
}

function release(group){
  const materials=new Set(),maps=new Set(),geometry=new Set();
  group.traverse(o=>{
    if(o.geometry){geometry.add(o.geometry);materials.add(o.material)}
    if(o.isInstancedMesh)o.dispose();
    if(o.isSkinnedMesh)o.skeleton.dispose();
  });
  for(const g of geometry)g.dispose();
  for(const m of materials){
    for(const map of [m.map,m.normalMap,m.roughnessMap,m.metalnessMap,m.bumpMap])if(map)maps.add(map);
    m.dispose();
  }
  for(const map of maps){map.dispose();map.image?.close?.()}
}

const ease=t=>T.MathUtils.smoothstep(t,0,1);
const fresh=()=>({x:1.04,z:3.47,yaw:1.05,time:0,walk:0,phase:0,steps:0,mode:'idle',age:0,hp:6,life:100,
  attack:'chop',swings:0,missed:false,impact:null,resist:0,warning:0,aimX:0,aimZ:0,drive:0,
  reads:0,streak:0,deflected:false,burst:false,opening:false,runIn:0,prepared:false,bait:false,direction:1,feints:0,flanks:0,
  ready:0,drift:0,advance:0,
  contact:null,damage:0,taken:0,flash:0,blow:null,thump:0,glance:0,evaded:0,interrupted:0,blocks:0,losses:0,down:0,lostTo:null,
  drop:null,dropAge:0,escaped:false,waiting:false,berth:-1,floor:0,retreat:false,zone:'chest',side:1,blocking:false,complaint:null});

function damageLine(key,kind){
  if(key.startsWith('toast-'))return 'bubbly';
  if(key.startsWith('club-'))return 'cigar';
  if(/^lobby-(?:portrait|glass|gilt|frame)$/.test(key))return 'portrait';
  if(/^lobby-(?:phone|dial|handset|flex)$/.test(key))return 'phone';
  if(key.startsWith('spa-'))return 'bath';
  if(key.startsWith('santa-')||key.startsWith('salon-sofa-'))return;
  if(/^salon-(?:urn|stem|bough|drop|chain|lights|star)(?:-|$)/.test(key))return 'tree';
  if(/goblet|wine|bottle|vintage|flute/.test(key))return 'wine';
  if(kind==='ceramic')return 'china';
  if(kind==='glass')return 'glass';
  return 'chair';
}

// The clock that poses the hand also owns the blade contact. No invisible
// damage sphere: test the steel between heel and tip against the player.
function encounter(game,parts,speech,santaVoice,troupe){
  const {room,camera,audio,reduced,remember,update,input}=game;
  const {actor}=troupe,{root,knife,curve,pose,steps}=actor,path=pursuit(room,camera),{level,inside}=room.loft;
  const group=new T.Group();
  const {floorAt}=path;
  for(const person of [actor,troupe.santa])lightActor(person.root,game.winter.bindActor);
  const set=stageResident(group,actor,path),party=stageParty(group,troupe,parts,santaVoice,game,path);
  const clock=clockwork(parts,game);
  const effects={air:loftAir(game.winter,level,reduced),water:troupe.water};
  const p=fresh(),hits=[],targets=[];
  const space=fightSpace(game,path,p,party.temp),box=santaBout(game,party,p,space,resolve,santaVoice),s=box.s;
  root.traverse(o=>{if(o.isMesh)targets.push(o)});
  // Raycaster ignores a hidden parent. Undo can re-arm Bruno before the next draw.
  const unarmed=targets.filter(o=>o.parent!==knife);
  const edge=curve.map(()=>new T.Vector3()),point=new T.Vector3(),joint=new T.Vector3();
  const shoulder=root.getObjectByName('RightArm'),elbow=root.getObjectByName('RightForeArm');
  const wrist=root.getObjectByName('RightHand'),hip=root.getObjectByName('Hips'),head=root.getObjectByName('Head');
  const shoes=[root.getObjectByName('RightFoot'),root.getObjectByName('LeftFoot')];
  const bladeArm={shoulder,elbow,wrist};
  const position=node=>joint.setFromMatrixPosition(node.matrixWorld).toArray();
  // The lower landing overlaps the flat in plan. Only the fleeing actor
  // carries his last tread height into root and ankle queries.
  const footing=(x,z)=>floorAt(x,z,p.mode==='flee'||p.escaped?p.floor:level);
  const held=new Set(),{gait}=input,beat={},frame={feet:steps.feet,floorAt:footing};
  let here=false;
  function state(mode,age=0){
    p.mode=mode;p.age=age;p.warning=0;
    p.opening=mode==='recover'&&(p.missed||p.deflected||p.burst);
  }
  const match={s,focus:p,bearing:''};
  function ringside(){
    const focus=p.lostTo?p.lostTo==='santa':committed(s)||!committed(p)&&(
      s.inviting||s.mode==='yielded'||party.temp.state==='fight'&&
      (p.mode==='idle'||!p.hp||s.opening||s.thump>p.thump||!p.opening&&space.facing(party.temp,.72)));
    match.focus=focus?s:p;
    match.bearing=match.focus.mode==='windup'?space.bearing(focus?party.temp:p):'';
    return match;
  }
  function animate(sample=0){
    p.floor=footing(p.x,p.z);
    root.position.set(p.x,p.floor,p.z);root.rotation.y=p.yaw;
    if(!sample)set.sync(p);
    if(p.escaped)return;
    const hit=p.impact,stun=hit?Math.max(0,1-p.age/hit.duration):0;
    Object.assign(frame,stun>.79?hit.from:action(p,beat));
    if(sample)frame.slash=sample;
    frame.time=reduced.matches?0:p.time;frame.walk=p.walk;frame.phase=p.phase;
    frame.ready=p.ready;frame.drift=p.drift;frame.advance=p.advance;frame.oh=speech.oh;
    frame.talk=speech.talk('bruno');frame.round=speech.speaker==='bruno'?speech.rounding:0;
    frame.zone=hit?.zone??p.zone;frame.side=hit?.side??p.side;frame.impact=hit;frame.stun=stun;
    frame.glance=p.glance&&p.glance*ease((.25-p.thump)/.045)*ease(p.thump/.205);
    frame.release=p.drop?ease(p.dropAge/.093):0;
    frame.flee=p.mode==='flee'?(p.waiting?p.walk:ease(p.age/.29)):0;
    frame.yielded=p.mode==='yielded'?ease((p.age-.12)/.44):p.mode==='flee'?1-frame.flee:0;
    if(p.mode==='flee'&&!p.waiting){
      frame.look=frame.pitch=0;
    }else{
      const dx=camera.position.x-p.x,dz=camera.position.z-p.z,azimuth=Math.atan2(dx,dz)-p.yaw;
      frame.look=T.MathUtils.clamp(Math.atan2(Math.sin(azimuth),Math.cos(azimuth))*1.52,-1,1);
      frame.pitch=T.MathUtils.clamp(2.4*Math.atan2(camera.position.y-p.floor-1.61,Math.hypot(dx,dz)),-1,1);
    }
    pose(frame);root.updateMatrixWorld(true);
  }
  function lower(){held.clear();p.blocking=false;gait.guard=gait.deflect=gait.coverX=gait.coverY=0;gait.blow=null}
  // The wrist gives first, then the rib cage, then the knees. Sample the
  // same contact clock as the HUD, including a rewind into the recovery.
  const response={};
  function receive(){
    if(!p.blow||!p.flash){gait.blow=p.blow=null;gait.deflect=0;return}
    const {side,high,force,blocked}=p.blow;
    const t=p.life?(blocked?.21:.39)-p.flash:p.down;
    const wrist=ease(t/(blocked?.036:.065))*ease(p.flash/(blocked?.17:.30));
    const body=ease(t/(blocked?.069:.107))*ease((p.life?p.flash:.39-t)/(blocked?.14:.28));
    gait.deflect=blocked?wrist*force:0;
    response.side=side;response.high=high;
    response.hand=(blocked?0:force*wrist);
    response.dip=body*force*(blocked?.008:.034-.014*high);
    response.roll=body*force*side*(blocked?.009:.033);
    response.fall=0;
    if(!p.life){
      // The knees buckle under gravity for 160 ms, then brake over
      // 80 ms. Any actual jump is still resolved by the walking solver.
      const drop=Math.min(.16,t),brake=Math.min(.08,t-drop);
      response.fall=4.905*drop*drop+9.81*.16*brake*(1-brake/.16);
      response.roll+=.042*side*ease(t/.24);
      response.hand=force*ease(t/.062);
    }
    gait.blow=response;
  }
  // The defending wrist follows the moving steel in the player's view, not
  // the attack name. It can track a feint; recoil still needs real contact.
  function cover(dt){
    if(!gait.guard){gait.coverX=gait.coverY=0;return}
    let x=0,y=0;
    if(committed(s)||committed(p)||p.mode==='flank'){
      if(committed(s))point.setFromMatrixPosition(box.limb().knuckle.matrixWorld);
      else point.set(0,30,2).applyMatrix4(knife.matrixWorld);
      point.applyMatrix4(camera.matrixWorldInverse);
      if(point.z<.06){
        const scale=1.7/(.72-.53*point.z);
        x=T.MathUtils.clamp(point.x*scale,-1,1);
        y=T.MathUtils.clamp((point.y+.22)*scale,-1,1);
      }
    }
    const k=1-Math.exp(-15*dt);
    gait.coverX+=(x-gait.coverX)*k;gait.coverY+=(y-gait.coverY)*k;
  }
  function block(source,down){
    if(!down)held.delete(source);
    else if(here&&p.life&&(p.hp||s.hp&&!party.fleeing)){
      if(!held.size&&!game.busy()&&!committed(p))box.challenge();
      held.add(source);
    }
  }
  // Both weapons consume their contact *before* the pre-damage checkpoint.
  // Undo finishes the swing it restored; it cannot deal the same hit twice.
  function resolve(owner,at,damage){
    remember();
    const defended=p.blocking&&space.facing(at);
    const heel=owner===s&&s.attack==='kick';
    const {x,y,z}=owner.contact;
    point.set(x,y,z).applyMatrix4(camera.matrixWorldInverse);
    p.blow={blocked:defended,side:T.MathUtils.clamp(point.x/.235,-1,1),
      high:T.MathUtils.clamp((y-input.level-1.19)/.52,-1,1),force:heel?1:.42+.58*damage/62};
    if(defended){owner.blocks++;p.flash=.21}
    else{
      owner.damage=Math.min(p.life,damage);p.life-=owner.damage;p.flash=.39;
      if(heel&&p.life)input.shove(at.yaw);
      audio.neighbour(heel?'bootHit':'ouch',owner.attack,!p.life,actorPan(camera,at));
      if(!p.life){
        p.lostTo=owner===p?'bruno':'santa';input.halt();
        if(owner===p){state('lost');speech.speak('out',4)}
        else if(speech.key!=='yield')party.laugh();
      }
    }
    update();return defended;
  }
  // Clip the edge segment to the standing player's height first. On a
  // steep chop its closest horizontal point may be above their head.
  function touches(a,b){
    const {x,z}=input.feet,dx=b.x-a.x,dz=b.z-a.z,dy=b.y-a.y;
    const bottom=input.level+.06-a.y,top=input.level+1.72-a.y;
    let lo=0,hi=1;
    if(dy){
      lo=Math.max(0,(dy>0?bottom:top)/dy);hi=Math.min(1,(dy>0?top:bottom)/dy);
      if(lo>hi)return false;
    }else if(bottom>0||top<0)return false;
    const u=T.MathUtils.clamp(((x-a.x)*dx+(z-a.z)*dz)/Math.max(dx*dx+dz*dz,1e-9),lo,hi);
    point.lerpVectors(a,b,u);
    return (point.x-x)**2+(point.z-z)**2<=.3**2;
  }
  function probe(phase){
    // Only a real, unobstructed edge contact starts the wrist deflection.
    animate(phase);
    let i=curve.length-1;
    for(;i>=0;i--){
      const v=curve[i];
      edge[i].set(0,v[0],v[2]).applyMatrix4(knife.matrixWorld);
      if(i+1<curve.length&&touches(edge[i],edge[i+1]))break;
    }
    if(i<0||!space.exposed(p,bladeArm,point))return false;
    p.contact={phase,x:point.x,y:point.y,z:point.z,a:edge[i].toArray(),b:edge[i+1].toArray()};
    if(resolve(p,p,attacks[p.attack].damage)){
      blocked(p);state('parry');audio.neighbour('block',p.attack,p.swings,actorPan(camera,p));speech.effort('parry',p.swings);
    }else p.streak=p.reads=0;
    return true;
  }
  function cut(before){
    const {stroke,contact}=attacks[p.attack];
    const first=contact-.18,last=contact+.2;
    const a=Math.max(before/stroke,first),b=Math.min(p.age/stroke,last);
    if(!p.contact&&!p.missed&&a<b){
      if(swept(probe,a,b,stroke,contact))return;
      if(b===last){p.evaded++;p.streak=0;p.missed=true;speech.effort('miss',p.swings)}
    }
    if(p.age>=stroke)state('recover',p.age-stroke);
  }
  const watch=(dx,dz,dt)=>turn(p,dx,dz,dt);
  const drive=(forward,across,d)=>space.drive(p,forward,across,d);
  function approach(feet,dx,dz,d,dt){
    // Read the displacement from the last committed aim, not the camera
    // direction. A real sidestep carries information even after a full stop.
    const slip=p.swings?(feet.x-p.aimX)*Math.cos(p.yaw)-(feet.z-p.aimZ)*Math.sin(p.yaw):0;
    if(d<1.96&&busy(s))return space.wing(p,d,dt);
    const next=choose(p,d,slip),attack=attacks[next];
    if(d<=attack.reach&&space.lane(p)){
      if(watch(dx,dz,dt)<.12){
        if(!p.prepared&&(p.missed||p.blocking||p.streak>0)){
          p.direction=Math.abs(slip)>.27?Math.sign(slip):-p.direction;
          p.bait=(p.blocking||p.streak>1)&&!p.bait;
          if(p.bait)p.feints++;
          p.prepared=true;p.flanks++;state('flank');return 0;
        }
        p.burst=canFollow(p,d)&&space.facing(p,.52);
        p.attack=next;p.swings++;p.missed=p.deflected=p.prepared=false;p.contact=null;p.damage=p.runIn=0;
        p.aimX=feet.x;p.aimZ=feet.z;p.drive=Math.min(attack.drive,Math.max(0,d-(p.burst?.72:.83)));
        state('windup');
        if(p.swings===1)box.assist();
        if(p.burst&&!p.blocking&&!speech.key)speech.call('combo',2);
      }
      return 0;
    }
    if(p.age>7.5){
      // An unreachable player behind cover is not a reason to jog on the
      // spot indefinitely. Resume routing when they move or break cover.
      p.aimX=feet.x;p.aimZ=feet.z;state('hold');return 0;
    }
    if(p.age>=.32&&p.age-dt<.32&&d>2.4&&!speech.key)speech.call('rush',1);
    const speed=(1.25+1.36*ease(p.age/.48))*(1-.1*Math.cos(2*p.phase));
    const x=p.x,z=p.z;
    // Try the side of a low obstacle instead of stopping a step short
    // with the shoulder line occluded. The path still owns clearance.
    const flank=d<=attack.reach?(p.age%2.4<1.2?.91:-.91)/Math.max(.1,d):0;
    const moved=space.move(p,feet.x+flank*dz,feet.z-flank*dx,Math.min(speed*dt,Math.max(0,d-.58)));
    if(moved){p.runIn+=moved;watch(p.x-x,p.z-z,dt)}else watch(dx,dz,dt);
    return moved;
  }
  const indoors=()=>inside(input.feet.x,input.feet.z)&&input.level>level-.12;
  // Either side can break off at the sill. Settle the pose *before*
  // parking the clocks, even on restoring a cut from outside the room.
  function disengage(){
    box.depart();
    p.ready=p.drift=p.advance=0;
    if(p.hp&&p.mode!=='idle'){
      p.impact=p.contact=null;p.walk=p.runIn=0;p.prepared=p.missed=p.burst=p.deflected=p.bait=false;
      steps.stop();state('chase');
    }
  }
  function step(dt){
    // One player, one defeat clock. A boxer can win after Bruno has left;
    // that must not resurrect him or take the fallen knife off the floor.
    if(!p.life){
      p.down+=dt;
      // Only the decision to attack stops. Keep the same clocks for
      // settling feet, the falling knife, running water and the last laugh.
      if(p.down>1.85&&!(p.lostTo==='santa'&&santaVoice.key&&p.down<2.8)){
        const losses=p.losses+1;
        if(p.hp)Object.assign(p,fresh());
        p.losses=losses;p.life=100;p.down=p.flash=0;p.lostTo=p.blow=null;
        box.reset();input.threshold();steps.advance(p,0,0,0);animate();
      }
    }
    const feet=input.feet,within=indoors();
    const entered=within!==here;here=within;
    if(entered&&!here)disengage();
    const greeting=p.mode==='idle'&&speech.key==='entrance';
    const active=!p.escaped&&(here||greeting||p.mode==='yielded'||p.mode==='flee');
    if(!active&&!here&&!p.flash&&!entered&&!party.moving&&s.mode!=='yielded')return party.drain(dt);
    if(!here)lower();
    const old=gait.guard,yaw=p.yaw,raising=held.size>0&&!game.busy();
    gait.guard=T.MathUtils.clamp(old+dt*(raising?8.8:-7),0,1);
    p.blocking=gait.guard>.53&&raising;
    if(p.life)p.flash=Math.max(0,p.flash-dt);
    p.thump=Math.max(0,p.thump-dt);
    if(!p.thump)p.glance=0;
    if(active){
      const before=p.age,x=p.x,z=p.z;p.age+=dt;p.time+=dt;
      const dx=feet.x-x,dz=feet.z-z,d=Math.hypot(dx,dz);
      const {stroke,contact}=attacks[p.attack];
      p.resist=Math.max(0,p.resist-dt);
      if(p.drop&&p.dropAge<p.drop.flight+.195){
        const age=p.dropAge;
        p.dropAge=Math.min(age+dt,p.drop.flight+.195);
        if(age<p.drop.flight&&p.dropAge>=p.drop.flight)audio.neighbour('ring',p.attack,p.side,actorPan(camera,p.drop.to));
      }
      let moved=0;
      if(!p.life&&p.hp){
        // Finish a sway just once, without carrying a pursuit or flank
        // through the fallen player. A disarmed resident can still leave.
        if(p.mode==='flank')p.age=Math.min(p.age,flankTime(p));
        if(p.mode==='recover')p.age=Math.min(p.age,restTime(p));
      }else switch(p.mode){
        case 'idle':
          if(d<5.3)watch(dx,dz,dt);
          break;
        case 'chase':
          moved=approach(feet,dx,dz,d,dt);break;
        case 'hold':
          if((feet.x-p.aimX)**2+(feet.z-p.aimZ)**2>.16||
            d<1.6&&Math.floor(before*2)!==Math.floor(p.age*2)&&space.lane(p))state('chase');
          break;
        case 'flank': {
          // Come off line on two feet, still facing the visitor. A false
          // shoulder draw cannot swing, make contact or spend a swipe.
          const duration=flankTime(p),a=before/duration,b=p.age/duration;
          const arc=ease(b)-ease(a),offset=p.bait?.39:.29;
          const shift=p.bait?.13*(Math.sin(Math.PI*Math.min(1,b))-Math.sin(Math.PI*a)):0;
          moved=drive(shift,p.direction*offset*arc,d);
          watch(feet.x-p.x,feet.z-p.z,dt);
          if(p.age>=duration)state('chase');
          break;
        }
        case 'windup': {
          // Once the warning starts, even a crossing step goes towards
          // the old mark. Nothing steers the blade during a slash.
          const wind=windTime(p),a=before/wind,b=p.age/wind;
          const across=attacks[p.attack].across*(ease(b/.59)-ease(a/.59));
          const load=p.attack==='thrust'?.62:p.attack==='plunge'?.54:.4;
          moved=drive(.36*p.drive*(ease((b-load)/(1-load))-ease((a-load)/(1-load))),across,d);
          watch(p.aimX-p.x,p.aimZ-p.z,dt);
          p.warning=Math.min(1,b);
          if(p.age>=wind){
            state('slash',p.age-wind);
            audio.neighbour('swipe',p.attack,p.swings,actorPan(camera,p));speech.effort('swing',p.swings);
            // The fraction of a step left after the load belongs to the
            // thrust, too. Don't shorten the lunge on a slower frame.
            if(p.age>0)moved+=drive(.64*p.drive*ease(p.age/(stroke*contact)),0,Math.hypot(feet.x-p.x,feet.z-p.z));
          }
          break;
        }
        case 'slash': {
          const end=stroke*contact;
          moved=drive(.64*p.drive*(ease(p.age/end)-ease(before/end)),0,d);
          break;
        }
        case 'parry': {
          const back=(p.streak>1?.24:.18)*(ease(p.age/rebound)-ease(before/rebound));
          moved=drive(-back,0,d);
          if(p.age>=parryTime)state('recover',p.age-parryTime);
          break;
        }
        case 'stun':
        case 'yielded': {
          const {duration,dx,dz}=p.impact;
          const weight=travel(p.age/duration)-travel(before/duration);
          space.recoil(p,dx*weight,dz*weight);
          if(p.mode==='stun'){
            if(p.age>=duration){p.impact=null;state('chase')}
          }else if(p.age>=1.55&&speech.key!=='yield'){p.impact=null;state('flee')}
          break;
        }
        case 'flee':
          if(p.life&&!p.retreat&&!speech.key)p.retreat=speech.call('retreat',2);
          moved=path.escape(p,(.62+2.18*ease(p.age/.42))*dt,feet);
          if(moved)watch(p.x-x,p.z-z,dt);
          else if(p.waiting)watch(dx,dz,dt*.6);
          if(p.escaped){state('escaped');if(speech.speaker==='bruno')speech.stop()}
          break;
        case 'recover':
          if(p.age>=restTime(p))state('chase');
          else if(p.age>.31&&busy(s)&&d<1.96)moved=space.wing(p,d,dt);
          break;
      }
      space.cadence(p,p,moved?p.x-x:0,moved?p.z-z:0,dt,here&&p.hp&&p.life&&p.mode!=='idle');
      const moving=moved?Math.min(1,moved/(dt*.86)):0;
      p.walk+=(moving-p.walk)*(1-Math.exp(-dt*14));p.phase+=moved*8.1;
      if(steps.advance(p,dt,moved?(p.x-x)/dt:0,moved?(p.z-z)/dt:0)&&!p.escaped)
        footfall(game,p,++p.steps,.96,footing(p.x,p.z));
      if(p.life&&p.mode==='slash')cut(before>p.age?0:before);
      animate();
    }else if(entered)animate();
    if(here){clock.step(dt);troupe.water.sound(audio,camera)}
    party.step(dt,feet,p.life?speech:null,here);
    if(p.life||p.down)box.step(dt,here);
    const partyDirty=party.animate(feet,false,box.action());
    if(here)receive();
    else p.blow=null;
    cover(dt);
    return !p.life||partyDirty||entered||old!==gait.guard||yaw!==p.yaw||
      active&&(p.mode!=='idle'||p.walk>.01||!!speech.key||!reduced.matches);
  }
  function disturb(hit){
    path.invalidate();
    if(p.escaped)set.sync(p);
    if(hit.landing||hit.from)return;
    const {key,response}=room.parts[hit.piece].winter;
    party.react(key,hit.point);
    // During a fire the invitation sends the visitor to break the filled
    // shell. Still protest, but don't ambush them in the bathroom doorway
    // for following that instruction. It never pacifies a fight in progress.
    const rescue=game.winter.burn.active.length>0&&effects.water.root.visible&&hit.tool!=='spray'&&
      (response==='bath'||key.startsWith('spa-tub-flute-'));
    if(p.mode==='hold'||(p.mode==='idle'&&!rescue))state('chase');
    // A complaint outranks an exhale, but never cuts off another complaint.
    if(!p.hp||!p.life)return;
    const line=damageLine(key,hit.kind);
    if(line&&line!==p.complaint&&speech.speak(line,2))p.complaint=line;
  }
  function pick(cast,solid=Infinity){
    const downstairs=cast.ray.origin.y<level;
    if(downstairs&&p.mode!=='flee'&&!party.fleeing)return;
    const bystander=party.pick(cast,solid);
    if(p.escaped||downstairs&&p.mode!=='flee'||cast.ray.origin.distanceToSquared(root.position)>12)return bystander;
    const far=cast.far;cast.far=Math.min(far,bystander?.distance??solid,2.2);hits.length=0;
    cast.intersectObjects(p.drop?unarmed:targets,false,hits);cast.far=far;
    if(!hits.length)return bystander;
    if(!p.hp){hits[0].bystander=true;return hits[0]}
    hits[0].steel=hits[0].object.parent===knife;
    return Object.assign(hits[0],actor.region(hits[0]));
  }
  function hit(event){
    if(event.opponent==='santa'){
      box.hit(event);party.animate(input.feet,false,box.action());return;
    }
    const spray=event.tool==='spray';
    // Consecutive impacts still hurt, but cannot keep resetting stagger
    // while his weight is going forward. A mist never gets bonus damage.
    const stagger=!p.resist&&p.mode!=='slash',interrupt=stagger&&!spray&&p.mode==='windup';
    const counter=stagger&&!spray&&p.opening;
    takeHit(p,event,interrupt,counter);
    event.nx=Math.sin(p.yaw);event.nz=Math.cos(p.yaw);event.seed=p.hp*173;
    event.effect=!p.hp?'Disarmed':spray?'Glasses misted':interrupt?'Interrupted':counter?'Countered':stagger?'Staggered':'Hit';
    p.glance=stagger||!p.hp||spray?0:event.side;
    const pan=actorPan(camera,p);
    if(!spray){
      audio.neighbour(event.steel?'steel':'hit',event.tool,event.side,pan);
      if(!event.steel)speech.hurt('bruno',event.zone,pan);
    }
    party.react('fight',event.point);box.assist();
    if(!p.hp||stagger){
      const prior=p.mode==='stun'?p.impact:null;
      p.impact=impulse(p,event,camera.position,root.position.y,interrupt);
      if(prior)p.impact.previous={impact:prior,stun:Math.max(0,1-p.age/prior.duration)};
      p.impact.from=p.impact.previous?.stun>.79?prior.from:action(p);
      p.prepared=p.burst=false;p.contact=null;p.runIn=0;
    }
    if(!p.hp){
      if(party.temp.state!=='fight')lower();
      p.drop=set.release(p.impact);state('yielded');
      if(santaVoice.key?.startsWith('ho-'))santaVoice.stop();
      speech.speak('yield',5);
    }else{
      if(p.mode==='idle'){
        const line=p.zone==='head'?'angry':p.zone==='belly'?'belly':p.zone==='chest'?'robe':'fight';
        speech.speak(line,2);
      }else if(!event.steel&&(interrupt||counter))speech.call('pain',2);
      if(stagger){p.resist=spray?1.4:.75;state('stun')}
    }
    animate();
  }
  // While seated, the boots extend into the aisle beyond the hip capsule.
  const bodies=[{root,r:.515},{root:troupe.santa.root,r:.46},
    {root:troupe.santa.root,r:.56,boots:true}];
  function center(body){
    if(!body.root.visible||body.root.userData.fleeing)return;
    if(!body.boots)return body.root.position;
    if(party.temp.stand===1)return;
    const [a,b]=troupe.santa.legs;
    return joint.setFromMatrixPosition(a.leg.matrixWorld).lerp(point.setFromMatrixPosition(b.leg.matrixWorld),.5)
      .addScaledVector(point.set(Math.sin(party.temp.yaw),0,Math.cos(party.temp.yaw)),.14);
  }
  function overlap(x,z,y){
    if(y<level-.12||y>level+1.8)return false;
    for(const body of bodies){
      const pos=center(body);
      if(pos&&(pos.x-x)**2+(pos.z-z)**2<body.r**2)return true;
    }
    return false;
  }
  function clip(x,z,dx,dz,y,t){
    if(y<level-.12||y>level+1.8)return t;
    const v=dx*dx+dz*dz;
    for(const body of bodies){
      const pos=center(body),r=body.r;
      if(!pos)continue;
      const a=pos.x-x,b=pos.z-z,f=a*dx+b*dz;
      if(f<=0)continue;
      const h=f*f-v*(a*a+b*b-r*r);
      if(h>0)t=Math.max(0,Math.min(t,(f-Math.sqrt(h))/v));
    }
    return t;
  }
  function draw(camera){
    group.visible=camera.position.y>level-.2||p.mode==='flee'||party.fleeing;
  }
  function restore(snapshot){
    Object.assign(p,snapshot.host);Object.assign(s,snapshot.box);steps.restore(snapshot.steps);lower();path.invalidate(true);
    if(p.mode==='flee')path.track(p);
    party.restore(snapshot.party);here=indoors();
    if(!here)disengage();else receive();
    animate();party.animate(input.feet,true,box.action());clock.restore(snapshot.clock);
  }
  function remove(){
    lower();group.removeFromParent();release(group);
    effects.air.dispose();effects.water.dispose();
  }
  lower();steps.advance(p,0,0,0);animate();party.animate(input.feet);
  return {group,effects,step,draw,pick,hit,weaponHint,disturb,overlap,clip,restore,remove,block,lower,state:p,
    santa:party.temp,reveal:()=>party.reveal(input.feet),dismiss:box.dismiss,ringside,
    snapshot:()=>({host:{...p},box:{...s},steps:steps.snapshot(),party:party.snapshot(),clock:clock.snapshot()}),get here(){return here},get guarding(){return !!held.size},
    // The tool owns repeat timing. A new swing can connect mid-recoil;
    // a held saw, drill or spray counts once per opponent per gesture.
    canHit:hit=>!!(p.life&&indoors()&&(hit.opponent==='santa'?s.hp&&s.mode!=='flee':p.hp)),get lost(){return !p.life},
    status:()=>({...p,mode:p.life?p.mode:'lost',santa:box.status(),drop:!!p.drop,armed:knife.visible,weapon:set.weapon(p),guard:gait.guard,
      swing:{index:p.swings,damage:attacks[p.attack].damage,contact:p.contact},
      pose:{windup:frame.windup,slash:frame.slash,parry:frame.parry,stun:frame.stun,yielded:frame.yielded,flee:frame.flee,
        cover:[gait.coverX,gait.coverY],
        head:position(head),pelvis:position(hip),wrist:position(wrist),feet:shoes.map(position)},
      party:party.status(),clock:clock.status()})};
}
