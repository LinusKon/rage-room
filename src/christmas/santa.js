import { BufferGeometry, Group, MathUtils, Quaternion, Vector3 } from 'three'
import { bead, box, finish, grid, swatch, turn } from './craft.js'
import { bell, clamp, dress, garment, joint, shade, spline, stroke } from './neighbour-sculpt.js'
import { santaFace } from './santa-face.js'
import { gloves } from './santa-actor-gloves.js'
import { boxer } from './santa-motion.js'

export { greenRoom } from './santa-room.js'

const { cos, sin, PI } = Math
const ivory = 0xfff7eb, leather = 0x301823, gold = 0xffbf53, ruby = 0xc20d29
const origin = {x:0,y:0,z:0}
const sew = (node, material, ...pieces) => dress(node,material,pieces,origin)

function finishes() {
  // A tone-on-tone fan damask. The silk ribs reverse the nap inside two
  // nested scallops; the much finer pile lives on the shared tailoring card.
  function cloth(wool) {
    const n=wool?128:192
    const map = swatch(n,n,(u,v) => {
      if(wool) {
        const x=u*turn,y=v*turn, a=x+.084*sin(3*y+2*x)+.041*cos(5*y-4*x)
        const part=sin(12*a+y)+.63*sin(23*a-2*y)
        return [0xfffefa,.968+.022*part+.012*cos(41*a+y)]
      }
      const x=Math.abs(2*u-1),y=1.52*v
      const radius=Math.sqrt(x*x+y*y), angle=Math.atan2(x,y)
      const fan=clamp((1.04-radius)*32)*clamp((1.02-angle)*24)
      const rays=cos(24*angle), arch=bell((radius-.876)*41)+.63*bell((radius-.957)*63)
      const ribs=clamp((.86-radius)*42)*clamp((radius-.13)*6)
      const stitch=bell((angle-.961)*50)+bell((radius-.235)*43)
      const weave=fan*(.066*arch+.052*stitch+ribs*(.023*rays+.033*bell((rays-1)*4))-.013)
      return [0xfff8f0,.893+weave]
    })
    if(!wool)map.repeat.set(7,5)
    return finish(wool?.87:.77,0,{name:wool?'fleece':'velvet',map,bumpMap:map,bumpScale:wool?.12:.19})
  }
  const pores=swatch(96,96,(u,v)=>{
    const grain=sin(9031*u+8231*v)*14734
    return [0xffffff,.93+.079*(grain-Math.floor(grain))+.024*sin(28*u+sin(36*v))*cos(25*v)]
  })
  pores.repeat.set(3,2)
  return {skin:finish(.55,0,{name:'complexion',map:pores,bumpMap:pores,bumpScale:.074}),
    glove:finish(.51,0,{name:'kidskin',map:pores,bumpMap:pores,bumpScale:.083}),
    velvet:cloth(false),wool:cloth(true),metal:finish(.27,.56),hide:finish(.42,.07)}
}

function velvet(rows,n=24,fold=.54) {
  const coat=n>=44
  return garment(rows,ruby,n,(a,[y,w,d,z=0,x=0],u) => {
    const side=sin(a), tuck=coat ? bell((y-9)/7)+bell((y+11)/8) : bell((y+21)/8)+bell((y-41)/6)
    const ridge=cos(.82*y+3.2*side+.76*sin(5*a)), tension=coat ? .28+.72*side*side : 1
    const f=fold*tension*clamp(w*.17)*(sin(7*a+y*.17)+.22*cos(a*11-y*.26)+1.05*tuck*ridge)
    const pile=.59+.19*f+.043*sin(4*a+y*.32)-.117*tuck*(1-ridge)
    const seams=coat?.35*bell((Math.abs(side)-.177)/.061)+.28*bell((y-41)/4)+.16*bell((y+1)/7):.17*bell((y+18)/2.5)
    return [[x+(w+f)*side,y+.55*f,z+(d+f)*cos(a)],shade(0x56081b,0xec233d,pile-seams),
      u*(coat?2:5/7),y*.024+.035*side]
  },coat?4:3)
}

