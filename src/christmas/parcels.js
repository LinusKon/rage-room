import { CatmullRomCurve3, Color, Vector3 } from 'three'
import { bead, box, cord, face, finish, grid, join, swatch, turn } from './craft.js'
import { carton, deck, wrapping } from './boxboard.js'

const pearl = 0xffedc5, gilt = 0xf3bd61, pine = 0x145e49, wine = 0xab1833
const packages = [
  // x, z, yaw, width, depth, finished height, ground, print, paper, ink, ribbon
  [-1.429, 4.165, -.074, .232, .318, .209, 0, 'plaid', pine, gilt, wine],
  [-1.046, 4.154,  .110, .364, .303, .138, .012, 'fir', pearl, pine, wine],
  [ -.595, 4.220, -.170, .338, .356, .312, .012, 'snow', wine, gilt, gilt],
  [ -.996, 4.472,  .030, .360, .140, .177, .012, 'snow', 0x114a50, pearl, gilt],
  [-1.046, 4.850, -.105, .283, .344, .209, 0, 'fir', 0xd19a5a, wine, pine],
  [ -.630, 4.856,  .176, .403, .425, .192, 0, 'plaid', wine, pearl, gilt],
]

// Return the fabric at the selvedge. UVs run with the weave around the loop,
// not through projection space, including the two raised lines of stitching.
function band(divisions, width, color, sample) {
  const stops = [-1, -.98, -.923, -.88, -.78, -.4, 0, .4, .78, .88, .923, .98, 1]
  const shades = [.45, .95, 1.69, .66, 1.03, .91, 1.14, 1, .93, .7, 1.65, .94, .47]
    .map(k => new Color(color).multiplyScalar(k))
  return grid(stops.length - 1, divisions, (i, j) => {
    const a = stops[i], edge = Math.abs(a)
    const crown = edge === 1 ? -.008 : edge > .9 ? .009 : (1 - a * a) * .041
    return [sample(j, a, crown * width), shades[i], a * .5 + .5, j * .46]
  })
}

function silk(path, width, color, divisions, twist = 0, notch = false) {
  const curve = new CatmullRomCurve3(path.map(p => new Vector3(...p)))
  let p, tangent, normal, across, pinch
  return band(divisions, width, color, (j, a, arch) => {
    const t = j / divisions
    if (a === -1) {
      p = curve.getPoint(t)
      tangent = curve.getTangent(t)
      across = new Vector3(0, 0, 1).applyAxisAngle(tangent, twist * Math.sin(t * Math.PI))
      normal = new Vector3().crossVectors(across, tangent).normalize()
      across.crossVectors(tangent, normal)
      pinch = Math.max(0, 1 - t * 4, notch ? 0 : 4 * t - 3)
    }
    const pleat = width * pinch * Math.cos(a * turn) * .085
    const point = p.clone().addScaledVector(across, a * width * (.5 - .21 * pinch)).addScaledVector(normal, arch + pleat)
    if (notch && j === divisions) point.addScaledVector(tangent, (Math.abs(a) - 1) * width * .39)
    return point.toArray()
  })
}

function wrap(length, h, lip, width, color, cross) {
  const x = length / 2, e = .00076, lift = cross ? .0021 : 0
  // Draw the second length through the knot on a slight bias; the two
  // opposite verticals stay straight rather than twisting around the box.
  const bias = cross ? .103 * x : 0
  const folds = [[x - .004 + e, .002, 0], [x - .004 + e, lip - .013, 0], [x - .003, lip - .007, 0],
    [x + e, lip + .001, 0], [x + e, h - .002, 0], [x + .00028, h + .00028, .785], [x - .002, h + e, Math.PI / 2]]
  const sides = [-1, 1].map(s => band(folds.length - 1, width, color, (j, a, arch) => {
    const [u, v, angle] = folds[j]
    return [s * (u + Math.cos(angle) * arch), v + Math.sin(angle) * arch, s * (bias - a * width / 2)]
  }))
  const span = band(8, width, color, (j, a, arch) => {
    const u = (j / 4 - 1) * (x - .002)
    return [u, h + e + arch + lift * Math.max(0, 1 - Math.abs(u) / (width * 1.6)), a * width / 2 + bias * u / (x - .002)]
  })
  const geometry = join(...sides, span)
  // The positive end (cut 1) runs down wall 1 (+X), or wall 0 (-Z)
  // after the cross strap's quarter turn. Cut 0 is the opposite end.
  geometry.userData.bandSide = cross ? 0 : 1
  return { geometry, cuts: [...sides, span] }
}

