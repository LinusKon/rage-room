import { bead, box, cord, finish, grid, join, turn } from './craft.js'
import { compound, crystal, place, spun } from './salon-forms.js'

const { sin, cos, PI } = Math
const gold = 0xe7a342, gleam = 0xffdd84, cream = 0xffecc0, ink = 0x171423
const sections = (...cuts) => ({ geometry: join(...cuts), cuts })

// A two-piece bath oil flask. The head is the stopper, not an ornament
// floating above a closed solid. The neck is seated in the porcelain lip.
function bath(add, metal) {
  const china = finish(.18, .06), yellow = 0xffbd17, y = .691
  const put = place(add, 6.443, .758, -2.1)
  const belly = crystal([[.033, y], [.04, y+.006, gleam], [.042, y+.011], [.055, y+.024],
    [.06, y+.045], [.059, y+.058], [.05, y+.076], [.032, y+.087], [.026, y+.09, gold],
    [.027, y+.099, gleam], [.018, y+.099, cream], [.018, y+.084, 0x955020], [.015, y+.061, 0x421f0a]], yellow, 32, 8)
  const base = put('spa-duck', 'panel', 'Porcelain bath oil duck', 'spa-tub-rim-8', .287, china, belly)
  for (const s of [-1, 1]) {
    const feathers = [bead([s*.054, y+.049, -.009], [.014, .028, .042], 0xffce39, 18)]
    for (let i = 0; i < 3; i++) {
      const z = -.019 + i*.012
      feathers.push(cord([[s*.06, y+.068, z], [s*.068, y+.051, z-.006], [s*.061, y+.037, z-.017]], .0016, gold, 7))
    }
    put(`spa-wing-${s}`, 'panel', 'Gilt feather', base, .024, china, join(...feathers))
  }
  const head = put('spa-duck-cap', 'panel', 'Duck stopper', base, .099, china, sections(
    spun([[.016, y+.093, 0x8a4d21], [.016, y+.099], [.026, y+.099], [.028, y+.105]], gold),
    bead([0, y+.137, .009], [.044, .044, .043], yellow, 24),
    bead([0, y+.128, .053], [.028, .0085, .024], 0xe8610c, 16),
    bead([0, y+.12, .052], [.024, .0044, .018], 0xb73c09, 14)))
  const shades = [cord([[-.007, y+.149, .052], [0, y+.151, .053], [.007, y+.149, .052]], .0018, gleam)]
  for (const s of [-1, 1]) {
    const lens = bead([0, 0, 0], [.02, .0146, .0032], ink, 20)
    const rim = cord(Array.from({ length: 25 }, (_, i) => [.02*cos(turn*i/24), .0146*sin(turn*i/24), .001]), .00145, gleam, 24)
    shades.push(join(lens, rim).rotateY(s*.46).translate(s*.022, y+.147, .046),
      cord([[s*.039, y+.149, .038], [s*.045, y+.148, .021], [s*.039, y+.143, -.008]], .0019, gold))
  }
  put('spa-duck-shades', 'fitting', 'Miniature aviators', head, .008, metal, join(...shades))

  const salt = place(add, 6.445, 1.646)
  const glass = finish(.124, .12, { transparent: true, opacity: .59, depthWrite: false })
  const jar = crystal([[.055,y], [.061,y+.009], [.062,y+.02], [.061,y+.135,0x73aaa5,.006], [.049,y+.151],
    [.046,y+.161], [.049,y+.165,gleam], [.049,y+.172], [.041,y+.172], [.041,y+.15],
    [.053,y+.131], [.053,y+.015]], 0x57c9ba, 32, 8)
  compound(jar.geometry, [{ at: [0,y+.007,0], cylinder: [.007,.051] }, ...Array.from({length:8}, (_, i) => {
    const a = turn*i/8
    return { at: [.057*cos(a),y+.083,-.057*sin(a)], box: [.003,.069,.023], rotation: [0,a,0] }
  })])
  const pot = salt('spa-salts', 'vessel', 'Fluted bath salts jar', 'spa-tub-rim-10', .42, glass, jar)
  const salts = []
  for (let i = 0; i < 5; i++) {
    const a = i*turn/5
    const heap = [spun([[.018,y+.015],[.022,y+.062],[.018,y+.073+.006*sin(i)]], 0xffe6d4, 9)]
    for (let k = 0; k < 14; k++) heap.push(bead([.015*cos(2.4*k), y+.071+.006*sin(i)+.005*sin(5*k), .015*sin(2.4*k)],
      [.006, .005, .007], k%3 ? 0xfff1d6 : 0xe4baab, 5))
    salts.push(join(...heap).translate(.026*cos(a), 0, .026*sin(a)))
  }
  salt('spa-salt-crystals', 'panel', 'Rose salt clusters', pot, .18, finish(.85), sections(...salts))
  const lid = place(add, 6.443, 1.825)
  lid('spa-salts-lid', 'fitting', 'Loose brass lid', 'spa-tub-rim-10', .116, metal,
    spun([[.056,y],[.058,y+.004,gleam],[.058,y+.012],[.056,y+.017,gleam],[.038,y+.02],[.026,y+.02,ink],
      [.014,y+.019,gold],[.009,y+.026],[.018,y+.036,gleam],[.014,y+.044]],gold))
}

