import { Color } from 'three'
import { finish, grid, join, swatch, turn } from './craft.js'

export function satin() {
  const weave = swatch(64, 64, (u, v) => [0xffffff, .93 + .042 * Math.cos(turn * (23 * u + 3 * v)) + .028 * Math.sin(turn * 28 * v)])
  return finish(.285, .29, { map: weave })
}

// Return the fabric at the selvedge. UVs run with the weave around the loop,
// not through projection space, including the two raised lines of stitching.
export function band(divisions, width, color, sample, stride = .46) {
  const stops = [-1, -.98, -.923, -.88, -.78, -.4, 0, .4, .78, .88, .923, .98, 1]
  const shades = [.45, .95, 1.69, .66, 1.03, .91, 1.14, 1, .93, .7, 1.65, .94, .47]
    .map(k => new Color(color).multiplyScalar(k))
  const g = grid(stops.length - 1, divisions, (i, j) => {
    const a = stops[i], edge = Math.abs(a)
    const crown = edge === 1 ? -.008 : edge > .9 ? .009 : (1 - a * a) * .041
    return [sample(j, a, crown * width), shades[i], a * .5 + .5, j * stride]
  })
  g.userData.strips = [[divisions + 1, stops.length]]
  return g
}

// The same pick slot may carry several free lengths (5B's cockade). Keep
// the cut order, but never sew the end of one strip to the start of another.
export function gather(...parts) {
  const g = join(...parts)
  g.userData.strips = parts.flatMap(p => p.userData.strips)
  return g
}

export function wrap(length, h, lip, width, color, cross, bias = 0) {
  const x = length / 2, e = .00076, lift = cross ? .0021 : 0
  const rows = Math.ceil((lip - .015) / .024)
  const folds = Array.from({ length: rows + 1 }, (_, j) => [x - .004 + e, .002 + (lip - .015) * j / rows, 0])
  folds.push([x - .003, lip - .007, 0], [x + e, lip + .001, 0], [x + e, h - .002, 0],
    [x + .00028, h + .00028, .785], [x - .002, h + e, Math.PI / 2])
  const sides = [-1, 1].map(s => band(folds.length - 1, width, color, (j, a, arch) => {
    const [u, v, angle] = folds[j]
    return [s * (u + Math.cos(angle) * arch), v + Math.sin(angle) * arch, s * (bias - a * width / 2)]
  }, .46 * 6 / (folds.length - 1)))
  const span = band(16, width, color, (j, a, arch) => {
    const u = (j / 8 - 1) * (x - .002)
    return [u, h + e + arch + lift * Math.max(0, 1 - Math.abs(u) / (width * 1.6)), a * width / 2 + bias * u / (x - .002)]
  }, .23)
  const geometry = gather(...sides, span)
  // The positive end (cut 1) runs down wall 1 (+X), or wall 0 (-Z)
  // after the cross strap's quarter turn. Cut 0 is the opposite end.
  geometry.userData.bandSide = cross ? 0 : 1
  return { geometry, cuts: [...sides, span] }
}

export function cockade(w, d, h, ribbon) {
  const loops = []
  for (let loop = 0; loop < 8; loop++) {
    const a = loop * turn / 8 + .22, r = (loop % 2 ? .40 : .29) * Math.min(w, d)
    loops.push(band(16, .038, ribbon, (j, k, arch) => {
      const t = turn * j / 16, s = r * (.5 - .5 * Math.cos(t)), q = k * .019
      return [s * Math.cos(a) - q * Math.sin(a), h + .035 + .27 * s + .021 * Math.sin(t) + q * Math.cos(t) + arch,
        s * Math.sin(a) + q * Math.cos(a)]
    }))
  }
  loops.push(band(16, .048, ribbon, (j, k, arch) => {
    const t = turn * j / 16, r = .029 + arch - .006 * k * k
    return [k * .024, h + .035 + r * Math.cos(t), r * Math.sin(t)]
  }))
  // Keep the original three slots: Z, X and the eight loops with knot.
  const cuts = [wrap(d + .008, h, h - .04, .038, ribbon, true).geometry.rotateY(Math.PI / 2),
    wrap(w + .008, h, h - .04, .038, ribbon, false).geometry, gather(...loops)]
  return { geometry: gather(...cuts), cuts }
}
