import { bead, box, cord, face, fracture, grid, join, turn } from './craft.js'
import { horizontal, surfaces } from './penthouse-surfaces.js'
import { gate } from './penthouse-gate.js'
import { moulding, panel } from './interior-trim.js'

const gold = 0xe3ae58, pale = 0xffdb8b, antique = 0x805131, bronze = 0x55332a
const bays = [[-6, -3.64], [-3.4, -.96], [-.72, 1.72], [1.96, 4.4], [4.64, 7.08], [7.32, 8.55]]

function drift(a, b) {
  const profile = [[-2.37, 0], [-2.37, .72], [-2.36, .95], [-2.35, 1], [-2.34, .9], [-2.334, .5], [-2.332, 0]]
  return grid(80, profile.length - 1, (i, k) => {
    const z = a + .002 + (b - a - .004) * i / 80, [x, f] = profile[k]
    const h = .067 + .016 * Math.sin(9 * z) + .009 * Math.sin(z * 27) + .004 * Math.sin(93 * z + k)
    return [[x, .38 + f * h, z], k === 5 ? 0xb9cce2 : 0xf2faff]
  })
}

// Bronze sunrise in the clerestory. Each ray meets both the hub and the
// rectangular rebate; a shallow elliptical rib links the blades together.
function fan(a, b) {
  const z = (a + b) / 2, r = (b - a) / 2, y = 2.822
  const parts = [box([-2.316, y - .021, z], [.048, .042, 2 * r], bronze),
    box([-2.285, y - .017, z], [.014, .012, 2 * r], gold),
    bead([-2.303, y, z], [.038, .074, .154], gold, 24)]
  for (let i = -5; i <= 5; i++) {
    const t = i * Math.PI / 12, dx = Math.sin(t), dy = Math.cos(t)
    const len = Math.min(1 / Math.abs(dx), 1 / dy), dz = dx * len * r, h = dy * len * (3.32 - y)
    parts.push(box([0, 0, 0], [.009, Math.hypot(dz, h), .012], i % 2 ? gold : pale)
      .rotateX(Math.atan2(dz, h)).translate(-2.314, y + h / 2, z + dz / 2))
  }
  for (const scale of [.64, .71]) parts.push(grid(36, 6, (i, j) => {
    const t = i * Math.PI / 36, s = j * turn / 6, l = scale + .012 * Math.cos(s)
    return [[-2.307 + .006 * Math.sin(s), y + .498 * l * Math.sin(t), z + r * l * Math.cos(t)], gold]
  }))
  return join(...parts)
}

