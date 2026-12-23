import { bead, box, cord, face, fracture, join, turn } from './craft.js'
import { spun } from './salon-forms.js'

const { cos, sin, PI } = Math
const white = 0xfff9ea, vanilla = 0xffe3ac, ginger = 0xc07436, crust = 0x863b1d, crumb = 0xe4ab64
const pine = 0x286544, red = 0xcb1530, ruby = 0x971b30, gold = 0xffbf42, cacao = 0x60241b
const signs = [-1, 1]
const pieces = cuts => ({ geometry: join(...cuts), cuts })
const pipe = (path, r, tint = white, segments = path.length - 1) => cord(path, r, tint, segments, 5)
const dot = (x, y, z, r, tint) => bead([x, y, z], [r, r, r], tint, 6)

// Biscuits cut in the XY plane. Interior edges belong only to the crumbled
// pieces; the intact front has no coincident caps or painted crack lines.
function biscuit(outline, thickness, tint, seams = []) {
  const front = outline.map(([x, y]) => [x, y, thickness])
  const back = outline.map(([x, y]) => [x, y, 0])
  const skin = [face(front, tint), face(back.slice().reverse(), crust)], caps = []
  for (let i = 0; i < outline.length; i++) {
    const j = (i + 1) % outline.length, cut = seams.includes(i)
    const axes = [Math.abs(front[i][0] - front[j][0]) > Math.abs(front[i][1] - front[j][1]) ? 0 : 1, 2]
    const side = face([back[i], back[j], front[j], front[i]], cut ? crumb : crust, axes)
    if (cut) caps.push(side)
    else skin.push(side)
  }
  return { skin, caps }
}

// Each chain goes left to right across the sheet, from sill to ridge.
function cracked(chains, thickness, tint, trim = []) {
  const skins = [], caps = []
  for (let i = 1; i < chains.length; i++) {
    const lower = chains[i - 1], upper = chains[i], seams = []
    if (i > 1) for (let k = 0; k < lower.length - 1; k++) seams.push(k)
    if (i < chains.length - 1) for (let k = 0; k < upper.length - 1; k++) seams.push(lower.length + k)
    const part = biscuit([...lower, ...upper.slice().reverse()], thickness, tint, seams)
    skins.push(join(...part.skin, ...(trim[i - 1] ?? [])))
    caps.push(part.caps)
  }
  return fracture(skins, caps)
}

function transform(model, move) {
  move(model.geometry)
  model.cuts.forEach(move)
  return model
}

function windowWall() {
  const uprights = signs.map(s => join(box([s * .058, .156, .011], [.028, .132, .022], ginger),
    box([s * .044, .156, .024], [.009, .14, .01], vanilla),
    pipe([[s * .065, 0, .022], [s * .065, .153, .023], [s * .065, .297, .022]], .0065),
    ...Array.from({ length: 4 }, (_, i) => dot(s * .065, .064 + i * .059, .026, .0073, i % 2 ? red : pine))))
  // A real opening. The amber panes and their icing leading can fall out
  // without removing the lintel above or blocking a ray into the cabin.
  const panels = [box([0, .045, .011], [.144, .09, .022], ginger),
    join(box([0, .261, .011], [.144, .078, .022], ginger),
      pipe([[-.055, .223, .026], [-.026, .246, .027], [0, .253, .026], [.026, .246, .027], [.055, .223, .026]], .006, white, 10),
      dot(0, .252, .032, .011, red)),
    ...uprights]
  panels[0] = join(panels[0], box([0, .088, .024], [.108, .012, .027], white),
    pipe([[-.057, .05, .022], [-.029, .033, .024], [0, .051, .022], [.03, .033, .023], [.058, .05, .022]], .004, vanilla, 9))
  return pieces(panels)
}

function windows() {
  const glass = []
  for (const s of signs) for (let j = 0; j < 3; j++) {
    const x = s * .022, y = .112 + .044 * j
    glass.push(join(box([x, y, .014], [.044, .044, .009], j === 1 ? 0xffbd47 : 0xe47925),
      box([0, 0, .0185], [.026, .026, .004], j === 1 ? 0xffe181 : 0xffb534).rotateZ(PI / 4).translate(x, y, 0),
      box([x - s * .02, y, .021], [.004, .044, .008], white),
      box([x, y - .02, .021], [.044, .004, .008], white)))
  }
  return pieces(glass)
}

