import { Line3, Vector3 } from 'three'
import { bead, cord, face, finish, fracture, grid, join, swatch, turn } from './craft.js'
import { createRng } from '../util/rng.js'
import roast from './roast.js'

const { abs, cos, sin, floor, min, max } = Math
const cream = 0xffedcc, brass = 0xd59745, dark = 0x16292e, pine = 0x165346
const stock = 0xc88954, honey = 0xf4bd79
const up = new Vector3(0, 1, 0), origin = new Vector3(-1, .928, 5.57)

// All models are drawn in mm about the centre of the worktop. Placement is
// baked, including the cut surfaces: fragments don't inherit an object matrix.
function station(add, dx, dy, dz, angle = 0) {
  return (key, type, label, parent, mass, material, model, x = 0, y = 0, z = 0, yaw = 0, kind = 'bread') => {
    const part = model.isBufferGeometry ? { geometry: model } : model
    for (const g of [part.geometry, ...part.cuts ?? []]) {
      if (yaw) g.rotateY(yaw)
      g.translate(x, y, z)
      if (angle) g.rotateY(angle)
      g.translate(dx, dy, dz).scale(.001, .001, .001).translate(-1, .928, 5.57)
      const tissue = g.userData.tissue
      if (tissue) {
        if (tissue.path) {
          const points = tissue.path.map(p => new Vector3(...p).applyAxisAngle(up, yaw).add(new Vector3(x, y, z))
            .applyAxisAngle(up, angle).add(new Vector3(dx, dy, dz)).multiplyScalar(.001).add(origin))
          tissue.bone = points.slice(1).map((p, i) => new Line3(points[i], p))
          delete tissue.path
        }
        tissue.floor = .928 + (dy + y) * .001
      }
    }
    add({ key: 'feast-' + key, type, label, kind, mass, material, ...part,
      parent: Array.isArray(parent) ? parent.map(s => 'feast-' + s) : parent === 'floor' ? parent : 'feast-' + parent })
  }
}

function timber(rng) {
  const map = swatch(512, 256, (u, v) => {
    const x = turn * u, z = turn * v
    const grain = z * 42 + 1.4 * sin(3 * x + sin(8 * z)) + 2 * sin(x + 7 * z)
    const ray = .045 * sin(grain) + .027 * sin(3 * grain + sin(5 * x))
    const pore = rng() < .019 ? .72 : 1
    return [0xfff8ee, pore * (.95 + ray + .15 * (rng() - .5) + .05 * cos(z * 4 + sin(x)))]
  })
  return finish(.55, 0, { map, bumpMap: map, bumpScale: .00026 })
}

// A glued-up slab, split longitudinally down the joints. No invisible duplicate
// faces between intact strips. The outer two staves carry the eased long edges.
function slab(width, depth, thickness, palette, extras) {
  const skins = [], caps = [], half = width / 2, bevel = thickness * .1
  const count = palette.length, step = depth / count, d = depth / 2
  const scale = width > 500 ? 1 : 2
  for (let k = 0; k < count; k++) {
    const front = -d + k * step, back = front + step, color = palette[k]
    const f = !k ? bevel : 0, b = k === count - 1 ? bevel : 0
    const side = (section, col) => grid(1, section.length - 1, (i, j) => {
      const [y, z] = section[j], x = i ? half : -half
      return [[x, y, z], col, x / 560 * scale, (z + y) / 260 * scale + k * .21]
    })
    const lower = [[-thickness, front + f], [-thickness, back - b]]
    const upper = [[0, back - b], [0, front + f]]
    const near = [[0, front + f], [-f, front], [f - thickness, front], lower[0]]
    const far = [lower[1], [b - thickness, back], [-b, back], upper[0]]
    const end = [lower[0], lower[1], ...b ? far.slice(1, 3) : [], ...upper, ...f ? near.slice(1, 3) : []]
    const shell = [side(lower, color), side(upper, color), ...extras?.[k] ?? []], seams = []
    for (const x of [-half, half]) {
      const loop = end.map(([y, z]) => [x, y, z])
      shell.push(face(x < 0 ? loop : loop.reverse(), color, [2, 1], loop.map(([, y, z]) => [y / 140, z / 90])))
    }
    if (f) shell.push(side(near, color)); else seams.push(side([upper[1], lower[0]], honey))
    if (b) shell.push(side(far, color)); else seams.push(side([lower[1], upper[0]], honey))
    skins.push(join(...shell)); caps.push(seams)
  }
  return fracture(skins, caps)
}

