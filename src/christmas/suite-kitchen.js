import { bead, box, cord, face, grid, join, turn } from './craft.js'
import { prep } from './suite-prep.js'

const { cos, sin } = Math
const sides = [-1, 1]

// Half-round reeds share a continuous skin with the door. Each cabinet is
// a separate load, with its own recessed plinth and breakaway pull front.
function door(kit, id, parent, x, y, z, w, h, dir, tint) {
  const { part, gold, bronze, glaze, metal } = kit
  const n = Math.round(w * 24), edge = .022
  const skin = grid(n * 6, 3, (i, j) => {
    const d = j === 0 || j === 3 ? 0 : .008 * (1 - cos(i * turn / 6))
    return [[x + dir * w * (i / (n * 6) - .5), y + [-h / 2, edge - h / 2, h / 2 - edge, h / 2][j],
      z + dir * d], tint]
  })
  const frame = [skin]
  for (const side of sides) {
    frame.push(box([x, y + side * (h / 2 - .007), z - dir * .011], [w, .014, .028], bronze),
      box([x + side * (w / 2 - .004), y, z - dir * .012], [.008, h, .024], tint))
  }
  frame.push(face([[x-w/2,y-h/2,z-dir*.024],[x-w/2,y+h/2,z-dir*.024],
    [x+w/2,y+h/2,z-dir*.024],[x+w/2,y-h/2,z-dir*.024]], tint))
  const front = part(`${id}-front`, parent, 'Reeded lacquer door', 'wood', 'board', glaze, 4.3, join(...frame))
  const py = y + (y > 1.4 ? -.33 : .33) * h
  part(`${id}-pull`, front, 'Bronze pull', 'metal', 'fitting', metal, .37,
    cord([[-.123,.001],[-.125,.043],[-.104,.055],[.104,.055],[.125,.043],[.123,.001]]
      .map(([u, v]) => [x+u, py, z+v*dir]), .009, gold, 15, 8))
}

function cabinet(kit, id, x, z, w, d, dir, tint, basin = false) {
  const { part, timber, bronze } = kit
  const height = .885, h = basin ? .772 : height
  const boards = [box([x, .056, z - dir * .024], [w - .035, .112, d - .082], bronze),
    box([x, (h + .112) / 2, z], [w - .004, h - .112, d], 0xf7e1c5)]
  if (basin) {
    for (const s of sides) boards.push(box([x + .431*s,.8285,z],[.144,.113,d],0xf7e1c5))
    boards.push(box([x,.8285,z-d/2+.015],[.718,.113,.03],0xf7e1c5))
  }
  if (dir === 1) {
    // Book-matched side showing into the room, inset with a two-line fillet.
    for (const s of sides) for (const b of [.031, .045]) {
      boards.push(box([x,.498+s*(.385-b),z-d/2-.002],[w-2*b,.005,.004],0xffe9a5),
        box([x+s*(w/2-b),.498,z-d/2-.002],[.005,.77-2*b,.004],0xffe9a5))
    }
  }
  const body = part(id, 'slab', 'Walnut cupboard', 'wood', 'board', timber, 21, join(...boards))
  if (tint) door(kit, id, body, x, (height + .112) / 2, z + dir * (d / 2 + .024), w - .009, height - .124, dir, tint)
  return body
}

// A constellation cut into a dark teal panel, between two banks of spirits.
function sunburst({ part, metal, gold, bronze, glaze, ink, cream, light }) {
  const cy = 2.057, z = -6.018
  const panel = part('bar-mirror', 'wall', 'Peacock glass mirror', 'glass', 'glazing', glaze, 19,
    box([1, 2.026, -6.058], [2.23, 2.178, .08], ink))
  const pieces = []
  for (let i = 0; i < 40; i++) {
    const a = turn * i / 40, r = i % 2 ? .611 : i % 4 ? .791 : .922
    const point = (u, v, d) => [1 + u * cos(a) - v * sin(a), cy + u * sin(a) + v * cos(a), z + d]
    pieces.push(grid(2, 2, (j, k) => [point([.302,.473,r][k], (j - 1) * [.018,.03,.001][k],
      j === 1 ? [.012,.045,.006][k] : .001), j === 2 ? bronze : j === 0 ? gold : cream]))
    if (!(i % 4)) pieces.push(bead(point(r + .048, 0, .016), [.024,.024,.023], gold))
  }
  for (const r of [.324, .344, .86, .873]) {
    pieces.push(cord(Array.from({ length:65 }, (_, i) => [1 + r * cos(turn * i / 64), cy + r * sin(turn * i / 64), z + .008]),
      r < .5 ? .018 : .008, gold, 76, 7))
  }
  const frame = part('bar-sun', panel, 'Starburst gilt frame', 'metal', 'fitting', metal, 6.9, join(...pieces))
  const at = [1, cy, z + .064]
  part('bar-moon', frame, 'Honey glass medallion', 'glass', 'lamp', light, 2.2,
    bead([1, cy, z + .045], [.321,.321,.045], 0xffc978, 32),
    [{ at, size:.36, color:0xffbf78, group:'suiteBar' }])
}

