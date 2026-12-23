import { bead, box, cord, finish, grid, join, swatch, turn } from './craft.js'
import { carton, wrapping } from './boxboard.js'
import { crystal, place, spun } from './salon-forms.js'
import { silverFir } from './salon-fir.js'

const gold = 0xfaca75, straw = 0xffe3a0, bronze = 0x9e5731
const x = -1.23, z = 3.56
const bulb = (at, size) => ({ at, size, color: 0xffcd78, group: 'salonTree' })

// The parcel print repeats the long four-pointed rays of the finial.
function parcels(add, brass) {
  const paper = wrapping('stars', 0xffffff, 0xac9169)
  paper.roughness = .39
  paper.metalness = .12
  const boxes = [
    // centre, angle, width, height, depth, paper and satin
    [.52, .29, .18, .37, .23, .36, 0xa91f40, gold],
    [1.00, -.43, -.30, .34, .37, .31, 0xf5d5a2, 0xcf2140],
    [.62, -.55, .07, .23, .13, .24, 0x6f2749, straw],
    [.23, .78, -.20, .42, .27, .36, 0x086868, straw],
    [-.3, .69, .14, .44, .22, .38, 0xffd999, 0xbb2945],
    [.96, .24, -.21, .30, .26, .40, 0x1f7268, gold],
    [.80, .79, .16, .43, .33, .37, 0xb42741, 0xffd278],
    [.04, -.74, .21, .49, .29, .37, 0xbe3740, gold],
  ]
  boxes.forEach(([u, v, angle, w, h, d, color, ribbon], i) => {
    const put = place(add, x + u, z + v, angle)
    const id = put(`salon-gift-${i}`, 'gift', 'Star print hatbox', 'slab', .32, paper,
      carton(w, d, 0, h - .04, false, 20 + i, color))
    const lid = put(`salon-lid-${i}`, 'lid', 'Star print lid', id, .09, paper,
      carton(w + .008, d + .008, h - .04, h, true, 20 + i, color))
    const satin = [box([0, h + .002, 0], [.038, .004, d + .014], ribbon),
      box([0, h + .005, 0], [w + .014, .004, .038], ribbon)]
    for (const sign of [-1, 1]) {
      satin.push(box([sign * (w / 2 + .005), h / 2 + .004, 0], [.004, h + .008, .038], ribbon),
        box([0, h / 2 + .002, sign * (d / 2 + .005)], [.038, h + .004, .004], ribbon))
    }
    for (let loop = 0; loop < 8; loop++) {
      const a = loop * turn / 8 + .22, r = (loop % 2 ? .40 : .29) * Math.min(w, d)
      satin.push(grid(12, 2, (j, k) => {
        const t = turn * j / 12, s = r * (.5 - .5 * Math.cos(t)), q = (k - 1) * .019
        return [[s * Math.cos(a) - q * Math.sin(a), h + .035 + .27 * s + .021 * Math.sin(t) + q * Math.cos(t),
          s * Math.sin(a) + q * Math.cos(a)], k === 1 ? ribbon : straw]
      }))
    }
    satin.push(bead([0, h + .038, 0], [.029, .032, .028], ribbon))
    const cuts = [join(satin[0], satin[3], satin[5]), join(satin[1], satin[2], satin[4]), join(...satin.slice(6))]
    put(`salon-bow-${i}`, 'bow', 'Double satin cockade', lid, .035, brass, { geometry: join(...cuts), cuts })
  })
}

function finial(put, parent, brass, lamp) {
  const y = 3.262
  const crown = [spun([[.035, 3.025], [.035, 3.07], [.011, 3.108], [.011, y]], gold, 12)]
  // Six return rays carry the silhouette round the side facing the kitchen.
  for (let i = 0; i < 24; i++) {
    const side = i >= 16
    if (side && i % 4 === 2) continue
    const a = turn * i / (side ? 8 : 16), r = side ? .207 : i % 2 ? .146 : i % 4 ? .222 : .287
    // Pressed diamond section, a bright ridge and a contrasting return.
    crown.push(grid(4, 2, (j, k) => {
      const l = [0, r * .33, r][k], w = [ .011, i % 2 ? .012 : .03, .001 ][k]
      const dx = Math.cos(turn * j / 4) * w, dz = Math.sin(turn * j / 4) * w
      return [[l * Math.cos(a) - dx * Math.sin(a), y + l * Math.sin(a) + dx * Math.cos(a), dz],
        [straw, gold, bronze, gold, straw][j]]
    }, true).rotateY(side ? 1.42 - Math.PI / 2 : 1.42))
  }
  const key = put('salon-star', 'fitting', 'Solstice sunburst', parent, .8, brass, join(...crown))
  put('salon-star-lamp', 'lamp', 'Sunstone', key, .11, lamp,
    bead([0, y, 0], [.066, .066, .066], 0xffedaa, 16), [bulb([0, y, 0], .39)])
}

// The seven rows of the enamel atlas share one material. The decoration
// follows the spun profile rather than the height, so the long pendants
// and the round ones have matching hand-gilt scallops and dusted stars.
const lacquers = [0xe12239, 0xfdb657, 0xe2ffff, 0xb61035, 0x38afa0, 0xffcb61, 0xcf1946]
function lookingGlass() {
  const map = swatch(176, lacquers.length * 320, (u, v) => {
    const row = v * lacquers.length, palette = Math.floor(row)
    const ring = (row - palette) * 24 * 5.5 / 10.5
    if (ring < .12 || ring > 10.8) return [0xffffff, 1]
    const x = Math.min(u, 1 - u), y = Math.abs(5.5 - ring)
    const festoon = y - 2.42 - .48 * Math.cos(turn * x)
    const rays = Math.sqrt(x / .255) + Math.sqrt(Math.abs(y - 1.73) / .9)
    const gilded = y < .39 || Math.abs(y - .63) < .056 || rays < 1 || Math.abs(festoon) < .05 ||
      Math.abs(festoon - .18) < .034 || (x - .5) ** 2 + ((y - 2.36) / 4.8) ** 2 < .002 ||
      (x - .31) ** 2 + ((y - 1.71) / 4) ** 2 < .00048
    const fleck = Math.sin(719 * u + 86 * ring) * Math.cos(135 * u - 217 * ring)
    return gilded ? [straw, .94 + .067 * fleck] : [lacquers[palette], .92 + .015 * fleck]
  })
  return finish(.155, .43, { map })
}

