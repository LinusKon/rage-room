import { bead, box, cord, face, finish, grid, join, swatch, turn } from './craft.js'
import { crystal, place, spun } from './salon-forms.js'
import { aubusson } from './salon-life-rug.js'

const { cos, sin, PI } = Math
const gold = 0xfcd285, bronze = 0xa4693c, silver = 0xedefef, cream = 0xffedc6
const ink = 0x191625, teal = 0x17605c, oxblood = 0x9a2434
const sides = [-1, 1]
const separate = parts => ({ geometry: join(...parts), cuts: parts })

// Rounded plan, with a narrow rolled bevel catching the light at both arrises.
function casework(x, y, z, w, h, d, radius, color, repeat = 1) {
  const bevel = Math.min(h * .24, radius * .4, .004)
  const profile = [[0, -bevel], [bevel, 0], [h - bevel, 0], [h, -bevel]]
  function point(i, j) {
    const q = Math.floor(i % 24 / 6), a = (q + i % 6 / 5) * PI / 2
    const [dy, dr] = profile[j]
    return [x + (q === 0 || q === 3 ? 1 : -1) * (w / 2 - radius) + (radius + dr) * cos(a), y + dy,
      z + (q < 2 ? -1 : 1) * (d / 2 - radius) - (radius + dr) * sin(a)]
  }
  function cap(j) {
    const points = Array.from({ length: 24 }, (_, i) => point(j ? i : (24 - i) % 24, j))
    return face(points, color, [0, 2], points.map(p => [p[0] * repeat, p[2] * repeat]))
  }
  return join(cap(0), grid(24, 3, (i, j) => {
    const p = point(i, j)
    return [p, color, (p[0] + p[2]) * 1.3 * repeat, p[1] * 1.8 * repeat]
  }, true), cap(3))
}

function cabinet(put, { wood, metal, cloth, enamel }) {
  const feet = []
  for (const x of sides) for (const z of sides) {
    const id = `${x}-${z}`
    const rake = g => g.rotateZ(x * .084).rotateX(-z * .072).translate(x * .277, .002, z * .16)
    const foot = put(`salon-ferrule-${id}`, 'fitting', 'Spun brass ferrule', 'slab', .23, metal,
      rake(spun([[.012, 0, bronze], [.016, .004], [.018, .065], [.019, .069]], gold, 16)))
    feet.push(put(`salon-splay-${id}`, 'board', 'Splayed teak leg', foot, .71, wood,
      rake(spun([[.017, .066], [.018, .075], [.026, .409], [.031, .422], [.03, .451]], 0xb46233, 16))))
  }
  const shelf = put('salon-shelf', 'board', 'Album shelf', feet, 2.6, wood,
    casework(0, .134, 0, .573, .029, .374, .026, 0xa85530))
  const console = put('salon-radiogram', 'board', 'Holiday radiogram', feet, 10.4, wood, separate([
    casework(0, .425, 0, .633, .026, .401, .042, 0x63301f),
    casework(0, .451, 0, .653, .176, .41, .039, 0xb36539),
    casework(0, .627, 0, .659, .032, .418, .038, 0x864530),
  ]))
  const frame = []
  for (let i = 0; i < 17; i++) {
    const x = -.255 + .022 * i
    frame.push(cord([[x, .466, .209], [x, .539, .216], [x, .609, .209]], .00165, gold, 6))
  }
  const speaker = put('salon-grille', 'fabric', 'Basketweave loudspeaker', console, .32, cloth,
    casework(-.079, .205, -.538, .402, .005, .145, .02, 0xfcd8a6, 11).rotateX(PI / 2))
  put('salon-reeds', 'fitting', 'Speaker reeds', speaker, .28, metal, join(...frame))
  const dial = [casework(.207, .205, -.538, .147, .009, .145, .019, teal).rotateX(PI / 2)]
  for (let i = 0; i < 23; i++) dial.push(box([.151 + i * .0051, .578, .2146],
    [.001, i % 5 ? .011 : .021, .001], cream))
  dial.push(box([.214, .576, .2154], [.0025, .031, .001], 0xff6941),
    bead([.207, .549, .215], [.0045, .0045, .003], 0xff9b49))
  put('salon-dial', 'panel', 'Enamel radio dial', console, .16, enamel, join(...dial))
  for (const s of sides) put(`salon-knob${s}`, 'fitting', 'Knurled tuning wheel', console, .09, metal,
    spun([[.025, .214], [.027, .218, bronze], [.027, .235, gold, .002], [.025, .237], [.019, .239, bronze],
      [.017, .24]], gold, 48).rotateX(PI / 2).translate(.207 + s * .033, .509, 0))
  return { shelf, console }
}

