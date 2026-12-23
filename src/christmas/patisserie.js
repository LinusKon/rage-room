import { bead, box, cord, face, finish, fracture, grid, join, swatch, turn } from './craft.js'
import { spun } from './salon-forms.js'
import { chalet } from './patisserie-chalet.js'

const { abs, sin, cos, PI } = Math
const signs = [-1, 1], deck = .85
const gilt = 0xffce7b, brass = 0xb76c32, ebony = 0x241a21, teal = 0x084641
const milk = 0xfff5df, cherry = 0xb11032, cocoa = 0x471820, praline = 0xc77639
const loose = cuts => ({ geometry: join(...cuts), cuts })

function walnut() {
  return swatch(128, 64, (u, v) => {
    const a = turn * u, b = turn * v
    const knot = sin(a + sin(b)) * sin(2 * b + sin(a))
    const grain = 8 * b + 4 * knot + .4 * cos(a * 4 + b)
    return [0x975039, .85 + .105 * cos(grain) + .06 * sin(3 * grain + a) + .046 * sin(7 * grain - 3 * a)]
  })
}

// Each moulding follows the same quarter-round corners, including the inlay.
function tray(y, w, d) {
  const dark = 0x7e614f, light = 0xffe4be
  const profile = [[.012, -.048, dark], [.004, -.044], [0, -.037], [.004, -.033, dark],
    [.005, -.013], [0, -.008], [.002, -.004], [.008, 0, light], [.024, 0], [.026, 0, dark],
    [.033, 0, dark], [.036, 0, light], [.041, 0]]
  function at(i, j) {
    const [inset, h] = profile[j], r = .083 - inset
    const a = turn / 4 * (Math.floor(i / 6) + (i % 6) / 5)
    const x = i < 6 || i >= 18 ? 1 : -1, z = i < 12 ? -1 : 1
    return [x * (w - .083) + r * cos(a), y + h, z * (d - .083) - r * sin(a)]
  }
  const end = j => {
    const points = Array.from({ length: 24 }, (_, i) => at(i, j))
    if (!j) points.reverse()
    return face(points, 0xffffff, [0, 2], points.map(([x, , z]) => [x, z * 2]))
  }
  const last = profile.length - 1
  return join(end(0), grid(24, last, (i, j) => [at(i % 24, j), profile[j][2] ?? 0xffffff,
    i / 13, profile[j][1] * 3], true), end(last))
}

function parquet(y) {
  const motif = []
  // Two-tone lozenges in the lower shelf. A compass rose occupies the centre.
  for (let i = -4; i <= 4; i++) for (let j = -2; j <= 2; j++) {
    const x = i * .118, z = j * .108
    if (!i && !j) continue
    const rhombus = [[x + .056, y, z], [x, y, z - .051], [x - .056, y, z], [x, y, z + .051]]
    motif.push(face(rhombus, (i + j) % 2 ? teal : 0x632c26, [0, 2]),
      grid(4, 1, (k, h) => {
        const [u, v, w] = rhombus[k % 4]
        return [[u, v + (h - 1) * .0007, w], brass]
      }))
    if ((i + j) % 2) motif.push(face(rhombus.map(([a, h, b]) => [x + .25 * (a - x), h + .0006, z + .65 * (b - z)]), gilt, [0, 2]))
  }
  motif.push(face(Array.from({ length: 16 }, (_, i) => {
    const r = i % 2 ? .019 : .06
    return [r * cos(i * turn / 16), y, -r * sin(i * turn / 16)]
  }), gilt, [0, 2]))
  return join(...motif)
}

function caster() {
  const rim = spun([[.011, -.023], [.014, -.018, brass], [.038, -.014], [.043, -.016, brass],
    [.049, -.015, ebony], [.056, -.011, ebony], [.056, .011, ebony], [.049, .015, ebony],
    [.043, .016, brass], [.038, .014], [.017, .012, brass], [.013, .018], [.011, .024]], gilt, 20)
  const forks = signs.map(s => cord([[0, .055, s * .022], [.003, .096, s * .022],
    [.023, .12, s * .018], [.023, .124, 0]], .007, brass, 7, 6))
  return join(rim.rotateX(PI / 2).translate(0, .056001, 0), ...forks,
    spun([[.017, .12], [.023, .124], [.023, .135, brass], [.018, .14]], gilt, 12).translate(.023, 0, 0))
}

