import { box, face, finish, fracture, grid, join, turn } from './craft.js'
import { band, blue, brass, bronze, coin, fan, gold, ivory, jade, relief, rim, ruby } from './horloge-forms.js'
import { dialTrain } from './horloge-train.js'
import { compound } from './salon-forms.js'

const { PI, sin, cos } = Math
const centre = 1.815

// Narrow geometric figures with a high waist; open counters are actual holes.
// Coordinates in millimetres, with the baseline at -28.
function figure(digit) {
  const stroke = points => relief(points, 166, 4, blue, bronze)
  const oval = (y, h) => band(0, 0, 15, 6, 166, 4, blue, 24).scale(.94, h / 15, 1).translate(0, y, 0)
  switch (digit) {
    case '0': return oval(0, 28)
    case '1': return stroke([[-9, 16], [2, 28], [6, 28], [6, -28], [-1, -28], [-1, 15], [-9, 8]])
    case '2': return stroke([[-14, 12], [-14, 19], [-7, 28], [6, 28], [14, 20], [14, 8],
      [-7, -22], [14, -22], [14, -28], [-15, -28], [-15, -22], [7, 10], [7, 17],
      [3, 22], [-4, 22], [-7, 17], [-7, 12]])
    case '3': return stroke([[-13, 28], [13, 28], [13, 22], [2, 6], [14, -4], [14, -19],
      [6, -28], [-6, -28], [-14, -19], [-14, -12], [-7, -12], [-7, -17], [-3, -22],
      [3, -22], [7, -17], [7, -7], [-6, 4], [5, 22], [-13, 22]])
    case '4': return stroke([[4, 28], [11, 28], [-9, -9], [5, -9], [5, 7], [12, 7],
      [12, -9], [17, -9], [17, -15], [12, -15], [12, -28], [5, -28], [5, -15], [-16, -15], [-16, -9]])
    case '5': return stroke([[13, 28], [-11, 28], [-13, 0], [-1, 0], [7, -5], [7, -17],
      [3, -22], [-4, -22], [-8, -17], [-8, -12], [-15, -12], [-15, -19], [-7, -28],
      [6, -28], [14, -19], [14, -2], [3, 6], [-6, 6], [-5, 22], [13, 22]])
    case '6': return join(oval(-11, 17), stroke([[-14, -10], [-12, 5], [3, 28], [11, 28], [-7, 0], [-9, -10]]))
    case '7': return stroke([[-15, 28], [15, 28], [15, 22], [-4, -28], [-12, -28], [7, 22], [-15, 22]])
    case '8': return join(oval(14, 14), oval(-12, 16))
    case '9': return figure('6').rotateZ(PI)
  }
}

function indexMark(i) {
  const a = turn * i / 12, number = String(i || 12), marks = []
  for (let j = 0; j < number.length; j++) {
    const offset = (j - (number.length - 1) / 2) * .034
    marks.push(figure(number[j]).scale(.001, .001, .001)
      .translate(.246 * sin(a) + offset, .246 * cos(a), 0))
  }
  for (const j of [-2, -1, 1, 2]) {
    marks.push(box([0, .301, .167], [.0026, .011, .003], blue).rotateZ(-a - turn * j / 60))
  }
  marks.push(relief([[-.009, .309], [0, .283], [.009, .309], [0, .313]], .166, .004, bronze).rotateZ(-a),
    relief([[-.005, .308], [0, .29], [.005, .308]], .17, .002, gold).rotateZ(-a))
  for (const [r, width, color] of [[.289, .002, brass], [.205, .004, gold], [.198, .002, bronze], [.188, .001, brass]]) {
    marks.push(grid(10, 1, (u, v) => {
      const t = a + turn * (u - 5) / 120, radius = r - width * v
      return [[radius * sin(t), radius * cos(t), .1668], color]
    }))
  }
  return join(...marks)
}

// The raised figures and gilt rules travel on their own enamel chips, not
// on an invisible disc left floating in front of the uncovered movement.
function enamelDial() {
  const skins = [], caps = [], rear = .155, front = .166
  const radial = (a, r) => [r * sin(a), r * cos(a)]
  const seams = Array.from({ length:12 }, (_, i) => {
    const a = turn * (i - .5) / 12
    return [[.327, 0], [.306, .017], [.274, .03], [.235, .048], [.2, .023], [.172, .006],
      [.142, .086], [.114, .067], [.084 + .018 * sin(17 * i), .074]]
      .map(([r, bend], j) => radial(a + bend * sin(31 * i + 13 * j), r))
  })
  function fragment(edge, cut, details) {
    const top = edge.map(([x, y]) => [x, y, front])
    const bottom = edge.map(([x, y]) => [x, y, rear])
    const wall = (start, steps) => grid(steps, 1, (i, j) => [
      (j ? top : bottom)[(i + start) % edge.length], j ? ivory : 0xba9165,
    ])
    const faces = [face(top, ivory), face(bottom.slice().reverse(), 0x997e63)]
    if (cut) faces.push(wall(0, cut), details)
    skins.push(join(...faces).translate(0, centre, 0))
    caps.push([wall(cut, edge.length - cut).translate(0, centre, 0)])
  }
  const core = []
  for (let i = 0; i < 12; i++) {
    const first = seams[i], next = seams[(i + 1) % 12]
    const edge = [first[0]]
    for (let j = 1; j < 10; j++) edge.push(radial(turn * (10 * i - 5 + j) / 120, .327))
    const lip = radial(i * turn / 12, .079 + .021 * cos(i * 5))
    edge.push(...next, lip, ...first.slice(1).reverse())
    fragment(edge, 10, indexMark(i))
    core.push(first.at(-1), lip)
  }
  core.push(core[0])
  for (let i = 0; i < 24; i += 6) fragment([[.013, -.009], ...core.slice(i, i + 7)], 0)
  return fracture(skins, caps)
}

