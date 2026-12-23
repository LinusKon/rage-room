import { bead, box, cord, grid, join, turn } from './craft.js'
import { crystal, place, spun } from './salon-forms.js'

const { PI, sin, cos } = Math
const cherry = 0xad132e, opal = 0xffddad

function pendant(add, { m, loose, gold, patina, bright, ink }) {
  const put = place(add, 7.43, 1.22)
  const canopy = spun([[.02, 2.84], [.02, 3.476], [.064, 3.516], [.072, 3.537, patina],
    [.158, 3.594], [.196, 3.602, bright], [.196, 3.632], [.225, 3.65], [.225, 3.696, ink]], gold, 36)
  const crown = spun([[.036, 2.802], [.192, 2.803], [.155, 2.846], [.128, 2.85, bright], [.062, 2.887], [.039, 2.958]], gold)
  const pole = put('spa-pendant', 'fitting', 'Lamp stem', 'spa-ceiling-4-2-2', 3.8, m.brass, loose(canopy, crown))
  const body = crystal([[.062, 2.322], [.17, 2.345], [.256, 2.391, opal, .018], [.324, 2.49, opal, .032],
    [.342, 2.591, opal, .036], [.315, 2.698, opal, .033], [.259, 2.769, opal, .018], [.169, 2.812]], opal, 64, 8)
  const globe = put('spa-opal', 'lamp', 'Opaline lantern', pole, 3.85, m.lamp, body,
    [{ at: [0, 2.56, 0], color: 0xffda96, size: .38, group: 'spaTub' }])
  const cage = [spun([[.013, 2.237], [.026, 2.26, bright], [.032, 2.296], [.089, 2.315], [.097, 2.337]], gold)]
  for (let i = 0; i < 8; i++) {
    const a = i * turn / 8
    const rib = cord([[.079, 2.323, 0], [.202, 2.347, 0], [.339, 2.486, 0], [.35, 2.594, 0],
      [.32, 2.709, 0], [.25, 2.79, 0], [.166, 2.827, 0]], .007, gold, 24, 6)
    cage.push(join(rib, bead([.348, 2.581, 0], [.022, .033, .02], bright, 10)).rotateY(a))
  }
  put('spa-filigree', 'fitting', 'Lantern cage', globe, .94, m.brass, loose(...cage))
}

function counter(put, { m, gold, bright, patina, ivory, jade, ink, loose }) {
  const plinth = put('spa-plinth', 'board', 'Ebonised plinth', 'slab', 17, m.wood,
    box([0, .065, .268], [1.99, .13, .513], 0x553f39))
  const casework = put('spa-vanity', 'board', 'Walnut vanity', plinth, 29, m.wood,
    box([0, .44, .294], [2.172, .62, .582], ivory))
  const ledge = put('spa-top', 'panel', 'Calacatta vanity top', casework, 42, m.stone,
    box([0, .788, .325], [2.25, .076, .65], ivory))
  put('spa-bead', 'fitting', 'Vanity nosing', ledge, 1.65, m.brass, loose(...[.759, .805].map(y =>
    box([0, y, .653], [2.25, .008, .006], gold))))
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * .536
    const reeds = []
    for (let j = -6; j <= 6; j++) reeds.push(grid(8, 1, (u, v) => {
      const a = PI * u / 8
      return [[x + j * .04 + .02 * cos(a), .154 + v * .572, .597 + .018 * sin(a)], jade]
    }))
    const door = put(`spa-cabinet-${i}`, 'board', 'Reeded lacquer door', casework, 3.75, m.satin,
      loose(box([x, .44, .591], [.531, .594, .012], ink), join(...reeds.slice(0, 6)), join(...reeds.slice(6))))
    const q = x + (i % 2 ? -.206 : .206)
    put(`spa-pull-${i}`, 'fitting', 'Cabinet pull', door, .25, m.brass,
      cord([[q, .454, .605], [q, .454, .652], [q, .484, .665], [q, .61, .665], [q, .64, .652], [q, .64, .605]], .011, gold, 12, 8))
  }
  const wash = crystal([[.145, 0], [.178, .013], [.235, .062], [.285, .125], [.29, .15, gold],
    [.288, .158, bright], [.277, .158, gold], [.264, .136], [.186, .058], [.122, .036], [.048, .032], [.034, .032, patina]], ivory, 44)
  for (const g of [wash.geometry, ...wash.cuts]) g.scale(1.24, 1, .8).translate(0, .826, .376)
  const bowl = put('spa-basin', 'vessel', 'Gilt washbowl', ledge, 4.6, m.enamel, wash)
  put('spa-basin-stop', 'fitting', 'Pop-up waste', bowl, .18, m.brass,
    spun([[.046, .856], [.046, .86, ink], [.039, .865], [.031, .867]], gold).translate(0, 0, .376))
  const foot = spun([[.049, .826], [.049, .841, bright], [.024, .856]], gold).translate(0, 0, .075)
  const arch = cord([[0, .84, .075], [0, 1.074, .075], [0, 1.124, .102], [0, 1.144, .166],
    [0, 1.114, .237], [0, 1.07, .244]], .021, gold, 20, 12)
  put('spa-mixer', 'fitting', 'Basin mixer', ledge, .98, m.brass, loose(foot, arch,
    spun([[.022, 1.051, ink], [.028, 1.054], [.028, 1.079, bright], [.021, 1.087]], gold, 16).translate(0, 0, .244)))
  for (const s of [-1, 1]) put(`spa-mixer-tap-${s}`, 'fitting', s > 0 ? 'Cold valve' : 'Hot valve', ledge, .22, m.brass,
    spun([[.036, .826], [.04, .839, bright], [.021, .855], [.018, .886], [.04, .893], [.045, .93, gold, .004],
      [.03, .936, s > 0 ? jade : cherry]], gold).translate(s * .172, 0, .084))
  return ledge
}

