import { bead, box, cord, face, finish, grid, join, turn } from './craft.js'
import { crystal, place, spun } from './salon-forms.js'

const { cos, sin, PI } = Math
const silver = 0xf2f6fa, steel = 0x738594, gold = 0xffcf74, bronze = 0xac622a
const ivory = 0xfff1d3, jade = 0x114647, wine = 0x941836
const bar = 'suite-bar-stone', coffee = 'suite-coffee-counter'

// Model from the actual stone surfaces. Children use the returned, prefixed
// key; the two demitasses are already in the kitchen set.
function counter(add, height) {
  function mount(part) {
    if (part.type === 'produce' || part.type === 'carving') part.kind = 'bread'
    part.geometry.translate(0, height, 0)
    part.cuts?.forEach(g => g.translate(0, height, 0))
    add(part)
  }
  return (x, z, angle) => {
    const put = place(mount, x, z, angle)
    return (id, ...args) => put(`aperitivo-${id}`, ...args)
  }
}

// Open at both ends, unlike a turned cup. Used for the strainer, bezels
// and the gilt edge of the cocktail glass.
function sleeve(profile, color, sides = 32) {
  return grid(sides, profile.length, (i, j) => {
    const [radius, y, tint = color, flute = 0] = profile[j % profile.length], a = turn * i / sides
    const r = radius - flute * (1 - cos(i * PI / 2)) / 2
    return [[r * cos(a), y, -r * sin(a)], flute && i % 4 === 2 ? 0x95a9b5 : tint]
  }, true)
}

function cobbler(at, { metal }) {
  const put = at(.804, -5.828)
  const tin = put('shaker', 'fitting', 'Reeded silver cocktail shaker', bar, .39, metal,
    join(spun([[.038, 0, steel], [.042, .003], [.042, .008, gold], [.04, .011, bronze]], silver, 32),
      sleeve([[.04, .011], [.04, .014], [.042, .018], [.043, .026, silver, .003],
        [.057, .147, silver, .004], [.058, .155], [.058, .158, steel], [.059, .16, gold],
        [.059, .165, gold], [.058, .167, steel], [.058, .171], [.059, .173], [.059, .188],
        [.057, .19, steel], [.055, .19], [.051, .154, steel], [.036, .018, steel], [.035, .011, steel]], silver, 96)))
  const strainer = [sleeve([[.058, .19], [.06, .193], [.06, .2], [.059, .202, gold],
    [.057, .204, bronze], [.057, .207], [.054, .216], [.046, .226], [.032, .234],
    [.025, .236, steel], [.025, .24, gold], [.023, .242], [.023, .255], [.021, .257],
    [.016, .257], [.016, .254, steel], [.02, .254], [.02, .235], [.05, .213], [.055, .19]], silver),
    spun([[.007, .254], [.007, .257]], silver, 16)]
  // Real drainage slots through the neck, left exposed by the loose cap.
  for (let i = 0; i < 12; i++) strainer.push(box([.0115, .2555, 0], [.01, .003, .0024], silver).rotateY(turn * i / 12))
  put('strainer', 'fitting', 'Slotted cobbler strainer', tin, .12, metal, join(...strainer))
  at(.903, -5.717)('cap', 'fitting', 'Inverted shaker cap', bar, .047, metal,
    spun([[.02, 0], [.025, .004], [.026, .013, gold], [.027, .015, bronze], [.027, .035, gold],
      [.028, .037], [.028, .043], [.025, .043, gold], [.024, .008, bronze]], silver))
  at(.634, -5.774)('jigger', 'fitting', 'Double measure', bar, .072, metal,
    join(sleeve([[.029, 0], [.03, .004], [.027, .006, bronze], [.012, .043], [.013, .046, jade],
      [.014, .048, jade], [.014, .053, jade], [.012, .055], [.011, .059, bronze], [.034, .124],
      [.036, .126], [.036, .129], [.033, .129], [.031, .125, bronze], [.009, .06, bronze],
      [.009, .043, bronze], [.026, 0]], gold), spun([[.009, .048], [.009, .054]], bronze, 16)))
}

