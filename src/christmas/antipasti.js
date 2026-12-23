import { createRng } from '../util/rng.js'
import { bead, cord, face, finish, fracture, grid, join, swatch, turn } from './craft.js'

const {abs, sin, cos, PI}=Math
const porcelain=.794

// A scallop shell is a fan of ridges, with a flat hinge and a curled lip.
// The two sides meet around the edge; the fragments keep their own ribs.
function shell() {
  const point=(i,j,t)=>{
    const a=1.03*(i/15-1), v=j/7, r=.007+v*(.086+.003*cos(15*a))
    const y=.026+.014*v-.037*sin(PI*v)**.77*(1-.54*a*a)+.0027*v*cos(45*a)
    return [r*sin(a),y+.003*t,r*cos(a)-.044]
  }
  const pieces=[]
  for(let k=0;k<5;k++) {
    const faces=[]
    for(const t of [0,1])faces.push(grid(6,7,(i,j)=>[point(6*k+(t?i:6-i),j,t),
      t?i%2?0xfff7ed:0xffdecb:i%2?0xcd7441:0x904021]))
    for(const j of [0,7])faces.push(grid(6,1,(i,t)=>[point(k*6+(j?6-i:i),j,t),0xe5ac85]))
    for(const i of [0,6])faces.push(grid(7,1,(j,t)=>[point(k*6+i,i?j:7-j,t),0xfde2c6]))
    pieces.push(join(...faces))
  }
  return pieces
}

function lemon() {
  const rind=[]
  for(let i=0;i<=16;i++) {
    const a=PI*i/16
    rind.push([.039*cos(a),.038*sin(a),0])
  }
  const side=grid(16,1,(i,j)=>[[rind[i][0],rind[i][1],j?.023:0],0xe9b414])
  const flesh=[side,face([rind[0],rind.at(-1),[rind.at(-1)[0],0,.023],[rind[0][0],0,.023]],0xffdf68,[0,2])]
  for(const z of [0,.023]) {
    flesh.push(face(rind.map(([x,y])=>[x,y,z]),0xffdd3d))
    for(let i=0;i<=6;i++)flesh.push(cord([[0,0,z],[.038*cos(PI*i/6),.038*sin(PI*i/6),z]],.0011,0xfffbcf,1,4))
  }
  return join(...flesh)
}

// An open sourdough crumb. Map the three bites in the loaf's coordinates
// so a toasted air pocket continues across a break until it is picked up.
function toasted() {
  const random=createRng(291)
  const holes=Array.from({length:20*12},()=>[.24+.5*random(),.3+.4*random(),.013+.117*random()**3])
  return swatch(192,128,(u,v)=>{
    const x=20*u, z=12*v
    const [a,b,r]=holes[Math.floor(x)+20*Math.floor(z)]
    const d=((x%1-a)**2+1.7*(z%1-b)**2)/r
    const grain=random()-.5
    const toast=sin(14*x+z)+sin(7*z+2*x)+sin(23*x-33*z)
    return [d<.8+.4*grain?0x985121:d<1.42?0xdb9147:0xffdf99,.94+.29*grain+.047*toast]
  })
}

function tomato(i) {
  const arc=Array.from({length:7},(_,j)=>{
    const a=(j-3)*.37
    return [.014*sin(a),.014*cos(a)-.006]
  })
  const outline=[[.003,-.007],...arc], h=.01+.003*sin(i*2.7)
  const skin=grid(outline.length,2,(j,k)=>{
    const [x,z]=outline[j%outline.length],r=k===1?1:.91
    return [[x*r,h*k*.5,z*r],k===0?0x9f1c11:k===1?0xdc1d0b:0xff4921]
  })
  const chunk=[skin,face(outline.map(([x,z])=>[x*.91,h,z*.91]),0xff7548,[0,2]),
    face(outline.map(([x,z])=>[x*.91,0,z*.91]).reverse(),0xa32411,[0,2])]
  for(const side of [-1,1]){
    chunk.push(bead([side*.004,h,.001],[.0038,.0008,.003],0xcf3711,6),
      bead([side*.004,h+.00075,.002],[.0012,.00045,.0018],0xffd47a,5))
  }
  return join(...chunk)
}

function basil(angle) {
  return grid(4,8,(i,j)=>{
    const t=j/8, u=(i-2)/2, w=.011*(.04+sin(t*PI))*(1.25-.54*t)
    return [[.042*(t-.5),.007*sin(t*3.7)+.002*cos(t*8)-abs(u)*.003,w*u+.002*sin(t*6)],
      i===2?0x82a335:i<2?0x346219:0x457f22]
  }).rotateY(angle).translate(.002,.021,.003)
}

