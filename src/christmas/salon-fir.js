import { Color, Vector3 } from 'three'
import { createRng } from '../util/rng.js'
import { face, finish, grid, join, turn } from './craft.js'
import { Stock, along, needleAtlas, obstructed, pipe, spray } from './needles.js'

const heart = new Color(0x473025), bark = new Color(0x78553c), bud = new Color(0xbf864c)

// Bearing is measured from the room-facing side of the tree. The longer
// fruiting limbs alternate with a second, lighter flush between whorls.
// Hook height, reach, bearing, hooks, unladen leaders, lamps per festoon.
const whorls = [
  [.792, .879, -.20, 11, 7, 17], [1.068, .805, .18, 11, 7, 16],
  [1.362, .720, -.31, 10, 6, 15], [1.64, .625, .10, 10, 6, 14],
  [1.945, .553, .43, 8, 5, 12], [2.216, .437, -.12, 7, 5, 11],
  [2.51, .341, .32, 6, 4, 9], [2.777, .216, -.53, 4, 4, 7],
]

function axis(y) {
  const bow = .017 * Math.sin((y - .381) * 3.55)
  return new Vector3(bow * Math.cos(3 * y), y, bow * Math.sin(4 * y))
}

// Cut across the same fluted, gently wandering trunk at each joint. Carry
// the bark furrows continuously across seams; only the ends reveal sapwood.
function trunk(bottom, top) {
  const sides = 40, rings = 12, ends = [[], []]
  const skin = grid(sides, rings, (i, j) => {
    const y = bottom + (top - bottom) * j / rings, a = turn * i / sides
    const ridge = Math.sin(13 * a + 1.2 * Math.sin(y * 7 + 3 * a)) * .29 +
      Math.cos(7 * a + y * 4) * .24 + Math.sin(19 * a + y * 24) * .15
    const r = (.075 - .0202 * y + .014 * Math.exp(-12 * (y - .381))) * (1 + .145 * ridge)
    const p = axis(y).addScaledVector(new Vector3(Math.cos(a), 0, -Math.sin(a)), r).toArray()
    if (i < sides && (!j || j === rings)) ends[j ? 1 : 0].push(p)
    return [p, ridge < -.19 ? 0x482f28 : ridge < .06 ? 0x76523c : ridge < .32 ? 0x90755b : 0xb09b79, i / sides, y * 2]
  }, true)
  return join(skin, face(ends[0].reverse(), 0xc2925d, [0, 2]), face(ends[1], 0xe4ba80, [0, 2]))
}

function shootEnd(base, angle, reach, lift, clearance) {
  const end = new Vector3(base.x + Math.cos(angle) * reach, base.y + lift, base.z + Math.sin(angle) * reach)
  // Shorten the growth on the window side, leaving room for free needles.
  if (end.x < -.99) end.lerp(base, (end.x + .99) / (end.x - base.x))
  if (clearance) {
    // The shorter tree fits between the parcels and the kitchen table.
    // Bend the shoots themselves rather than clipping finished needles.
    end.y = Math.max(end.y, clearance)
    const reach = Math.hypot(end.x, end.z)
    const radius = end.x < -.09 && end.z > 0 ? .887 : .958
    if (reach > radius) {
      end.x *= radius / reach
      end.z *= radius / reach
    }
  }
  return end
}