function bottle({ turned, part, glaze, gold, cream, bronze, ink }, parent, id, x, y, z, i) {
  const tint = [0x54202c, 0x17453e, 0x863416, 0x142b25, 0x244e4b][i % 5]
  const foil = i % 3 ? gold : 0xb12836
  const h = [.312, .362, .259, .33][i % 4]
  const r = i % 4 === 2 ? .059 : .047
  const profile = [[.8*r, 0], [r,.021], [r,.047], [r,.051,cream], [r,.059,cream], [r,.062,bronze],
    [r,.065,cream], [r,.113,cream], [r,.117,ink], [r,.125,ink], [r,.128,cream], [r,.133,cream], [r,.138],
    [r,.53*h+.012], [.9*r,.6*h+.009], [.02,.71*h], [.016,.76*h], [.016,.82*h,foil], [.016,.93*h,foil],
    [.02,.94*h,foil], [.02,.976*h,foil], [.018,h,foil]]
  part(`vintage${id}`, parent, 'Vintage reserve', 'glass', 'vessel', glaze, 1.24,
    join(turned(x, y, z, tint, profile, 16), bead([x, y + .09, z + r], [.012, .016, .002], foil)))
}

export function cocktailBar(kit) {
  const { part, gold, ink, cream, stone, metal, timber, light, glass, turned } = kit
  const bases = []
  for (let i = 0; i < 6; i++) bases.push(cabinet(kit, `bar${i}`, 1 + (i - 2.5) * .86, -5.88, .86, .43, 1, ink))
  const ledge = part('bar-stone', bases, 'Breccia bar', 'ceramic', 'panel', stone, 63,
    box([1, .911, -5.832], [5.23,.052,.53], 0xfff3de))
  sunburst(kit)
  let index = 0
  for (const s of sides) {
    const x = 1 + s * 1.85
    const back = part(`bar-panel${s}`, 'wall', 'Burr walnut wall panel', 'wood', 'board', timber, 9.5,
      box([x,2.032,-6.057], [1.46,2.19,.08], 0xffeed5))
    for (const j of sides) part(`bar-edge${s}-${j}`, back, 'Cabinet mullion', 'metal', 'fitting', metal, 2.4,
      box([x + j*.713,2.032,-5.892], [.03,2.19,.25], gold))
    for (let i = 0; i < 3; i++) {
      const y = 1.524 + i * .62
      const shelf = part(`bar-shelf${s}-${i}`, back, 'Brass gallery shelf', 'metal', 'fitting', metal, 4,
        join(box([x,y,-5.886], [1.396,.036,.262], gold),box([x,y+.013,-5.76], [1.396,.045,.016], gold)))
      part(`bar-light${s}-${i}`, shelf, 'Bar strip light', 'glass', 'lamp', light, .32,
        box([x,y-.029,-5.808], [1.31,.022,.028], cream),
        [{ at:[x,y-.055,-5.81], size:.12, color:0xffc987, group:'suiteBar' }])
      for (let j = 0; j < 3; j++) {
        const offset = (i === 1 ? -.49 : .056) + j*.177 + .025*cos(index)
        bottle(kit, i ? `bar-shelf${s}-${i-1}` : ledge, ++index, x+s*offset, i ? y-.602 : .937,
          -5.868 + .029*sin(index), index)
      }
    }
    const decanter = part(`decanter${s}`, ledge, 'Square cut decanter', 'glass', 'vessel', glass, 1.5,
      turned(1 + s*.92, .937, -5.771, 0xffdc9b, [[.076,0],[.087,.02],[.087,.162],[.064,.187],[.023,.21],
        [.023,.257],[.029,.26],[.029,.27]], 16, 1, .45))
    part(`stopper${s}`, decanter, 'Faceted stopper', 'glass', 'vessel', glass, .19,
      turned(1+s*.92, 1.207, -5.771, cream, [[.018,0],[.044,.027],[.044,.046],[.023,.064]], 8))
  }
}