function door() {
  const trim = [[], [], []]
  for (let i = 0; i < 5; i++) {
    const x = .022 * (i - 2)
    trim[0].push(box([x, .037, .026], [.02, .074, .01], cacao))
    trim[1].push(box([x, .129, .026], [.02, .11, .01], cacao))
  }
  for (const s of signs) {
    const x = s * .063
    for (let i = 0; i < 3; i++) {
      const y = [0, .074, .184, .211]
      const n = Math.round((y[i + 1] - y[i]) * 190)
      const ribbon = Array.from({ length: n + 1 }, (_, k) => {
        const h = y[i] + k / n * (y[i + 1] - y[i])
        return [x + .008 * cos(170 * h), h, .026 + .008 * sin(170 * h)]
      })
      trim[i].push(pipe([[x, y[i], .026], [x, y[i + 1], .026]], .009), pipe(ribbon, .0033, red))
    }
  }
  trim[1].push(dot(.036, .098, .036, .009, gold))
  for (let i = 0; i < 14; i++) {
    const a = turn * i / 14
    trim[1].push(dot(.034 * cos(a), .143 + .034 * sin(a), .037, .0115, i % 4 ? pine : red))
  }
  for (const s of signs) trim[1].push(bead([s * .012, .175, .049], [.013, .008, .006], red, 7))
  trim[1].push(dot(0, .175, .052, .007, ruby))
  trim[2].push(pipe(Array.from({ length: 13 }, (_, i) => [.063 * cos(i * PI / 12), .21 + .055 * sin(i * PI / 12), .026]), .009))
  for (let i = 0; i < 7; i++) trim[2].push(dot(.048 * cos(i * PI / 6), .208 + .04 * sin(i * PI / 6), .025, .0085, i % 2 ? gold : red))
  return cracked([[[-.076, 0], [.076, 0]], [[-.076, .06], [-.048, .074], [-.015, .067], [.036, .079], [.076, .066]],
    [[-.076, .198], [-.022, .181], [.017, .193], [.076, .174]], [[-.076, .3], [.076, .3]]], .022, 0x9b441e, trim)
}

function gable() {
  const rosette = [spun([[.054, 0], [.057, .005], [.05, .011, vanilla], [.044, .011, ruby],
    [.039, .013, red]], white, 24).rotateX(PI / 2).translate(0, .387, .021)]
  for (let i = 0; i < 8; i++) {
    const a = turn * i / 8
    rosette.push(pipe([[0, .387, .036], [.034 * cos(a), .387 + .034 * sin(a), .036]], .0032))
  }
  rosette.push(dot(0, .387, .039, .009, gold))
  const hem = []
  for (let i = -2; i <= 2; i++) hem.push(pipe([[-.04 + i * .08, .318, .024], [i * .08, .286, .025],
    [.04 + i * .08, .318, .024]], .0055, white, 8), dot(.04 + i * .08, .318, .026, .008, red))
  return cracked([[[-.22, .3], [.22, .3]], [[-.19, .33273], [-.108, .321], [-.038, .329], [.023, .323], [.128, .335], [.19, .33273]],
    [[0, .54]]], .022, ginger, [hem, rosette])
}

function flank() {
  const trim = [[], [], []]
  for (const s of signs) {
    const x = s * .075
    trim[1].push(box([x, .155, .023], [.085, .104, .005], cacao), box([x, .155, .027], [.074, .093, .006], gold),
      box([x, .155, .031], [.006, .094, .005], white), box([x, .155, .031], [.076, .006, .005], white))
    trim[0].push(box([x, .084, .023], [.104, .012, .018], white))
    trim[2].push(pipe([[x - .05, .223, .024], [x, .265, .024], [x + .05, .223, .024]], .006, white, 6))
  }
  return cracked([[[-.163, 0], [.163, 0]], [[-.163, .092], [-.089, .1], [-.032, .091], [.107, .095], [.163, .08]],
    [[-.163, .213], [-.08, .22], [-.026, .211], [.054, .219], [.09, .212], [.163, .222]],
    [[-.163, .3], [.163, .3]]], .022, ginger, trim)
}