function records(put, shelf, { paper, shellac }) {
  // One jacket is half-pulled from the stack. The inner sleeve, record and
  // illustrated outer cover come away independently when the shelf lets go.
  let base = shelf
  for (let i = 0; i < 5; i++) {
    const y = .163 + i * .009, tint = [oxblood, cream, teal, ink, 0xe3a345][i]
    const cover = [box([0, y + .0045, 0], [.316, .009, .317], tint),
      box([0, y + .0045, .159], [.305, .004, .001], i % 2 ? gold : ink)]
    for (let k = 0; k < 7; k++) cover.push(box([-.123 + k * .007, y + .0045, .16], [.004, .003, .001], cream))
    base = put(`salon-sleeve-${i}`, 'paper', 'LP jacket', base, .18, paper,
      join(...cover).rotateY(.094 * sin(i * 3.5)).translate(-.028, 0, .006 * i))
  }
  const record = put('salon-bside', 'vessel', 'Spare shellac pressing', base, .21, shellac,
    crystal([[.147, .208], [.149, .209], [.148, .211], [.06, .211, 0x383848],
      [.047, .2112, oxblood], [.032, .2113, cream]], ink, 48, 6))
  const jacket = [box([0, .2135, 0], [.306, .004, .312], teal)]
  for (let j = 0; j < 9; j++) {
    const a = -1.35 + j * .33
    jacket.push(box([0, .2159, 0], [.243, .0007, .006 + .002 * j], j % 2 ? gold : cream).rotateY(a))
  }
  jacket.push(spun([[.067, .2163], [.066, .217], [.05, .2171, 0xe34c35], [.02, .2172, gold]], oxblood, 36))
  put('salon-album', 'paper', 'Sunburst album cover', record, .092, paper,
    join(...jacket).rotateY(.12).translate(-.05, 0, -.006))
}

function lid(put, base, { wood, metal, cloth }) {
  const mount = g => g.rotateX(-.145).translate(0, .658, -.184)
  const hinges = []
  for (const s of sides) hinges.push(spun([[.009, -.032], [.011, -.03], [.011, .03], [.009, .032]], gold, 16)
    .rotateZ(PI / 2).translate(.214 * s, .66, -.182))
  const hinge = put('salon-hinge', 'fitting', 'Piano hinges', base, .37, metal, separate(hinges))
  const lid = put('salon-cover', 'board', 'Bentwood dust cover', hinge, 1.64, wood,
    mount(casework(0, -.024, -.196, .643, .031, .387, .033, 0xb36134).rotateX(PI / 2)))
  const liner = put('salon-lining', 'fabric', 'Crimson felt liner', lid, .23, cloth,
    mount(casework(0, .007, -.196, .599, .011, .343, .025, oxblood, 18).rotateX(PI / 2)))
  const star = []
  for (const sign of sides) {
    star.push(cord([[-.258, .196 + sign * .132, .019], [-.145, .196 + sign * .134, .019],
      [0, .196 + sign * .147, .019], [.145, .196 + sign * .134, .019], [.258, .196 + sign * .132, .019]], .0014, gold, 20))
  }
  for (let i = 0; i < 32; i++) {
    const a = turn * i / 32, r = i % 2 ? .069 : i % 4 ? .091 : .122
    const t = .239 + .012 * cos(a * 8)
    star.push(bead([t * cos(a), .196 + .105 * sin(a), .019], [.003, .003, .0019], gold, 6))
    const dx = cos(a), dy = sin(a)
    star.push(face([[.034 * dx - .007 * dy, .196 + .034 * dy + .007 * dx, .019],
      [.034 * dx + .007 * dy, .196 + .034 * dy - .007 * dx, .019],
      [r * dx * (1 + .87 * dx ** 2), .196 + r * dy, .019]], i % 2 ? bronze : gold))
  }
  star.push(spun([[.043, .018], [.041, .022], [.032, .024, bronze], [.029, .026, gold],
    [.018, .031, cream]], gold, 36).rotateX(PI / 2).translate(0, .196, 0))
  put('salon-burst', 'fitting', 'Gilt starburst appliqué', liner, .092, metal, mount(join(...star)))
}

