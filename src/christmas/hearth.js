import { bead, box, cord, face, finish, fracture, grid, join, swatch, turn } from './craft.js'

const cream = 0xffedcf, gold = 0xf0bf66, brass = 0xb37432, patina = 0x70432b
const red = 0xbb1d31, pine = 0x145444, ink = 0x102e36, white = 0xffffff
const top = 1.55, ledge = 'mantel', wall = 1.01

function support(x) {
  const scroll = [[x, 1.365, 1.035], [x, 1.401, 1.10], [x, 1.43, 1.201], [x, 1.486, 1.249],
    [x, 1.499, 1.22], [x, 1.48, 1.206], [x, 1.47, 1.218]]
  const pieces = [box([x, 1.416, wall + .008], [.062, .172, .016], patina),
    box([x, 1.497, 1.15], [.046, .012, .248], brass), cord(scroll, .009, brass, 18, 7),
    cord([[x, 1.348, 1.03], [x, 1.38, 1.032], [x, 1.46, 1.064], [x, 1.491, 1.143]], .013, brass, 9, 8)]
  for (const y of [1.357, 1.474]) for (const side of [-1, 1]) {
    pieces.push(bead([x + side * .019, y, 1.026], [.0055, .0055, .003], gold))
  }
  return join(...pieces)
}

function shelf() {
  const oak = swatch(512, 128, (u, v) => {
    const wave = Math.sin(turn * u), grain = 56 * v + Math.sin(turn * v * 3 + 2 * wave) * 1.13 + .74 * wave
    const pores = Math.sin(211 * u + 3141 * v) * Math.sin(510 * u - 1293 * v)
    return [0x9a5430, .95 + .087 * Math.sin(grain * turn) + .12 * Math.sin(grain * .69) + .066 * pores]
  })
  // Reverse ogee under the lip. Break lines wander along the end grain, then
  // continue round the moulding so every splinter meets its neighbour.
  const profile = [[1.01, -.047], [1.282, -.047], [1.29, -.044], [1.292, -.036],
    [1.297, -.032], [1.304, -.031], [1.309, -.026], [1.31, -.022], [1.31, -.019],
    [1.307, -.018], [1.307, -.015], [1.31, -.014], [1.31, -.006], [1.305, 0],
    [1.27, 0], [1.222, 0], [1.203, 0], [1.154, 0], [1.107, 0], [1.082, 0], [1.01, 0]]
  const edges = [-2.035, -1.749, -1.424, -1.178, -.78, -.505]
  const contour = k => profile.map(([z, y], j) => {
    const offset = k > 0 && k < edges.length - 1 ? .032 * Math.sin(17 * j + k) + .044 * Math.sin(31 * z + k) : 0
    return [edges[k] + offset, top + y, z]
  })
  const skins = [], caps = []
  for (let i = 0; i < edges.length - 1; i++) {
    const ends = [contour(i), contour(i + 1)]
    const outer = grid(profile.length, 1, (j, k) => {
      const p = ends[1 - k][j % profile.length]
      const tone = j === 9 || j === 10 ? 0x482f26 : j === 7 || j === 11 ? 0xffc56a : white
      return [p, tone, p[0] / .86, (p[2] - p[1]) / .274]
    })
    const [start, end] = ends.map(p => (p[11][0] + p[12][0]) / 2)
    const left = face(ends[0], 0xf9cab0, [2, 1]), right = face(ends[1].reverse(), 0xf9cab0, [2, 1])
    const trim = [], breaks = []
    if (i === 0) trim.push(left)
    else breaks.push(left)
    if (i === edges.length - 2) trim.push(right)
    else breaks.push(right)
    // A string of maple lozenges let into the frieze above the groove.
    for (let x = -1.982; x < -.52; x += .084) {
      if (x < start || x >= end) continue
      trim.push(face([[x - .014, 1.54, 1.3103], [x, 1.5365, 1.3103], [x + .014, 1.54, 1.3103],
        [x, 1.5435, 1.3103]], 0xffe7ac))
    }
    skins.push(join(outer, ...trim))
    caps.push(breaks)
  }
  return { ...fracture(skins, caps), material: finish(.43, 0, { map: oak }) }
}

