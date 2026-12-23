import { Euler, MathUtils, Quaternion, Vector3 } from 'three'
import { finish, grid } from './craft.js'
import { brass, clamp, dress, garment, gilt, joint, mix, oval, shade } from './neighbour-sculpt.js'
import { arm, leg } from './neighbour-rig.js'
import { contactSkin } from './neighbour-contact.js'
import { attacks } from './bruno-motion.js'
import { footwork } from './bruno-footwork.js'
import { extension as releaseCurve } from './stroke-speed.js'

// Shared by the mesh and the contact probe: centimetres from the grip,
// then the spine and the cutting edge in the blade's plane.
const curve = [[9.42,-2.5,7.84],[13,-2.6,8.1],[22,-2.89,7.89],[31,-3.21,7.07],
  [36,-3.32,5.88],[40,-3.48,4],[44,-3.65,1.15],[48,-3.87,-3.84]]

function chefKnife(hand,m) {
  const knife=joint(hand,'Carving knife',0,0,0)
  // A palm swell below the little finger and a shallow seat under the
  // thumb. The central oval matches the rolled fingertip pads in arm().
  const tang=[garment([
    [-7.45,1.97,2.72,-.19],[-6.83,1.94,2.62,-.15],[-5.32,1.69,2.36,-.12],
    [-4.08,1.54,2.24,-.12],[0,1.54,2.24,-.12],[4.7,1.54,2.24,-.12],
    [6.05,1.53,2.28,-.17],[7.3,1.57,2.41,-.26],[8.16,1.63,2.45,-.25]
  ],0,24,(a,[y,rx,rz,z])=>{
    const grain=Math.sin(9*a+.35*Math.sin(.84*y+3*a))+.44*Math.sin(5*a-.24*y)
    return [[.115+rx*Math.sin(a),y,z+rz*Math.cos(a)],shade(0x26121b,0x93462c,.44+.31*grain)]
  },1)]
  // Turned brass butt and an asymmetric steel bolster. The forward lip
  // protects the index finger and narrows into the heel of the blade.
  const steel=0xc8d3d9, shadow=0x465057
  const collar=rows=>garment(rows,0,16,(a,[y,rx,rz,z,tint])=>
    [[.115+rx*Math.sin(a),y,z+rz*Math.cos(a)],tint],1)
  const silver=[collar([
    [-8.46,.01,.01,-.2,gilt],[-8.43,1.52,2.25,-.2,brass],[-8.24,2.02,2.72,-.2,gilt],
    [-7.85,2.07,2.83,-.2,brass],[-7.7,2.04,2.79,-.2,shadow],[-7.52,2.02,2.77,-.2,shadow],
    [-7.44,2.06,2.84,-.2,gilt],[-7.27,2.05,2.83,-.2,brass],[-7.24,1.88,2.59,-.2,brass]
  ]),collar([
    [7.86,1.60,2.43,-.25,shadow],[7.94,1.68,2.53,-.25,gilt],[8.15,1.74,2.61,-.25,brass],
    [8.24,1.76,2.71,-.23,shadow],[8.31,1.99,3.66,.48,steel],[8.44,2.12,4.51,1.13,0xffffff],
    [8.78,2.11,4.58,1.17,steel],[9.03,1.92,4.43,1.15,shadow],[9.40,1.29,4.23,1.22,steel],
    [9.93,.88,3.90,1.17,0xf4f8ff],[9.97,.16,3.38,1.14,steel]
  ])]
  // The polished secondary bevel turns all the way up into the point.
  for (const s of [-1,1]) {
    silver.push(grid(5,curve.length-1,(i,j)=>{
      const [y,back,edge]=curve[j], x=[.49,.48,.28,.21,.2,.012][i]*(1-.89*(j/7)**3)
      return [[s*x,y,mix(back,edge,[0,.09,.64,.85,.86,1][i])],
        [0xc0cbd0,0xf6fbff,0xbed5df,0x768da1,0xffffff,0xfaffff][i]]
    }),oval([.115+s*1.8,-6.23,-.14],[.16,.51,.51],brass,0,10),
      oval([.115+s*1.9,-6.23,-.14],[.1,.29,.29],gilt,0,8))
    // Three chased diamonds in the heel, flush with the broad grind.
    for(let i=0;i<3;i++) tang.push(oval([s*.45,12+i*1.69,-.64],[.054,.63,.38],0x556175,0,4))
  }
  silver.push(grid(1,curve.length-1,(i,j)=>[[(i-.5)*.98*(1-.89*(j/7)**3),curve[j][0],curve[j][1]],0xeef8fc]),
    grid(1,1,(i,j)=>[[(i-.5)*(j?.025:.97),9.42,j?7.84:-2.5],0x849cae]))
  dress(knife,m.gloss,tang)
  dress(knife,m.steel,silver)
  return knife
}