// Common rounded-rectangle path, clockwise on the XZ plane, used for the
// chamfered hardwood legs and also the rolled edge of the enamel pan.
function corner(i, n, w, d, r) {
  const k = floor(i / (n + 1)) % 4, a = -turn / 4 * (k + i % (n + 1) / n)
  return [(k === 0 || k === 3 ? 1 : -1) * (w - r) + r * cos(a),
    (k < 2 ? -1 : 1) * (d - r) + r * sin(a)]
}

function leg() {
  const profile = [[0, 31, dark], [3, 34, brass], [24, 34, brass], [27, 34, 0x895024],
    [29, 34, stock], [49, 35, stock], [52, 34, 0x955630], [58, 34, stock], [659, 41, stock],
    [667, 43, honey], [678, 43, stock], [680, 41, 0x754121], [687, 41, stock], [694, 43, honey],
    [704, 43, stock], [722, 40, stock], [730, 45, stock], [856, 45, stock]]
  function sample(i, j) {
    const [y, w, color] = profile[j], [x, z] = corner(i, 2, w, w, 7)
    return [[x, y, z], color, y / 520, i / 12]
  }
  const cap = j => face(Array.from({ length: 12 }, (_, i) => sample(i, j)[0]), honey, [0, 2])
  const pin = bead([0, 799, -45], [10, 10, 2.1], 0x734026, 12)
  return fracture([join(grid(12, 8, sample, true), cap(0)),
    join(grid(12, 9, (i, j) => sample(i, j + 8), true), pin, cap(17))], [[cap(8)], [cap(8)]])
}

function board(rng) {
  const marks = Array.from({ length: 4 }, () => [])
  // Knife scoring follows the chopping line; multiple passes have slightly
  // different lengths and directions, with a few deeper scars across the grain.
  for (let i = 0; i < 93; i++) {
    const z = rng() * 254 - 108, x = rng() * 278 - 139, w = .23 + rng() * .68
    const a = i % 5 ? rng() - .5 : 1.2, l = 9 + rng() * 27
    // Even a hairline scoring is a closed sliver. An open decal crossing
    // a drill chord would leave the real plank's cap loop unpaired.
    const color = i % 4 ? 0xb47b4b : 0xffdb9b
    const outline = [[x - l * sin(a), z - l * cos(a)], [x + w, z], [x + l * sin(a), z + l * cos(a)]]
    const plate = y => outline.map(([x, z]) => [x, y, z])
    const strip = grid(3, 1, (j, k) => {
      const [x, z] = outline[j % 3]
      return [[x, k ? 0 : .13, z], color]
    })
    marks[floor((z + 184) / 92)].push(strip, face(plate(0), color, [0, 2]), face(plate(.13).reverse(), color, [0, 2]))
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const p = [x * 171, 0, z * 165]
    marks[z > 0 ? 3 : 0].push(bead(p, [4, .45, 4], brass, 12))
  }
  return slab(382, 368, 24, [0xe2ac74, 0xf3c88b, 0xeec084, 0xe6b375], marks)
}

function tin() {
  const blue = 0x123b3f, lip = 0x648486, dull = 0xe1c49b
  const rim = [[192, 218, 0, dark], [200, 226, 1, dark], [206, 232, 6, blue],
    [209, 235, 13, blue], [216, 242, 47, blue], [217, 243, 51, blue], [225, 251, 52, dark],
    [227, 253, 55, lip], [226, 252, 58, dark], [223, 249, 59, dark], [221, 247, 57, blue],
    [214, 240, 55, cream], [212, 238, 50, cream], [205, 231, 14, dull], [200, 226, 8, 0x935023],
    [193, 219, 6, 0x763317]]
  const sample = (i, j) => {
    const [w, d, y, c] = rim[j], [x, z] = corner(i, 9, w, d, w - 161)
    return [[x, y, z], c]
  }
  const disk = (j, col) => face(Array.from({ length: 40 }, (_, i) => sample(i, j)[0]), col, [0, 2])
  const parts = [grid(40, rim.length - 1, sample, true), disk(0, dark), disk(15, 0x743510)]
  for (const s of [-1, 1]) {
    const handle = [[213, 37, -66], [239, 51, -66], [254, 63, -54],
      [254, 63, 54], [239, 51, 66], [213, 37, 66]].map(([x, y, z]) => [s * x, y, z])
    parts.push(cord(handle, 6.1, brass, 25, 8))
    for (const z of [-66, 66]) {
      parts.push(bead([s * 216, 37, z], [6, 12, 11], 0xb47735, 12), bead([s * 209, 37, z], [4, 6, 6], 0x584939, 8))
    }
  }
  // The low enamel bed and the four walls carry food separately. A solid
  // box would push the roast out of the tin when the handle was lifted.
  const g = join(...parts), yaw = -.131
  g.computeBoundingBox()
  const center = g.boundingBox.getCenter(new Vector3())
  const colliders = g.userData.colliders = []
  function panel(x, y, z, w, h, d) {
    const at = new Vector3(x, y, z).sub(center).applyAxisAngle(up, yaw).multiplyScalar(.001).toArray()
    colliders.push({ box: [w / 2000, h / 2000, d / 2000], at, rotation: [0, yaw, 0] })
  }
  panel(0, 3, 0, 412, 6, 464)
  for (const s of [-1, 1]) {
    panel(0, 29, s * 235, 417, 52, 8)
    panel(s * 209, 29, 0, 8, 52, 465)
    panel(s * 253, 63, 0, 10, 10, 107)
  }
  return g
}

