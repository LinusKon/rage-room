import { Color, Vector3 } from 'three'
import { bead, cord, face, finish, fracture, grid, join, swatch, turn } from './craft.js'
import { Stock, pipe } from './needles.js'
import { lanterns } from './star-lantern.js'

const cream = 0xffebc3, crimson = 0xae1229, forest = 0x125449, gold = 0xf1bf63
const brass = new Color(0xb17939), gilt = new Color(gold), white = new Color(0xffffff)
const dyes = [cream, crimson, forest, 0xda9432]
const stockEdge = new Color(0xe9cd9d)

// Four block prints on one sheet: berries, eight-pointed stars, a gilt
// herringbone and diamonds. Each ring advances its own swatch along the cut.
function blockPrint() {
  return swatch(128, 512, (u, v) => {
    const row = Math.floor(v * 4), y = v * 4 - row - .5
    const x = u - .5, a = Math.abs(x), b = Math.abs(y)
    let rgb = dyes[row]
    if (b > .328 && b < .36) rgb = row === 0 ? crimson : gold
    if (row === 0) {
      if ((a - .255) ** 2 + 5 * (b - .1) ** 2 < .011) rgb = forest
      if (x * x + y * y < .011) rgb = crimson
    } else if (row === 1) {
      const angle = Math.atan2(y, x)
      if (Math.hypot(a, b) < .205 + .081 * Math.cos(8 * angle) || (a - .43) ** 2 + b * b < .0019) rgb = cream
    } else if (row === 2) {
      if (b < .23 && Math.abs((u * 3 - b * 2 + 1) % 1 - .5) < .115) rgb = gold
    } else if (a + b < .25 && a + b > .14 || (a - .405) ** 2 + b * b < .0027) rgb = cream
    return [rgb, .975 + .051 * Math.cos(322 * u + 1729 * v) * Math.sin(213 * u - 897 * v)]
  })
}

// Ring cross sections alternate by a quarter turn about the local tangent.
// The paper wraps *through* its neighbours. Reserve half the strip width at
// each end, so the crossing edges just touch where tension seats the loops.
function strip({ up }, i) {
  const angle = .334 - (i % 2) * Math.PI / 2 + .071 * Math.sin(i * 3.7)
  const front = new Vector3(-1, 0, 0)
  const minor = up.clone().multiplyScalar(Math.cos(angle)).addScaledVector(front, Math.sin(angle))
  const width = front.multiplyScalar(Math.cos(angle)).addScaledVector(up, -Math.sin(angle))
  const half = .0107 + .0008 * Math.sin(i * 1.41), b = .029 + .0013 * Math.cos(i * .84)
  return { minor, width, half, b }
}