function trolley({ put, metal, wood, enamel }) {
  const feet = [], posts = [], gallery = []
  const shelf = .268
  for (const s of signs) for (const t of signs) {
    const x = s * .577, z = t * .302, id = `${s > 0 ? 'right' : 'left'}-${t > 0 ? 'front' : 'back'}`
    const wheel = put(`wheel-${id}`, 'slab', 'Brass caster', 'fitting', .37, metal,
      caster().rotateY(s * .16).translate(x - .023, 0, z))
    feet.push(put(`shoe-${id}`, wheel, 'Turned bun foot', 'prepLeg', .21, wood,
      spun([[.019, .14], [.026, .146], [.038, .155], [.043, .178], [.038, .191],
        [.032, .197], [.032, .208], [.044, .212], [.044, .22]], 0xffeac6, 14).translate(x, 0, z)))
  }
  const base = put('shelf', feet, 'Marquetry shelf', 'shelf', 5.9, wood, tray(shelf, .653, .372))
  put('inlay', base, 'Enamel compass inlay', 'panel', .17, enamel, parquet(shelf + .0007))
  for (const s of signs) for (const t of signs) {
    const x = s * .577, z = t * .302
    const post = put(`leg-${posts.length}`, base, 'Reeded walnut leg', 'prepLeg', .87, wood,
      spun([[.046, shelf], [.046, .28], [.034, .287], [.031, .307], [.042, .32], [.042, .337],
        [.03, .354], [.025, .37], [.031, .633, 0xffebc6, .005], [.033, .654], [.026, .666],
        [.032, .68], [.045, .693], [.05, .719], [.046, .737], [.034, .75], [.034, .772],
        [.046, .78], [.046, deck - .048]], 0xffe8ca, 20).translate(x, 0, z))
    posts.push(post)
    const collars = [[.042, .321], [.033, .647], [.042, .779]].map(([r, y]) => spun(
      [[r, y], [r + .002, y + .003], [r + .002, y + .009, brass], [r, y + .013]], gilt, 12).translate(x, 0, z))
    put(`collars-${posts.length}`, post, 'Gilt collars', 'fitting', .12, metal, loose(collars))
    gallery.push(spun([[.021, deck], [.019, .86], [.01, .865], [.009, .917], [.017, .922],
      [.018, .931], [.013, .942], [.006, .946]], gilt, 12).translate(s * .63, 0, t * .35))
  }
  const top = put('tray', posts, 'Walnut serving tray', 'prepTop', 7.6, wood, tray(deck, .692, .399))
  for (const s of signs) {
    gallery.push(cord([[-.63, .912, s * .35], [.63, .912, s * .35]], .006, gilt, 1, 8),
      cord([[s * .63, .912, -.35], [s * .63, .912, .35]], .006, gilt, 1, 8))
    for (let i = -2; i <= 2; i++) gallery.push(spun([[.012, deck], [.007, .859], [.004, .898],
      [.007, .905], [.007, .914]], gilt, 8).translate(.21 * i, 0, s * .35))
  }
  put('rail', top, 'Pierced brass gallery', 'fitting', .88, metal, join(...gallery))
  const handle = signs.map(s => cord([[-.654, deck, s * .232], [-.669, .913, s * .232],
    [-.755, .984, s * .232], [-.769, 1, s * .21], [-.769, 1, s * .177]], .012, gilt, 12, 8))
  put('handle', top, 'Bent brass handle', 'fitting', .49, metal, join(...handle,
    spun([[.021, -.181], [.024, -.172], [.024, -.16, brass], [.019, -.154, ebony],
      [.019, .154, ebony], [.024, .16, brass], [.024, .172], [.021, .181]], gilt, 14).rotateX(PI / 2).translate(-.769, 1, 0)))
  return top
}

