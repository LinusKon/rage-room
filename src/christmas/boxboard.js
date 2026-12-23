import { Color } from 'three'
import { createRng } from '../util/rng.js'
import { finish, fracture, grid, join, swatch, turn } from './craft.js'

// One sheet holds four repeats in each direction, unprinted kraft and a
// cross-section through the liner/flute/liner sandwich. All dimensions in m.
const sheet = .48, repeat = 144, size = 4 * repeat, height = size + 128
const outer = .001, inner = .0041, roll = .0024
export const deck = .0056
const grey = a => new Color(a, a, a)
const fract = x => x - Math.floor(x)
const paper = (p, u, v, shade = 1) => [p, grey(shade), u / sheet, v / sheet * size / height]
const kraft = (p, u, v, shade) => [p, grey(shade), u / sheet, (size + 6 + 84 * v / sheet) / height]

// The off-register underprint and pinholes belong to the block. The paper
// fibres and scuffs are added *after* imposing it, so they don't repeat.
function block(style, ground, ink, u, v) {
  if (style === 'stars') {
    const x = Math.abs(u - .5), y = Math.abs(v - .5)
    return Math.sqrt(x) + Math.sqrt(y) < .69 || x + y > .86 ? [ink, .89] : [ground, 1]
  }
  if (style === 'plaid') {
    const stripe = q => {
      const a = Math.abs(q - .5)
      if (a < .01 || Math.abs(a - .322) < .009) return 2
      if (Math.abs(a - .28) < .019) return 3
      return a < .106 || a > .433 || Math.abs(a - .148) < .012 ? 1 : 0
    }
    const a = stripe(u), b = stripe(v), warp = fract((u + v) * 36) < .48
    const thread = warp ? a : b
    if (thread > 1 || a + b >= 4) return [ink, thread === 3 ? .86 : .98]
    return [ground, (thread === 1 ? .58 : 1.07) * (warp ? .98 : 1.04)]
  }
  const row = Math.floor(2 * v), x = fract(u + row * .5) - .5, y = fract(2 * v) * .5 - .25
  const radius = Math.hypot(x, y)
  const star = (a, b, r) => Math.sqrt(Math.abs(a)) + Math.sqrt(Math.abs(b)) < Math.sqrt(r)
  if (star(Math.abs(x) - .32, y + .095, .063) || Math.hypot(Math.abs(x) - .39, y - .074) < .013)
    return [style === 'fir' ? 0xb73829 : ink, .95]
  if (style === 'snow') {
    const a = Math.atan2(y, x) + row * .52
    const angle = a - Math.round(a * 6 / turn) * turn / 6
    const t = Math.cos(angle) * radius, b = Math.abs(Math.sin(angle)) * radius
    const spine = b < .007 && t < .18
    const twig = Math.abs(t - b - .108) < .009 && t < .155 || Math.abs(t - b - .069) < .006 && t < .1
    const diamond = Math.abs(t + 1.4 * b - .074) < .009 || Math.hypot(t - .176, b) < .014
    if (spine || twig || diamond || radius < .024) return [ink, .99]
    if (radius < .212 && Math.abs(radius - .197) < .004 && b > .062) return [ink, .81]
  } else {
    // Woodcut fir: a bowed leader, saw-toothed boughs and a seam of exposed trunk.
    const a = Math.abs(x - .011 * Math.sin(14 * y + row)), h = .168 - y
    if (star(x, y - .189, .04)) return [0xe29e38, 1]
    if (y > -.20 && y < .144 && a < .011) return [0x774021, .91]
    const branch = h - .52 * a, tier = Math.floor(branch / .052)
    if (tier >= 0 && tier < 6 && a < .044 + .02 * tier &&
      fract(branch / .052) > .11 + .27 * fract(82 * a + 3 * y) + a * 1.53)
      return [ink, .78 + .038 * tier]
  }
  return [ground, 1]
}

