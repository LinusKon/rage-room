import { box, cord, grid, join, turn } from './craft.js'
import { spun } from './salon-forms.js'
import { band, blue, brass, bronze, coin, fan, gold, ivory, jade, relief, rim, ruby } from './horloge-forms.js'

const { PI, sin, cos } = Math

function pendulum({ put, metal }, seat) {
  const suspension = put('suspension', 'fitting', 'Pendulum suspension spring', seat, .29, metal, join(
    box([0, 1.372, -.017], [.093, .039, .081], bronze),
    coin(0, 1.348, [[.024, -.045], [.024, -.004], [.012, 0], [.012, .028], [.017, .03, gold],
      [.014, .038], [.01, .04, blue]], brass, 24)))
  // Pivot at (0, 1.348, .011) in the elevation. Keep the complete gridiron,
  // lens and regulating nut on a single rigid body for the live swing.
  const parts = [box([0, 1.274, .011], [.018, .149, .013], bronze)]
  for (let i = -2; i <= 2; i++) {
    parts.push(spun([[.0036, .575], [.0036, 1.212]], i % 2 ? ivory : gold, 8).translate(i * .015, 0, .011))
  }
  for (const y of [1.206, .97, .722, .61]) {
    parts.push(box([0, y, .011], [.076, .019, .014], brass),
      box([0, y, .02], [.073, .006, .004], gold))
  }
  parts.push(coin(0, .518, [[.086, -.022], [.128, -.006, bronze], [.141, .004], [.144, .013, brass],
    [.142, .023, gold], [.136, .026, bronze], [.132, .027, jade], [.126, .031, jade],
    [.121, .033, gold], [.106, .039, brass], [.078, .044, gold], [.043, .048, brass], [.012, .049, gold]], gold, 64),
  band(0, .518, .093, .0025, .041, .002, bronze, 64),
  coin(0, .518, [[.06, .045], [.06, .049, gold], [.057, .052, brass], [.054, .053, jade]], bronze, 48),
  fan(.047, 2.77, 11).translate(0, .518, .053), fan(.047, 2.77, 11).rotateZ(PI).translate(0, .518, .053),
  coin(0, .518, [[.011, .053], [.011, .057, brass], [.008, .06, ruby]], gold, 16),
  spun([[.005, .322], [.006, .34], [.021, .342, brass], [.022, .355, gold, .002], [.007, .358], [.006, .388]],
    bronze, 24).translate(0, 0, .011))
  put('pendulum', 'fitting', 'Gridiron pendulum', suspension, 2.44, metal, join(...parts))
}

function weights({ put, metal }, seat) {
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'left' : 'right', x = s * .184, y = s < 0 ? .663 : .773
    const bracket = put(`roller-${side}`, 'fitting', 'Cable drum and clevis', seat, .24, metal, join(
      box([x, 1.36, .084], [.029, .061, .024], bronze),
      coin(x, 1.33, [[.016, .07], [.016, .098], [.031, .099, bronze], [.031, .104, brass],
        [.026, .106, bronze], [.026, .121, bronze], [.032, .123, gold], [.032, .127],
        [.029, .13, brass], [.025, .131, jade], [.012, .132, blue], [.009, .135, gold]], brass, 28)))
    const cable = [coin(x, y + .322, [[.008, .092], [.025, .096, bronze], [.025, .103, gold],
      [.021, .106, bronze], [.021, .121], [.025, .123, gold], [.025, .127], [.02, .13, brass], [.007, .131, blue]], brass, 24),
    box([x, y + .303, .096], [.012, .058, .012], brass)]
    for (const sign of [-1, 1]) {
      cable.push(cord([[x + sign * .027, 1.33, .113], [x + sign * .022, y + .322, .113]], .0019, ivory, 1, 5))
    }
    const rope = put(`cable-${side}`, 'fitting', 'Braided weight cable', bracket, .12, metal, join(...cable))
    put(`weight-${side}`, 'fitting', s < 0 ? 'Going train weight' : 'Striking train weight', rope, 3.25, metal,
      spun([[.013, 0, bronze], [.024, .007], [.032, .012, gold], [.043, .023, brass], [.045, .03, gold],
        [.045, .038, bronze], [.04, .041, jade], [.04, .049, jade], [.044, .052, gold], [.044, .059, brass],
        [.042, .063, gold], [.042, .217, gold], [.044, .22, brass], [.044, .227, gold], [.04, .23, jade],
        [.04, .238, jade], [.045, .242, brass], [.045, .249, gold], [.036, .259, bronze], [.02, .265, brass],
        [.013, .269, gold], [.013, .284]], brass, 32).translate(x, y, .103))
  }
}