// Two courses, with the short end bays seated on the gables. Trace each
// irregular edge once; neighbouring biscuits use it in opposite directions.
const pitch = .24 / .22, angle = Math.atan(1 / pitch), run = .28, length = run / sin(angle)
const bays = [-.22, -.146, 0, .146, .22], heights = [0, .152, length]
function roofPanels(trim, s) {
  const skins = [], caps = []
  function edge(x, y, dx, dy, inner) {
    const line = [[x, y]]
    if (inner) for (const [t, d] of [[.22, -.005], [.39, .007], [.56, .003], [.71, -.008], [.86, .004]]) {
      line.push([x + dx * t + (dy ? d : 0), y + dy * t + (dx ? d : 0)])
    }
    line.push([x + dx, y + dy])
    return line
  }
  for (let row = 0; row < 2; row++) for (let i = 0; i < 4; i++) {
    const a = bays[i], b = bays[i + 1], low = heights[row], high = heights[row + 1]
    const outline = [], seams = []
    function side(line) {
      for (let k = 0; k < line.length - 1; k++) {
        if (line.length > 2) seams.push(outline.length)
        outline.push(line[k])
      }
    }
    side(edge(a, low, b - a, 0, row > 0))
    side(edge(b, low, 0, high - low, i < 3))
    side(edge(a, high, b - a, 0, row < 1).reverse())
    side(edge(a, low, 0, high - low, i > 0).reverse())
    const part = biscuit(outline, .022, ginger, seams)
    skins.push(join(...part.skin, ...trim[row][i]))
    caps.push(part.caps)
  }
  const model = fracture(skins, caps)
  model.geometry.userData.roofSlope = s
  // Only these two biscuits share the joint running up to the chimney.
  model.cuts[5].userData.partner = 6
  model.cuts[6].userData.partner = 5
  return transform(model, g => g.rotateX(-angle).rotateY(s * PI / 2).translate(s * run, .54 - run * pitch, 0))
}

function roof(s) {
  const rows = Array.from({ length: 2 }, () => [[], [], [], []])
  const tones = [0xad431f, 0xb6542a, 0xd57335, 0xbd5325]
  for (let j = 0; j < 5; j++) for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * .073, y = .003 + j * .076, z = .021 + j * .002
    const points = [[-.036, .017], [-.026, -.003], [0, -.012], [.026, -.003], [.036, .017], [.036, .082], [-.036, .082]]
    const tile = biscuit(points, .007, tones[(i + 3 * j + s + 1) % 4])
    const edge = points.slice(0, 5).map(([a, b]) => [x + a, y + b, z + .008])
    const trim = rows[j < 2 ? 0 : 1][(i + 1) >> 1]
    trim.push(join(...tile.skin).translate(x, y, z), pipe(edge, .005, white, 7))
    if (j === 0) trim.push(bead([x + .007, -.015 - i % 2 * .007, z], [.009, .022 + .005 * (i % 3), .009], white, 6))
    if (j === 3) trim.push(dot(x, y + .016, z + .011, .008, i % 2 ? red : pine))
  }
  for (let i = 0; i < 4; i++) {
    const a = bays[i], b = bays[i + 1], n = Math.round((b - a) / .0155)
    const snow = Array.from({ length: n + 1 }, (_, k) => {
      const x = a + (b - a) * k / n
      return [x, length - .037 + .006 * sin(129 * x), .037]
    })
    rows[1][i].push(box([(a + b) / 2, length - .018, .033], [b - a, .041, .019], white), pipe(snow, .01))
  }
  for (const t of signs) for (const [i, a, b] of [[0, -.008, .152], [1, .152, .301], [1, .301, length]]) {
    const path = Array.from({ length: 11 }, (_, k) => [t * (.219 + .003 * sin(k * 2)), a + (b - a) * k / 10, .029 + .002 * sin(k)])
    const trim = rows[i][t < 0 ? 0 : 3]
    trim.push(pipe(path, .011), pipe(path.map(([x, y]) => [x, y, .007]), .006, vanilla))
    if (t === -s) for (let k = 1; k < 11; k += 3) trim.push(dot(t * .227, path[k][1], .02, .009, k % 2 ? red : gold))
  }
  return roofPanels(rows, s)
}

function chimney() {
  const pralineColour = 0xe09253
  return pieces(signs.map(s => {
    const bottom = .54 - (.104 + s * .032) * pitch + .036
    const front = biscuit([[-.026, .486], [.026, .429], [.026, .59], [-.026, .59]], .012, 0xad4323)
    const mortar = []
    for (let i = 0; i < 3; i++) {
      const h = .499 + i * .029
      mortar.push(box([0, h, s * .035], [.077, .002, .002], pralineColour),
        box([s * .038, h, 0], [.002, .002, .07], pralineColour),
        box([i % 2 ? -.016 : .016, h + .014, s * .035], [.002, .029, .002], pralineColour))
    }
    return join(box([s * .032, (bottom + .59) * .5, 0], [.012, .59 - bottom, .07], crust),
      join(...front.skin).translate(0, 0, s * .029 - .006), ...mortar,
      box([0, .59, s * .036], [.09, .018, .019], white), box([s * .035, .59, 0], [.019, .018, .053], white),
      pipe([[-.039, .588, s * .036], [-.009, .592, s * .036], [.038, .589, s * .036]], .012, white, 6),
      bead([s * .021, .578, s * .04], [.007, .019, .006], white, 7))
  }))
}

