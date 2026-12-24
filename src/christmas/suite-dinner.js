import { Vector3 } from 'three'
import { createRng } from '../util/rng.js'
import { bead, box, cord, face, finish, fracture, grid, join, swatch, turn } from './craft.js'
import { compound, spun } from './salon-forms.js'
import { velvetPile } from './penthouse-surfaces.js'
import { antipasti } from './antipasti.js'
import { slab } from './table-stock.js'

const { abs, cos, sin } = Math
const mid = -3.44, top = .78
const sides = [-1, 1]

function table({ part, metal, timber, turned, gold, bronze, ink, cloth }) {
  const bases = sides.map(side => {
    const x = 1 + side * .825
    const foot = part(`foot${side}`, 'slab', 'Flared brass shoe', 'metal', 'fitting', metal, 8,
      turned(x, 0, mid, bronze, [[.273, 0], [.284, .016], [.282, .031, gold], [.273, .039, gold], [.249, .05]], 28, 1.33, .65))
    return part(`pier${side}`, foot, 'Hourglass walnut pier', 'wood', 'board', timber, 18,
      turned(x, .05, mid, 0xfff2dc, [[.245, 0], [.245, .032], [.215, .06], [.142, .166], [.091, .273],
        [.09, .352], [.099, .423], [.128, .488], [.196, .559], [.245, .598], [.246, .64]], 28, 1.34, .65))
  })
  part('table', bases, 'Barrel dining table', 'wood', 'board', timber, 47, slab(false, 1, top, mid))
  const trim = []
  for (const s of sides) {
    trim.push(box([1, top + .004, mid + s * .118], [2.74, .002, .008], gold),
      box([1, top + .004, mid + s * .107], [2.74, .002, .003], bronze))
  }
  part('runner', 'table', 'Embroidered runner', 'fabric', 'fabric', cloth, .38,
    join(box([1, top + .002, mid], [2.74, .004, .26], ink), ...trim))
}

// A short backstitch runs down both banks of each tuck, in the velvet's UVs.
function upholstery(u, v) {
  const seam = abs(u * 4 - Math.round(u * 4))
  const stitch = (v * 46 + .19 * sin(turn * u * 4)) % 1
  if (abs(seam - .047) < .011 && stitch > .26) return [0xffcc9e, stitch > .88 ? .64 : 1]
  return velvetPile(u, v)
}

function chair({ part, turned, gold, bronze, metal, velvet, cloth }, x, side, id) {
  const z = mid + side * .865
  const feet = sides.map(s => {
    const legs = [box([x + .191 * s, .398, z], [.044, .043, .416], bronze)]
    for (const f of sides) {
      const pin = (y, spread) => [x + s * (.191 + spread), y, z + f * (.178 + spread)]
      legs.push(cord([pin(.023, .044), pin(.28, .017), pin(.394, 0)], .018, gold, 4, 8),
        turned(x + s * .235, 0, z + f * .222, bronze, [[.018, 0], [.021, .004], [.02, .03, gold]], 10))
    }
    return part(`legs${id}-${s}`, 'slab', 'Brass chair frame', 'metal', 'fitting', metal, 2, join(...legs))
  })
  const wine = 0x8e193d, cordon = 0xf3b673
  const seat = part(`seat${id}`, feet, 'Velvet seat', 'fabric', 'upholstery', cloth, 3,
    turned(x, .4195, z, wine, [[.207, 0], [.245, .008], [.26, .025], [.262, .058], [.264, .062, cordon],
      [.261, .066], [.248, .082], [.216, .087]], 36, .91, .42))
  // The continuous back wraps both sides of the seat. Vertical channels are
  // in the actual upholstery, not a printed stripe on a flat board.
  const path = (i, y, d) => {
    const a = (i / 56 - .5) * 2.34
    const crest = .004 * cos(i * turn / 8)
    return [x + .29 * sin(a), y < .55 ? y : y - .045 * a * a - crest,
      z + side * (.231 * cos(a) + .092 * (y - .52) + d)]
  }
  // Seven deep channels, pulled in at the foot and rolled over the top.
  const shape = [[.491,-.037,0],[.53,-.041,-.019],[.884,-.042,-.024],[.925,-.04,-.019],
    [.94,-.034,-.006],[.945,-.009,0],[.94,.006,.004],[.924,.01,.016],
    [.875,.011,.021],[.536,.014,.019],[.491,.012,0]]
  const puff = i => Math.sqrt(abs(sin(i * turn / 16)))
  const shell = (i, j) => {
    const [y, d, fullness] = shape[j % shape.length]
    return path(side === 1 ? i : 56 - i, y, d + fullness * puff(i))
  }
  const end = i => {
    const p = shape.map((_, j) => shell(i, j))
    return face(i ? p.reverse() : p, wine, [2, 1])
  }
  const pile = [0x501128,0x971739,0xba2847,0xc22a4a,0xb31e41,0xa91a3d,0xa01b40,0x851335]
  const ribs = grid(56, shape.length, (i, j) => {
    const y = shape[j % shape.length][0]
    return [shell(i, j), j === 5 ? 0xd06352 : pile[i % 8], i / 32, (y - .491) / .454]
  })
  const seam = Array.from({ length:29 }, (_, i) => path(2 * i, .945, -.014))
  part(`back${id}`, seat, 'Channelled velvet back', 'fabric', 'upholstery', velvet, 2.4,
    join(ribs, end(0), end(56), cord(seam, .0038, cordon, 56)))
}

