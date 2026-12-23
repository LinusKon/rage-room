import { face, finish, fracture, grid, join } from './craft.js'
import { wovenWool } from './salon-life-loom.js'

const { abs, cos, min, round, sin } = Math
const width = 3, length = 3.6, top = .012, back = .0015
const seeds = [
  [.26,.42], [.92,.29], [1.66,.39], [2.41,.19], [2.8,.57],
  [.51,1.07], [1.29,.89], [2.04,1.04], [2.67,1.28],
  [.24,1.81], [.87,1.56], [1.66,1.74], [2.25,1.84], [2.81,2.07],
  [.58,2.43], [1.38,2.18], [1.89,2.56], [2.52,2.69],
  [.17,3.19], [.92,3.12], [1.49,3.39], [2.12,3.16], [2.85,3.35],
]

// Clip to nearest seed, snapping the shared endpoints before adding fuzz.
function cell([x, z]) {
  let points = [[0, 0], [0, length], [width, length], [width, 0]]
  for (const [u, v] of seeds) {
    const dx = u - x, dz = v - z, midpoint = .5 * (dx * (x + u) + dz * (z + v))
    const result = []
    let [a, b] = points.at(-1), d = a * dx + b * dz - midpoint
    for (const p of points) {
      const e = p[0] * dx + p[1] * dz - midpoint
      if ((e > 0) !== (d > 0)) {
        const t = d / (d - e)
        result.push([a + t * (p[0] - a), b + t * (p[1] - b)])
      }
      if (e <= 0) result.push(p)
      a = p[0]; b = p[1]; d = e
    }
    points = result
  }
  return points.map(point => point.map(n => round(n * 1e6) / 1e6))
}

function seam(a, b, bound) {
  // Both cells sample in canonical order so even a single fibre mates.
  const reverse = a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])
  const [p, q] = reverse ? [b, a] : [a, b]
  const dx = q[0] - p[0], dz = q[1] - p[1], span = Math.hypot(dx, dz)
  const tassels = bound && p[1] === q[1]
  const n = Math.max(1, round(span / (bound ? tassels ? .014 : .024 : .018)))
  const line = [p]
  for (let i = 1; i < n; i++) {
    const phase = 52 * p[0] + 73 * p[1]
    const t = (i + (bound ? 0 : .29 * sin(phase + i * 2.1))) / n
    const f = bound ? 0 : min(.023 / span, t * .18, (1 - t) * .18) *
      (.63 * cos(phase + i * .41) + .52 * sin(phase + 2.48 * i) + .41 * cos(phase - 1.55 * i))
    line.push([p[0] + dx * t - dz * f, p[1] + dz * t + dx * f])
  }
  line.push(q)
  return reverse ? line.reverse() : line
}

// A little slack in the selvedges; leave the top planar so no interpolation
// seam reveals the subsurface cuts in raking light.
function point([x, z], y, out = 0) {
  return [.15 + x + .003 * sin(15 * z) + .0015 * cos(39 * z) + (x === width ? out : x === 0 ? -out : 0),
    y, z - .71 + .003 * sin(17 * x) + .0016 * cos(41 * x) + (z === length ? out : z === 0 ? -out : 0)]
}
const uv = ([x, , z]) => [(2 + (x - .15) / width * 1068) / 1088, .002 + (z + .71) / length * .996]
const yarn = (p, tint) => [p, tint, .992, .5]

function binding(line) {
  const hems = [[back, 0, 0x632632], [.002, .006, 0x8c3031], [.007, .009, 0xc99553],
    [.012, .007, 0x8b2933], [.014, .004, 0xe5ae63], [top, 0, 0x622339]]
  return grid(line.length - 1, hems.length - 1, (i, j) => {
    const [y, out, tint] = hems[j]
    const nap = j > 0 && j < 5 ? .0009 * sin(i * 2.73) : 0
    return yarn(point(line[i], y + nap, out + nap), i % 4 === 0 && j === 2 ? 0xffe4ac : tint)
  })
}

// One knot per warp group; the divided tails curl, fan apart and shorten
// unevenly at the ends of the carpet. Keep them attached to their own cut.
function fringe(line) {
  const n = line.length - 1, side = line[0][1] ? 1 : -1
  const parts = []
  for (let i = 0; i < n; i++) {
    const a = line[i], b = line[i + 1], x = (a[0] + b[0]) / 2, f = 149 * x
    const origin = point([x, a[1]], 0), reach = .075 + .009 * sin(f) + .011 * sin(f * 5.2)
    const curl = .012 * sin(11 * x) + .007 * cos(f * .3), size = abs(a[0] - b[0])
    parts.push(grid(4, 5, (u, v) => {
      const t = [0, .11, .21, .31, .61, 1][v], w = (u - 2) * size * [.19, .26, .145, .18, .242, .298][v]
      const ridge = u === 2 ? .0038 : u % 2 ? .0012 : 0
      const dx = curl * t + .003 * sin(t * 5 + f) * t
      const y = [.007, .01, .007, .004, .0023, .0012][v] + ridge * (1 - t * .64)
      const z = origin[2] + side * (.006 + t * reach + (v === 5 ? .008 * sin(f + u * 2) : 0))
      const color = v === 2 ? 0xb68a58 : u === 2 ? 0xffedc2 : u % 2 ? 0xe4c79a : 0x9d774d
      return yarn([origin[0] - side * w + dx, y, z], color)
    }))
  }
  return join(...parts)
}

export function aubusson(add) {
  const skins = [], caps = [], borders = []
  for (const seed of seeds) {
    const outline = cell(seed), contour = [], exposed = [], hidden = []
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i], b = outline[(i + 1) % outline.length]
      const end = a[1] === b[1] && (a[1] === 0 || a[1] === length)
      const bound = end || (a[0] === b[0] && (a[0] === 0 || a[0] === width))
      const line = seam(a, b, bound)
      for (let j = 0; j < line.length - 1; j++) contour.push(line[j])
      if (bound) exposed.push(binding(line))
      else hidden.push(grid(line.length - 1, 2, (u, v) => yarn(point(line[u], [back, .005, top][v]),
        v === 0 ? 0x89513b : v === 1 ? 0xeabf80 : u % 2 ? 0x9f4140 : 0xe2ab6c)))
      if (end) exposed.push(fringe(line))
    }
    const surface = contour.map(p => point(p, top)), coords = surface.map(uv)
    // Put the pile contour first so feet can use its exact jagged edge
    // without intersecting the hem and thousands of tassel triangles.
    borders.push(surface.length)
    exposed.unshift(face(surface, 0xffffff, [0, 2], coords),
      face(contour.map(p => point(p, back)).reverse(), 0x9b7154, [0, 2], coords.reverse()))
    skins.push(join(...exposed))
    caps.push(hidden)
  }
  const rug = fracture(skins, caps)
  rug.cuts.forEach((cut, i) => { cut.userData.border = borders[i] })
  add({ key: 'salon-rug', label: 'Winter garden · knotted wool', type: 'rug', kind: 'fabric',
    parent: 'slab', mass: 32, material: finish(.93, 0, { map: wovenWool() }), ...rug })
}
