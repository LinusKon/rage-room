import { bead, box, cord, face, finish, fracture, grid, join, turn } from './craft.js'
import { compound, crystal, place, power, spun } from './salon-forms.js'

const { cos, sin, PI } = Math
const gold = 0xe9a748, glint = 0xffdf91, tarnish = 0x965129, silver = 0xe2e9eb
const ink = 0x151b24, ruby = 0x9d1430, cream = 0xfff1d3, jade = 0x076454
const sides = [-1, 1]
const joints = (...cuts) => ({ geometry: join(...cuts), cuts })

// Work from each piece of furniture's own datum. The top is a load-bearing
// part, not an offset to bake into the free-standing pieces of the kit.
function surface(add, x, y, z, angle = 0) {
  const put = place(add, x, z, angle)
  return (key, type, label, parent, mass, material, shape) => {
    const lift = g => g.translate(0, y, 0)
    lift(shape.geometry ?? shape)
    shape.cuts?.forEach(lift)
    return put(`vanity-${key}`, type, label, parent, mass, material, shape)
  }
}

function shavingStand(add, { metal, enamel, cloth }) {
  const put = surface(add, 6.57, .826, -2.422, -.09)
  const foot = spun([[.117, 0, ink], [.128, .004, tarnish], [.128, .01], [.121, .013, glint],
    [.119, .015, ink], [.114, .023, jade], [.11, .024]], ink, 36).scale(1, 1, .53)
  const saucer = spun([[.041, .024], [.044, .03], [.043, .035, glint], [.037, .035], [.034, .028, ink]], gold)
    .translate(-.055, 0, 0)
  const stand = put('stand', 'fitting', 'Gilt shaving stand', 'spa-top', .64, metal, joints(foot, saucer,
    spun([[.023, .024], [.023, .031], [.013, .034], [.008, .042], [.007, .156], [.011, .163],
      [.01, .174], [.006, .178, glint]], gold, 14).translate(.057, 0, -.043)))
  const fork = put('fork', 'fitting', 'Razor cradle', stand, .055, metal,
    join(...sides.map(s => cord([[.057, .16, -.043], [.057 + s*.015, .16, -.031],
      [.057 + s*.016, .16, -.009], [.057 + s*.016, .16, .012]], .004, gold, 10, 8))))

  const handle = put('brush', 'fitting', 'Oxblood shaving brush', stand, .128, enamel,
    spun([[.028, .028, ink], [.032, .032, gold], [.032, .037, glint], [.033, .04], [.034, .048],
      [.029, .057], [.022, .064], [.021, .072], [.031, .084, ruby, .002], [.031, .093, ruby, .002],
      [.03, .095, gold], [.03, .098, glint], [.028, .1, ink], [.029, .104, gold], [.028, .107, glint]], ruby, 36)
      .translate(-.055, 0, 0))
  // The band travels *with* the flaring hairs. The loaded tips on one side
  // cling together, leaving a crescent of dry silver hair opposite them.
  const hair = [[.025, .107, 0x3c2824], [.03, .119, 0xe1b983], [.037, .133, 0x5a4033],
    [.042, .146, 0x32272a], [.046, .157, 0xbca787], [.045, .164, 0xf9e5bf], [.036, .173, cream],
    [.021, .179, cream], [0, .182, cream]]
  const tuft = grid(72, hair.length - 1, (i, j) => {
    const a = turn * i / 72, [r, y, color] = hair[j], w = sin(19*a) * cos(7*a)
    const radius = r * (i % 2 ? 1 : .958 + .034*w)
    return [[-.055 + radius*cos(a), y + .0025*w*sin(PI*j/8), -radius*sin(a)],
      j > 0 && j < 7 && i % 3 === 1 ? (j < 4 ? 0x40302a : 0xc6ae91) : color]
  }, true)
  put('badger', 'fabric', 'Soap-loaded badger knot', handle, .032, cloth, join(tuft,
    bead([-.036, .174, .013], [.024, .013, .021], 0xfffefd, 14),
    bead([-.018, .164, .016], [.011, .014, .012], 0xe9f4ff, 12)))

  const grip = spun([[.01, .045], [.013, .048], [.013, .055], [.01, .057, ink], [.01, .127],
    [.012, .129, glint], [.012, .133], [.008, .136], [.008, .155], [.011, .161]], gold, 16)
  const knurl = grid(24, 22, (i, j) => {
    const a = turn * (i + .5*(j%2)) / 24, ridge = (i + (j >> 1)) % 2
    const r = ridge ? .0117 : .0102
    return [[r*cos(a), .058 + .0031*j, -r*sin(a)], ridge ? glint : tarnish]
  }, true)
  const razor = put('razor', 'fitting', 'Knurled safety razor', fork, .118, metal,
    join(grip, knurl, box([0, .166, 0], [.063, .004, .031], gold),
      ...Array.from({ length: 13 }, (_, i) => box([.0047*(i-6), .166, 0], [.0025, .0042, .037], silver)))
      .translate(.057, 0, 0))
  put('blade', 'fitting', 'Double-edge razor head', razor, .032, metal, join(
    box([.057, .169, 0], [.062, .002, .036], 0x7f909e),
    grid(1, 10, (i, j) => [[.026 + i*.062, .17 + .005*sin(PI*j/10), .0032*(j-5)], silver])))
}

