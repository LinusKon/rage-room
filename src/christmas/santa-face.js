import { bead, finish, grid, swatch, turn } from './craft.js'
import { bell, clamp, dress, garment, joint, oval, shade, stroke } from './neighbour-sculpt.js'
import { costumeHair } from './santa-actor-hair.js'

const { sin, cos, abs, sqrt, max, PI } = Math
const skin = 0xf2b699, rose = 0xe86758, crease = 0x984934
const origin = {x:0,y:0,z:0}

// The actor's face, not the mask. Use the same relief for the eyelid margins,
// tear trough, expression lines and brows so they meet the cheek in profile.
function relief(x,y) {
  const a=abs(x), eye=a-3.12, jaw=clamp((-y-4)/6), nx=x+.076*sin(y*.87)
  const tip=bell((y+2.69+.044*x)/1.09)
  const bridge=bell(nx/(.98+.42*tip))*(2.06*bell((y+1.17)/2.9)+2.18*tip)
  const wing=bell((abs(nx)-1.32)/.63)*bell((y+3.03-.041*x)/.59)
  const cheek=bell((a-4.71)/2.37)*bell((y+2.69-.17*eye)/2.17)
  const tear=bell(eye/1.95)*bell((y+1.23-.055*eye*eye)/.42)
  const frown=bell((a-.53-.1*(y-2.1))/.21)*bell((y-2.4)/.98)
  return 9.55*sqrt(max(.01,1-(x/8.45)**2))-.014*y*y-.95*jaw
    +1.04*cheek-.28*bell((a-6.62)/1.45)*bell((y-.92)/1.33)
    -.62*bell(eye/1.86)*bell(y/1.29)+.59*bell(eye/2.48)*bell((y-1.61)/.93)
    +.16*tear-.094*frown+.22*bell(x/1.63)*bell((y-1.76)/1.51)
    +bridge+1.46*wing+.6*bell(nx/.47)*bell((y+3.74)/.45)
    +.61*bell(x/2.55)*bell((y+4.57)/1.18)-.56*bell(x/2.31)*bell((y+5.48)/.71)
    -.24*bell((a-2.19+.52*(y+3.5))/.36)*bell((y+4.41)/1.39)
}

// A single face-sized swatch for the folds, fine broken vessels and sun
// spots. Mapping by cheek coordinates also follows the bridge of the nose.
function complexion() {
  const map=swatch(256,256,(u,v)=>{
    const x=(u-.5)*18, y=(v-.5)*22, a=abs(x)
    const hash=sin(13242*u+18764*v)*25713
    const grain=hash-Math.floor(hash)-.5
    const flush=bell((a-4.76)/2.23)*bell((y+2.51)/1.45)+bell(x/1.71)*bell((y+2.93)/1.12)
    const fleck=sin(11.82*x+2*sin(y*4.1))*cos(y*8.4+sin(9.1*x))
    // Recesses under the brim, beside the bridge and along the roots of
    // the moustache occlude skylight even when he turns away from a lamp.
    const brim=bell((y-5.38-.078*x)/1.21)
    const temple=bell((a-6.87)/1.1)*bell((y-.26)/3.96)
    const fold=bell((a-1.37)/.52)*bell((y+3.52)/.32)
    const roots=bell((y+3.9+.23*a)/.61)*bell(x/5.23)
    const pore=max(0.,abs(grain)*2-.81)
    let tone=.981+.087*grain+.029*fleck+.024*cos(3.1*x+2*sin(y*8.1))-.158*max(0,fleck-.66)
      -.23*brim-.127*temple-.21*fold-.25*roots-pore*(.28+.36*flush)
    if(y>2.55&&y<5.44)for(let i=0;i<3;i++) {
      const fold=y-3.32-i*.58-.135*cos(x*1.19)-.07*sin(x+i)-.05*cos(3.31*x+.09*y)
      tone+=bell(x/3.46)*(.058*bell((fold-.09)/.094)-.16*bell(fold/.056))
    }
    const vessel=abs(sin(x*6.24+y*2.13+1.18*sin(y*9.1)+.54*cos(x*17.83-y*8.31)))
    if(vessel<.15 && fleck>-.17 && flush>.32) return [0xffc0bc,tone-.035*flush]
    if(fleck>.75 && grain>.12 && flush>.15)return [0xe8b087,tone]
    return [0xffffff,tone]
  })
  return finish(.52,0,{name:'complexion',map,bumpMap:map,bumpScale:.26})
}

