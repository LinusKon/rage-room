import { bead, finish, grid, swatch, turn } from './craft.js'
import { bell, clamp, dress, garment, joint, shade, spline, stroke } from './neighbour-sculpt.js'

const { abs, sin, cos, PI, sqrt } = Math
const origin={x:0,y:0,z:0}, ivory=0xfff5e2, flax=0xe6d8c1, smoke=0x827068

// Longitudinal grain. The same fibres run around a bend in a lock, not
// vertically across it. Grooves and the darker roots survive mip filtering.
function silver() {
  const grain=swatch(256,64,(u,v)=>{
    const x=u*turn,y=v*turn
    // Several pale ends share a parting. Bow the whole bunch, then let
    // stray fibres cross it. Both ends of the circumference must match.
    const a=x+.084*sin(y+3*x)+.034*sin(3*y-2*x)
    const part=bell((cos(9*a+.67*sin(2*y))-.89)*5)
    const streak=sin(24*a+1.2*sin(7*a+y))+.73*cos(35*a-y)
    const loose=sin(57*x+1.78*sin(2*y+6*x))+.68*sin(91*a+y)
    const valley=cos(6*a-y)+.61*sin(13*a+2*y)
    return [0xfffefa,.974-.147*part+.071*streak+.064*loose+.039*valley]
  })
  return finish(.74,0,{name:'silver',map:grain,bumpMap:grain,bumpScale:.22})
}

// Paths are combed from the root down and flattened across their depth.
// Turn back a few of the tips far enough to see daylight through a curl.
function lock(batch,path,seed,steps=3,detail=false) {
  const n=detail?10:8, end=(path.length-1)*steps
  const depth=.69+.12*cos(seed*8.73)
  const g=stroke(path.map(([x,y,z,r])=>[x,y,z/depth,r]),ivory,n,steps).scale(1,1,depth)
  const {color,uv,position}=g.attributes
  const base=shade(0xbab4b0,0xfffdf4,.74+.21*sin(seed*8.41))
  const highlight=shade(base,0xfffdf8,.91)
  const tint=base.clone()
  for(let j=0;j<=end;j++) {
    const t=j/end, root=bell(t/.21), tip=bell((1-t)/.14)
    for(let i=0;i<=n;i++) {
      const k=j*(n+1)+i, a=turn*i/n
      const valley=.5+.28*cos(3*a+seed)+.22*sin(5*a+.72*seed)
      tint.copy(base).lerp(highlight,.18+.24*sin(8*t+seed+2*a))
      // Neighbouring curls hide light from the roots and the inner half
      // of each lock. Keep the outer filaments pale beside that recess.
      const buried=clamp(.5-.56*(position.getZ(k)-position.getZ(j*(n+1)+(i+n/2)%n)))
      tint.multiplyScalar((1.29-.36*valley-.55*root-.057*tip)*(1-.47*buried))
      color.setXYZ(k,tint.r,tint.g,tint.b)
      uv.setXY(k,i/n+seed*.43,t)
    }
  }
  batch.push(g)
  if(!detail)return
  // Filaments lifted off the dressed surface, not another set of tubes.
  // Follow a continuous angular path across successive rings. A strand
  // cannot jump to the other side of a curl as its tangent turns back.
  const { normal }=g.attributes, rows=Math.ceil(end/2)
  for(let k=0;k<11;k++){
    const key=(k+1)*2.39996+seed*.331, loose=k%3===0
    const pale=shade(0xbeb7b0,0xfffdf2,.71+.26*sin(key*7.71))
    batch.push(grid(1,rows,(side,j)=>{
      const t=j/rows,f=sin(PI*t),wave=sin(t*(16+3*cos(key))+key)
      const spin=key+t*sin(key*2)+.14*wave, angle=n*(spin/turn-Math.floor(spin/turn))
      const a=Math.round(t*end)*(n+1)+Math.floor(angle), b=a+1, u=angle%1
      const lift=f*(loose?.36+.21*wave:.148+.073*wave)+.013
      const w=(2*side-1)*(.003+.028*f)*(loose?.74:1)
      // The ribbon follows the local circumferential tangent, including
      // the narrow tip where the distance between vertices tends to zero.
      const dx=position.getX(b)-position.getX(a),dy=position.getY(b)-position.getY(a),dz=position.getZ(b)-position.getZ(a)
      const s=u+w/Math.max(.09,Math.hypot(dx,dy,dz))
      return [[position.getX(a)+s*dx+lift*normal.getX(a),position.getY(a)+s*dy+lift*normal.getY(a),
        position.getZ(a)+s*dz+lift*normal.getZ(a)],pale,key+side*.02,t]
    }))
  }
}