// The fracture seams are not facets. Share the edge normals of the first
// grid in each sector before the intact mesh and the loose pieces diverge.
function sectors(skins, caps, spans, rows) {
  const n = new Vector3(), m = new Vector3()
  for (let i = 0; i < skins.length; i++) {
    const next = (i + 1) % skins.length
    const a = skins[i].attributes.normal, b = skins[next].attributes.normal
    for (let j = 0; j < rows; j++) {
      const end = (spans[i] + 1) * j + spans[i], start = (spans[next] + 1) * j
      n.fromBufferAttribute(a, end).add(m.fromBufferAttribute(b, start)).normalize()
      a.setXYZ(end, n.x, n.y, n.z)
      b.setXYZ(start, n.x, n.y, n.z)
    }
  }
  return fracture(skins, caps)
}

// One repeat of the enamel border: a garnet in a lozenge, two gilt
// laurel sprays and an ivory pinstripe. The unprinted margins serve the foot.
function border(u, v) {
  const x = abs(u - .5), y = v - .5
  const gold = 0xffd482
  if (abs(y) > .44) return [0xffffff, 1]
  if (abs(y) > .38 || abs(abs(y) - .33) < .011) return [gold, 1]
  const gem = x * 3 + abs(y)
  if (gem < .28) return [gem > .20 ? gold : 0xc32236, 1 - .65 * y]
  const stem = .126 * sin(9 * x - 1.6) - .055
  const leaf = (x * 10) % 1
  const sprig = abs(y - stem) - .28 * leaf
  const gilt = abs(y - stem) < .023 || abs(sprig) < .076 * sin(turn * .5 * leaf)
  return [gilt ? gold : 0x124942, .96 + .04 * cos(turn * u)]
}

