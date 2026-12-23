import { bead, box, cord, finish, grid, join, turn } from './craft.js'
import { compound, place, power, spun } from './salon-forms.js'

const { sin, cos, PI } = Math
const burgundy = 0x941630, gold = 0xffc962, cream = 0xffe4b6, ink = 0x201b22
const top = .794, consoleTop = 'lobby-console'
const ring = (r, h, thickness, tint) => cord(Array.from({length: 25}, (_, i) =>
  [r*cos(turn*i/24), h, -r*sin(turn*i/24)]), thickness, tint, 24, 6)

// Local +Z faces the guest. Each scalloped rail, drawer and leg is supported
// by its actual joint, not by the wall behind this free-standing console.
function cabinet(put, {wood, brass}) {
  const walnut = 0xa65f31, legs = []
  for(const x of [-.313,.313]) for(const z of [-.14,.14]) {
    const leg = spun([[.022,0,gold],[.024,.032,gold],[.018,.042],[.025,.115],[.032,.578],[.037,.614,gold],
      [.037,.636,gold],[.03,.642],[.03,.671]],walnut,12).translate(x,0,z)
    legs.push(put(`lobby-leg-${legs.length}`,'board','Tapered walnut leg','slab',1.14,wood,leg))
  }
  const tray = put('lobby-tray','board','Reeded console frame',legs,3.1,wood,join(
    box([0,.684,0],[.716,.026,.352],walnut),box([0,.727,-.16],[.716,.06,.028],walnut),
    ...[-1,1].map(s=>box([s*.342,.727,0],[.032,.06,.352],walnut))))
  const ribs = [box([0,.727,.014],[.636,.055,.30],0x733d24)]
  for(let i=-19;i<=19;i++) ribs.push(spun([[.008,.699],[.008,.755]],i%3?walnut:0x8f4825,7).translate(i*.016,.0,.165))
  const drawer=put('lobby-drawer','board','Fluted letter drawer',tray,1.93,wood,join(...ribs))
  put('lobby-pull','fitting','Loop drawer pull',drawer,.14,brass,join(bead([0,.731,.175],[.024,.024,.009],gold,12),
    ring(.026,0,.0042,gold).rotateX(PI/2).translate(0,.709,.185)))
  put(consoleTop,'board','Telephone table',tray,4.93,wood,join(box([0,.775,0],[.752,.038,.397],0x643524),
    box([0,.765,0],[.754,.003,.399],gold),box([0,.787,0],[.754,.002,.399],gold)))
}

function telephone(add, {brass}) {
  const put = place(add,4.114,4.323,-1.35), lacquer = finish(.195,.14)
  const base = put('lobby-phone','panel','Cherry red rotary telephone',consoleTop,1.76,lacquer,join(
    spun([[.119,0,ink],[.125,.006,ink],[.128,.011,gold],[.128,.014,gold],[.126,.022],
      [.121,.032],[.118,.04],[.106,.06],[.099,.064]],burgundy,32).scale(1.03,1,1.14).translate(0,top,0),
    bead([0,top+.066,-.035],[.106,.082,.091],burgundy,24),
    ...[-1,1].flatMap(s=>[box([s*.064,top+.134,-.056],[.026,.06,.077],burgundy),
      ...[-1,1].map(d=>bead([s*.064,top+.158,-.056+d*.031],[.013,.025,.012],gold,10))])))
  // The dial slopes back towards the cradles. A ring of recessed finger
  // stops and the index hook stay on the separate brass plate.
  const dial = [spun([[.092,-.024],[.093,-.009,gold],[.086,-.003],[.083,.001]],ink,32),
    ring(.079,.003,.003,gold),ring(.038,.003,.003,gold),spun([[.033,.001],[.033,.004]],cream),
    box([.063,.013,.024],[.035,.012,.012],gold).rotateY(-.51)]
  for(let i=0;i<10;i++) {
    const a=.47+i*.522, x=.058*cos(a),z=-.058*sin(a)
    dial.push(ring(.012,.006,.002,gold).translate(x,0,z),bead([x,.003,z],[.01,.003,.01],cream,10))
  }
  put('lobby-dial','fitting','Rotary finger plate',base,.178,brass,join(...dial).rotateX(.57).translate(0,top+.093,.031))
  const receiver=[cord([[-.127,0,0],[-.092,.015,0],[0,.022,0],[.092,.015,0],[.127,0,0]],.019,burgundy,18,10)]
  for(const s of [-1,1]) receiver.push(spun([[.038,-.049,ink],[.043,-.046,gold],[.043,-.04,gold],[.038,-.035],
    [.034,-.014],[.031,.004],[.027,.012],[.016,.018]],burgundy,18).rotateZ(-s*.31).translate(s*.123,0,0))
  const handset=put('lobby-handset','panel','Telephone receiver',base,.42,lacquer,
    join(...receiver).translate(0,top+.164,-.055))
  const coil=[[-.146,top+.149,-.042],[-.149,top+.099,.016],[-.158,top+.035,.092]]
  for(let i=0;i<=148;i++) {
    const t=i/148,a=turn*i/8
    coil.push([-.15+.051*t+.009*cos(a),top+.012+.009*sin(a),.10+.062*sin(PI*t)])
  }
  coil.push([-.082,top+.017,.106])
  put('lobby-flex','fabric','Coiled telephone cord',handset,.068,lacquer,cord(coil,.0029,0x63192c,201,4))
}