function platter(put, base, { metal, shellac, enamel }) {
  const spindle = -.086, center = g => g.translate(spindle, 0, .013)
  const top = [casework(0, .659, .012, .595, .013, .347, .039, 0xeac9a0)]
  for (const x of [.141, .217]) {
    for (let i = -4; i <= 4; i++) {
      const a = i * .49
      top.push(box([0, .6723, -.031], [.0014, .0005, i % 2 ? .003 : .007], bronze)
        .rotateY(a).translate(x, 0, .117))
    }
  }
  top.push(casework(.217, .6721, -.009, .066, .001, .023, .003, teal))
  for (let i = 0; i < 3; i++) top.push(box([.201 + .016 * i, .6733, -.009], [.009, .0005, .002], cream))
  const deck = put('salon-deck', 'panel', 'Cream enamel deck', base, 1.11, enamel, join(...top))
  put('salon-trim', 'fitting', 'Cabinet fillet', base, .14, metal,
    casework(0, .624, 0, .655, .005, .412, .038, gold))
  const hardware = []
  for (const x of sides) for (const z of sides) {
    hardware.push(spun([[.005, .672], [.004, .674]], silver, 12).translate(.269 * x, 0, .012 + .15 * z),
      box([0, .6742, 0], [.006, .0005, .001], ink).rotateY(x + .3 * z).translate(.269 * x, 0, .012 + .15 * z))
  }
  put('salon-bolts', 'fitting', 'Deck fasteners', deck, .04, metal, separate(hardware))
  const rim = put('salon-platter', 'fitting', 'Stroboscopic turntable', deck, .87, metal,
    center(spun([[.128, .672, bronze], [.152, .676], [.153, .68], [.153, .686, silver, .0018],
      [.153, .688], [.15, .69, ink], [.149, .694, ink]], silver, 96)))
  const grooves = [[.148, .694], [.15, .695], [.15, .697], [.147, .6974, ink]]
  for (let i = 0; i < 22; i++) {
    const r = .145 - i * .004
    grooves.push([r, .6971, i % 4 === 3 ? ink : 0x3c3c4b], [r - .002, .6974, 0x161627])
  }
  grooves.push([.054, .6973, ink], [.051, .6975, gold], [.049, .6976, oxblood],
    [.043, .6977, oxblood], [.042, .6977, cream], [.041, .6977, oxblood], [.02, .6977, oxblood], [.018, .6977, gold])
  const disc = crystal(grooves, ink, 64, 8)
  center(disc.geometry)
  disc.cuts.forEach(center)
  put('salon-record', 'vessel', 'Midnight · shellac pressing', rim, .22, shellac, disc)
  put('salon-spindle', 'fitting', 'Polished spindle', rim, .043, metal,
    center(spun([[.004, .694], [.004, .711], [.003, .714]], silver, 14)))
  const pedestal = put('salon-pivot', 'fitting', 'Gimballed arm base', deck, .32, metal,
    spun([[.042, .672], [.045, .676], [.044, .684, bronze], [.03, .687], [.027, .71],
      [.027, .716, bronze], [.019, .721], [.015, .757], [.012, .761]], gold, 32).translate(.147, 0, -.09))
  const arm = put('salon-arm', 'fitting', 'Swan neck tonearm', pedestal, .164, metal,
    join(cord([[.187, .741, -.134], [.147, .741, -.09], [.079, .741, -.013],
      [.064, .739, .033], [.041, .735, .063], [.019, .734, .074]], .008, silver, 24, 10),
    spun([[.018, -.024], [.02, -.019], [.02, .016, bronze], [.019, .018]], gold)
      .rotateX(PI / 2).rotateY(-.74).translate(.18, .741, -.127),
    cord([[.025, .734, .074], [.039, .74, .095], [.057, .749, .105]], .0024, gold, 8)))
  put('salon-stylus', 'panel', 'Ruby pickup', arm, .027, enamel,
    join(casework(0, .718, 0, .048, .018, .026, .006, oxblood),
      box([0, .713, 0], [.018, .011, .018], ink), cord([[.005, .712, 0], [-.004, .698, 0]], .0012, silver, 2))
      .rotateY(.42).translate(.017, 0, .074))
  const knobs = []
  for (const x of [.141, .217]) knobs.push(join(spun([[.025, .672], [.025, .676, bronze], [.019, .679],
    [.018, .696, gold, .001], [.017, .698]], gold, 24),
    box([0, .6983, -.011], [.002, .0006, .011], ink)).rotateY(x > .2 ? .98 : -.49).translate(x, 0, .117))
  put('salon-transport', 'fitting', 'Speed and cue', deck, .12, metal, separate(knobs))
}

export function salonLife(add) {
  aubusson(add)
  const put = place(add, 3.161, 3.31, -.31)
  const wood = finish(.32, .051, { map: swatch(256, 128, (u, v) => {
    const grain = v * turn * 8 + 1.7 * sin(turn * u + .72 * cos(turn * v)) + sin(turn * (3 * u - v))
    const pore = sin(5 * grain + 3 * sin(turn * (2 * u - 3 * v))) * sin(turn * (8 * u + 7 * v))
    return [0xffeacf, .89 + .108 * sin(grain) + .08 * sin(3 * grain + 2 * sin(turn * (u + v))) + .09 * pore]
  }) })
  const cloth = finish(.82, .03, { map: swatch(96, 96, (u, v) => {
    const a = cos(turn * 31 * u), b = sin(turn * 27 * v)
    return [0xfff2e2, .89 + .13 * a + .09 * b - .16 * a * b + .085 * sin(turn * (13 * u - 18 * v))]
  }) })
  const materials = { wood, cloth, paper: finish(.74), metal: finish(.248, .68),
    shellac: finish(.19, .21), enamel: finish(.24, .13) }
  const { shelf, console } = cabinet(put, materials)
  records(put, shelf, materials)
  lid(put, console, materials)
  platter(put, console, materials)
}