function hook(x) {
  return join(bead([x, 1.525, 1.31], [.021, .02, .007], patina, 12),
    bead([x, 1.525, 1.316], [.016, .016, .005], gold),
    cord([[x, 1.525, 1.317], [x, 1.51, 1.333], [x, 1.477, 1.345],
      [x, 1.469, 1.378], [x, 1.476, 1.395], [x, 1.504, 1.404]], .0067, brass, 13, 8),
    bead([x, 1.505, 1.404], [.0125, .0125, .0125], gold, 10))
}

const motifs = [
  ['...#...#...', '.#..#.#..#.', '..#.###.#..', '#..#.#.#..#', '.##.###.##.',
    '..###.###..', '.##.###.##.', '#..#.#.#..#', '..#.###.#..', '.#..#.#..#.', '...#...#...'],
  ['.....#.....', '....###....', '...#####...', '.....#.....', '...#####...',
    '..#######..', '....###....', '..#######..', '.#########.', '.....#.....', '....###....'],
  ['...........', '..##...##..', '.####.####.', '###########', '###########',
    '.#########.', '..#######..', '...#####...', '....###....', '.....#.....', '...........'],
]

function wool(base, contrast, style) {
  const cuff = style === undefined
  const map = swatch(512, cuff ? 128 : 512, (u, v) => {
    const a = u * 68, b = v * (cuff ? 14 : 64)
    const dx = Math.abs(a % 1 - .5), dy = (b + dx * 1.4) % 1
    const strand = .91 - .116 * Math.cos(dy * turn) - .048 * Math.cos(a * turn * 2) + .055 * Math.sin(218 * a + 19 * dy)
    const col = (Math.floor(a) + 5) % 17, row = Math.floor(b)
    const zig = Math.abs(Math.floor(a) % 6 - 3)
    let color = base
    if (cuff) {
      if (row === 2 || row === 11 || (row === 4 && col % 2)) color = contrast
    } else if (row >= 54 || (row > 31 && row < 48 && Math.abs(u - .5) < .14 * Math.sin(Math.PI * (row - 31) / 17))) {
      color = contrast
    } else if (row === 51 || row === 2 || row === 25 || row === 33) color = gold
    else if (row === 4 || row === 23 || row === 31 || row === 49 || row === 52 || row === 28 + zig || row === 28 - zig ||
      (row >= 8 && row < 19 && motifs[style][row - 8][col] === '#') ||
      ((row === 6 || row === 21) && col % 2 === 0) ||
      (row >= 36 && row <= 46 && Math.abs(col - 8) + Math.abs(row - 41) === 5) ||
      (row > 37 && row < 45 && (Math.floor(a) + row) % 8 === 0)) color = contrast
    return [color, strand]
  })
  return finish(.97, 0, { map })
}

// Paired inseam/outseam coordinates form the crook of the heel and the lifted
// foot. The last column is a knitted row, not a distance along the tube.
const leg = [
  [-.054, -.158, .108, -.158, .047, 0], [-.06, -.192, .114, -.19, .053, 2],
  [-.057, -.217, .11, -.213, .055, 4], [-.058, -.244, .107, -.246, .054, 7],
  [-.056, -.286, .108, -.292, .058, 12], [-.06, -.323, .101, -.33, .055, 16],
  [-.058, -.365, .098, -.362, .052, 20], [-.066, -.398, .097, -.395, .056, 24],
  [-.064, -.423, .096, -.416, .055, 27], [-.073, -.449, .098, -.434, .055, 30],
  [-.083, -.49, .102, -.449, .057, 33], [-.084, -.533, .11, -.461, .062, 36],
  [-.068, -.57, .123, -.464, .06, 39], [-.036, -.604, .139, -.46, .058, 42],
  [.015, -.627, .155, -.452, .061, 45], [.072, -.623, .176, -.443, .059, 48],
  [.115, -.609, .198, -.432, .057, 51], [.162, -.589, .223, -.425, .055, 54],
  [.214, -.563, .249, -.426, .049, 57], [.254, -.536, .27, -.444, .041, 60],
  [.272, -.51, .279, -.464, .023, 62], [.279, -.493, .28, -.481, .006, 63],
]