function link(frame, i, pitch) {
  const { center, axis } = frame, { minor, width, half, b } = strip(frame, i)
  const a = .5 * pitch / Math.sqrt(1 - (half / b) ** 2)
  const dye = [0, 1, 3, 2, 1, 0, 2, 3][i % 8], repeat = 9 + i % 3
  const skins = [], caps = [], steps = 16, rows = 4
  for (let halfRing = 0; halfRing < 2; halfRing++) {
    const s = new Stock(true), cap = new Stock(true)
    for (let k = 0; k <= steps; k++) {
      const j = halfRing * steps + k
      const seam = k === 0 || k === steps
      const start = s.xyz.length / 3
      const edges = []
      for (let h = 0; h <= rows; h++) {
        const t = h / rows
        const rip = seam ? .061 * Math.sin(17 * h + i + 2 * Math.cos(Math.PI * j / steps)) : 0
        const phi = j * turn / (2 * steps) + rip + .39
        const c = Math.cos(phi), d = Math.sin(phi)
        const radial = axis.clone().multiplyScalar(c / a).addScaledVector(minor, d / b).normalize()
        const mid = center.clone().addScaledVector(axis, a * c).addScaledVector(minor, b * d)
          .addScaledVector(width, half * (2 * t - 1))
        const u = repeat * (phi / turn) + i * .47, v = (dye + .092 + .816 * t) / 4
        const outer = mid.clone().addScaledVector(radial, .00032), inner = mid.addScaledVector(radial, -.00032)
        const f = s.vertex(outer, radial, white, u, v)
        s.vertex(inner, radial.negate(), white, u, v)
        if (k && h) {
          const prev = f - 2 * (rows + 1) - 4
          s.quad(prev - 2, f - 2, f, prev)
          s.quad(prev + 1, f + 1, f - 1, prev - 1)
        }
        if (h === 0 || h === rows) edges.push([outer, inner])
        if (seam) {
          const tangent = axis.clone().multiplyScalar(-a * d).addScaledVector(minor, b * c).normalize()
          if (!k) tangent.negate()
          const e = cap.vertex(outer, tangent, stockEdge, u, v, 0)
          cap.vertex(inner, tangent, stockEdge, u, v, 0)
          if (h) {
            if (k) cap.quad(e - 2, e - 1, e + 1, e)
            else cap.quad(e, e + 1, e - 1, e - 2)
          }
        }
      }
      for (const [side, [outer, inner]] of edges.entries()) {
        const n = width.clone().multiplyScalar(2 * side - 1)
        const v = (dye + .097) / 4
        const f = s.vertex(outer, n, stockEdge, 0, v)
        s.vertex(inner, n, stockEdge, 0, v)
        if (k) {
          const prev = start - 4 + 2 * side
          if (side) s.quad(prev, f, f + 1, prev + 1)
          else s.quad(prev + 1, f + 1, f, prev)
        }
      }
    }
    skins.push(s.geometry()); caps.push([cap.geometry()])
  }
  return fracture(skins, caps)
}

function mount({ center, axis }) {
  const s = new Stock(), hook = center.clone().addScaledVector(axis, .001)
  const at = x => hook.clone().setX(x)
  pipe(s, [2.202, 2.197, 2.193, 2.188].map(at), [.016, .016, .013, .009], 14, [brass, gilt, brass, gilt])
  pipe(s, [at(2.189), at(2.118), at(2.102), at(2.096).add(new Vector3(0, .014, 0))], .0037, 8, gilt)
  return s.geometry()
}

function cockade(frame, i, color, r) {
  // Two short swallowtails under a concertina fan. Each quarter tears off
  // along its pleat, taking the attached ribbons or thread with it.
  const { minor, b } = strip(frame, i), p = frame.center.clone().addScaledVector(minor, -b)
  const x = p.x - .016, z = p.z, y = p.y - r - .045
  const at = (u, v, depth) => [x - depth, y + r * v, z + r * u]
  const cuts = []
  for (let j = 0; j < 4; j++) {
    const pieces = []
    for (let i = j * 8; i < (j + 1) * 8; i++) {
      const profile = [.115, .485, .54, .782, .818, .923, 1]
      pieces.push(grid(1, profile.length - 1, (k, h) => {
        const a = (i + k) * turn / 32, valley = (i + k) % 2
        const q = profile[h] * (valley ? .87 : 1)
        const depth = r * ((valley ? -.08 : .102) * Math.sqrt(q) + .09 * (1 - q))
        const ink = h === 0 || h === 3 || h === 4 || h === 6 ? gold : color
        return [at(Math.sin(a) * q, Math.cos(a) * q, depth), ink]
      }))
    }
    if (j === 0) pieces.push(
      cord([p.toArray(), [p.x - .005, p.y - .026, z + .003], at(.124, .62, .001)], .00145, gold, 6),
      bead(at(0, 0, .009), [.006, .018, .018], gold, 12), bead(at(0, 0, .014), [.004, .011, .011], cream, 10))
    if (j === 1 || j === 2) {
      const side = j === 1 ? 1 : -1, end = j === 1 ? -1.97 : -1.68
      pieces.push(face([[.06, -.33], [.5, -.35], [.91, end], [.57, end + .22], [.38, end - .08]]
        .map(([u, v]) => at(side * u, v, -.009 + .013 * (v + 1) ** 2)), color, [2, 1]))
    }
    cuts.push(join(...pieces))
  }
  return { geometry: join(...cuts), cuts }
}

