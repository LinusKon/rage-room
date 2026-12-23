import { Vector3 } from 'three'
import { createRng } from '../util/rng.js'
import { bead, box, cord, face, grid, join, turn } from './craft.js'

const bronze = 0x694125, honey = 0xc38538, gold = 0xffcd70, edge = 0xffe3a1
const centre = 5.61, height = 2.305

// Facing the door from the salon, positive Z is the reader's right.
function numeral() {
  const strokes = [], r = .014
  const path = (...pairs) => {
    const points = pairs.map(([u, v]) => [4.245, height + v, centre + u])
    strokes.push(cord(points, r, 0xffe49d, points.length * 4, 8))
    for (const p of [points[0], points.at(-1)]) strokes.push(bead(p, [r, r, r], 0xffedd1))
  }
  path([-.17, .111], [-.044, .111])
  path([-.17, .111], [-.182, .005])
  path([-.182, .005], [-.135, .028], [-.077, .022], [-.048, -.007], [-.04, -.04],
    [-.055, -.083], [-.091, -.107], [-.14, -.107], [-.184, -.075])
  path([.031, -.111], [.031, .111])
  path([.031, .111], [.116, .111], [.156, .098], [.17, .063], [.16, .031], [.12, .008], [.031, .008])
  path([.12, .008], [.164, -.005], [.185, -.045], [.168, -.092], [.122, -.111], [.031, -.111])
  return join(...strokes)
}

function cartouche() {
  const g = []
  let prev
  for (const [x, w, h, tint] of [[4.308, .36, .198, bronze], [4.292, .36, .198, honey],
    [4.286, .35, .188, edge], [4.282, .333, .171, bronze], [4.273, .327, .165, gold], [4.259, .321, .159, edge]]) {
    const d = .074
    const next = [[-w, -h + d], [-w, h - d], [-w + d, h], [w - d, h], [w, h - d],
      [w, -h + d], [w - d, -h], [-w + d, -h]].map(([u, v]) => [x, height + v, centre + u])
    if (prev) {
      for (let i = 0; i < 8; i++) g.push(grid(1, 1, (u, v) => [(v ? next : prev)[(i + u) % 8], tint]))
    } else g.push(face(next, bronze, [2, 1]))
    prev = next
  }
  g.push(face(prev.reverse(), 0x17322e, [2, 1]))
  for (const s of [-1, 1]) {
    g.push(box([0, 0, 0], [.012, .04, .04], gold).rotateX(.7854).translate(4.253, height, centre + .256 * s))
    for (let k = -2; k <= 2; k++) {
      const w = .286 - .039 * Math.abs(k)
      g.push(box([4.299, height + .047 * k, centre + s * (.353 + w / 2)], [.028, .024, w], k % 2 ? honey : gold))
    }
  }
  return join(...g)
}

function bow() {
  const parts = []
  for (const side of [-1, 1]) {
    // Each end doubles back on itself into the gathered centre, with a
    // different camber on the return fold and a woven gold selvedge.
    parts.push(grid(24, 12, (i, j) => {
      const t = i * turn / 24, v = j / 12 - .5, k = Math.sin(t / 2)
      const fold = Math.cos(v * 9.42 + t * .5)
      return [[4.076 - .068 * Math.sin(t) - .012 * fold,
        2.714 + .056 * k + v * (.065 + .135 * k) + .005 * side, centre + side * (.012 + .183 * k - .024 * fold * k)],
        j === 0 || j === 12 ? gold : i > 12 ? 0x811330 : 0xd01b31]
    }))
    parts.push(grid(20, 12, (i, j) => {
      const t = i / 20, v = j / 12 - .5, notch = t ** 7 * Math.abs(v) * .074
      return [[4.09 - .024 * Math.sin(t * 8) + .018 * Math.sin(7 * v + t * 4),
        2.707 - t * (.168 + .038 * side) - notch, centre + side * (.021 + .144 * t + v * (.052 + .071 * t))],
        j === 0 || j === 12 ? edge : 0xbf1731]
    }))
  }
  parts.push(bead([4.047, 2.716, centre], [.05, .057, .057], 0xa41125, 16))
  return join(...parts)
}

