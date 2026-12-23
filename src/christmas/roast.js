import { CatmullRomCurve3, DataTexture, Vector3 } from 'three'
import { bead, cord, face, finish, fracture, grid, join, swatch, turn } from './craft.js'
import { createRng } from '../util/rng.js'

const { cos, sin, abs, floor, min, max } = Math
const pale = 0xffebde, ivory = 0xfff4e3

// One atlas so that the lacquered skin, exposed breast and the new faces of a
// broken bird use the same material. Horizontal repeat closes the skin seam.
function glaze() {
  const rng = createRng(917), size = 512
  function field(n) {
    const samples = Float32Array.from({ length: n * n }, () => rng() - .5)
    return (u, v) => {
      const x = u * n, y = v * n, i = floor(x), j = floor(y)
      const a = x - i, b = y - j, k = (i + 1) % n, t = (j + 1) % n
      return (1 - b) * ((1 - a) * samples[j * n + i] + a * samples[j * n + k]) +
        b * ((1 - a) * samples[t * n + i] + a * samples[t * n + k])
    }
  }
  // A single sample of each noise octave drives colour, oil and relief.
  // The linear texture stores height in R and perceptual roughness in G.
  const oven = field(9), blister = field(49), pore = field(166)
  const surface = new Uint8ClampedArray(size * size * 4)
  let offset = 0
  function texel(color, value, height, roughness) {
    surface[offset] = 255 * height
    surface[offset + 1] = 255 * roughness
    offset += 4
    return [color, value]
  }
  const map = swatch(size, size, (u, v) => {
    if (v > .965) return texel(0xffffff, 1, .5, .53)
    const ripple = blister(u, v), grain = pore(u, v), fleck = rng() - .5
    if (v > .7) {
      // Thin tears come and go inside the bundles. Continuous dark
      // parallel furrows read as timber when the cut fills the screen.
      const strand = u + .024 * sin(v * 18) + .032 * oven(u, v) + .009 * ripple
      const bundle = sin(348 * strand + 3 * sin(32 * u + 9 * v))
      const split = max(0, -bundle - .80 + .63 * grain + .31 * ripple)
      const fibre = sin(1288 * strand + .97 * grain)
      return texel(split > .24 ? 0xffeadd : 0xfffdf9,
        .984 + .036 * fibre + .024 * bundle - .26 * split + .09 * grain + .048 * fleck,
        .54 + .12 * fibre + .16 * bundle + .28 * grain - split, .38 + .21 * ripple - .13 * split)
    }
    const heat = .85 * oven(u, v) + .53 * ripple + .22 * grain
    const bubble = max(0, ripple + grain * .29 - .13)
    const crisp = max(0, -heat - .18)
    const hue = heat < -.25 ? 0xcd865e : heat < .03 ? 0xf6c78f : 0xffe6ad
    const tint = fleck < -.495 ? 0x5a2a13 : grain < -.398 ? 0x9c5936 : hue
    return texel(tint, .96 + .38 * heat + .16 * grain + .10 * fleck,
      .42 + .33 * grain + .13 * fleck + bubble - .38 * crisp, .32 + .46 * crisp + .15 * grain - .28 * bubble)
  })
  const packed = new DataTexture(new Uint8Array(surface.buffer), size, size)
  packed.wrapS = packed.wrapT = map.wrapS
  packed.minFilter = map.minFilter
  packed.magFilter = map.magFilter
  packed.generateMipmaps = packed.needsUpdate = true
  return finish(1, 0, { map, roughnessMap: packed, bumpMap: packed, bumpScale: .00066 })
}

// Keep bone, twine and salt off the dark skin region of the atlas.
function plain(g) {
  g.attributes.uv.array.fill(.98)
  return g
}