// Each hand-blown drop has a gilt equator, a crimped neck and a hanging
// pin. Its top is exactly the woody socket under the last upturned shoot.
function drop({ tip, index: i, r, h }) {
  const { x: u, y, z: v } = tip
  const row = i % lacquers.length
  const profile = [[.04, -.999, gold], [.174, -.985], [.342, -.94], [.5, -.866], [.643, -.766],
    [.766, -.643], [.866, -.5], [.94, -.342], [.985, -.174], [.997, -.08], [1, -.043, straw],
    [1, .043, straw], [.997, .08], [.985, .174], [.94, .342], [.866, .5], [.766, .643],
    [.643, .766], [.5, .866], [.342, .94], [.24, .971], [.24, 1, bronze],
    [.23, 1.145, gold], [.042, 1.18, gold], [.042, 1.37, gold]]
  const drop = crystal(profile.map(([size, dy, c]) => [r * size, y + h * (dy - 1.37), c]), 0xffffff, 32, 4)
  for (const piece of [drop.geometry, ...drop.cuts]) {
    const { position, normal, uv, outside } = piece.attributes
    for (let j = 0; j < position.count; j++) {
      // Keep the fracture faces and the two flat ends out of the print.
      const x = position.getX(j), z = position.getZ(j), ny = normal.getY(j)
      if (!outside.getX(j) || Math.abs(ny) > .9999) {
        uv.setXY(j, .5, .99)
        continue
      }
      uv.setXY(j, uv.getX(j) * 8, (row + uv.getY(j)) / lacquers.length)
      // Continue the glass highlight across the four radial cuts.
      const scale = Math.sqrt(1 - ny * ny) / Math.hypot(x, z)
      normal.setXYZ(j, scale * x, ny, scale * z)
    }
    piece.translate(u, 0, v)
  }
  return drop
}

// The wire hangs from all the hooks in the whorl, never just one limb.
// Alternate single and double lamps, keeping each bulb on the actual cord.
function pearls(put, tier, { drops, lights }, brass, lamp) {
  const trim = [], bulbs = [], sockets = []
  for (const [i, { tip, angle }] of drops.entries()) {
    const next = drops[(i + 1) % drops.length], path = []
    const span = next.angle + (i === drops.length - 1 ? turn : 0) - angle
    const start = Math.hypot(tip.x, tip.z), end = Math.hypot(next.tip.x, next.tip.z)
    const sag = Math.min(.127 + .042 * Math.sin(2.76 * i + tier), .24 * span * Math.min(start, end))
    const pair = Math.floor((i + 1) * lights / drops.length) - Math.floor(i * lights / drops.length) === 2
    for (let j = 0; j <= 8; j++) {
      const t = j / 8, a = angle + span * t, dip = Math.sin(Math.PI * t) ** 1.65
      const r = start * (1 - t) + end * t + .036 * dip
      const at = [r * Math.cos(a), tip.y * (1 - t) + next.tip.y * t - sag * dip, r * Math.sin(a)]
      path.push(at)
      if (pair ? j === 2 || j === 6 : j === 4) {
        const centre = [at[0], at[1] - .041, at[2]]
        trim.push(spun([[.013,-.021], [.014,-.017,straw], [.012,-.014],
          [.012,-.005], [.009,.002,bronze]], gold, 10).translate(...at))
        sockets.push(bulb(centre, .135))
        bulbs.push(bead(centre, [.018, .027, .018], 0xffebba, 16))
      } else if (j && j < 8) trim.push(bead(at, [.009, .011, .009], straw, 5))
    }
    trim.push(cord(path, .0034, gold, 8, 4))
  }
  const garland = put(`salon-chain-${tier}`, 'fitting', 'Seed pearl garland', drops.map(o => o.key),
    .19, brass, join(...trim))
  put(`salon-lights-${tier}`, 'lamp', 'Pear lights', garland, .085, lamp, join(...bulbs), sockets)
}

export function holidayMobile(add, { brass, wood, lamp }) {
  const put = place(spec => {
    if (spec.type === 'bough' || spec.type === 'trunk') spec.kind = 'wood'
    add(spec)
  }, x, z)
  const mirror = lookingGlass()
  const foot = put('salon-urn', 'fitting', 'Fluted brass jardinière', 'slab', 14, brass,
    spun([[.286, 0], [.301, .021], [.301, .052], [.24, .067, bronze], [.16, .14], [.146, .22],
      [.236, .32], [.261, .367], [.24, .381], [.121, .381, bronze]], gold, 32))
  const { parent, tiers } = silverFir(put, foot, wood)
  for (const [tier, row] of tiers.entries()) {
    for (const ornament of row.drops) {
      put(`salon-drop-${ornament.index}`, 'vessel', 'Gilt blown glass drop', ornament.key, .074, mirror, drop(ornament))
    }
    pearls(put, tier, row, brass, lamp)
  }
  finial(put, parent, brass, lamp)
  parcels(add, brass)
}
