import {recording,variations} from './cast-lines.js';
import ring from '../../content/christmas/bout.json';

const grace=.25;
export function dialogue(audio,fireLine){
  let cue,played=0,stalledAt,cry=null,since=0,oh=0;
  // Different deliveries between visits; Undo returns to the same take,
  // even when the snapshot fell in the silence between two shouts.
  const first=Math.floor(Math.random()*0x1000000);
  let turns={};
  const primed=new Map();
  const line=key=>key==='fire'?fireLine:recording('5b-'+key);
  function prepare(group){
    if(audio.speechTime===undefined)return false;
    const keys=variations[group],key=keys?keys[(turns[group]??first)%keys.length]:group;
    if(!primed.has(key))primed.set(key,load(key,line(key).url));
    return true;
  }
  // A blow knocks the words out of this actor, never the other one.
  // Undo restores the selection and jaw, not a second audible contact.
  function hurt(role,zone,pan){
    if(cue?.actor===role)stop();
    const choices=ring[role],last=turns.cry??-1;
    const index=zone==='belly'&&last!==3?3:(last+1)%choices.length;
    turns.cry=index;cry=choices[index];since=-.039;oh=0;
    audio.hurt(cry,role,pan,-since);
  }
  function jaw(dt){
    since+=dt;
    if(since>=cry[1]){cry=null;oh=0;return}
    const curve=cry[2],t=Math.max(0,40*since),i=Math.floor(t);
    oh=.01*(curve[i]+(curve[i+1]-curve[i])*(t-i));
  }
  function call(group,priority=1){
    if(cue&&priority<=cue.priority)return false;
    const choices=variations[group],n=turns[group]??first;
    const key=choices[n%choices.length];
    if(!speak(key,priority))return false;
    turns[group]=n+1;
    return true;
  }
  // Let some strikes land in silence. On the others, alternate a loaded
  // exhale with a response to an actual parry or miss. Never queue a grunt
  // behind a sentence or displace the words with a sound from an old blow.
  function effort(kind,swing){
    if(cue||cry)return;
    if(kind==='swing'){
      if(swing%2)call('effort',0);
    }else if(!(swing%2))call(swing%4?'breath':kind,swing%4?0:1);
  }
  function stop(){
    if(!cue)return;
    if(!primed.has(cue.key))cue.clip?.request.abort();
    cue.voice?.stop();cue=null;
  }
  function reset(){
    stop();turns={};played=0;cry=null;oh=0;
    for(const clip of primed.values())clip.request.abort();
    primed.clear();
  }
  function speak(key,priority=1){
    if(cue){
      if(cue.key===key||priority<=cue.priority)return false;
      stop();
    }
    const {role:actor,caption,url,start,duration,gain}=line(key);
    const text=!caption||actor==='player'?caption:`${actor[0].toUpperCase()}${actor.slice(1)}: ${caption}`;
    cue={key,text,actor,priority,url,start,duration,gain,clip:primed.get(key),age:0,mouth:0,round:0,wait:0};
    return true;
  }
  function load(key,url){
    const request=new AbortController(),clip={request,ready:false};
    audio.speech(url,request.signal).then(buffer=>{
      if(request.signal.aborted)return;
      clip.buffer=buffer;clip.ready=true;
    },error=>{
      if(request.signal.aborted)return;
      // Keep this subtitle, not a failed download for every future delivery.
      if(primed.get(key)===clip)primed.delete(key);
      console.error('5B voice:',key,error);clip.ready=true;
    });
    return clip;
  }
  function step(dt,duel,camera,background=false){
    if(cry)jaw(dt);
    if(!cue)return;
    const role=cue.actor,source=role==='santa'&&duel?.santa;
    if(source?.escaped||role==='bruno'&&duel?.state.escaped){
      stop();
      return;
    }
    // Starting muted leaves the game without an AudioContext. Request the
    // current line on first unlock, then join it at the subtitle's position.
    if(cue.url&&!cue.clip&&audio.speechTime!==undefined)cue.clip=load(cue.key,cue.url);
    if(cry&&since<cry[1]-.045)return;
    if(cue.clip&&!cue.clip.ready&&!cue.age&&cue.priority>0&&(cue.wait+=dt)<grace)return;
    const buffer=cue.url?cue.clip?.buffer:audio.boutTape;
    if(buffer)cue.duration=Math.min(cue.duration,buffer.duration-cue.start);
    // Pause stops both the source and step(). Resume at the saved word.
    if(cue.voice&&!cue.voice.active){
      if(cue.voice.elapsed>=cue.duration)cue.age=cue.duration;
      cue.voice=null;
    }
    if(!cue.voice&&buffer&&cue.age<cue.duration&&audio.speechTime!==stalledAt){
      cue.voice=audio.say(buffer,cue.key==='door',cue.gain,cue.age,cue.start,cue.duration);
      if(cue.voice){played++;cue.wait=0}
    }
    if(cue.voice){
      // A scheduled source can stay active on a frozen Web Audio clock.
      // Don't queue another one until the clock actually moves again.
      if(duel&&role!=='player'&&cue.key!=='door'){
        const p=source||duel.state,eye=camera.position,right=camera.matrixWorld.elements;
        const dx=p.x-eye.x,dz=p.z-eye.z,dy=p.floor+(source?1.19+.33*p.stand:1.5)-eye.y;
        const distance=Math.hypot(dx,dy,dz);
        cue.voice.place((dx*right[0]+dz*right[2])/Math.max(1,distance),distance,background);
      }
      const at=cue.voice.elapsed;
      if(at>cue.age){cue.age=at;cue.wait=0}
      else if((cue.wait+=dt)>=grace){
        stalledAt=audio.speechTime;
        cue.voice.stop();cue.voice=null;cue.age+=cue.wait;
        audio.recoverOutput(stalledAt);
      }
    }else cue.age+=dt;
    if(cue.age>=cue.duration){stop();return}
    // A short envelope opens the jaw. Low, voiced vowels round the lips;
    // a hiss has lots of high-frequency energy but barely opens the mouth.
    if(buffer&&cue.actor!=='player'){
      const samples=buffer.getChannelData(0),rate=buffer.sampleRate,at=Math.floor((cue.start+cue.age)*rate);
      const end=Math.min(samples.length,at+Math.round(.038*rate)),stride=Math.max(1,Math.round(rate/12000));
      let energy=0,edge=0,prev=samples[at];
      for(let i=at;i<end;i+=stride){
        const v=samples[i];energy+=v*v;edge+=(v-prev)**2;prev=v;
      }
      const tone=Math.max(0,1-1.76*edge/(energy+.00001)),level=Math.min(1,10.2*Math.sqrt(stride*energy/Math.max(1,end-at)));
      cue.mouth+=(level*(.39+.61*tone)-cue.mouth)*(1-Math.exp(-dt*31));
      cue.round+=(level*tone*tone-cue.round)*(1-Math.exp(-dt*23));
    }
  }
  function snapshot(){
    const state={turns:{...turns},cry,since,oh};
    if(cue){
      const {key,priority,age,mouth,round}=cue;
      Object.assign(state,{key,priority,age,mouth,round});
    }
    return state;
  }
  function restore(state){
    stop();
    ({cry,since,oh}=state);turns={...state.turns};
    if(!state.key)return;
    const {key,priority,age,mouth,round}=state;
    speak(key,priority);Object.assign(cue,{age,mouth,round});
  }
  return {speak,call,prepare,effort,hurt,step,stop,snapshot,restore,reset,get oh(){return oh},talk:role=>cue?.actor===role?cue.mouth:0,
    get elapsed(){return cue?.age??0},get progress(){return cue?cue.age/cue.duration:0},
    get rounding(){return cue?.round??0},get key(){return cue?.key},get text(){return cue?.text},get speaker(){return cue?.actor},
    get playing(){return !!cue?.voice?.active},get played(){return played}};
}