export function wrapping(style, ground, ink) {
  const rng = createRng(ground)
  const tile = Array.from({ length: repeat * repeat }, (_, i) =>
    block(style, ground, ink, (i % repeat + .5) / repeat, (Math.floor(i / repeat) + .5) / repeat))
  const map = swatch(size, height, (u, v) => {
    const x = Math.floor(u * size), y = Math.floor(v * height)
    const grain = rng() + rng() - 1
    if (y < size) {
      const [color, light] = tile[y % repeat * repeat + x % repeat]
      return [color, light * (.985 + grain * .081 + .017 * Math.sin(x * .24 + y * .69) - (rng() < .008 ? .22 : 0))]
    }
    if (y < size + 96) return [0xc39a68, .96 + .13 * grain + .033 * Math.sin(.17 * x + 3 * y)]
    const f = (y - size - 96) / 32
    const flute = Math.abs(f - .5 - .33 * Math.sin(turn * u * 88)) < .105
    return [f < .15 || f > .85 ? 0xf4d09a : flute ? 0xd7a568 : 0x54331b, .98 + .19 * grain]
  })
  return finish(.53, .025, { map })
}

// All four walls run from left to right as seen from outside. The edge of
// each liner is mitred, so no internal faces survive on the intact carton.
function wall(w, d, side) {
  const x = w / 2, z = d / 2
  switch (side) {
    case 0: return (u, y, t) => [x - u, y, t - z]
    case 1: return (u, y, t) => [x - t, y, z - u]
    case 2: return (u, y, t) => [u - x, y, z - t]
    case 3: return (u, y, t) => [t - x, y, u - z]
  }
}

function splitLine(n, rng, scale) {
  const tilt = (rng() - .5) * scale, phase = rng() * turn
  return Array.from({ length: n + 1 }, (_, j) =>
    .5 + tilt * (j / n - .5) + scale * (.21 * Math.sin(phase + j * .74) + .44 * (rng() - .5)))
}

// The thin ragged lip peels outwards, independently of the dark flutes in
// the stock. Only cut meshes carry these surfaces, never the intact skin.
function torn(n, wrap, sample) {
  return grid(wrap ? 2 : 3, n, (i, j) => {
    if (wrap) return kraft(sample(i - 1, j), .012 * j, .04 * i, i ? 1.9 : 1.36)
    const t = [0, .15, .85, 1][i]
    return [sample(t, j), grey(.96), j * .039, (size + 97 + 30 * t) / height]
  })
}

const part = () => ({ skin: [], caps: [] })
const quadrant = [[1, 0], [3, 1], [2, 3], [0, 2]]
const steps = 10

// A complete quadrant includes its two lengths of skirt. Split curves run
// across the same lattice, so there is a single shared four-way intersection.
function cover(parts, wrap, w, d, h, rng) {
  const a = splitLine(steps * 2, rng, .046), b = splitLine(steps * 2, rng, .046)
  const at = (i, j, t) => {
    const x = i / (2 * steps), z = j / (2 * steps)
    const u = x + (a[j] - .5) * (1 - Math.abs(2 * x - 1))
    const v = z + (b[i] - .5) * (1 - Math.abs(2 * z - 1))
    const inset = wrap ? roll : outer + t * (inner - outer)
    return [(u - .5) * (w - inset * 2), h - (wrap ? 0 : inset), (v - .5) * (d - inset * 2)]
  }
  for (const [q, piece] of parts.entries()) {
    const sx = q & 1 ? 1 : -1, sz = q & 2 ? 1 : -1
    const point = (i, j, t) => at(steps + i * sx, steps + j * sz, t)
    for (const back of wrap ? [0] : [0, 1]) {
      piece.skin.push(grid(steps, steps, (i, j) => {
        const p = point((sx * sz > 0) !== !!back ? steps - i : i, j, back)
        const u = p[0] + w / 2, v = d / 2 - p[2]
        if (!wrap) return kraft(p, u, v, back ? .69 : .98)
        const edge = Math.min(w / 2 - Math.abs(p[0]), d / 2 - Math.abs(p[2]))
        const binding = Math.min(Math.abs(p[0]), Math.abs(p[2]))
        return paper(p, u, v, 1 - .16 * Math.exp(-binding * 55) + (edge < .004 ? .066 : 0))
      }))
    }
    // The reverse of a loose sheet is unprinted. It is hidden against the
    // board up to the first hit, so it costs no triangles on an intact gift.
    if (wrap) piece.caps.push(grid(steps, steps, (i, j) => {
      const p = point(i, j, 0)
      p[1] -= .00027
      return kraft(p, p[0] + w / 2, p[2] + d / 2, 1.68)
    }))
    for (const alongX of [false, true]) piece.caps.push(torn(steps, wrap, (t, j) => {
      const p = alongX ? point(j, 0, t) : point(0, j, t)
      if (t < 0) p[1] -= .00027
      if (wrap && t > 0) {
        p[1] += .0004 + .0025 * rng()
        p[alongX ? 2 : 0] += (alongX ? sz : sx) * (.0003 + .002 * rng())
      }
      return p
    }))
  }
  return [1 - a[0], 1 - b[2 * steps], a[2 * steps], b[0]]
}