function lather(add, { enamel, soap }) {
  const put = surface(add, 6.344, .826, -2.274)
  const bowl = put('bowl', 'panel', 'Fluted shaving bowl', 'spa-top', .34, enamel,
    crystal([[.049, 0, tarnish], [.052, .004, gold], [.052, .009, glint], [.046, .014],
      [.068, .027, jade, .005], [.079, .047, jade, .005], [.082, .064, jade, .004], [.083, .068, gold],
      [.083, .073, glint], [.076, .073, gold], [.074, .066, cream], [.07, .05, cream],
      [.055, .032, cream], [.036, .023, cream]], 0x053c38, 40, 5))
  // A hollow left by the brush, a ridge of lather and a thin tongue spilling
  // over the lip. The foam starts on the inner floor, not at the rim.
  const rows = [[.036, .023], [.054, .033], [.069, .051], [.072, .066], [.067, .082],
    [.051, .092], [.04, .088], [.033, .079], [.023, .074], [0, .073]]
  const swirl = grid(40, rows.length - 1, (i, j) => {
    const a = turn * i / 40, [r, h] = rows[j], peak = Math.max(0, sin(3*a - j*.75)) ** 3
    const v = Math.max(0, j - 3) / 6, w = sin(PI*v)
    return [[r*cos(a) - .018*v, h + w * (.019*peak + .009*cos(a)), -r*sin(a) + .012*v],
      j === 3 || j === 8 ? 0xc8dbe8 : 0xfdfefe]
  }, true)
  const spill = join(bead([.068, .077, .035], [.023, .016, .018], 0xffffff, 14),
    bead([.076, .061, .038], [.012, .023, .011], 0xecf7ff, 12),
    bead([.064, .089, .028], [.011, .01, .011], 0xffffff, 10))
  put('froth', 'fabric', 'Whipped shaving lather', bowl, .046, soap, joints(swirl, spill))
  put('suds', 'fabric', 'Dropped suds', 'spa-top', .006, soap, join(
    bead([.115, .004, .052], [.025, .004, .012], 0xe7f3ff, 14),
    bead([.11, .008, .051], [.013, .007, .011], 0xffffff, 12),
    bead([.101, .008, .047], [.006, .006, .005], 0xffffff)))
}

function jewels(add, { metal, enamel }) {
  const put = surface(add, 6.595, .826, -2.257, -.32)
  const band = []
  for (const s of sides) for (let i = 0; i < 7; i++) {
    const x = s * (.034 + i*.011)
    band.push(box([x, .003, 0], [.0105, .006, .028], gold),
      box([x, .0065, 0], [.009, .002, .014], i%3 === 0 ? 0xe5a548 : glint))
  }
  const watch = put('watch', 'fitting', 'Dinner watch', 'spa-top', .207, metal, joints(
    join(...band.slice(0, 14)), join(...band.slice(14)),
    join(spun([[.028, 0], [.031, .004], [.031, .012, gold, .001], [.028, .016, glint],
      [.025, .016], [.024, .013, ink]], gold, 32), bead([0, .008, -.031], [.004, .004, .004], gold))))
  put('dial', 'fitting', 'Eleven fifty-five', watch, .009, metal, join(
    ...Array.from({ length: 12 }, (_, i) => box([.02, .0134, 0], [.004, .0008, .0018], glint).rotateY(turn*i/12)),
    box([0, .014, -.01], [.0017, .001, .02], silver).rotateY(PI/6),
    box([0, .015, -.0065], [.002, .001, .013], gold).rotateY(PI/72), bead([0, .016, 0], [.002, .001, .002], ruby)))
  for (const [i, x, z, a] of [[0, 6.13, -2.259, .27], [1, 6.194, -2.285, -.63]]) {
    const stud = surface(add, x, .826, z, a)
    const mount = stud(`link-${i}`, 'fitting', 'Gold cufflink', 'spa-top', .023, metal, join(
      bead([0, .004, 0], [.015, .004, .005], gold),
      spun([[.003, .007], [.004, .016], [.017, .019], [.017, .023, glint]], gold, 8)))
    stud(`stone-${i}`, 'fitting', 'Cabochon setting', mount, .004, enamel,
      spun([[.014, .023], [.014, .025], [.01, .03, 0x31b391], [.009, .031]], jade, 8))
  }
}