function sink({ part, stone, metal, gold, bronze, ink, cream }, parent, x) {
  // Each stone bridges an actual opening. The inner basin descends into the
  // recessed cupboard, not through a full slab of marble.
  const rim = []
  for (const s of sides) {
    rim.push(box([x + s*.426,.9125,8.32], [.158,.055,.694], cream),
      box([x,.9125,8.32+s*.284], [.694,.055,.126], cream))
  }
  const deck = part('sink-deck', parent, 'Cutout sink surround', 'ceramic', 'panel', stone, 17, join(...rim))
  const basin = [box([x,.778,8.32], [.68,.012,.428], bronze)]
  for (const s of sides) basin.push(box([x + s*.341,.856,8.32], [.012,.168,.442], gold),
    box([x,.856,8.32+s*.215], [.67,.168,.012], gold))
  basin.push(bead([x,.785,8.32], [.048,.003,.048], ink))
  part('sink', deck, 'Brushed brass basin', 'metal', 'fitting', metal, 5, join(...basin))
  part('tap', deck, 'Swan neck tap', 'metal', 'fitting', metal, 2.1,
    join(cord([[x,.94,8.579],[x,1.163,8.579],[x,1.253,8.535],[x,1.252,8.428],[x,1.19,8.391],[x,1.147,8.391]], .018, gold, 24, 10),
      cord([[x,.995,8.579],[x+.074,1.014,8.579],[x+.128,1.103,8.579]],.011,bronze,8,8)))
}

function range({ part, turned, loose, metal, glaze, gold, bronze, ink, cream, red, light }, parent, x) {
  const oven = part('oven', parent, 'Enamelled range', 'metal', 'fitting', metal, 27,
    join(box([x,.502,8.023],[.998,.766,.066], ink), box([x,.767,7.986],[.994,.176,.014],bronze),
      box([x,.617,7.959],[.784,.035,.062], gold)))
  part('oven-window', oven, 'Smoked oven door', 'glass', 'glazing', glaze, 5.1,
    box([x,.381,7.978],[.864,.382,.024],0x1f2125))
  const knobs = []
  for (let i = -2; i <= 2; i++) knobs.push(turned(0,0,0, gold, [[.042,0],[.044,.012],[.035,.025,ink],
    [.035,.047,ink],[.03,.05,gold]], 18).rotateX(-Math.PI/2).translate(x + .181*i,.761,7.979))
  part('knobs', oven, 'Range dials', 'metal', 'fitting', metal, .41, loose(knobs))
  const rings = [box([x,.9125,8.32],[1.007,.055,.694],ink)]
  for (const s of sides) for (const d of sides) {
    const u = x + s*.233, v = 8.297 + d*.139
    rings.push(turned(u,.94,v,bronze,[[.111,0],[.11,.005],[.087,.009,ink],[.082,.012]],24))
    for (const f of sides) rings.push(box([u+f*.094,.958,v],[.031,.012,.24],bronze))
  }
  const hob = part('hob', oven, 'Four burner hob', 'metal', 'fitting', metal, 12, join(...rings))
  const px = x+.233, pz = 8.158
  const pans = [turned(px,.964,pz,red,[[.118,0],[.141,.024],[.147,.109],[.154,.13],[.149,.136,cream],
    [.14,.133,ink],[.135,.018,ink],[.113,.014,ink]],32)]
  for (const s of sides) pans.push(cord([[px+.143*s,1.059,pz-.051],[px+.193*s,1.062,pz-.044],
    [px+.193*s,1.062,pz+.044],[px+.143*s,1.059,pz+.051]], .011,red,10,8))
  const pot = part('pot', hob, 'Cherry red casserole', 'metal', 'fitting', glaze, 3.6, join(...pans))
  part('pot-lid', pot, 'Enamel pot lid', 'metal', 'fitting', glaze, 1.27,
    turned(px,1.1,pz,red,[[.15,0],[.152,.009],[.135,.015],[.124,.023],[.091,.033],[.03,.038],
      [.018,.04,gold],[.021,.06,gold],[.033,.068,gold],[.032,.078,gold]],32))
  const hood = part('hood', 'wall', 'Hammered copper hood', 'metal', 'fitting', metal, 24,
    turned(x,1.843,8.319,0xc47c4b,[[.502,0],[.502,.062,gold],[.491,.079,bronze],[.482,.113],
      [.38,.35],[.264,.683],[.257,.722,gold],[.233,.748,bronze],[.228,1.314],[.242,1.329,gold]],36,.67,.18))
  part('hood-light', hood, 'Extractor lamp', 'glass', 'lamp', light, .84,
    box([x,1.832,8.161],[.806,.022,.061],cream),
    [{ at:[x,1.808,8.161], size:.15, color:0xffdfad, group:'suiteKitchen' }])
}