function letters(add,{paper,brass}) {
  const put = place(add,4.145,4.677,-1.89), forest=0x23463e
  const stack = put('lobby-post','paper','Unopened Christmas cards',consoleTop,.085,paper,join(
    box([0,top+.004,0],[.195,.008,.121],0xfff0cb),box([0,top+.011,0],[.194,.006,.133],burgundy).rotateY(.117),
    box([0,top+.017,0],[.193,.006,.142],cream).rotateY(-.187)))
  const letter = put('lobby-letter','paper','Sealed green envelope',stack,.024,paper,join(
    box([0,top+.022,0],[.185,.004,.127],forest),
    cord([[-.091,top+.025,-.061],[0,top+.025,.022],[.091,top+.025,-.061]],.0013,gold,2)))
  put('lobby-seal','paper','Wax seal',letter,.007,paper,join(bead([0,top+.026,.016],[.018,.004,.017],0xc31b32,12),
    ring(.012,top+.029,.0014,0xea5533).translate(0,0,.016)))
  const money = place(add,4.017,4.766,-1.13)
  const wallet = money('lobby-wallet','fabric','Oxblood wallet',consoleTop,.133,finish(.39),join(
    box([0,top+.005,0],[.131,.01,.093],0x50271b),box([0,top+.012,0],[.119,.007,.087],burgundy),
    box([0,top+.017,0],[.13,.006,.092],0x873c1e),bead([.04,top+.02,0],[.009,.003,.009],gold,10)))
  for(let i=0;i<2;i++) {
    const bill=grid(10,4,(x,y)=>{
      const t=x/10
      return [[.061+t*.052,top+.011+.003*i-.007*t*t+.0018*sin(x*1.4+y),.037-y*.018+.013*i*t],
        !y||y===4||x===9?cream:x===6?0x406447:0xa7bc84]
    })
    money(`lobby-cash-${i}`,'paper','Folded banknote',wallet,.002,paper,bill)
  }
  const keys=place(add,3.982,4.562,-.82)
  const link=keys('lobby-keyring','fitting','Brass key ring',consoleTop,.019,brass,ring(.023,top+.004,.0028,gold))
  for(const s of [-1,1]) {
    const tint=s===1?gold:0xc1ced4
    keys(`lobby-key-${s}`,'fitting','Apartment key',link,.032,brass,join(ring(.012,top+.004,.004,tint).translate(.03,0,0),
      box([.064,top+.003,0],[.047,.005,.009],tint),box([.078,top+.003,-.006],[.009,.005,.009],tint),
      box([.065,top+.003,-.005],[.006,.005,.007],tint)).rotateY(s*.52))
  }
  keys('lobby-fob','fitting','Enamel key tag',link,.045,brass,join(bead([-.053,top+.005,0],[.04,.005,.022],gold,16),
    bead([-.053,top+.008,0],[.035,.005,.019],forest,16),box([-.053,top+.013,0],[.019,.002,.009],gold)))
}

