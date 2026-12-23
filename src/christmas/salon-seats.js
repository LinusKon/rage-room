import { Color } from 'three'
import { bead, cord, face, finish, grid, join, swatch, turn } from './craft.js'
import { place, power, spun } from './salon-forms.js'

const wine = 0xaa1c40, teal = 0x126a63, gilt = 0xffd38b

function plinth(a, b, profile, color) {
  const n = 56
  function point(i, k) {
    const [r, y] = profile[k], angle = turn * i / n
    return [a * r * power(Math.cos(angle), .34), y, -b * r * power(Math.sin(angle), .34)]
  }
  const end = k => face(Array.from({ length: n }, (_, i) => point(k ? i : -i, k)), color, [0, 2])
  const skin = grid(n, profile.length - 1, (i, k) => [point(i, k), color, 4 * i / n, k / 5], true)
  return join(skin, end(0), end(profile.length - 1))
}

// Sheared velvet catches a pale return on the roll, but the crushed pile
// down in the seams stays dark. Print this into the dye, not another pass.
function velvetDye(color) {
  const tint = new Color(), glint = new Color(color === wine ? 0xff8192 : 0x72dfca)
  return (gain, sheen = 0) => tint.set(color).lerp(glint, sheen).multiplyScalar(gain)
}

// The piping is part of the section. Pinch both panels below the cord,
// then let irregular, diagonal tension folds trail off towards the crown.
function squab(width, color, load) {
  const n = 80, dye = velvetDye(color)
  const profile = [[.874, .18, .32], [.952, .195, .49], [.989, .232, .77], [1, .29, .94],
    [.996, .352, 1], [.984, .393, .83], [.971, .403, .38], [.988, .405, .86, 0xb76839],
    [.994, .41, 1, 0xffdb8d], [.988, .415, 1, 0xffba69], [.967, .416, .4],
    [.969, .423, 1.08], [.934, .444, 1.14], [.881, .459, 1.02],
    [.79, .47, 1], [.676, .474, .99], [.56, .473, .97], [.404, .471, .91], [.22, .468, .87]]
  const last = profile.length - 1
  // Uniform polar steps along a superellipse avoid a long, perfectly flat
  // span right across the front, where the fabric is most visible.
  const rim = Array.from({ length: n }, (_, i) => {
    const t = turn * i / n, x = Math.cos(t), z = -Math.sin(t)
    const r = (Math.abs(x) ** 5 + Math.abs(z) ** 5) ** (-.2)
    return [x, z, t, r - 1]
  })
  const point = (i, k) => {
    const [r, y] = profile[k], [u, v, t, corner] = rim[i % n]
    const ripple = Math.sin(6 * t + load) + .56 * Math.cos(11 * t - 1.6)
    const pull = Math.sin(17 * t + 2.4 * ripple + 13 * r) * Math.cos(5 * t - 7 * r)
    const pleat = Math.max(0, 1 - Math.abs(k - 13) / 3) * pull
    const tension = Math.min(1, 5 * (r - .22)) * (.0025 * ripple + .004 * pleat)
    // Let the rectangle relax to an ellipse in the seat well, avoiding
    // collinear vertices along the short edges of the inner cap.
    const radius = r * (1 + r * corner)
    const x = u * (width * radius + tension), z = v * (.4 * radius + tension)
    // Compress the end cushion beneath Santa, clear of the humidor.
    const seat = load && k >= 13 ? Math.max(0, 1 - ((x + .10) / .27) ** 2 - ((z - .18) / .24) ** 2) : 0
    const wrinkle = k >= 5 && k <= 14 ? .002 * ripple + .007 * pleat : 0
    return [[x, y + wrinkle - .013 * seat ** 2, z], pleat, seat]
  }
  const skin = grid(n, last, (i, k) => {
    const [p, fold, seat] = point(i, k), [, , value, thread] = profile[k]
    const shine = k === 12 ? .149 : k === 13 || k === 11 ? .057 : k === 3 ? .026 : 0
    const tint = thread ?? dye(value + .25 * fold - .35 * seat, shine + .047 * Math.max(0, fold))
    return k > 9 ? [p, tint, p[0], p[2]] : [p, tint, 4 * i / n, k * .084]
  }, true)
  const end = k => face(Array.from({ length: n }, (_, i) => point(k ? i : n - i, k)[0]),
    dye(profile[k][2]), [0, 2])
  const pad = join(skin, end(0), end(last))
  // The crest of the gold piping is row eight of the closed grid. Keep
  // indices rather than points: place() and the upstairs lift still follow.
  pad.userData.piping = [8 * (n + 1), n]
  return pad
}