export function papercraft(add) {
  lanterns(add)
  const metal = finish(.28, .62), printed = finish(.78, .035, { map: blockPrint() }), folded = finish(.69, .12)
  // Circle through the two wall pins and the low point above the frame.
  // Equal arc length, rather than equal z, keeps even the steep end loops taut.
  const span = 2.19, sag = .32, radius = (span * span / 4 + sag * sag) / (2 * sag)
  const theta = Math.asin(span / (2 * radius)), count = 29, pitch = 2 * theta * radius / count
  function frame(i) {
    const t = (2 * i / count - 1) * theta, s = Math.sin(t), c = Math.cos(t)
    return { center: new Vector3(2.121, 2.16 + radius * (1 - c), 2.935 + radius * s),
      axis: new Vector3(0, s, c), up: new Vector3(0, c, -s) }
  }
  const key = i => 'paper-link' + i
  const middle = (count - 1) / 2
  function ring(i, parent) {
    add({ key: key(i), type: 'chain', label: 'Printed paper link', kind: 'paper', parent,
      mass: .0017, material: printed, ...link(frame(i + .5), i, pitch) })
  }
  // The halves hang from opposite pins; only the keystone has two supports.
  for (const end of [0, 1]) {
    const anchor = 'paper-hook' + end, step = end ? -1 : 1, first = end ? count - 1 : 0
    const pin = frame(end * count)
    pin.axis.multiplyScalar(step)
    add({ key: anchor, type: 'anchor', label: 'Brass chain pin', kind: 'metal', parent: end ? 9017 : 9013,
      mass: .035, material: metal, geometry: mount(pin) })
    for (let i = first; i !== middle; i += step) ring(i, i === first ? anchor : key(i - step))
    const i = first + step * 2
    add({ key: 'paper-fan' + end, type: 'rosette', label: 'Pleated paper rosette', kind: 'paper', parent: key(i),
      mass: .009, material: folded, ...cockade(frame(i + .5), i, end ? forest : crimson, end ? .073 : .082) })
  }
  ring(middle, [key(middle - 1), key(middle + 1)])

  // Two copper half-strands above the paper chain, seated on the same pins.
  // The silvered drops break away with their own half, not with a paper link.
  const flex = finish(.47, .45), bulbs = finish(.21, .08, { emissive: 0xffc472, emissiveIntensity: 3.7 })
  for (const end of [0, 1]) {
    const wire = [], lamps = [], lights = []
    for (let i = 0; i <= 24; i++) {
      const u = i / 24, t = end ? 1 - u / 2 : u / 2
      const z = 2.935 + (t - .5) * span, y = 2.48 - .16 * 4 * t * (1 - t)
      wire.push([2.11, y, z])
      if (i % 3 !== 1) continue
      const point = [2.105, y - .022, z]
      lamps.push(bead(point, [.008, .012, .008], cream, 8))
      lights.push({ at: point, size: .112, color: 0xffb561, group: 'sofa' })
    }
    const id = 'paper-flex' + end
    const sockets = lights.map(({ at: [x, y, z] }) => cord([[2.11, y + .022, z], [x, y + .008, z]], .004, gold, 2))
    add({ key: id, type: 'wire', label: 'Copper light strand', kind: 'plastic', parent: 'paper-hook' + end,
      mass: .027, material: flex, geometry: join(cord(wire, .0018, 0xa97445), ...sockets) })
    add({ key: id + '-lights', type: 'bulb', label: 'Drop lights', kind: 'glass', parent: id,
      mass: .041, material: bulbs, geometry: join(...lamps), cuts: lamps, lights })
  }
}
