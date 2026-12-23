import { bead, box, cord, face, finish, grid, join, swatch, turn } from './craft.js'
import { crystal, place, spun } from './salon-forms.js'
import { slab } from './table-stock.js'
import { champagne } from './champagne.js'
import { humidor } from './humidor.js'

const x = 2.27, z = 1.29, top = .42
const gilt = 0xffda84, copper = 0xac5a2a, ice = 0xe3ffff

function drinks(add, { brass }) {
  const clear = finish(.078, .052, { transparent: true, opacity: .055, depthWrite: false })
  const honey = finish(.16, .23)
  const blue = 0x65939e
  const put = place(add, x + .015, z + .52)
  const bottle = put('salon-decanter', 'vessel', 'Diamond cut decanter', 'salon-table', 1.72, clear,
    crystal([[.079, top, blue], [.092, .432], [.098, .451], [.09, .456, blue], [.09, .466], [.103, .475],
      [.105, .486, blue, .012], [.105, .519], [.105, .55, blue, .012], [.099, .582], [.095, .585, blue],
      [.103, .59], [.093, .601], [.045, .63, blue], [.03, .645], [.03, .66], [.038, .667],
      [.038, .679], [.021, .679], [.021, .643], [.034, .624], [.089, .59], [.08, .46]], ice, 48, 8))
  put('salon-brandy', 'vessel', 'Amber crystal liner', bottle, .61, honey,
    spun([[.079,.46],[.085,.556],[.085,.559,0xde8737],[.082,.558,0xffaf4f]], 0xad4714, 40))
  const lattice = []
  for (const direction of [-1, 1]) {
    for (let k = 0; k < 12; k++) {
      lattice.push(cord(Array.from({ length: 7 }, (_, j) => {
        const a = turn * (k + direction * j / 6) / 12
        return [.106 * Math.cos(a), .485 + .011 * j, .106 * Math.sin(a)]
      }), .0016, gilt, 6, 5))
    }
    const y = .518 + direction * .033
    lattice.push(cord(Array.from({ length: 49 }, (_, j) => [.106 * Math.cos(turn * j / 48), y,
      .106 * Math.sin(turn * j / 48)]), .0024, gilt, 48, 6))
  }
  put('salon-trellis', 'fitting', 'Filigree bottle jacket', bottle, .047, brass, join(...lattice))
  const collar = put('salon-collar', 'fitting', 'Decanter collar', bottle, .063, brass,
    spun([[.032, .643], [.035, .647], [.031, .651], [.031, .662], [.035, .664]], gilt))
  // Star-cut foot under a domed stopper with a bevelled, polished table.
  put('salon-stopper', 'vessel', 'Prism stopper', [collar, bottle], .18, clear,
    crystal([[.019,.654],[.019,.679],[.032,.68,blue],[.037,.684],[.035,.688,blue],
      [.047,.695,ice,.007],[.057,.704,blue,.008],[.061,.713,ice,.004],[.06,.72],
      [.056,.73],[.048,.739],[.037,.746],[.03,.75,blue],[.026,.751]], ice, 32, 4))
  for (let i = 0; i < 2; i++) {
    const glass = place(add, x + (i ? -.133 : -.275), z + (i ? .674 : .448), .26)
    const tumbler = glass(`salon-rocks-${i}`, 'vessel', 'Fluted rocks glass', 'salon-table', .33, clear,
      crystal([[.045,top,blue],[.05,.422],[.052,.426],[.052,.433],[.05,.44,blue],
        [.053,.445],[.053,.455,blue,.003],[.055,.513,ice,.003],[.056,.53],[.056,.538],
        [.055,.54,ice],[.052,.54],[.051,.538],[.047,.452],[.046,.448]], ice, 48, 8))
    glass(`salon-lip-${i}`, 'fitting', 'Gilded lip', tumbler, .009, brass,
      cord(Array.from({ length: 49 }, (_, j) => [.056 * Math.cos(turn * j / 48), .535,
        .056 * Math.sin(turn * j / 48)]), .00145, gilt, 48, 6))
    if (i) glass('salon-nightcap', 'vessel', 'Amber crystal inset', tumbler, .069, honey,
      spun([[.046,.448],[.047,.474],[.047,.477,0xffaf4f],[.045,.476,0xf59731]], 0xc55c1d, 40))
    else glass('salon-ice', 'vessel', 'Last ice cube', tumbler, .023, clear,
      box([0, .468, 0], [.04, .04, .04], ice))
  }
}