function whiskers(head,m) {
  const jaw=joint(head,'False beard',0,-5.6,5.12)
  // A dark undercoat fills the crown above the chin. Its lower contour
  // stops short of the ends of the individual locks, even in profile.
  const locks=[garment([[-19.4,.5,.7,16.3],[-18.8,3.9,2.3,16],[-15.1,7.66,3.97,13.4],
    [-11.2,9.2,5.08,9.57],[-8.12,9.02,5.63,6.61],[-6.37,8.18,5.34,4.53],[-6.14,5.21,3.3,4.72]],flax,48,
    (a,[y,w,d,z],u,t)=>{
      const side=sin(a), lobe=.29*cos(11*a+y*.62)+.17*sin(7*a-y*.94)
      return [[(w+lobe)*side,y+side*side*2.2*t,z+(d+lobe)*cos(a)],shade(smoke,flax,.36+lobe+.21*t),u*4,t]
    })]
  for(let layer=0;layer<3;layer++) {
    const count=[14,15,17][layer]
    for(let i=0;i<count;i++) {
      const u=2*i/(count-1)-1, at=abs(u), seed=i+layer*19.67
      const twist=sin(seed*13.72+1.91), sign=twist<0?-1:1
      const x=u*(8.55-.39*layer), angle=seed*2.394, rake=cos(5.65*seed)
      const y=-6.86+3.99*at**2+.43*rake+.12*layer
      const length=15.22-2.12*layer-3.82*at**2+(1.55+.95*layer)*twist
      const path=[]
      for(let j=0;j<=10;j++) {
        const t=j/10, q=length*t, f=clamp(q/14), a=angle+t*(9.45+2.13*rake)
        const bend=(.69+.19*rake)*sin(a)+.27*sin(2*a+.6)
        const wave=.38*cos(a)-.46*cos(a*1.39)
        const across=x*(1.02+.084*sin(PI*t)-.43*f*f)+(.23+.83*t)*bend+.48*sin(4*f)
        const down=y-q+.32*wave+.47*at*t
        const front=9.36+11.1*f+1.65*sin(3.26*f)-4.38*at**2+layer*(.69+.74*t)
        const width=(1.39+.21*rake-.282*layer)*(.72+.4*sin(3.04*t))
        path.push([across,down,front+(.24+.54*t)*wave,width*(1-.73*t**3)])
      }
      const [X,Y,Z,r]=path[10], curl=.63+.31*cos(seed*11.91)
      const turnUp=i%5===0?.9:-.14+.55*rake
      path.push([X+sign*curl*.35,Y-.64,Z+.06,r*.69],[X+sign*curl,Y-.82+turnUp*.53,Z+.23,r*.36],
        [X+sign*curl*1.24,Y-.97+turnUp,Z+.31,.008])
      lock(locks,path,seed,2,layer===2||i%4===0)
    }
  }
  for(const s of [-1,1]) {
    // Separate sideburns join the wig above the hinge of the false beard.
    for(let k=0;k<4;k++) {
      const z=5.34-k*1.56, x=8.32+.42*sin(k*2.7+s)
      lock(locks,[[s*7.13,-1.78,z,.41],[s*x,-3.32,z+.1,1.44],[s*(x+1.2),-6.3,z+.82,1.77],
        [s*(x+.32),-8.13,z+3.44,1.48],[s*8.71,-11.49+.48*k,z+5.93,1.26],
        [s*7.61,-14.37+k,z+9.95,.81],[s*6.54,-14.61+k,z+10.68,.42],[s*6.37,-13.9+k,z+10.96,.03]],s*(k+51),4,k===0)
    }
  }
  dress(jaw,m.silver,locks)
  const whiskers=joint(head,'Moustache',0,-4.1,10.88), curls=[]
  for(const s of [-1,1]) for(let i=0;i<5;i++) {
    const t=i*.25, h=.17*sin(i*4.13+s), d=.55*sin(3.06*t)
    const lip=[[.09,-3.88+.31*t,10.68,.33],[.78,-4.3+.58*t,11.07+d,.63],
      [1.94,-4.88+1.05*t,10.91+d,.72],[3.39,-5.84+1.28*t+h,10.66+d,.84],
      [4.62,-6.13+1.06*t,10.49+d,.72],[5.71,-5.96+.81*t+h,10.11,.51],
      [6.21+.48*t,-5.33+.65*t,9.54,.24],[6.04+.67*t,-4.65+.54*t,9.39,.024]]
    lock(curls,lip.map(([x,y,z,r])=>[s*x,y+.12*s,z,r]),s*(68+i),4,i%2===0)
  }
  dress(whiskers,m.silver,curls)
  return (time,shock,talk,look,round,flinch,sway,bounce)=>{
    jaw.position.y=-5.42-.82*talk-.31*shock
    jaw.rotation.set(.011+.025*talk-.067*flinch+.013*shock*cos(5.14*time)-.054*bounce,-.16*look,.009*sin(time*2.2)-.081*sway)
    whiskers.position.y=-4.05+.19*talk+.07*shock
    whiskers.position.z=10.88+.18*round
    whiskers.rotation.z=.018*talk-.023
  }
}