function trim(rows,n=36) {
  // One cut of shearling spans 13.6 cm. Round to whole repeats around
  // each closed seam, not across it. The cuffs get four, the skirt thirteen.
  let girth=0,length=0
  for(let i=0;i<rows.length;i++){
    const [y,w,d]=rows[i]
    girth=Math.max(girth,PI*(w+d))
    if(i)length+=Math.hypot(y-rows[i-1][0],w-rows[i-1][1])
  }
  const laps=Math.round(girth/13.6)
  return garment(rows,ivory,n,(a,[y,w,d,z=0],u,v) => {
    const k=sin(a*(n/3)+y*.34)+.39*cos(a*(n/2)-y*.6)+.21*sin(a*7+y*.76)
    const edge=bell(v/.17)+bell((1-v)/.18)
    return [[(w+.14*k)*sin(a),y+.12*k,z+(d+.14*k)*cos(a)],shade(0xaf9478,ivory,.89+.074*k-.34*edge),
      u*laps,v*length/13.6]
  })
}

// Recessed rubber heel and forefoot, with raised tread down to floor
// level. Close the arch too: the underside faces the visitor in a kick.
function outsole() {
  const tread=0x322b2a
  const pieces=[
    garment([[.42,0,0,-2.22],[.42,6.18,6,-2.22],[.78,6.65,6.2,-2.22],[3.6,6.38,6.9,-2.21]],0x1d1317,20,null,1),
    garment([[.42,0,0,12],[.42,6,8.92,12],[.77,7.22,10.68,11.36],[2.21,7.59,11.25,11.2]],0x21181a,20,null,1),
    box([0,.24,11.4],[11.62,.48,1.55],tread)
  ]
  for(const [z,w] of [[-6.1,3.4],[-3.65,5.4],[-1.2,5.4],[1.25,4.1],[5.2,3.52],[7.32,4.9],
    [9.38,5.55],[13.48,5.55],[15.54,5.18],[17.61,4.24],[19.31,2.53]]){
    for(const s of [-1,1])pieces.push(box([0,0,0],[w,.48,1.11],tread)
      .rotateY(.18*s).translate(s*(w*.5+.24),.24,z))
  }
  return pieces
}