// Page signatures share a closed fore-edge, set back from both boards.
// A separate row at every fold catches the light between the paper leaves.
function folio(width, length, h, color) {
  const w = width/2, d = length/2, count = h > .04 ? 10 : 7
  const details = []
  const corners = [[-1,-1],[1,-1],[1,1],[-1,1]]
  const page = (i,j) => {
    const t = j / (2*count), [sx,sz] = corners[i%4]
    const inset = .006 + .002*Math.sin(t*Math.PI) + (j%2 ? 0 : .0009)
    return [sx*(w-inset),.004+(h-.008)*t,sz*(d-.002-inset)]
  }
  for (let i = 0; i < 4; i++) {
    details.push(grid(1, 2*count, (u,j) => [page(i+1-u,j),j%2 ? 0xffe7b0 : 0xc89668]))
  }
  for (const j of [0,2*count]) {
    const p = [0,1,2,3].map(i => page(i,j))
    details.push(face(j ? p.reverse() : p,0xd4aa75,[0,2]))
  }

  // Rounded case binding with raised cords flanked by gold tooling.
  const bands = [[-d,0,color]]
  for (const f of [-.423,-.332,.332,.423]) {
    const z = f*length
    bands.push([z-.008,0,color],[z-.007,0,gilt],[z-.005,0,gilt],[z-.004,0,color],
      [z,.002,color],[z+.004,0,color],[z+.005,0,gilt],[z+.007,0,gilt],[z+.008,0,color])
  }
  bands.push([d,0,color])
  const spine = (i,j) => {
    const a = Math.PI*i/10, [z,r] = bands[j]
    return [-w+.012-(.012+r)*Math.sin(a),h*(.5+.5*Math.cos(a)),z]
  }
  details.push(grid(10,bands.length-1,(i,j) => [spine(i,j),bands[j][2]]))
  for (const j of [0,bands.length-1]) {
    const p = Array.from({length:11},(_,i) => spine(i,j))
    details.push(face(j ? p : p.reverse(),color))
  }
  details.push(box([.006,.002,0],[width-.012,.004,length],color),
    box([.006,h-.0023,0],[width-.012,.0034,length],color))
  for (const sign of [-1,1]) {
    for (const inset of [.019,.025]) {
      const line = inset < .02 ? .0028 : .0013
      details.push(box([.006,h-.0006,sign*(d-inset)],[width-.012-2*inset,.0008,line],gilt),
        box([.006+sign*(w-.006-inset),h-.0006,0],[line,.0008,length-2*inset],gilt))
    }
    for (const s of [-1,1]) {
      const x = .006+sign*(w-.031), z = s*(d-.025)
      details.push(box([0,0,0],[.014,.001,.014],gilt).rotateY(Math.PI/4).translate(x,h-.0006,z),
        box([0,0,0],[.008,.001,.008],color).rotateY(Math.PI/4).translate(x,h-.0005,z))
    }
  }
  return join(...details)
}

function books(add, { brass }) {
  const buckram = finish(.71,.035,{map:swatch(384,384,(u,v) => {
    const warp = Math.sin(turn*97*u+.42*Math.sin(v*61)), weft = Math.cos(turn*112*v)
    return [0xffffff,.925+.065*warp+.058*weft+.075*warp*weft]
  })})
  let parent = 'salon-table', y = top
  for (const [i, angle, width, length, h, color] of [
    [0, .06, .375, .48, .049, 0x853432], [1, -.137, .306, .411, .035, 0x205451],
  ]) {
    const put = place(add, x, z - .61, angle)
    parent = put(`salon-folio-${i}`, 'paper', 'Clothbound art folio', parent, 1.8, buckram,
      folio(width,length,h,color).translate(0,y,0))
    y += h
  }
  const put = place(add, x, z - .61)
  const dish = put('salon-bonbon', 'fitting', 'Scalloped bonbon dish', parent, .38, brass,
    spun([[.056, y], [.06, y + .012], [.098, y + .031, copper], [.122, y + .063],
      [.117, y + .063], [.097, y + .037], [.068, y + .022]], gilt, 40))
  for (let i = 0; i < 6; i++) {
    if (i === 2) continue // unwrapped on the table
    const a = turn * i / 6
    const truffle = place(add, x + .058 * Math.cos(a), z - .61 + .058 * Math.sin(a), a + .22)
    truffle(`salon-foil-${i}`, 'paper', 'Foil wrapped gianduiotto', dish, .016, brass,
      join(bead([0, y + .046, 0], [.025, .022, .022], i % 2 ? 0xd83237 : gilt, 9),
        box([0, y + .064, 0], [.007, .016, .012], 0xfff1bf)))
  }
}

export function cocktailBar(add, materials) {
  const { wood, brass } = materials, supports = []
  for (const sign of [-1, 1]) {
    const put = place(add, x, z + sign * .497)
    const foot = put(`salon-foot${sign}`, 'fitting', 'Brass pedestal shoe', 'slab', 4.1, brass,
      spun([[.222, 0], [.24, .018], [.24, .037], [.211, .046], [.181, .058]], gilt, 32))
    const flutes = [spun([[.18, .058], [.16, .10], [.131, .18], [.13, .222], [.172, .346]], 0xb4663a, 32)]
    for (let i = 0; i < 26; i++) flutes.push(spun([[.021, .06], [.015, .098], [.013, .192],
      [.015, .234], [.021, .345]], 0xdd8b51, 7).translate(.135, 0, 0).rotateY(turn * i / 26))
    const post = put(`salon-post${sign}`, 'board', 'Reeded walnut base', foot, 5.8, wood, join(...flutes))
    supports.push(put(`salon-bearing${sign}`, 'fitting', 'Polished load plate', post, 1.3, brass,
      spun([[.177, .344], [.18, .35], [.231, .367, copper], [.237, .378], [.234, top - .033]], gilt, 32)))
  }
  const glass = finish(.091, .015, { transparent: true, opacity: .112, depthWrite: false })
  place(add, x, z)('salon-table', 'glazing', 'Smoke glass cocktail table', supports, 33, glass, slab(true, 0, top, 0))
  drinks(add, materials)
  books(add, materials)
  champagne(add, materials)
  humidor(add, materials)
}
