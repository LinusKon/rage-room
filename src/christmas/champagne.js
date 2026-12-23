import { bead, box, cord, face, finish, grid, join, turn } from './craft.js'
import { compound, crystal, place, spun } from './salon-forms.js'

const { cos, sin, PI } = Math
const gilt = 0xffd172, shadow = 0x914b23, steel = 0xe9f4f7, ivory = 0xffefc6
const claret = 0x9d1233, bottle = 0x164631, table = 'salon-table'

function band(r, y, thickness, color, n = 32) {
  return cord(Array.from({ length: n + 1 }, (_, i) => [r * cos(turn * i / n), y, r * sin(turn * i / n)]),
    thickness, color, n, 6)
}

// The same engraved monogram appears on the ice pail and the house label.
// Local +Z is the front. The strokes stand slightly proud of the enamel.
function seal(radius, y, z) {
  const mark = [bead([0, 0, 0], [1, 1, .14], claret, 24), band(.96, 0, .066, gilt).rotateX(PI / 2)]
  const line = points => cord(points.map(([x, h]) => [x, h, .15 - .064 * (x*x + h*h)]), .065, gilt, 13, 6)
  mark.push(box([-.24, 0, .132], [.127, 1.12, .115], gilt),
    line([[-.43, .526], [.08, .526], [.294, .425], [.308, .219], [.164, .065], [-.23, .043]]),
    line([[-.24, .044], [.19, .034], [.361, -.121], [.35, -.386], [.148, -.532], [-.43, -.532]]))
  return join(...mark).scale(radius, radius, radius).translate(0, y, z)
}

// The collar and the tapered pail leave an open well for the bottle.
function surround(r, y, w, h, tilt = 0) {
  return Array.from({length:12},(_,i)=>{
    const a=turn*i/12
    return {at:[r*cos(a),y,-r*sin(a)], box:[w,h,.262*r], rotation:[0,a,tilt]}
  })
}

function cooler(add, metal, ice) {
  const put = place(add, 2.234, 1.204)
  const skin = spun([[.093, .42, shadow], [.111, .42], [.115, .425], [.115, .43, gilt], [.104, .438],
    [.104, .447], [.117, .50], [.13, .561], [.138, .599], [.14, .603], [.141, .609, gilt],
    [.132, .611, gilt], [.129, .604], [.124, .576], [.094, .445], [.092, .439]], steel, 48)
  const trim = [band(.113, .429, .003, gilt), band(.108, .457, .002, shadow), band(.109, .46, .0022, gilt),
    band(.13, .56, .0016, gilt), band(.137, .591, .0026, gilt), seal(.04, .526, .124).rotateY(-1.25)]
  for (let i = 0; i < 44; i++) {
    trim.push(bead([.112, .478, 0], [.003, .015, .003], gilt, 6).rotateZ(-.199).translate(-.091, .032, 0)
      .rotateY(turn * i / 44))
  }
  for (const s of [-1, 1]) {
    trim.push(bead([0, .567, s*.132], [.023, .023, .012], gilt, 12),
      band(.033, 0, .0043, gilt, 24).rotateX(PI / 2).translate(0, .541, s*.145))
  }
  const bucket = put('toast-cooler', 'fitting', 'Monogrammed champagne bucket', table, 1.48, metal,
    compound(join(skin, ...trim), [{at:[0,.43,0], cylinder:[.009,.103]}, ...surround(.116,.524,.004,.086,-.207)]))
  // A perforated false bottom carries the ice, leaving the bottle in the well.
  const shelf = []
  for (let i = 0; i < 12; i++) {
    const a = turn * i / 12
    shelf.push(box([.099, .56, 0], [.05, .006, .053], 0xadc7c9).rotateY(a))
  }
  put('toast-rack', 'fitting', 'Pierced ice collar', bucket, .113, metal,
    compound(join(...shelf),surround(.098,.56,.019,.0028)))
  for (let i = 0; i < 12; i++) {
    const a = turn * (i + .14) / 12, h = .041 + .008 * cos(i * 2.45)
    const cube = spun([[.02, 0], [.028, .005], [.029, h-.006, i % 3 ? 0xb0dce9 : 0x88c5d8],
      [.024, h, 0xffffff]], 0xe9ffff, 4).rotateY(.785 + .17 * sin(i * 4)).translate(.098, .563, 0).rotateY(a)
    put(`toast-ice-${i}`, 'vessel', 'Chipped cube of ice', 'toast-rack', .044, ice, cube)
  }
  return bucket
}