// A continuous centre line makes the arms and back meet tangentially even
// where the separate upholstered modules unbolt at the two quarter bends.
function surround(put, prefix, parent, a, seats, color, velvet) {
  const r = .306, half = a - r, bend = Math.PI * r / 2, rail = .429
  const length = rail + bend + half, end = 2 * length
  function path(q) {
    const s = Math.min(q, end - q), side = q < length ? -1 : 1
    if (s < rail) return [side * a, .354 - s, side, 0]
    if (s > rail + bend) return [side * (length - s), -.075 - r, 0, -1]
    const angle = (s - rail) / r
    return [side * (half + r * Math.cos(angle)), -.075 - r * Math.sin(angle), side * Math.cos(angle), -Math.sin(angle)]
  }
  const dye = velvetDye(color)
  const seams = [0, rail + bend]
  for (let i = 1; i <= seats; i++) seams.push(rail + bend + 2 * half * i / seats)
  seams.push(end)
  for (let piece = 1; piece < seams.length; piece++) {
    const lo = seams[piece - 1], hi = seams[piece], pleats = Math.round((hi - lo) / .127)
    const columns = 8 * pleats
    const sections = [[.84, 0, .47], [1, .084, .72], [1, .68, .94], [.96, .864, 1],
      [.81, .945, 1.05], [.5, .986, 1.12], [0, 1, 1.16], [-.43, .988, 1.12],
      [-.77, .95, 1.06], [-.963, .886, 1], [-1, .808, .94], [-1, .69, .91],
      [-1.045, .564, .98], [-1.005, .475, .84], [-.965, .409, .6], [-.94, .08, .52], [-.83, 0, .39]]
    const last = sections.length - 1
    function sample(i, j) {
      const s = lo + (hi - lo) * i / columns, [x, z, nx, nz] = path(s), [f, v, gain] = sections[j]
      const rise = Math.min(1, Math.min(s, end - s) / (rail + bend + .09))
      const high = .647 + .236 * rise ** 1.68 + .05 * Math.cos(Math.PI / 2 * x / a)
      const crest = Math.sin(Math.PI * (i % 8) / 8), valley = (1 - crest) ** 2
      const tuck = Math.sin(38 * s + 11 * v) * Math.cos(17 * v + 9 * s)
      const gather = j >= 8 && j <= 14 ? tuck * (1 - crest) : 0
      const pad = .091 + .036 * crest ** .76 + .006 * gather
      const d = f * pad + v * .034, y = .18 + v * (high - .021 * valley - .18 + .003 * tuck)
      const glow = j >= 5 && j <= 9 ? .164 : j === 10 || j === 12 ? .06 : .012
      const gleam = glow * crest ** 2 + .041 * Math.max(0, gather)
      const shade = gain * (1 - .61 * valley + .24 * gather + .075 * tuck)
      return [[x + nx * d, y, z + nz * d], dye(shade, gleam), s * 1.56, v * 1.27]
    }
    const point = (i, j) => sample(i, j)[0]
    const skin = grid(columns, last, (i, j) => sample(columns - i, j))
    const under = grid(columns, 1, (i, j) => [point(columns - i, j ? 0 : last), color])
    const parts = [skin, under]
    const welt = Array.from({ length: columns + 1 }, (_, i) => point(i, 5))
    for (const i of [0, columns]) {
      const points = sections.map((_, j) => point(i, j))
      if (i === 0 && lo === 0 || i === columns && hi === end) {
        // Domed arm ends with a rolled, inset welt. Follow the full outline
        // of the channel instead of stretching a flat cap over its mouth.
        const cy = (points[0][1] + points[6][1]) / 2
        const rim = i ? points : points.reverse(), count = rim.length
        const cx = (rim[0][0] + rim[last][0]) / 2 + (i ? .016 : -.016)
        const rings = [[1, 0, color], [.958, .005, color], [.931, .008, 0xbc7646],
          [.899, .012, gilt], [.866, .011, gilt], [.844, .008, 0xb57344], [.825, .006, dye(.52).getHex()],
          [.749, .013, color], [.54, .017, dye(1.08, .037).getHex()]]
        function front(j, k) {
          const [x, y, z] = rim[j % count], [scale, lift] = rings[k]
          return [cx + scale * (x - cx), cy + scale * (y - cy), z + lift]
        }
        const top = rings.length - 1
        const lip = front(i ? 5 : last - 5, 3)
        if (i) welt.push(lip)
        else welt.unshift(lip)
        parts.push(grid(count, top, (j, k) => [front(j, k), rings[k][2], j / count, k / 8], true),
          face(rim.map((_, j) => front(j, top)), rings[top][2]))
      } else parts.push(face(i ? points : points.reverse(), color, [2, 1]))
    }
    parts.push(cord(welt, .005, 0xf3bb77, welt.length - 1))
    put(`${prefix}-roll-${piece}`, 'upholstery', 'Channel tufted velvet', parent, 5.6, velvet, join(...parts))
  }
}