function grow(stock, { base, tip, angle, level }, glass, random, clearance) {
  const length = base.distanceTo(tip), age = 1 - level
  const sideways = new Vector3(-Math.sin(angle), 0, Math.cos(angle))
  const bend = length * (random() - .5) * .26, sag = length * (.058 + .096 * random())
  const path = [base]
  for (let i = 1; i < 8; i++) {
    const t = i / 8, arch = Math.sin(Math.PI * t)
    const p = base.clone().lerp(tip, t).addScaledVector(sideways, bend * arch)
    p.y += sag * (.72 * Math.sin(turn * t) - .45 * arch) * (1 - .44 * level)
    for (const { at, radius } of glass) {
      if (p.distanceToSquared(at) < (radius + .018) ** 2) p.sub(at).setLength(radius + .018).add(at)
    }
    path.push(p)
  }
  path.push(tip)
  const r = .005 + .016 * length
  pipe(stock, path, [r, .92 * r, .80 * r, .70 * r, .58 * r, .46 * r, .35 * r, .0041, .0026], 6,
    [heart, heart, heart, bark, bark, bark, bark, bark, bud])

  const tint = new Color().setRGB(.64 + random() * .26, .52 + random() * .21, .97 + random() * .48)
  function comb(root, bearing, reach, lift, exposure) {
    const end = shootEnd(root, bearing, reach, lift, clearance)
    const width = root === tip ? .019 : .027 + .014 * random()
    if (root.distanceToSquared(end) < .002 || obstructed(root, end, glass, width + .001)) return
    spray(stock, random, root, end, width, tint, exposure)
  }

  // Old side growth hangs like a sleeve. A few upright forks emerge on
  // top, and the freshest shoots curl up again beyond the drooping wood.
  const count = 3 + Math.round(10 * length), drape = .24 + .43 * age + .23 * random()
  for (let i = 0; i < count; i++) {
    const t = .14 + .74 * (i + .8 * random()) / count
    const side = i % 2 ? 1 : -1, leader = i % 5 === 3
    const bearing = angle + side * (.73 + .68 * random())
    const reach = Math.min(.18 + .15 * random(), length * (1.02 - .78 * t)) * (leader ? .53 : 1)
    const start = along(path, t)
    const fall = leader ? .07 + random() * .077 : reach * (.31 * level - drape * random())
    const end = shootEnd(start, bearing, reach, fall, clearance)
    const joint = start.clone().lerp(end, .5)
    joint.y -= reach * (.07 + .13 * random())
    if (obstructed(start, joint, glass, .006) || obstructed(joint, end, glass, .004)) continue
    const fork = [start, joint, end]
    pipe(stock, fork, [.0026 + reach * .009, .0024, .0011], 4, [heart, bark, bud], false)
    const twigs = reach > .18 ? 4 : reach > .11 ? 3 : 2
    for (let j = 0; j < twigs; j++) {
      const u = .13 + .76 * (j + .5 * random()) / twigs
      const a = bearing + (j % 2 ? side : -side) * (.46 + .69 * random())
      const span = .072 + .082 * random()
      const lift = leader ? .05 + .066 * random() : span * (.39 * level - drape * (.17 + .92 * random()))
      comb(along(fork, u), a, span, lift, .46 + .50 * t + .19 * random())
    }
    comb(joint, bearing, .61 * reach, end.y - joint.y + .038, .59 + .57 * t)
  }
  // Dense new growth at the hook, even when viewed along the branch axis.
  for (const side of [-1, 1]) {
    comb(along(path, .84), angle + side * (.42 + .56 * random()), .07 + .077 * random(),
      .074 + .065 * random(), 1.07)
  }
  comb(tip, angle, .049 + .058 * random(), .035 + .067 * level + .033 * random(), 1.23)
}

const needles = () => finish(.69, 0, { map: needleAtlas(), alphaTest: .37 })

export function silverFir(put, foot, wood) {
  const foliage = needles()
  const rind = wood.clone()
  rind.roughness = .91
  rind.metalness = 0
  const layout = createRng(7713), growth = createRng(221215), glass = []
  let index = 0
  const tiers = whorls.map(([y, reach, start, hooks, extra, lights], row) => {
    const level = row / (whorls.length - 1), limbs = [], drops = []
    const forkY = y + .132 - .185 * level
    for (let i = 0; i < hooks + extra; i++) {
      const loaded = i < hooks
      // Thread the light leaders between the heavier pendants above.
      const [,, bearing, next] = whorls[row + 1] ?? whorls[row]
      const offset = loaded ? i / hooks : (Math.floor((i - hooks) * next / extra) + .5) / next
      const angle = (loaded ? start : bearing) + turn * offset + .086 * Math.sin(turn * offset * 3 + row * Math.PI)
      const radius = reach * (loaded ? .938 + .123 * layout() : .54 + .43 * layout())
      const height = y + (loaded ? .045 * Math.sin(i * 3.73 + row * Math.PI) : .113 + .126 * layout())
      const tip = new Vector3(radius * Math.cos(angle), height, radius * Math.sin(angle))
      const base = axis(forkY + (loaded ? 0 : .143) + .052 * (layout() - .5))
      const limb = { base, tip, angle, level, key: `salon-bough-${row}-${i}` }
      limbs.push(limb)
      if (!loaded) continue
      const r = .081 * (1 - row * .047), h = r * (index % 3 === 1 ? 1.59 : 1)
      drops.push({ ...limb, index: index++, r, h })
      // The stretched pendants need clearance at both shoulders. Keep the
      // actual hook clear of these volumes so the terminal bud can grow.
      const at = tip.clone()
      at.y -= .37 * h + r
      glass.push({ at, radius: r })
      if (h > r) glass.push({ at: at.clone().setY(at.y - 2 * (h - r)), radius: r })
    }
    return { top: row === whorls.length - 1 ? 3.05 : forkY + .209, limbs, drops, lights }
  })

  let bottom = .381, parent = foot
  for (const [row, { top, limbs }] of tiers.entries()) {
    parent = put(`salon-stem-${row}`, 'trunk', 'Silver fir trunk', parent, row ? .51 : 2.4,
      rind, trunk(bottom, top))
    bottom = top
    for (const limb of limbs) {
      const nearby = glass.filter(({ at }) => Math.abs(at.y - limb.base.y) < .72)
      const stock = new Stock()
      grow(stock, limb, nearby, growth)
      put(limb.key, 'bough', 'Silver fir bough', parent, .081 + .21 * limb.base.distanceTo(limb.tip),
        foliage, stock.geometry())
    }
  }
  return { parent, tiers }
}

