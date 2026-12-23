import { bead, box, cord, finish, grid, join, swatch, turn } from './craft.js'
import { place, spun } from './salon-forms.js'
import { suites } from './salon-seats.js'
import { holidayMobile } from './salon-tree.js'
import { cocktailBar } from './salon-bar.js'
import { concierge } from './concierge.js'
import { partyWear } from './party-wear.js'
import { furnitureWood, velvetPile } from './penthouse-surfaces.js'
import { panel as rebate } from './interior-trim.js'

const gold = 0xffcf7c, bronze = 0x9a542b, linen = 0xffedce

function materials() {
  const wood = furnitureWood()
  const velvet = finish(.65, .038, { map: swatch(256, 256, velvetPile) })
  const lamp = finish(.27, .075, { emissive: 0xffbb5d, emissiveIntensity: 2.2 })
  return { wood, velvet, lamp, brass: finish(.237, .695), paper: finish(.79) }
}

// Three framed enamel reliefs. With the local face towards +Z, the long
// edge of the east wall reads from north to south when viewed from the sofa.
function solstice(add, { wood, brass }) {
  const enamel = finish(.35, .075)
  for (const i of [-1, 0, 1]) {
    const put = place(add, 4.274, 1.375 + i * .799, -Math.PI / 2)
    const y = 1.756, field = i === 0 ? 0x0d4042 : i === 1 ? 0x8e2540 : 0xba4b35
    const panel = put(`salon-relief${i}`, 'board', 'Solstice · walnut panel', 'wall', 5.8, wood,
      box([0, y, -.034], [.767, 1.583, .064], 0x99542c))
    const trim = rebate(.771, 1.59, [[0, -.025, .46], [0, .025, .65], [.002, .032, 1],
      [.006, .035, 1.32], [.009, .034, 1], [.013, .028, .48], [.016, .031, 1.11],
      [.019, .031, 1.3], [.021, .028, .73], [.021, -.025, .39]], gold, 1, 1, true)
    put(`salon-bezel${i}`, 'fitting', 'Gilded shadow frame', panel, 1.1, brass, trim.translate(0, y, 0))
    const tile = [rebate(.726, 1.541, [[0, -.002, .54], [0, .012, .52], [.007, .019, .65],
      [.014, .022, 1.27], [.019, .022, 1.08], [.024, .02, .81], [.032, .022, 1]], field).translate(0, y, 0)]
    const rays = []
    if (i === 0) {
      const disc = (dy, r, depth, color) => spun([[r, 0], [r, depth - .008], [r - .003, depth - .002],
        [r - .009, depth]], color, 56).rotateX(Math.PI / 2).translate(0, y + dy, .018)
      tile.push(disc(.32, .254, .022, 0xea7542), disc(-.246, .245, .018, 0x167873))
      rays.push(disc(.32, .166, .027, gold))
      for (let k = 0; k < 40; k++) {
        const a = k * turn / 40, r = k % 2 ? .286 : .32
        rays.push(box([0, 0, 0], [.008, r - .183, .01], gold).translate(0, (r + .183) / 2, 0)
          .rotateZ(a).translate(0, y + .32, .044))
      }
      for (let j = 0; j < 7; j++) {
        const r = .088 + j * .039
        rays.push(cord(Array.from({ length: 25 }, (_, k) => [r * Math.cos(k * Math.PI / 24),
          y - .246 - r * Math.sin(k * Math.PI / 24), .039]), .006, gold, 24))
      }
    } else {
      const middle = y + i * .19
      tile.push(grid(34, 1, (j, k) => {
        const angle = (j / 34 - .5) * Math.PI, r = k ? .543 : .264
        return [[i * (.294 - r * Math.cos(angle)), middle + r * Math.sin(angle), .023], k ? linen : 0xffb270]
      }))
      for (let j = 0; j < 8; j++) {
        const r = .093 + .071 * j
        rays.push(cord(Array.from({ length: 33 }, (_, k) => {
          const a = (k / 32 - .5) * Math.PI
          return [i * (.294 - r * Math.cos(a)), middle + r * Math.sin(a), .031]
        }), .01, gold, 32))
      }
      for (let k = 0; k < 7; k++) rays.push(box([.092 * (k - 3), y - i * .577, .026],
        [.014, .26 - .05 * Math.abs(k - 3), .016], gold))
    }
    const plaque = put(`salon-enamel${i}`, 'panel', 'Solstice · enamel relief', panel, 3.9, enamel, join(...tile))
    put(`salon-inlay${i}`, 'fitting', 'Sun and moon intarsia', plaque, .74, brass, join(...rays))
  }
}