// Lofted breast with a low flat keel, a double crown and a real sliced-off
// cheek facing the player (+X). The opening has its own normals and fibre UVs.
function breast(skins, caps) {
  const profile = [
    [-126, 73, 43, 34], [-117, 79, 69, 55], [-94, 84, 89, 76], [-61, 91, 102, 96],
    [-12, 97, 111, 108], [38, 100, 116, 112], [83, 94, 111, 105], [123, 85, 97, 87],
    [152, 78, 73, 64], [171, 75, 44, 40], [178, 71, 16, 14],
  ]
  const path = new CatmullRomCurve3(profile.map(([z, y, x]) => new Vector3(x, y, z)))
  const height = new CatmullRomCurve3(profile.map(([, , , h], i) => new Vector3(i * 36, h, 0)))
  const n = 64, first = 3, last = 15, start = 16, end = 32
  const centers = []
  const rings = Array.from({ length: 41 }, (_, j) => {
    const { x: w, y, z } = path.getPoint(j / 40), h = height.getPoint(j / 40).y
    centers.push([2.6 * sin(j * .21), y - 8, z])
    const row = Array.from({ length: n }, (_, i) => {
      const a = i * turn / n, c = cos(a), s = sin(a), side = c * w
      const fold = 1.8 * sin(a * 7 + j * .42) + .9 * sin(a * 13 - j * .33) + .52 * cos(a * 21 + j * 1.6)
      const x = side + fold * c + 2.6 * sin(j * .21)
      const cleft = s > 0 ? .073 * h * Math.exp(-side * side / 310) : 0
      const top = max(0, y + s * (h + fold) - cleft)
      const tear = j === 9 || j === start || j === end ? 1.4 * sin(7 * a + j) + 1.2 * sin(13 * a) : 0
      return [x, top, z + tear]
    })
    if (j > start && j < end) {
      // Taper back to the skin over the ends of the chef's stroke.
      const reach = min(1, (j - start) / 3, (end - j) / 3)
      for (let i = first + 1; i < last; i++) {
        const t = (i - first) / (last - first)
        for (const axis of [0, 1]) {
          const chord = row[first][axis] * (1 - t) + row[last][axis] * t
          row[i][axis] += reach * (chord - row[i][axis] + .62 * sin(3 * i + j * .78))
        }
      }
    }
    return row
  })
  // Each lobe lifts away from the keel on its own. Use the same stations
  // for the lengthwise tears and the transverse cuts, including every notch.
  const radii = [0, .105, .17, .23, .33, .43, .53, .64, .77, .88, .94, .975, 1]
  function tear(i, j, k) {
    const rim = rings[j][i % n], core = centers[j], r = radii[k]
    const a = i * turn / n, ripple = sin(11 * a + j * .73 + k * .2) + .53 * sin(a * 27 - j + k * 2)
    const w = 4 * r * (1 - r)
    const p = core.map((v, axis) => v + (rim[axis] - v) * r + w *
      (1.2 * ripple + 1.9 * sin(k * 2.9 + a * 6 + j * .89 + axis * 2)))
    const dark = p[1] < core[1] - 4
    const color = k === 12 ? 0x993c14 : k === 11 ? 0xffcb82 : k === 10 ? ivory :
      k === 1 ? 0xdf955d : k === 2 ? 0xb7714b : dark ? 0xd58b6a : ripple < -.99 ? 0xeda87f : pale
    return [p, color, .4 + .0035 * p[0] + .0015 * p[2], .721 + .00104 * p[1]]
  }
  function section(lo, hi, j) {
    const hub = [centers[j]]
    for (let i = lo; i <= hi; i++) hub.push(tear(i, j, 1)[0])
    return join(grid(hi - lo, radii.length - 2, (i, k) => tear(lo + i, j, k + 1)),
      plain(face(hub, 0xe9c69b)))
  }
  const seam = (i, from, to) => grid(to - from, radii.length - 1, (j, k) => tear(i, from + j, k))
  const ranges = [[0, 16], [16, 32], [32, n]]
  const hind = ranges.map(([lo, hi]) => section(lo, hi, 9))
  const fore = ranges.map(([lo, hi]) => section(lo, hi, end))
  const middle = [section(0, 16, start), section(16, 32, start)]
  const ribs = []
  caps.push(hind)
  for (const [from, to] of [[9, start], [start, end]]) {
    const right = seam(0, from, to), keel = seam(16, from, to), left = seam(32, from, to)
    const rear = from === 9 ? hind : middle, front = to === end ? fore : middle
    caps.push([rear[0], front[0], right, keel], [rear[1], front[1], keel, left])
    ribs.push(left, right)
  }
  caps.push([hind[2], fore[2], ...ribs], fore)

  // Derivatives span neighbouring pieces so the uncut skin shows no panel
  // lines. The initial knife stroke alone has a sharp edge and a new grain.
  const across = new Vector3(), along = new Vector3(), tmp = new Vector3()
  function strip(lo, hi, from, to, carved = false) {
    const g = grid(hi - lo, to - from, (i, j) => {
      const a = lo + i, b = from + j, p = rings[b][a % n]
      if (carved) {
        const edge = min(i, hi - a, j, to - b)
        return [p, !edge ? 0xb75a24 : edge === 1 ? ivory : (i + j) % 4 ? pale : 0xf3d7c8,
          .13 + i * .043 + j * .008, .718 + j * .014]
      }
      const c = p[1] < 32 ? 0x91462d : p[1] > 190 ? 0xda8845 : p[1] > 135 ? 0xf0a75d : 0xffc77d
      return [p, c, a / n, .017 + .652 * b / 40]
    })
    if (!carved) for (let b = from; b <= to; b++) for (let a = lo; a <= hi; a++) {
      const i = a % n
      if (b >= start && b <= end && i >= first && i <= last) continue
      across.fromArray(rings[b][(i + 1) % n]).sub(tmp.fromArray(rings[b][(i + n - 1) % n]))
      along.fromArray(rings[min(40, b + 1)][i]).sub(tmp.fromArray(rings[max(0, b - 1)][i]))
      across.cross(along).normalize()
      g.attributes.normal.setXYZ((b - from) * (hi - lo + 1) + a - lo, across.x, across.y, across.z)
    }
    return g
  }
  const rng = createRng(672), stuffing = [plain(face(rings[0].slice().reverse(), 0x572314))]
  // Crusty bread, celery, dried fruit and sage pressed into the cavity.
  for (let i = 0; i < 36; i++) {
    const a = i * 2.4, r = Math.sqrt(i / 36)
    const p = [38 * r * cos(a), 73 + 29 * r * sin(a), -130 + rng() * 4]
    const colors = [0xd88036, 0xffcd7e, 0xc08549, 0x8b2215, 0x829641]
    const chunk = bead([0, 0, 0], [7 + 5 * rng(), 6 + 4 * rng(), 9], colors[i % 5], i % 5 === 3 ? 9 : 6)
    const pos = chunk.attributes.position
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k)
      const gain = 1.38 - .044 * max(abs(x), abs(y), abs(z))
      pos.setXYZ(k, x * gain, y * gain, z * gain)
    }
    chunk.computeVertexNormals()
    if (i % 5 >= 3) plain(chunk)
    else for (let k = 0; k < pos.count; k++) chunk.attributes.uv.setY(k, .13 + .4 * chunk.attributes.uv.getY(k))
    stuffing.push(chunk.rotateZ(a).translate(...p))
  }
  const sections = [join(...stuffing, strip(0, n, 0, 9)),
    strip(0, 16, 9, start), strip(16, 32, 9, start),
    join(strip(0, first, start, end), strip(first, last, start, end, true), strip(last, 16, start, end)),
    strip(16, 32, start, end), strip(32, n, 9, end),
    join(strip(0, n, end, 40), plain(face(rings[40], 0xc46826)))]
  const seasoned = sections.map(g => [g])
  for (let k = 0; k < 208; k++) {
    const i = 2 + floor(29 * rng()), j = 2 + floor(36 * rng())
    if (j >= start && j <= end && i >= first && i <= last) continue
    if (j === 9 || j === start || j === end || i === 16) continue
    const p = rings[j][i], a = turn * i / n, bubble = k % 3 === 0
    const color = bubble ? 0xd17b35 : [0x754321, 0x373316, 0x502415, ivory][k % 4]
    const size = bubble ? [2 + rng() * 2.6, 1.1 + rng(), 3.6] : [.62 + rng(), .81, k % 4 === 1 ? 4.6 : 1.37]
    const fleck = plain(bead([0, 0, 0], size, color, bubble ? 7 : 5))
    fleck.rotateY(rng() * 3).rotateZ(a - Math.PI / 2).translate(...p)
    const piece = j < 9 ? 0 : j > end ? 6 : (j < start ? 1 : 3) + (i > 16 ? 1 : 0)
    seasoned[piece].push(fleck)
  }
  for (const fragments of seasoned) skins.push(join(...fragments))
}

