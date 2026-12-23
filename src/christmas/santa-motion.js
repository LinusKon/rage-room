import { Euler, MathUtils, Quaternion, Vector3 } from 'three'
import { extension } from './stroke-speed.js'

// Seconds, except contact (a fraction of stroke). Reach is the distance at
// which he commits his feet, including drive, not a collision primitive.
export const punches={
  jab:      {hand:1,wind:.31,stroke:.34,contact:.36,rest:.16,reach:1.24,drive:.22,damage:14},
  straight: {hand:0,wind:.49,stroke:.44,contact:.42,rest:.26,reach:1.44,drive:.32,damage:24},
  hook:     {hand:1,wind:.56,stroke:.48,contact:.44,rest:.32,reach:1.06,drive:.23,damage:26},
  upper:    {hand:0,wind:.62,stroke:.51,contact:.46,rest:.34,reach:1.09,drive:.26,damage:28},
  kick:     {hand:0,wind:.79,stroke:.62,contact:.34,rest:.31,reach:1.52,drive:.22,damage:36},
}

const {lerp,smoothstep}=MathUtils
const {sin,cos,PI}=Math
const ease=t=>smoothstep(t,0,1)
const pulse=t=>t>0&&t<1?sin(PI*t):0
const out=f=>smoothstep(f.yielded||0,.65,1)

// Wrist targets relative to the pelvis in centimetres: chamber, contact,
// and the displacement off that line halfway through the outward stroke.
const paths={
  jab:      {from:[22,44,35],to:[1.1,53,79],bow:[1,1,0]},
  straight: {from:[-27,41,23],to:[-5.6,50,89],bow:[-1,1,0]},
  hook:     {from:[43,35,28],to:[1.5,46,58],bow:[22,3,5]},
  upper:    {from:[-31,24,29],to:[-6.6,46,60],bow:[-3,-8,5]},
}

// On a block the leg clock continues, but the impact clock stops. Fold
// the shin from the angle actually caught, never through the guard.
function frontKick(f,pose) {
  const {windup=0,slash=0,stepPhase=slash,parry=0,stun=0}=f
  const active=stun?smoothstep(stun,.82,1):1
  pose.balance=active*(stepPhase?1-smoothstep(stepPhase,.63,1):smoothstep(windup,.13,.81))
  pose.chamber=active*(stepPhase?1-smoothstep(stepPhase,.56,.96):smoothstep(windup,.29,.98))
  pose.thrust=active*ease(slash/punches.kick.contact)*(1-smoothstep(stepPhase,.43,.69))*(1-parry)*(1-.115*(f.press||0))
  pose.shin=f.highKick?.41-2.50*pose.thrust-.21*pulse(pose.thrust):.48-1.98*pose.thrust
}

