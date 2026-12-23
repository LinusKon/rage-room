import { bead, box, finish, grid, join, swatch, turn } from './craft.js'
import { place } from './salon-forms.js'
import { surfaces } from './penthouse-surfaces.js'
import { whirlpool } from './spa-tub.js'
import { dressing } from './spa-vanity.js'

export { spaWater } from './spa-tub.js'

const { sin, cos, abs, PI } = Math
const gold = 0xe5a65c, bright = 0xffdb87, patina = 0x774324, jade = 0x123638
const ivory = 0xffefda, ink = 0x071f22
const loose = (...cuts) => ({ geometry: join(...cuts), cuts })

// Malachite breccia. The waxy pale seams follow a second, folded set of faults.
function verde(u, v) {
  const x = turn * u, y = turn * v
  const vein = .24 * sin(3*x + y) + .15 * sin(2*y - 3*x) + .095 * sin(5*x + 7*y)
  const fold = x + 2*y + .83 * cos(x - y + vein) + vein + .03 * sin(27*x - 13*y)
  const cloud = sin(3*fold + 2*x + cos(y)) + .42 * cos(7*fold + y)
  const line = abs(sin(fold + .18 * cloud + .029 * sin(29*y - 5*fold) + .012 * sin(99*x + 45*y)))
  const gold = abs(sin(x - y + .35 * cos(fold) + .21 * vein + .023 * cloud))
  const ore = gold < .011 && cloud < 0
  return [ore ? 0xba996b : line < .022 ? 0x86b4a7 : line < .078 ? 0x428784 : 0x236464,
    .85 + .17 * cloud + .12 * sin(x - y) + .06 * cos(17*x + fold)]
}

// Mitred ribbons in the stone and the pressed plaster. No stacked coplanar
// faces: a single contour works from the back of each slab right to its eye.
function tablet(x, z, width, depth, profile) {
  const half = width / 2, span = depth / 2, pieces = []
  function rim([inset, height], i) {
    return [x + (i === 1 || i === 2 ? 1 : -1) * (half - inset), height,
      z + (i < 2 ? -1 : 1) * (span - inset)]
  }
  const point = (row, i, shade) => {
    const p = rim(row, i)
    return [p, shade, p[0] / 3, p[2] / 3]
  }
  const fill = (row, shade) => grid(1, 1, (s, t) => point(row, s ? t ? 1 : 2 : t ? 0 : 3, shade))
  pieces.push(fill(profile[0], 0x73533d))
  for (let i = 1; i < profile.length; i++) {
    pieces.push(grid(4, 1, (s, t) => point(profile[i - 1 + t], s % 4, profile[i][2])))
  }
  pieces.push(fill(profile.at(-1), profile.at(-1)[3]))
  return join(...pieces)
}

function slabs(add, m) {
  const w = 4.28 / 3, rooms = [[-6.20, -2.93, 3], [-2.81, 2.82, 4]]
  for (const [start, end, n] of rooms) {
    const d = (end - start) / n
    for (let i = 0; i < 3; i++) for (let j = 0; j < n; j++) {
      const x = 4.48 + (i + .5) * w, z = start + (j + .5) * d
      const border = n === 4 ? jade : 0x653a25
      const stone = tablet(x, z, w, d, [[0, -.029], [0, -.003, 0x634834], [.004, 0, 0xe7c799],
        [.028, 0, border], [.036, 0, bright], [.079, 0, border], [.092, 0, gold],
        [.12, 0, ivory], [.126, 0, patina, ivory]])
      add({ key: `ph-floor-wing-${n}-${i}-${j}`, label: 'Gilt marble tile', kind: 'ceramic', type: 'panel',
        parent: 'slab', mass: w * d * 68, geometry: stone, material: m.stone })
    }
  }
  for (const z of [-4.205, -1.545]) {
    add({ key: `ph-floor-wing-sill-${z}`, label: 'Brass saddle', type: 'fitting', kind: 'metal',
      parent: 'slab', mass: 2.5, material: m.brass, geometry: tablet(4.41, z, .14, 1.33,
        [[0, -.029], [0, -.003, patina], [.004, 0, bright], [.022, 0, gold], [.03, 0, patina, jade]]) })
  }
  for (const [start, end, n] of rooms) {
    const d = (end - start) / (n - 1)
    for (let i = 0; i < 3; i++) for (let j = 0; j < n - 1; j++) {
      const x = 4.48 + (i + .5) * w, z = start + (j + .5) * d
      add({ key: `spa-ceiling-${n}-${i}-${j}`, label: 'Pressed plaster rosette', type: 'panel', kind: 'ceramic',
        parent: 'ceiling', mass: w * d * 9, material: m.plaster, geometry: tablet(x, z, w, d,
          [[0, 3.72], [0, 3.68, patina], [.045, 3.68, gold], [.06, 3.686, patina], [.095, 3.686, ivory],
            [.114, 3.68, bright], [.146, 3.68, ivory], [.188, 3.706, 0xc3a686, 0xf9e3c5]]) })
    }
  }
}