function floorLight(add, { brass, wood, lamp }) {
  const put = place(add, 3.672, 3.806)
  const base = put('salon-standard', 'fitting', 'Trumpet lamp standard', 'slab', 8.1, brass,
    spun([[.251, 0], [.263, .027], [.262, .049], [.189, .057, bronze], [.109, .072],
      [.065, .132], [.041, .221], [.034, .796]], gold, 32))
  const stem = put('salon-baluster', 'board', 'Lacquer lamp baluster', base, 1.15, wood,
    spun([[.042, .786], [.057, .812], [.049, .834], [.088, .898], [.101, .961], [.091, 1.026],
      [.059, 1.076], [.039, 1.095], [.061, 1.132], [.061, 1.16]], 0x91381e, 32))
  const socket = put('salon-socket', 'fitting', 'Lamp collar', stem, .61, brass,
    spun([[.071, 1.142], [.082, 1.155], [.068, 1.169], [.101, 1.226], [.195, 1.285], [.191, 1.303]], gold, 32))
  const profile = [[.163, 1.303], [.267, 1.377], [.321, 1.437], [.345, 1.531], [.309, 1.65],
    [.232, 1.73], [.139, 1.77], [.067, 1.782]]
  const shade = put('salon-opal', 'lamp', 'Pumpkin opaline lamp', socket, 2.48, lamp,
    spun(profile, linen, 48), [{ at: [0, 1.527, 0], color: 0xffdaaa, size: .7, group: 'salonLamp' }])
  const cage = [spun([[.083, 1.777], [.081, 1.799], [.031, 1.82], [.016, 1.859]], gold)]
  for (let k = 0; k < 16; k++) cage.push(cord(profile.map(([r, y]) => [r + .004, y, 0]), .0075, gold, 24, 6)
    .rotateY(turn * k / 16))
  put('salon-cage', 'fitting', 'Gilt melon ribs', shade, .63, brass, join(...cage))
}

function readingLight(add, { brass, lamp }) {
  const put = place(add, -1.188, .64)
  const mount = put('salon-ceiling', 'fitting', 'Satellite chandelier', 'ceiling', 2.97, brass,
    spun([[.059, 2.654], [.092, 2.708], [.087, 2.77], [.022, 2.796], [.017, 3.578],
      [.088, 3.624], [.169, 3.644], [.169, 3.68]], gold))
  for (let i = 0; i < 9; i++) {
    const a = i * turn / 9, y = 2.71 + .23 * Math.sin(2 * a), r = i % 2 ? .46 : .415
    const at = [r * Math.cos(a), y, r * Math.sin(a)]
    const arm = put(`salon-rod-${i}`, 'fitting', 'Satellite stem', mount, .28, brass,
      cord([[0, 2.71, 0], at], .014, gold, 2, 10))
    put(`salon-moon-${i}`, 'lamp', 'Opaline satellite', arm, .4, lamp,
      bead(at, [.113, .113, .113], linen, 20), [{ at, color: 0xffddaf, size: .3, group: 'salonSide' }])
  }
}

export function salon(add) {
  const palette = materials()
  holidayMobile(add, palette)
  suites(add, palette)
  cocktailBar(add, palette)
  concierge(add, palette)
  partyWear(add, palette)
  solstice(add, palette)
  floorLight(add, palette)
  readingLight(add, palette)
}