// Elliptical muscle rings normal to a curved centreline. The small end faces
// close the joints even when the wing or drumstick comes away in one piece.
function joint(profile, colors, cut) {
  const n = 22, last = profile.length - 1
  const centers = profile.map(([x, y, z]) => new Vector3(x, y, z))
  const rows = centers.map((center, j) => {
    const tangent = centers[min(last, j + 1)].clone().sub(centers[max(0, j - 1)]).normalize()
    const across = new Vector3(tangent.z, 0, -tangent.x).normalize()
    const up = tangent.clone().cross(across)
    return Array.from({ length: n }, (_, i) => {
      const a = i * turn / n, r = 1 + .031 * sin(a * 4 + j * 1.4)
      return center.clone().addScaledVector(across, r * cos(a) * profile[j][3])
        .addScaledVector(up, r * sin(a) * profile[j][4]).toArray()
    })
  })
  function close(j) {
    const [x, , z] = centers[j].clone().sub(centers[j ? j - 1 : 1]).toArray()
    return plain(face(rows[j], colors[j], [abs(z) > abs(x) ? 0 : 2, 1]))
  }
  const strip = (lo, hi) => grid(n, hi - lo, (i, j) => [
    rows[j + lo][i % n], colors[j + lo], i / n, .037 + (j + lo) / last * .62], true)
  if (!cut) return join(strip(0, last), close(0), close(last))
  // A torn drumstick exposes the shaft, its dark marrow, then red muscle,
  // connective tissue and the thin toasted outer layer on both mating faces.
  const bone = centers[cut].clone().add(new Vector3(0, -4, -3))
  const bands = [[.10, 0xbb7552], [.125, ivory], [.18, pale], [.22, 0x9f5237],
    [.4, 0xd18562], [.57, 0xe19c78], [.7, 0xbf6649], [.85, 0xf5b389], [.94, ivory], [1, 0xbb5923]]
  function tissue(i, j) {
    const [r, c] = bands[j], a = (i % n) * turn / n
    const p = bone.clone().lerp(new Vector3(...rows[cut][i % n]), r)
    p.z += r * (1 - r) * (7 * sin(a * 6) + 4 * cos(a * 9 + j))
    return [p.toArray(), c, .1 + p.x * .007, .722 + .0012 * p.y]
  }
  const core = Array.from({ length: n }, (_, i) => tissue(i, 0)[0])
  return { base: join(close(0), strip(0, cut)), tip: join(strip(cut, last), close(last)),
    cap: join(grid(n, bands.length - 1, tissue, true), plain(face(core, 0x87422c))) }
}