function sock(length, tilt) {
  const n = 32
  function stitch(i, j) {
    const [ax, ay, bx, by, depth, row] = leg[j]
    const angle = turn * i / n, t = .5 + .5 * Math.cos(angle)
    const fold = Math.sin(4 * angle + 7 * j) * .0017
    const calf = row > 2 && row < 37 ? .023 * Math.sin(Math.PI * (row - 2) / 35) : 0
    const x = ax + (bx - ax + calf) * t + tilt * (row / 64)
    const y = (ay + (by - ay) * t) * length + fold
    const z = Math.sin(angle) * (depth + fold) + .009 * Math.sin(row * .12)
    return [[x, y, z], white, i / n, row / 64]
  }
  const edges = [0, 4, 9, 13, 17, leg.length - 1]
  const skins = [], caps = []
  for (let i = 1; i < edges.length; i++) {
    const a = edges[i - 1], b = edges[i]
    const panel = grid(n, b - a, (k, j) => stitch(k, j + a), true)
    const seam = j => {
      const ring = Array.from({ length: n }, (_, k) => stitch(k, j)[0])
      const [ax, ay, bx, by] = leg[j]
      return face(j === a ? ring.reverse() : ring, 0xeac29d, [Math.abs(bx - ax) > Math.abs(by - ay) ? 0 : 1, 2])
    }
    skins.push(b === leg.length - 1 ? join(panel, seam(b)) : panel)
    caps.push(b === leg.length - 1 ? [seam(a)] : [seam(a), seam(b)])
  }
  return fracture(skins, caps)
}

function cuff(length) {
  const rows = [[.075, -.175, .041], [.083, -.186, .049], [.096, -.186, .06], [.101, -.174, .064],
    [.102, -.12, .064], [.097, -.103, .061], [.087, -.097, .052], [.079, -.101, .044], [.075, -.12, .041], [.075, -.175, .041]]
  const roll = grid(68, rows.length - 1, (i, j) => {
    const [rx, y, rz] = rows[j], a = -turn * i / 68
    const rib = (i % 2) * .0027
    return [[.026 + (rx + rib) * Math.cos(a), y * length + .004 * Math.cos(a * 3), (rz + rib) * Math.sin(a)],
      i % 2 ? white : 0xe3d7c8, i / 68, [0, .02, .06, .14, .81, .93, .98, 1, 1, 1][j]]
  }, true)
  const loop = cord([[-.018, -.12 * length, .043], [-.012, -.07, .018], [-.008, -.042, .01],
    [0, -.034, .003], [.01, -.044, -.007], [.017, -.079, -.021], [.021, -.115 * length, -.049]], .0085, white, 14, 8)
  const stitch = []
  for (let k = 0; k < 30; k++) {
    const arc = [.1, .43, .78].map(f => {
      const a = turn * (k + f) / 30
      return [.026 + .103 * Math.cos(a), -.169 * length + .004 * Math.cos(a * 3), .066 * Math.sin(a)]
    })
    stitch.push(cord(arc, .00175, 0xdfaf67, 2, 4))
  }
  const hem = join(roll, ...stitch)
  return { geometry: join(hem, loop), cuts: [hem, loop] }
}

// Lathe axis +Y, profile ordered from foot to rim and back down the inside.
function turned(profile, n = 24) {
  const sample = (i, j) => {
    const [r, h, color] = profile[j], a = turn * i / n
    return [[r * Math.cos(a), h, -r * Math.sin(a)], color]
  }
  const disk = j => {
    const edge = Array.from({ length: n }, (_, i) => sample(i, j)[0])
    return face(j ? edge : edge.reverse(), profile[j][2], [0, 2])
  }
  return join(grid(n, profile.length - 1, sample, true), disk(0), disk(profile.length - 1))
}

function holder(radius) {
  return turned([[.001, 0, patina], [radius * .9, 0, patina], [radius, .003, gold], [radius, .006, brass],
    [radius * .74, .009, brass], [radius * .45, .014, patina], [radius * .46, .019, gold],
    [radius * .36, .022, brass], [radius * .51, .027, brass], [radius * .88, .033, gold],
    [radius, .039, brass], [radius, .043, gold], [radius * .91, .044, gold], [radius * .8, .037, patina], [.001, .037, brass]], 20)
}