function star(r) {
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = turn * i / 10 + PI / 2, radius = i % 2 ? .49 * r : r
    return [cos(a) * radius, sin(a) * radius]
  })
  return join(...biscuit(points, .01, gold).skin)
}

function fir() {
  const layers = []
  for (let i = 0; i < 4; i++) {
    const r = .111 - i * .017, y = i * .059
    const garland = []
    for (let j = 0; j < 7; j++) {
      const a = turn * j / 7 + i * .63
      garland.push(dot(r * .84 * cos(a), y + .032, r * .84 * sin(a), .011, j % 2 ? red : gold))
    }
    layers.push(join(spun([[r * .8, y], [r, y + .012, white, .013], [r, y + .022, white, .012],
      [r * .91, y + .027, pine, .012], [r * .49, y + .072, pine, .01], [.008, y + .116]], pine, 24), ...garland))
  }
  return pieces(layers)
}

export function chalet(bake, base, x, y) {
  const make = (key, parent, label, mass, shape, u = 0, w = 0, h = 0, iced = false) =>
    bake(key, parent, label, mass, shape, x + u, y + h, w, iced)
  for (const s of signs) {
    const row = []
    for (let k = 0; k < 7; k++) {
      const x = s * (.093 + k * .019)
      row.push(bead([x, .007, .19], [.015, .013 + .003 * sin(2 * k), .016], white, 7))
      if (k % 2) row.push(dot(x, .016, .201, .008, k === 3 ? pine : red))
    }
    make(`snow-${s > 0 ? 'right' : 'left'}`, base, 'Sugar snowdrift', .033, pieces([
      join(...row), bead([s * .064, .005, .205], [.026, .008, .017], white, 8)]), 0, 0, 0, true)
  }
  const tree = make('fir', base, 'Pistachio meringue tree', .36, fir(), 0, 0, 0, true)
  make('star', tree, 'Marzipan star', .014, star(.037), 0, -.005, .304, true)
  for (const s of signs) make(`parcel-${s > 0 ? 'right' : 'left'}`, base, 'Wrapped praline', .086,
    pieces([box([0, .035, 0], [.075, .07, .08], s > 0 ? red : pine),
      join(box([0, .036, 0], [.014, .072, .083], gold), box([0, .036, 0], [.079, .072, .013], gold))]), s * .144, .047, 0, true)
  const back = make('back', base, 'Baked gingerbread gable', .92, transform(cracked([
    [[-.22, 0], [.22, 0]], [[-.22, .168], [-.092, .149], [-.016, .172], [.15, .137], [.22, .161]],
    [[-.22, .3], [.22, .3]], [[0, .54]]], .022, ginger), g => g.rotateY(PI)), 0, -.163)
  const wings = [], sides = []
  for (const s of signs) {
    const id = s > 0 ? 'right' : 'left'
    sides.push(make(`side-${id}`, base, 'Iced gingerbread side', .61,
      transform(flank(), g => g.rotateY(s * PI / 2)), s * .198))
    const jamb = make(`wall-${id}`, base, 'Gingerbread window surround', .24, windowWall(), s * .148, .163)
    wings.push(jamb)
    make(`pane-${id}`, jamb, 'Barley sugar window', .067, windows(), s * .148, .163, 0, true)
  }
  const doorKey = make('door', base, 'Chocolate door and sugared wreath', .28, door(), 0, .163)
  const peak = make('gable', [...wings, doorKey], 'Snowflake gable', .33, gable(), 0, .163)
  const roofs = []
  for (const s of signs) roofs.push(make(`roof-${s > 0 ? 'right' : 'left'}`, [sides[s > 0 ? 1 : 0], back, peak],
    'Iced gingerbread shingles', .87, roof(s)))
  const ridge = make('ridge', roofs, 'Sugar ridge', .11,
    join(pipe([[0, .565, -.223], [0, .568, -.096], [0, .566, .094], [0, .567, .223]], .025, white, 9),
      ...Array.from({ length: 11 }, (_, i) => dot(0, .589, .04 * (i - 5), .014, i % 2 ? red : gold))))
  make('finial', ridge, 'Caramel star', .024, star(.046), 0, .196, .619, true)
  make('chimney', roofs[1], 'Cocoa chimney', .092, chimney(), .104, -.107)
}