function payPacket(add, { paper, metal, enamel }) {
  // The temporary Santa has already counted it. Notes fan out of a slit
  // between the folded side wings, with the torn seal left on the flap.
  const put = surface(add, 8.091, .834, -5.807, -PI/2 + .09)
  const back = box([0, .0015, 0], [.218, .003, .128], ruby)
  const flap = face([[-.109, 0, 0], [-.022, 0, -.069], [.022, 0, -.069], [.109, 0, 0]], 0xbe2441, [0, 2])
    .rotateX(1.18).translate(0, .003, -.064)
  const pocket = join(face([[-.109, .022, -.007], [0, .022, .023], [.109, .022, -.007],
    [.109, .022, .064], [-.109, .022, .064]], 0xd73748, [0, 2]),
    ...sides.map(s => box([s*.108, .0125, .0285], [.002, .019, .071], ruby)),
    box([0, .0125, .063], [.214, .019, .002], ruby))
  const envelope = put('envelope', 'paper', 'Opened pay packet', 'santa-vanity', .015, paper, joints(back, flap, pocket))
  const cash = []
  for (let i = 0; i < 3; i++) {
    const bill = [box([0, .001, 0], [.157, .002, .075], 0xd2edbb),
      box([0, .0022, 0], [.146, .0005, .065], 0x40785b), box([0, .0026, 0], [.14, .0004, .06], 0xa5cf99),
      bead([0, .003, 0], [.023, .0006, .029], 0x38775c, 14),
      bead([0, .0037, -.007], [.009, .0005, .013], 0xd6edb9),
      bead([0, .0037, .01], [.016, .0005, .007], 0xd6edb9)]
    for (const s of sides) {
      bill.push(bead([s*.061, .003, -.021], [.008, .0006, .008], jade),
        box([s*.041, .003, 0], [.022, .0006, .003], jade))
    }
    cash.push(join(...bill).translate(0, 0, -.0375).rotateX(.12).translate(0, 0, .0375)
      .rotateY((i-1)*.136).translate(.012*(i-1), .003 + .0046*i, -.009))
  }
  put('pay', 'paper', 'Cash in hand', envelope, .008, paper, joints(...cash))
  put('seal', 'fitting', 'Broken seal', envelope, .007, metal,
    spun([[.015, 0], [.018, .002], [.017, .004, glint], [.013, .005]], gold, 14)
      .translate(0, 0, -.05).rotateX(1.18).translate(0, .003, -.064))
  const tips = surface(add, 8.054, .834, -5.627)
  const coins = []
  for (const [x, z] of [[0, 0], [.036, .009], [.013, .042]]) coins.push(
    spun([[.015, 0], [.015, .003, glint], [.011, .003], [.01, .0033, silver]], gold, 16).translate(x, 0, z))
  tips('tip', 'fitting', 'Loose change', 'santa-vanity', .034, metal, joints(...coins))

  const specs = surface(add, 8.318, .834, -5.531, -PI/2 - .19)
  const frames = [cord([[-.014, .011, 0], [0, .02, -.006], [.014, .011, 0]], .0027, gold)]
  for (const s of sides) {
    frames.push(grid(28, 6, (i, j) => {
      const a = turn*i/28, b = turn*j/6, r = .035 + .0025*cos(b)
      return [[s*.048 + r*cos(a), .011 + .0025*sin(b), .92*r*sin(a)], gold]
    }, true), cord([[s*.081, .011, 0], [s*.085, .005, -.006], [s*.065, .002, -.01],
      [-s*.047, .002, -.028]], .002, tarnish, 12, 8).translate(0, s < 0 ? .004 : 0, 0))
  }
  const folded = joints(...frames)
  folded.geometry.computeBoundingBox()
  const rest = -folded.geometry.boundingBox.min.y
  for (const part of [folded.geometry, ...frames]) part.translate(0, rest, 0)
  specs('specs', 'fitting', 'Folded stage spectacles', 'santa-vanity', .039, metal, folded)
  specs('nose', 'fitting', 'Emergency reindeer nose', 'santa-vanity', .016, enamel,
    bead([-.038, .028, .085], [.032, .028, .029], 0xf1192a, 16))
}