// World anchors live on the party actor as scalars, alongside its clock in
// Undo. Keep this frame still during a drive or a stumble: the action below
// already cancels that root motion. Swept samples only read the last step.
function shuffle(legs,a,f,time) {
  const free=!(f.windup||f.stepPhase||f.slash||f.parry||f.stun||f.retreat)
  const start=!a.planted||free&&a.committed
  if(time===null&&start)return
  if(time!==null&&(free||start)){
    a.baseX=a.x;a.baseZ=a.z;a.baseYaw=a.yaw
  }
  const c=cos(a.baseYaw),s=sin(a.baseYaw)
  const dt=start||time===null?0:time-a.plantTime
  if(start){
    a.planted=true;a.swingBoot=-1
    a.rearYaw=a.frontYaw=a.baseYaw
  }
  if(time!==null){a.plantTime=time;a.committed=!free}
  const vx=free?f.drift||0:0,vz=free?f.advance||0:0
  const speed=Math.hypot(vx,vz),ahead=Math.min(.10,.15/Math.max(.01,speed))
  const travelX=c*vx+s*vz,travelZ=c*vz-s*vx
  let best=free?.064**2:.012**2,index=-1
  for(let j=0;j<2;j++){
    const foot=legs[j],x=.01*(foot.x+foot.spread),z=.01*foot.forward
    const homeX=a.baseX+c*x+s*z,homeZ=a.baseZ-s*x+c*z
    if(start){
      if(j){a.frontX=homeX;a.frontZ=homeZ}
      else {a.rearX=homeX;a.rearZ=homeZ}
    }
    foot.tx=homeX+ahead*travelX
    foot.tz=homeZ+ahead*travelZ
    const dx=homeX-(j?a.frontX:a.rearX),dz=homeZ-(j?a.frontZ:a.rearZ)
    // Open the base in the travel direction before drawing the other
    // boot after it. Prediction alone must never start another step.
    const outside=(j?1:-1)*(vx+.65*vz)>0
    const error=(dx*dx+dz*dz)*(outside?1.45:1)
    if(error>best&&(speed<.08||dx*travelX+dz*travelZ>0)){best=error;index=j}
  }
  if(dt&&a.swingBoot<0&&index>=0){
    a.swingBoot=index;a.swingPhase=0
    a.swingDuration=free?MathUtils.clamp(.27/Math.max(speed,.01),.103,.17):.11
    a.swingHeight=Math.min(8.2,2+15*Math.sqrt(best)+speed)
  }
  let blend=0,arc=0
  if(a.swingBoot>=0){
    const before=a.swingPhase
    if(dt){
      a.swingPhase=Math.min(1,before+dt/(free?a.swingDuration:.11))
      // Integrate the ease from the last sample: a change of destination
      // mid-step (a turn, stop or obstacle) cannot pop the moving ankle.
      blend=1-ease(1-a.swingPhase)/ease(1-before)
    }
    arc=pulse(a.swingPhase)
  }
  for(let j=0;j<2;j++){
    const foot=legs[j]
    let x=j?a.frontX:a.rearX,z=j?a.frontZ:a.rearZ,yaw=j?a.frontYaw:a.rearYaw
    if(j===a.swingBoot){
      if(dt){
        x=lerp(x,foot.tx,blend);z=lerp(z,foot.tz,blend);yaw=lerp(yaw,a.baseYaw,blend)
        if(j){a.frontX=x;a.frontZ=z;a.frontYaw=yaw}
        else {a.rearX=x;a.rearZ=z;a.rearYaw=yaw}
      }
      foot.lift=a.swingHeight*arc
      foot.roll=foot.lift*(.034-.054*a.swingPhase)
    }
    const dx=x-a.baseX,dz=z-a.baseZ
    foot.spread=100*(c*dx-s*dz)-foot.x
    foot.forward=100*(c*dz+s*dx)
    foot.turn=yaw-a.baseYaw
  }
  if(dt&&a.swingPhase===1)a.swingBoot=-1
}

export function boxingStep(legs,a,fight,time) {
  const {guard=1,yielded=0}=fight
  for(let j=0;j<2;j++){
    const foot=legs[j],set=smoothstep(guard,j?0:.27,j?.39:.71)*(1-out(fight))
    foot.set=set
    foot.spread=(j?8:-8)*set
    foot.forward=foot.z+(j?22:-21)*set
    foot.lift=4.8*pulse(set)
    foot.roll=foot.turn=0
  }
  if(guard===1&&!yielded)shuffle(legs,a,fight,time)
  else if(time!==null)a.planted=false
  for(let j=0;j<2;j++)actionStep(legs[j],j,fight)
}