function nightSky() {
  const sky = [coin(0, -.104, [[.069, .166], [.069, .168, bronze], [.066, .169, gold],
    [.063, .17, blue]], blue, 48)]
  const crescent = []
  for (let i = 0; i <= 24; i++) {
    const a = PI * (.21 + 1.58 * i / 24)
    crescent.push([.042 * cos(a), .042 * sin(a)])
  }
  for (let i = 1; i < 20; i++) {
    const a = PI * (1.5 - i / 20)
    crescent.push([.033 + .031 * cos(a), .0257 * sin(a)])
  }
  sky.push(relief(crescent, .17, .002, gold).translate(-.01, -.104, 0))
  for (const [x, y, r] of [[.029, .026, .01], [.008, .008, .008], [.043, -.006, .005],
    [.021, -.019, .006], [-.01, .052, .004], [.015, -.048, .004], [-.004, -.006, .004]]) {
    const star = Array.from({ length:8 }, (_, i) => {
      const a = turn * i / 8, l = i % 2 ? r * .26 : r
      return [x + l * sin(a), -.104 + y + l * 1.35 * cos(a)]
    })
    sky.push(relief(star, .17, .0025, ivory))
  }
  return join(...sky).translate(0, centre, 0)
}

function hand(minute) {
  const z = minute ? .198 : .182, w = minute ? .009 : .014
  const length = minute ? .3 : .205, shoulder = length * .72
  const blade = relief([[-w, -.024], [0, -.033], [w, -.024], [w * .63, .043],
    [w * 1.46, shoulder], [0, length], [-w * 1.46, shoulder], [-w * .63, .043]], z, .006, blue)
  const inlay = relief([[0, length - .022], [-w * .58, shoulder], [0, .035], [w * .58, shoulder]], z + .006, .0015, brass)
  const hub = coin(0, 0, [[.019, z], [.021, z + .003], [.017, z + .007, gold]], blue)
  return join(blade, inlay, hub).rotateZ(turn * (minute ? 6 / 60 : 6 / 720)).translate(0, centre, 0)
}

export function chapter({ put, metal, wood }, hood, seat) {
  const enamel = finish(.32, .055)
  const carrier = put('carrier', 'board', 'Dial mounting board', [seat, hood], 2.6, wood,
    box([0, centre, .003], [.716, .714, .026], 0x603128))
  const drive = dialTrain(put, metal, carrier, centre)
  const corners = []
  const mould = [[.35, .35], [.01, .35]]
  for (let i = 1; i < 16; i++) mould.push([.346 * sin(i * PI / 32), .346 * cos(i * PI / 32)])
  mould.push([.35, .01])
  for (let i = 0; i < 4; i++) {
    corners.push(relief(mould, .016, .121, jade).rotateZ(i * PI / 2),
      fan(.144, PI * .49, 11).rotateZ(PI * .75).translate(.343, .343, .137).rotateZ(i * PI / 2),
      coin(.332, .332, [[.012, .137], [.014, .144], [.011, .149, gold], [.006, .15, ruby]], brass, 16).rotateZ(i * PI / 2))
  }
  put('spandrels', 'fitting', 'Gilt corner fans', carrier, .36, metal,
    compound(join(...corners).translate(0, centre, 0), [-1, 1].flatMap(s => [-1, 1].map(t => ({
      at:[s * .303, centre + t * .303, .082], box:[.045, .045, .063],
    })))))
  const lip = rim(0, centre, [
    [.344, .016, bronze], [.347, .132, bronze], [.349, .151, brass], [.347, .164, gold], [.343, .167, bronze],
    [.34, .168, jade], [.335, .178, jade], [.334, .182, gold], [.33, .185, ivory],
    [.326, .185, brass], [.322, .18, gold], [.317, .167, bronze], [.316, .166, gold],
    [.328, .164, bronze], [.328, .155, bronze], [.316, .155, brass], [.316, .016, bronze],
  ], 96)
  const bezel = put('bezel', 'fitting', 'Stepped brass bezel', carrier, 1.15, metal,
    compound(lip, Array.from({ length:16 }, (_, i) => {
      const a = i * turn / 16
      return {at:[.334 * cos(a), centre + .334 * sin(a), .101], box:[.01, .065, .083], rotation:[0, 0, a]}
    })))
  const base = put('dial', 'panel', 'Ivory enamel dial', bezel, 2.8, enamel, enamelDial())
  put('moon', 'fitting', 'Crescent and seven stars', base, .09, metal, nightSky())
  const shaft = put('arbor', 'fitting', 'Hand arbor', drive, .11, metal, coin(0, centre,
    [[.009, .087], [.009, .207], [.016, .209, bronze], [.013, .214, gold], [.007, .216, ruby]], brass))
  put('hour-hand', 'fitting', 'Blued hour hand', shaft, .057, metal, hand(false))
  put('minute-hand', 'fitting', 'Blued minute hand', shaft, .046, metal, hand(true))
}