function candle(r, h, rgb, seed) {
  const n = 24
  const profile = [[1, 0], [1, .27], [1, .55], [1, .88], [1, .98], [.92, 1], [.8, .986], [.63, .956], [.17, .948]]
  const sample = (i, j) => {
    const [radius, level] = profile[j], a = turn * i / n
    const ripple = .002 * Math.sin(3 * a - seed) + .0013 * Math.sin(5 * a + seed)
    const y = level * h + ripple * [0, 1, 1, .4, 1, 1, 1, .32, 0][j]
    return [[radius * r * Math.cos(a), y, -radius * r * Math.sin(a)], j >= 7 ? 0xffbf65 : j >= 5 ? cream : rgb]
  }
  const disk = j => face(Array.from({ length: n }, (_, i) => sample(i, j)[0]), j === 8 ? 0xffbd53 : rgb, [0, 2])
  const skins = [join(grid(n, 1, sample, true), disk(0)), grid(n, 1, (i, j) => sample(i, j + 1), true)]
  const crown = [grid(n, 6, (i, j) => sample(i, j + 2), true), disk(8),
    cord([[0, h * .94, 0], [0, h * .975, 0], [.0015, h * .994, .001]], .00125, 0x4a2613, 4)]
  for (let i = 0; i < 5; i++) {
    const a = seed + turn * i / 5, c = Math.cos(a), s = Math.sin(a)
    const end = h * (.81 + .135 * Math.sin(i * 27 + seed)), t = Math.min(.004, .16 * r)
    crown.push(cord([[r * c * .91, h * .985, r * s * .91], [r * c, h * .954, r * s],
      [r * c, end, r * s]], t, rgb, 5), bead([r * c, end, r * s], [t * 1.16, t * 1.66, t * 1.16], rgb, 6))
  }
  skins.push(join(...crown))
  return fracture(skins, [[disk(1)], [disk(1), disk(2)], [disk(2)]])
}

function plate(radius) {
  const profile = [[0, .003, cream], [.4, .003, cream], [.42, 0, pine], [.46, 0, pine], [.48, .003, cream],
    [.82, .004, cream], [.95, .011, pine], [1, .016, pine], [1, .019, gold], [.974, .021, gold],
    [.96, .021, pine], [.924, .019, pine], [.901, .017, gold], [.875, .015, pine], [.83, .012, pine],
    [.81, .011, red], [.79, .01, cream], [0, .01, cream]]
  const skins = [], caps = []
  function sample(i, j) {
    const [r, y, color] = profile[j]
    const a = turn * i / 48 + .057 * Math.sin(r * 16 + i * turn / 6) + .035 * Math.cos(i * turn / 16)
    return [[radius * r * Math.cos(a), y, -radius * r * Math.sin(a)], j === 12 && i % 2 ? cream : color]
  }
  const cut = i => {
    const p = profile.map((_, j) => sample(i, j)[0]), [x, , z] = p[7]
    return face(p, 0xf0d1b2, [Math.abs(x) > Math.abs(z) ? 0 : 2, 1])
  }
  for (let start = 0; start < 48; start += 8) {
    const center = j => {
      const arc = Array.from({ length: 9 }, (_, i) => sample(start + i, j)[0])
      const points = [[0, profile[j][1], 0], ...arc]
      return face(j === 1 ? points.reverse() : points, cream, [0, 2])
    }
    skins.push(join(center(1), grid(8, profile.length - 3, (i, j) => sample(start + i, j + 1)), center(profile.length - 2)))
    caps.push([cut(start), cut(start + 8)])
  }
  return fracture(skins, caps)
}

// Half silhouettes, from the top of the cutter to the bottom. Each biscuit
// snaps along two craggy lines. The piped edge and sugarwork go with the crumb.
const cutters = {
  ginger: {
    edge: [[0, 1], [.16, .96], [.28, .83], [.31, .66], [.27, .52], [.17, .39], [.43, .4], [.65, .47],
      [.77, .43], [.82, .31], [.78, .2], [.62, .11], [.335, .037], [.31, -.24], [.47, -.59], [.54, -.79],
      [.48, -.92], [.29, -.97], [.19, -.9], [.047, -.61], [0, -.58]],
    ends: [5, 13],
  },
  spruce: {
    edge: [[0, 1], [.39, .44], [.37, .39], [.22, .4], [.59, -.108], [.574, -.165], [.336, -.15],
      [.743, -.698], [.718, -.758], [.152, -.745], [.148, -.962], [0, -.962]],
    ends: [3, 6],
  },
  star: {
    edge: [[0, 1], [.296, .47], [.865, .5], [.583, 0], [.865, -.5], [.296, -.47], [0, -1]],
    ends: [1, 5],
  },
}