// Wall fronts are local +Z. Every bead, pilaster and plinth sits inside the
// same 50 mm cavity, leaving even the narrow wall between the two rooms clear.
function bay(add, m, id, w, bath, high, mirror) {
  const y = high ? 2.39 : 0, h = 3.68 - y
  const sheet = box([0, y + h / 2, -.035], [w, h, .03], bath ? 0xffffff : 0xfae7d3)
  if (mirror) {
    const uv = sheet.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i))
  }
  const rail = (a, b, z, d, color) => box([0, (a + b) / 2, z], [w, b - a, d], color)
  const top = join(rail(3.325, 3.68, -.013, .014, bath ? ink : 0x4c281f),
    rail(3.325, 3.354, -.003, .006, gold), rail(3.39, 3.401, -.004, .004, bright),
    rail(3.55, 3.67, -.003, .006, patina), rail(3.525, 3.55, -.003, .006, gold))
  const beadings = []
  for (const side of [-1, 1]) {
    const a = high ? 2.39 : .175
    beadings.push(box([side * (w / 2 - .018), (a + 3.325) / 2, -.012], [.036, 3.325 - a, .016], patina),
      box([side * (w / 2 - .013), (a + 3.325) / 2, -.002], [.012, 3.325 - a, .004], bright))
  }
  const key = `spa-wall-${id}`
  const strips = [join(...beadings.slice(0, 2)), join(...beadings.slice(2))]
  if (!high) strips.push(join(rail(0, .175, -.013, .014, ink), rail(.022, .03, -.003, .006, patina),
    rail(.132, .158, -.003, .006, gold), rail(.166, .175, -.003, .006, bright)))
  // Cut the pilasters and footing off the sheet at their actual seams.
  // Sample a single pale vein for the inlay instead of stretching the grain.
  for (const piece of strips) piece.attributes.uv.array.fill(bath ? .5 : .32)
  add(key, bath ? 'panel' : 'board', bath ? 'Verde marble' : 'Walnut panelling', 'wall',
    w * h * (bath ? 51 : 15), bath ? m.verde : m.wood, loose(sheet, ...strips))
  add(`${key}-crown`, 'fitting', 'Gilt cornice', key, 1.65, m.brass, top)
}

function passage(add, m, c, bath) {
  const put = place(add, 4.41, c)
  for (const s of [-1, 1]) {
    const trim = [box([0, 1.18, s * .674], [.14, 2.36, .018], patina)]
    for (const side of [-1, 1]) {
      const x = side * .08
      trim.push(box([x, 1.18, s * .71], [.02, 2.36, .09], bath ? jade : 0x553023),
        box([x, 2.332, s * .71], [.034, .056, .09], gold), box([x, .072, s * .71], [.034, .144, .09], gold))
      for (const dz of [.679, .702, .732]) trim.push(box([x + .013 * side, 1.224, s * dz],
        [.006, 2.16, .009], dz === .702 ? bright : gold))
    }
    put(`spa-jamb-${c}-${s}`, 'fitting', 'Reeded door jamb', 'wall', 6.2, m.brass, join(...trim))
  }
  const header = [box([0, 2.375, 0], [.14, .03, 1.33], patina)]
  for (const s of [-1, 1]) header.push(join(box([s * .08, 2.436, 0], [.02, .152, 1.51], bath ? jade : 0x553023),
    box([s * .094, 2.38, 0], [.008, .025, 1.51], gold), box([s * .094, 2.48, 0], [.008, .009, 1.51], bright),
    box([s * .094, 2.509, 0], [.008, .016, 1.51], gold), bead([s * .095, 2.434, 0], [.022, .066, .095], gold, 16)))
  put(`spa-header-${c}`, 'fitting', 'Overdoor', 'wall', 5.1, m.brass, loose(...header))
}

function walls(add, m) {
  for (const [start, end, door, n, bath] of [[-6.2, -2.93, -4.205, 2, false], [-2.81, 2.82, -1.545, 4, true]]) {
    const name = bath ? 'bath' : 'salon'
    const west = [start, door - .665, door + .665, ...(bath ? [.97] : []), end]
    for (let i = 1; i < west.length; i++) {
      const a = west[i - 1], b = west[i]
      bay(place(add, 4.48, (a + b) / 2, PI / 2), m, `${name}-w${i}`, b - a, bath, i === 2, i % 2)
    }
    passage(add, m, door, bath)
    const d = (end - start) / n
    for (let i = 0; i < n; i++) bay(place(add, 8.76, start + (i + .5) * d, -PI / 2), m,
      `${name}-e${i}`, d, bath, false, i % 2)
    for (let i = 0; i < 3; i++) for (const s of [0, 1]) {
      bay(place(add, 4.48 + (i + .5) * 4.28 / 3, s ? end : start, PI * s), m,
        `${name}-${s ? 's' : 'n'}${i}`, 4.28 / 3, bath, false, i % 2)
    }
  }
}

export function spa(add) {
  const m = surfaces()
  m.verde = finish(.23, .09, { map: swatch(384, 384, (u, v) =>
    abs(u - .5) < .003 && abs(v - .5) < .003 ? [0xffffff, 1] : verde(u, v)) })
  m.enamel = finish(.15, .06)
  m.terry = finish(.88, 0, { map: swatch(128, 128, (u, v) => [0xffffff, .91 + .08 * sin(u * 1451 + cos(v * 982))]) })
  const kit = { m, gold, bright, patina, ivory, ink, jade, loose }
  slabs(add, m)
  walls(add, m)
  whirlpool(add, kit)
  dressing(add, kit)
}