// Two gently different lasts. Each shoe is hollow above the heel and has
// a separate raised tongue, rolled piping and the little horsebit buckle.
function shoes(add) {
  const patent=finish(.235,.088),leather=0x342320
  for(const [i,x,z,angle] of [[0,3.762,4.35,-1.72],[1,3.588,4.601,-.912]]) {
    const side=i?1:-1, parts=[]
    function outline(a,h,w=1,d=1,shift=0) {
      const u=power(cos(a),.78),v=power(-sin(a),.84)
      return [w*(.056+.012*v)*u+side*.008*v,h,shift+d*.163*v]
    }
    const sole=grid(24,4,(u,j)=>[outline(turn*u/24,[.004,.012,.018,.022,.024][j],[.91,1,1,.99,.97][j]),j===2?0xaf6a3e:ink],true)
    const upper=grid(24,7,(u,j)=>{
      const a=turn*u/24, toe=Math.max(0,-sin(a)), k=[0,.24,.62,.92,1,1,.71,0][j]
      const h=.024+(.069-.033*toe)*k+.023*Math.max(0,-sin(a)*k)
      return [outline(a,h,[.96,.99,.96,.87,.76,.67,.64,.56][j],[.98,.98,.94,.82,.55,.47,.46,.46][j],-.067*k*k),
        j===4?0x9d694d:j>4?0x99311c:leather]
    },true)
    parts.push(sole,upper,bead([0,.012,0],[.054,.012,.16],ink,18),bead([0,.026,-.067],[.039,.008,.079],0xab5830,12),
      bead([0,.065,.079],[.055,.027,.074],leather,16),bead([0,.087,.033],[.048,.014,.049],leather,16),
      box([0,.102,.044],[.062,.006,.007],gold))
    for(const s of [-1,1])parts.push(ring(.011,.101,.0026,gold).translate(s*.032,0,.044))
    place(add,x,z,angle)(`lobby-shoe-${i}`,'fabric','Discarded patent loafer','slab',.458,patent,join(...parts))
  }
}

// Each strip keeps its own UVs when the photograph tears. The protective
// glass is a separate pane, not a clearcoat on the paper.
function portrait(add, { wood, brass }) {
  const put=place(add,4.34,4.468,-PI/2), y=1.728
  const back=put('lobby-frame','board','Walnut portrait frame','ph-east-8',4.1,wood,
    box([0,y,-.015],[.751,.916,.03],0x874f2f).translate(0,0,.03))
  const trim=[]
  for(const s of [-1,1]){
    for(const [w,d,t,c] of [[.055,.047,.032,0x8a441e],[.05,.056,.014,gold],[.038,.065,.007,0xffda83],
      [.027,.056,.01,0xb47632],[.011,.05,.009,gold]]){
      trim.push(box([s*(.314+w),y,d],[t,.8+2*w+t,.018],c),
        box([0,y+s*(.40+w),d],[.628+2*w,t,.018],c))
    }
    for(const k of [-1,1])for(let i=-2;i<=2;i++){
      trim.push(bead([0,.029,0],[.009,.035,.009],i%2?0xffdb86:0xdb8d38,10)
        .rotateZ(s*k*(i*.34+.79)).translate(s*.367,y+k*.454,.071))
    }
  }
  put('lobby-gilt','fitting','Gilt acanthus moulding',back,1.08,brass,
    compound(join(...trim),[-1,1].flatMap(s=>[
      {at:[s*.353,y,.055],box:[.029,.47,.014]},
      {at:[0,y+s*.438,.055],box:[.324,.028,.014]},
    ])))
  const cuts=[]
  for(let k=0;k<5;k++)cuts.push(grid(4,28,(i,j)=>{
    const v=j/28, edge=n=>n===0||n===5?n/5:n/5+.025*sin(11*v+4*n)+.015*cos(102*v+14*n)
    const u=edge(k)+(edge(k+1)-edge(k))*i/4
    return [[.644*(u-.5),y+.816*(v-.5),.033],0xffffff,u,v]
  }))
  put('lobby-portrait','paper','The master of the house',back,.16,finish(.76),{geometry:join(...cuts),cuts})
  put('lobby-glass','glazing','Portrait glass',back,1.14,
    finish(.095,.08,{transparent:true,depthWrite:false,opacity:.112}),
    box([0,y,.04],[.644,.816,.005],0xbee7ef))
}

export function concierge(add, palette) {
  cabinet(place(add,4.103,4.49,-PI/2),palette)
  telephone(add,palette)
  letters(add,palette)
  shoes(add)
  portrait(add,palette)
}