// The front boot lands ahead of the coat; the back boot pushes, then
// catches up. Subtract the same root travel the duel applies, in cm.
function actionStep(foot,j,fight) {
  const {attack,windup=0,stepPhase:slash=fight.slash??0,drive=0,caughtPhase=0}=fight
  const {set}=foot
  if(!caughtPhase&&fight.retreat>0&&fight.retreat<1){
    const {retreat,back,across}=fight
    // The rear boot accepts the weight, then the front boot follows.
    // World displacement is removed only while that sole is planted.
    // travel() finishes its last, smaller impulse at .69.
    const step=j?smoothstep(retreat,.69,1):smoothstep(retreat,0,.69)
    const planted=(1-step)*set
    foot.spread+=across*planted
    foot.forward+=back*planted
    const lift=pulse(step)*set*Math.min(1,Math.hypot(back,across)/9)
    foot.lift+=6.5*lift;foot.roll+=(j?.16:-.13)*lift
  }
  const pivot=!j&&attack==='straight',kick=attack==='kick'
  if((!drive&&!pivot&&!kick&&!caughtPhase)||(!windup&&!slash))return
  const {contact}=punches[attack],t=slash/contact
  const advance=slash?1:smoothstep(windup,.55,1)
  const root=.25*advance+.75*ease((caughtPhase||slash)/contact)
  const weight=set*(fight.stun?smoothstep(fight.stun,.82,1):1)
  if(kick){
    if(j){
      // Set the support foot before lifting the rear knee. Take the
      // entire root drive back out of it while all the weight is here.
      const step=slash?1:smoothstep(windup,0,.32)
      const catchStep=caughtPhase?smoothstep(slash,.96,1):0
      const short=100*drive*(step-root)
      foot.forward+=short*(1-catchStep)*weight
      foot.lift+=(7*pulse(step)+Math.min(4,.5*Math.abs(short))*pulse(catchStep))*weight
      foot.roll+=.16*pulse(step)*weight
    }else{
      frontKick(fight,foot)
      const {chamber,thrust,shin}=foot,arc=pulse(thrust),raise=chamber*set
      // Carry the knee up and over, then unfold the ankle beneath it.
      // Solve back to the sole because the party plants boots, not hips.
      const high=fight.highKick,roll=.36-1.88*thrust-(high?.48:.16)*arc
      const y=(high?115+17*arc:100+12*arc)+4*thrust-13.6*cos(roll)-36.6*cos(shin)
      const z=(high?48+6*thrust-11*arc:54+3.5*thrust-4*arc)-13.6*sin(roll)-36.6*sin(shin)
      foot.spread+=raise*(16.5+6*thrust)
      foot.forward=lerp(foot.forward,z,raise*(2-raise))
      foot.lift+=y*raise*raise
      foot.roll+=roll*raise*raise
    }
    return
  }
  const land=.67*contact
  const step=j?.51*advance+.49*ease(t/.67):smoothstep(slash,land,.78)
  let arc=drive||pivot?pulse(step)*weight:0
  foot.forward+=100*drive*(step-root)*weight
  if(caughtPhase){
    // At contact the drive stops short. Let the rear boot take the
    // rebound before bringing the planted lead foot off that actual mark.
    const retreat=j?smoothstep(slash,.78,1):smoothstep(slash,Math.max(land,caughtPhase),.78)
    foot.spread+=fight.across*(1-retreat)*weight
    foot.forward+=(fight.back*(1-retreat)-100*drive*(1-root)*retreat)*weight
    arc=Math.max(arc,pulse(retreat)*weight)
  }
  foot.lift+=(j?5.8:pivot?10.5:6.2)*arc
  foot.roll+=(j?-.12:pivot?.47:.21)*arc
}