function bruschetta(kit,dish,x,z) {
  const {part,loose}=kit
  const slices=[], cuts=[]
  const point=(a,h)=>[.093*cos(a),h,.049*sin(a)]
  // The lobes on the bitten end turn into two jagged, matching breaks.
  function side(k) {
    return Array.from({length:11},(_,j)=>{
      const t=(j-5)/5
      const edge=k===0?-.054+.01*cos(9*t)+.012*t*t:k===3?.075-.019*t*t:
        (k-1.5)*.041+.005*sin(7*j+k)+.003*cos(4*j)
      return [edge,.048*t*(1-.29*(edge/.078)**2)]
    })
  }
  for(let i=0;i<3;i++) {
    const shape=[...side(i),...side(i+1).reverse()]
    const crust=[0x8a4820,0xde8842,0xba521e,0xd78b42,0xf2b86d]
    const heights=[0,.003,.014,.021,.024], scale=[.94,1,1.02,.99,.94]
    const corner=(j,k)=>{
      const [u,v]=shape[j%shape.length]
      return [u*scale[k],heights[k],v*scale[k]]
    }
    const walls=[], ends=[]
    for(const [start,count,broken] of [[0,10,i>0],[10,1,false],[11,10,i<2],[21,1,false]]) {
      const edge=grid(count,4,(a,j)=>{
        const [u,h,v]=corner(start+a,j)
        return [[u,h,v],broken?0xffe0a8:crust[j],.5+u*6+v*5,.3+h*19]
      })
      if(broken)ends.push(edge)
      else walls.push(edge)
    }
    const lid=j=>{
      const p=shape.map((_,a)=>corner(a,j))
      if(!j)p.reverse()
      return face(p,j?0xfffbee:0xcc8345,[0,2],p.map(([u,,v])=>[.5+u*6,.5+v*9]))
    }
    const place=g=>g.rotateY(-.43).translate(x-.029,porcelain,z-.008)
    slices.push(place(join(...walls,lid(0),lid(4))))
    cuts.push(ends.map(place))
  }
  const toast=part('toast',dish,'Half a bruschetta','bread','carving',finish(.62,0,{map:toasted()}),.071,fracture(slices,cuts))
  const dressing=finish(.275,.018)
  for(let k=0;k<3;k++) {
    const bits=[]
    for(let i=0;i<6;i++) {
      const a=i*2.4+k,r=i===5?.003:.016
      bits.push(tomato(i+k).rotateY(a*1.8).rotateZ(.26*sin(5*a))
        .translate(r*cos(a),i===5?.01:.002,r*sin(a)))
    }
    bits.push(basil(k*1.71))
    part(`pomodoro-${k}`,toast,'Tomato and basil','bread','produce',dressing,.017,
      join(...bits).rotateY(k*1.4).translate(x-.017+.035*(k-1),porcelain+.025,z-.003+.015*(k-1)))
  }
  const olives=[]
  for(let k=0;k<3;k++) {
    const [u,,v]=point(.53*k-.38,0)
    olives.push(join(bead([0,0,0],[.012,.011,.017],k===2?0x411e24:0x788127,10),
      bead([0,.003,.015],[.004,.004,.004],0xc83820,8)).rotateY(-.5+k).translate(x+u,porcelain+.012,z+v))
  }
  part('olives',dish,'Pitted olives','bread','produce',dressing,.023,loose(olives))
}

export function antipasti(kit,dish,x,z,id) {
  const {part,loose,glaze,food,cloth}=kit
  if(id===2)bruschetta(kit,dish,x,z)
  else {
    for(let i=0;i<2;i++) {
      const pieces=shell().map(g=>g.rotateY(i?.51:2.76).translate(x+(i?.03:-.04),porcelain+.005,z+(i?-.053:.047)))
      const base=part(`scallop-${i}`,dish,'Fluted scallop shell','ceramic','vessel',glaze,.094,loose(pieces))
      if(!i)continue
      const filling=[bead([0,.014,0],[.026,.017,.027],0xffce89,14),bead([0,.026,0],[.024,.007,.023],0xbb6524,12)]
      for(let k=0;k<14;k++)filling.push(bead([.018*sin(k*5),.033,.018*cos(k*1.73)],[.004,.002,.002],k%3?0x506929:0xe4ac4b,6))
      part('gratinee',base,'Last gratiné scallop','bread','carving',food,.046,join(...filling).translate(x+.031,porcelain+.013,z-.053))
    }
    part('lemon',dish,'Lemon wedge','bread','produce',food,.029,lemon().rotateY(.72).translate(x+.073,porcelain+.001,z+.04))
  }
  // Used linen belongs to the table now. The rim can break without pulling it off.
  const clothShape=grid(18,14,(i,j)=>{
    const u=i/18,v=j/14, fold=.5+.5*cos(u*17+3*v+sin(u*9-v*6))
    const h=.78+.002+.033*fold*(.65+.35*sin(v*5+u*2))+.008*sin(PI*v)
    return [[x+.367+.149*(u-.5)+.025*cos(v*7+u),h,z+.172*(v-.5)+.021*sin(4*u+v)],
      i===1||i===17?0xbd8b42:(u-.36)**2+(v-.6)**2<.02?0xcb8671:0xfff2d9]
  })
  part(`linen${id}`,'table','Crumpled dinner napkin','fabric','fabric',cloth,.11,clothShape)
}