function spoon(long) {
  const length = long ? .239 : .098
  const bowl = spun([[.004, 0], [.011, .003], [.016, .008], [.015, .009], [.01, .004],
    [.004, .0015, long ? gold : 0x763724]], long ? silver : gold, 18).scale(1.51, 1, 1)
  const handle = cord([[.021, .008, 0], [.033, .009, 0], [length * .61, .006, 0],
    [length, long ? .009 : .004, 0]], .0026, long ? silver : gold, 10, 7)
  if (!long) return join(bowl, handle, bead([length, .004, 0], [.016, .004, .006], gold, 12))
  const twist = cord(Array.from({ length: 97 }, (_, i) => {
    const a = turn * i / 8
    return [.039 + .182 * i / 96, .0075 + .0028 * cos(a), .0028 * sin(a)]
  }), .00125, gold, 96, 4)
  return join(bowl, handle, twist, bead([length, .009, 0], [.014, .009, .009], wine, 12),
    bead([length + .014, .009, 0], [.004, .004, .004], gold))
}

// Interrupted tide line left on the linen by a wet foot. The napkin itself
// has a folded edge and two woven stripes, not a floating stain decal.
function linen(w, d, base, stripe, x, z, radius, stain) {
  const parts = [box([0, .002, 0], [w, .004, d], base),
    box([.002, .005, .002], [w - .008, .002, d - .006], base)]
  for (const k of [.01, .017]) parts.push(box([0, .0062, d / 2 - k], [w - .014, .0004, k === .01 ? .004 : .0018], stripe))
  parts.push(grid(36, 2, (i, j) => {
    const a = .86 + i * .156, r = radius + .001 * sin(a * 4) + (j - 1) * (.002 + .0007 * cos(a * 3))
    return [[x + r * cos(a), j === 1 ? .0066 : .0061, z + r * sin(a)], j === 1 ? stain : base]
  }))
  for (const [dx, dz, r] of [[.007, .004, .004], [.012, -.008, .002], [.018, .001, .0015]]) {
    parts.push(bead([x + radius + dx, .006, z + dz + .015], [r, .0007, r * .85], stain))
  }
  return join(...parts)
}

// A white pith annulus separates the rind and individual triangular sacs.
function bloodOrange(half, slotted = false) {
  const h = half ? .042 : .009, rind = 0xff7417
  const parts = []
  if (slotted) {
    // Seat the notch on the lip, allowing for the bowl's inward taper.
    const outline = [[-.003, .015], [.0045, .015]]
    const a = Math.asin(.0045 / .043), b = Math.asin(.003 / .043)
    for (let i = 0; i <= 32; i++) {
      const t = a + (turn - a - b) * i / 32
      outline.push([.043 * sin(t), .043 * cos(t)])
    }
    const edge = (i, y) => {
      const [x, z] = outline[i % outline.length]
      return [x, y, z]
    }
    parts.push(face(outline.map((_, i) => edge(i, h)), ivory, [0, 2]),
      face(outline.map((_, i) => edge(i, 0)).reverse(), ivory, [0, 2]),
      grid(outline.length, 2, (i, j) => [edge(i, h * j / 2), i < 2 ? ivory : rind], true))
  } else {
    const skin = half ? [[.012, 0], [.028, .008], [.039, .022], [.043, .036]] : [[.041, 0, ivory], [.043, .001]]
    parts.push(spun([...skin, [.043, h - .001], [.042, h], [.039, h, ivory], [.035, h, ivory]], rind, 32))
  }
  for (let k = 0; k < 10; k++) {
    const tint = [0xff4e19, 0xd42015, 0xff781d, 0xed3313][k % 4]
    parts.push(grid(6, 4, (i, j) => {
      const a = (k + .53 + i * .156) * turn / 10
      const r = [.0045, .013, .027, .034, .037][j] + .0008 * cos(k * 5 + i)
      let x = r * cos(a)
      if (slotted && r * sin(a) > .01) x = x > 0 ? Math.max(.0045, x) : Math.min(-.003, x)
      const color = [0xffc465, tint, i % 2 ? tint : 0xff871d, 0xff8e21, 0xffc465][j]
      return [[x, h + (j === 2 ? .0017 : .00035), r * sin(a)], color]
    }))
  }
  return join(...parts)
}