function lowerHalf(hips,m) {
  const legs=[]
  for (const side of [-1,1]) {
    const x=side*14.5,z=-side*5.25
    const leg=joint(hips,'Boot',x,-94,z)
    const shaft=joint(leg,'Shin',0,13.6,0)
    const knee=joint(shaft,'Knee',0,17.4,0)
    // The knee comes clear of the boot cuff as the trousers bend over it.
    const cuff=sew(shaft,m.velvet,velvet([[0,7,7],[7,8.3,8.4],[14,9.3,9.6],
      [19,10,9.8],[24,8.6,8.8],[28,5,5.4],[29,.32,.38]],20,.42))
    cuff.position.y=16
    legs.push({x,z,forward:z,rise:0,lift:0,roll:0,spread:0,turn:0,leg,shaft,knee,cuff})
    const pants=velvet([[28,7.74,7,0,0],[35,8.32,8,0,0],[38,9.7,10.1,1,0],[42,9.36,9.99,2.4,0],
      [45,10.3,10.7,2.82,0],[49,10.42,10.1,2.61,0],[55,11.13,11.52,1.2,-side*.8],
      [68,12.72,13.5,0,-side*2.3],[83,13.82,14.91,0,-side*4.06]],20,.73)
    dress(knee,m.velvet,[pants],{x:0,y:31,z:0})
    sew(leg,m.hide,
      ...outsole(),
      garment([[2.12,0,0,6.62],[2.12,7.02,15.32,6.62],[2.85,7.63,15.88,6.61],[5.9,7.28,15.19,6.59],
        [8,6.98,13.32,5.09],[10.31,6.62,9.8,2.19],[13.17,6.03,7.72,.63],[14.33,6.61,7.83,0],
        [16.14,6.22,7.35,0]],leather))
    dress(shaft,m.hide,[
      garment([[11,5.37,6.76],[14.33,6.61,7.83],[16.14,6.22,7.35],[21,7.23,8.02],[28,8.55,9.22],
        [32.52,8.61,9.54],[34.01,7.54,8.64]],leather),
      garment([[26.35,8.84,9.65],[27,9.31,10.1],[33.83,9.66,10.34],[34.46,8.27,9.12]],0x44202a),
      garment([[13.6,6.79,8.42],[16.19,6.76,8.17]],0x583331)])
    sew(leg,m.metal,garment([[2.91,7.69,15.97,6.6],[3.31,7.69,15.98,6.6]],0xbe7944,24,null,1))
    dress(shaft,m.metal,[garment([[26.51,9.09,10],[27.11,9.42,10.23]],gold,24,null,1),
      box([side*4.29,15,6.35],[3.9,3.49,.73],gold),box([side*4.29,15,6.78],[2.32,2.1,.34],leather)])
  }
  function stance(shift,sink,back,run,guard,yaw,sit,kick){
    const brace=guard*(1-run),aim=Math.max(brace,clamp(5*sit))
    for(let i=0;i<2;i++) {
      const side=i*2-1,{leg,shaft,knee,cuff,rise,lift,forward,x,spread,turn}=legs[i]
      // Keep the heel and toe separate from the boot shaft. Flex above
      // the ankle, then fit the bunched trousers from the cuff to the hip.
      const raise=!i&&kick?kick.chamber*brace:0,bend=sit+raise
      // As the weight leaves this leg peel the heel off the floor around
      // the front edge of the tread, not around the centre of the ankle.
      const peel=kick?.135*brace*Math.max(0,-side*kick.heel)*(1-MathUtils.smoothstep(lift,0,2)):0
      const roll=legs[i].roll+peel
      let shin=run*(.37-.015*forward)+.46*roll+brace*(.19-side*.083+.014*sink)+sit*(.037+side*.105)
      if(raise)shin=MathUtils.lerp(shin,kick.shin,raise)
      const calf=knee.position.y=17.4+19.2*bend
      cuff.scale.set(.63+.37*bend,.08+.92*bend,.63+.37*bend)
      const toe=(side*.197-.076)*(1-.79*run)-brace*(side<0?.21:.15)
      leg.rotation.set(roll,toe*(1-raise)+turn,0,'YXZ')
      leg.position.set(guard?x+spread:x,-94+rise+lift,forward)
      if(peel){
        const edge=20.083,pivot=edge*(1-cos(peel))
        leg.position.x+=pivot*sin(leg.rotation.y)
        leg.position.z+=pivot*cos(leg.rotation.y)
        leg.position.y+=edge*sin(peel)
      }
      shaft.rotation.x=shin-roll
      const y=-leg.position.y-sink-13.6*cos(roll)-calf*cos(shin)
      const z=-back-forward-13.6*sin(roll)-calf*sin(shin)
      const rest=.053*side-.021*back+.008*sink
      const tilt=-shift*.02+side*.003*sink
      let pitch=rest*(1-run)+run*(Math.atan2(z,y)-shin),length=(63-sink)*(1-run)+run*Math.hypot(y,z)
      let lean=tilt
      if(aim){
        // In the wide stance aim the trousers at the turning hip, in the
        // boot's own yaw frame. Leave heel lift and toe pivot independent.
        const dx=shift+x*cos(yaw)-leg.position.x, dz=-back-x*sin(yaw)-leg.position.z
        const c=cos(leg.rotation.y),s=sin(leg.rotation.y)
        const across=c*dx-s*dz, along=z+back+forward+s*dx+c*dz
        pitch+=aim*(Math.atan2(along,y)-shin-pitch)
        lean-=aim*(Math.atan2(across,Math.hypot(y,along))+tilt)
        length+=aim*(Math.hypot(across,y,along)-length)
      }
      knee.rotation.set(pitch,-side*.005*sink*(1-sit),lean)
      knee.scale.set(1,length*(1+.16*raise)/63,1-.18*sit)
    }
  }
  return {legs,stance}
}