function knife() {
  // A separate bevel strip catches the light along the curved cutting edge.
  const spine = [[-171, -16], [-90, 10], [-15, 20], [22, 21]]
  const edge = [[-171, -16], [-90, -24], [-15, -25], [22, -25]]
  const grind = (i, j) => {
    const [x, z] = edge[i], t = [1, .32, 0, .32, 1, 1][j]
    const y = i ? [-1.7, -.89, 0, .89, 1.7, -1.7][j] : 0
    return [[x, y, z + (spine[i][1] - z) * t], [0x858981, 0xb7bfbd, 0xfbf9ec, 0xe7eae5, 0x9faca9, 0xa69b86][j]]
  }
  const blade = join(grid(3, 5, grind),
    face(Array.from({ length: 5 }, (_, j) => grind(3, j)[0]), 0x8d9f9c, [1, 2]))
  const handle = [[19, 11, brass], [24, 14, 0xedc384], [32, 14, brass], [34, 12, 0x3a231a],
    [46, 10, 0x311b15], [72, 11, 0x542915], [119, 10.5, 0x311b16], [142, 14, 0x482016],
    [150, 14, 0x321912], [153, 13, brass], [155, 9, brass]]
  function sample(i, j) {
    const [x, r, col] = handle[j], a = i * turn / 14
    return [[x, .71 * r * cos(a), r * sin(a) + 6], col]
  }
  const parts = [blade, grid(14, handle.length - 1, sample, true)]
  for (const j of [0, handle.length - 1]) parts.push(face(Array.from({ length: 14 }, (_, i) => sample(i, j)[0]), brass, [1, 2]))
  for (const x of [57, 93, 128]) parts.push(bead([x, 7.9, 6], [3.4, 1.2, 3.4], brass, 10))
  const g = join(...parts).rotateZ(.051).translate(0, 8.716, 0)
  g.computeBoundingBox()
  const center = g.boundingBox.getCenter(new Vector3()), yaw = -.094
  g.userData.colliders = [[-63, -3, .098, .0023, .019], [87, 6, .064, .0095, .012]].map(
    ([x, z, w, h, d]) => ({
      box: [w, h, d], rotation: [0, yaw, .051],
      at: new Vector3(x, 0, z).applyAxisAngle(new Vector3(0, 0, 1), .051).add(new Vector3(0, 8.716, 0))
        .sub(center).applyAxisAngle(up, yaw).multiplyScalar(.001).toArray(),
    }))
  return g
}

