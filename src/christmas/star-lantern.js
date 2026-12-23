import { Color, ShapeUtils, Vector2, Vector3 } from 'three'
import { finish, fracture, swatch, turn } from './craft.js'
import { Stock, pipe } from './needles.js'

const papers = [0xc31b2c, 0xe69d3b, 0xffebc9].map(c => new Color(c))
const names = ['Scarlet', 'Marigold', 'Ivory']
const gilt = new Color(0xffd687), bronze = new Color(0xa9672f), linen = new Color(0xf3dec1)

// Transmitted light, not a decal of punched holes. All of the windows are in
// the paper mesh. The bottom band lights the vellum lining behind the holes;
// the others are the lit and shaded halves of each colour of folded stock.
function paper() {
  const tones = [0xc22312, 0xec871e, 0xffc574, 0xffdf9b]
  const emissiveMap = swatch(256, 512, (u, v) => {
    const row = Math.floor(v * 8), t = v * 8 - row
    const fibre = .023 * Math.sin(725 * u + 519 * v) * Math.cos(3045 * u - 277 * v)
    const radius = Math.max(0, (u - .06) / .88)
    if (row >= 6) return [tones[3], 1.08 - .24 * radius + fibre]
    const gain = (.91 - .61 * radius ** 1.7) * (row % 2 ? .68 : 1)
    return [tones[row >> 1], gain * (1.08 - .25 * t) + fibre]
  })
  return finish(.82, 0, { emissive: 0xffffff, emissiveMap, emissiveIntensity: 2.65 })
}

// Die coordinates: the base of the fold is (0,0)..(0,1), the point (1,.5).
// Stamp once and reuse the exact same tessellation on every repeated facet.
function punch(inner, side) {
  const edge = [new Vector2(0, 0), new Vector2(1, .5)]
  if (inner) {
    // This is the glue seam between cones. Its two sides have opposite
    // offsets in die coordinates, but meet on one jagged line in 3D.
    // Keep the first tenth straight alongside the narrow hub perforation.
    const teeth = [0, .032, -.015, -.026, .044, -.031, -.006, .037, -.021]
    teeth.forEach((tooth, i) => {
      const t = (i + 1) / (teeth.length + 1)
      edge.push(new Vector2(1 - t, .5 + .5 * t + side * tooth))
    })
  }
  edge.push(new Vector2(0, 1))
  const holes = []
  function stamp(x, y, w, h, n, notch = 1, tilt = 0) {
    holes.push(Array.from({ length: n }, (_, k) => {
      const a = turn * k / n, r = k % 2 ? notch : 1, dx = w * Math.cos(a) * r
      return new Vector2(x + dx, y + h * Math.sin(a) * r + tilt * dx)
    }))
  }
  if (inner) {
    stamp(.37, .45, .285, .146, 8, .48)
    stamp(.126, .71, .061, .094, 6)
    stamp(.116, .229, .046, .068, 6)
    stamp(.741, .487, .034, .039, 6)
  } else {
    // A Nordic star, a pair of leaves and two diminishing lancets framed
    // by parallel rows of pin pricks. Leave a narrow web at the cutting edge.
    stamp(.192, .5, .134, .256, 16, .486)
    for (const s of [-1, 1]) {
      stamp(.109, .5 + s * .257, .063, .054, 8, .77, -.34 * s)
      for (let i = 0; i < 10; i++) {
        const u = .045 + i * .079, r = i % 2 ? .012 : .017
        stamp(u, .5 + s * (.437 - .5 * u + .004 * Math.sin(i * .735)), r, r * 1.62, 6)
      }
    }
    stamp(.45, .5, .103, .157, 8, .58)
    stamp(.668, .5, .074, .068, 4)
    stamp(.835, .5, .03, .039, 6)
  }
  const triangles = ShapeUtils.triangulateShape(edge, holes)
  return { pts: edge.concat(...holes), edge: edge.length, triangles }
}