// One continuous leather shell over a padded wood carcass. Each row travels
// around a rounded rectangle, from the bottom up and back down the lining.
function shell(h, stitches) {
  const profile = [[.012, 0, 0x482331], [.002, .006, 0x804329], [0, .014, 0xb2673c], [.001, .019, 0x6e3321],
    [.001, h-.021, 0x943d24], [0, h-.015, 0xd78241], [0, h-.006, 0x7b3621], [.005, h, 0xefaa61],
    [.016, h, 0x763827], [.019, h-.005, 0x0d5547], [.019, .02, 0x094239], [.026, .016, 0x176458]]
  function rim(i, j) {
    const [inset, y] = profile[j], a = turn*i/40
    return [(.313-inset)*power(cos(a), .21), y, -(.188-inset)*power(sin(a), .21)]
  }
  const end = j => face(Array.from({ length: 40 }, (_, i) => rim(j ? i : -i, j)), profile[j][2], [0, 2])
  const last = profile.length - 1
  if (!stitches) return join(end(0), grid(40, last, (i, j) => [rim(i, j), profile[j][2]], true), end(last))

  // The stitched front can pull off without taking the hinge rail or
  // the lining under the costume with it. Close each exposed mitre.
  const skin = [join(end(0), end(last))]
  const caps = [[grid(40, 1, (i, j) => [rim(i, j*last), tarnish], true)]]
  const mitre = (i, reverse) => {
    const edge = profile.map((_, j) => rim(i, j))
    return face(reverse ? edge.reverse() : edge, tarnish)
  }
  for (const start of [5, 15, 25, 35]) {
    const wall = grid(10, last, (i, j) => [rim(start+i, j), profile[j][2]])
    skin.push(start === 25 ? join(wall, ...stitches) : wall)
    caps.push([mitre(start, true), mitre(start+10, false),
      grid(10, 1, (i, j) => [rim(start+i, (1-j)*last), tarnish])])
  }
  const pieces = fracture(skin, caps)
  compound(pieces.geometry, [
    { at: [0, .008, 0], box: [.304, .008, .179] },
    ...sides.flatMap(s => [
      { at: [0, h/2, s*.178], box: [.295, h/2, .009] },
      { at: [s*.303, h/2, 0], box: [.009, h/2, .168] },
    ]),
  ])
  return pieces
}

