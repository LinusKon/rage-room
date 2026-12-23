import { swatch, turn } from './craft.js'

const { abs, ceil, cos, floor, min, sin, sqrt } = Math
const ink = 0x241f31, petrol = 0x154050, pine = 0x23606a, jade = 0x6fa999
const claret = 0x6e1e34, madder = 0x9e303d, rose = 0xcb6558, shell = 0xf5ac7b
const straw = 0xe1ad60, brass = 0xaa6735, ivory = 0xffe4b4
const w = 536, h = 648

// Draw a quarter cartoon on the knot lattice. Stamping the motifs once here
// leaves only dye, wear and slight weft displacement for the full-size swatch.
function cartoon() {
  const dye = new Uint32Array(w * h)
  const guard = [ink, rose, claret, straw, petrol, ivory, ink, petrol, ink, ivory, madder,
    ink, straw, claret, shell, ink, claret, brass, ivory, ink, pine, straw, ink]
  const bands = [2, 4, 7, 10, 13, 24, 26, 91, 93, 104, 107, 109, 112, 116, 118, 120, 122, 124, 126, 128, 130, 132, 134]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = min(w - x, h - y) - 1
    let color = madder
    if (d < 134) {
      let i = 0
      while (d >= bands[i]) i++
      color = guard[i]
      if (i === 5 || i === 9) {
        const u = x - y + h - w, q = abs((abs(u) % 18) - 9) + abs(d - (i === 5 ? 18 : 98))
        color = q < 2 ? straw : q < 5 ? claret : q < 7 ? pine : ivory
      }
    }
    dye[y * w + x] = color
  }
  function disk(x, y, r, color) {
    const end = min(h - 1, floor(y + r))
    for (let v = Math.max(0, ceil(y - r)); v <= end; v++) {
      const width = sqrt(r * r - (v - y) ** 2)
      const i = Math.max(0, ceil(x - width)), j = min(w, floor(x + width) + 1)
      if (i < j) dye.fill(color, v * w + i, v * w + j)
    }
  }
  function arc(x, y, dx, dy, bend, width, color) {
    const length = Math.hypot(dx, dy), n = ceil(length * 1.35 / width)
    for (let i = 0; i <= n; i++) {
      const t = i / n, s = 4 * t * (1 - t) * bend / length
      disk(x + dx * t - dy * s, y + dy * t + dx * s, width, color)
    }
  }
  function petal(x, y, a, length, width, color, bend = 0) {
    const c = cos(a), s = sin(a)
    for (let i = 0; i <= length; i++) {
      const t = i / length, bulge = sin(Math.PI * t)
      disk(x + i * c - s * bulge * bend, y + i * s + c * bulge * bend, .55 + width * bulge, color)
    }
  }
  function leaf(x, y, a, length, curve, light = false) {
    petal(x, y, a, length, length * .237, ink, curve)
    petal(x, y, a, length - 2, length * .18, light ? straw : jade, curve)
    petal(x, y, a, length * .8, length * .091, light ? claret : pine, curve * .88)
  }
  function bloom(x, y, size, color = ivory, center = rose, n = 8) {
    disk(x, y, size * .81, ink)
    for (let i = 0; i < n; i++) {
      const a = turn * i / n, r = size * .7, p = x + r * sin(a), q = y + r * cos(a)
      disk(p, q, size * .34, ink)
      disk(p, q, size * .275, color)
      if (size > 12) disk(p, q, size * .114, center)
    }
    disk(x, y, size * .535, ink)
    disk(x, y, size * .435, center)
    disk(x, y, size * .22, straw)
    if (size > 20) disk(x, y, size * .114, claret)
  }
  function sprig(x, y, dx, dy, bend, size, color = ivory) {
    const length = Math.hypot(dx, dy), a = Math.atan2(dy, dx)
    arc(x, y, dx, dy, bend, 3, claret)
    arc(x, y, dx, dy, bend, 1.55, straw)
    for (let i = 1; i <= 4; i++) {
      const t = i / 5.8, s = 4 * t * (1 - t) * bend / length, side = i % 2 ? 1 : -1
      leaf(x + dx * t - dy * s, y + dy * t + dx * s,
        a + side + Math.atan(4 * (1 - 2 * t) * bend / length), size * 1.53, side * size * .23, i === 2)
    }
    bloom(x + dx, y + dy, size, color, color === ivory ? rose : petrol)
  }
  // The main guard is a continuous meander with alternate carnations and
  // palmettes. Side and end repeats meet at the corner flower.
  for (const vertical of [false, true]) {
    const step = ((vertical ? h : w) - 58) / (vertical ? 10 : 8)
    const at = (u, v) => vertical ? [w - 58 + v, u] : [u, h - 58 + v]
    for (let i = 0; i < (vertical ? 10 : 8); i++) {
      const u = step * i, s = i % 2 ? -1 : 1, a = vertical ? Math.PI / 2 : 0
      const [x, y] = at(u, 0), [dx, dy] = vertical ? [0, step] : [step, 0]
      arc(x, y, dx, dy, s * 18, 2.5, ink)
      arc(x, y, dx, dy, s * 18, 1.35, straw)
      leaf(...at(u + 15, 0), a - s * .6, 32, s * 4, i % 2 === 0)
      bloom(...at(u + step / 2, (vertical ? -s : s) * 18), 8, jade, claret, 5)
      for (const k of [-1, 1]) petal(x, y, a + k * 1.57, 27, 6, k === s ? rose : straw)
      bloom(x, y, i % 2 ? 16 : 20, i % 2 ? ivory : shell, i % 2 ? madder : claret)
    }
  }
  bloom(w - 58, h - 58, 29, ivory, rose, 12)
  // Spandrel and scalloped central cartouche, each with a multi-line edge.
  function roundel(x, y, rx, ry, lobes, colors) {
    for (let j = 0; j < h - 134; j++) for (let i = 0; i < w - 134; i++) {
      const dx = (i - x) / rx, dy = (j - y) / ry, r2 = dx * dx + dy * dy
      if (r2 > 1.39) continue
      const a = Math.atan2(dy, dx), depth = rx * (1 - sqrt(r2) + .081 * cos(lobes * a) + .023 * cos(3 * lobes * a))
      if (depth >= 0) dye[j * w + i] = colors[min(colors.length - 1, floor(depth / 3))]
    }
  }
  roundel(402, 514, 160, 198, 8, [ink, ivory, straw, claret, rose, ink, pine, petrol])
  for (const args of [
    [376, 486, -92, 0, 32, 16], [375, 479, -16, -107, -25, 18, rose],
    [312, 394, -51, 36, 7, 12, shell], [312, 394, 23, -79, -20, 11],
    [395, 302, -73, -81, -30, 20], [395, 300, -111, 57, 31, 20, shell],
    [394, 267, -6, -169, -49, 19, jade], [351, 177, -75, -26, 22, 14],
    [349, 187, -103, 49, 17, 14, rose], [394, 162, -66, -116, -23, 18],
    [379, 17, -102, 4, -31, 15, rose], [326, 89, -104, 4, 25, 19, jade],
    [241, 263, 44, 41, -14, 10], [193, 242, 27, 109, -34, 18],
    [228, 295, -95, 0, 37, 13, straw], [196, 334, -63, 74, 30, 21, jade],
    [173, 391, 60, 58, -11, 14], [245, 507, -95, -42, -39, 15, shell],
    [143, 479, -87, 12, -25, 14], [110, 509, -110, -5, 38, 18],
    [0, 459, 82, -38, -17, 15], [0, 450, 84, -126, 38, 17, rose],
    [142, 432, 74, -47, 32, 11], [236, 453, 27, 47, 10, 9, shell],
    [334, 254, 35, -42, 16, 9, straw], [289, 222, 24, -47, 13, 9, shell],
    [315, 108, -37, -51, -22, 9], [63, 416, 26, -41, -17, 9, shell],
  ]) sprig(...args)
  for (const [x, y] of [[309,164],[375,198],[368,77],[294,216],[274,383],[120,363],[314,277],[230,392],[75,465],[374,296],[361,342],[195,496],[391,412],[186,305]]) {
    bloom(x, y, 8, straw, claret, 5)
  }
  bloom(402, 514, 66, shell, pine, 16)
  bloom(402, 514, 33, ivory, claret)
  bloom(312, 394, 28, straw, claret)
  bloom(0, 447, 27, shell, petrol)
  roundel(0, 0, 224, 304, 12, [ink, ivory, brass, claret, shell, ink, straw, pine, ink, petrol])
  for (let i = 0; i <= 6; i++) {
    const a = i * turn / 24, radius = i % 2 ? 156 : 206
    const x = radius * cos(a), y = radius * sin(a) * 1.36
    for (const s of [-1, 1]) {
      sprig(x, y, -cos(a) * 75 + s * 24 * sin(a), -sin(a) * 106 - s * 24 * cos(a), s * 15, 12, shell)
    }
    bloom(x, y, i % 2 ? 13 : 23, i % 2 ? jade : ivory, madder)
  }
  roundel(0, 0, 110, 146, 8, [ink, ivory, straw, claret, rose, madder])
  for (let i = 0; i <= 4; i++) {
    const a = i * turn / 16
    petal(0, 0, a, 98 + i * 8, 18, ink)
    petal(0, 0, a, 90 + i * 8, 16, i % 2 ? straw : ivory)
    petal(0, 0, a, 82 + i * 8, 11, i % 2 ? claret : pine)
    bloom(73 * cos(a), 96 * sin(a), 10, rose, ink)
  }
  for (const [x, y] of [[31, 348], [51, 364], [142, 470], [186, 459], [218, 345], [252, 422],
    [246, 152], [273, 112], [321, 137], [380, 165], [122, 313], [267, 264], [195, 218]]) {
    for (let i = 0; i < 4; i++) petal(x, y, turn * i / 4, 10, 1.4, straw)
    disk(x, y, 3, ink)
    disk(x, y, 1.8, ivory)
  }
  bloom(0, 0, 54, jade, ink, 12)
  bloom(0, 0, 32, straw, claret, 8)
  return dye
}