function cosmetics(put, top, { m, gold, bright, ivory, ink, jade }) {
  for (const [i, x, z, h, r, color] of [[0, -.798, .212, .237, .051, jade], [1, -.653, .247, .18, .048, cherry],
    [2, -.892, .376, .128, .072, ivory], [3, .78, .146, .204, .059, 0xc68b44], [4, .908, .232, .158, .044, ink]]) {
    const flacon = crystal([[.86*r, 0], [r, .009], [r, .26*h, color, .004], [r, .28*h, gold],
      [r, .29*h, ivory], [r, .54*h, ivory], [r, .55*h, bright], [r, .565*h, color], [r, .77*h, color, .004],
      [.91*r, .85*h], [.43*r, .926*h], [.43*r, h]], color, 24, 4)
    for (const g of [flacon.geometry, ...flacon.cuts]) g.translate(x, .826, z)
    const bottle = put(`spa-scent-${i}`, 'vessel', i === 2 ? 'Cold cream' : 'Fluted bath oil', top, .31, m.enamel, flacon)
    const cap = spun([[.47*r, 0], [.54*r, .006], [.54*r, .022, gold, .002], [.43*r, .027, bright]], gold, 16)
    const stopper = i % 2 ? bead([0, .034, 0], [.028, .024, .028], ivory, 12) : join(
      box([.018, .032, 0], [.059, .012, .017], gold), box([.043, .03, 0], [.011, .016, .017], gold))
    put(`spa-stopper-${i}`, 'fitting', 'Perfume stopper', bottle, .046, m.brass,
      join(cap, stopper).translate(x, .826 + h, z))
  }
  for (let i = 0; i < 3; i++) {
    const x = .56 + i * .166
    const linen = spun([[.072, 0], [.076, .008], [.076, .275], [.072, .281]], ivory, 20)
    const spiral = grid(64, 1, (j, k) => {
      const a = j * turn / 13, r = .005 + j * .00098 + .003 * k
      return [[r * cos(a), .282, r * sin(a)], 0xaf8866]
    })
    const bands = [.08, .088, .199].map(y => spun([[.077, y], [.077, y + .005]], i % 2 ? cherry : jade, 20))
    put(`spa-linen-${i}`, 'fabric', 'Rolled washcloth', top, .16, m.terry,
      join(linen, spiral, ...bands).rotateX(PI / 2).translate(x, .902, .316))
  }
}