function swag({ add, m, fit }, lintel) {
  const rng = createRng(5179), pine = [], fruit = [], wire = [], bulbs = [], lights = []
  const branch = t => [4.186, 2.73 + .236 * t * t, centre + t * .594]
  const hooks = []
  for (const s of [-1, 1]) {
    const [, y, z] = branch(s)
    hooks.push(fit(`hook-${s}`, 'Wreath hook', lintel, join(box([4.302, y, z], [.076, .148, .058], honey),
      cord([[4.275, y, z], [4.21, y - .042, z], [4.157, y - .046, z], [4.142, y, z]], .013, gold)), .3))
  }
  pine.push(cord([-1, -.5, 0, .5, 1].map(branch), .031, 0x403922))
  const colors = [0x15452c, 0x236041, 0x437047, 0x234b2c, 0x578358]
  for (let i = 0; i < 85; i++) {
    const t = i / 42 - 1, a = i * 2.4, base = new Vector3(...branch(t))
    const axis = new Vector3(Math.cos(a), Math.sin(a), (t > 0 ? -1 : 1) * (.7 + rng())).normalize()
    const side = new Vector3(-axis.y, axis.x, 0).normalize()
    const scale = .124 + .043 * rng()
    // Serrated, paired sprays, with twilight blue on the tips. The stem,
    // barbs and exposed terminal needles all stay on the same woody twig.
    pine.push(grid(12, 2, (k, j) => {
      const u = k / 12, spread = (.032 - .024 * u) * (k % 2 ? .34 : 1)
      const p = base.clone().addScaledVector(axis, scale * (u - (j === 1 ? .1 : 0)))
        .addScaledVector(side, (j - 1) * spread)
      p.x -= j === 1 ? .006 : 0
      return [p.toArray(), j === 1 ? 0x173621 : colors[(i + k) % colors.length]]
    }))
    for (const s of [-1, 1]) for (let k = 0; k < 9; k++) {
      const p = base.clone().addScaledVector(axis, k * .011)
      const q = p.clone().addScaledVector(axis, .041 + rng() * .021).addScaledVector(side, s * (.016 + rng() * .022))
      q.x -= rng() * .017
      pine.push(face([p.toArray(), q.toArray(), p.addScaledVector(axis, .007).toArray()], colors[i % colors.length],
        Math.abs(axis.x) > Math.abs(axis.y) ? [1, 2] : [0, 2]))
    }
  }
  for (let i = 0; i < 10; i++) {
    const t = i / 4.5 - 1, [x, y, z] = branch(t)
    fruit.push(bead([x - .078, y + .021 * Math.sin(19 * t), z], [.035, .035, .035], i % 3 ? 0xc61624 : gold, 12))
    for (let j = -1; j < 2; j++) fruit.push(bead([x - .091, y + .055 + j * .014, z + .046 + j ** 2 * .018],
      [.012, .012, .012], j ? 0xf23227 : 0x8e081e))
  }
  for (let i = 0; i <= 24; i++) {
    const t = i / 12 - 1, [, y, z] = branch(t), at = [4.087, y - .063 * Math.cos(17 * t), z]
    wire.push(at)
    bulbs.push(bead(at, [.011, .013, .011], 0xfff2cc))
    if (i % 4 === 2) lights.push({ at, size: .047, color: 0xffdb9b, group: 'phGate' })
  }
  const parent = 'ph-garland'
  add({ key: parent, type: 'festoon', kind: 'wood', label: 'Balsam garland', parent: hooks,
    geometry: join(...pine), material: m.leaf, mass: 1.95 })
  add({ key: 'ph-bow', type: 'fabric', kind: 'fabric', label: 'Crimson silk bow', parent,
    geometry: bow(), material: m.satin, mass: .14 })
  add({ key: 'ph-berries', type: 'festoon', kind: 'plastic', label: 'Lacquered berries', parent,
    geometry: join(...fruit), material: m.satin, mass: .23 })
  add({ key: 'ph-fairies', type: 'lamp', kind: 'glass', label: 'Fairy lights', parent,
    geometry: join(...bulbs, cord(wire, .0016, 0x83673f, 72, 4)), material: m.lamp, mass: .17, lights })
}

export function gate(api) {
  const { add, board, fit, m } = api
  for (const side of [-1, 1]) {
    const z = centre + side * .575
    const jamb = board(`jamb-${side}`, 'Entry jamb', 'wall', box([4.365, 1.84, z], [.05, 3.68, .17], 0xf0ddc9))
    const layers = [box([4.324, 1.01, z], [.032, 2.02, .17], bronze),
      box([4.302, .106, z], [.037, .212, .17], honey), box([4.296, .22, z], [.048, .016, .17], edge)]
    for (let j = -3; j <= 3; j++) layers.push(box([0, 0, 0], [.014, 1.71, .014], j % 2 ? honey : gold)
      .rotateY(.7854).translate(4.305, 1.077, z + .023 * j))
    for (let j = 0; j < 3; j++) layers.push(box([4.299, 1.945 + .03 * j, z],
      [.037 + j * .01, .03, .17], j === 1 ? bronze : gold))
    fit(`flutes-${side}`, 'Gilt door casing', jamb, join(...layers))
  }
  const lintel = board('lintel', 'Entry overdoor', 'wall', box([4.365, 2.85, centre], [.05, 1.66, .98], 0xffe4c7))
  const fascia = fit('fascia', 'Enamelled overdoor', lintel, join(box([4.324, height, centre], [.032, .57, 1.32], 0x412325),
    ...[-1, 1].flatMap(s => [box([4.296, height + s * .264, centre], [.026, .042, 1.32], gold),
      box([4.295, height + s * .224, centre], [.027, .009, 1.32], honey)])))
  const sign = fit('cartouche', 'Penthouse cartouche', fascia, cartouche(), 2.5)
  add({ key: 'ph-5B', type: 'lamp', kind: 'glass', label: 'Room 5B', parent: sign, geometry: numeral(),
    material: m.lamp, mass: .53, lights: [{ at: [4.218, height, centre], size: .094, color: 0xffdb9b, group: 'phGate' }] })
  swag(api, lintel)
}