// Open-ended glass between two breaks. Cap the thickness of the wall,
// not the empty bore. The neck, including the torn foil, flies as one.
function wall(profile, sectors) {
  const last = profile.length - 1, span = 36 / sectors
  const section = profile.map(([r, y]) => [r, y, 0])
  return Array.from({length:sectors}, (_, k) => {
    function sample(i, j) {
      const [r, y, color, flute = 0] = profile[j], a = turn * (k*span+i) / 36
      const radius = i % 2 ? r - flute : r
      return [[radius*cos(a), y, -radius*sin(a)], color ?? bottle, (k*span+i)/36, j/last]
    }
    const skin = grid(span, last, sample, sectors === 1)
    const caps = [grid(span, 1, (i,j) => [sample(i, j ? 0 : last)[0], 0xb0e5be])]
    if (sectors > 1) caps.push(face(section, 0xb0e5be).rotateY(turn*k/sectors),
      face(section.slice().reverse(), 0xb0e5be).rotateY(turn*(k+1)/sectors))
    for (const g of caps) g.attributes.outside.array.fill(0)
    return join(skin, ...caps)
  })
}

function magnum(add, bucket) {
  const glass = finish(.126, .17), dark = 0x071a10, gold = 0xffce59
  const foot = [[.052, 0], [.061, .003], [.065, .012]]
  const label = [[.065, .16], [.065, .17, shadow],
    [.0655, .172, gold], [.0655, .177, gold], [.0655, .178, ivory], [.0655, .248, ivory],
    [.0655, .249, gold], [.0655, .253, gold], [.065, .254], [.064, .266]]
  const stem = [[.062, .274], [.059, .285], [.052, .299], [.039, .313], [.029, .328],
    [.028, .33, shadow], [.028, .332, gold], [.027, .336, claret], [.026, .346, claret], [.026, .348, gold],
    [.021, .365, gold], [.02, .399, 0xffdf8c, .0019], [.02, .408, gold], [.018, .411],
    [.018, .431], [.023, .433], [.023, .442], [.021, .447], [.012, .447, dark], [.012, .388, dark],
    [.019, .336, dark], [.032, .31, dark], [.055, .274, dark]]
  const inner = [[.056, .031, dark], [.042, .023, dark]]
  const badge = seal(.029, .213, .066).rotateY(-PI/3)
  const skin = join(spun([...foot, ...label, ...stem, ...inner], bottle, 36), badge)
  const outerRim = [.065, .149], innerRim = [.0555, .149, dark]
  const heel = crystal([...foot, outerRim, innerRim, ...inner], bottle, 36, 4).cuts
  const sides = wall([outerRim, ...label, stem[0], stem.at(-1), innerRim], 4)
  sides[2] = join(sides[2], badge) // engraved quadrant facing (-X,+Z)
  const cuts = [...heel, ...sides, ...wall(stem, 1)]
  for (const [i,g] of cuts.entries()) {
    g.userData.magnum = i < 4 ? 'heel' : i < 8 ? 'wall' : 'neck'
    // Both sides of each ring share the same slanted, chipped break.
    const v = g.attributes.position
    for (let j=0; j<v.count; j++) {
      const y = v.getY(j)
      if (Math.abs(y-.149) > .00001 && Math.abs(y-.274) > .00001) continue
      const a = Math.atan2(v.getZ(j), v.getX(j))
      v.setY(j, y + .0037*cos(a-.7) + .0026*sin(13*a) + .001*cos(7*a))
    }
    g.computeVertexNormals()
  }
  for (const g of [skin, ...cuts]) g.rotateX(-.21).translate(0, .453, .034)
  compound(skin,[[.144,.14,.059],[.365,.08,.02]].map(([d,h,r])=>({
    cylinder:[h,r],at:[0,.453+d*cos(.21),.034-d*sin(.21)],rotation:[-.21,0,0]
  })))
  place(add, 2.234, 1.204)('toast-bottle', 'vessel', 'Bruno’s brut magnum', bucket, 1.92, glass, { geometry:skin, cuts })
}

function flutes(add) {
  const glass = finish(.071, .045, { transparent:true, opacity:.028, depthWrite:false })
  const blue = 0x98c8d4, n = 40
  const stem = [[.042,.42],[.044,.422],[.044,.424,ivory],[.042,.425],[.018,.429,blue,.003],
    [.009,.435],[.0046,.449],[.004,.502],[.005,.511],[.009,.517,steel,.0024],
    [.0105,.521,blue,.003],[.006,.528],[.011,.534,gilt]]
  // Spun gold over the lip itself. The inner contour follows the two
  // pours in sparkling.js; each fifth of the cup takes its own arc of gold.
  const bowl = [stem.at(-1),[.015,.538,blue],[.019,.543],[.026,.555],[.031,.568],
    [.034,.582],[.0368,.597],[.038,.611],[.0377,.628],[.0365,.645],[.0333,.664],
    [.032,.676],[.033,.677,gilt],[.033,.679,gilt],[.032,.68,ivory],[.0304,.68,gilt],
    [.0304,.678,gilt],[.0304,.676],[.0316,.664],[.0348,.645],[.036,.628],[.0362,.611],
    [.035,.597],[.0324,.582],[.029,.568],[.0234,.557],[.014,.545,blue]]
  const profile = [...stem,...bowl.slice(1)]
  for (const [i,x,z] of [[0,2.546,.872],[1,2.5,1.544]]) {
    // Same stations for the intact skin and its breaks. The intact
    // lathe has continuous normals and no doubled cap through the stem.
    let geometry = spun(profile,steel,n)
    const {cuts} = crystal(bowl,steel,n,5)
    if (i) {
      const kiss = bead([0,.676,.0322],[.011,.0038,.0012],0xe72541,12).rotateY(-1.46)
      geometry = join(geometry,kiss)
      cuts[2] = join(cuts[2],kiss)
    }
    place(add,x,z)(`toast-flute-${i}`, 'vessel', i ? 'Lipstick on the rim' : 'Gilded champagne flute',
      table, .153, glass, {geometry,cuts:[spun(stem,steel,n),...cuts]})
  }
}