function wig(head,m) {
  // The combed underlayer ends at the nape, short of the curled tips.
  // Leave the whole face open, including the outside of the spectacles.
  const hair=[grid(52,20,(i,j)=>{
    const u=i/52, t=j/20, a=1.19+u*(turn-2.38)
    const q=sin(PI*u), wave=.28*sin(12*a+5*t)+.18*cos(19*a-3*t)
    const r=8.19+.67*sin(PI*t)+wave-1.64*t**6
    return [[r*sin(a),8.47-t*(13.18+5.66*q)+wave,(r+1.44)*cos(a)-.6-1.13*t],
      shade(0x806859,flax,.58+.53*wave-.24*t),u*5,t]
  })]
  for(const s of [-1,1]) for(let j=0;j<12;j++) {
    const a=1.00+j*.187, x=s*8.47*sin(a), z=9.62*cos(a)-.49, h=sin(j*2.67+s)
    const path=[]
    for(let i=0;i<=10;i++) {
      const t=i/10, angle=t*9.7+2.19*j+s*.83, curl=.48+.49*t
      const nape=clamp((j-2)/5)
      path.push([x+s*(.12+.94*t+curl*sin(angle))-.87*nape*t**4*sin(a)*s,8.36-(14.31+j*.67+h)*t,
        z+curl*cos(angle)+(2.61-.34*j)*t*t+nape*t**6,(1.73+.28*h)*(1-.69*t**4)])
    }
    const [X,Y,Z]=path[10]
    path.push([X+s*.64,Y-.26,Z+.29,.37],[X+s*.87,Y+.19,Z+.78,.19],[X+s*.66,Y+.69,Z+.9,.024])
    lock(hair,path,s*(j+14),j<4?3:2,j<3)
  }
  dress(head,m.silver,hair,origin)
}

function holly(brim,m) {
  const sprig=[]
  for(const [angle,length] of [[-.65,4.7],[.41,4.16],[1.71,3.71]]) {
    const a=sin(angle), b=cos(angle)
    const point=(t,h)=>{
      const x=-6.92-1.41*t-a*length*t-b*h, y=1.26+b*length*t-a*h
      return [x,y,9.21+.65*sin(t*PI)+.78*(x+6.92)+.14*cos(3.14*h)]
    }
    sprig.push(grid(4,18,(i,j)=>{
      const t=j/18, u=(i-2)/2, width=(.015+sqrt(sin(t*PI)))*(.99+.35*cos(6*PI*t))
      return [point(t,u*width),shade(0x073933,0x738638,.67-.54*abs(u)+.15*cos(j))]
    }),stroke(Array.from({length:9},(_,i)=>[...point(i/8,0),.069-.007*i]),0xe7bf6d,5,1))
  }
  for(const [x,y,z] of [[-7.08,1.92,9.23],[-6.43,1.05,9.85],[-7.85,.94,8.8]])
    sprig.push(bead([x,y,z],[.71,.75,.71],0xce1633,12),bead([x,y,z+.66],[.13,.12,.08],0x411527,6))
  dress(brim,m.metal,sprig,origin)
}

// A single felt core with crimped yarn over it. The tips are short loops,
// not spheres: the fibres catch the mirror lights along the silhouette.
function pompom() {
  const wool=[grid(64,38,(i,j)=>{
    const u=i/64, v=j/38, a=u*turn, b=.004+v*(PI-.008)
    const x=sin(b)*sin(a), y=-cos(b), z=sin(b)*cos(a)
    const clump=sin(12*x+7*z+1.2*cos(13*y))*cos(17*y-6*x)+.64*sin(18*z-4*y+2*sin(14*x))
    const kink=sin(28*y+17*z+6*x)*sin(21*x-19*z+6*y)
    const r=3.71+.104*clump+.084*kink
    return [[r*x,r*y-2.58,r*z],shade(0xbea58d,ivory,.77+.19*clump+.15*kink),u*1.6,v]
  },true)]
  for(let i=0;i<88;i++) {
    const y=(i+.5)/44-1, a=i*2.39996, h=sqrt(1-y*y), r=3.87+.12*cos(23.91*i)
    const x=h*sin(a), z=h*cos(a), k=.16*cos(i*17.4)
    const tuft=(d,t,w)=>[d*x+t*cos(a),d*y-2.58+t*k,d*z-t*sin(a),w]
    wool.push(stroke([tuft(3.46,-.26,.084),tuft(r,-.08,.063),tuft(r+.026,.13,.048),tuft(3.51,.24,.026)],
      i%3?ivory:flax,3,1))
  }
  return wool
}