// In centimetre UVs: the iris keeps its diameter as the lids close. The dark
// limbus and radial fibres lie below a wet dome. Catchlights come from the
// room, so they move over the iris rather than following a dart of the eye.
function cornea() {
  const map=swatch(192,96,(u,v)=>{
    const x=(u-.5)*4.8,y=(v-.5)*2.4,r=Math.hypot(x,y),a=Math.atan2(y,x)
    if (r>.638) return [0xfff8ed,.98-.32*clamp(abs(x)-.56)]
    if (r<.285) return [0x0c0c14,.96]
    if (r>.563) return [0x23343b,1]
    const fibre=sin(38*a+sin(21*a)+r*5)+.66*sin(73*a-r*3)
    return [r<.37+.039*sin(14*a)?0xaf804b:0x75b6c4,.96+.14*fibre-.46*y]
  })
  return finish(.18,0,{name:'cornea',map})
}

// A patch's neighbours are known; use its two tangents for a smooth normal
// without rebuilding normals across unrelated strips or allocating each tick.
function patchNormals(geometry,stride,rows) {
  const {position,normal}=geometry.attributes, p=position.array
  for(let i=0;i<position.count;i++) {
    const x=i%stride,y=Math.floor(i/stride)%rows
    const l=3*(x?i-1:i), r=3*(x<stride-1?i+1:i)
    const b=3*(y?i-stride:i), t=3*(y<rows-1?i+stride:i)
    const ax=p[r]-p[l], ay=p[r+1]-p[l+1], az=p[r+2]-p[l+2]
    const bx=p[t]-p[b], by=p[t+1]-p[b+1], bz=p[t+2]-p[b+2]
    const nx=ay*bz-az*by, ny=az*bx-ax*bz, nz=ax*by-ay*bx
    const inv=1/sqrt(nx*nx+ny*ny+nz*nz)
    normal.setXYZ(i,nx*inv,ny*inv,nz*inv)
  }
  normal.needsUpdate=true
}