// The two shorter specimens have different pots, but share the same
// proportions. Normalise all branch sockets and keep the trunk continuous.
function nursery(bottom, top, width, x = 0, z = 0) {
  const height = (top - bottom) / (3.05 - .381)
  const localY = y => .381 + (y - bottom) / height
  const local = p => new Vector3((p.x - x) / width, localY(p.y), (p.z - z) / width)
  const plant = g => g.scale(width, height, width).translate(x, bottom - .381 * height, z)
  return { height, localY, local, plant }
}

// In the costume room every third of a tier supports a glass drop and
// shares one woody collar. Grow past the cable, leaving the exact hanging
// points clear for the foil balls and the lights threaded between them.
export function wardrobeFir(put, parent) {
  const width = .65, { localY, local, plant } = nursery(.33, 2.055, width)
  const rind = finish(.91), foliage = needles(), random = createRng(241225)
  const rows = [], tiers = [], glass = []
  for (let i = 0; i < 5; i++) {
    const y = .33 + i * .345, r = .565 - .081 * i, n = 15 - 2 * i
    const hooks = []
    for (let j = 0; j < 3; j++) {
      const angle = turn * (Math.round(j * n / 3) + .5) / n + i * .49
      const tip = local(new Vector3((r - .034) * Math.sin(angle), y + .137, (r - .034) * Math.cos(angle)))
      hooks.push({ tip, angle: Math.PI / 2 - angle })
      glass.push({ at: tip.clone().setY(localY(y + .045)), radius: .055 / width })
    }
    tiers.push({ y, r, n, hooks })
  }
  for (const [i, { y, r, n, hooks }] of tiers.entries()) {
    parent = put(`santa-stem-${i}`, 'trunk', 'Silver fir trunk', parent, 1.17, rind,
      plant(trunk(localY(y), localY(y + .345))))
    const row = []
    for (const [j, hook] of hooks.entries()) {
      const stock = new Stock(), level = i / 4
      const base = axis(localY(y + .235 - .084 * level + .056 * (random() - .5)))
      grow(stock, { ...hook, base, level }, glass, random)
      // Alternate a second flush of shorter, rising leaders between
      // the weighted ones to hide the cable without obscuring the foil.
      const count = Math.ceil(n / 3) + 3
      for (let k = 1; k <= count; k++) {
        const angle = hook.angle - turn / 3 * (k - .5) / count
        const rise = k % 2
        const span = r / width * (rise ? .51 + .35 * random() : .81 + .24 * random())
        const bud = y + (rise ? .331 + .142 * random() : .082 + .099 * random())
        const tip = new Vector3(Math.cos(angle) * span, localY(bud), Math.sin(angle) * span)
        while (obstructed(base, tip, glass, .017)) tip.lerp(base, .11)
        grow(stock, { base, tip, angle, level }, glass, random)
      }
      row.push(put(`santa-tree-${i}-${j}`, 'bough', 'Silver fir bough', parent,
        .62 - i * .076, foliage, plant(stock.geometry())))
    }
    rows.push(row)
  }
  return { parent, rows }
}