function cushion(color) {
  const n = 24, tint = new Color()
  function puff(i, j, sign) {
    const u = 2 * i / n - 1, v = 2 * j / n - 1, p = (1 - u * u) * (1 - v * v)
    const pin = p ** 24, gather = Math.cos(8 * Math.atan2(u, v) + 2 * p) * (p ** 5 - pin)
    const crimp = Math.sin(u * 27 + v * 13) * Math.sin(p * 11) * (1 - p) ** 2
    const x = .247 * u * (.938 + .062 * v * v) + .006 * Math.sin(6 * v + u)
    const y = .235 * v * (.944 + .056 * u * u) + .004 * Math.cos(7 * u - v)
    const z = sign * (.147 * p ** .42 - .063 * pin + .018 * crimp + .019 * gather)
    const value = .69 + .45 * p ** .45 - .57 * pin + .31 * crimp + .37 * gather
    return [[x, y, z], tint.set(color).multiplyScalar(value), 1.72 * u, 1.12 * v]
  }
  const seam = []
  for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) seam.push(puff([i, n, n - i, 0][k], [0, i, n, n - i][k], 1)[0])
  return join(grid(n, n, (i, j) => puff(i, j, 1)), grid(n, n, (i, j) => puff(n - i, j, -1)),
    cord([...seam, seam[0]], .005, 0xffc375, 96), bead([0, .004, .091], [.025, .025, .014], gilt, 12))
}

function seat(add, { brass, wood, velvet }, jacquard, sofa) {
  const [prefix, put, a, seats, color] = sofa ?
    ['salon-sofa', place(add, 3.645, 1.32, -Math.PI / 2), 1.53, 3, wine] :
    ['salon-chair', place(add, -1.09, .706, 1.064), .602, 1, teal]
  const feet = []
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const foot = spun([[.047, 0], [.059, .013], [.049, .027], [.038, .077], [.064, .104]], gilt, 14)
    feet.push(put(`${prefix}-foot${i}-${j}`, 'fitting', 'Turned brass glide', 'slab', .66, brass,
      foot.translate(i * (a - .131), 0, j * .329)))
  }
  const base = put(`${prefix}-rail`, 'board', 'Bent walnut plinth', feet, sofa ? 16 : 6.4, wood,
    plinth(a + .102, .504, [[.965, .104], [.991, .117], [1, .131], [1, .166], [.997, .175], [.99, .18]], 0xb36844))
  put(`${prefix}-band`, 'fitting', 'Brass skirt', base, 1.65, brass,
    plinth(a + .105, .507, [[.995, .138], [1, .142], [1, .153], [.995, .157]], gilt))
  surround(put, prefix, base, a, seats, color, velvet)
  const width = (a - .112) / seats
  for (let i = 0; i < seats; i++) {
    const seat = squab(width, color, sofa && i === 2 ? -1 : 0).translate(0, 0, .133)
    const offset = width * (2 * i + 1 - seats)
    const id = put(`${prefix}-seat-${i}`, 'upholstery', 'Velvet seat pad', base, 4.2, velvet, seat.translate(offset, 0, 0))
    if (i === 1) continue
    const side = i ? 1 : -1
    const throwPillow = cushion(sofa && !i ? 0x68b5a4 : 0xffdfae)
    throwPillow.rotateZ(side * .109).rotateX(-.33).rotateY(-side * .17).translate(offset + side * .122, .699, -.039)
    put(`${prefix}-throw-${i}`, 'upholstery', 'Fan jacquard cushion', id, .62, jacquard, throwPillow)
  }
}

export function suites(add, materials) {
  const jacquard = finish(.66, .084, { map: swatch(144, 192, (u, v) => {
    const row = Math.floor(2 * v), a = u + .5 * row
    let x = a - Math.floor(a) - .5, y = 2 * v - row
    if (y < .37 * Math.cos(Math.PI * x)) { x -= .5 * Math.sign(x); y++ }
    const t = Math.atan2(x, y + .05), edge = y - .37 * Math.cos(Math.PI * x)
    const rib = Math.cos(38 * t)
    const gold = edge < .062 || Math.abs(x) < .016 || Math.abs(t) < .56 && rib > .67
    const shade = .934 + .099 * Math.cos(turn * 56 * v) + .083 * Math.sin(turn * 41 * u)
    return [gold ? 0xffda88 : edge < .14 ? 0x511f30 : Math.abs(t) < .56 ? 0xb84939 : 0x371b28, shade]
  }) })
  seat(add, materials, jacquard, true)
  seat(add, materials, jacquard, false)
}