// The open pastry box belongs beside the sliced Christmas loaf. Each card
// panel is a separate load. The upturned flap carries the torn ribbon.
function bakery(add) {
  const y = .96, forest = 0x11463b, scarlet = 0xa52229, kraft = 0xc39762
  const paper = finish(.61), silk = finish(.37, .19)
  const put = place(add, .714, 6.614, -.089)
  const base = put('bakery-base', 'paper', 'Pastry carton', 'suite-island-top', .064, paper,
    box([0,y+.003,0],[.283,.006,.269],kraft))
  for (const s of [-1, 1]) {
    const side = put(`bakery-side-${s}`, 'paper', 'Folded card', base, .023, paper, join(
      box([s*.139,y+.105,0],[.004,.198,.26],forest),
      box([s*.1412,y+.105,0],[.001,.197,.028],scarlet),
      ...[-1,1].map(d=>box([s*.142,y+.105,d*.014],[.001,.197,.003],gleam))))
    const flap = join(box([0,.045,0],[.004,.09,.256],kraft),box([s*.0022,.045,0],[.001,.09,.256],forest))
    put(`bakery-fold-${s}`, 'paper', 'Carton tuck flap', side, .013, paper,
      flap.rotateZ(-s*.34).translate(s*.139,y+.204,0))
    const front = [box([0,y+.105,s*.1325],[.282,.198,.004],forest)]
    for(const h of [.015,.024,.181,.193])front.push(box([0,y+h,s*.135],[.28,.002,.001],gold))
    front.push(bead([0,y+.103,s*.135],[.074,.074,.002],gold,32),bead([0,y+.103,s*.136],[.068,.068,.002],scarlet,32))
    for (const d of [-1,1]) {
      for (let i=0;i<6;i++) {
        const t=i*.32+.23
        front.push(bead([0,0,0],[.005,.013,.0016],gleam,8).rotateZ(-d*t).translate(
          d*.052*sin(t),y+.102-.052*cos(t),s*.139))
      }
      for (let i=0;i<4;i++) front.push(box([0,0,0],[.012,.012,.0015],gold).rotateZ(PI/4)
        .translate(d*.109,y+.048+i*.036,s*.1355))
    }
    for(let k=0;k<4;k++)front.push(bead([0,0,0],[.005,.04,.002],cream,10).rotateZ(k*PI/4).translate(0,y+.112,s*.14))
    const board = put(`bakery-rosette-${s}`, 'paper', 'Gilt bakery seal', base, .029, paper, join(...front))
    const end = put(`bakery-flap-${s}`, 'paper', 'Unsealed top flap', board, .016, paper,
      join(box([0,.061,0],[.272,.122,.004],kraft),box([0,.061,s*.0023],[.272,.122,.001],forest),
        box([0,.061,s*.003],[.029,.122,.001],scarlet)).rotateX(s*(s<0?1.97:.79)).translate(0,y+.204,s*.132))
    if(s<0){
      const ribbon=grid(24,4,(i,j)=>{
        const t=i/24, a=2.8*t, dx=j/4-.5
        return [[.024*cos(5*t)-.024+dx*.032*cos(a), y+.16-.146*t+.014*sin(6*t)+dx*.032*sin(a),
          -.246-.038*sin(PI*t)-.007*t],j%4?scarlet:gleam]
      })
      put('bakery-ribbon','fabric','Torn satin tie',end,.006,silk,ribbon)
    }
  }
  const liner = []
  for(let i=0;i<5;i++)liner.push(grid(10,4,(j,k)=>{
    const a=turn*(i+j/10)/5, f=k/4, r=.086+f*.023+.006*sin(25*a)
    return [[r*cos(a),y+.007+f*(.109+.031*cos(5*a)+.016*sin(17*a)),r*sin(a)],j%2?0xebd5ad:0xffedcb]
  }))
  put('bakery-liner','paper','Pleated baking paper',base,.018,paper,sections(...liner))
}

function orange(add) {
  const y=.96, x=-.513, z=6.47
  const pith=0xffe1a3, fruit=0xff7616, segments=[]
  for(let i=0;i<6;i++){
    const a=i*turn/9
    segments.push(grid(18,14,(j,k)=>{
      const p=PI*(k/14-.5), t=turn*j/18, r=.021+.0198*cos(t)
      const side=.34*r*sin(t)/Math.max(.56,Math.abs(sin(t)))
      return [[r*cos(p),y+.03+.03*sin(p),side*cos(p)],j<2||j>16||k===0||k===14?pith:0xffa32c]
    },true).rotateY(a).translate(x,0,z))
  }
  add({key:'bakery-mandarin',type:'produce',label:'Half-peeled mandarin',kind:'bread',parent:'suite-island-top',mass:.073,
    material:finish(.42),...sections(...segments)})
  const strips=[]
  for (let k=0;k<3;k++)strips.push(grid(16,8,(i,j)=>{
    const t=(k+i/16)/3, a=-1.8+t*5.6, edge=j/8-.5, r=.053+t*.039+.02*edge
    return [[r*cos(a),y+.004+.018*t*t+.008*sin(a*3)**2+.032*edge*edge,r*sin(a)],j===0||j===8?pith:fruit]
  }).translate(x,0,z))
  add({key:'bakery-peel',type:'produce',label:'Curl of mandarin peel',kind:'bread',parent:'suite-island-top',
    mass:.011,material:finish(.76),...sections(...strips)})
}

export function souvenirs(add) {
  bath(add, finish(.23,.63))
  bakery(add)
  orange(add)
}