// 4A has a lower ceiling and a narrow recess for the skirt. Grow the same
// fluted leader, drooping side shoots and curled needles in nursery space;
// the hooks, strings, parcels and candle clearances stay in apartment space.
export function compactFir(add, center) {
  const cuts = [.113, .74, 1.49, 2.14], width = .65
  const { height, localY, local, plant } = nursery(cuts[0], cuts[3], width, center.x, center.z)
  const rind = finish(.91), foliage = needles()
  for (let i = 0; i < 3; i++) {
    add({ key: `fir-bark${i}`, type: 'trunk', parent: i ? `fir-bark${i - 1}` : 'fir-stand',
      kind: 'wood', label: 'Silver fir trunk', mass: [2.1, 1.28, .54][i], material: rind,
      geometry: plant(trunk(localY(cuts[i]), localY(cuts[i + 1]))) })
  }

  // Preserve every original hook and pick slot. In the small room a triad
  // of leaders shares one collar and comes away on the same impact.
  let state = 1720257611
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296)
  const rows = [], ornaments = [], sectors = new Map(), growth = createRng(231219)
  const layout = [
    [10, .55, -.18, [0, 2, 5, 8]], [10, .56, .41, [0, 2, 8]],
    [9, .536, -.05, [0, 1, 3, 6]], [9, .514, .29, [1, 5, 7]],
    [9, .47, -.32, [0, 1, 3, 7]], [8, .452, .04, [0, 2, 7]],
    [8, .412, -.28, [0, 2, 4, 6]], [8, .363, .48, [0, 2, 6]],
    [7, .34, .02, [0, 1, 5]], [7, .304, .63, [1, 4]],
    [6, .254, -.45, [0, 1, 3]], [5, .211, .2, [1, 4]],
    [5, .16, .08, [0]], [4, .112, .62, []],
  ]
  for (const [row, [n, reach, phase, hooks]] of layout.entries()) {
    const level = row / (layout.length - 1), limbs = []
    for (let i = 0; i < n; i++) {
      const angle = phase + (i + .26 * (random() - .5)) * turn / n
      const ball = hooks.includes(i), length = Math.min(.59, reach * (.81 + .19 * random()) + (ball ? .049 : 0))
      const y = .557 + .111 * row + .037 * (random() - .5)
      const end = new Vector3(center.x + Math.cos(angle) * length, y, center.z + Math.sin(angle) * length)
      end.y += -.068 + .154 * level + .068 * (random() - .5)
      const key = `fir-${row}-${Math.floor(i / 3)}`
      if (!sectors.has(key)) sectors.set(key, [])
      const section = sectors.get(key)
      const limb = { base: section[0]?.base ?? axis(localY(y)), end, angle, level, key }
      section.push(limb)
      limbs.push(limb)
      if (ball) {
        const radius = (.042 + .014 * random()) * (1 - .27 * level)
        const at = end.clone()
        at.y = Math.max(.329 + radius, end.y - radius - .035 - .041 * random())
        ornaments.push({ at, radius, limb })
      } else if (row % 2) {
        end.lerp(new Vector3(center.x, y, center.z), .04 + .36 * growth())
        end.y += .092 * (growth() - .52)
      }
    }
    rows.push(limbs)
  }
  const glass = ornaments.map(({ at, radius, limb }) => ({ at: local(at), radius: radius / width, limb }))
  for (const [key, section] of sectors) {
    const stock = new Stock(), y = section[0].base.y
    const nearby = glass.filter(o => Math.abs(o.at.y - y) < .72)
    for (const limb of section) {
      const tip = local(limb.end)
      if (!nearby.some(o => o.limb === limb)) {
        while (obstructed(limb.base, tip, nearby, .023)) tip.lerp(limb.base, .09)
        limb.end.set(center.x + tip.x * width, cuts[0] + (tip.y - .381) * height, center.z + tip.z * width)
      }
      grow(stock, { ...limb, tip }, nearby, growth, localY(.362))
    }
    const parent = y < localY(cuts[1]) ? 'fir-bark0' : y < localY(cuts[2]) ? 'fir-bark1' : 'fir-bark2'
    add({ key, type: 'bough', kind: 'wood', parent, label: 'Silver fir bough',
      geometry: plant(stock.geometry()), material: foliage, mass: .17 * section.length * (1.3 - section[0].level) })
  }
  return { rows, ornaments }
}