// Hollow foot, dark green well and gilded undulating rim. Each sector closes
// against its neighbours on both the fired underside and the glazed interior.
function plate(x, z, { cream, gold }) {
  const profile = [[.066, 0], [.07, 0], [.074, .006], [.108, .009], [.146, .028], [.153, .034, gold],
    [.152, .037, gold], [.149, .037, 0xffffff], [.145, .036, 0xffffff], [.133, .031, 0xffffff],
    [.129, .029, 0xffffff], [.127, .027, cream], [.108, .018], [.101, .0165], [.1, .016, gold],
    [.099, .0155, gold], [.098, .015], [.081, .014]]
  const point = (i, j) => {
    const [r, y] = profile[j], a = turn * i / 96, wave = j >= 4 && j <= 10 ? .0024 * cos(12 * a) : 0
    return [x + (r + wave) * cos(a), top + y + wave * .38, z - (r + wave) * sin(a)]
  }
  const stops = [0, 14, 24, 42, 52, 72, 86, 96], skins = [], caps = [], spans = []
  const plain = () => [0, .02]
  const centre = j => [x, top + profile[j][1], z]
  const cap = (i, reverse) => {
    const p = [centre(0), ...profile.map((_, j) => point(i, j)), centre(profile.length - 1)]
    return face(reverse ? p.reverse() : p, 0xe6ceb3, [abs(cos(turn * i / 96)) > .7 ? 0 : 2, 1], p.map(plain))
  }
  for (let k = 1; k < stops.length; k++) {
    const start = stops[k - 1], count = stops[k] - start
    const disc = j => {
      const arc = Array.from({ length:count + 1 }, (_, i) => point(start + i, j))
      const points = [centre(j), ...(j ? arc : arc.reverse())]
      return face(points, cream, [0, 2], points.map(plain))
    }
    spans.push(count)
    skins.push(join(grid(count, profile.length - 1, (i, j) => [point(start + i, j),
      profile[j][2] ?? cream, (start + i) / 8 + .5, j <= 7 ? .02 : j === 8 ? .2 : j === 9 ? .8 : .98]),
      disc(0), disc(profile.length - 1)))
    caps.push([cap(start, false), cap(stops[k], true)])
  }
  return sectors(skins, caps, spans, profile.length)
}

function napkin({ part, gold, cream, cloth }, dish, x, z, id) {
  const fold = []
  for (let i = -2; i <= 2; i++) {
    fold.push(grid(4, 4, (u, v) => {
      const t = (v - 2) / 2, w = .012 + .015 * t * t
      return [[x + (i + u / 4 - .5) * w, top + .023 + .009 * cos(turn * u / 4) + .015 * t * t,
        z + .117 * t + .009 * abs(i) * t], u === 2 ? 0xe1b492 : cream]
    }))
  }
  const band = Array.from({ length:17 }, (_, i) => [x + .034 * cos(i * turn / 16), top + .031 + .012 * sin(i * turn / 16), z])
  part(`linen${id}`, dish, 'Pleated napkin', 'fabric', 'fabric', cloth, .11,
    join(...fold, cord(band, .005, gold, 20), bead([x, top + .052, z], [.014,.009,.014], 0xaa182d)))
}

// Forge along -Z. The sections describe the rolled arris and the recessed
// bright-cut lines, not a texture on two coincident faces. Units here are mm.
function forge(profile, section) {
  const point = (i, j) => {
    const [z, y, width, thickness, x = 0] = profile[j], [u, v] = section[i % section.length]
    return [(x + width * u) * .001, (y + thickness * v) * .001, z * .001]
  }
  const skin = grid(section.length, profile.length - 1, (i, j) =>
    [point(i, j), profile[j][5] ?? section[i % section.length][2]], true)
  const cap = j => {
    const rim = section.map((_, i) => point(i, j))
    return face(j ? rim : rim.reverse(), 0xd4c8b8)
  }
  return join(skin, cap(0), cap(profile.length - 1))
}