function bowl() {
  const gold = 0xd7a543, green = 0x1c5a4d, ivory = 0xfae6bd
  const profile = [[34, 3, ivory], [36, 0, ivory], [40, 0, ivory], [42, 4, green], [41, 9, green],
    [48, 12, gold], [52, 15, green], [65, 24, green], [74, 35, pine], [80, 47, green],
    [82, 55, green], [82, 57, gold], [82, 59, ivory], [82, 65, ivory], [82, 67, gold],
    [83, 69, green], [82, 72, green], [80, 73, gold], [77, 72, ivory], [76, 69, cream],
    [76, 58, ivory], [74, 47, cream], [68, 35, ivory], [60, 26, cream], [44, 17, ivory], [34, 16, cream]]
  function sample(i, j) {
    const [r, y, color] = profile[j], a = turn * i / 72
    const flute = j >= 6 && j <= 10 && i % 3 === 0
    const radius = flute ? r + 2.6 : r
    const c = j === 13 && i % 3 === 1 ? 0xae1c27 : flute ? 0x41826b : color
    return [[radius * cos(a), y, -radius * sin(a)], c]
  }
  const seal = i => {
    const loop = profile.map((_, j) => sample(i, j)[0])
    return face([[0, 3, 0], ...loop, [0, 16, 0]], 0xe8c6a6, [abs(loop[0][0]) > 18 ? 0 : 2, 1])
  }
  const skins = [], caps = [], last = profile.length - 1
  for (let from = 0; from < 72; from += 12) {
    const disk = j => {
      const arc = Array.from({ length: 13 }, (_, i) => sample(i + from, j)[0])
      return face([[0, arc[0][1], 0], ...arc], cream, [0, 2])
    }
    skins.push(join(grid(12, last, (i, j) => sample(i + from, j)), disk(0), disk(last)))
    caps.push([seal(from), seal(from + 12)])
  }
  return fracture(skins, caps)
}

// A skin bounded by parallel rings. A wedge owns a continuous stretch of
// the rind and both ends; the two new radial faces do not exist until impact.
// sample(i,j,k) runs around, up and out respectively, including the axis at k=0.
function wedges(stops, rows, depth, sample, toppings = []) {
  const skins = [], caps = [], sides = []
  const seams = stops.slice(0, -1).map(i => grid(depth, rows, (k, j) => sample(i, j, k)))
  for (let s = 0; s < seams.length; s++) {
    const from = stops[s], span = stops[s + 1] - from
    const side = grid(span, rows, (i, j) => sample(from + i, j, depth))
    sides.push(side)
    const parts = [side, ...toppings[s] ?? []]
    for (const j of [0, rows]) {
      parts.push(grid(span, depth - 1, (i, k) => sample(from + i, j, k + 1)))
      const center = sample(from, j, 0)
      const loop = [center[0]]
      for (let i = 0; i <= span; i++) loop.push(sample(from + i, j, 1)[0])
      parts.push(face(loop, center[1], [0, 2], loop.map(([x, , z]) => [x * .012, z * .012])))
    }
    skins.push(parts)
    caps.push([seams[s], seams[(s + 1) % seams.length]])
  }
  // Hide the segment boundaries until a cut opens.
  for (let s = 0; s < sides.length; s++) {
    const next = (s + 1) % sides.length
    const a = sides[s].attributes.normal, b = sides[next].attributes.normal
    for (let j = 0; j <= rows; j++) {
      const i = (j + 1) * a.count / (rows + 1) - 1, k = j * b.count / (rows + 1)
      const x = a.getX(i) + b.getX(k), y = a.getY(i) + b.getY(k), z = a.getZ(i) + b.getZ(k)
      const d = Math.hypot(x, y, z)
      a.setXYZ(i, x / d, y / d, z / d)
      b.setXYZ(k, x / d, y / d, z / d)
    }
  }
  return fracture(skins.map(parts => join(...parts)), caps)
}

function loose(cuts) {
  return { geometry: join(...cuts), cuts }
}

function berry(x, y, z, r, color) {
  const profile = [[.23, -.91], [.69, -.69], [.98, -.22], [.92, .38], [.64, .78], [.27, .9], [.17, .76]]
  const sample = (i, j) => {
    const [w, h] = profile[j], a = turn * i / 10, d = w * r * (1 + .033 * sin(5 * a + x))
    return [[x + d * cos(a) + .08 * r * h, y + r * h, z - d * sin(a)],
      j === 6 ? 0x511d17 : !j ? 0x5e071c : color]
  }
  const disk = j => face(Array.from({ length: 10 }, (_, i) => sample(i, j)[0]), j ? 0x401218 : color, [0, 2])
  return join(grid(10, 6, sample, true), disk(0), disk(6))
}