function string(points, r) {
  const g = cord(points, r, 0xf3cd91, points.length * 3, 6)
  const position = g.attributes.position
  const ends = [0, position.count - 7].map(start => {
    const p = Array.from({ length: 6 }, (_, k) => new Vector3().fromBufferAttribute(position, start + k).toArray())
    const normal = new Vector3().subVectors(new Vector3(...p[0]), new Vector3(...p[3]))
      .cross(new Vector3().subVectors(new Vector3(...p[1]), new Vector3(...p[4]))).toArray().map(abs)
    const axis = normal.indexOf(max(...normal))
    return face(p, 0xf3cd91, [(axis + 1) % 3, (axis + 2) % 3])
  })
  return plain(join(g, ...ends))
}

function limbs(side) {
  const mirror = rows => rows.map(([x, y, z, w, h]) => [side * x, y, z, w, h])
  const thigh = joint(mirror([
    [85, 61, 24, 18, 21], [92, 57, -4, 41, 45], [96, 56, -37, 51, 55],
    [94, 57, -67, 48, 55], [90, 69, -98, 41, 40], [83, 81, -114, 17, 14],
  ]), [0x9b4927, 0xe89345, 0xfcb059, 0xffbf70, 0xe2914a, 0xb4501c])
  const leg = joint(mirror([
    [107, 73, -61, 24, 25], [104, 87, -79, 42, 40], [93, 103, -101, 49, 48],
    [78, 119, -119, 44, 42], [60, 128, -134, 34, 33], [45, 138, -148, 23, 24],
    [26, 148, -163, 16, 16], [18, 154, -169, 17, 17], [14, 156, -173, 11, 11],
  ]), [0xc06326, 0xee9635, 0xffb663, 0xe99145, 0xeb9544, 0xfcc87a, 0xffcc87, 0xc46426, pale], 3)
  const knuckle = [leg.tip, truss(side)]
  for (const dy of [-5, 5]) knuckle.push(plain(bead([side * 13, 160 + dy, -177], [10, 9, 11], pale, 12)))
  // Folded wing, the singed flat returning over the plump shoulder.
  const wing = joint(mirror([
    [74, 53, 23, 16, 16], [98, 44, 39, 31, 34], [114, 44, 67, 33, 39],
    [123, 43, 94, 28, 34], [123, 43, 116, 22, 25], [111, 49, 135, 14, 15],
    [99, 55, 145, 9, 9],
  ]), [0xb35d22, 0xffb152, 0xffc05e, 0xd67830, 0xc67023, 0xd58c47, 0x8f3918], 1)
  const flat = joint(mirror([
    [111, 46, 135, 15, 15], [121, 59, 129, 20, 16], [133, 73, 110, 18, 15],
    [134, 85, 85, 13, 12], [120, 94, 65, 10, 10], [103, 98, 59, 5, 6],
  ]), [0x953817, 0xce6627, 0xe68832, 0xcd5c14, 0x943518, 0x753012])
  return { thigh: join(thigh, leg.base), drum: join(...knuckle), cap: leg.cap,
    shoulder: wing.base, wing: join(wing.tip, flat), socket: wing.cap }
}

