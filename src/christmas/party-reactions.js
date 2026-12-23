import { MathUtils } from 'three'

const {smoothstep,lerp,clamp}=MathUtils
// A beat has an attack, a hold and a longer release. Evaluate from a clock,
// never by advancing a list of poses (the player can pause or rewind mid-beat).
function beat(t,a,b,c,d) {
  return smoothstep(t,a,b)*(1-smoothstep(t,c,d))
}

function respond(f,t,event,speech,visitor,actor) {
  const a=event?.power??0, side=event?.side??-1
  const agency=speech.key==='agency', speaking=speech.speaker==='santa'
  const u=speech.progress??0, seconds=speech.elapsed??0
  // The recorded syllables pull the shoulders up with the jaw. Keep the
  // pantomime legible even on a muted visit with no decoded audio envelope.
  const calling=speaking&&speech.key===actor.hoKey
  const ho=calling?Math.max(f.round,.72*Math.sin(Math.PI*u*3)**2):0
  const please=speaking&&!calling&&!agency?beat(u,0,.19,.61,.95):0
  const deny=agency?beat(seconds,.01,.31,1.18,1.66):0
  const explain=agency?beat(seconds,1.43,1.87,3.1,3.57):0
  const insist=agency?beat(seconds,2.27,2.55,2.83,3.22):0
  const finish=speaking&&!calling?beat(u,.813,.89,.935,1):0
  const flinch=beat(t,.01,.115,.146,.252), recoil=beat(t,.02,.205,.267,.56)
  const hunch=beat(t,.176,.374,.455,.83), catchUp=beat(t,.04,.29,.48,.91)
  const after=beat(t,.37,.64,1.18,1.97), glance=beat(t,.015,.182,.39,.79)
  const shake=deny*Math.sin(12.7*seconds)
  f.look=lerp(visitor,event?.yaw??visitor,glance)+.22*shake-.51*insist+.33*deny
  f.pitch=(event?.pitch??0)*glance+.33*insist+.14*finish
  f.blink=Math.max(a*flinch,insist*.54)
  f.shock=clamp(.3*f.shock+Math.max(a*(.72*catchUp+.29*after),.51*please,.65*deny,.49*explain,.34*ho),0,1)
  f.duck=a*hunch*(event?.alternate?1:.6)+.17*deny+.12*finish
  f.recoil=a*recoil
  f.lean=side*a*(recoil+.59*hunch-.42*after)+.31*please+.72*deny-.76*explain
  f.turn=-side*a*(.39*recoil+.22*hunch)-.34*deny+.28*explain
  f.nod=-.121*ho-.075*please+.1*insist-.11*finish
  f.startRight=a*(event?.alternate?beat(t,.18,.41,.56,.99):catchUp)
  f.startLeft=a*(event?.alternate?catchUp:beat(t,.136,.41,.5,.87))
  f.stop=Math.max(.81*a*after,please,deny)
  f.plead=Math.max(explain,.48*finish)
  f.ho=ho
  f.badge=insist
  f.deny=deny
  f.sweep=ho*.65+deny*shake
  f.recover=finish
  f.talk=Math.max(f.talk,.57*ho)
  f.round=Math.max(f.round,.91*ho)
}

function flight(f,actor) {
  const {phase,run,bank,age}=actor
  f.run=run
  f.swing=run?Math.cos((phase+.045)*Math.PI*2):0
  f.bounce=run?Math.cos((phase-.18)*Math.PI*4):0
  if(!run)return
  const glance=beat(age,1.53,1.81,2.04,2.42)
  f.look=lerp(f.look,.73*bank+1.24*glance,run)
  f.pitch=lerp(f.pitch,.07-.22*glance,run)
  f.lean=lerp(f.lean,-.56*bank+.14*f.swing,run)
  f.turn=lerp(f.turn,.15*bank+.22*glance,run)
  f.shock=Math.max(f.shock,.74*run)
  f.duck*=1-run
  f.recoil*=1-run
}

// Controls are sampled into a spare frame. A new hit borrows the interrupted
// pose just for its attack; snapshots therefore never retain a chain of hits.
export function reactionTrack() {
  let event=null, frame={}, spare={}
  function trigger(time,key,point,actor) {
    const dx=point.x-actor.x, dz=point.z-actor.z, range=Math.hypot(dx,dz)
    const angle=Math.atan2(dx,dz)-actor.yaw, yaw=Math.atan2(Math.sin(angle),Math.cos(angle))
    const serial=(event?.serial??0)+1
    const side=Math.abs(yaw)>.12?Math.sign(yaw):(serial%2?1:-1)
    const height=actor.floor+1.28+.34*actor.stand
    event={key,serial,side,start:time+.022,alternate:serial%2===0,yaw:clamp(yaw,-1.43,1.43),
      pitch:clamp(Math.atan2(height-point.y,Math.max(.3,range)),-.37,.67),
      power:key==='door'?.44:clamp(1.24-range*.116,.32,1),from:{...frame}}
  }
  function sample(now,time,visitor,speech,actor,eye) {
    const t=event?now-event.start:Infinity, f=spare
    f.time=time;f.stand=actor.stand;f.shock=actor.state==='flee'?.98:.08
    f.talk=speech.talk('santa');f.round=speech.rounding
    respond(f,t,event,speech,visitor,actor)
    flight(f,actor)
    if(actor.waiting){
      // Back against the stairwell wall: turn to the person coming down,
      // catch a breath and keep a hand up rather than freezing mid-stride.
      const rest=1-f.run,heave=.5+.5*Math.sin(time*5.8+2)
      const height=actor.floor+1.62
      f.pitch=lerp(f.pitch,clamp(Math.atan2(height-eye.y,Math.hypot(eye.x-actor.x,eye.z-actor.z)),-.62,.42),rest)
      f.duck=rest*(.17+.06*heave)
      f.shock=Math.max(f.shock,.48*rest)
      f.stop=.68*rest;f.plead=.54*rest
    }
    if(t<.135) {
      const mix=smoothstep(t,0,.135)
      for(const k in event.from) {
        if(k!=='time'&&k!=='stand'&&k!=='talk'&&k!=='round')f[k]=lerp(event.from[k],f[k],mix)
      }
    }
    for(const k in f)if(f[k]!==frame[k]) {spare=frame;frame=f;return true}
    return false
  }
  return {trigger,sample,get frame(){return frame},
    active:now=>event!==null&&now-event.start<1.97,
    snapshot:()=>({event,frame:{...frame}}),
    restore(state){event=state.event;frame={...state.frame}},
    status(now){return {role:'santa',serial:event?.serial??0,key:event?.key??null,age:event?now-event.start:null,
      yaw:frame.look,pitch:frame.pitch}}}
}
