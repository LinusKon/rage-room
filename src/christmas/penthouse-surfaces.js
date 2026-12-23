import { createRng } from '../util/rng.js'
import { face, finish, grid, join, swatch, turn } from './craft.js'

const random = createRng(4952)
const knots = Float32Array.from({ length: 256 * 256 }, () => random() - .5)
const ease = t => t * t * (3 - 2 * t)
const mix = (a, b, t) => a + (b - a) * t

// Tiled value noise for the hand-cut stone and the walnut veneer.
function noise(u, v, w, h = w) {
  const x = u * w, y = v * h, i = Math.floor(x), j = Math.floor(y)
  const a = i & (w - 1), b = (i + 1) & (w - 1)
  const c = (j & (h - 1)) << 8, d = ((j + 1) & (h - 1)) << 8
  const t = ease(x - i)
  return mix(mix(knots[c + a], knots[c + b], t), mix(knots[d + a], knots[d + b], t), ease(y - j))
}

// Warm breccia: large oblique beds of translucent stone split by darker
// mineral deposits. The quartz stitches take a slightly different path
// through the same fractures. All fields wrap, including the diagonal.
function breccia(u, v) {
  const bed = noise(u, v, 4), cloud = noise(u, v, 8), grit = noise(u, v, 256)
  const chip = noise(u, v, 32) + .36 * noise(u, v, 64) + .18 * noise(u, v, 128)
  const warp = .25 * bed + .073 * cloud + .032 * noise(u, v, 16) + .014 * chip
  const x = u + v + warp, y = v + .23 * bed
  const fault = noise(x, y, 4, 2) + .106 * cloud + .045 * chip + .012 * grit
  const ribbon = noise(x, y, 16, 4), crack = Math.abs(fault)
  const branch = Math.abs(fault + .27 * ribbon + .042 * chip)
  const cross = Math.abs(noise(u + warp, v, 8, 4) + .31 * fault + .046 * chip)
  const main = Math.max(0, 1 - 79 * crack), split = Math.max(0, 1 - 76 * branch)
  const pool = Math.max(0, 1 - 5 * crack), threads = Math.max(0, 1 - 60 * cross)
  const ore = .79 + noise(v, u, 4)
  const mineral = ore * (.25 * main + .21 * split + .127 * pool ** 2 + .106 * threads)
  const calcite = Math.max(0, 1 - 72 * Math.abs(fault + .029 + .054 * chip))
  const haze = bed + .5 * cloud + .16 * chip + .395 * ribbon
  const color = mineral > .245 ? 0xd1b9a2 : pool > .52 ? 0xf7f5f1 : 0xfffcf8
  return [color, .919 + .14 * haze + .019 * grit + .153 * calcite - mineral]
}

// The log is sliced lengthwise rather than painted with straight stripes.
// Only stain and broad arches belong on this print. The open vessels
// come from the walnut scan in stock.js, not stretched dots on the UVs.
function veneer(u, v, tint = 0xbb7950) {
  const curl = noise(u, v, 4, 2), ribbon = noise(u, v, 16, 4)
  const x = u + .058 * curl + .008 * ribbon + .0019 * noise(u, v, 64, 32)
  const heart = Math.sin(turn * (x - .27)), rise = .54 + .39 * Math.cos(turn * v + 1.7 * curl)
  const cut = Math.sqrt(.13 + heart * heart + rise * rise)
  const ring = 13 * cut + .74 * curl + .15 * noise(x, v, 64, 4)
  const band = ring - Math.floor(ring)
  const late = Math.max(0, 1 - 6 * Math.abs(band - .76))
  const ripple = Math.sin(24 * cut + 4 * ribbon)
  return [tint, .849 + .196 * curl + .115 * ribbon + .043 * ripple + .056 * band - .096 * late]
}

const walnut = (u, v) => veneer(u, v, 0xffecdf)
export const furnitureWood = () => finish(.319, .048, { map: swatch(192, 192, walnut) })

// A low-contrast damask. Each repeat is a scallop of alternating satin
// ribs. Half-drop the next course so the tips nest into the arches.
function damask(u, v) {
  const row = Math.floor(2 * v), a = u + row * .5, x = a - Math.floor(a) - .5
  const y = 2 * v - row, arc = y - .42 * Math.cos(Math.PI * x)
  const dx = arc < 0 ? x - .5 * Math.sign(x) : x
  const dy = arc < 0 ? y + 1 : y
  const rays = Math.cos(32 * Math.atan2(dx, dy + .07))
  const rim = Math.max(0, 1 - 43 * Math.abs(arc))
  const slub = .089 * noise(u, v, 128, 4) + .079 * noise(u, v, 8, 128)
  return [0xffffff, .886 + .065 * rays + .115 * rim + .058 * noise(u, v, 8, 2) + slub]
}

export function velvetPile(u, v) {
  const sweep = noise(u, v, 8, 4), tuft = noise(u + .066 * sweep, v, 32, 16)
  const nap = noise(u, v, 128, 256) + .68 * noise(u, v, 256, 64)
  return [0xffffff, .883 + .158 * sweep + .105 * tuft + .19 * nap]
}

// Penthouse and spa are printed consecutively in the same fitout worker.
// Share these swatches and material identities across both sets of panels.
let printed
export function surfaces() {
  printed ??= {
    stone: finish(.265, .064, { map: swatch(512, 512, breccia) }),
    wood: finish(.341, .034, { map: swatch(512, 384, veneer) }),
    silk: finish(.505, .117, { map: swatch(192, 256, damask) }),
  }
  return {
    ...printed,
    brass: finish(.23, .69), plaster: finish(.81),
    glass: finish(.08, 0, { transparent: true, depthWrite: false, opacity: .047 }),
    lamp: finish(.215, .04, { emissive: 0xffba62, emissiveIntensity: 1.55 }),
    leaf: finish(.58), satin: finish(.34, .24),
  }
}

