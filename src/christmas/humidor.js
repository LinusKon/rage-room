import { bead, box, cord, finish, join, turn } from './craft.js'
import { crystal, place, spun } from './salon-forms.js'

const cedar=0xd18b49, burl=0x84381f, gold=0xffcb67, green=0x144237, ivory=0xffe8bd
const ring=(r,tint)=>cord(Array.from({length:25},(_,i)=>[r*Math.cos(i*turn/24),r*Math.sin(i*turn/24),0]),.002,tint,24)

function cigar(stub) {
  const end=stub?.058:.079
  return spun([[.009,-.079,0x552517],[.014,-.075],[.014,-.051],[.0144,-.05,gold],[.0144,-.047,gold],
    [.0144,-.046,green],[.0144,-.031,green],[.0144,-.03,gold],[.0144,-.027,gold],[.014,-.026],
    [.014,end-.008],[.013,end-.004,stub?0x301c19:0x763321],[.013,end,stub?0xc5b8a3:0x9c552f]],0x9a4927,12)
}

// The open lid, cedar lining, hygrometer and cigars are different loads.
// The empty slot corresponds to the half smoked cigar on the glass table.
export function humidor(add,{wood,brass,paper}){
  const put=place(add,3.41,1.337,-1.32), y=.472
  const base=put('club-case','board','Burr walnut humidor','salon-sofa-seat-1',1.08,wood,
    join(box([0,y+.014,0],[.312,.028,.224],burl),box([0,y+.03,0],[.283,.008,.195],cedar),
      ...[-1,1].flatMap(s=>[box([0,y+.046,s*.104],[.312,.043,.016],burl),
        box([s*.148,y+.046,0],[.016,.043,.196],burl),
        box([0,y+.068,s*.104],[.312,.002,.016],gold),box([s*.148,y+.068,0],[.016,.002,.196],gold)])))
  put('club-lock','fitting','Brass escutcheon',base,.036,brass,
    join(box([0,y+.04,.114],[.054,.037,.005],gold),bead([0,y+.041,.117],[.004,.008,.002],0x3b1c12)))
  const tilt=-.254
  const hinge=g=>g.rotateX(tilt).translate(0,y+.068,-.105)
  const lid=put('club-lid','board','Hinged cedar lid',base,.42,wood,hinge(join(
    box([0,.112,-.011],[.312,.224,.023],burl),box([0,.112,.001],[.282,.195,.006],cedar),
    box([0,.112,.005],[.267,.18,.004],green),...[-1,1].flatMap(s=>[
      box([0,.112+s*.085,.008],[.259,.003,.002],gold),box([s*.129,.112,.008],[.003,.173,.002],gold),
      box([s*.104,.002,.003],[.048,.013,.016],gold)]))))
  const dial=[spun([[.054,-.009],[.052,.009],[.048,.012],[.047,.013,ivory]],gold,28).rotateX(Math.PI/2),
    ring(.04,0xbd7f3a).translate(0,0,.014),box([0,.013,.016],[.003,.041,.002],0x402122).rotateZ(-.51),
    bead([0,0,.018],[.005,.005,.003],burl)]
  for(let i=0;i<17;i++)dial.push(box([0,.034,.015],[.0016,i%4?.004:.009,.0015],0x4c2b20).rotateZ((i-8)*.274))
  for(const s of [-1,1])for(let i=-2;i<=2;i++)dial.push(bead([0,0,0],[.021,.0032,.0018],gold,8)
    .rotateZ(i*.23*s).translate(.09*s,.018*i,.011))
  put('club-gauge','fitting','Humidor hygrometer',lid,.104,brass,hinge(join(...dial).translate(0,.112,.017)))
  for(let i=0;i<8;i++){
    if(i===5)continue
    put(`club-robusto-${i}`,'paper','Gold-banded robusto',base,.022,paper,
      cigar(false).rotateX(Math.PI/2).translate((i-3.5)*.034,y+.048,.006*Math.cos(i*7)))
  }
  const cut=place(add,3.28,1.089,-.77)
  cut('club-cutter','fitting','Twin blade cigar cutter','salon-sofa-seat-1',.094,brass,join(
    ...[-1,1].flatMap(s=>[ring(.016,gold).translate(s*.049,0,0),box([0,s*.019,0],[.067,.006,.007],gold),
      box([s*.026,0,0],[.022,.034,.005],0xb9c6cc)]),ring(.015,ivory)).rotateX(Math.PI/2).translate(0,.471,0))
  const ash=place(add,2.518,1.923,-.95)
  const tray=ash('club-ashtray','vessel','Cut crystal ashtray','salon-table',.578,
    finish(.098,.16,{transparent:true,opacity:.37,depthWrite:false}),
    crystal([[.064,.42],[.071,.422],[.075,.426,0xa6cdde,.004],[.081,.449,0xd8f4f8,.008],
      [.082,.458,0xc0d5d4,.003],[.081,.464],[.079,.466,0xf9ffff],[.065,.466,0xf9ffff],
      [.063,.464],[.059,.446],[.055,.438],[.049,.434],[.04,.433]],0x9fc4cc,36,6))
  ash('club-stub','paper','Abandoned cigar',tray,.014,paper,cigar(true).rotateZ(Math.PI/2+.336).translate(.044,.466,0))
}