function opening(add, { brass, paper }) {
  const put = place(add, 1.958, 1.316, .46)
  const cork = spun([[.012, -.026], [.014, -.024], [.014, .004, 0xbc813f], [.021, .008], [.022, .022],
    [.018, .028]], 0xe6b472, 16).rotateZ(PI/2+.157).translate(0,.438,0)
  put('toast-cork', 'board', 'Mushroom cork', table, .011, finish(.83), cork)
  const cage = [band(.024, .422, .0017, gilt, 18), band(.017, .45, .0015, gilt, 18),
    spun([[.017,.45],[.017,.453],[.015,.454]],claret,18),band(.011, .422, .0013, gilt, 12).translate(.029,0,0)]
  for (let i=0; i<4; i++) cage.push(cord([[.024,.423,0],[.022,.441,.002],[.017,.45,0]],.00145,gilt,6).rotateY(i*PI/2))
  put('toast-wire', 'fitting', 'Twisted wire cage', table, .005, brass, join(...cage).translate(.011,0,-.072))
  const foil = grid(16, 9, (i,j)=>{
    const x=i/16, z=j/9, crease=sin(5*x+22*z)+cos(33*x-6*z)
    return [[(x-.5)*.089+.007*crease,.421+.002*(2+crease)+.009*x**3,(.5-z)*.057+.004*cos(i*2.87)],
      j===3||j===4?claret:j===5?ivory:0xffc654]
  })
  put('toast-foil','paper','Torn neck foil',table,.004,finish(.26,.45),foil.translate(-.022,0,.099))
  // One missing bite, a split pistachio centre and the open pleated paper.
  const wrapper=grid(32,4,(i,j)=>{
    const a=turn*i/32, r=[.001,.03,.039,.046,.054][j]+(i%2?.003:0)
    return [[r*cos(a),.421+(j<2?0:.0018*j*(1+sin(a+.4))+(i%2?.004:0)),-r*sin(a)],i%2?ivory:0xe1a670]
  },true)
  const placeSweet=place(add,2.019,.96,.45)
  const liner=placeSweet('toast-wrapper','paper','Unfolded chocolate paper',table,.003,paper,wrapper)
  const piece=[]
  for(let i=0;i<=24;i++){
    const a=turn*(i/30+.1)
    piece.push([.029*cos(a),.422,-.029*sin(a)])
  }
  for(let i=1;i<8;i++)piece.push([.016+.004*cos(i*2.89),.422,.017-i*.00425])
  const top=piece.map(([x,y,z])=>[x*.91,y+.028,z*.91])
  const bark=grid(piece.length,1,(i,j)=>[(j?top:piece)[i%piece.length],i>24?0xb2be66:0x72391e])
  const chocolate=join(bark,face(top,0x66321b,[0,2]),face(piece.reverse(),0x522517,[0,2]),
    ...[0,1,2,3,4,5].map(i=>bead([.012*cos(2.4*i),.45,.012*sin(2.4*i)],[.005,.002,.003],i%2?0xa2bc50:ivory,6)))
  add({key:'toast-praline',type:'carving',label:'Bitten pistachio praline',parent:liner,kind:'bread',mass:.023,
    material:finish(.47),geometry:chocolate.rotateY(.45).translate(2.019,0,.96)})
  for (let i=0;i<3;i++) placeSweet(`toast-crumb-${i}`,'paper','Chocolate crumbs',table,.001,paper,
    bead([.066+.023*sin(i*3.8),.424,-.029-.019*i],[.006,.004,.004],i===1?0x9ca936:0x793c1f,6))
}

export function champagne(add, materials) {
  const bucket=cooler(add,finish(.178,.68),finish(.14,.095,{transparent:true,opacity:.76,depthWrite:false,flatShading:true}))
  magnum(add,bucket)
  flutes(add)
  opening(add,materials)
}
