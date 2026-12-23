import { bead, box, cord, face, finish, grid, join, swatch, turn } from './craft.js'
import { compound, place } from './salon-forms.js'
import { brass, bronze, coin, fan, gold, jade, relief, ruby } from './horloge-forms.js'
import { chapter } from './horloge-dial.js'
import { movement } from './horloge-train.js'

const { cos, sin, abs, PI } = Math
const dark = 0x714835, walnut = 0xeaba91, honey = 0xffd2a2
const sides = [-1, 1]
const joint = cuts => ({ geometry:join(...cuts), cuts })

// Bookmatched crotch veneer. Curl the grain round the two eyes, with a
// finer ribbon of dark pores following the same fibres through the knot.
function veneer() {
  return swatch(192, 256, (u, v) => {
    const x = abs(u * 2 - 1), t = turn * v
    const curl = Math.hypot((x - .44) * 1.8, 1.4 * sin(.5 * t - .8))
    const w = 45 * x + 5 * sin(t + x) + 11 * curl + 1.5 * sin(14 * curl + .8 * cos(3 * t))
    const vein = sin(w + .72 * cos(.53 * w + 2 * t))
    const pore = sin(4 * w + 1.9 * sin(6 * t)) + .5 * sin(8 * w + 3 * t)
    return [0xbd6b45, .87 + .14 * vein + .085 * cos(2.1 * w) + .043 * pore + .065 * cos(3 * t + 11 * x)]
  })
}

// Stepped mouldings in plan with clipped corners and a narrow light-catching bevel.
function plinth(y, w, h, d, color, b = .006) {
  function corners(inset, height) {
    const x = w / 2 - inset, z = d / 2 - inset
    return [[x, z - .036], [x, -z + .036], [x - .036, -z], [-x + .036, -z],
      [-x, -z + .036], [-x, z - .036], [-x + .036, z], [x - .036, z]]
      .map(([u, v]) => [u, y + height, v + .011])
  }
  const rows = [corners(b, 0), corners(0, b), corners(0, h - b), corners(b, h)]
  return join(grid(8, 3, (i, j) => [rows[j][i % 8], color, i / 2, [0, .1, .9, 1][j]], true),
    face(rows[0].reverse(), color, [0, 2]), face(rows[3], color, [0, 2]))
}