// Enamel temp-agency badge, printed in place of a texture dependency.
function badge(spine,m) {
  const badge=joint(spine,'Seasonal staff',-15.56,25.49,20.83)
  badge.rotation.set(-.235,-.51,.085,'YXZ')
  const rim=[[-4.28,2],[4.28,2],[4.78,1.92],[4.94,1.51],[4.94,-1.51],[4.78,-1.92],[4.28,-2],
    [-4.28,-2],[-4.78,-1.92],[-4.94,-1.51],[-4.94,1.51],[-4.78,1.92],[-4.28,2]]
  sew(badge,m.metal,box([0,0,0],[9.97,4.09,1.28],0x986128),bead([0,2.32,.16],[.74,.84,.52],gold),
    stroke(rim.map(([x,y])=>[x,y,.65,.24]),gold,8,1),bead([0,2.4,.56],[.41,.45,.21],0x176453,10))
  const letters=['1111100100001000010000100','1111110000111101000011111','1000111011101011000110001','1111010001111101000010000']
  const enamel=swatch(224,72,(u,v)=>{
    const x=Math.floor(28*u)-2,y=Math.floor(9*(1-v))-2
    return [x>=0 && x<24 && x%6<5 && letters[x/6|0][y*5+x%6]==='1' ? ivory : 0x103939,.87+.13*v]
  })
  sew(badge,finish(.24,.18,{map:enamel}),grid(1,1,(i,j)=>[[(i-.5)*9.5,(j-.5)*3.86,.7],0xffffff]))
}

// A couched-gold band on the velvet just above the turned-back cuffs.
// The two rows of braid and their inset lozenges share the sleeve draw.
function braid(y,w,d,offset=0) {
  const pieces=[]
  for(const dy of [-1.15,1.15])pieces.push(grid(60,6,(i,j)=>{
    const a=i*turn/60, b=j*turn/6, r=.134*cos(b)
    return [[(w+r)*sin(a),y+dy+.14*sin(b),offset+(d+r)*cos(a)],j<3?0xffde8a:0x9d5423]
  },true))
  pieces.push(grid(108,4,(i,j)=>{
    const a=i*turn/108, wave=cos(a*18), ridge=.21*sin(j*turn/8)
    return [[(w+ridge)*sin(a),y+.74*wave+.12*(j-2),offset+(d+ridge)*cos(a)],j===2?0xffebaa:0xb37a39]
  },true))
  return pieces
}