function fridge({ part, metal, gold, ink, cream, red, cloth, glaze }) {
  const x = 3.574
  const caseKey = part('fridge', 'slab', 'American refrigerator', 'metal', 'fitting', metal, 91,
    join(box([x,1.179,8.365],[1.096,2.182,.604],ink), box([x,.044,8.36],[1.041,.088,.574],gold)))
  for (const s of sides) {
    const door = part(`fridge-door${s}`, caseKey, 'Cold store door', 'metal', 'fitting', glaze, 11.5,
      box([x + s*.275,1.18,8.01],[.543,2.178,.106],ink))
    part(`fridge-grip${s}`, door, 'Fridge handle', 'metal', 'fitting', metal, .77,
      cord([[x+s*.078,.682,7.957],[x+s*.078,.711,7.891],[x+s*.078,1.534,7.891],[x+s*.078,1.56,7.957]],.016,gold,11,9))
    const memo = [box([0,0,0],[.162,.209,.002],cream),bead([.006,.081,-.009],[.018,.018,.01],red)]
    for (let i = 0; i < 6; i++) memo.push(box([0,.043-.021*i,-.0016],[.117-.008*(i%3),.004,.0014],i ? ink : red))
    part(`memo${s}`, door, 'Shopping note', 'paper', 'paper', cloth, .043,
      join(...memo).rotateZ(.16*s).translate(x+s*.314,1.534+s*.113,7.956))
  }
}

function hangingPans({ part, turned, metal, gold, bronze }) {
  const rail = part('rack', 'wall', 'Hanging rail', 'metal', 'fitting', metal, 2.4,
    cord([[1.323,1.988,8.615],[1.333,1.988,8.411],[2.829,1.988,8.411],[2.839,1.988,8.615]],.014,gold,20,9))
  for (let i = 0; i < 4; i++) {
    const x = 1.545 + .363*i, r = [.142,.178,.149,.111][i]
    const h = 1.988-.24-r
    const pan = turned(0,0,0,0xc47c48,[[.82*r,0],[.92*r,.008],[r,.061],[r,.067,gold],[.96*r,.067,bronze],
      [.93*r,.058,bronze],[.9*r,.013,bronze],[.81*r,.012,bronze]],28).rotateX(Math.PI/2).translate(x,h,8.37)
    part(`skillet${i}`, rail, 'Copper sauté pan', 'metal', 'fitting', metal, 1.33,
      join(pan, cord([[x,h+r-.012,8.411],[x,1.957,8.397],[x,2.013,8.403],[x,2.006,8.431],[x,1.985,8.438]],.012,gold,12,7)))
  }
}

export function kitchen(kit) {
  const { part, gold, ink, cream, stone, timber, light } = kit
  const bases = []
  for (let i = 0; i < 5; i++) {
    const x = -1.525 + 1.01 * i
    const base = cabinet(kit, `base${i}`, x, 8.353, 1.01, .594, -1, i === 2 ? null : ink, i === 0)
    if (!i) sink(kit, base, x)
    else if (i === 2) range(kit, base, x)
    else bases.push(base)
    if (i < 2) {
      const upper = part(`upper${i}`, 'wall', 'Upper walnut cabinet', 'wood', 'board', timber, 23,
        box([x,2.234,8.466], [1.005,1.232,.298], 0xffefdb))
      door(kit, `high${i}`, upper, x,2.236,8.293,.998,1.212,-1,0x822c2c)
      part(`high-light${i}`, upper, 'Counter lamp', 'glass', 'lamp', light, .43,
        box([x,1.607,8.364],[.931,.022,.034],gold),
        [{ at:[x,1.584,8.364], size:.119, color:0xffe1ad, group:'suiteKitchen' }])
    }
  }
  part('coffee-counter', bases[0], 'Breccia worktop', 'ceramic', 'panel', stone, 25,
    box([-.515,.9125,8.32],[1.008,.055,.694],cream))
  part('cook-counter', bases.slice(1), 'Breccia worktop', 'ceramic', 'panel', stone, 47,
    box([2.01,.9125,8.32],[2.018,.055,.694],cream))
  for (let i = 0; i < 3; i++) part(`splash${i}`, 'wall', 'Veined backsplash', 'ceramic', 'panel', stone, 22,
    box([.495 + (i-1)*1.682, 1.385, 8.641],[1.679,.89,.052],cream))
  hangingPans(kit)
  fridge(kit)
  const island = []
  for (let i = 0; i < 3; i++) island.push(cabinet(kit, `island${i}`, -.28+(i-1)*.747, 6.617, .747, .552, 1, 0x832735))
  const table = part('island-top', island, 'Patisserie counter', 'ceramic', 'panel', stone, 66,
    box([-.28,.9225,6.62],[2.39,.075,.738],0xfff1de))
  prep(kit, table)
}