function aperitif(at, { metal, food, linenMat, enamel }) {
  const put = at(1.092, -5.733, -.11)
  const cloth = put('napkin', 'fabric', 'Wine stained cocktail linen', bar, .028, linenMat,
    linen(.273, .226, 0xffdfad, wine, -.087, .045, .037, wine))
  const stem = put('stem', 'fitting', 'Gilt malachite stem', cloth, .125, metal,
    spun([[.049, .006, bronze], [.052, .009], [.051, .012], [.046, .013, jade], [.023, .015, jade],
      [.011, .019], [.009, .023], [.007, .028, jade], [.005, .085, jade], [.007, .096],
      [.013, .1, bronze], [.014, .107, gold, .004], [.01, .112], [.015, .116], [.016, .12]], gold))
  const glass = finish(.075, .039, { transparent: true, opacity: .037, depthWrite: false })
  const bowl = put('coupe', 'vessel', 'Gilt crystal cocktail coupe', stem, .119, glass,
    crystal([[.014, .12], [.029, .125], [.049, .138, 0x86adb5, .003], [.065, .155, silver, .002],
      [.073, .175], [.074, .201], [.071, .201], [.07, .176], [.061, .157], [.044, .141],
      [.029, .132], [.014, .128]], 0xe4fcff, 32, 8))
  const rim = put('rim', 'fitting', 'Gold lip', bowl, .006, metal,
    sleeve([[.074, .201], [.0748, .2015], [.074, .202], [.071, .202], [.0707, .2015], [.071, .201]], gold))
  const spritz = [spun([[.014, .128], [.028, .132], [.043, .141], [.06, .157], [.064, .166, 0xff6223],
    [.062, .165, 0xff9131], [.058, .165, 0xcf1716]], 0x9e0018, 32)]
  for (let i = 0; i < 18; i++) {
    const a = .42 + i * .104, r = .056 + .004 * sin(i * 5), size = .0009 + .00045 * (i % 4)
    spritz.push(bead([r * cos(a), .165, r * sin(a)], [size, size * .68, size], 0xffae58, 6))
  }
  put('spritz', 'vessel', 'Blood orange aperitif', bowl, .118, enamel, join(...spritz))
  put('wheel', 'produce', 'Blood orange garnish', rim, .027, food,
    bloodOrange(false, true).rotateX(PI / 2).translate(-.0725, .217, 0).rotateY(.55))
  const pick = [cord([[-.091, .204, -.022], [.094, .204, -.022]], .00231, gold, 2, 6),
    bead([.094, .204, -.022], [.009, .009, .009], gold, 10)]
  for (const x of [.007, .034]) pick.push(bead([x, .204, -.022], [.0134, .014, .0134], 0xb3001d, 14),
    cord([[x, .216, -.022], [x + .002, .23, -.019], [x + .014, .24, -.021]], .0013, bronze, 6))
  put('cherries', 'produce', 'Two brandied cherries on a pick', rim, .023, enamel, join(...pick))
}