function jacket(spine,m) {
  const rows = [[-36,25,19,3],[-33,30.61,24.51,3],[-27,29.96,24.71,3],[-16,28.45,23.77,3.49],
    [-8,27.9,22.5,3.23],[0,25.63,20.81,3],[6,26.31,21.32,3],[10,28.87,23.67,3.03],
    [17,29.01,23.53,2.81],[25,27.56,21.86,2.13],[34,26.9,19.11,.43],[43,26.52,16.54,0],
    [48,24.3,14.05,0],[51,16.7,11.39,0],[53,9.42,8.6,1]]
  sew(spine,m.velvet,velvet(rows,60,1.01))
  const piping=[], decorations=[], welts=[]
  const seam = x => stroke(rows.slice(1,-1).map(([y,,d,z])=>[x,y,d+z+1.44,.39]),gold,7)
  for (const s of [-1,1]) {
    piping.push(seam(s*4.61))
    // Gather the collar at the placket. A rolled edge hides the junction
    // between its two lobes and continues around the shoulder to the nape.
    const trim=[]
    for(let j=0;j<=28;j++) {
      const a=PI*j/28
      trim.push([s*23.61*sin(a),43.85-.78*cos(a)+.16*cos(12*a),1.46+17.53*cos(a),.31])
    }
    piping.push(stroke(trim,0xe8b35e,6,2))
    for (const [y,d] of [[-23,27.32],[-13,26.62],[13,26.35],[24,23.62],[34,19.31]]) {
      const x=s*7.76
      decorations.push(bead([x,y,d],[1.49,1.49,1.02],0xb67329,16),
        bead([x,y,d+.52],[1.24,1.24,.73],gold,16),bead([x,y,d+1.09],[.68,.68,.25],0xe09b45,10))
      for(let i=0;i<6;i++)decorations.push(bead([x+.65*cos(i*turn/6),y+.65*sin(i*turn/6),d+1.14],
        [.143,.143,.16],0xffda86,6))
    }
    // Two curved, piped welt pockets on the flared skirt.
    welts.push(stroke([[s*12,-20,25,1.14],[s*17.41,-16.2,22.59,1.18],[s*21.8,-12,18.71,1.04]],0x87142a))
    piping.push(stroke([[s*12,-19.32,25.94,.32],[s*17.41,-15.58,23.41,.32],[s*21.8,-11.4,19.68,.32]],gold))
  }
  sew(spine,m.wool,trim([[-36.71,24,18,3],[-36.74,30.41,24.05,3],[-35,32.12,26.27,3],
    [-29,32.36,26.48,3],[-27,31.14,25.49,3],[-26.14,28.24,23.94,3]],54),
    trim([[41,19,14,1.96],[43,22.9,17,1.83],[47.63,24.98,18.67,.51],[52.51,21.17,16.73,0],
      [54.28,15.92,14,0],[54.27,9.69,10.06,0],[53.9,6.39,6.27,1.85]],42),
    grid(12,54,(i,j)=>{
      const [y,,d,z=0]=spline(rows,(1+j/54*12)/14), x=(i-6)*.735
      const fold=cos(1.42*i+.32*j)
      return [[x,y,z+d+2.16-x*x*.035+.103*fold],shade(0xb49b85,ivory,.95+.06*fold-.31*(x/4.41)**4),
        x/13.6,y/13.6]
    }))
  for(const y of [-5.61,3.91])welts.push(garment([[y-.11,28.66,23.64,3.28],[y,28.88,23.81,3.28],
    [y+.11,28.66,23.64,3.28]],0x9d5733,48))
  sew(spine,m.hide,...welts,garment([[-6.47,27.56,22.49,3.3],[-5.87,28.97,23.83,3.3],[4.19,28.19,23.21,3.21],
    [4.69,26.15,21.27,3.21]],leather,48),box([0,-1,27.38],[14.09,9.37,2.34],0x421f25))
  const loop = [[-6.82,3.61],[6.82,3.61],[7.27,3],[7.27,-5.17],[6.69,-5.79],[-6.69,-5.79],[-7.27,-5.17],[-7.27,3],[-6.82,3.61]]
  sew(spine,m.metal,...piping,...decorations,stroke(loop.map(([x,y])=>[x,y,28.91,1.08]),gold,8,1),
    box([4,-1,29.36],[8.85,1.47,1.34],gold),bead([-.49,-1,29.39],[1.42,1.42,.98],0x579584),
    ...[-1,1].map(s=>box([s*13,-1,24.42],[2,11.22,2.22],gold)))
  // The fur, piping and buttons follow one fold from the waist over the
  // lap. A mesh morph also moves the pick surface, unlike a shader offset.
  const skirt=spine.children.slice()
  for(const mesh of skirt){
    const g=mesh.geometry,lap=g.attributes.position.clone(),kick=lap.clone()
    for(let i=0;i<lap.count;i++){
      const x=lap.getX(i),y=lap.getY(i),z=lap.getZ(i),front=MathUtils.smoothstep(z,-10,13)
      const waist=1-MathUtils.smoothstep(y,0,32)
      lap.setY(i,y+.6*Math.max(0,-y)+14.4*front*waist)
      lap.setZ(i,z+.56*Math.max(0,-y-6)*front)
      // Only the right skirt rides up and out over the raised thigh.
      // Keep the opposite edge hanging and taper the fold into the sash.
      const right=(1-MathUtils.smoothstep(x,-8,17))*MathUtils.smoothstep(z,-17,10)
      kick.setY(i,y+right*(.81*Math.max(0,-y)+18*waist))
      kick.setZ(i,z+right*.55*Math.max(0,-y-6))
    }
    g.morphAttributes.position=[lap,kick]
    g.morphAttributes.normal=g.morphAttributes.position.map(position=>{
      const folded=new BufferGeometry().setIndex(g.index).setAttribute('position',position)
      folded.computeVertexNormals()
      return folded.attributes.normal
    })
    g.computeBoundingSphere();mesh.updateMorphTargets()
  }
  badge(spine,m)
  return skirt
}