function eye(head,side,m,lines) {
  const socket=joint(head,'Lids',side*3.12,0,0)
  socket.scale.x=side
  const n=20, steps=5, columns=[]
  for (let i=0;i<=n;i++) {
    const u=i*2/n-1, x=u*1.53, a=3.12+x, q=max(.001,1-u*u)**.68
    const z=relief(a,0)+.016+.88*q
    const extent=.31+.69*q, slope=-.088*u+.019*side+.044*q
    columns.push({x,q,z,slope,extent,top:relief(a,slope+1.52*extent),bottom:relief(a,slope-1.34*extent)})
  }
  const white=grid(n,steps,(i,j)=>{
    const {x,q,z}=columns[i]
    // The strip follows the lids: its upper two rows stay in lash shadow
    // through a blink while the lower tear line remains exposed.
    const t=j/steps
    return [[x,(t-.5)*q,z],shade(0xb77567,0xfff6f2,q*1.62).multiplyScalar(1+.15*sin(PI*t)-.52*t*t)]
  })
  const lids=[]
  for (const s of [-1,1]) {
    const tint=s===1 ? [0x51291f,0x583028,0xb66554,0xe39675,0xd8896a,0xad5944,skin]
      : [0xb67060,0xe59884,0xf3b694,0xda896a,0xbf7057,0xc97b63,skin]
    lids.push(grid(n,6,(i,j)=>{
      const {x,q,z}=columns[i]
      return [[x,s*q*(.52+.16*j),z],shade(skin,tint[j],q*2)]
    }))
  }
  dress(socket,m.eye,[white],origin)
  const lid=dress(socket,m.skin,lids,origin).geometry
  const {position,uv}=white.attributes, edge=lid.attributes.position
  const brow=joint(head,'Worried brow',side*3.1,2.1,0)
  brow.scale.x=side
  // A narrow ash undercoat holds the shape at a distance. Grow tapered
  // hairs upward at the bridge and sweep them outward over the temples.
  function arch(t,h,lift) {
    const x=.95+4.93*t, y=2.28-1.05*t+.52*sin(3.12*t)+.06*side+h
    return [x-3.1,y-2.1,relief(x,y)+lift]
  }
  const strands=[grid(24,4,(i,j)=>{
    const t=i/24, edge=(2-j)*.5, body=sin(.09+3*t)**.69
    return [arch(t,.3*body*edge,.105+.1*body*(1-edge*edge)),shade(0x77584a,0xb7a08d,.53+.34*edge),j*.017,t*.39]
  })]
  for(let k=0;k<122;k++) {
    const seed=k*2.39996+.36*side, start=.006+.821*(k/122)**1.31
    const span=(.231+.079*sin(seed*2.2)+.056*cos(seed))*(1-.43*bell(start/.1))
    const spread=.29*cos(seed), lift=.056*cos(3.81*seed)
    const tip=shade(0x988275,0xfff6e5,.64+.35*sin(seed*4.7))
    strands.push(grid(1,6,(i,j)=>{
      const q=j/6, t=start+q*Math.min(span,1.016-start+.027*cos(2*seed))
      const width=(.034+.008*sin(seed))*(.09+.91*sin(.73+2.41*q))*(1-2*i)
      const comb=(.42-.66*t)*(q-.37)+(.17+.09*sin(seed)) * sin(q*PI)
      const h=(spread+comb)*(.5+.5*sin(.45+2.63*t))+.068*sin(4*q+seed)+width
      const depth=.203+lift+.086*q+.082*sin(q*PI)
      return [arch(t,h,depth),shade(0x806457,tip,.32+.68*q),seed+i*.004,q*.12]
    }))
  }
  dress(brow,m.wool,strands,origin)
  function furrow(path,tint) {
    lines.push(stroke(path.map(([x,y,r])=>[x*side,y,relief(x,y)+.012,r]),tint,4,1))
  }
  furrow([[1.65,-.86,.01],[2.37,-1.27,.044],[3.31,-1.44,.051],[4.53,-1.09,.01]],0xb96e55)
  furrow([[1.82,-1.05,.01],[2.87,-1.58,.031],[4.32,-1.36,.005]],0xbe785c)
  for(let i=0;i<3;i++)furrow([[4.62,-.09,.008],[4.98,.02-i*.22,.038],[5.77,.3-i*.54,.005]],0xb86e53)
  furrow([[.45,1.53,.01],[.44,2.34,.052],[.65,3.07,.027],[.86,3.31,.005]],0xb27055)
  furrow([[1.94,-3.13,.01],[2.42,-3.64,.054],[2.8,-4.4,.059],[3.21,-5.56,.014]],0xb45c45)

  // Slide the upper lid across a fixed globe rather than stretching a pupil.
  // Refit only the two small strips and the visible part of the eye per tick.
  const stride=n+1
  return (blink,gaze,rise,shock,talk,focus) => {
    const high=.467+.193*shock+.029*side+.013*talk-.110*focus, low=-.353-.09*shock+.085*focus
    for(let i=0;i<=n;i++) {
      const {x,q,z,slope,extent,top,bottom}=columns[i]
      const lower=slope+q*(low+.155*blink), upper=slope+q*(high-(high-low-.165)*blink)
      for (let j=0;j<=steps;j++) {
        const y=lower+(upper-lower)*j/steps, idx=j*stride+i
        position.setXYZ(idx,x,y,z-.325*y*y)
        uv.setXY(idx,.5+(side*(x+.078)-gaze)/4.8,.5+(y-rise)/2.4)
      }
      for (let s=-1;s<=1;s+=2) {
        const y=s>0?upper:lower, rim=z-.325*y*y+.016
        const h=slope+(s>0?1.52:-1.34)*extent-y, d=(s>0?top:bottom)-rim-.085*(1-q)
        const k=s>0?7*stride+i:i
        edge.setXYZ(k,x,y,rim)
        edge.setXYZ(k+stride,x,y+s*.064*extent,rim+.043*q)
        edge.setXYZ(k+2*stride,x,y+s*.13*extent,rim+.094*q)
        edge.setXYZ(k+3*stride,x,y+h*.42,rim+d*.31+.155*q)
        edge.setXYZ(k+4*stride,x,y+h*.63,rim+d*.63+.042*q)
        edge.setXYZ(k+5*stride,x,y+h*.71,rim+d*.74-.022*q)
        edge.setXYZ(k+6*stride,x,y+h,rim+d-.14)
      }
    }
    position.needsUpdate=uv.needsUpdate=edge.needsUpdate=true
    patchNormals(white,stride,steps+1)
    patchNormals(lid,stride,7)
    brow.position.y=2.04+.18*shock+.132*side+.073*talk-.13*blink-.32*focus
    brow.rotation.z=side*(.41*focus-.032-.081*shock-.042*talk)
  }
}

