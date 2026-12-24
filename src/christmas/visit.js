import {MathUtils} from 'three';
import {ringside} from './ringside.js';
import {dialogue} from './dialogue.js';
import {furnish,mount} from './fitout.js';

const idle={mode:'idle',life:100,hp:6,flash:0,losses:0};
const knocks=[0,.179,.405];
// Only the landing, its door and the downstairs alert are live until E.
// Start both downloads on the same keypress. A cancelled operation cannot
// register late geometry, colliders or a voice in a newly restored world.
export function visit(game){
  const {room,stage,audio,chips,remember,update,relight}=game;
  const {level,door}=room.loft,hud=ringside(stage,idle.hp,idle.life),speech=dialogue(audio,hud.fireLine);
  const {burn}=game.winter;
  const santa=dialogue(audio),channels=[speech,santa];
  let invited=false,primed=false,hot=0,notice,read=0,near=false,doorCheck=0;
  let requested=false,pending,prepared,failed=false,installed,warming,duel,age=0,progressAt=0,open=0,opening=0;
  door.bindSconce(room.parts.find(p=>p?.winter?.key==='ph-number'));
  door.pose(0,0,chips.world);
  function knock(camera){
    if(pending)return true;
    if(duel)return !game.busy()&&duel.dismiss();
    if(!door.facing(camera))return false;
    // Finish an ongoing swing before creating the knock's undo checkpoint.
    // Don't silently eat E (or a tap) on the last frame of the backswing.
    requested=game.busy();
    if(requested){hud.admission('hands');drawHUD();return true}
    hud.admission('loading',0,2);
    if(!failed)remember();
    failed=false;progressAt=age=0;near=true;
    const job=pending=new AbortController(),{signal}=job;
    drawHUD();
    audio.radio.load(signal);
    audio.neighbour('knock');update();
    santa.prepare('ho');
    // Two independent preparations, each worth one unit. A slow but
    // advancing transfer must never have to start from zero on retry.
    let actors=0,interior=0;
    function progress(){
      if(signal.aborted)return;
      progressAt=age;
      hud.admission('loading',actors+interior,2);
    }
    const troupe=import('./duel.js').then(module=>{
      signal.throwIfAborted();return module.cast(signal,p=>{actors=p;progress()});
    });
    const suite=furnish(level,signal,p=>{interior=p;progress()});
    Promise.all([suite,troupe]).then(([specs,cast])=>{
      if(!signal.aborted)prepared={specs,cast};
    }).catch(error=>{
      if(!signal.aborted){job.abort();prepared={error}}
    });
    return true;
  }
  function fail(error){
    pending.abort();pending=prepared=warming=null;failed=true;
    duel?.remove();installed?.remove(true);installed=duel=null;
    audio.radio.load(null);
    if(speech.key==='door')speech.stop();
    santa.reset();door.pose(0,0,chips.world);hud.admission();
    console.error('5B:',error);relight();update();
  }
  function prepare(dt){
    if(prepared){
      if(prepared.error)throw prepared.error;
      installed=mount(game,prepared.specs);
      duel=prepared.cast(game,installed.parts,speech,santa);
      warming=installed.stage(duel.group);
      prepared=null;
      hud.admission('linking',0,warming.total);
    }else if(warming){
      if(warming.step(dt)){
        warming=null;relight();hud.admission('ready');
      }else hud.admission('linking',warming.done,warming.total);
    }else if(!duel&&age-progressAt>45)throw Error('5B loading stalled');
  }
  // Damaging a prop starts a pursuit, not a fight. Wait for Bruno's
  // first committed swing, a direct hit or Santa accepting the challenge.
  function fighting(){
    const p=duel?.state;
    return !!(duel?.here&&p.life&&
      (duel.santa.state==='fight'||p.hp&&(p.hp<idle.hp||p.swings)));
  }
  function music(){audio.radio.engage(fighting())}
  function step(dt){
    if(requested){
      if(!door.facing(game.camera)){requested=false;hud.admission()}
      else if(!game.busy())knock(game.camera);
    }
    const before=age;
    hot=game.input.gait.heat?1.2:Math.max(0,hot-dt);
    if(!speech.key)read=Math.max(0,read-dt);
    if(pending){
      age+=dt;
      for(const t of knocks)if(before<t&&age>=t)audio.neighbour('knock');
      if(before<.66&&age>=.66)speech.speak('door',4);
      const tap=age<.62?knocks.reduce((n,t)=>n+(age>=t&&age-t<.175?Math.sin((age-t)*Math.PI/.175):0),0):0;
      if(before<.63)door.pose(0,tap);
      try{prepare(dt)}catch(error){fail(error)}
      if(duel&&!warming&&age>.78&&speech.key!=='door'){
        if(!opening&&dt){hud.admission();audio.neighbour('latch');duel.reveal()}
        opening+=dt;open=MathUtils.smoothstep(opening,0,.84);
        door.pose(open,0,chips.world);relight();
        if(open===1){pending=null;speech.speak('entrance')}
      }
    }
    if(!duel&&!pending)near=door.facing(game.camera);
    speech.step(dt,duel,game.camera);
    santa.step(dt,duel,game.camera,speech.playing);
    const moving=!warming&&duel?.step(dt);
    if(duel)music();
    // Only the touch HUD needs a second pick for the downstairs door.
    // Its visibility can be throttled; actually opening it always re-picks.
    if(hud.touch&&(doorCheck-=dt)<=0){
      hud.touch.door=game.input.level<2.1&&room.landing.facing(game.camera);
      doorCheck=.11;
    }
    const prompt=near&&!pending&&!requested&&!duel?(failed?'retry':'knock'):null;
    drawHUD(prompt);
    // Keep ticking the warmup and speech. After the final knock the ring
    // is still; opening the leaf invalidates the scene through relight().
    return moving||!!pending&&before<.63;
  }
  function guide(){
    if(read>0)return notice;
    if(pending||requested||!invited||!burn.active.length||burn.leak.extinguished)return;
    if(duel?.here)return 'bath';
    return game.input.feet.x>2.33||game.input.level>2.1?'stairs':'exit';
  }
  function drawHUD(prompt){
    hud.draw(duel?.state??idle,duel?.here,guide(),speech.text,santa.text,duel?.ringside(),prompt,hot>0);
  }
  function alert(){
    // Prepare during the wick's fall, speak once when real fuel ignites.
    // Smashing the TV, a warm wick or visiting 5B early can't trigger it.
    if(!invited&&burn.time&&!burn.leak.extinguished){
      if(!primed)primed=speech.prepare('fire');
      if(burn.ignited&&burn.active.length)invited=speech.speak('fire',3);
    }
    if(burn.leak.litres>0&&!notice){notice='dripping';read=4}
    // A small leak can quench some patches before the last dry one burns
    // out. Report that the room is clear, without crediting water with it.
    if(burn.leak.quenched&&!burn.active.length&&notice!=='out'){notice='out';read=4.5}
    else if(burn.active.length&&notice==='out'){notice='dripping';read=0}
  }
  function snapshot(){return {invited,notice,read,duel:duel?.snapshot(),line:speech.snapshot(),
    santa:duel&&santa.snapshot()}}
  function restore(state){
    ({invited,notice,read}=state);hot=0;
    pending?.abort();pending=prepared=warming=null;requested=failed=false;hud.admission();
    if(!state.duel){speech.reset();primed=false}
    speech.restore(state.line);
    if(state.duel){
      santa.restore(state.santa);
      duel.restore(state.duel);open=1;
    }else{
      santa.reset();
      if(duel){
        const {feet,radius}=game.input;
        // A player halfway across the sill also needs to clear the closed leaf.
        if(game.input.level>level-.36&&(room.loft.inside(feet.x,feet.z)||feet.x<room.loft.sill+radius))game.input.threshold();
        duel.remove();installed.remove();installed=duel=null;
      }
      age=opening=open=0;
    }
    door.pose(open,0,chips.world);near=false;
    music();
    if(!duel)audio.radio.load(null);
    drawHUD();
  }
  function status(){
    const line=channels.find(v=>v.key)??speech;
    return {...(duel?.status()??idle),here:!!duel?.here,invited,heat:hot>0,guide:guide(),voice:speech.speaker==='player'&&speech.playing,language:hud.language,
      door:open===1?'open':opening?'opening':pending?'knocking':failed?'failed':'closed',open,near,
      loaded:!!duel&&!warming,elapsed:age,dialogue:line.key??null,speaker:line.speaker??null,
      playing:line.playing,played:speech.played+santa.played,lineTime:line.elapsed,lineProgress:line.progress,
      voices:channels.filter(v=>v.key).map(v=>({key:v.key,role:v.speaker,time:v.elapsed,progress:v.progress,playing:v.playing}))};
  }
  return {step,knock,burn,alert,restore,snapshot,status,touch:hud.touch,
    weaponHint:tool=>fighting()?duel.weaponHint(tool):null,
    block(source,down){duel?.block(source,down);if(down&&duel)music()},lower:()=>duel?.lower(),
    overlap:(x,z,y)=>duel?.overlap(x,z,y),clip:(x,z,dx,dz,y,t)=>duel?duel.clip(x,z,dx,dz,y,t):t,
    hit(event){duel.hit(event);music()},pick:(ray,distance)=>duel?.pick(ray,distance),canHit:hit=>duel?.canHit(hit),
    draw:camera=>duel?.draw(camera),disturb:hit=>duel?.disturb(hit),
    get effects(){return warming?null:duel?.effects},
    get staging(){return !!warming&&age>=.63&&door.nearby(game.camera)},
    get lost(){return duel?.lost},get guarding(){return duel?.guarding},get waiting(){return requested||!!pending}};
}