// Split the butcher's twine at the knot rather than pulling a ring through
// the opposite leg when just one of the drumsticks comes away.
function truss(side) {
  const ties = []
  for (const z of [-163, -166, -169]) {
    const path = Array.from({ length: 11 }, (_, i) => {
      const a = (i - 5) * turn / 20
      return [side * (42 * cos(a) + .18), 150 + 17 * sin(a), z + 8 * sin(a)]
    })
    ties.push(string(path, 1.45))
  }
  ties.push(string([[0, 167, -158], [side * 22, 182, -160], [side * 30, 183, -150],
    [side * 23, 174, -145], [0, 166, -158], [side * 20, 169, -164], [side * 45, 148, -168]], 1.6))
  return join(...ties)
}

function cutlet(k) {
  // Tapered, uneven knife strokes. Only one side retains skin. The shallow
  // ridges run all the way through the two halves of a pulled slice.
  const n = 18, m = 14, split = 8 + k
  function sample(i, j, t) {
    const u = i / n, v = j / m, a = 2.2 * u + k
    const w = 6 + (16.7 + sin(k * 4)) * Math.pow(sin(u * Math.PI), .6)
    const tear = i === split ? 2.3 * sin(j * 1.7 + t) + .95 * cos(j * 3.4) : 0
    const x = 98 * (u - .5) + (2.2 + 4 * u) * (v - .5) + tear + .7 * sin(j + a)
    const z = (2 * v - 1) * w + 2.3 * sin(5 * u + k) + .65 * sin(3 * i + j)
    const y = t * (8.5 + 2 * sin(a) + 1.1 * cos(v * 7 + a) + .73 * sin(i * 2 + 3 * v))
    const c = !j ? 0xd27932 : j === 1 ? ivory : j === m ? 0xeaa971 : (i + k) % 5 ? pale : 0xffc999
    return [[x, y, z], c, .47 + .007 * x + .002 * z, .83 + .0036 * z + .001 * y]
  }
  const skins = []
  for (const [from, to] of [[0, split], [split, n]]) {
    const parts = []
    for (const t of [0, 1]) parts.push(grid(to - from, m, (i, j) => sample(i + from, j, t)))
    for (const j of [0, m]) parts.push(grid(to - from, 3, (i, l) => {
      const p = sample(i + from, j, l / 3)
      return j ? p : [p[0], 0xfca04e, (i + from) / n, .15 + .06 * l]
    }))
    parts.push(grid(m, 3, (j, l) => sample(from ? to : from, j, l / 3)))
    skins.push(join(...parts))
  }
  const seam = grid(m, 3, (j, l) => sample(split, j, l / 3))
  return fracture(skins, [[seam], [seam]])
}

export default function roast() {
  const skins = [], caps = []
  breast(skins, caps)
  const frame = 5, shoulders = []
  for (const s of [-1, 1]) {
    const { thigh, drum, cap, wing, shoulder, socket } = limbs(s)
    shoulders.push(shoulder)
    caps[frame].push(socket)
    skins.push(thigh, drum, wing)
    caps.push([cap], [cap], [socket])
  }
  skins[frame] = join(skins[frame], ...shoulders)
  const bird = fracture(skins, caps)
  // Rest-space marrow paths follow the bent shafts, not their bounding
  // boxes. The shoulder socket belongs to the keel; the knee belongs to
  // the thigh. This metadata persists on both banks of a live cut.
  const keel = [[0, 71, -85], [0, 92, 12], [0, 87, 76], [0, 66, 134]]
  const sections = [{ kind: 'stuffing' }, ...Array.from({ length: frame + 1 }, () => ({ kind: 'breast', path: keel }))]
  for (const s of [-1, 1]) {
    const line = path => path.map(([x, y, z]) => [s * x, y, z])
    const knee = line([[85, 61, 24], [96, 56, -37], [104, 83, -79], [78, 115, -122]])
    const shin = line([[78, 115, -122], [45, 137, -148], [14, 156, -173]])
    const wing = line([[98, 44, 39], [123, 43, 94], [111, 49, 135], [134, 85, 85]])
    sections.push({ kind: 'leg', path: knee, joint: 'thigh' }, { kind: 'leg', path: shin, joint: 'drum' },
      { kind: 'wing', path: wing, joint: 'wing' })
  }
  for (const [i, cut] of bird.cuts.entries()) cut.userData.tissue = sections[i]
  return { bird, material: glaze(), slices: [0, 1, 2].map(cutlet) }
}