function silverware() {
  const silver = 0xe6edf2, shine = 0xfffdf0, shade = 0x9aabbe, gilt = 0xffc164
  const edge = [[0,1,shine],[.49,.87,silver],[.57,.66,0x72503b],[.68,.85,gilt],
    [.82,.84,gilt],[.98,.43,shine],[1,-.16,shade],[.78,-.8,silver],[0,-1,silver]]
  const handle = forge([[122,3,1.6,.9],[121,3,5.6,2],[118,3,8.5,2.6],[114,3,10,3],
    [108,3.1,10.1,3],[99,3.2,8.5,3],[81,3.4,6.6,2.75],[32,4,4.85,2.3],
    [16,4.4,5.1,2.8],[13,4.45,5.8,3.1,0,gilt],[11,4.5,5.65,3,0,gilt],
    [9,4.5,4.9,2.6],[6,4.5,4.65,2.3]], [...edge,...edge.slice(1,-1).reverse().map(([x,y,c]) => [-x,y,c])])
  // Chased fan at the heel of the handle, framed by two vermeil reeds.
  const fan = grid(8, 2, (i, j) => {
    const u = (i - 4) * .25, x = u * [1.6, 4, 4.6][j], z = [90, 107, 116][j] - 5 * u * u
    return [[x * .001, .00627 - .00047 * u * u + .0002 * (i % 2), z * .001], i % 2 ? gilt : 0xa66a34]
  })
  const round = [[0,1,shine],[.83,.65,silver],[1,0,shade],[.78,-.75,silver],
    [0,-1,silver],[-.78,-.75,silver],[-1,0,shade],[-.83,.65,shine]]
  const fork = [handle, fan, forge([[7,4.5,4.6,2.2],[-5,5,3.9,1.95],[-15,5.6,5.1,1.6],
    [-24,5.2,9.8,1.5],[-32,4.1,12.2,1.35],[-43,2.4,12.35,1.2]], round)]
  for (const i of [-1.5,-.5,.5,1.5]) {
    const tip = abs(i) > 1 ? -102 : -105
    fork.push(forge([[-40,2.9,2.75,1,i*6.1],[-47,1.85,1.95,1.08,i*6.3],
      [-62,1.05,1.6,1.05,i*6.4],[-81,2.7,1.42,.92,i*6.3],
      [tip+5,6.8,1,.71,i*6.1],[tip,8.4,.43,.36,i*6]], round))
  }
  const blade = forge([[7,4.3,4.4,1.93],[0,3.8,5,1.72],[-7,3,9.5,1.55,-4.3],
    [-14,2.6,10.2,1.38,-5],[-54,1.35,10.4,1.35,-5],[-88,1.57,9.7,1.33,-4],
    [-102,2.1,7.7,1.19,-2.6],[-109,2.65,4.7,1,.1],[-112,2.8,1.7,.65,1]],
    [[-.8,.49,shine],[.65,1,silver],[.97,.84,shine],[1,0,shade],[.94,-.87,silver],
      [-.8,-.49,silver],[-1,0,shine]])
  return { fork:join(...fork), knife:join(handle, fan, blade), metal:finish(.29,.84) }
}

function place(kit, x, side, id) {
  const { part, china, glass, service } = kit
  const z = mid + side * .392
  chair(kit, x, side, id)
  const dish = part(`plate${id}`, 'table', 'Gilt holly china', 'ceramic', 'vessel', china, .56, plate(x, z, kit))
  if (id === 2 || id === 6) antipasti(kit, dish, x, z, id)
  else napkin(kit, dish, x, z, id)
  const gx = x + side * .222, gz = mid + side * .224
  // Keep the six paired wall courses (8:19 through 13:14) and the
  // break between 4 and 5. Only the solid knop and foot are wheel-cut.
  const ice = 0xe6fbff
  part(`goblet${id}`, 'table', 'Cut crystal goblet', 'glass', 'vessel', glass, .225,
    spun([[.042,0],[.044,.0025,ice],[.042,.0045],[.012,.009,ice,.0026],[.0043,.021],
      [.0037,.084],[.012,.098,ice,.0038],[.007,.106],[.027,.115],[.042,.127],
      [.0505,.146],[.052,.168,ice],[.0486,.195],[.041,.221,0xfff8e6],
      [.0393,.221,0xfff8e6],[.047,.195],[.0504,.168],[.0489,.1465],
      [.0405,.1285],[.026,.117],[.011,.113]], 0xb7dce6, 28).translate(gx, top, gz))
  const set = (model, offset) => model.clone().rotateY(side === 1 ? 0 : Math.PI).translate(x + side * offset, top, z)
  part(`fork${id}`, 'table', 'Gold dinner fork', 'metal', 'fitting', service.metal, .078, set(service.fork, -.198))
  part(`knife${id}`, 'table', 'Gold table knife', 'metal', 'fitting', service.metal, .091, set(service.knife, .196))
}