function lantern(center, radius, count, yaw, dye, dies) {
  const skins = [], caps = [], step = turn / count, normal = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
  const ridge = .402, valley = ridge * Math.cos(step / 2)
  const station = (a, r, depth) => center.clone().addScaledVector(normal, radius * depth)
    .addScaledVector(new Vector3(Math.sin(a) * Math.sin(yaw), Math.cos(a), Math.sin(a) * Math.cos(yaw)), radius * r)
  const tint = papers[dye], lining = new Color(0xffe5b8)
  for (let i = 0; i < count; i++) {
    const s = new Stock(true), cap = new Stock(true), angle = step * (i + .5)
    const tip = station(angle, 1, 0)
    for (const face of [-1, 1]) {
      const peak = station(angle, ridge, .275 * face), hub = station(0, 0, .337 * face)
      for (const side of [-1, 1]) {
        const notch = station(angle + step * side / 2, valley, 0)
        for (const inner of [true, false]) {
          const { pts, triangles, edge } = inner ? dies[side] : dies.ray
          const end = inner ? hub : tip, across = notch.clone().sub(peak), along = end.clone().sub(peak)
          const n = along.clone().cross(across).normalize(), flip = n.dot(normal) * face < 0
          if (flip) n.negate()
          const dark = (side === face) !== inner
          const row = 2 * dye + Number(dark), ink = tint.clone().multiplyScalar(dark ? .66 : 1)
          const start = s.xyz.length / 3, perimeter = []
          for (let j = 0; j < pts.length; j++) {
            const { x: u, y } = pts[j], v = y - u / 2
            const p = peak.clone().addScaledVector(along, u).addScaledVector(across, v)
            if (inner && j > 1 && j < edge - 1) {
              // The two adjacent peaks project onto the same valley radius.
              // Remove only the depth component of the transverse tear.
              p.addScaledVector(normal, (u + v - 1) * radius * .275 * face)
            }
            const r = ridge + ((inner ? 0 : 1) - ridge) * u + (valley - ridge) * v
            s.vertex(p, n, ink, .06 + .88 * r, (row + .16 + .68 * v) / 8)
            if (j < edge) perimeter.push(p)
          }
          for (const [a, b, c] of triangles) s.indices.push(start + a, start + (flip ? c : b), start + (flip ? b : c))

          // A second, continuous skin set a few mm inside casts a thin lip
          // around the perforations, even when viewed almost edge-on.
          const base = s.xyz.length / 3, inset = perimeter.map(p => p.clone().lerp(center, .038))
          for (const p of inset) s.vertex(p, n, lining, .06 + .88 * p.distanceTo(center) / radius, .88)
          for (let k = 1; k < edge - 1; k++) {
            s.indices.push(base, base + (flip ? k + 1 : k), base + (flip ? k : k + 1))
            if (!inner) continue
            const a = perimeter[k], b = perimeter[k + 1]
            const cutNormal = b.clone().sub(a).cross(inset[k].clone().sub(a)).normalize()
            const v = cap.vertex(a, cutNormal, linen, 0, 0, 0)
            cap.vertex(b, cutNormal, linen, 1, 0, 0)
            cap.vertex(inset[k + 1], cutNormal, linen, 1, 1, 0)
            cap.vertex(inset[k], cutNormal, linen, 0, 1, 0)
            cap.quad(v, v + 1, v + 2, v + 3)
          }
        }
      }
    }
    skins.push(s.geometry()); caps.push([cap.geometry()])
  }
  return { ...fracture(skins, caps), light: station(0, 0, .34).toArray(), socket: station(0, valley, 0) }
}

function pendant(socket, top) {
  const s = new Stock(), at = y => new Vector3(socket.x, y, socket.z)
  const foot = socket.y
  pipe(s, [.001, -.004, -.007, -.012, -.018, -.027].map(d => at(top + d)),
    [.016, .016, .013, .013, .006, .004], 12, [bronze, gilt, bronze, gilt, bronze, gilt])
  pipe(s, [at(foot + .023), at((foot + top - .033) / 2).add(new Vector3(.002, 0, -.001)), at(top - .023)], .00172, 7, linen)
  pipe(s, [-.009, 0, .004, .007, .017, .019, .026].map(y => at(foot + y)),
    [.006, .011, .011, .007, .007, .005, .004], 12, [bronze, gilt, bronze, gilt, bronze, gilt, bronze])
  return s.geometry()
}

export function lanterns(add) {
  const dies = { ray: punch(false), 1: punch(true, 1), '-1': punch(true, -1) }
  const stock = paper(), hardware = finish(.39, .43)
  function hang(room, parent, z, y, radius, dye, count, yaw, x = -2.178, top = 2.678) {
    const key = `lantern-${room}-${names[dye]}`, center = new Vector3(x, y, z)
    const { light, socket, geometry, cuts } = lantern(center, radius, count, yaw, dye, dies)
    add({ type: 'pendantCord', key: key + '-cord', label: 'Braided pendant cord', kind: 'fabric', parent,
      material: hardware, geometry: pendant(socket, top), mass: .021 })
    add({ type: 'lantern', key, label: names[dye] + ' paper star', kind: 'paper', parent: key + '-cord',
      geometry, cuts, mass: .019 + .53 * radius ** 2, material: stock,
      lights: [{ at: light, color: 0xffba67, size: .86 * radius, group: room + 'Stars' }] })
  }
  // Top valleys seat the sockets. Keep the tips inboard of the bedroom
  // curtains and clear the lower half of each pane for the snow prints.
  hang('bedroom', 797, -3.035, 2.102, .153, 0, 7, .12)
  hang('bedroom', 797, -2.568, 1.858, .225, 2, 9, -.036)
  hang('bedroom', 797, -2.112, 2.216, .13, 1, 7, -.16)
  hang('kitchen', 9703, 6.353, 2.18, .143, 2, 7, .16)
  hang('kitchen', 9703, 6.878, 1.954, .247, 0, 7, -.072)
  hang('kitchen', 9703, 7.401, 2.238, .126, 1, 9, -.19)
  // Opposite garland0-lamp4, underneath the existing swag, cord behind it.
  hang('lounge', 9709, 3.493, 1.834, .173, 2, 7, -.107)
  // Over the carving block the socket reaches the ceiling, not the cornice.
  hang('supper', 9319, 5.402, 2.117, .208, 2, 9, 1.146, -1.002, 2.74)
}