function relish(rng) {
  const profile = [[34, 16.3], [45, 19], [59, 27], [67, 36], [73, 47], [75, 58], [73, 60]]
  const blobs = []
  for (let i = 0; i < 55; i++) {
    const a = i * 2.4 % turn, r = 65 * Math.sqrt(i / 55), size = 4 + 5 * rng()
    const x = r * cos(a), z = -r * sin(a), y = 69 - .13 * r - 3 * rng()
    blobs.push(berry(x, y, z, size, [0xbc0a23, 0xe71f2a, 0x990623, 0x770719][i % 4]))
    if (i % 8 === 2) blobs.push(cord([[x - 6, y, z], [x + 2, y + 5, z - 4],
      [x + 9, y - 2, z - 2]], .85, 0xfba531, 6, 4))
  }
  // The pool drains as a single helping; unlike fruit, it has no rigid
  // wedges, internal walls or cut faces to keep around after the splash.
  function sample(i, j, k) {
    const f = k / 8, [w, h] = profile[j]
    const a = i * turn / 44 + .24 * (1 - f) * sin(3 * j + k)
    const lumps = sin(a * 8 + k * 2) + sin(a * 3 - k + j)
    const y = j === 6 ? h + (1 - f) * 8 + 1.3 * f * lumps : h
    const c = !j || k === 8 ? 0x76091d : lumps > .4 ? 0xbe132c : 0x93081f
    return [[w * f * cos(a), y, -w * f * sin(a)], c]
  }
  const ring = (j, k) => Array.from({ length: 44 }, (_, i) => sample(i, j, k)[0])
  return join(grid(44, 6, (i, j) => sample(i, j, 8), true), face(ring(0, 8), 0x76091d, [0, 2]),
    grid(44, 7, (i, k) => sample(i, 6, k + 1), true), face(ring(6, 1), 0x93081f, [0, 2]), ...blobs)
}

// Green needles fold lengthwise and grow in successive twisted pairs. Stems,
// leaf tips and dark undersides travel with the morsel they are tucked into.
function rosemary(length, lift, bend, yaw) {
  const pieces = [], count = floor(length * .31)
  const node = t => [length * t, lift * t + 5 * sin(t * 3.1), bend * sin(t * 2.2)]
  pieces.push(cord([node(0), node(.35), node(.7), node(1)], 1.13, 0x75642a, 10))
  for (let k = 2; k <= count; k++) {
    const t = k / count, [x, y, z] = node(t)
    for (const side of [-1, 1]) {
      const a = 2.4 * k, size = 12 + 3 * sin(18 * k) + 4 * (1 - t)
      const dy = size * (.34 + .6 * abs(sin(a))), dz = side * size * (.47 + .47 * cos(a))
      const tip = [x + size, y + dy, z + dz]
      const c = k % 3 ? 0x35602a : 0x6d8d40
      pieces.push(grid(2, 2, (i, j) => {
        const along = j * .5, across = (i - 1) * (j === 1 ? 1.72 : .23)
        return [[x + (tip[0] - x) * along, y + dy * along + (i === 1 && j === 1 ? 3 : 0),
          z + dz * along + across], !j ? 0x20351c : i === 1 ? 0x8ca45b : c]
      }))
    }
  }
  return join(...pieces).rotateY(yaw)
}

function potato(k, r) {
  // Parboiled, roughed edges catch considerably more heat than the faces.
  const profile = [[.62, 0], [.81, .06], [1, .42], [1, .84], [.91, 1.22], [.72, 1.44], [.49, 1.54]]
  const layers = [0, .29, .59, .84, .945, 1]
  return wedges([0, 9, 18], 6, 5, (i, j, l) => {
    const [radius, h] = profile[j], t = layers[l], a = turn * i / 18 + k + .22 * (1 - t) * sin(j * 2 + k)
    const spot = cos(3 * a + k + h * 2) + .43 * sin(6 * a - k + h * 4)
    const w = t * r * radius * (1 + .084 * spot + .036 * cos(9 * a + j))
    const y = j ? max(.6, r * h + .071 * w * spot + 1.6 * t * sin(5 * a + j * 2)) : 0
    const skin = !j || l === 5 || j === 6
    const color = !skin ? l === 4 ? 0xffc66f : 0xffedbd :
      !j || spot > 1.1 ? 0x9e4218 : spot > .35 || j === 5 ? 0xe58228 : 0xffcf72
    return [[w * cos(a), y, -.86 * w * sin(a)], color, i / 18 + k * .13,
      skin ? .03 + .57 * j / 6 : .735 + .17 * t]
  })
}