function features(head,m) {
  // Concentrate rings and meridians in the bridge and nostrils. The nose
  // shares its normals with the cheeks and brow, including at grazing angles.
  const pieces=[garment([[-10.6,.4,1],[-9.5,4.55,4.4],[-7.5,6.58,7.37],[-5,7.76,8.91],
    [-3.83,8.03,9.09],[-3.31,8.13,9.2],[-2.7,8.22,9.29],[-1.65,8.36,9.43],[-.57,8.43,9.51],
    [.35,8.45,9.57],[1.63,8.44,9.69],[3.31,8.43,9.86],[6,8.16,9.77],[8.5,7.41,8.26],[10.6,4.32,5.14],[11.8,.12,.12]],skin,96,
    (a,[y,w,d])=>{
      a-=.71*sin(a)
      const x=w*sin(a),f=clamp(cos(a)*2)*clamp((y+10.6)/3.6)*clamp((11.8-y)/5.4)
      const blush=bell((abs(x)-4.3)/2.12)*bell((y+2.68)/1.91)
      const socket=bell((abs(x)-3.08)/1.57)*bell((y+.19)/1.47)
      const z=d*cos(a)*(1-f)+relief(x,y)*f
      const nose=bell((y+2.78)/1.27)*bell(x/1.52)
      const tint=shade(skin,rose,(blush*.55+nose*.65)*f+.052*sin(7*x+5*y))
      const hollow=bell((abs(x)-2.52+.48*(y+4.07))/.46)*bell((y+4.12)/1.2)
      const bag=bell((abs(x)-3.17)/1.6)*bell((y+1.58)/.42)
      const shadow=.54*socket+.39*hollow+.29*bag+.38*bell((y-5.64)/1.29)+.35*bell((y+3.67)/.41)*bell(x/1.85)
      tint.lerp(shade(0x673735,0xc47962,.39),clamp(f*shadow))
      return [[x,y,z],tint,.5+x/18,.5+y/22]
    },5)]
  dress(head,complexion(),pieces,origin)
  pieces.length=0
  for(const s of [-1,1]) {
    pieces.push(oval([s*8.28,-.89,-.38],[1.48,2.84,1.07],skin,-s*.21),
      oval([s*8.9,-.76,.17],[.72,1.73,.6],crease,-s*.21),
      oval([s*8.66,-1.44,.66],[.47,.68,.33],0xdf8865))
    const nostril=[]
    for(let j=0;j<=12;j++) {
      const a=j/12, x=s*(.55+.96*a), y=-3.43+.17*sin(a*Math.PI)+.037*s
      nostril.push([x,y,relief(x,y)+.035,.01+.12*sin(a*Math.PI)])
    }
    pieces.push(stroke(nostril,0x602d27,6,1))
    for(let j=0;j<20;j++) {
      const x=s*(4.62+1.63*sin(j*9.07+s)), y=-2.59+1.16*cos(j*5.83+s)
      const r=.028+.039*(.5+.5*sin(j*14.6))
      pieces.push(bead([x,y,relief(x,y)+.008],[r,r*.71,.018],j%2?0xc0735c:0xd88667,5))
    }
  }
  m.eye=cornea()
  const right=eye(head,-1,m,pieces),left=eye(head,1,m,pieces)
  dress(head,m.skin,pieces,origin)
  return (time,shock,talk,look,flinch,pitch,focus)=>{
    const cycle=time%6.17
    const blink=max(bell((cycle-1.82)/.075),bell((cycle-4.68)/.088),shock*.77*bell((cycle-4.97)/.065),flinch**4)
    const dart=.069*Math.tanh(8*sin(time*2.81+.41))-.048*Math.tanh(10*sin(time*4.01+.32))
    const gaze=.39*look+(1-.7*focus)*(dart-.031*sin(1.58*time)), rise=.069+.049*shock+.032*cos(time*3.87)-.43*pitch
    right(blink,gaze,rise,shock,talk,focus)
    left(blink,gaze,rise,shock,talk,focus)
  }
}