// Raisins, cherries, peel and chopped nuts embedded in a dark, porous crumb.
// Leave the top quarter of the roll for the icing and the holly.
function fruitCake() {
  const random = createRng(51225), fruit = [0x32141a,0x461827,0xae391c,0xe79139,0xffdb94]
  const bits = Array.from({length:32*6}, () => ({
    x:.25+.5*random(), y:.25+.5*random(), r:.095+.205*random(), lean:random()-.5,
    fruit:fruit[Math.floor(5*random()**1.6)],
  }))
  return swatch(512,128,(u,v) => {
    if (v >= .75) return [0xffffff, .984 + .026 * random()]
    const x = u*32, y = v*8
    const b = bits[Math.floor(y)*32+Math.floor(x)]
    const dx = x%1-b.x, dy = y%1-b.y+b.lean*dx
    const d = (dx*dx+.8*dy*dy)/(b.r*b.r)
    const grain = random()-.5
    if (d < 1.12 + .5*grain) return [b.fruit, 1.08+.24*grain+.7*dy-.31*d]
    const toast = sin(34*x+13*y)+cos(25*y-8*x)+sin(5*x+7*y)
    return [grain < -.44 ? 0x361312 : 0x894222, .92+.085*toast+.42*grain]
  })
}

function holly(a, y, berry) {
  const point = (i,j) => {
    const t = j/12, u = 1-abs(i-4)/2
    const width = (.013 + .009*(j%2)) * (.05 + sin(Math.PI*t))
    const vein = .017*t + .009*sin(t*4) - .32*width*abs(u) + .003*u
    return [.076*t,vein-(i>4 ? .0022*(1-abs(u)) : 0),width*u + .006*sin(3*t)]
  }
  const end = j => {
    const p = Array.from({length:8},(_,i) => point(i,j))
    return face(j ? p : p.reverse(),0x17452b,[1,2])
  }
  const blade = grid(8,12,(i,j) =>
    [point(i,j),i === 2 ? 0x759032 : i < 2 || i > 4 ? 0x104534 : 0x276138],true)
  const leaf = join(blade,end(0),end(12)).rotateY(a).translate(1,y+.141,mid)
  const garnish = [leaf]
  if (berry) {
    const x = 1+.014*cos(a), z = mid-.014*sin(a)
    garnish.push(bead([x,y+.158,z],[.014,.014,.014],0xd91b27,14),
      bead([x+.001,y+.171,z],[.003,.0014,.003],0x67231a,6))
  }
  const g = join(...garnish)
  g.attributes.uv.array.fill(.875)
  return g
}