// Four points per tooth. Bore and spokes stay open all the way through;
// alternating flats on the flanks catch light as the eye moves past them.
function wheel(x, y, n, phase, spokes) {
  const r = n * .0026, root = r - .003, bore = root - .007
  const teeth = grid(n * 4, 6, (i, j) => {
    const a = (Math.floor(i / 4) + [0, .18, .49, .67][i % 4]) * turn / n
    const tip = i % 4 === 1 || i % 4 === 2, outer = tip ? r + .003 : root
    const rad = [outer, outer, outer - .001, bore, bore - .001, bore - .001, outer][j]
    const z = [.125, .139, .141, .141, .139, .125, .125][j]
    const tone = [bronze, tip ? ivory : bronze, gold, brass, gold, bronze, bronze][j]
    return [[rad * cos(a), rad * sin(a), z], tone]
  }, true)
  const parts = [teeth, coin(0, 0, [[.008, .074], [.008, .123, blue], [.014, .124], [.015, .14, gold],
    [.013, .145, brass], [.01, .146, blue], [.007, .15, gold], [.004, .151, ruby]], brass, 24)]
  for (let j = 0; j < spokes; j++) {
    parts.push(relief([[-.005, .009], [-.003, bore * .78], [-.006, bore], [.006, bore],
      [.003, bore * .78], [.005, .009]], .127, .011, gold).rotateZ(turn * j / spokes))
  }
  if (n > 20) parts.push(band(0, 0, .035, .003, .137, .004, brass, 40))
  return join(...parts).rotateZ(phase).translate(x, y, 0)
}

// Behind the enamel: the winding squares and the hand spindle come through
// the dial but are carried by their own wheels, not by the brittle face.
export function dialTrain(put, metal, carrier, centre) {
  const drive = put('centre-wheel', 'fitting', 'Centre wheel', carrier, .32, metal,
    wheel(0, centre, 36, 0, 6).translate(0, 0, -.058))
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'left' : 'right', x = .147 * s, y = centre - .079
    const barrel = put(`barrel-${side}`, 'fitting', 'Winding barrel', carrier, .42, metal, join(
      coin(x, y, [[.058, .016], [.065, .022, gold], [.065, .06], [.056, .065, jade]], bronze, 40),
      wheel(x, y, 28, s * .044, 6).translate(0, 0, -.058)))
    put(`key-${side}`, 'fitting', 'Winding square', barrel, .05, metal, join(
      coin(x, y, [[.008, .09], [.008, .165], [.017, .167, bronze], [.016, .17, gold],
        [.013, .171, brass], [.01, .172, blue]], bronze, 24),
      box([x, y, .174], [.009, .007, .008], gold)))
  }
  put('third-wheel', 'fitting', 'Third wheel', carrier, .17, metal,
    wheel(0, centre + .156, 24, .035, 5).translate(0, 0, -.058))
  put('fourth-wheel', 'fitting', 'Fourth wheel', carrier, .11, metal,
    wheel(.089, centre + .21, 16, .112, 4).translate(0, 0, -.058))
  put('cock', 'fitting', 'Balance cock', carrier, .28, metal, join(
    relief([[-.21, .144], [-.171, .183], [-.059, .169], [-.02, .188], [.021, .188], [.086, .227],
      [.145, .227], [.189, .19], [.165, .174], [.096, .19], [.019, .14], [-.044, .137], [-.17, .152]],
    .091, .014, brass).translate(0, centre, 0),
    ...[-1, 1].map(s => coin(.168 * s, centre + (s > 0 ? .192 : .165),
      [[.012, .016], [.012, .106], [.014, .109, bronze], [.01, .113, gold]], brass, 16)),
    coin(0, centre + .156, [[.021, .103], [.021, .108, gold], [.014, .114, jade], [.007, .115, ruby]], brass, 24)))
  return drive
}

function escapement({ put, metal }, seat) {
  const bridge = put('bridge', 'fitting', 'Movement bridge', seat, .94, metal, join(
    relief([[-.084, 1.39], [.084, 1.39], [.079, 1.357], [.129, 1.238], [.106, 1.222], [.019, 1.154],
      [-.018, 1.154], [-.135, 1.221], [-.124, 1.253], [-.075, 1.357]], .061, .021, bronze),
    box([0, 1.363, .087], [.155, .035, .013], jade),
    ...[-1, 1].map(s => coin(s * .064, 1.364, [[.009, .093], [.009, .1], [.006, .104, gold]], brass, 12))))
  put('great-wheel', 'fitting', 'Great wheel', bridge, .28, metal, wheel(0, 1.172, 32, 0, 6))
  put('pinion', 'fitting', 'Winding pinion', bridge, .13, metal, wheel(-.115, 1.227, 17, .13, 5))
  put('escape-wheel', 'fitting', 'Escape wheel', bridge, .11, metal, wheel(.105, 1.24, 16, .08, 5))
  put('anchor', 'fitting', 'Escapement anchor', bridge, .08, metal, join(
    coin(.105, 1.305, [[.007, .065], [.007, .143], [.012, .145, gold], [.009, .149, blue]], bronze, 16),
    relief([[.052, 1.263], [.062, 1.293], [.105, 1.312], [.149, 1.293], [.155, 1.263],
      [.14, 1.258], [.138, 1.284], [.105, 1.297], [.071, 1.284], [.069, 1.258]], .134, .009, brass)))
}

export function movement(kit, seat, back) {
  const { put, metal } = kit
  const soundboard = put('gong-block', 'fitting', 'Chime block', back, 1.1, metal,
    box([0, 1.32, -.16], [.41, .072, .087], bronze))
  const gongs = []
  for (let i = -4; i <= 4; i++) {
    const y = .533 + i * .034
    gongs.push(spun([[.012, y], [.013, y + .007, brass], [.011, y + .011, gold], [.011, 1.295]],
      brass, 10).translate(.041 * i, 0, -.148))
  }
  put('chimes', 'fitting', 'Nine tubular chimes', soundboard, 1.35, metal, { geometry:join(...gongs), cuts:gongs })
  pendulum(kit, seat)
  weights(kit, seat)
  escapement(kit, seat)
}