// Oval reading glasses below the eye line. The pads bear on the sides of
// the bridge; bowing the wire keeps the outer hinges close to the temples.
function readers(head,m) {
  const frame=joint(head,'Readers',0,-1.79,11.52), gold=0xf6bc63, bright=0xffe6a5
  const rims=[], glass=[]
  for(const side of [-1,1]) {
    const lens=(a,r,d=0)=>{
      const x=3.62+2.48*r*cos(a), h=1.51*r*sin(a)
      return [side*x,-2.29+h+.058*side+.046*(x-3.6),12.06-.056*x*x-.27*r*r+.084*h+d]
    }
    glass.push(grid(40,6,(i,j)=>{
      const a=i*turn/40, r=(j+.01)/6
      return [lens(a,r),shade(0x7795a2,0xffefd6,.47+.31*r*sin(a))]
    },true))
    const edge=[[.97,-.1],[.97,.05],[.991,.115],[1.034,.09],[1.043,0],[1.032,-.12],[.97,-.1]]
    rims.push(grid(44,6,(i,j)=>{
      const [r,d]=edge[j]
      return [lens(i*turn/44,r,d),j===2?bright:j>3?0xb47839:gold]
    },true),stroke([[6.05*side,-2.08,9.76,.139],[6.88*side,-1.86,9.52,.142],[7.39*side,-1.48,8.34,.11],
      [8.6*side,-.31,4.6,.096],[8.91*side,.66,1.1,.109],[8.72*side,.04,-1.61,.159]],gold,7,3),
      bead([6.41*side,-1.98,9.69],[.33,.18,.16],bright,10),
      stroke([[1.24*side,-1.99,11.73,.075],[1.15*side,-2.27,11.19,.082],[1.31*side,-2.29,10.84,.09]],gold,5),
      oval([1.27*side,-2.19,10.98],[.18,.45,.24],0xd2a778,.21*side,10))
  }
  rims.push(stroke([[-1.24,-1.89,11.76,.106],[-1.08,-1.47,12.06,.107],[-.66,-1.17,12.41,.128],
    [0,-1.11,12.55,.131],[.66,-1.17,12.41,.128],[1.08,-1.47,12.06,.107],[1.24,-1.89,11.76,.106]],gold,8,4))
  dress(frame,m.metal,rims)
  const lenses=dress(frame,finish(.12,.18,{name:'readers',transparent:true,depthWrite:false,opacity:.184}),glass)
  lenses.material.forceSinglePass=true
  return (shock,flinch)=>{
    frame.position.y=-1.62-.19*shock-.16*flinch
    frame.position.z=11.53+.116*shock+.09*flinch
    frame.rotation.z=.028+.021*flinch
  }
}