// Each cut follows a membrane down the fruit. The half and the two glazed
// wheels also expose the cross-sections of the juice sacs on the knife face.
function citrus(radius, shape, seed, leaf) {
  const wheel = shape === 'wheel', whole = shape === 'whole'
  const peel = [[.23, 0], [.43, .066], [.68, .205], [.86, .43], [.97, .72], [1, 1]]
  const rows = wheel ? [[.985, 0], [1, .03], [1, .174], [.99, .20]] :
    whole ? [...peel, [.96, 1.27], [.83, 1.56], [.65, 1.78], [.45, 1.91], [.27, 1.96], [.13, 1.92]] : peel
  const last = rows.length - 1, layers = [0, .078, .128, .26, .41, .56, .72, .83, .879, .92, .974, 1]
  const stops = wheel ? [0, 40, 80] : [0, 24, 40, 64, 80]
  const toppings = leaf ? [[], [], [leaf]] : []
  return wedges(stops, last, layers.length - 1, (i, j, k) => {
    const a = i * turn / 80, [w, h] = rows[j], t = layers[k]
    const rib = cos(10 * a), wrinkle = sin(5 * a + seed + j * .32)
    const theta = a + .027 * sin(3 * a + seed) + .047 * (1 - t) * sin(j + t * 5)
    const r = radius * w * t * (1 + .011 * wrinkle - .008 * rib)
    const exposed = j === last && !whole || !j && wheel
    const skin = k === 11 || !exposed && (!j || j === last)
    const pith = k < 2 || k >= 9 || k === 8 && !exposed
    const membrane = exposed && !(i % 8)
    const pulp = !skin && !pith && !membrane
    const c = skin ? wrinkle > .52 ? 0xff9e18 : 0xf77b0c :
      pith ? 0xffedbb : membrane ? 0xffd389 :
      sin(a * 19 + k * 3 + j) > .22 ? 0xffb326 : 0xff880c
    const height = whole ? radius * .86 : radius
    const y = h * height + (exposed && j && pulp ? .53 + .48 * sin(a * 31 + k * 7) : 0)
    return [[r * cos(theta), y, -r * sin(theta)], c, i / 80 + t * .25, .53 * h + t * .38]
  }, toppings)
}

function root(length, thick, thin, seed, roasted = false, stems = []) {
  const coin = length < 14, n = 24, m = max(4, floor(length / 6))
  const stops = coin ? [0, m] : [0, floor(.39 * m), floor(.72 * m), m]
  const sample = (i, j) => {
    const t = j / m, a = turn * i / n
    const r = thick + (thin - thick) * t, ridge = cos(3 * a + seed + t * 3) + .4 * sin(a * 8 + j * 66)
    const end = !j || j === m
    const x = length * (t - .5) + (!end && !coin ? 1.67 * sin(3 * a + seed + t) + .71 * cos(7 * a) : 0)
    const w = r * (1 + .04 * ridge) * (end ? .93 : 1)
    const color = roasted && ridge > .66 ? 0x973617 : ridge > .54 ? 0xed5608 : 0xff8c1e
    return [[x, max(0, r * .945 + w * cos(a)), w * sin(a) + .035 * length * sin(t * 4)], color, i / n, t]
  }
  const sections = stops.slice(0, -1).map((k, s) => [grid(n, stops[s + 1] - k, (i, j) => sample(i, k + j), true)])
  sections[0].push(...stems)
  const caps = sections.map(() => [])
  for (const [s, k] of stops.entries()) {
    const t = k / m, radius = thick + (thin - thick) * t
    const center = [length * (t - .5), radius * .945, .035 * length * sin(4 * t)]
    const arc = (i, j) => {
      const [p] = sample(i, k), a = turn * i / n
      const r = [1, .93, .72, .56, .47, .37, .23][j] * (1 + (j > 1 ? .048 * cos(5 * a + seed) : 0))
      const q = p.map((v, axis) => center[axis] + r * (v - center[axis]))
      if (k && k < m) q[0] += 3.8 * r * (1 - r) * sin(8 * a + j)
      return [q, [0xfb6a13, 0xffb444, 0xff8221, 0xff9630, 0xffc757, 0xffa327, 0xff9222][j], q[1] / 45, q[2] / 45]
    }
    const core = Array.from({ length: n }, (_, i) => arc(i, 6)[0])
    const end = join(grid(n, 6, arc, true), face(core, 0xff9c25, [1, 2], core.map(([, y, z]) => [y / 45, z / 45])))
    if (!k || k === m) sections[k ? s - 1 : s].push(end)
    else { caps[s - 1].push(end); caps[s].push(end) }
  }
  if (coin) return join(...sections[0])
  for (let i = 0; i < length / 12; i++) {
    const j = 1 + floor((m - 1) * (i + .18) / Math.ceil(length / 12)), a = i * 2.4 + seed
    const points = [-.44, 0, .38].map(b => sample((a + b) / turn * n, j)[0])
    const index = stops.findIndex(end => end > j) - 1
    sections[index].push(cord(points, .45, roasted ? 0x742909 : 0xb44b15, 4, 3))
  }
  return fracture(sections.map(parts => join(...parts)), caps)
}

