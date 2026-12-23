import { grid, turn } from './craft.js'
import { dress, garment, joint, oval, shade, stroke } from './neighbour-sculpt.js'

const {sin,cos}=Math
const chalk=0xfff3da, welt=0xd9bda3
// The glove deforms as one indexed draw. Cross sections run from the webbing
// past two folded joints to the pad; their centres follow the bent finger.
const rings=[[0,1.15],[.14,1.1],[.32,1.01],[.415,1.065],[.45,.99],[.49,1.025],
  [.674,.90],[.72,.945],[.75,.90],[.83,.905],[.90,.85],[.956,.69],[.99,.36],[1,.03]]
const sides=12

function finger(index,start) {
  const thumb=index===4
  const width=[1.03,1.01,.96,.84,1.24][index], length=[8.18,8.95,8.19,6.89,7.34][index]
  const x0=[-3.16,-.98,1.13,3.07,-2.36][index], y0=[8.26,8.73,8.26,7.62,3.37][index]
  const tube=grid(sides,rings.length-1,(i,j)=>{
    const [t,r]=rings[j], a=i*turn/sides
    const fold=(j===4||j===8)&&cos(a)>0
    const seam=i===3||i===9
    const color=fold?0xc59e7e:shade(0xb59880,chalk,seam?.34:.95-.13*cos(a*2)-.13*sin(t*9)-.27*(1-t)**4)
    const pad=cos(a)>0?.126*sin(t*3*Math.PI)**2:-.04
    const web=thumb?1+.41*(1-t)**5:1
    // Keep the leather fixed to a strip as the knuckle folds. The nap
    // runs the length of the finger and stops at its two side seams.
    return [[r*width*web*(seam?1.038:1)*sin(a),t*length,r*width*(.91+pad)*cos(a)],color,
      i/(3*sides)+.19*index,t*length/20]
  },true)
  // Rest positions and normals remain local to the cross section after join.
  const {position:p,normal:n}=tube.attributes
  function bend(out,spread,curl,grip) {
    let x=x0,y=y0,z=thumb?1.12:.16
    const spreadAngle=(index-1.33)*spread-.036+(index===3?.078:0)
    for(let j=0;j<rings.length;j++) {
      const t=rings[j][0]
      // The thumb sweeps around the palm, then bends back at its last joint.
      let yaw=thumb?-1.21+.38*curl+.49*t*t:spreadAngle-.032*t*t*index
      let a=thumb?.34+.23*curl+(t>.45?.53*curl-.21:0):
        .03+curl*(.36+(t>.415?.81:0)+(t>.72?.49:0))
      if(grip){
        // Fold the fingertips back against the palm. Oppose the thumb
        // over them rather than curling it inside the fist.
        yaw=yaw*(1-grip)+grip*(thumb?(t>.45?1.03:-.56):.017*(index-1))
        a=a*(1-grip)+grip*(thumb?(t>.45?.46:1.07):1.11+(t>.415?1.46:0)+(t>.72?1.36:0))
      }
      const dx=sin(yaw),dy=cos(yaw)
      const c=cos(a),s=sin(a)
      if(j) {
        const h=(t-rings[j-1][0])*length
        x+=h*c*dx;y+=h*c*dy;z+=h*s
      }
      for(let i=0;i<=sides;i++) {
        const k=j*(sides+1)+i, w=p.getX(k),d=p.getZ(k)
        out.position.setXYZ(start+k,x+dy*w-dx*s*d,y-dx*w-dy*s*d,z+c*d)
        const nx=n.getX(k),ny=c*n.getY(k)-s*n.getZ(k)
        out.normal.setXYZ(start+k,dy*nx+dx*ny,-dx*nx+dy*ny,s*n.getY(k)+c*n.getZ(k))
      }
    }
  }
  return {tube,bend}
}

export function gloves(wrist,m,side) {
  const mitt=joint(wrist,'Kid glove',0,0,0)
  mitt.scale.x=side
  const digits=[],pieces=[]
  let start=0
  for(let i=0;i<5;i++) {
    const {tube,bend}=finger(i,start)
    digits.push(bend);pieces.push(tube);start+=tube.attributes.position.count
  }
  pieces.push(garment([[-5.42,2.86,2.36],[-1.67,3.14,2.55],[-.71,3.53,2.69],[.05,3.26,2.39],
    [1.36,3.55,2.56],[3.72,4.04,2.31],[6.57,4.38,1.95],[8.37,4.28,1.6],[9.51,3.18,1.11],[9.95,.1,.14]],chalk,24,
    (a,[y,w,d],u)=>{
      const x=w*sin(a), fold=.11*sin(3*y+a*2)*Math.max(0,1-Math.abs(y)/3)
      const palm=Math.max(0,cos(a)), pad=Math.exp(-(((x+2.31)/1.79)**2+((y-3.68)/2.74)**2))
      const cuff=Math.max(0,1-Math.abs(y+.4)/2.8),web=Math.max(0,(y-6.4)/4)
      return [[x,y-.135*x,d*cos(a)+.034*x*x+fold+.74*pad*palm],
        shade(0x997663,chalk,.94+1.34*fold-.43*cuff-.46*web),u/3,y/20]
    }),oval([-2.74,4.06,1.27],[1.66,2.66,1.44],chalk,.48,16),
    stroke([[-3.61,6.91,1.81,.02],[-2.1,6.61,2.01,.06],[-.97,5.31,2.31,.062],[-.6,3.63,2.36,.061],[-1.76,1.51,2.57,.025]],welt,4),
    stroke([[-2.99,7.28,1.59,.02],[.24,6.93,1.92,.069],[2.29,7.51,1.65,.068],[3.53,7.47,1.27,.01]],welt,4),
    stroke([[-2.41,.81,1.83,.025],[0,.39,2.51,.085],[2.21,.41,2.06,.035]],welt,4))
  for(let i=-1;i<=1;i++) pieces.push(stroke([[1.4*i,1,-2.12,.025],[1.84*i,4.7,-2.12+.32*i*i,.11],
    [2.13*i,7.38,-1.81+.42*i*i,.067],[2.39*i,8.51,-1.31+.27*i*i,.01]],welt,4))
  const geometry=dress(mitt,m.glove,pieces).geometry,attrs=geometry.attributes
  // Picking and culling must contain all future flexes, including the thumb.
  geometry.computeBoundingSphere();geometry.boundingSphere.center.set(0,6,2);geometry.boundingSphere.radius=14
  const resting=[.107,.064,.175,.245,.12]
  const knuckle=joint(mitt,'Knuckle',0,0,0)
  // The outer seam of the middle finger at its first bend, in this draw.
  const front=(rings.length+3)*(sides+1)+sides/2
  let closed=false
  function flex(time,tension,plea,badge,ho,grip=0){
    if(closed&&grip===1)return
    closed=grip===1
    const open=.055+.118*tension+.021*sin(time*3.31+side)
    for(let i=0;i<5;i++) {
      const tremor=.038*sin(time*(4.56+i*.78)+i*1.62+side*1.15)
      // Leave the index extended towards the badge. On the abortive
      // flourish he closes the trailing fingers before lowering his arm.
      const tuck=badge*(i===0?-.21:i===4?.09:.76)+ho*(i===0?.11:.31)
      const curl=Math.max(.025,resting[i]+(1-tension)*(.32+.079*i)+tremor+.11*plea*(1+sin(2.9*time+i))+tuck)
      digits[i](attrs,open,curl,grip)
    }
    knuckle.position.fromBufferAttribute(attrs.position,front)
    attrs.position.needsUpdate=attrs.normal.needsUpdate=true
  }
  return {flex,knuckle}
}