function board(piece, at, length, low, high, lid, line, half) {
  const n = line.length - 1
  const pos = (i, j, t) => {
    const f = !i ? half : line[j], inset = outer + t * (inner - outer)
    const bottom = lid ? low + outer : deck
    return at(inset + (length - 2 * inset) * f, bottom + (high - (lid ? inset : outer) - bottom) * j / n, inset)
  }
  for (const back of [0, 1]) piece.skin.push(grid(1, n, (i, j) => {
    const k = half === back ? i : 1 - i
    const v = j / n, edge = !k ? .69 : 1
    const shade = back ? (.32 + .55 * (lid ? 1 - v : v)) * edge : .97
    return kraft(pos(k, j, back), length * (k ? line[j] : half), v * (high - low), shade)
  }))
  for (const end of [0, 1]) piece.caps.push(torn(n, false, (t, j) => pos(end, j, t)))
  for (const j of [0, n]) {
    if (lid && j === n) continue // mitre with the lid top
    const target = !lid && !j ? piece.caps : piece.skin
    target.push(grid(1, 1, (i, t) => kraft(pos(i, j, t), length * (i ? line[j] : half), .05, 1)))
  }
}

// Score, overlap and press down the triangular tucks at the two ends.
// The fold runs into the corner radius, well away from the tear itself.
function jacket(piece, at, length, low, high, lid, line, half, pleat, rng) {
  const n = line.length - 1, y0 = low + roll, y1 = high - roll
  const side = half ? -1 : 1, start = half * length
  const sample = (i, j) => {
    const v = j / n, y = y0 + (y1 - y0) * v
    const seam = .005 + Math.min(length * .218, .81 * Math.min(y - y0, y1 - y))
    const across = (line[j] - half) * (length - 2 * roll) * side + roll
    const u = [roll * .293, roll * .56, roll, seam - .0014, seam, seam + .0015, across][i]
    const crease = pleat && i >= 3 && i <= 5 ? Math.min(1, v * 8, (1 - v) * 8) : 0
    const lift = i === 3 ? .0016 : i === 4 ? .0013 : 0
    const t = i === 0 ? roll * .293 : i === 1 ? roll * .108 : -lift * crease
    const shade = [1.08, 1.16, 1, 1 + .13 * crease, 1 - .13 * crease, 1 - .48 * crease, 1][i]
    const penumbra = lid ? 1 : 1 - .38 * Math.pow(v, 7) - .33 * Math.pow(1 - v, 8)
    const x = start + u * side
    return paper(at(x, y, t), x, y, shade * penumbra)
  }
  const columns = pleat ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 6]
  const last = columns.length - 1
  piece.skin.push(grid(last, n, (i, j) => sample(columns[half ? last - i : i], j)))
  piece.caps.push(grid(2, n, (i, j) => {
    const u = i === 2 ? roll + line[j] * (length - 2 * roll) : start + side * (i ? roll : .00091)
    const y = y0 + (y1 - y0) * j / n
    return kraft(at(u, y, i ? .00027 : .00091), u, y, 1.68)
  }))
  piece.caps.push(torn(n, true, (i, j) => {
    const u = roll + line[j] * (length - 2 * roll)
    const y = y0 + (y1 - y0) * j / n
    if (i < 0) return at(u, y, .00027)
    return at(u - side * i * (.0004 + .0025 * rng()), y, -i * (.0006 + .0023 * rng()))
  }))
  for (const top of [false, true]) {
    const joinsCover = lid && top, joinsBase = !lid && !top
    const rim = joinsCover || joinsBase ? roll : lid ? .0078 : inner
    const end = top ? n : 0, sign = top ? 1 : -1, y = top ? high : low
    const profile = [[0, roll, 1], [roll * .293, roll * .293, 1.14], [roll, 0, .96]]
    if (rim > roll) profile.push([rim, lid ? .00008 : 0, .72])
    piece.skin.push(grid(3, profile.length - 1, (i, j) => {
      if (!j) return sample([0, 1, 2, 6][i], end)
      const [t, inset, light] = profile[j]
      const corner = t + Math.max(0, roll - t) * .293
      const u = i === 3 ? roll + line[end] * (length - 2 * roll) : start + side * (corner + i * .00084)
      const depth = i ? t : corner
      return paper(at(u, y - sign * inset, depth), u, y - sign * inset, light)
    }))
  }
}