function cabinet({ put, wood, metal, glass }) {
  const foot = put('foot', 'board', 'Clock plinth', 'slab', 6.2, wood, joint([
    plinth(0, .848, .044, .484, dark), plinth(.044, .9, .047, .502, walnut),
    plinth(.091, .821, .142, .442, honey), plinth(.233, .868, .052, .48, walnut),
  ]))
  const skirting = [plinth(.047, .902, .009, .504, brass, .0015), plinth(.236, .87, .008, .482, gold, .001)]
  skirting.push(relief([[.115, .161], [0, .226], [-.115, .161], [0, .097]], .232, .004, jade))
  for (const s of sides) {
    for (let i = 0; i < 3; i++) {
      const length = .327 - i * .035
      skirting.push(box([s * (.358 - length / 2), .184 - i * .023, .233], [length, .004, .004], gold))
    }
    skirting.push(fan(.056, 2.45, 9).rotateZ(s < 0 ? PI : 0).translate(0, .161, .236))
  }
  skirting.push(coin(0, .161, [[.009, .236], [.01, .241], [.006, .245]], gold, 16))
  put('sabot', 'fitting', 'Palmette inlay', foot, .48, metal, join(...skirting))
  const back = put('back', 'board', 'Walnut backboard', foot, 4.7, wood,
    box([0, .8375, -.215], [.724, 1.105, .024], dark))
  const cheeks = []
  for (const s of sides) {
    const side = s < 0 ? 'left' : 'right'
    const stile = put(`stile-${side}`, 'board', 'Clock pilaster', foot, 5.8, wood, joint([
      box([.312 * s, .8375, -.03], [.057, 1.105, .346], walnut),
      box([.308 * s, .8375, .166], [.102, 1.105, .046], honey),
      box([.346 * s, .8375, -.067], [.011, 1.105, .218], dark),
    ]))
    cheeks.push(stile)
    const reeds = [box([.258 * s, .8375, .193], [.012, 1.105, .009], brass),
      box([.349 * s, .8375, .192], [.007, 1.105, .006], brass)]
    for (let i = -1; i <= 1; i++) {
      const length = .838 - .108 * abs(i)
      reeds.push(coin(0, 0, [[.004, -length / 2], [.006, length / 2]], gold, 8)
        .rotateX(-PI / 2).translate(s * .304 + i * .014, .838, .19))
    }
    for (const v of [-1, 1]) {
      const y = .8375 + .5125 * v
      reeds.push(box([.307 * s, y, .195], [.104, .055, .013], bronze),
        box([.307 * s, y - .019 * v, .204], [.106, .009, .008], gold),
        fan(.046, 1.94, 7).rotateZ(v > 0 ? PI : 0).translate(.307 * s, y + .023 * v, .205))
    }
    put(`reeds-${side}`, 'fitting', 'Fluted brass pilaster', stile, .44, metal, join(...reeds))
  }
  const seat = put('seat', 'board', 'Movement seatboard', cheeks, 5.4, wood,
    plinth(1.39, .867, .068, .484, walnut))
  put('cornice', 'fitting', 'Stepped waist moulding', seat, .55, metal, join(
    plinth(1.398, .869, .009, .486, brass, .001), plinth(1.441, .87, .01, .487, gold, .001)))
  // Leave both lights as six-face rectangular plates: the pane solver grows
  // concentric webs from the actual hit and retains shards at the jambs.
  put('trunk-glass', 'glazing', 'Pendulum door glass', cheeks, 6.9, glass,
    box([0, .8375, .182], [.52, 1.105, .005], 0xc9e9e6))
  const shell = joint([
    box([0, 1.815, -.208], [.828, .714, .033], dark),
    ...sides.map(s => box([s * .386, 1.815, .03], [.056, .714, .443], walnut)),
  ])
  compound(shell.geometry, [
    {at:[0, 1.815, -.208], box:[.41, .354, .016]},
    ...sides.map(s => ({at:[s * .387, 1.815, .03], box:[.026, .353, .219]})),
  ])
  const hood = put('hood', 'board', 'Clock hood', seat, 7.1, wood, shell)
  const crown = put('crown', 'board', 'Stepped clock pediment', hood, 5.2, wood, joint([
    plinth(2.172, .884, .049, .49, walnut), plinth(2.221, .767, .043, .429, dark),
    plinth(2.264, .657, .042, .399, honey), plinth(2.306, .54, .035, .368, walnut),
    relief([[-.246, 2.341], [-.246, 2.398], [-.145, 2.398], [-.145, 2.444],
      [.145, 2.444], [.145, 2.398], [.246, 2.398], [.246, 2.341]], -.16, .352, honey, walnut),
  ]))
  put('crest', 'fitting', 'Gilded sunrise crest', crown, .75, metal, join(
    plinth(2.208, .887, .008, .493, gold, .001), plinth(2.298, .659, .007, .402, brass, .001),
    ...sides.map(s => box([s * .31, 2.24, .227], [.134, .005, .005], gold)),
    fan(.099, 2.98, 17).scale(2.1, 1, 1).translate(0, 2.34, .192),
    coin(0, 2.34, [[.027, .19], [.028, .197], [.025, .2, gold], [.021, .202, jade]], brass)))
  const door = []
  for (const s of sides) {
    door.push(box([s * .358, 1.815, .249], [.014, .714, .014], brass),
      box([s * .387, 1.815, .253], [.006, .714, .005], gold),
      box([0, 1.815 + .353 * s, .248], [.702, .012, .011], gold))
  }
  put('fillet', 'fitting', 'Glazing fillet', hood, .73, metal,
    compound(join(...door), sides.flatMap(s => [
      {at:[s * .358, 1.815, .25], box:[.007, .357, .005]},
      {at:[0, 1.815 + s * .353, .25], box:[.351, .006, .005]},
    ])))
  put('dial-glass', 'glazing', 'Dial crystal', hood, 5.1, glass,
    box([0, 1.815, .24], [.72, .714, .004], 0xcfe6ee))
  return { seat, hood, back }
}

function sprig({ put, metal }, seat) {
  // Small enamel holly brooch pinned to the mitre rather than the glass.
  const leaves = []
  for (const a of [-1.24, -.57, .25, 1.04, 2.14]) {
    leaves.push(grid(2, 8, (i, j) => {
      const t = j / 8, w = .026 * (j % 2 ? 1 : .61) * (.05 + sin(PI * t))
      return [[(i - 1) * w, .094 * t, .006 * (1 - abs(i - 1)) + .008 * sin(5 * t)], i === 1 ? 0x489156 : 0x005039]
    }).rotateZ(a).translate(.314, 1.426, .257),
    cord([[0, 0, .006], [0, .046, .012], [0, .089, -.002]], .0012, brass, 6, 4)
      .rotateZ(a).translate(.314, 1.426, .257))
  }
  for (const [x, y] of [[.315, 1.443], [.298, 1.422], [.326, 1.416]]) {
    leaves.push(bead([x, y, .267], [.014, .014, .012], ruby, 12),
      bead([x, y, .279], [.003, .003, .002], gold, 6))
  }
  put('holly', 'festoon', 'Enamel holly brooch', seat, .066, metal, join(...leaves).translate(0, 0, -.004))
}

export function horloge(add) {
  const local = place(add, 4.04, 6.915, -PI / 2)
  const kit = {
    put:(name, ...spec) => local(`clock-${name}`, ...spec),
    wood:finish(.3, .05, { map:veneer() }), metal:finish(.245, .59),
    glass:finish(.064, .16, { transparent:true, opacity:.15, depthWrite:false }),
  }
  const { seat, hood, back } = cabinet(kit)
  chapter(kit, hood, seat)
  movement(kit, seat, back)
  sprig(kit, seat)
}