function lookingGlass(put, { m, gold, bright, patina, ink, loose }) {
  const studs = ['spa-wall-bath-n1', 'spa-wall-bath-n2']
  const mirror = crystal([[.718, -.02], [.75, .014, ink], [.75, .034, gold], [.719, .057, 0xb2c4c0],
    [.685, .054, 0x648785]], 0x638581, 64, 8)
  for (const g of [mirror.geometry, ...mirror.cuts]) g.rotateX(PI / 2).scale(1, 1.16, 1).translate(0, 2.074, 0)
  const glass = put('spa-mirror', 'glazing', 'Bevelled dressing mirror', studs, 17, m.brass, mirror)
  const bands = []
  for (const [r, d, color] of [[.714, .009, bright], [.75, .03, gold], [.783, .009, patina]]) {
    bands.push(grid(64, 8, (i, j) => {
      const t = turn * i / 64, a = turn * j / 8
      return [[cos(t) * (r + d * cos(a)), 2.074 + sin(t) * (1.16*r + d * cos(a)), .046 + d * sin(a)], color]
    }, true))
  }
  const bevels = []
  for (let i = 0; i < 72; i++) {
    const a = i * turn / 72
    bevels.push(grid(4, 3, (u, v) => {
      const r = .714 - .081 * v / 3, t = a + (u / 4 - .5) * (.084 - .002 * v)
      const relief = .008 * sin(PI * u / 4) * (1 - v / 3)
      const color = u === 0 ? gold : (u < 2 ? 0xd7c4a9 : 0x719899)
      return [[r * cos(t), 2.074 + 1.16 * r * sin(t), .058 + relief], color]
    }))
  }
  for (let i = 0; i < 8; i++) bands.push(join(...bevels.slice(i * 9, i * 9 + 9)))
  put('spa-bezel', 'fitting', 'Mirror bezel', glass, 3.9, m.brass, loose(...bands))
  for (const s of [-1, 1]) {
    const x = s * .966
    const mount = [box([x, 1.89, .015], [.075, 1.12, .07], ink)]
    for (let i = -3; i <= 3; i++) mount.push(box([x + i * .016, 1.89, .053], [.011, 1.29 - .098 * Math.abs(i), .02], gold))
    for (const d of [-1, 1]) {
      const y = 1.89 + d * .393
      mount.push(box([x, y, .134], [.04, .028, .167], patina),
        spun([[.02, -.067], [.051, -.047], [.073, -.029, bright], [.073, .006]], gold, 20)
          .rotateZ(d > 0 ? PI : 0).translate(x, y, .22))
    }
    const stem = put(`spa-sconce-${s}`, 'fitting', 'Sconce bracket', s < 0 ? studs[0] : studs[1], 2, m.brass, join(...mount))
    const tube = crystal([[.062, 1.5], [.068, 1.524, opal, .009], [.067, 2.257, opal, .009], [.062, 2.28]], opal, 32, 4)
    for (const g of [tube.geometry, ...tube.cuts]) g.translate(x, 0, .22)
    put(`spa-tube-${s}`, 'lamp', 'Ribbed opal sconce', stem, 1.38, m.lamp, tube,
      [1.682, 2.098].map(y => ({ at: [x, y, .22], size: .136, group: 'spaMirror', color: 0xffcf8c })))
  }
}

function warmer(add, { m, gold, bright, ivory, loose }) {
  const put = place(add, 8.76, -1.148, -PI / 2), rack = []
  for (const s of [-1, 1]) {
    rack.push(cord([[s * .53, .538, -.02], [s * .53, .538, .083], [s * .53, .61, .126],
      [s * .53, 1.74, .126], [s * .53, 1.81, .09], [s * .53, 1.81, -.02]], .022, gold, 16, 10))
  }
  for (let i = 0; i < 8; i++) rack.push(spun([[.018, -.53], [.018, .53]], bright, 12)
    .rotateZ(PI / 2).translate(0, .669 + i * .15, .126))
  const mount = put('spa-warmer', 'fitting', 'Brass towel warmer', ['spa-wall-bath-e0', 'spa-wall-bath-e1'], 6.6, m.brass, loose(...rack))
  for (const s of [-1, 1]) {
    const linen = grid(40, 36, (i, j) => {
      const u = i / 40, v = j / 36, wave = sin(17*u + s + v) + .48 * cos(37*u + v)
      const t = Math.max(0, Math.min(1, (j - 6) / 6)), hem = j >= 12 ? (j - 12) / 24 : 0
      const y = 1.719 + .047 * sin(PI * t) + (j < 6 ? .067 * (j - 6) : -.684 * hem) + hem * (.009 * wave + .056 * (u - .5) ** 2)
      const z = .126 - .047 * cos(PI * t) + (.006 + .013 * hem) * wave
      const color = j === 32 || j === 34 ? gold : s > 0 ? (wave > 0 ? ivory : 0xe4cdb5) : (wave > 0 ? cherry : 0x851027)
      return [[s * .235 + (u - .5) * (.407 + .019 * hem), y, z], color, u * 6, v * 13]
    })
    put(`spa-towel-${s}`, 'fabric', 'Turkish hand towel', mount, .52, m.terry, linen)
  }
}