function sleeve(spine,m,s) {
  const arm=joint(spine,'Shoulder',s*22.76,43.4,.42)
  const elbow=joint(arm,'Elbow',0,-30.2,0)
  const wrist=joint(elbow,'Wrist',0,-26,0)
  sew(arm,m.velvet,velvet([[-38,.87,1],[-36,5.91,6.13],[-30,8.22,8.53],[-25,9.01,8.59],
    [-22,8.46,8.02],[-18,9.37,9.84],[-12,10.07,10.41],[-6,10.28,10.7],[0,9.81,10.18],
    [4,8.31,8.21],[6.44,5.84,6.32],[7.92,2.91,3.32],[8.19,.08,.09]],24,.64))
  sew(elbow,m.velvet,velvet([[-21,5.87,6.07],[-18,7.43,7.74],[-15,8.42,8.34],[-12,7.97,8.13],
    [-9,9.01,8.74],[-3,8.34,9.24],[2,7.81,8.6],[7.46,2.74,3.27]],22,.63))
  sew(elbow,m.wool,trim([[-25.77,2.81,2.98],[-26.44,4.24,4.38],[-26.42,6.92,6.76],[-24.94,7.87,8.04],[-19.3,8.92,9.04],
    [-18.18,8.64,8.84],[-17.94,7.32,7.59]],30))
  sew(elbow,m.metal,garment([[-18.51,8.62,8.89],[-15.87,8.68,8.89],[-15.72,7.74,7.79]],0x962530,36,null,1),
    ...braid(-17.11,8.73,8.97))
  const {flex,knuckle}=gloves(wrist,m,s)
  const down=new Vector3(0,-1,0), axis=new Vector3(), pole=new Vector3()
  const hand=new Vector3(), goal=new Vector3(), upper=new Vector3(), lower=new Vector3()
  const inverse=new Quaternion(), forearm=new Quaternion(), relax=new Quaternion(), straight=new Quaternion()
  function pose(f,breath,box){
    const {time=0,shock=0,startRight=0,startLeft=0,stop=0,plead=0,ho=0,badge=0,
      deny=0,sweep=0,recover=0,run=0,swing=0}=f
    const right=s<0, catchUp=right?startRight:startLeft
    const push=stop*(right?.96:.72), beg=plead*(right?.82:1)
    const tag=right?badge:0, acting=box?.mix!==1
    const tension=acting?clamp(.19*shock+catchUp+.83*push+.74*beg+.36*deny):1
    if(acting){
      arm.position.set(s*(22.76+.72*tension),43.4+2.36*catchUp+1.31*ho+.5*breath,1.12+1.9*push)
      // Block in the hands first, in centimetres relative to the coat. A
      // salesman-like flourish folds up halfway through the second attempt.
      hand.set(s*(36+1.4*breath),9+1.7*s+shock*6,31.5+3*shock)
      if(f.sit)hand.lerp(goal.set(s*20,9.4+s,40.5-s*2.8),f.sit)
      hand.lerp(goal.set(s*(right?32:46)+sweep*12,right?22:46,37-s*7),ho)
      hand.lerp(goal.set(s*(right?28:41)+8*sweep,39-s*6,47+s*2),push)
      hand.lerp(goal.set(s*(right?25:38)+7*sweep,25+4*s+4*breath,48),beg)
      hand.lerp(goal.set(s*(right?37:48)+sweep*10,36+s*8,38+s*2),deny)
      hand.lerp(goal.set(-30,22.5,28.5),tag)
      hand.lerp(goal.set(s*(right?33:42),right?18:11,32),recover)
      hand.lerp(goal.set(s*(right?27:39),right?58:51,right?26:28),catchUp)
      if(run){
        const pump=s*swing
        hand.lerp(goal.set(s*(37-3*pump),18+14*pump+7*ho,16+24*pump),run*(1-.46*catchUp))
      }
      pole.set(s*(.74+.92*tag),-1,.14+.93*tag)
    }
    if(box)box.aim(s,arm.position,hand,pole)
    // Two rigid sleeves and a free wrist. Keep the elbow outside the coat
    // even while the right glove singles out the tiny staff badge.
    axis.subVectors(hand,arm.position)
    const d=Math.min(56.1,axis.length())
    axis.normalize()
    const along=(30.2*30.2-26*26+d*d)/(2*d)
    pole.addScaledVector(axis,-axis.dot(pole)).normalize()
    upper.copy(axis).multiplyScalar(along).addScaledVector(pole,Math.sqrt(30.2*30.2-along*along))
    lower.copy(axis).multiplyScalar(d).sub(upper).normalize()
    arm.quaternion.setFromUnitVectors(down,upper.normalize())
    forearm.setFromUnitVectors(down,lower)
    elbow.quaternion.copy(arm.quaternion).invert().multiply(forearm)
    // Roll one palm up to plead, keeping the other facing the visitor.
    // Limit the wrist deviation instead of detaching it from the cuff.
    if(acting){
      const open=clamp(push+catchUp+deny)
      const flutter=tension*(.056*sin(time*14.3+s)+.031*sin(time*9.72-2*s))
      const rest=(f.sit||0)*(1-clamp(open+beg+ho))
      wrist.rotation.set(1.27+.64*rest-1.18*open+.31*beg-.53*tag+flutter,
        -s*(.6-.36*rest-.43*open+1.94*beg*(1-tag)),-s*(.21-.13*rest+.21*ho)+sweep*.21-1.12*tag,'ZXY')
      axis.set(0,1,0).applyQuaternion(wrist.quaternion)
      if(axis.dot(lower)<.73) {
        relax.setFromUnitVectors(axis,lower).rotateTowards(straight,.75)
        wrist.quaternion.premultiply(relax)
      }
      if(tag) {
        // Aim the extended index (offset towards the thumb) just above the
        // enamel, not the centre of the glove or the surface of the beard.
        axis.set(4.6,16.2,1).normalize().applyQuaternion(wrist.quaternion)
        goal.set(-15.56,25.49,24.4).sub(hand).normalize()
        relax.setFromUnitVectors(axis,goal)
        wrist.quaternion.premultiply(inverse.slerpQuaternions(straight,relax,tag))
      }
    }
    if(box)box.glove(s,lower,wrist.quaternion)
    wrist.quaternion.premultiply(inverse.copy(forearm).invert())
    if(box){
      const free=1-box.mix
      flex(time,tension*free+box.mix,beg*free,tag*free,ho*free,box.grip)
    }else flex(time,tension,beg,tag,ho)
  }
  return {pose,fist:{shoulder:arm,elbow,wrist,knuckle}}
}