// A wedge carries the outer glaze and any decoration in its arc. Fresh radial
// faces follow the complete section: foot ring, well, lip or sponge and jam.
function wedges(section, n, stops, paint, garnishes = []) {
  const skins = [], caps = [], last = section.length - 1
  const point = (i, j) => {
    const [r, y, , wave = 0] = section[j], a = turn * i / n
    const w = wave * cos(12 * a)
    return [(r + w) * cos(a), y + w * .45, -(r + w) * sin(a)]
  }
  const centre = j => [0, section[j][1], 0]
  for (let k = 1; k < stops.length; k++) {
    const a = stops[k - 1], b = stops[k]
    const cap = j => {
      const arc = Array.from({ length: b - a + 1 }, (_, i) => point(a + i, j))
      return face([centre(j), ...(j ? arc : arc.reverse())], section[j][2], [0, 2])
    }
    const rim = grid(b - a, last, (i, j) => [point(a + i, j), section[j][2]])
    skins.push(join(rim, cap(0), cap(last), ...(garnishes[k - 1] ?? [])))
    const wall = i => {
      const axes = [abs(cos(i * turn / n)) > .7 ? 0 : 2, 1]
      if (paint) {
        const points = [centre(0), ...section.map((_, j) => point(i, j)), centre(last)]
        return face(i === a ? points : points.reverse(), paint, axes)
      }
      // A fresh cake slice exposes the stratigraphy, not one uniform cap.
      const bands = []
      for (let j = 0; j < last; j++) {
        if (section[j][1] === section[j + 1][1]) continue
        const points = [centre(j), point(i, j), point(i, j + 1), centre(j + 1)]
        bands.push(face(i === a ? points : points.reverse(), section[j][2], axes))
      }
      return join(...bands)
    }
    caps.push([wall(a), wall(b)])
  }
  return fracture(skins, caps)
}

function dish(radius) {
  const r = radius, c = milk, g = gilt, t = teal
  return wedges([[r * .42, .004, c], [r * .43, 0, c], [r * .47, 0, c], [r * .49, .006, c],
    [r * .79, .007, c], [r * .96, .018, c, .003], [r, .024, g, .004], [r, .027, g, .004],
    [r * .969, .027, t, .004], [r * .901, .023, t, .003], [r * .885, .021, g],
    [r * .87, .018, c], [r * .85, .014, c]], 48, [0, 8, 14, 24, 29, 37, 43, 48], 0xe0cbac)
}

function berry(x, y, z) {
  return join(bead([x, y, z], [.011, .01, .011], cherry, 7),
    bead([x + .006, y + .009, z], [.01, .0024, .004], 0x347448, 6))
}

function cake() {
  const angles = [0, 7, 10, 16, 20, 24]
  const cream = 0xffdba7
  const decor = angles.slice(1).map((stop, i) => {
    const a = (stop + angles[i]) * PI / 24, x = .071 * cos(a), z = -.071 * sin(a)
    return [spun([[.017, .101], [.021, .107, milk, .005], [.016, .117, milk, .005], [.004, .124]], milk, 12).translate(x, 0, z),
      berry(x, .13, z), box([0, .016, 0], [.031, .051, .003], cocoa).rotateZ(.41).rotateY(a).translate(x * .56, .107, z * .56)]
  })
  return wedges([[.098, 0, praline], [.1, .026, praline], [.101, .026, cream], [.101, .034, cream],
    [.098, .034, cherry], [.098, .041, cherry], [.1, .041, praline], [.1, .065, praline],
    [.101, .065, cream], [.101, .078, cream], [.102, .078, cocoa], [.102, .092, cocoa],
    [.104, .095, cocoa], [.099, .102, 0x6e3032]], 24, angles, null, decor)
}