const loop = (x0, z0, x1, z1) => [[x0, z0], [x0, z1], [x1, z1], [x1, z0]]
const flat = (points, y, color, tex) => face(points.map(([x, z]) => [x, y, z]), color, [0, 2], points.map(tex))
function band(parts, outer, inner, y0, y1, color, tex) {
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    const axis = outer[i][0] === outer[j][0] ? 0 : 1
    if (y0 === y1 && outer[i][axis] === inner[i][axis]) continue
    parts.push(grid(1, 1, (s, t) => {
      const p = (t ? inner : outer)[s ? j : i]
      return [[p[0], t ? y1 : y0, p[1]], color, ...tex(p)]
    }))
  }
}

// Inlays are coplanar inserts, not decals. Mitres turn the runner around the
// perimeter; four tiles contribute to each little onyx-and-brass lozenge.
function pavimento(i, j) {
  const w = 6.66 / 5, d = 14.95 / 11, x = -2.32 + w * i, z = -6.2 + d * j
  const tex = ([a, b]) => [((a - x) / w + i) / 3, ((b - z) / d + j) / 4]
  const bottom = loop(x + .001, z + .001, x + w - .001, z + d - .001)
  const parts = [flat([...bottom].reverse(), -.026, 0x8e7d6a, tex)]
  band(parts, bottom, bottom, -.026, -.002, 0x947260, tex)
  const margin = a => loop(x + (i ? .003 : a), z + (j ? .003 : a),
    x + w - (i === 4 ? a : .003), z + d - (j === 10 ? a : .003))
  const cream = [0xf7e8d3, 0xffecd5, 0xf6e3c9, 0xf8e9d7][(i * 3 + j * 7) % 4]
  let edge = margin(.003)
  band(parts, bottom, edge, -.002, 0, 0xfff4e6, tex)
  if (!i || !j || i === 4 || j === 10) {
    for (const [distance, tint] of [[.17, cream], [.18, 0x483229], [.196, 0xf7cb7d], [.257, 0x164445],
      [.267, 0xf7cb7d], [.278, 0x35231b], [.332, cream], [.34, 0x673a25]]) {
      const next = margin(distance)
      band(parts, edge, next, 0, 0, tint, tex)
      edge = next
    }
  }
  const centre = []
  edge.forEach(([a, b], k) => {
    const sx = k < 2 ? 1 : -1, sz = k === 0 || k === 3 ? 1 : -1
    if ((sx > 0 ? !i : i === 4) || (sz > 0 ? !j : j === 10)) {
      centre.push([a, b]); return
    }
    const ends = r => {
      const p = [a + sx * r, b], q = [a, b + sz * r]
      return sx === sz ? [p, q] : [q, p]
    }
    let rim = [[a, b]]
    for (const [r, tint] of [[.029, 0xffcb79], [.073, 0x123a37], [.083, 0xf4bd66], [.09, 0x52311e]]) {
      const next = ends(r)
      parts.push(flat([...rim, ...next.slice().reverse()], 0, tint, tex))
      rim = next
    }
    centre.push(...rim)
  })
  parts.push(flat(centre, 0, cream, tex))
  return join(...parts)
}

// The flat ceiling has a shallow pressed reveal with a gilded pencil line.
function coffer(x0, z0, x1, z1) {
  const tex = ([x, z]) => [x, z]
  const inset = n => loop(x0 + n, z0 + n, x1 - n, z1 - n).reverse()
  let rim = inset(.0008), y = 3.72
  const parts = [flat([...rim].reverse(), y, 0x78634f, tex)]
  for (const [n, h, color] of [[.0008, 3.68, 0x725536], [.064, 3.68, 0xf4dfbe], [.076, 3.682, 0x956334],
    [.081, 3.676, 0xd99649], [.089, 3.676, 0xffecb0], [.093, 3.682, 0xf5b15e], [.103, 3.68, 0x765336],
    [.126, 3.68, 0xf6e7ca], [.136, 3.683, 0xfdf2d7], [.144, 3.691, 0xe0c4a5],
    [.149, 3.699, 0x94765a], [.162, 3.701, 0xb5926e]]) {
    const next = inset(n)
    band(parts, rim, next, y, h, color, tex)
    rim = next; y = h
  }
  parts.push(flat(rim, y, 0xead7b7, tex))
  return join(...parts)
}

export function horizontal(add, m) {
  for (let j = 0; j < 11; j++) for (let i = 0; i < 5; i++) {
    add({ key: `ph-floor-${i}-${j}`, label: 'Inlaid breccia', type: 'panel', kind: 'ceramic', parent: 'slab',
      geometry: pavimento(i, j), material: m.stone, mass: 91 })
  }
  const xs = [-2.32, -.72, 2.74, 4.34], zs = [-6.2, -3.52, -.84, 1.84, 4.52, 7.2, 8.75]
  for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) {
    add({ key: `ph-coffer-${i}-${j}`, label: 'Pressed ceiling', type: 'panel', kind: 'ceramic', parent: 'ceiling',
      geometry: coffer(xs[i], zs[j], xs[i + 1], zs[j + 1]), material: m.plaster,
      mass: 6.8 * (xs[i + 1] - xs[i]) * (zs[j + 1] - zs[j]) })
  }
}