function lips(head) {
  // The teeth stay on the upper arch as the jaw opens. A separate voiced
  // envelope purses the mouth forward for the three attempts at a “ho”.
  const n=32, stride=n+1, columns=[]
  for(let i=0;i<=n;i++) {
    const x=i*2/n-1, e=max(.004,1-x*x)**.76
    const seam=abs(x*3.5-Math.round(x*3.5))
    columns.push({x,e,split:seam<.065?.063:0})
  }
  const surface=grid(n,12,(i,j)=>{
    const {x,e,split}=columns[i]
    const tooth=abs(x)>.78?0x552b27:split?0xbb8b70:0xffe1bf
    const tint=[0xaf5c4e,0xde766c,0xf99b94,0xc34845,0x702526,0x9d4646,0x36141c,0x2b1219,tooth,tooth,0x733b32,0xbc504c,0xd98964][j]
    return [[x,j*.1,0],shade(0x722f2a,tint,e*1.52)]
  })
  // Vertical furrows run over the turning lower lip, but stop at the
  // recessed strip. The upper teeth must not inherit either grain or gloss.
  const vermilion=swatch(128,32,(u,v)=>{
    const a=u*turn, ridge=sin(23*a+2.36*sin(a*8+v)+.8*cos(9*v))
    return [0xffffff,1-.172*bell((v-.16)/.138)*bell((ridge-.92)*4)]
  })
  dress(head,finish(.49,0,{name:'lips',map:vermilion,bumpMap:vermilion,bumpScale:.23}),[surface],origin)
  const points=surface.attributes.position
  let lastA,lastB
  return (talk,shock,round)=>{
    const open=.14+1.23*talk+.35*shock
    if(lastA===open&&lastB===round)return
    lastA=open;lastB=round
    for(let i=0;i<=n;i++) {
      const {x,e,split}=columns[i], u=x*(2.43-.61*round)
      const top=-5.08-.26*x*x+.072*sin(x*5.4)+.11*round
      const bottom=top-open*e, front=10.27-.86*x*x+round*.46*e
      const tooth=top-Math.min(.335-split,.41*open)*e
      points.setXYZ(i,u,bottom-.39*e,front-.28)
      points.setXYZ(i+stride,u,bottom-.31*e,front+.02)
      points.setXYZ(i+2*stride,u,bottom-.14*e,front+.19)
      points.setXYZ(i+3*stride,u,bottom,front+.11)
      points.setXYZ(i+4*stride,u,bottom+.024*open*e,front-.09)
      points.setXYZ(i+5*stride,u,bottom+.12*open*e,front-.13)
      points.setXYZ(i+6*stride,u,bottom+.26*open*e,front-.21)
      points.setXYZ(i+7*stride,u,tooth-.047*open*e,front-.23)
      points.setXYZ(i+8*stride,u,tooth,front-.106)
      points.setXYZ(i+9*stride,u,top-.008*e,front-.087)
      points.setXYZ(i+10*stride,u,top,front+.051)
      points.setXYZ(i+11*stride,u,top+.12*e,front+.155)
      points.setXYZ(i+12*stride,u,top+.27*e,front-.12)
    }
    points.needsUpdate=true
    patchNormals(surface,stride,13)
  }
}

export function santaFace(head,m) {
  const eyes=features(head,m), mouth=lips(head), hair=costumeHair(head,m), glasses=readers(head,m)
  return (time,shock,talk,look,round,flinch,pitch=0,sway=0,bounce=0,focus=0,gaze=0,oh=0)=>{
    // A sampled gasp takes the jaw, whiskers and brows away from the line
    // being spoken. The eyes track across a slip independently of the chin.
    if(oh){
      const open=oh*oh*(3-2*oh)
      talk=max(open,talk*(1-open))
      round=max(open,round*(1-open))
      focus*=1-open
      shock=max(shock,.84*open)
    }
    eyes(time,shock,talk,look+gaze,flinch,pitch,focus)
    mouth(talk,shock,round)
    hair(time,shock,talk,look,round,flinch,sway,bounce)
    glasses(shock,flinch)
  }
}