function pudding(y) {
  const skins = [], caps = [], base = [1,y,mid], crown = [1,y+.143,mid]
  function profile(i) {
    const a = turn*i/120
    const drip = .042 * (.5+.5*sin(9*a+.86*cos(5*a)))**2 * (.79+.21*sin(4*a+.3))
    const edge = .071 + .005*sin(4*a) - drip
    const r = .119 + .006*drip/.042
    const grain = .0016*sin(27*a)+.001*cos(17*a)
    return [[.118,0],[.123+grain,.005],[.125+grain,.014],[r+grain,edge-.003],
      [r,edge],[r+.003,edge-.001],[r+.005,edge+.002],[r+.005,edge+.007],
      [.119+drip*.14,.084-drip*.48],[.11,.102],[.097,.118],[.079,.131],
      [.059,.138],[.035,.142],[.014,.143]].map(([radius,h],j) => {
        const d = radius + .0011*sin(7*a+j*.34)
        return [1+d*cos(a), y+h, mid-d*sin(a)]
      })
  }
  const tint = [0x90482c,0xc78560,0xffe2bd,0xf4ceab,0x843f28,0xd39969,0xffeacb,0xfff5dd,
    0xfff8e6,0xfff5e1,0xfff3db,0xfff6e5,0xfff8e3,0xfff3de,0xf3d7af]
  for (let i = 0; i < 6; i++) {
    const start = 20*i-10, rows = Array.from({length:21}, (_, j) => profile(start+j))
    const surface = grid(20,14,(u,v) => {
      const p = rows[u][v]
      return [p, tint[v], (start+u)/120, v < 5 ? .04+6*(p[1]-y) : .875]
    })
    const disc = (centre,j,color) => {
      const p = [centre,...rows.map(row => row[j])]
      return face(j ? p : p.reverse(),color,[0,2],p.map(() => [.875,.875]))
    }
    skins.push(join(surface,disc(base,0,0x572212),disc(crown,14,0xf3d7af),holly(turn*i/6,y,i%2)))
    const side = j => {
      const p = [base,...rows[j],crown], along = abs(rows[j][0][0]-1) > .07 ? 0 : 2
      if (j) p.reverse()
      return face(p,0xfff6e3,[along,1],p.map(q => [q[along]*1.3,.03+4.7*(q[1]-y)]))
    }
    caps.push([side(0),side(20)])
  }
  return sectors(skins,caps,[20,20,20,20,20,20],15)
}

// A poured Christmas pudding with an uneven icing edge, on a footed salver.
function centrepiece({ part, turned, bronze, red, gold, glaze, food, metal }) {
  const tray = part('salver', 'runner', 'Flared cake stand', 'metal', 'fitting', metal, 1.45,
    turned(1, top + .004, mid, gold, [[.092,0],[.095,.006],[.094,.01,0xffda8a],[.086,.014,bronze],
      [.082,.018],[.048,.026],[.032,.039],[.024,.06],[.028,.072,bronze],[.035,.076,0xffdb84],
      [.034,.081],[.026,.085,bronze],[.035,.102],[.062,.112],[.153,.121],[.161,.126,bronze],
      [.162,.13,0xffe09c],[.159,.133],[.162,.138],[.16,.143,0xffdc85],[.154,.144],[.149,.135]], 56))
  part('pudding', tray, 'Iced Christmas pudding', 'bread', 'carving', finish(.384,.015,{map:fruitCake()}),
    1.35, pudding(top+.139))
  for (const s of sides) {
    const x = 1 + s * .682
    const vase = part(`bowl${s}`, 'runner', 'Holly cachepot', 'ceramic', 'vessel', glaze, .76,
      turned(x, top + .004, mid, red, [[.066, 0], [.07, .014, gold], [.09, .039], [.109, .107], [.105, .112, gold], [.09, .11]], 18))
    const spray = []
    for (let i = 0; i < 33; i++) {
      const a = i * 2.4, r = .145 - .004 * i, h = .109 + .004 * i
      spray.push(grid(2, 6, (u, v) => {
        const t = v / 6, w = (u - 1) * (.034 + .007 * (v % 2)) * (.13 + sin(Math.PI * t))
        const d = .016 + r * t
        return [[x + d * cos(a) + w * sin(a), top + .106 + (h - .1) * t + .023 * sin(t * 3) - abs(w) * .38,
          mid + d * sin(a) - w * cos(a)], i < 14 ? u === 1 ? 0x588242 : 0x17482e : u === 1 ? 0xf34431 : red]
      }))
    }
    for (let i = 0; i < 9; i++) spray.push(bead([x + .021 * sin(i * 2.4), top + .245, mid + .021 * cos(i * 2.4)], [.009,.009,.009], gold))
    part(`poinsettia${s}`, vase, 'Scarlet poinsettia', 'fabric', 'festoon', food, .34, join(...spray))
  }
}