export function createSanta() {
  const root=new Group(), m=finishes()
  root.name='Hired Santa'
  const hips=joint(root,'Pelvis',0,.94,0)
  hips.scale.setScalar(.01)
  const spine=joint(hips,'Spine',0,0,0)
  const ground=joint(root,'Stance',0,.94,0)
  ground.scale.setScalar(.01)
  const {legs,stance}=lowerHalf(ground,m)
  const rear=legs[0]
  const kick={shoulder:joint(hips,'Right hip',rear.x,0,0),elbow:rear.knee,wrist:rear.shaft,
    knuckle:joint(rear.leg,'Ball of boot',0,0,11.4)}
  const skirt=jacket(spine,m)
  sew(spine,m.skin,garment([[45,9.7,9.2,2],[54,7.9,7.36,2],[60,6.73,6.96,2],[66,6.22,6.41,2]],0xc77b5f))
  const head=joint(spine,'Head',0,68.46,3.78)
  head.scale.setScalar(1.069)
  const face=santaFace(head,m), right=sleeve(spine,m,-1), left=sleeve(spine,m,1)
  const boxing=boxer(hips,spine,head)
  function pose(f={}) {
    const {time=0,shock=0,talk=0,look=0,round=0,blink=0,duck=0,recoil=0,lean=0,turn=0,
      nod=0,pitch=0,ho=0,plead=0,recover=0,run=0,swing=0,bounce=0,sit=0,stand=1}=f
    const breath=sin(time*2.93), yaw=Math.max(-1.38,Math.min(1.38,look))
    const push=MathUtils.smoothstep(stand,0,.24)*(1-MathUtils.smoothstep(stand,.29,.64))
    const shift=(-.79-5.86*lean+.43*breath+2.31*swing*run)*(1-.85*sit)
    const drop=1.32*shock+7.12*duck+3.78*recoil-1.81*ho+run*(3.63+2.8*bounce)
    const sink=32.8*sit+drop*(1-sit)+2.3*push
    const back=(3.78*recoil+2.24*duck-1.29*plead)*(1-sit)
    hips.rotation.y=0
    hips.position.set(shift*.01,.94+(.39*breath*(1-sit)-sink)*.01,-back*.01)
    const pitchBody=.034-.167*recoil+.237*duck+.131*plead-.084*ho+.077*recover+.012*breath+run*(.16+.037*bounce)-.124*sit+.36*push
    const yawBody=(.31*yaw+turn)*(1-.62*sit)-.161*swing*run
    spine.rotation.set(pitchBody,yawBody,.129*lean-.056*ho+.015*breath+.054*run*swing,'YXZ')
    head.rotation.set(.046+.71*pitch+nod-.67*pitchBody+.033*talk+.018*sin(time*4.1)-.13*sit,
      Math.max(-1.08,Math.min(1.08,.91*yaw-yawBody))+.017*sin(time*2.41),
      -.082+.073*shock-.137*lean+.11*recover+.019*cos(3.16*time),'YXZ')
    if(f.fight)boxing.sample(f,MathUtils.clamp((legs[0].lift-legs[1].lift)/6,-1,1))
    const mix=f.fight?boxing.mix:0, box=mix?boxing:null
    const fold=box?box.chamber*mix:0,weights=skirt[0].morphTargetInfluences
    // A bending knee gathers the lower coat against the belt. Use the
    // existing lap fold, leaving room for the separate raised-thigh fold.
    const gather=box?sit+(1-sit)*(1-fold)*mix*box.hem:sit
    if(weights[0]!==gather||weights[1]!==fold)for(const mesh of skirt){
      mesh.morphTargetInfluences[0]=gather;mesh.morphTargetInfluences[1]=fold
    }
    stance(hips.position.x*100,94-hips.position.y*100,-hips.position.z*100,run*(1-mix),mix,hips.rotation.y,sit,box)
    if(box){
      face(time,shock+(box.shock-shock)*mix,talk,yaw,round,Math.max(blink,box.blink*mix),pitch,
        run*swing*(1-mix)+box.sway*mix,run*bounce*(1-mix)+box.bounce*mix,box.focus,box.gaze*mix,f.fight.oh)
    }else{
      face(time,shock,talk,yaw,round,blink,pitch,run*swing,run*bounce,0,0,f.fight?.oh)
    }
    right.pose(f,breath,box)
    left.pose(f,breath,box)
  }
  pose()
  return {root,pose,legs,fists:[right.fist,left.fist],kick}
}