function windows({ board, fit, add, m }) {
  for (let i = 0; i <= bays.length; i++) {
    const a = i ? bays[i - 1][1] : -6.2, b = i < bays.length ? bays[i][0] : 8.75
    const z = (a + b) / 2, w = b - a
    const post = board(`pier-${i}`, 'Walnut pier', 'wall', box([-2.345, 1.84, z], [.05, 3.68, w], 0xeeccae))
    const reeds = [box([-2.313, 1.84, z], [.014, 3.68, w * .78], bronze)]
    for (let j = -3; j <= 3; j++) {
      const h = 3.18 - .065 * Math.abs(j)
      reeds.push(box([0, 0, 0], [.018, h, .018], j % 2 ? antique : gold).rotateY(.7854)
        .translate(-2.303, 1.84, z + w * .102 * j))
    }
    for (const side of [-1, 1]) {
      reeds.push(box([-2.313, 1.84, z + side * (w / 2 - .008)], [.024, 3.68, .016], gold))
      for (let n = 0; n < 3; n++) reeds.push(box([-2.294 + n * .004, 1.84 + side * (1.604 + .044 * n), z],
        [.028 + .008 * n, .04, w - .03 * (2 - n)], n === 1 ? pale : antique))
    }
    fit(`reeds-${i}`, 'Reeded pilaster', post, join(...reeds))
  }
  bays.forEach(([a, b], i) => {
    const z = (a + b) / 2, w = b - a
    const apron = board(`apron-${i}`, 'Window apron', 'wall', box([-2.345, .17, z], [.05, .34, w], 0xedd7bd))
    fit(`kick-${i}`, 'Bronze skirting', apron, join(box([-2.306, .064, z], [.028, .128, w], bronze),
      box([-2.294, .112, z], [.016, .014, w], gold), box([-2.297, .021, z], [.017, .006, w], pale)))
    add({ key: `ph-sill-${i}`, label: 'Snowbound stone sill', kind: 'ceramic', type: 'panel', parent: apron,
      material: m.stone, mass: 11 * w, geometry: join(box([-2.315, .36, z], [.11, .04, w], 0xf3dec5),
        box([-2.255, .363, z], [.01, .025, w], 0xf1d5b4), drift(a, b)) })
    const head = board(`head-${i}`, 'Window valance', 'wall', box([-2.345, 3.5, z], [.05, .36, w], 0xf6d8bb))
    fit(`cornice-${i}`, 'Stepped cornice', head, join(box([-2.305, 3.35, z], [.03, .06, w], bronze),
      box([-2.292, 3.34, z], [.024, .017, w], pale), box([-2.311, 3.399, z], [.018, .01, w], gold)))
    fit(`sunrise-${i}`, 'Sunrise transom', 'wall', fan(a, b))
    fit(`mullion-${i}`, 'Bronze casement', 'wall', join(box([-2.316, 1.58, z], [.048, 2.4, .035], bronze),
      box([-2.287, 1.58, z], [.01, 2.4, .014], gold), box([-2.285, 1.14, z], [.014, .107, .036], antique),
      box([-2.27, 1.174, z], [.026, .022, .021], pale), box([-2.256, 1.131, z], [.014, .104, .019], gold)))
    // The radial shatter solver takes one unmodified indexed cuboid per pane.
    const pane = (key, lo, hi, bottom, top) => add({ key: `ph-${key}-${i}`, label: 'Plate glass',
      type: 'glazing', kind: 'glass', material: m.glass, parent: 'wall', exterior: true,
      geometry: box([-2.326, (bottom + top) / 2, (lo + hi) / 2], [.012, top - bottom, hi - lo], 0x94b8c4),
      mass: 15 * (hi - lo) * (top - bottom) })
    pane('north', a, z - .0175, .38, 2.78)
    pane('south', z + .0175, b, .38, 2.78)
    pane('fanlight', a, b, 2.822, 3.32)
  })
}

// Tilted planar cuts through the fluted opal diffuser. Matching cap loops
// exclude the two fracture surfaces from the unbroken luminous skin.
function diffuser(z) {
  const count = 48
  const profile = [[1.766, .036, 0], [1.803, .052, 0], [1.91, .061, -.55],
    [2.036, .072, .42], [2.191, .086, 0], [2.208, .08, 0]]
  const ring = profile.map(([y, radius, slope]) => Array.from({ length: count }, (_, i) => {
    const t = i * turn / count, r = radius * (i % 2 ? .902 : 1), dx = r * Math.cos(t)
    return [4.207 + dx, y + slope * dx, z + r * Math.sin(t)]
  }))
  const cap = (n, top) => face(top ? [...ring[n]].reverse() : ring[n], 0xffdda6, [0, 2])
  const skins = [], caps = []
  for (const [lo, hi] of [[0, 2], [2, 3], [3, 5]]) {
    const skin = [grid(count, hi - lo, (i, j) => [ring[hi - j][i % count], i % 2 ? 0xf4bf77 : 0xfff5ce], true)]
    const cut = []
    const bottom = lo ? cut : skin, top = hi < 5 ? cut : skin
    bottom.push(cap(lo, false))
    top.push(cap(hi, true))
    skins.push(join(...skin)); caps.push(cut)
  }
  return fracture(skins, caps)
}