function rosette(width, rgb, seed) {
  const parts = []
  for (const s of [-1, 1]) {
    const size = 1 + .106 * Math.sin(seed + 2 * s)
    const loop = silk([[0, .57, 0], [s * 1.14, 1.06, .06], [s * 2.08, 1.32, .18],
      [s * 2.51, .78, .22], [s * 2.24, .29, .12], [s * 1.48, .16, 0], [s * .25, .365, 0]], 1, rgb, 22, s * .7)
    parts.push(loop.scale(size, size, 1).rotateY(s === 1 ? -.18 : -.052))
    const tail = silk([[0, .28, 0], [s * .92, .07, .05], [s * 1.9, .32, -.09],
      [s * 2.37, .155, -.04], [s * 2.8, .082, .1]], .87, rgb, 13, s * .35, true)
    parts.push(tail.rotateY(s === 1 ? .89 : .57))
  }
  const knot = band(16, .885, rgb, (j, a, arch) => {
    const angle = turn * j / 16, r = .45 + arch + .032 * Math.sin(a * 4 + angle)
    return [a * .44 + .082 * Math.sin(angle), .474 + r * Math.cos(angle), 1.08 * r * Math.sin(angle)]
  })
  parts.push(knot)
  for (const g of parts) g.scale(width, width, width)
  return { geometry: join(...parts), cuts: parts }
}

// Thread a punched and crimped manila tag. Each radial column starts at the
// actual eyelet and ends on a clipped corner or a straight portion of card.
function giftTag() {
  const outline = [[-.011, 0], [-.004, -.017], [.057, -.017], [.059, -.015],
    [.059, .015], [.057, .017], [-.004, .017], [-.011, 0]]
  const perimeter = outline.slice(1).flatMap(([x, z], i) => {
    const [a, b] = outline[i]
    const n = i === 1 || i === 5 ? 7 : i === 3 ? 2 : 4
    return Array.from({ length: n }, (_, j) => [a + (x - a) * j / n, b + (z - b) * j / n])
  })
  const at = (x, z, y) => [.056 + x, .0043 + y - x * .042, z]
  const layers = [[0, 0, 0xd5ad73], [0, .00075, 0xf8dca6], [.0044, .00075, 0xffedc5],
    [.0039, .0012, 0xc48d40], [.002, .0012, 0xf1bf70], [.002, 0, 0x81441e]]
  const card = grid(perimeter.length, layers.length - 1, (i, j) => {
    const [x, z] = perimeter[i % perimeter.length], [r, y, ink] = layers[j]
    const k = r ? r / Math.hypot(x, z) : 1
    return [at(x * k, z * k, y), ink]
  }, true)
  const back = grid(perimeter.length, 1, (i, j) => {
    const [x, z] = perimeter[i % perimeter.length], k = j ? 1 : .002 / Math.hypot(x, z)
    return [at(x * k, z * k, 0), 0xc99555]
  })
  const thread = cord([[0, .012, -.006], [.026, .008, .006], [.048, .009, .002], [.056, .006, 0],
    [.056, .003, 0], [.044, .0029, -.003], [.038, .007, -.007], [.019, .012, -.005]], .00067, gilt, 20)
  const holly = [-1, 1].map(s => {
    const shape = [[0, 0], [3, -4], [7, -4], [10, -9], [14, -8], [18, -11],
      [17, -5], [19, -2], [13, -1], [11, 3], [6, 1], [4, 3]]
    return face(shape.map(([a, b]) => at(.031 + s * a / 1000, s * b / 1000, .00086)), pine, [0, 2])
  })
  const berries = [[.029, .002], [.035, .003], [.032, -.003]].map(([x, z]) => bead(at(x, z, .001), [.003, .001, .003], wine))
  return join(card, back, thread, ...holly, ...berries)
}

// Revolved profiles keep a small rolled highlight on the enamel rims, wooden
// wheels and end grain. The end discs and profile share the exact perimeter.
function turned(profile, n = 20) {
  const point = (i, [r, y]) => [r * Math.cos(i * turn / n), y, -r * Math.sin(i * turn / n)]
  const skin = grid(n, profile.length - 1, (i, j) => [point(i, profile[j]), profile[j][2]], true)
  const ends = [profile[0], profile.at(-1)].map((row, j) =>
    face(Array.from({ length: n }, (_, i) => point(j ? i : n - i, row)), row[2], [0, 2]))
  return join(skin, ...ends)
}