// Only the irises behind the smoked lenses move in texture space. The rims,
// normal map and specular highlights remain fixed to the 3D glass. Closing
// the upper lid pulls the skin above the iris over it in the same sample.
function eyes(material) {
  const gaze=new Vector3()
  material.customProgramCacheKey=()=> '5b-portrait'
  material.onBeforeCompile=shader=>{
    shader.uniforms.portraitGaze={value:gaze}
    shader.fragmentShader='uniform vec3 portraitGaze;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 portraitUV=vMapUv;
      vec2 p=portraitUV*vec2(2048.,2560.)-vec2(256.,2277.6);
      p.x-=sign(p.x)*66.6;
      float eye=1.-smoothstep(.54,1.,length(p*vec2(.036,.075)));
      float lid=portraitGaze.z*(1.-smoothstep(.6,1.08,length(p*vec2(.032,.058))));
      float crease=p.y-4.+p.x*p.x*.006;
      float cover=mix(-18.,13.,smoothstep(-.85,.85,crease));
      portraitUV+=(vec2(0.,lid*cover)-eye*portraitGaze.xy)/vec2(2048.,2560.);
      diffuseColor*=texture2D(map,portraitUV);
      diffuseColor.rgb*=1.-.58*lid*(1.-smoothstep(.1,2.4,abs(crease)));
    `)
  }
  return gaze
}

const ease=t=>MathUtils.smoothstep(t,0,1)

// Three keyed poses per blow: chamber, extension, follow-through. Offsets
// from the same neutral stance, not independent clips: a block or impact
// can take the weight off any of them and hand it straight to the recoil.
//   sink, hip yaw | spine pitch/yaw/roll | upper pitch/spread, elbow bend/turn
//                 | blade pitch, elbow swivel, wrist yaw/bank (metres, radians)
const overhead=[0,-.17, -.21,-.34,.121, -2.02,.154,-1.09,-.22, -.70,-.43,.95,.23]
const high=[0,.12, .087,.095,0, -1.56,0,-.16,0, 1.32,-.72,.21,-.446]
const down=[.045,.32, .342,.50,-.124, -.62,0,.49,.44, 1.66,0,.31,0]
const wide=[0,.34, .262,.71,-.124, -1.08,0,-.34,.52, 1.54,0,.31,0]
const backhand=[0,-.20, .262,-.41,.156, -1.24,.62,.69,-.64, 1.73,0,.31,0]
const gestures={
  chop:[overhead,high,down],
  sweep:[
    [.075,-.38, .095,-.57,.18, -.20,.69,-.39,-.7, 1.13,-.43,.95,.76],
    [0,.12, .185,.248,0, -1.21,0,.02,0, 1.46,-.72,.21,-.446],wide],
  thrust:[
    [.026,-.25, .167,-.39,.12, -.23,.274,-.61,-.22, .67,-.43,.14,-.22],
    [.038,.12, .087,.095,0, -1.38,0,-.16,0, 1.54,-.72,.21,-.446],
    [.067,.23, .28,.21,-.034, -1.16,0,-.23,.18, 1.43,-.48,.19,-.22]],
  cross:[
    [0,.25, .06,.52,-.159, -1.46,-.186,-.66,1.03, .68,-.43,-.5,-.82],high,backhand],
  rise:[
    [.12,-.19, .39,-.38,.29, -.18,.24,.42,-.16, 2.16,-.25,.73,-.14],
    [.018,.13, .024,.22,.05, -1.3,0,-.28,0, .98,-.5,.18,-.35],
    [0,.29, -.21,.51,-.17, -2.16,.02,-.97,.62, .09,-.28,.24,.4]],
  hook:[
    [0,-.25, -.06,-.4,.012, -1.31,1.1,-.62,-.62, 1.53,-.96,.67,.62],
    [0,.1, -.065,.12,-.06, -1.77,.07,-.28,.03, 1.04,-1.06,.19,-.49],
    [0,.41, .022,.68,-.21, -1.74,-.15,-.71,.77, 1.22,-.85,.19,.19]],
  plunge:[
    [0,.16, -.24,.25,-.18, -2.35,.11,-1.52,.44, 1.34,-.87,-.14,-.47],
    [.066,.14, .28,.18,.024, -1.81,0,-.11,.05, 1.98,-.64,.32,-.17],
    [.103,-.12, .49,-.14,.11, -.94,.17,.19,-.16, 2.18,-.41,.01,-.14]],
  reap:[
    [.079,.28, .24,.49,-.27, -1.06,-.26,-.29,.91, 1.32,-.26,-.71,-.53],
    [.155,.082, .43,.12,.18, -.94,0,.29,0, 1.8,-.49,.25,-.35],
    [.117,-.36, .39,-.62,.24, -.36,.65,.33,-.57, 1.83,-.15,.21,.44]],
}

export function createNeighbour(root) {
  const mesh=root.getObjectByProperty('isSkinnedMesh',true), {material,skeleton}=mesh
  const bones=Object.fromEntries(skeleton.bones.map(b=>[b.name,b]))
  const {Hips:pelvis,Spine02:lower,Spine01:middle,Spine:upper,neck,Head:head,Muzzle:mouth,Jaw:jaw,Belly:belly}=bones
  const hips=pelvis.position.clone(), diaphragm=lower.position.y, stomach=belly.position.clone()
  const torso=new Euler(), bendBody=new Quaternion(), turnHead=new Quaternion()
  mesh.castShadow=mesh.receiveShadow=true
  material.map.anisotropy=4
  const gaze=eyes(material), region=contactSkin(mesh)
  const arms=[arm(bones,-1),arm(bones,1)], legs=[leg(bones,-1),leg(bones,1)]
  const steps=footwork(legs)
  const key=new Float64Array(high.length)
  const knife=chefKnife(arms[0].wrist,{gloss:finish(.32,.1),steel:finish(.19,.51)})
  // Geometry and edge probes share this centimetre frame. The handle sits
  // across the palm just inside the knuckles, not at the wrist pivot.
  knife.scale.setScalar(.01)
  knife.quaternion.copy(arms[0].palm)
  knife.position.set(.029,0,.07962).applyQuaternion(knife.quaternion)

  const cloth=new Vector3()
  function body({time=0,walk=0,phase=0,windup=0,slash=0,yielded=0,weave=0,
    talk=0,round=0,look=0,pitch=0,zone='chest',side=1,parry=0,guard=0,
    ready=0,drift=0,advance=0,oh=0,attack='chop',recover=0,missed=false,
    feet,release=0,flee=0,press:resistance=0,glance=0},impact,stun,carry=0) {
    if(impact){zone=impact.zone;side=impact.side}
    // The struck joint leads. Rib cage, supporting knee and loose cloth
    // arrive later, and counter-rotate on the way back to balance.
    const since=1-stun, spray=impact?.tool==='spray'
    const pop=ease(since/.086)*(1-ease((since-.104)/.38))
    const load=ease(since/.253)*(1-ease((since-.29)/.56))
    const catchUp=ease((since-.22)/.24)*(1-ease((since-.48)/.52))
    const surrender=ease(yielded), wipe=spray?load+.29*catchUp:0
    const brace=(spray?.24:1)*(1-surrender), recoil=(.39*pop+.61*load)*brace
    const torque=(impact?.leverage??side)*brace, height=impact?.high??0
    const motor=impact?.hz?Math.sin(since*impact.duration*impact.hz*2*Math.PI)*recoil:0
    const drop=(impact?.load??0)*load*brace, drive=impact?.front??1
    const collapse=.68*load+.32*catchUp, swayBack=side*catchUp*brace
    const block=parry*(1-surrender)*(stun?1-ease(since/.2):1)
    const active=(1-surrender-block)*(1-ease(since/.21)*(1-ease((since-.37)/.63)))
    const scalp=zone==='head'?pop*brace:0, chest=zone==='chest'?recoil:0
    const gut=zone==='belly'?load*brace:0, armHit=zone==='arm'?pop*brace:0
    const limp=zone==='leg'?collapse*brace:0, swingBack=zone==='arm'?swayBack:0
    const {contact,lead,draw,stroke}=attacks[attack],sweep=attack==='sweep'||attack==='reap'
    const stab=attack==='thrust', broad=attack==='sweep', highDraw=attack==='chop'
    // The held high hand, a low coil, and the lunge ending at full reach
    // came from three different takes. Keep the measured acceleration;
    // compress the long held end poses into the playable recovery window.
    const gather=ease(windup/draw), anticipation=.68*Math.sin(Math.PI*windup)
    const measured=stab||broad||highDraw
    const cut=measured?releaseCurve(attack,slash/contact):ease(slash/contact)
    const hold=stab?.135:broad?.053:0
    const through=ease((slash-contact-hold)/(.27-hold)), settle=ease((slash-contact-.27)/(.73-contact))
    const up=(slash>0?1-cut:gather)*active
    // Only a landed edge checks the follow-through. The wrist still
    // reaches the sampled point; the elbow yields behind it.
    const bind=resistance*active
    const hit=(cut-through)*active, low=(through-settle)*(active-.32*bind)
    const dip=anticipation*active, huff=recover*ease(recover/.52)*active
    const [loadPose,extension,finish]=gestures[attack]
    for(let i=0;i<key.length;i++)key[i]=up*loadPose[i]+hit*extension[i]+low*finish[i]
    const [sink,twist,lean,turnBody,roll,liftArm,fan,flex,reachAcross,rake,elbow,rotate,cant]=key
    const slip=weave*active
    const idle=active-up-hit-low, breath=Math.sin(2.37*time), sway=.027*breath*idle
    const cycle=feet?MathUtils.clamp((feet[1].forward-feet[0].forward)/.38,-1,1):Math.sin(phase)
    const press=feet?(feet[1].lift-feet[0].lift)/.084:Math.cos(phase)
    // In a shuffle the stance is staggered even at rest. Don't read that
    // permanent offset as a running stride. The free boot identifies the
    // supporting hip; the signed travel decides which way the weight goes.
    const guardWeight=ready*idle*(1-flee)*(1-release)
    const lateral=MathUtils.clamp(drift/1.35,-1,1)*guardWeight
    const forward=MathUtils.clamp(advance/1.8,-1,1)
    const back=Math.max(0,-forward)*guardWeight
    const walking=walk*(idle-guardWeight*(1-Math.max(0,forward)))
    const stride=cycle*walking, over=missed?low*ease((slash-contact-.2)/.115):0
    const rock=guardWeight&&guardWeight*(.74*Math.sin(3.8*time)+.26*Math.sin(6.1*time))
    const trail=guardWeight&&guardWeight*ease(time/.25)*(.72*Math.sin(3.8*time-.61)+.28*Math.sin(6.1*time-.97))
    const bob=guardWeight*breath, plant=press*guardWeight*(feet?1:walk)
    // Sink on the rear hip first. While the elbow holds its chamber,
    // transfer onto the front foot and let the chin lead the release.
    // End this change of weight before the first swept edge sample.
    const loadHip=(ease(windup/(draw*.73))-gather)*active
    const launch=(slash?1-ease(slash/(contact-.18)):ease((windup-draw)/(1-draw)))*active
    const coil=loadHip-.47*launch
    // The measuring hand follows the striking shoulder by about a frame
    // of the 24 fps study, even on the shorter cross and rising return.
    const late=(slash-.043/stroke)/contact
    const lag=slash?(cut-(measured?releaseCurve(attack,late):ease(late)))*active:0
    const freeUp=slash?up+lag:ease((windup-.105)/draw)*active,freeHit=hit-lag
    const stagger=side*recoil, spring=block*(guard?2.6-1.6*guard:1), jolt=load*brace
    const whip=torque*(.81*pop+.37*load-.34*catchUp), shift=lead*(hit-.96*up+.72*low)
    const flinch=spray?pop:0, run=walking*flee
    const lunge=stab?hit+.86*low:0,freeLunge=stab?freeHit+.86*low:0
    const recoilRoll=torque*(pop-.54*load-.46*catchUp)
    const recoilLift=brace*(pop-.68*catchUp)*(1+.32*height)
    // Hips unwind before the striking shoulder. The free hand measures
    // the distance, then flies back to balance the lunge (frames 13–25).
    const uncoil=(stab?.24:broad?.31:highDraw?.14:0)*4*cut*(1-cut)*active
    pelvis.position.set(-.046*press*walking-.047*stagger-.066*side*limp+.048*block+.057*shift
      +.031*swayBack+.092*recoil*(impact?.lateral??0)+.049*slip
      +.033*rock-.026*plant+.034*lateral-.06*lead*coil,
      -.038*cycle*stride-.027*up-.05*hit-.078*low-.042*surrender-.109*limp-.052*gut-.0461*spring
      -.047*drop-.038*dip-.024*huff-.013*walking-.027*catchUp*brace-.039*over-.042*lunge-.036*run-sink-.055*Math.abs(slip),
      .062*hit+.058*low-.077*recoil*drive-.0686*block-.055*up+.026*catchUp*brace+.041*lunge-.024*bind
      +.018*guardWeight-.04*back-.048*coil+.024*launch).add(hips)
    pelvis.position.y-=.063*guardWeight+.014*bob+.016*Math.abs(plant)+.029*loadHip+.014*launch
    pelvis.rotation.set(0,-.15*stride+twist+uncoil-.16*slip-.13*guardWeight+.083*rock+.18*lateral
      +loadPose[1]*coil+.21*torque*(load-.51*catchUp),
      -.057*press*walking-.152*limp*side+.043*spring-.068*shift-.043*rock-.034*lead*coil,'YXZ')
    lower.position.y=diaphragm+.0047*breath*idle-.015*gut-.011*drop
    torso.set(sway*.55+lean-.39*chest*drive
      +.16*lunge+.17*run
      -.127*scalp+.494*gut-.134*armHit+.158*limp-.25*block+.072*surrender+.103*drop+.093*huff+.082*catchUp*brace
      +.14*dip+.081*walking-.112*flinch+.115*(chest-gut)*height+.018*motor+.176*over
      +.114*guardWeight+.043*bob-.13*back+.057*launch,
      -.054+.262*stride+turnBody-.71*uncoil+.14*slip+.094*lunge
      +whip*(zone==='arm'?.61:zone==='leg'?.14:.29)-.38*block-.19*wipe+.14*flinch*side
      +.076*guardWeight-.14*trail-.24*lateral-.42*loadPose[1]*coil,
      .074*stride+roll-.22*slip+side*(.2*chest+.13*scalp+.178*gut+.248*armHit+.32*limp)
      -.11*swayBack-.244*block+.065*surrender+.099*wipe
      +.059*guardWeight-.067*trail-.103*lateral+.049*recoilRoll,'YXZ')
    bendBody.setFromEuler(torso)
    lower.quaternion.identity().slerp(bendBody,.46)
    middle.quaternion.identity().slerp(bendBody,.32)
    upper.quaternion.identity().slerp(bendBody,.22)
    const cry=ease(oh),lips=mix(round,1,cry)
    turnHead.setFromEuler(torso.set(.017+.019*Math.cos(2.37*time)-.65*lean-.12*run
      -(.45+.19*height)*scalp+.23*chest+.12*gut-.101*armHit+.297*limp+.23*block+.145*surrender
      -.064*talk*(1-cry)-.27*pitch*idle+.14*catchUp*brace-.27*flinch+.18*wipe+.032*motor
      -.055*guardWeight-.049*bob+.083*loadHip-.079*launch-.062*recoilLift,
      -.84*(torso.y+pelvis.rotation.y)+.025*Math.sin(time*1.53)-side*(.71*scalp+.26*armHit+.14*limp)
      -.36*block+.39*look*idle+.31*swayBack+.24*wipe-.21*glance+.077*lateral+.071*lead*coil-.108*recoilRoll,
      -.022-.057*stride+.364*side*scalp+.074*stagger-.159*surrender+.163*block-.154*swayBack
      +.067*rock-.088*lead*loadHip+.083*lead*launch+.114*glance,'YXZ'))
    neck.quaternion.identity().slerp(turnHead,.36)
    head.quaternion.identity().slerp(turnHead,.64)
    const blink=1-ease(Math.abs((time+.4)%3.71-2.25)/.105)
    gaze.set(4.2*look*idle,-3*pitch*idle,Math.max(blink,ease((pop+block+Math.abs(glance)-.58)*3),wipe,.73*cry))
    jaw.rotation.x=mix(.148*talk+.064*(up+hit)+.118*pop+.052*surrender+.071*huff,.247,cry)
    mouth.scale.set(1-.21*lips+.07*recoil-.057*cry,1+.14*lips+.097*cry,1)
    mouth.position.z=.169+.006*lips+.002*talk*(1-cry)+.005*cry
    // Compress first and overshoot once as the torso comes back. Derive
    // the response from the pose clock, not a spring that survives Undo.
    const settleGut=(zone==='belly'?1:.29)*brace*(pop-.7*load+.38*catchUp)
    const pull=settleGut-.17*breath*idle+.26*hit-.14*low+.16*walking*Math.sin(2*phase-.5)
    const swayGut=.27*walking*Math.sin(phase-.58)-side*(.71*settleGut+.37*chest)-.26*block
    belly.position.copy(stomach)
    belly.position.x+=.023*swayGut
    belly.position.z-=.046*pull
    belly.rotation.x=.073*pull
    for(let i=0;i<2;i++) {
      const {s,shoulder,upper,socket,swing}=arms[i], armed=s<0, step=s*stride
      const struck=s===side?armHit:0, buckle=s===side?limp:0
      const balance=armed?rock:trail
      // The clavicle rolls under the collar before the arm straightens.
      // Only the free shoulder keeps travelling through blade contact.
      shoulder.rotation.set(0,-s*(.092*guardWeight+.084*s*balance-.098*s*lateral
        +(armed?.074*launch:-.19*freeHit+.14*freeUp)-.13*recoilLift),
        s*(.048*guardWeight-.063*s*balance+.087*coil+.13*recoilLift+.109*struck)-.14*recoilRoll,'YXZ')
      upper.position.copy(socket)
      upper.position.x+=s*(.018+.0116*up)
      upper.position.y+=.0263*up+.0347*struck+.0131*surrender+.0173*block
      upper.position.z+=(armed?1:-1)*(.043*hit-.0161*up-.029*bind)-.034*struck
      const caught=armed?guard*hit:0
      // Carry the elbow forward in guard. The point leads the wrist a
      // little on each footfall; on the cut the elbow straightens first.
      const reach=!armed&&spray?ease((since-.035)/.2)*(1-ease((since-.54)/.31)):0
      const trailing=s===side?s*swingBack:0
      const pitch=(armed?-.28:.035)*idle+.41*step+(.53*step+(armed?.22:-.12))*flee
        +(armed?liftArm+.17*bind:-(stab?1.38:broad?1.09:.54)*freeUp+.45*freeHit+.21*low+.57*freeLunge-1.29*sink)+.45*caught
        +(armed?.081*guardWeight+.104*balance:-.52*guardWeight-.17*balance-.17*launch+.21*back)
        +s*(.19*lateral-.084*plant+.13*recoilRoll)
        -.47*recoil+.38*chest-.71*gut+(.94-.27*height)*struck+.38*buckle
        -(armed?(sweep?1.03:1.68):.22)*block-1.27*surrender-.63*trailing+.19*drop-.08*motor
      const spread=.105+(armed?.052*idle:0)+.036*breath*idle+(armed?fan:.154*freeUp+2.1*sink)
        +.086*guardWeight+s*(.111*lateral-.074*balance)+.109*recoilLift
        +.148*recoil+.57*struck+.19*chest+.27*buckle+.245*surrender+.24*block-.18*caught
        +.13*trailing+.15*huff+(armed&&sweep?.35*block:0)
      const bend=(armed?-.24:.59)*idle+.11*step+sway+((armed?-.21:-1.04)+.58*step)*flee
        +(armed?flex:(stab?.64:broad?.29:-.75)*freeUp+(highDraw||broad?-.81:.88)*freeHit+.62*low)-.74*recoil-.44*scalp+.93*struck
        +(armed?.17*guardWeight+.11*trail:-.89*guardWeight-.15*balance+.27*back)+s*.167*lateral
        +.68*gut+.28*limp-(armed?1.26:-.16)*block-1.58*surrender-.555*caught+.09*motor-.22*bind
      const turn=armed?reachAcross-.055*idle-.4*block-.41*struck-.328*caught+.11*rock:
        .11*idle-.32*guardWeight-.16*trail+.21*lateral
      const blade=.32*idle+.095*step+sway+rake-.51*recoil-.27*struck-1.06*block-.58*caught+.16*motor+.51*drop
        +.99*guardWeight+.155*trail+.087*plant+.17*recoilRoll
      const swivel=armed?elbow-.56*caught-.16*bind-.26*guardWeight+.094*trail:0
      let open=clamp(surrender+(armed?release*(1-.52*flee):.59*idle+.54*freeUp+.8*block+.68*recoil+reach
        +.124*guardWeight+.11*trail))
      if(carry&&!armed)open=mix(open,arms[i].open,carry)
      const tilt=armed?mix(blade-bend-1.58*surrender,-.18,flee):-.23*idle+.46*block
      const yaw=armed?.72*idle+rotate-.66*block+.19*caught-.63*flee-.36*guardWeight+.119*rock:
        -.14*idle-.25*guardWeight+.1*trail
      const bank=(armed?-.068*idle+cant+.87*block-.584*caught:-.37*idle)
        +s*(1.44*surrender-1.01*struck+.137*balance-.13*recoilLift)
      if(reach){
        // Wipe from the outer rim towards the bridge, then flick the
        // fingers clear. The knife hand stays closed throughout.
        const across=.032+.09*Math.sin(Math.PI*clamp((since-.24)/.31))
        swing(mix(pitch,-1.11,reach),mix(spread,across,reach),mix(bend,-1.91,reach),
          mix(turn,-.38,reach),mix(tilt,.71,reach),mix(yaw,-.51,reach),mix(bank,.11,reach),open,.5*reach)
      }else swing(pitch,spread,bend,turn,tilt,yaw,bank,open,swivel)
    }
    cloth.set(.15*Math.abs(stride)+.48*hit+.64*low+.83*jolt+.96*spring+.36*run+.19*guardWeight,
      .85*stride-.47*up+.58*hit+.92*low-.81*stagger-.74*block+.47*lateral-.25*trail,
      (load-.85*catchUp)*brace*torque+.48*coil)
  }
  let held
  function pose(frame={}) {
    const {impact,stun=0,feet,floorAt,yielded=0}=frame,previous=impact?.previous
    const carry=previous?1-ease((1-stun)/.21):0
    // A last hit can arrive during a stagger. Re-evaluate that sample,
    // never the previous render (which could be an Undo or edge probe).
    // Release fingers immediately; solve both legs only after blending.
    if(carry){
      body(frame,previous.impact,previous.stun)
      if(!held){
        const joints=[pelvis,lower,middle,upper,neck,head,belly,jaw,...arms[0].rotations,...arms[1].rotations]
        const offsets=[pelvis.position,lower.position,belly.position,mouth.position,mouth.scale,
          arms[0].upper.position,arms[1].upper.position,gaze,cloth]
        held={turns:joints.map(({quaternion:q})=>[q,new Quaternion()]),offsets:offsets.map(p=>[p,new Vector3()])}
      }
      for(const [q,old] of held.turns)old.copy(q)
      for(const [p,old] of held.offsets)old.copy(p)
    }
    body(frame,impact,stun,carry)
    if(carry){
      for(const [q,old] of held.turns)q.slerp(old,carry)
      for(const [p,old] of held.offsets)p.lerp(old,carry)
    }
    const turn=.17*ease(yielded)
    for(let i=0;i<2;i++){
      const foot=feet?.[i]
      legs[i].target(root,floorAt,foot?.forward??0,foot?.lift??0,foot?.toe??0,turn,foot?.side,foot?.turn)
    }
    for(const leg of legs)leg.plant(cloth.x,cloth.y,cloth.z)
  }
  pose()
  return {root,knife,curve,pose,region,steps}
}