function garnish(at, { metal, wood, food }) {
  const put = at(1.473, -5.803, .16)
  const inlay = []
  for (const side of [-1, 1]) for (const x of [.153, .16]) {
    inlay.push(box([side * x, .0173, 0], [.003, .0006, .237], 0xffc67d))
  }
  const board = put('board', 'board', 'Inlaid citrus board', bar, .89, wood,
    join(box([0, .0085, 0], [.367, .017, .242], 0x914522), ...inlay))
  put('orange', 'produce', 'Cut blood orange', board, .136, food, bloodOrange(true).translate(-.083, .017, -.037))
  put('slice', 'produce', 'Spare garnish wheel', board, .028, food, bloodOrange(false).translate(.014, .017, -.025))
  const peel = grid(36, 3, (i, j) => {
    const a = i * .308, r = .009 + .0007 * i + .0015 * sin(3 * a) + (j === 1 ? .001 : 0)
    return [[.099 + r * cos(a), .017 + .005 * j + .00024 * (36 - i), -.025 - r * sin(a)],
      j === 3 ? ivory : 0xff8114]
  })
  put('peel', 'produce', 'Orange zest curl', board, .006, food, peel)
  const blade = [[-.15, .008], [-.084, -.012], [.027, -.013], [.027, .012], [-.116, .013]]
  const knife = [face(blade.map(([x, z]) => [x, .024, z]), silver, [0, 2]),
    face(blade.map(([x, z]) => [x, .022, z]).reverse(), steel, [0, 2]),
    grid(blade.length, 1, (i, j) => {
      const [x, z] = blade[i % blade.length]
      return [[x, .022 + .002 * j, z], silver]
    }, true), box([.085, .023, 0], [.121, .012, .024], jade), box([.03, .023, 0], [.012, .012, .026], gold)]
  for (const x of [.054, .117]) knife.push(bead([x, .029, 0], [.003, .001, .003], gold))
  put('knife', 'fitting', 'Riveted paring knife', board, .108, metal, join(...knife).rotateY(-.106).translate(0, 0, .067))
}

// Chocolate-dipped almond cantucci: flat baked bottoms and a domed,
// irregular crown. The four slices stand on their cut ends inside the tin.
function biscuit(h, seed) {
  const crust = 0xc5732c, crumb = 0xffbf67, chocolate = 0x482021
  const section = [[-.024, -.011], [.024, -.011], [.025, -.006], [.021, .003], [.014, .009],
    [0, .012], [-.014, .009], [-.021, .004], [-.025, -.004]]
  const edge = (i, j) => {
    const [x, z] = section[i % section.length], d = sin(11 * (i % section.length) + seed + j * 5)
    return [x + d * .001, [0, h * .61, h * .75 + .005 * d, h * .77 + .005 * d, h - .003, h][j],
      z + .0009 * d]
  }
  const parts = [grid(section.length, 5, (i, j) => [edge(i, j), j > 2 ? chocolate : i < 2 ? crumb : crust], true),
    face(section.map((_, i) => edge(i, 0)), crumb, [0, 2]),
    face(section.map((_, i) => edge(i, 5)).reverse(), chocolate, [0, 2])]
  for (let i = 0; i < 5; i++) parts.push(bead([.014 * sin(seed + 4 * i), (.09 + .137 * i) * h, -.011],
    [.004, .006, .0019], i === 3 ? 0x833723 : ivory, 7))
  for (let i = 0; i < 15; i++) {
    const x = .019 * cos(i * 15 + seed), y = h * (.35 + .32 * sin(i * 7 + seed))
    parts.push(bead([x, y, -.011], [.0015, .0011, .001], i % 2 ? 0xc66f2e : 0xffe7a8, 5))
  }
  return join(...parts)
}