const maple = 0xd79655, ebony = 0x3a2420, brass = 0xf3c474
function engine(red) {
  const trim = red ? wine : pine, paint = red ? 0x244941 : 0x971c24
  const parts = [box([0, 38, 0], [242, 19, 76], maple), box([-71, 67, 0], [77, 39, 80], trim),
    box([-71, 126, 0], [91, 10, 96], paint)]
  for (const side of [-1, 1]) {
    for (const x of [-99, -44]) parts.push(box([x, 104, side * 32], [13, 35, 13], maple))
    for (const x of [-82, -16, 68]) {
      const wheel = turned([[25, 0, ebony], [29, 3, ebony], [29, 14, trim], [26, 17, trim],
        [21, 17, brass], [19, 18, maple], [10, 18, trim], [8, 22, ebony]])
      parts.push(wheel.rotateX(side * Math.PI / 2).translate(x, 29, side * 38))
    }
  }
  const boiler = turned([[26, 0, ebony], [29, 4, paint], [29, 50, paint], [30, 51, brass],
    [30, 56, brass], [29, 57, paint], [29, 131, paint], [31, 134, ebony], [30, 141, ebony],
    [19, 142, maple], [12, 145, brass]], 24)
  const stack = turned([[17, 0, ebony], [11, 8, ebony], [11, 22, trim], [21, 36, trim], [21, 42, brass], [14, 43, ebony]])
  parts.push(boiler.rotateZ(-Math.PI / 2).translate(-33, 76, 0), stack.translate(68, 99, 0),
    bead([4, 105, 0], [13, 14, 13], brass, 12))
  return join(...parts)
}

function drum(red) {
  const paint = red ? wine : pine
  const drum = turned([[94, 0, maple], [98, 2, maple], [98, 10, brass], [94, 12, maple],
    [93, 13, paint], [93, 89, paint], [94, 90, maple], [98, 92, brass], [98, 100, maple],
    [95, 102, maple], [89, 102, brass], [88, 99, pearl]], 36)
  const star = face(Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 23 : 58
    return [r * Math.sin(i * turn / 10), 99.18, r * Math.cos(i * turn / 10)]
  }), paint, [0, 2])
  const lacing = []
  const end = i => [96 * Math.cos(i * turn / 18), i % 2 ? 92 : 10, 96 * Math.sin(i * turn / 18)]
  for (let i = 0; i < 18; i++) {
    lacing.push(cord([end(i), end(i + 1)], 1.62, pearl, 1), bead(end(i), [4.1, 4.1, 4.1], brass, 6))
  }
  return join(drum, star, ...lacing)
}

export function parcels(add) {
  const weave = swatch(64, 64, (u, v) => [0xffffff, .93 + .042 * Math.cos(turn * (23 * u + 3 * v)) + .028 * Math.sin(turn * 28 * v)])
  const satin = finish(.285, .29, { map: weave }), card = finish(.68), lacquer = finish(.37, .034)
  packages.forEach(([x, z, yaw, w, d, h, floor, pattern, base, ink, ribbon], i) => {
    const key = `gift${i + 1}`, width = Math.min(.041, Math.min(w, d) * .135)
    const paper = wrapping(pattern, base, ink)
    const lip = h - Math.min(.047, h * .23)
    const put = (type, parent, label, kind, mass, material, model, angle = 0, lift = 0) => {
      for (const geo of [model.geometry, ...model.cuts ?? []]) geo.rotateY(yaw + angle).translate(x, floor + lift, z)
      add({ key: type === 'gift' ? key : `${key}-${type}`, type: type === 'sash' ? 'ribbon' : type,
        parent, label, kind, mass, material, ...model })
    }
    put('gift', 'floor', 'Wrapped present', 'paper', .29, paper, carton(w - .008, d - .008, 0, lip, false, i))
    put('lid', key, 'Gift box lid', 'paper', .078, paper, carton(w, d, lip, h, true, i))
    put('ribbon', `${key}-lid`, 'Satin ribbon', 'fabric', .011, satin, wrap(w, h, lip, width, ribbon, false))
    put('sash', `${key}-lid`, 'Cross ribbon', 'fabric', .011, satin, wrap(d, h, lip, width, ribbon, true), Math.PI / 2)
    put('bow', `${key}-sash`, 'Silk bow', 'fabric', .018, satin, rosette(width, ribbon, i), -.32 + .13 * (i % 3), h + .0026)
    put('tag', `${key}-bow`, 'Holly gift tag', 'paper', .003, card, { geometry: giftTag() }, i === 3 ? -.34 : -1.04, h)
    const train = i === 2 || i === 3 || i === 4
    const toy = train ? engine(i === 2) : drum(i !== 1)
    const scale = train ? Math.min((w - .032) / 242, (d - .028) / 120, (h - .022) / 142) :
      Math.min((Math.min(w, d) - .04) / 201, (h - .024) / 102)
    toy.scale(scale, scale, scale)
    put('toy', key, train ? 'Wooden locomotive' : 'Painted toy drum', 'wood', train ? .43 : .31,
      lacquer, { geometry: toy }, train && i !== 3 ? -.16 : 0, deck)
  })
}