function costumeCase(add, { leather, cloth, metal }) {
  const put = surface(add, 7.593, 0, -5.81, -.11)
  const seams = []
  for (const y of [.026, .141]) for (let i = -19; i <= 19; i++) {
    const x = i*.013
    // Saddle stitches follow the corner radius as the leather turns away.
    const z = .187 * (1 - Math.abs(x/.312) ** (2/.21)) ** (.21/2)
    seams.push(box([x, y, z], [.008, .0018, .003], 0xefbd86))
  }
  const base = put('case', 'board', 'Leather touring case', 'slab', 2.37, leather, shell(.17, seams))
  // Hinge axis at the back lip. Rotate the lining and everything pinned to
  // it together, leaving the moustache removable independently of the lid.
  const open = g => g.translate(0, -.063, -.188).rotateX(1.416).translate(0, .17, -.188)
  const lid = put('case-lid', 'board', 'Velvet-lined case lid', base, .93, leather, join(open(shell(.063)),
    ...sides.map(s => spun([[.011, -.044], [.011, .044]], tarnish, 12)
      .rotateZ(PI/2).translate(.19*s, .17, -.181))))
  const fittings = [], handle = []
  for (const s of sides) {
    const x = s*.202
    fittings.push(join(box([x, .088, .185], [.05, .142, .009], 0x522721),
      box([x, .128, .194], [.053, .054, .012], tarnish), box([x, .13, .2], [.045, .042, .006], gold),
      box([x, .143, .207], [.031, .011, .009], glint), bead([x, .122, .204], [.004, .006, .002], ink),
      ...[.033, .078].map(y => bead([x, y, .191], [.005, .005, .003], gold))))
    handle.push(box([s*.087, .084, .191], [.032, .03, .01], gold),
      cord([[s*.087, .084, .195], [s*.087, .084, .221], [s*.07, .084, .225]], .006, glint))
  }
  put('clasps', 'fitting', 'Suitcase locks', base, .19, metal, joints(...fittings))
  put('handle', 'upholstery', 'Worn carrying handle', base, .11, leather, join(...handle,
    cord([[-.074, .084, .225], [0, .08, .231], [.074, .084, .225]], .014, 0x482225, 10, 10)))
  const card = put('card', 'paper', 'Moustache backing card', lid, .025, cloth,
    open(box([0, .018, 0], [.336, .004, .154], 0xd29a55)))
  const curls = []
  for (const s of sides) {
    curls.push(open(join(...Array.from({ length: 8 }, (_, i) => {
      const z = (i - 3.5)*.008
      return cord([[0, .026, -.014 + z*.43], [s*.043, .025, -.007 + z], [s*.089, .026, .025 + z*.76],
        [s*.125, .026, .028 + z*.45], [s*.142, .026, -.013 + z*.13]], .006,
        i%3 === 0 ? 0xd5c5b4 : cream, 13, 8)
    }))))
  }
  put('moustache', 'fabric', 'Spare handlebar moustache', card, .035, cloth, joints(...curls))
  const straps = []
  for (const s of sides) straps.push(open(join(box([s*.221, .02, 0], [.031, .008, .335], 0x592831),
    box([s*.221, .028, 0], [.045, .01, .054], gold), box([s*.221, .034, 0], [.031, .004, .035], 0x60231e))))
  put('straps', 'fabric', 'Lid straps', lid, .12, leather, joints(...straps))

  const folded = []
  for (let k = 0; k < 3; k++) {
    folded.push(grid(32, 12, (i, j) => {
      const a = turn*i/32, t = PI*(j/12 - .5), r = power(cos(t), .36)
      const x = power(cos(a), .28)*r, z = -power(sin(a), .28)*r
      return [[-.104 + .172*x + .006*sin(k), .051 + .07*k + .035*power(sin(t), .38), .148*z],
        z > .8 && k === 1 ? cream : i%5 === 0 ? 0xba1634 : k === 0 ? 0x821534 : 0xdd2634]
    }, true))
  }
  const suit = put('suit', 'fabric', 'Folded velvet breeches', base, .88, cloth, joints(...folded))
  const glove = [bead([0, .019, .014], [.061, .019, .062], cream, 16),
    bead([-.059, .016, -.006], [.019, .016, .047], cream, 12).rotateY(.56),
    spun([[.054, .049], [.068, .066], [.067, .104], [.058, .108]], 0xf7e9d6, 20)
      .scale(1, 1, .34).rotateX(PI/2).translate(0, .024, 0)]
  for (let i = 0; i < 4; i++) {
    const length = [.05, .057, .052, .042][i]
    glove.push(bead([.026*(i-1.5), .014, -.02 - length*.84], [.0145, .014, length], 0xfff6e4, 12)
      .rotateY((1.5-i)*.064))
  }
  put('glove', 'fabric', 'Spare kid glove', suit, .082, cloth, join(...glove).rotateY(-.76).translate(-.101, .226, .004))
  const bell = put('bell', 'fitting', 'Town crier’s bell', base, .47, metal,
    spun([[.088, .016, tarnish], [.09, .021], [.086, .029, glint], [.079, .032], [.066, .057], [.055, .104],
      [.05, .113, glint], [.047, .128], [.033, .141], [.016, .145, tarnish]], gold, 28).translate(.18, 0, -.028))
  put('bell-grip', 'board', 'Bell handle', bell, .101, leather,
    spun([[.017, .145, gold], [.021, .156, glint], [.019, .163], [.014, .18], [.019, .233],
      [.028, .248], [.027, .266], [.018, .276, gold], [.008, .28, glint]], ink, 16).translate(.18, 0, -.028))
}

export function backstage(add) {
  const m = { metal: finish(.23, .62), enamel: finish(.24, .11), paper: finish(.72), cloth: finish(.86),
    leather: finish(.46, .06), soap: finish(.39) }
  shavingStand(add, m)
  lather(add, m)
  jewels(add, m)
  payPacket(add, m)
  costumeCase(add, m)
}