function peel() {
  const strands = []
  for (let k = 0; k < 3; k++) {
    strands.push(grid(2, 29, (i, j) => {
      const t = j / 29, a = t * turn * (1.52 + .2 * k), r = 11 + 3 * k + 1.2 * sin(a * 3)
      const x = 49 * t + 14 * k - 32, w = (i - 1) * (2 + 2 * sin(t * Math.PI))
      return [[x + w, max(0, r * (1 - cos(a)) + w * .28), r * sin(a) + 12 * k + 9 * t],
        i === 1 ? 0xffac2d : 0xf56b0b]
    }))
  }
  return loose(strands)
}

function cranberries() {
  return loose([[-9, -6], [6, -9], [10, 6], [-6, 9], [0, 0]].map(([x, z], i) =>
    berry(x, i === 4 ? 18.1 : 7.46, z, 8.2, [0x9e0016, 0xe81c1e, 0xbc071a, 0xd21625, 0xfd4341][i])))
}

export function feast(add) {
  const rng = createRng(251224)
  const wood = timber(rng), glaze = finish(.22, .08)
  const pores = createRng(815)
  const map = swatch(256, 256, (u, v) => {
    const pit = pores(), blush = sin(turn * (3 * u + .2 * sin(turn * 4 * v)))
    return [pit < .039 ? 0xe0ceb9 : 0xfffbf6, .971 + .085 * pit + .028 * blush]
  })
  const wet = finish(.21, 0, { map, bumpMap: map, bumpScale: .00015 })
  const fresh = finish(.41, 0, { map, bumpMap: map, bumpScale: .00036 })
  const metal = finish(.29, .52), enamel = finish(.27, .18)
  const { bird, material, slices } = roast()
  // West edge clears the existing counter by 12 mm; the long side is open to
  // the hall (-Z). Keep the strip behind the board free for accompaniments.
  const table = station(add, 0, 0, 0)
  const legs = []
  for (const x of [-428, 423]) for (const z of [-228, 228]) {
    const key = `leg${legs.length}`
    table(key, 'prepLeg', 'Butcher block leg', 'floor', 3.7, wood, leg(), x, -928, z, z > 0 ? Math.PI : 0, 'wood')
    legs.push(key)
  }
  table('top', 'prepTop', 'Oak butcher block', legs, 29, wood,
    slab(1025, 620, 72, [0xd39459, 0xdb9b61, stock, 0xd89a5e, 0xe2ad74, 0xd79966, 0xd69a59, stock]),
    -2.5, 0, 0, 0, 'wood')

  const tray = station(add, 207, 6, 2, -.131)
  tray('tin', 'roastingPan', 'Enamel roasting tin', 'top', 2.1, enamel, tin(), 0, -6, 0, 0, 'metal')
  tray('bird', 'roast', 'Christmas roast', 'tin', 5.35, material, bird)
  const potatoes = [[-168, -127, 28], [-174, -62, 29], [-175, 3, 26], [-173, 64, 24],
    [-161, 154, 31], [-69, 184, 26], [10, 196, 28], [110, 167, 31], [170, 122, 28],
    [173, 54, 25], [177, -14, 28], [171, -83, 26], [162, -141, 30], [7, -171, 30]]
  potatoes.forEach(([x, z, r], i) => {
    tray(`spud${i}`, 'produce', 'Roast potato', 'tin', .0000024 * r ** 3, material, potato(i, r), x, 0, z, i * 2.4)
  })
  for (const [i, [x, z, yaw]] of [[-119, -111, -2.01], [119, -111, -1.13], [-111, 175, 1.76], [62, 186, .96]].entries()) {
    tray(`root${i}`, 'produce', 'Honey roast carrot', 'tin', .048, wet, root(89, 16, 7, i, true), x, 0, z, yaw)
  }
  for (const s of [-1, 1]) {
    const id = s < 0 ? 'L' : 'R'
    const orange = citrus(38, 'wheel', s)
    for (const g of [orange.geometry, ...orange.cuts]) g.rotateX(-.56)
    orange.geometry.computeBoundingBox()
    tray(`wheel${id}`, 'produce', 'Glazed orange slice', 'tin', .038, wet, orange,
      s * 94, -orange.geometry.boundingBox.min.y, -181, -.28 * s)
    const garnishes = [[s * 43, -196], [s * 146, 192], [s * 138, -204]]
    garnishes.forEach(([x, z], i) => tray(`berries${id}${i}`, 'produce', 'Roast cranberries',
      'tin', .012, wet, cranberries(), x, 0, z, .59 * i))
    // Lower tips touch the pan and the longer stems lie over the potatoes.
    const herbs = loose([rosemary(98, 51, 15, -1.17 * s), rosemary(75, 49, -11, -.73 * s)])
    tray(`sprig${id}`, 'produce', 'Roast rosemary', 'tin', .007, fresh, herbs, s * 83, 1, -204, s < 0 ? Math.PI : 0)
    tray(`herb${id}`, 'produce', 'Rosemary stalk', 'tin', .006, fresh,
      rosemary(127, 38, 12, -1.51), s * 162, 1, -40)
  }

  // The carving board faces the cook, not the stove. A row of crosswise cuts
  // continues the taper of the half carrot; only the coins have been laid flat.
  const work = station(add, -276, 24, -80)
  work('board', 'board', 'Maple carving board', 'top', 2.25, wood, board(rng), 0, 0, 0, 0, 'wood')
  work('knife', 'knife', 'Riveted carving knife', 'board', .23, metal, knife(), 2, 0, -126, -.094, 'metal')
  slices.forEach((slice, i) => work(`slice${i}`, 'carving', 'Carved turkey breast', 'board', .043, material,
    slice, 67 + 11 * i, 0, -52 + i * 53, (i - 1) * .19))
  work('carrot', 'produce', 'Half-cut carrot', 'board', .123, fresh, root(143, 21, 16, 1), -84, 0, 84, -.123)
  const stems = [-1, 0, 1].map(i =>
    cord([[-76, 20, 0], [-87, 23 + i * 5, i * 3], [-97, 31 + i * 10, i * 7]], 2.1, 0x6b882c))
  work('whole', 'produce', 'Fresh carrot', 'board', .092, fresh, root(154, 20, 2, 4, false, stems), -73, 0, 141, .04)
  for (let i = 0; i < 5; i++) {
    const r = 16 - i * .78, thick = 8 + 3 * rng(), piece = root(thick, r, r - .69, i).rotateZ(Math.PI / 2)
    work(`coin${i}`, 'produce', 'Carrot round', 'board', .007, fresh, piece, 26 + i * 34,
      thick / 2, 111 + 16 * sin(1.5 * i))
  }
  work('peel', 'produce', 'Carrot peel', 'board', .008, fresh, peel(), -116, 0, -35, -.37)
  work('bunch', 'produce', 'Fresh rosemary', 'board', .012, fresh,
    loose([rosemary(125, 8, 13, -.08), rosemary(101, 12, -4, .23), rosemary(93, 9, -4, -.32)]), -158, 1, 15)

  table('bowl', 'plate', 'Fluted cranberry bowl', 'top', .54, glaze, bowl(), -379, 0, 207, 0, 'ceramic')
  table('sauce', 'produce', 'Cranberry orange relish', 'bowl', .46, wet, relish(rng), -379, 0, 207)
  table('orange', 'produce', 'Juicing orange', 'top', .158, fresh, citrus(44, 'half', 4), -222, 0, 187)
  const leaf = join(bead([0, 70, 0], [6, 2, 5], 0x5b651a),
    cord([[0, 70, 0], [-3, 77, 2], [-7, 79, 6]], 2.3, 0x634828),
    grid(2, 9, (i, j) => {
      const t = j / 9, f = sin(t * Math.PI)
      return [[-5 - 57 * t, 77 + 6 * f - 11 * t + (i === 1 ? 2 * f : 0), 5 + 39 * t + (i - 1) * 17 * f],
        i === 1 ? 0x769c34 : 0x295824]
    }))
  table('fruit', 'produce', 'Clementine', 'top', .19, fresh, citrus(42, 'whole', 9, leaf), -133, 0, 222)
}