export function wovenWool() {
  const dye = cartoon()
  // Reserve a neutral strip for the undyed warp, binding and cut yarns.
  const width = w * 2 + 16, height = h * 2
  const warp = Float32Array.from({ length: width }, (_, i) => 1.05 * sin(i * .045) + .4 * sin(i * .173))
  let state = 947, row, slip, abrash
  const sample = [0, 0]
  return swatch(width, height, (u, v) => {
    const x = floor(u * width), y = floor(v * height)
    if (row !== y) {
      row = y
      slip = sin(y * .033) + .49 * sin(y * .218) + .19 * sin(y * 1.4)
      abrash = 1 + .04 * sin(y * .012) + .028 * sin(y * .07) + .022 * sin(y * 1.86)
    }
    state = Math.imul(1664525, state) + 1013904223 | 0
    const grain = state / 2147483648
    const i = min(w - 1, floor(abs(x + .5 - w + slip + grain * .48)))
    const j = min(h - 1, floor(abs(y + .5 - h + warp[x] + grain * .23)))
    const rub = (x - 290) ** 2 / 55000 + (y - 885) ** 2 / 188000
    sample[0] = x >= w * 2 ? 0xffffff : rub < 1 && grain > .92 + .08 * rub ? 0xc18763 : dye[i + w * j]
    sample[1] = abrash + grain * .165 + ((x ^ y) & 1 ? .039 : -.039)
    return sample
  })
}