function chandelier({ part, turned, loose, metal, gold, bronze, glass, light }) {
  const rose = part('rose', 'ceiling', 'Pendant canopy', 'metal', 'fitting', metal, 2.6,
    turned(1, 3.569, mid, gold, [[.066, 0], [.077, .013], [.13, .03, bronze], [.218, .063], [.223, .081], [.208, .111]], 36))
  const cage = [turned(1, 2.193, mid, gold, [[.036, 0], [.048, .026], [.021, .046], [.019, 1.38]], 16)]
  const tiers = [[.985, .491, 2.823, 48], [.716, .354, 2.506, 36], [.396, .211, 2.227, 24]]
  // The rod and three pairs of braces bear the load. A single enclosing
  // box would flatten the entire table before a drop touched it.
  const bearings = [{ cylinder:[.683, .028], at:[1, 2.876, mid] }]
  const bulbs = []
  for (const [level, [rx, rz, y]] of tiers.entries()) {
    bearings.push({ box:[rx,.018,.018], at:[1,y,mid] }, { box:[.018,.018,rz], at:[1,y,mid] })
    const oval = Array.from({ length:49 }, (_, i) => [1 + rx * cos(i * turn / 48), y, mid - rz * sin(i * turn / 48)])
    cage.push(cord(oval, .019, gold, 64, 8))
    const count = 6 - 2 * level
    for (let i = 0; i < count; i++) {
      const a = turn * i / count, x = 1 + (rx - .079) * cos(a), z = mid - (rz - .072) * sin(a)
      cage.push(cord([[1 + rx * cos(a), y, mid - rz * sin(a)], [x, y, z]], .012, gold, 1, 7),
        turned(x, y-.01, z, bronze, [[.023,0], [.026,.026], [.022,.039,gold]], 12))
      bulbs.push([x, y+.082, z])
    }
    for (const s of sides) {
      cage.push(cord([[1, y, mid], [1 + s * rx, y, mid]], .013, bronze, 1, 7),
        cord([[1, y, mid], [1, y, mid + s * rz]], .013, bronze, 1, 7))
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = (i + .5) * turn / 4
    cage.push(cord([[1 + .12 * cos(a), 3.63, mid - .09 * sin(a)],
      [1 + .985 * cos(a), 2.823, mid - .491 * sin(a)]], .006, gold, 1))
  }
  const frame = part('chandelier', rose, 'Three-tier brass pendant', 'metal', 'fitting', metal, 12,
    compound(join(...cage), bearings))
  for (const [level, [rx, rz, y, n]] of tiers.entries()) {
    for (let arc = 0; arc < n; arc += 6) {
      const drops = []
      for (let i = arc; i < arc + 6; i++) {
        const a = i * turn / n
        const r = .026 + .021 * abs(sin(a)) - .003 * level
        const h = [.418,.357,.215][level] + .026 * cos(6 * a + level)
        const x = 1 + rx * cos(a), z = mid - rz * sin(a)
        drops.push(turned(x, y, z, i % 4 ? 0xdaf6ff : 0xffc677, [[.004, -h], [r, .06 - h, 0xffeed3],
          [r * .89, -.052], [r * .51, -.025, 0xf1ae51], [.012, -.013]], 6))
      }
      part(`prisms${level}-${arc}`, frame, 'Cascade of crystal drops', 'glass', 'vessel', glass, .88, loose(drops))
    }
  }
  for (const [i, at] of bulbs.entries()) {
    const bulb = turned(...at, 0xffdf97, [[.017, -.054], [.041, -.023], [.049, .023], [.037, .089], [.012, .109]], 12)
    part(`lamp${i}`, frame, 'Opal pendant light', 'glass', 'lamp', light, .13, bulb,
      [{ at, size:.15, color:0xffdc99, group:'suiteDinner' }])
  }
}

export function supper(kit) {
  table(kit)
  let index = 0
  const setting = { ...kit, service:silverware(), china:finish(.17,.09,{map:swatch(192,64,border)}),
    velvet:finish(.66,.034,{map:swatch(384,384,upholstery)}) }
  for (const s of [1,-1]) for (const x of [1.89, 1, .11]) place(setting, x, s, ++index)
  centrepiece(kit)
  chandelier(kit)
}
