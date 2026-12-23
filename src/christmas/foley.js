import {createRng} from '../util/rng.js';
import ring from '../../content/christmas/bout.json';
import festive from '../../content/christmas/festive.json';

// Signed travel across the listener and speed of the cutting hand. The
// blade can pass without landing: none of these envelopes schedules a hit.
const strokes={chop:[.11,.83],sweep:[.53,1.02],thrust:[.13,1.14],cross:[-.49,1.08],
  rise:[-.31,.95],hook:[-.39,1.22],plunge:[-.14,.75],reap:[.48,.93]};
const chips={wood:['trim','floor','stool'],metal:['magnet','key-tray','tap'],
  glass:['glasses','bottle','tumbler'],ceramic:['ceramic-cup','plates','crock'],
  plaster:['brick','screed'],paper:['grocery-bag','notebook','paper'],fabric:['duvet','rug','pillow']};

// Destruction and combat recordings use the same bounded playback pool.
// The actors' movements and blows use only the fight movies' audio tracks.
export function winterFoley(play,cues,{LANDING,DETAIL,SWING,BREAK,CONTACT}){
  const random=createRng(53821),last=new Map();
  const spread=()=>random()*2-1;
  function take(group){
    const i=((last.get(group)??0)+1+Math.floor(random()*(group.length-1)))%group.length;
    last.set(group,i);return group[i];
  }
  function cut(which,time,level,pan,rate,hz,priority,seconds){
    const key=typeof which==='string'?which:take(which);
    return play('contacts',time,level,pan,rate,hz,priority,cues[key],seconds);
  }
  function sweep(voice,time,end,duration){
    if(!voice)return;
    const pan=voice.pan.pan;
    pan.setValueAtTime(pan.value,time);
    pan.linearRampToValueAtTime(end,time+duration);
  }
  function cloth(time,level,pan,rate,hz){
    return play('bout',time,level,pan,rate,hz,SWING,take(ring.cloth));
  }
  function swing(now,pan,variant,tool,contact){
    const rate=(tool==='mallet'?.81:tool==='pry'?1.16:1)*(1+.05*spread());
    const start=now+Math.max(0,contact-.14/rate),hand=variant%2?-.29:.29;
    sweep(cloth(start,.22,hand,rate,5200),start,pan*.55,.14/rate);
  }
  const cries={};
  function hurt(now,cue,role,pan,lag){
    const old=cries[role];
    if(old){
      old.gain.gain.setTargetAtTime(0,now,.009);
      old.source.stop(now+lag);
    }
    const v=cries[role]=play('bout',now+lag,1.07,.92*pan,1,9900,CONTACT,cue);
    if(v)v.source.addEventListener('ended',()=>{if(cries[role]===v)cries[role]=null},{once:true});
  }
  let blade=false,hand=0,drive=1,stroke=-1;
  function neighbour(now,sound,attack,side,actor=0){
    const rate=1+.065*spread(),power=1+.08*spread();
    // Keep the wrist arc around its owner, even when almost off screen.
    // play() scales the start pan by .8; sweep() sets the AudioParam directly.
    const centre=.91*actor,width=1-.74*Math.abs(actor);
    if(sound==='knock'){
      // Same leaf, different knuckles. Leave the gap before the answer clear.
      const pan=.05*spread();
      cut('entry-door',now,.79*power,pan,.84*rate,3400,CONTACT,.118);
      play('wood-knock',now,.63,pan,rate,4900,DETAIL);
      play('contact-2',now+.006,.39*power,pan,.79*rate,790,DETAIL);
    }else if(sound==='latch'){
      cut('key-tray',now,.67,.14,1.27*rate,9200,CONTACT,.1);
      cut('magnet',now+.057,.58,.13,.97*rate,5800,DETAIL,.105);
      cut('kitchen-drawer',now+.109,.45,.06,.68*rate,1650,DETAIL,.17);
    }else if(sound==='swipe'||sound==='boot'||sound==='glove'){
      blade=sound==='swipe';stroke=now;
      const boot=sound==='boot',jab=attack==='jab';
      hand=blade?strokes[attack][0]:boot?.36:side?-.32:.32;
      drive=boot?1.25:jab?.76:attack==='plunge'||attack==='upper'?1.13:1;
      const speed=rate*(blade?strokes[attack][1]:boot?.83:jab?1.26:.98);
      const arc=hand*width;
      const pass=cloth(now,.28*drive,centre-arc,speed,blade?7200:4600);
      sweep(pass,now,.8*centre+.74*arc,.159/speed);
    }else if(sound==='steel'||sound==='ring'||sound==='block'){
      const dropped=sound==='ring',blocked=sound==='block';
      const pan=centre+width*(dropped?-.16:blocked?hand*.31:.18*side);
      const pace=rate*(dropped?.97:attack==='mallet'?.79:attack==='cane'?1.16:1);
      play('bout',now,(dropped?.75:.93)*power,pan,pace,10600,CONTACT,dropped?ring.drop[0]:take(ring.steel));
      if(!dropped)play('bout',now+.004,.28,pan,.9*pace,1300,DETAIL,take(ring.coat));
    }else if(sound==='catch'||sound==='bootBlock'){
      // Close, short and high on the guard. No deep chest tail, no cry.
      const boot=sound==='bootBlock',pan=centre+hand*.48*width;
      play('bout',now,.86*power,pan,rate*(boot?.98:1.18),7900,CONTACT,take(ring.punch),.123);
      play('bout',now+.012,.33,pan,rate,4800,DETAIL,take(ring.cloth),.114);
    }else if(sound==='hit'||sound==='ouch'||sound==='bootHit'){
      const out=sound==='hit',boot=sound==='bootHit',recent=!out&&stroke>=0&&now-stroke<.49;
      const pan=out?centre+width*side*.23:.75*centre+(recent?width*hand*.33:0);
      const heavy=boot||attack==='mallet',edge=out?(attack==='axe'||attack==='pry'):recent&&blade;
      const weight=heavy?1.3:recent?drive:1,pace=rate*(heavy?.8:attack==='cane'?1.12:1);
      play('bout',now,.99*power,pan,pace,7900,CONTACT,take(ring.punch));
      play('bout',now+.005,.61*weight,pan*.71,.78*pace,1640,CONTACT,take(ring.coat));
      if(edge)play('bout',now+.006,.19,pan,1.19*rate,8500,DETAIL,take(ring.steel),.064);
    }
  }
  function sole(now,level,pan,rate,soft){
    play('bout',now,(soft?.46:.79)*level,pan,rate,soft?1450:4300,DETAIL,take(ring.boots));
  }
  function fracture(kind,time,force,pan,rate){
    if(!chips[kind])return;
    const hard=kind==='glass'||kind==='ceramic';
    cut(chips[kind],time+.009,.67*force,pan+.09*spread(),rate*(.94+.13*spread()),
      hard?10700:6800,BREAK,hard?.47:.34);
  }
  function debris(kind,time,level,pan,rate,radius){
    // Driven by the actual landing, with no queued fall after Undo. A
    // splinter gets a shorter bite than a rail; no second shatter sample.
    if(!chips[kind]||kind==='glass'||kind==='fabric'||level<.08||kind==='wood'&&radius>=.22)return false;
    return !!cut(chips[kind],time,.86*level,pan,rate*(1+.075*spread()),
      kind==='metal'?7400:4600,LANDING,.046+Math.min(.1,radius*.42));
  }
  // Production sound, on the same admitted voices and gesture timeline.
  function meal(tool,now,force,pan,rate,scoring){
    const level=scoring?.19:tool==='saw'||tool==='drill'?.48:.87;
    play('festive',now,level*force,pan,rate,9800,scoring?DETAIL:CONTACT,take(festive[tool]));
  }
  let nextJet=0,nextDrip=0,lastSteam=0;
  function surge(now,flow,pan){
    if(now<nextJet)return;
    nextJet=now+.34+.08*random();
    play('festive',now,.39*flow,pan,.81+.21*flow+.06*spread(),2400+6700*flow,DETAIL,take(festive.jet));
  }
  function drip(now,{state,taps},camera){
    if(now<nextDrip)return;
    const eye=camera.position,axes=camera.matrixWorld.elements;
    // Choose a real, audible outlet rather than one stereo click for every
    // drop. The level and pace fade with the remaining head of water.
    let power=0,pan=0;
    for(const t of taps)if(t.hit){
      const x=t.x-eye.x,z=t.z-eye.z,r2=x*x+z*z;
      const energy=t.hit/(1+.34*r2);
      power+=energy;
      if(power*random()<energy)pan=(x*axes[0]+z*axes[2])/Math.sqrt(.61+r2);
    }
    const near=Math.min(1,Math.sqrt(power));
    nextDrip=now+(.16+.27*random())/(.5+near);
    if(near)play('festive',now,.34*near,pan,1+.17*spread(),8100,DETAIL,take(festive.drip));
    if(state.steam>.09&&state.quenched!==lastSteam){
      const x=state.hotX-eye.x,z=state.hotZ-eye.z,d=Math.hypot(x,z,1);
      const side=(x*axes[0]+z*axes[2])/d;
      play('festive',now,.35*state.steam/(1+.18*d),side,.85+.14*spread(),8600,DETAIL,festive.steam[0]);
      lastSteam=state.quenched;
    }
  }
  function reset(){stroke=-1;hand=nextJet=nextDrip=lastSteam=0;cries.bruno=cries.santa=null}
  return {swing,neighbour,hurt,sole,fracture,debris,meal,surge,drip,reset};
}