// Folded underlap and one load-bearing base with a shadowed inner liner.
function bottom(w, d) {
  const piece = part(), x = w / 2, z = d / 2
  piece.skin.push(grid(8, 8, (i, j) => {
    const u = i / 8, v = j / 8, edge = !i || i === 8 || !j || j === 8
    const p = [(u - .5) * (w - 2 * outer), deck, (.5 - v) * (d - 2 * outer)]
    return kraft(p, u * w, v * d, edge ? .32 : .76 + .09 * Math.sin(13 * i + 4 * j))
  }))
  piece.skin.push(grid(6, 6, (i, j) => {
    const v = [roll, d * .19, d * .52 - .002, d * .52, d * .52 + .001, d * .81, d - roll][j]
    const tuck = Math.min(v, d - v, .26 * w)
    const u = [roll, tuck + .001, tuck + .002, x, w - tuck - .002, w - tuck - .001, w - roll][i]
    const seam = j === 3 || i === 1 || i === 5
    return paper([u - x, seam ? .00035 : 0, v - z], u, v, seam ? .63 : .94)
  }))
  for (let s = 0; s < 4; s++) {
    const at = wall(w, d, s), length = s % 2 ? d : w
    piece.caps.push(grid(1, 1, (i, j) => {
      const inset = j ? outer : roll
      return kraft(at(i ? length - inset : inset, deck * j, inset), i * length, .05 * j, .8)
    }))
  }
  return piece
}

export function carton(w, d, low, high, lid, seed, dye) {
  const rng = createRng(5108 + seed * 97 + Number(lid))
  const count = lid ? 4 : 8, pieces = []
  for (const wrap of [false, true]) {
    const layer = Array.from({ length: count }, part)
    const ends = lid && cover(layer, wrap, w, d, high, rng)
    for (let s = 0; s < 4; s++) {
      const length = s % 2 ? d : w, at = wall(w, d, s)
      const line = splitLine(lid ? 6 : 19, rng, lid ? .041 : .146)
      if (lid) line[line.length - 1] = ends[s]
      for (const half of [0, 1]) {
        const piece = layer[lid ? quadrant[s][half] : 2 * s + half]
        if (wrap) jacket(piece, at, length, low, high, lid, line, half, !(s % 2), rng)
        else board(piece, at, length, low, high, lid, line, half)
      }
    }
    pieces.push(...layer)
  }
  if (!lid) pieces.push(bottom(w, d))
  // A single engraved block prints every colour in the upstairs collection.
  // Dye the jackets before merging; the torn edges and liners stay kraft.
  if (dye !== undefined) {
    const color = new Color(dye)
    function tint({ attributes: { color: rgb } }) {
      for (let i = 0; i < rgb.count; i++)
        rgb.setXYZ(i, rgb.getX(i) * color.r, rgb.getY(i) * color.g, rgb.getZ(i) * color.b)
    }
    for (let i = count; i < 2 * count; i++) pieces[i].skin.forEach(tint)
    if (!lid) tint(pieces.at(-1).skin[1])
  }
  const model = fracture(pieces.map(p => join(...p.skin)), pieces.map(p => p.caps))
  model.cuts.forEach((cut, i) => {
    cut.userData.layer = i < count ? 'stock' : i < count * 2 ? 'wrap' : 'floor'
    if (cut.userData.layer !== 'floor') cut.userData.panel = i % count
  })
  return model
}