function hat(head,m) {
  const brim=joint(head,'Slipping cap',0,6.52,0)
  // Carry a cloth section around a single folded centreline. Two cones
  // meeting at the bend used to leave a ridge right across the crown.
  const rows=[[0,.44,0,9.82,10.6,0],[.64,3.39,-.31,9.84,10.66,.12],[2.34,5.66,-.71,8.8,9.5,.41],
    [5.57,7.34,-.83,7.21,7.54,.94],[9.26,7.38,-.46,5.79,6.26,1.62],[12.84,5.52,.11,4.5,4.96,2.21],
    [15.23,2.41,1.08,3.26,3.49,2.78],[16.19,-1.24,2.54,1.77,2.04,3.02],[16.08,-4.81,3.32,.51,.67,3.21]]
  let row
  dress(brim,m.velvet,[grid(48,36,(i,j)=>{
    if(!i)row=spline(rows,j/36)
    const [x,y,z,w,d,b]=row, a=i*turn/48, v=j/36
    const fold=(.64*sin(7*a-4*v)+.26*cos(11*a+7*v)+.34*sin(4*a+9*v))*sin(PI*(v+.07))
    const r=(w+fold)*sin(a)
    return [[x+r*cos(b),y-r*sin(b),z+(d+fold)*cos(a)],shade(0x6f0922,0xe02a3e,.58+.36*fold)]
  },true)],origin)
  const trim=[garment([[-.77,8.61,9.41],[-1.27,9.73,10.29],[-.73,10.62,11.21],[.31,10.97,11.53],
    [2.55,11.04,11.62],[3.87,10.36,11.21],[4.26,8.91,9.81]],ivory,84,(a,[y,w,d],u,v)=>{
      const f=.052*cos(a*22+y*.6)+.039*sin(a*13-y*.8)+.046*cos(36*a-y*1.22)
      const nap=.88+.83*f-.39*bell((y+1.27)/.54)-.24*bell((y-4.1)/.48)
      return [[(w+f)*sin(a),y+f+.24*cos(a*4),(d+f)*cos(a)],shade(0xb7a08c,0xfff9ee,nap),u*5,v*.77]
    })]
  // At the turn-under, break the edge with short, swept guard hairs.
  // Sink their roots in the roll and curl the fine ends back underneath.
  for(let k=0;k<300;k++) {
    const seed=k*2.39996, start=(k+.39*sin(seed))*turn/300
    const lean=.022*sin(17*start)+.016*cos(seed), length=1.52+.21*cos(seed*3)
    const tint=shade(0xc7b4a0,ivory,.66+.33*sin(4*seed))
    trim.push(grid(1,4,(i,j)=>{
      const t=j/4, fan=(i-.5)*(.009+.099*sin(.9+2.24*t))
      const a=start+t*lean+.007*sin(5*t+seed)+fan/10.8
      const y=.22+.24*cos(4*a)-t*length+.081*cos(seed)
      const r=10.84+.18*sin(t*PI)-.54*t*t+.076*sin(seed)
      return [[r*sin(a),y,(r+.58)*cos(a)],tint,k*.017+i*.006,.32-.12*t]
    }))
  }
  dress(brim,m.wool,trim,origin)
  holly(brim,m)
  const tassel=joint(brim,'Pompom',16.08,-4.32,3.12)
  dress(tassel,m.wool,pompom(),origin)
  return (time,shock,flinch,sway,bounce)=>{
    brim.rotation.z=-.074-.051*shock+.013*sin(time*2.1)-.047*sway
    brim.rotation.x=.063*bounce
    tassel.rotation.z=.089*sin(time*3.81+.11)+flinch*.52+.12*shock*cos(time*5.71)+.41*sway
    tassel.rotation.x=-.14-.12*sin(time*2.7)-.28*bounce
  }
}

export function costumeHair(head,m) {
  m.silver=silver()
  wig(head,m)
  const chin=whiskers(head,m),cap=hat(head,m)
  return (time,shock,talk,look,round,flinch,sway,bounce)=>{
    chin(time,shock,talk,look,round,flinch,sway,bounce)
    cap(time,shock,flinch,sway,bounce)
  }
}