function fan(add, { m, gold, bright, patina, ink, loose }) {
  const put = place(add, 7.07, 2.82, PI)
  const leaves = []
  for (let i = -6; i <= 6; i++) {
    const angle = i * .213, length = 1.665 - .014 * i * i
    const palm = grid(8, 15, (j, k) => {
      const u = j / 4 - 1, t = k / 15
      const w = .008 + .104 * t + .052 * sin(PI * t)
      const h = t * length + .106 * (1 - u*u) * t ** 5
      const z = .012 + .064 * (1 - Math.abs(u)) * sin(PI * t) + .022 * t
      const c = j === 0 || j === 8 ? bright : j === 4 ? gold : j < 4 ? 0x318785 : ink
      return [[u * w, h, z], c]
    })
    const rib = cord([[0, 0, .016], [0, length * .4, .083], [0, length * .7, .08], [0, length + .106, .034]], .007, bright, 16)
    leaves.push(join(palm, rib).rotateZ(angle).translate(0, 1.065, 0))
  }
  const boss = spun([[.106, -.02], [.162, .038, patina], [.158, .076, bright], [.145, .081], [.116, .103]], gold, 24)
  leaves.push(boss.rotateX(PI / 2).translate(0, 1.065, 0))
  put('spa-palm', 'fitting', 'Gilded palmette', ['spa-wall-bath-s1', 'spa-wall-bath-s2'], 6.5, m.satin, loose(...leaves))
}

function wreath(add, { m, gold, bright, loose }) {
  const put = place(add, 8.76, -1.148, -PI / 2), sprigs = []
  for (let i = 0; i < 36; i++) {
    const angle = i * turn / 36
    const parts = [bead([0, .428, .039], [.09, .048, .058], 0x143d30, 10)]
    for (let j = -2; j <= 2; j++) {
      const leaf = grid(4, 6, (u, v) => {
        const t = v / 6, w = (u / 2 - 1) * (.002 + .022 * sin(PI * t) * (v % 2 ? 1.1 : .78))
        return [[w, .142 * t, .021 * sin(t * 3.77) - .34 * Math.abs(w)], u < 2 ? 0x32715a : 0x164f3d]
      })
      parts.push(leaf.rotateZ(1.12 + j * .52).translate(0, .422, .082 + .007 * sin(i * j)))
    }
    if (i % 3 === 0) {
      parts.push(bead([0, .429, .116], [.044, .044, .044], i % 2 ? cherry : bright, 16),
        bead([.05, .397, .111], [.019, .019, .019], cherry, 10), bead([.043, .464, .11], [.022, .022, .022], gold, 10))
    }
    sprigs.push(join(...parts).rotateZ(angle).translate(0, 2.544, 0))
  }
  const ring = put('spa-wreath', 'fabric', 'Holly and baubles', ['spa-wall-bath-e0', 'spa-wall-bath-e1'], 1.68, m.satin,
    loose(...Array.from({ length: 6 }, (_, i) => join(...sprigs.slice(6*i, 6*i + 6)))))
  const bow = [bead([0, 2.934, .212], [.059, .052, .058], cherry, 12)]
  for (const side of [-1, 1]) {
    bow.push(grid(24, 6, (i, j) => {
      const a = i * turn / 24, t = (1 - cos(a)) / 2
      return [[side * (.018 + t * .216), 2.932 + .036 * t + (j / 3 - 1) * (.032 + .091*t),
        .176 + .064*sin(a) + .012*cos(j*2)], j === 0 || j === 6 ? gold : cherry]
    }, true))
    bow.push(grid(7, 12, (i, j) => {
      const t = j / 12, u = i / 7 - .5
      return [[side * (.023 + .15*t + .089*u), 2.93 - .337*t + .068 * Math.abs(u) * t,
        .163 + .036 * sin(7*t + u)], i === 0 || i === 7 ? gold : cherry]
    }))
  }
  put('spa-bow', 'fabric', 'Velvet bow', ring, .12, m.silk, loose(...bow))
}

export function dressing(add, kit) {
  const put = place(add, 7.12, -2.81)
  pendant(add, kit)
  const top = counter(put, kit)
  cosmetics(put, top, kit)
  lookingGlass(put, kit)
  warmer(add, kit)
  fan(add, kit)
  wreath(add, kit)
}