function cantucci(at, { metal, food }) {
  const put = at(-.406, 8.461, .21)
  const sides = [spun([[.09, 0, bronze], [.094, .004, gold], [.094, .009, gold], [.092, .011],
    [.092, .021], [.092, .023, gold], [.092, .025], [.092, .097], [.092, .1, gold], [.092, .103],
    [.092, .114], [.094, .116, gold], [.094, .12, gold], [.089, .12, gold], [.089, .007, bronze]], jade, 40)]
  for (let i = 0; i < 16; i++) {
    const angle = turn * i / 16
    sides.push(grid(2, 1, (u, v) => [[u === 1 ? .094 : .092, .061 + (v ? 1 : -1) * (u === 1 ? .029 : .001),
      (u - 1) * .012], u === 2 ? bronze : gold]).rotateY(angle))
  }
  const tin = put('tin', 'fitting', 'Open enamel biscuit tin', coffee, .286, metal, join(...sides))
  const biscuits = [[-.032, .029, .157, -.16], [.031, .036, .179, .2], [-.019, -.008, .146, .07], [.02, -.046, .165, -.37]]
  biscuits.forEach(([x, z, h, a], i) => put(`cantuccio-${i}`, 'carving', 'Chocolate almond cantuccio', tin, .039, food,
    biscuit(h, i).rotateY(a).translate(x, .007, z)))
  const lid = [spun([[.094, 0, bronze], [.096, .003, gold], [.096, .016], [.095, .019, gold],
    [.089, .022, gold], [.086, .022], [.081, .02], [.076, .021, gold], [.073, .021]], jade, 40)]
  for (let i = 0; i < 12; i++) lid.push(bead([.035, .021, 0], [.029, .003, .006], gold).rotateY(i * turn / 12))
  lid.push(bead([0, .021, 0], [.018, .006, .018], wine, 14))
  at(-.177, 8.498)('tin-lid', 'fitting', 'Embossed star tin lid', coffee, .087, metal, join(...lid))
}

function espresso(at, materials) {
  const { enamel, food, linenMat, metal } = materials
  cantucci(at, materials)
  // The demitasses have a 10 mm base and a sloping inner wall; one has
  // only the dregs left, the other still has a broken raft of crema.
  for (let i = 0; i < 2; i++) {
    const h = i ? .056 : .027, r = i ? .0347 : .0289
    const brew = [spun([[.022, .019], [.028, .027], [r, h, 0x763112], [r - .002, h + .0004, 0xd4873e],
      [r - .005, h + .0003, 0x3c140a]], 0x341305)]
    if (i) for (let n = 0; n < 7; n++) brew.push(bead([.017 * sin(3 * n), h + .0004, .02 * cos(n)],
      [.004, .0007, .0027], 0xd58c4f))
    at(-.398 + .194 * i, 8.191 + .11 * i)(`espresso-${i}`, 'vessel', 'Last sip of espresso', `suite-demi${i}`,
      i ? .065 : .018, enamel, join(...brew))
  }
  const put = at(-.768, 8.108, -.09)
  const mat = put('linen', 'fabric', 'Coffee stained serviette', coffee, .022, linenMat,
    linen(.361, .19, ivory, jade, .054, -.007, .032, 0x7b381f))
  put('spoon', 'fitting', 'Used demitasse spoon', mat, .022, metal,
    spoon(false).rotateY(.31).translate(-.031, .006, -.042))
  put('heel', 'carving', 'Last bite of biscotti', mat, .011, food,
    biscuit(.058, 5).rotateX(PI / 2).rotateY(-.4).translate(-.098, .01845, -.029))
  const crumbs = []
  for (let i = 0; i < 8; i++) {
    const r = .0016 + .0009 * (i % 4)
    crumbs.push(bead([-.042 + .022 * cos(5 * i), .006 + r, .02 + .019 * sin(3 * i)], [r, r, r * 1.21],
      i % 3 ? 0xcf7a28 : 0x592b1b, 6))
  }
  put('crumbs', 'carving', 'Almond crumbs', mat, .002, food, { geometry: join(...crumbs), cuts: crumbs })
}

export function afterHours(add) {
  const materials = { metal: finish(.22, .63), enamel: finish(.16, .07), wood: finish(.35),
    linenMat: finish(.85), food: finish(.49) }
  const at = counter(add, .937)
  cobbler(at, materials)
  at(.56, -5.669, -.184)('stirrer', 'fitting', 'Twist stem bar spoon', bar, .042, materials.metal, spoon(true))
  aperitif(at, materials)
  garnish(at, materials)
  espresso(counter(add, .94), materials)
}