function torch({ fit, add, m }, i, z, parent) {
  const parts = [box([4.324, 1.93, z], [.032, .867, .153], bronze),
    box([4.3, 1.741, z], [.036, .176, .107], antique), box([4.247, 1.736, z], [.12, .029, .041], gold),
    bead([4.207, 1.74, z], [.051, .044, .051], gold, 16), bead([4.207, 1.696, z], [.021, .058, .021], antique, 12)]
  for (let k = -3; k <= 3; k++) {
    parts.push(box([4.304, 1.93, z + .022 * k], [.013, 1.068 - .073 * Math.abs(k), .011], k % 2 ? gold : pale))
  }
  const radial = (angle, y, r) => [4.207 + r * Math.cos(angle), y, z + r * Math.sin(angle)]
  for (const [y, r, thickness] of [[1.81, .055, .005], [2.15, .086, .003], [2.193, .087, .006]]) {
    parts.push(grid(32, 8, (u, v) => {
      const t = v * turn / 8
      return [radial(u * turn / 32, y + thickness * Math.sin(t), r + thickness * Math.cos(t)), pale]
    }, true))
  }
  for (let j = 0; j < 6; j++) {
    const a = (j + .5) * turn / 6
    parts.push(cord([radial(a, 1.771, .039), radial(a, 1.81, .055), radial(a, 2.15, .086),
      radial(a, 2.193, .087)], .0035, gold, 12, 6))
    parts.push(bead(radial(a, 2.15, .086), [.009, .017, .009], gold))
  }
  const mount = fit(`torch-${i}`, 'Brass torchère', parent, join(...parts))
  add({ key: `ph-opal-${i}`, type: 'lamp', kind: 'glass', label: 'Fluted opaline shade', mass: 1.7,
    ...diffuser(z), parent: mount, material: m.lamp, lights: [{ at: [4.13, 2.07, z], size: .155, color: 0xffd28d, group: 'phEast' }] })
}

// Back, shadow joint, bolection bead and field. The reveal sits inside
// the original wall thickness: artwork and torchères still touch the face.
const rebate = [[0, -.05, .63], [0, -.011, .42], [.009, -.004, .84], [.017, -.001, 1.18],
  [.03, -.001, 1], [.035, -.004, .84], [.038, -.009, .37], [.045, -.01, .54],
  [.051, -.007, .81], [.065, -.001, 1.14], [.082, 0, 1]]

function crown(z, width) {
  return moulding(z, width, [[4.34, 3.348, bronze], [4.301, 3.348, bronze], [4.291, 3.356, antique],
    [4.287, 3.365, gold], [4.291, 3.373, pale], [4.303, 3.38, gold], [4.308, 3.388, bronze],
    [4.308, 3.415, bronze], [4.295, 3.424, antique], [4.29, 3.428, pale], [4.291, 3.434, pale],
    [4.302, 3.439, gold], [4.308, 3.45, bronze], [4.308, 3.493, bronze], [4.305, 3.519, bronze],
    [4.296, 3.548, antique], [4.281, 3.568, gold], [4.27, 3.575, gold], [4.267, 3.585, pale],
    [4.27, 3.593, pale], [4.284, 3.601, gold], [4.285, 3.608, bronze], [4.285, 3.669, antique],
    [4.275, 3.68, gold], [4.34, 3.68, bronze]])
}

function skirting(z, width) {
  return moulding(z, width, [[4.34, 0, bronze], [4.312, 0, bronze], [4.312, .018, antique],
    [4.309, .024, gold], [4.311, .029, pale], [4.316, .035, antique], [4.316, .046, bronze],
    [4.316, .089, bronze], [4.314, .103, antique], [4.308, .114, gold], [4.308, .121, pale],
    [4.311, .126, gold], [4.323, .13, antique], [4.325, .138, bronze], [4.34, .138, bronze]])
}