// Sample straight from the clock. In particular a swept contact query can
// visit another phase and come back without advancing easing or hat springs.
export function boxer(hips,spine,head) {
  const angles=new Euler(), rotation=new Quaternion(), rollPalm=new Quaternion()
  const torso=new Quaternion(), inverse=new Quaternion()
  const target=new Vector3(), up=new Vector3(0,1,0)
  const box={sample,aim,glove,mix:0,shock:0,blink:0,sway:0,bounce:0,grip:0}
  let path,lead,hook,upper,load,hit,arc,trail,slip,block,drop,flinch,side,zone,hands,bob,laugh,bind,catchUp
  let rock,leadIn,breath,cover

  function sample(f,transfer=0) {
    const {time=0,run=0,swing=0,bounce=0,look=0,ho=0,talk=0}=f
    const {guard=1,attack,windup=0,slash=0,parry=0,stun=0,yielded=0,weave=0,recover=0,
      press=0,glance=0,impact,ready=0,drift=0,advance=0,oh=0}=f.fight
    const mix=box.mix=guard*(1-out(f.fight))
    if(!mix)return
    hands=smoothstep(yielded,0,.35)
    box.grip=mix*(1-hands)
    zone=f.fight.zone;side=f.fight.side||1
    const recoil=smoothstep(1-stun,0,.18)
    const weight=(impact?.tool==='spray'?.24:1)*(1-hands)
    flinch=recoil*smoothstep(stun,.14,.8)*weight
    catchUp=smoothstep(1-stun,.2,.51)*smoothstep(stun,0,.45)*weight
    block=parry*(1-hands)
    bind=press*(1-hands)
    laugh=ho*(.32+.68*talk)*(1-hands)*(1-flinch)*(1-.72*pulse(windup))*(1-oh)
    const active=(1-block)*(1-hands)*(stun?1-recoil:1)
    const jab=attack==='jab',cross=attack==='straight'
    hook=attack==='hook';upper=attack==='upper'
    path=paths[attack]
    lead=punches[attack]?.hand?1:-1
    box.feint=box.chamber=box.thrust=0
    if(attack==='kick'){
      // K31, 24 fps study: left glove out at 18, back by 36,
      // knee up at 61, heel driven out at 66–75. Shorten the hold and
      // guard pause; the false lead never gets a damage probe.
      box.feint=.72*active*smoothstep(windup,0,.22)*(1-smoothstep(windup,.22,.5))
      frontKick(f.fight,box)
      load=box.balance
      hit=box.thrust
      arc=pulse(hit)
      trail=0
    }else{
      const contact=punches[attack]?.contact
      const extend=slash?extension(attack,slash/contact):0
      const pull=slash?smoothstep(slash,contact,1):0
      load=(slash?1-extend:ease(windup))*active
      hit=extend*(1-pull)*active
      arc=4*extend*(1-extend)*active
      trail=4*pull*(1-pull)*active
    }
    drop=pulse(recover)*(1-hands)+.87*catchUp
    slip=weave*(1-hands)
    // Between the studied extensions, rock back onto the rear heel and
    // roll under the line. The shoulder tests the guard slightly ahead
    // of the weight. Real steps replace the rhythm under load.
    const free=ready*(1-hands)*(1-block)*(1-recoil*smoothstep(stun,0,.38))*
      (slash?smoothstep(slash,.64,1):1-smoothstep(windup,0,.53))
    const rhythm=time?free*(1-.72*run)*(1-.72*Math.abs(slip)):0
    const beat=time*6.9+.57*sin(time*3.21)
    const weightShift=rhythm*(.85*sin(beat)+.26*sin(2*beat))
    const across=free*MathUtils.clamp(drift,-1,1),toward=free*MathUtils.clamp(advance,-1,1)
    rock=weightShift+.56*free*transfer+.4*across
    leadIn=rhythm*sin(beat+.64)+.55*across
    breath=rhythm*sin(3.52*time)
    bob=rhythm*(.83*cos(2*beat-.46)+.38*sin(beat))+.3*breath
    cover=oh*(1-hands)*(1-load-hit+box.thrust)
    box.heel=weightShift*(1-run)
    box.gaze=-.31*leadIn-.26*across-.17*slip-.19*side*flinch

    // A short set for the jab; sit down beneath the high line before a
    // hook or an uppercut. Let the hips lead and the shoulders finish.
    const duck=(hook?.77:upper?1.38:cross?.23:.04)*load
    const fold=flinch*(zone==='belly'?1:zone==='leg'?.57:0)
    const snap=flinch*(zone==='head'?1:zone==='chest'?.64:.26)
    const twistBack=(impact?.leverage??0)*(flinch-.45*catchUp)
    const compression=(impact?.load??0)*flinch
    // Transfer onto the planted left boot. The hip drives the heel;
    // the chest leans back as counterweight, eyes still on the visitor.
    const kicking=attack==='kick'
    const shift=1.3+3.8*rock+5.5*slip+(kicking?12.5:hook?4.6:jab?-.8:-5)*load+
      (hook?8.3:cross?2.6:upper?1:1.4)*hit-5.2*side*flinch+3.5*side*catchUp+7*(impact?.lateral??0)*flinch
    const sink=5.5+2.1*bob+11*duck+2.4*Math.abs(slip)+2*drop+3*block+8*fold+
      (zone==='leg'?6:1.6)*flinch-(upper?4:1.5)*hit+2.6*bounce*run-3*hands-1.3*laugh+4.8*compression+3.6*catchUp+2.4*bind
    const forward=1.6+(kicking?16:jab?-.85:-4.6)*load+(cross?8:hook?7:jab||kicking?2:5.7)*hit+1.9*trail
      -10.3*flinch*(impact?.front??1)-3.7*hands-3*bind+3.4*catchUp+2.9*rock+2*toward
    hips.position.lerp(target.set(shift*.01,.94-.01*sink,.01*forward),mix)
    const twist=(kicking?.34:jab?.07:hook?.59:cross?-.3:-.25)*load+(kicking?.18:jab?-.28:hook?-.51:cross?.97:.87)*hit
    const yaw=-.23+twist+.21*slip+.43*twistBack+.15*lead*block+.18*hands-.14*leadIn-.28*box.feint
    const pitch=.115+.043*bob+.035*toward+.22*duck+(cross?.19:upper?-.04:.06)*hit+.082*drop-.34*snap+.34*fold-.2*hands+.095*catchUp-
      (kicking?.2*load+.41*hit+.11*block-.08*box.feint:0)-.058*laugh
    const roll=-.028-.18*slip-.077*rock+(kicking?-.079:-.085*lead)*load+.085*lead*hit+side*(.18*flinch-.066*catchUp)
    hips.rotation.y=mix*(.42*yaw-.12*lead*arc*(jab?.15:1))
    rotation.setFromEuler(angles.set(pitch,yaw,roll,'ZXY'))
    torso.copy(spine.quaternion).slerp(rotation,mix)
    inverse.copy(torso).invert()
    spine.quaternion.copy(hips.quaternion).invert().multiply(torso)
    rotation.setFromEuler(angles.set(.085+.12*duck-.43*snap+.22*fold-.15*hands-.16*laugh+.055*bob+.081*catchUp-.06*cover,
      .43*look+side*(.45*snap-.14*catchUp)-.09*twist+.21*glance-.096*rock,
      -.06+.38*roll+.21*side*snap-.052*laugh-.072*leadIn,'YXZ'))
    head.quaternion.slerp(rotation.premultiply(inverse),mix)
    box.shock=Math.max(flinch,hands*.85)
    box.focus=box.grip*(1-flinch)*(.69+.21*load+.31*hit-.21*box.thrust)*(1-.62*laugh)
    box.blink=Math.max(smoothstep(flinch+Math.abs(glance),.65,.98),.78*laugh)
    box.sway=lead*(1.1*arc-.77*trail-.41*load)-slip+.93*side*flinch+.43*rock+run*swing-.72*side*catchUp
    box.bounce=duck-.9*arc+.57*trail-1.2*snap+run*bounce-.54*laugh+.62*catchUp+.32*bob
    box.hem=.083*duck+.112*catchUp+.065*compression+.072*block
  }

  function blend(point) {
    if(box.mix===1)point.copy(target)
    else point.lerp(target,box.mix)
  }

  function aim(s,shoulder,hand,pole) {
    const striking=path&&s===lead, rear=s<0
    const falseLead=rear?0:box.feint,reach=striking?hit:.7*falseLead
    const lift=s*leadIn+1.2*breath+1.7*cover
    target.set(s*(22.76+1.8*reach),44.6+lift+.5*bob+2*reach+2.4*hands+1.4*laugh,2.8+4.3*reach-2.6*(striking?load:0)+2*s*leadIn)
    blend(shoulder)
    // Work in the opponent's frame, not the turning coat's. The off hand
    // stays by the cheek. Hook arcs out at elbow height; upper scoops up
    // with the elbow below the wrist. Both return on a different line.
    const tuck=striking?0:load+hit-box.thrust
    const hurt=flinch*(zone==='arm'&&s===side?1:.32)
    // Follow the sideways lean so neither glove crosses his mouth.
    let x=s*((rear?20:18)+5*tuck)+9*slip+4.6*rock-5*side*flinch+6*box.chamber+6*box.thrust
    let y=(rear?49:46)+bob+2.1*lift+3*tuck-6*drop-20*hurt
    let z=(rear?32:39)+1.2*bob+2*tuck-3*hurt-10*box.chamber-13*box.thrust+(rear?-2:5.6)*leadIn
    if(falseLead){x-=12*falseLead;y+=4*falseLead;z+=27*falseLead}
    if(rear&&box.thrust){x-=16*box.thrust;y-=23*box.thrust;z-=6*box.thrust}
    if(striking){
      const {from,to,bow}=path,rest=1-load-hit
      x=x*rest+from[0]*load+to[0]*hit+bow[0]*arc-(hook?9:0)*trail+s*13*block
      y=y*rest+from[1]*load+to[1]*hit+bow[1]*arc-7*trail-15*block
      z=z*rest+from[2]*load+to[2]*hit+bow[2]*arc+5*trail-9.5*bind
    }
    target.set(lerp(x,s*35,hands),lerp(y,67,hands),lerp(z,22,hands)).applyQuaternion(inverse)
    blend(hand)
    target.set(s*(.98-.53*reach),-1+(hook?1.01:0)*reach,.12+.21*reach).applyQuaternion(inverse)
    blend(pole)
  }

  function glove(s,lower,wrist) {
    const turn=path&&s===lead?(upper?.95:hook?-.69:-1)*hit:s>0?-.8*box.feint:0
    const twist=-s*PI*.5*(1+turn)*(1-hands)
    target.copy(lower).applyQuaternion(torso)
    if(hands)target.lerp(up,.64*hands).normalize()
    rotation.setFromUnitVectors(up,target).multiply(rollPalm.setFromAxisAngle(up,twist))
    wrist.slerp(rotation.premultiply(inverse),box.mix)
  }
  return box
}