function sweets({ put, metal, china, glaze, bake }, top) {
  const dishOn = (key, base, x, y, z, radius, mass) => put(key, base, 'Fluted Limoges porcelain', 'plate', mass, china, dish(radius), x, y, z)
  const platter = dishOn('salver', top, -.178, deck, 0, .34, 2.5)
  chalet(bake, platter, -.178, deck + .014)
  const stand = dishOn('stand', top, .375, deck, -.126, .185, .83)
  const column = put('stem', stand, 'Baluster cake stand', 'fitting', .35, metal,
    spun([[.048, 0], [.049, .005], [.027, .011, brass], [.014, .023], [.009, .065],
      [.021, .091], [.02, .104], [.011, .115], [.011, .173], [.033, .186], [.033, .194]], gilt, 16), .375, deck + .014, -.126)
  const tier = dishOn('tier', column, .375, deck + .204, -.126, .139, .44)
  for (let i = 0; i < 7; i++) {
    const a = i * turn / 7
    const layers = [box([0, .014, 0], [.071, .028, .065], cocoa), box([0, .033, 0], [.07, .01, .064], milk),
      box([0, .05, 0], [.071, .024, .065], i % 2 ? 0xb02142 : 0x9ead54),
      join(box([0, .064, 0], [.072, .005, .066], cocoa), berry(0, .074, 0))]
    put(`opera-${i}`, stand, 'Pistachio and raspberry opéra', 'carving', .093, glaze,
      loose(layers.map(g => g.rotateY(a))), .375 + .11 * cos(a), deck + .014, -.126 - .11 * sin(a))
  }
  for (let i = 0; i < 6; i++) {
    const a = i * turn / 6, color = [0xe57686, 0x9fb353, 0xf6bf67][i % 3]
    const shell = spun([[.026, 0], [.031, .005], [.032, .009, color, .002], [.032, .014], [.029, .018]], color, 14)
    put(`macaron-${i}`, tier, 'Filled macaron', 'carving', .027, glaze, loose([shell,
      spun([[.029, .018], [.03, .022], [.029, .026]], milk, 12), shell.clone().rotateX(PI).translate(0, .044, 0)]),
      .375 + .076 * cos(a), deck + .218, -.126 - .076 * sin(a))
  }
  const plate = dishOn('plate', top, .36, deck, .205, .139, .42)
  put('gateau', plate, 'Black Forest gâteau', 'carving', .88, glaze, cake(), .36, deck + .014, .205)
}

// A small colour swatch in physical units. Fine pits and browned spots run
// continuously across biscuit seams, without stretching on the thin edges.
function toastedCrumb() {
  let state = 47
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  return swatch(128, 128, (u, v) => {
    const a = turn * u, b = turn * v, fleck = random()
    const toast = .035 * sin(3 * a + sin(7 * b)) * cos(5 * b + a) + .025 * cos(9 * a + 7 * b)
    return [0xffffff, .99 + toast + .15 * (random() - .5) - (fleck < .026 ? .26 : 0)]
  })
}

function grainUV(g) {
  const { position, uv } = g.attributes
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i)
    uv.setXY(i, (position.getX(i) + .67 * z) * 5, (position.getY(i) - .5 * z) * 5)
  }
}

export function patisserie(add) {
  const metal = finish(.25, .69), wood = finish(.32, .05, { map: walnut() })
  const china = finish(.2, .08), enamel = finish(.29, .14), glaze = finish(.37)
  const ginger = finish(.63, 0, { map: toastedCrumb() })
  // In the drawing X runs along the trolley and Z points towards the viewer.
  // Bake the identical transform into the whole skin and every loose portion.
  function put(id, parent, label, type, mass, material, model, x = 0, y = 0, z = 0) {
    const key = `pastry-${id}`, { geometry = model, cuts } = model
    if (material === ginger && cuts && id !== 'back') geometry.userData.icedBiscuit = true
    const place = g => {
      if (material === ginger) grainUV(g)
      g.rotateY(PI / 2).translate(-1.74 + z, y, -1.35 - x)
    }
    place(geometry)
    cuts?.forEach(place)
    const kind = material === wood ? 'wood' : material === metal ? 'metal' :
      material === china || material === enamel ? 'ceramic' : 'bread'
    add({ key, parent, label, type, kind, mass, material, geometry, cuts })
    return key
  }
  const bake = (id, base, label, mass, model, x, y, z, iced = false) =>
    put(id, base, label, 'cookie', mass, iced ? glaze : ginger, model, x, y, z)
  const top = trolley({ put, metal, wood, enamel })
  sweets({ put, metal, china, glaze, bake }, top)
}