function biscuit(shape, size) {
  const { edge, ends } = cutters[shape]
  const scale = size / 2, height = .2 * scale
  const bevel = [[.93, 0, 0x90411a], [1, .22, 0x9b4217], [.99, .77, 0xb25320], [.924, 1, 0xe28b42]]
  const point = ([x, y], j) => [x * scale * bevel[j][0], y * scale * bevel[j][0], height * bevel[j][1]]
  const mirror = ([x, y]) => [-x, y]
  const parts = [[], [], []], caps = [[], [], []]
  const breaks = ends.map((k, i) => {
    const [x, y] = edge[k]
    return Array.from({ length: 8 }, (_, n) => [x * (1 - n * 2 / 7), y + (n === 0 || n === 7 ? 0 : .058 * Math.sin(n * 22.9 + i * 15))])
  })
  function pipe(piece, points, color = cream, width = .031) {
    parts[piece].push(cord(points.map(([x, y]) => [x * scale, y * scale, height + .0004]), scale * width, color, points.length + 1))
  }
  function drop(piece, x, y, color, r = .059) {
    parts[piece].push(bead([x * scale, y * scale, height + .0009], [r * scale, r * scale, r * scale * .86], color, 7))
  }
  for (let i = 0; i < 3; i++) {
    const start = i === 0 ? 0 : ends[i - 1], stop = i === 2 ? edge.length - 1 : ends[i]
    const right = edge.slice(start, stop + 1), left = right.map(mirror).reverse()
    const loop = [...right, ...breaks[i]?.slice(1, -1) ?? [], ...left.slice(i === 2 ? 1 : 0, i === 0 ? -1 : undefined),
      ...breaks[i - 1]?.slice(1, -1).reverse() ?? []]
    parts[i].push(face(loop.map(p => point(p, 0)), 0x9a481a), face(loop.map(p => point(p, 3)).reverse(), 0xd27a36))
    const strip = path => grid(path.length - 1, 3, (k, j) => [point(path[k], j), bevel[j][2]])
    for (const side of [right, left]) {
      parts[i].push(strip(side))
      pipe(i, side.map(([x, y]) => [x * .795, y * .795]), cream, .036)
    }
    if (i > 0) caps[i].push(strip(breaks[i - 1]))
    if (i < 2) caps[i].push(strip(breaks[i]))
  }
  if (shape === 'ginger') {
    for (const s of [-1, 1]) drop(0, s * .109, .71, 0x482116, .042)
    pipe(0, [[-.132, .59], [0, .528], [.132, .59]], 0x592111)
    for (const s of [-1, 1]) pipe(1, [[s * .099, .221], [s * .227, .146], [s * .195, .28], [0, .21]], red, .048)
    drop(1, 0, .035, pine)
    drop(1, 0, -.135, red)
  } else if (shape === 'spruce') {
    pipe(1, [[-.24, .15], [-.089, .08], [.067, .102], [.205, .191]], pine, .054)
    pipe(2, [[-.41, -.409], [-.18, -.496], [.041, -.487], [.364, -.335]], pine, .057)
    drop(0, 0, .57, gold, .084)
    drop(1, .03, -.03, red)
    for (const s of [-1, 1]) drop(2, .23 * s, -.364, red, .084)
  } else {
    for (let i = 0; i < 6; i++) {
      const a = turn * i / 6
      pipe(1, [[0, 0], [.35 * Math.sin(a), .35 * Math.cos(a)]], cream, .039)
    }
    drop(1, 0, 0, red, .122)
  }
  const cookie = fracture(parts.map(sugar => join(...sugar)), caps)
  cookie.geometry.userData.icedBiscuit = true
  return cookie
}

function place(part, x, y, z, pitch = 0, yaw = 0) {
  for (const geo of [part.geometry, ...part.cuts ?? []]) {
    if (pitch) geo.rotateX(pitch)
    if (yaw) geo.rotateY(yaw)
    geo.translate(x, y, z)
  }
  return part
}