// Match adjacent leaves across the brass fillet. The stain follows a
// 1.48 m length of trunk even on the short panels over the passages.
const walnutRepeat = height => height / 1.48

function walls(api) {
  const { fit, board, add, m } = api
  for (const side of [-1, 1]) {
    const z = side < 0 ? -6.2 : 8.75
    for (let i = 0; i < 5; i++) {
      const x = -2.32 + (i + .5) * 1.332
      const wall = board(`end-${side}-${i}`, 'Bookmatched walnut', 'wall',
        panel(1.332, 3.68, rebate, i % 2 ? 0xffe9d0 : 0xfff3de, 1, walnutRepeat(3.68))
          .rotateY(side < 0 ? 0 : Math.PI).translate(x, 1.84, z), i)
      if (i) fit(`fillet-${side}-${i}`, 'Brass fillet', wall, join(
        box([x - .666, 1.84, z - side * .006], [.025, 3.68, .012], bronze),
        box([x - .666, 1.84, z - side * .014], [.008, 3.68, .006], gold)))
    }
  }
  const edges = [-6.2, -4.87, -3.54, -2.21, -.88, .15, 1.375, 2.6, 3.725, 4.95, 6.27, 7.51, 8.75]
  for (let i = 0; i < edges.length - 1; i++) {
    if (i === 9) continue // the two jambs and the overdoor fill this bay
    const a = edges[i], b = edges[i + 1], w = b - a, z = (a + b) / 2
    const teal = a >= -.88 && b <= 3.725, passage = i === 1 || i === 3
    const h = passage ? 1.29 : 3.68
    const sheet = panel(w, h, rebate, teal ? 0x216461 : 0xffecd6, teal ? 4 : 1, teal ? 6 : walnutRepeat(h))
      .rotateY(-Math.PI / 2).translate(4.34, passage ? 3.035 : 1.84, z)
    const key = `ph-east-${i}`
    if (teal) add({ key, type: 'panel', kind: 'fabric', label: 'Petrol silk wall',
      geometry: sheet, material: m.silk, mass: 18, parent: 'wall' })
    else board(`east-${i}`, 'Bookmatched walnut', 'wall', sheet, i)
    if (i > 4 && i !== 6 && i !== 10) {
      const center = a === .15 ? a - .032 : a === 2.6 ? a + .032 : a
      fit(`inlay-${i}`, 'Reeded brass fillet', key, join(box([4.332, 1.84, center], [.016, 3.68, .041], bronze),
        ...[-1, 1].map(s => box([4.321, 1.84, center + s * .012], [.009, 3.68, .007], pale))))
    }
    if (!passage) fit(`base-${i}`, 'Skirting', key, skirting(z, w))
    fit(`crown-${i}`, 'Crown moulding', key, crown(z, w))
    if (i === 2 || i === 4 || i === 7) torch(api, i, i === 2 ? z : i === 4 ? -.235 : 2.985, key)
  }
}

export function penthouse(add) {
  const m = surfaces()
  function board(id, label, parent, geometry, mirror = 0) {
    const uv = geometry.attributes.uv
    const shift = Math.floor(mirror / 2) * .137
    for (let i = 0; i < uv.count; i++) {
      if (mirror % 2) uv.setX(i, 1 - uv.getX(i))
      uv.setY(i, uv.getY(i) + shift)
    }
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox
    const mass = (max.x - min.x) * (max.y - min.y) * (max.z - min.z) * 324
    add({ key: `ph-${id}`, type: 'board', kind: 'wood', label, material: m.wood, geometry, mass, parent })
    return `ph-${id}`
  }
  function fit(id, label, parent, geometry, mass = 3.1) {
    add({ key: `ph-${id}`, type: 'fitting', kind: 'metal', label, material: m.brass, geometry, mass, parent })
    return `ph-${id}`
  }
  const api = { add, m, board, fit }
  horizontal(add, m)
  windows(api)
  walls(api)
  gate(api)
}