export function hearth(add) {
  const metal = finish(.32, .64), wax = finish(.48), glaze = finish(.21, .085), baked = finish(.82)
  for (const [key, x, parent] of [['bracketL', -1.6, 27987], ['bracketR', -.86, 27989]]) {
    add({ key, type: 'anchor', label: 'Brass shelf bracket', kind: 'metal', parent,
      mass: .41, material: metal, geometry: support(x) })
  }
  add({ key: ledge, type: 'shelf', label: 'Carved walnut shelf', kind: 'wood', parent: ['bracketL', 'bracketR'], mass: 6.4, ...shelf() })
  const designs = [[-1.878, red, cream, .99, .012], [-1.409, pine, cream, 1.096, -.02], [-.919, cream, red, .924, .024]]
  designs.forEach(([x, ground, trim, length, lean], i) => {
    const key = `sock${i + 1}`
    add({ key: `${key}-hook`, type: 'hook', label: 'Brass stocking hook', kind: 'metal', parent: ledge,
      mass: .064, material: metal, geometry: hook(x) })
    add({ key: `${key}-cuff`, type: 'cuff', label: 'Ribbed stocking cuff', kind: 'fabric', parent: `${key}-hook`,
      mass: .061, material: wool(trim, ground), ...place(cuff(length), x, 1.51, 1.378) })
    add({ key, type: 'stocking', label: 'Knitted Christmas stocking', kind: 'fabric', parent: `${key}-cuff`,
      mass: .155, material: wool(ground, trim, i), ...place(sock(length, lean), x, 1.51, 1.378) })
  })
  const candles = [
    [-1.906, 1.146, .065, .193, red], [-1.781, 1.115, .055, .275, cream], [-1.724, 1.216, .048, .122, cream],
    [-.839, 1.163, .061, .245, cream], [-.703, 1.119, .052, .174, red], [-.614, 1.211, .046, .102, cream],
    [.466, 2.935, .034, .086, red, 11042, .388, 'coffee'],
    [-2.246, -3.271, .056, .209, cream, 827, .865, 'bedSill'],
    [-2.205, -3.151, .047, .107, red, 827, .865, 'bedSill'],
    [-2.24, -1.965, .053, .162, cream, 825, .865, 'bedSillRight'],
    [2.09, 6.276, .046, .191, red, 15267, .94, 'breakfast'],
    [1.962, 6.265, .054, .125, cream, 15267, .94, 'breakfast'],
    [.464, -2.365, .048, .145, red, 4001, .755, 'writing'],
    [-.248, 4.091, .066, .203, cream, 11001, .017, 'presents'],
  ]
  candles.forEach(([x, z, radius, height, color, table, bottom = top, group], i) => {
    const key = `candle${i + 1}`, y = bottom + .037
    add({ key: `${key}-cup`, type: 'holder', label: 'Brass candlestick', kind: 'metal', parent: table ?? ledge,
      mass: .21, material: metal, geometry: holder(radius).translate(x, bottom, z) })
    const r = radius * .68
    add({ key, type: 'wax', label: 'Beeswax pillar', kind: 'plastic', parent: `${key}-cup`,
      mass: 905 * Math.PI * r * r * height, material: wax, lights: [{ at: [x, y + height + .014, z], color: 0xff9838, size: .254, group }],
      ...place(candle(r, height, color, i), x, y, z) })
  })
  for (const [key, x, y, z, radius, parent] of [['platter', -1.277, top, 1.163, .143, ledge], ['saucer', .533, .755, -2.106, .106, 4001]]) {
    add({ key, type: 'plate', label: 'Holly glaze plate', kind: 'ceramic', parent, mass: .38, material: glaze,
      ...place(plate(radius), x, y, z) })
    const rack = key === 'platter'
    if (rack) {
      const frame = [[-.085, 0, -.041], [-.085, .063, -.035], [-.075, .074, -.035], [0, .073, -.037],
        [.075, .074, -.035], [.085, .063, -.035], [.085, 0, -.041]]
      add({ key: 'rack', type: 'holder', label: 'Biscuit stand', kind: 'metal', parent: key, material: metal, mass: .043,
        geometry: cord(frame, .003, gold, 22).translate(x, y + .01, z) })
    }
    const cookies = rack ? [
      ['spruce', -.079, -.028, .097, -.17, .962], ['ginger', 0, -.023, .093, -.35, .97],
      ['star', .079, -.027, .083, -.19, 1], ['star', -.015, .058, .079, -Math.PI / 2, 0],
    ] : [
      ['ginger', -.034, -.018, .092, -Math.PI / 2, 0, .23], ['spruce', .04, -.019, .085, -Math.PI / 2, 0, -.19],
      ['star', .004, .048, .064, -Math.PI / 2, 0, .34],
    ]
    cookies.forEach(([shape, dx, dz, size, pitch, rest, yaw], i) => {
      const height = y + .01 + size * .5 * (rest * Math.cos(pitch) + (rest ? .044 * Math.sin(pitch) : 0))
      add({ key: `${key}-${shape}${i + 1}`, type: 'cookie', label: 'Iced gingerbread', kind: 'bread', parent: rest > 0 ? 'rack' : key,
        material: baked, mass: .027, ...place(biscuit(shape, size), x + dx, height, z + dz, pitch, yaw) })
    })
  }
}
