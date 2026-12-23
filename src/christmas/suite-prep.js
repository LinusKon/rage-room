import { bead, box, cord, face, finish, fracture, grid, join, swatch, turn } from './craft.js'

const { cos, sin } = Math

// The cut end exposes the folded marzipan core, candied peel and currants.
// A narrow strip of crust is still visible below the dusting of icing sugar.
function stollen(x, y, z, length, seed) {
  const n = 32, crumb = 0xf3bc74, sugar = 0xfff8e5
  const point = (i, t) => {
    const a = turn * i / n, c = cos(a), s = sin(a)
    const u = .093 * c * (1 + .026*sin(a*7))
    const h = s < 0 ? Math.max(0, .034+.049*s) : .034+.071*s*(1+.126*cos(a*5+t*.43))
    return [x + t*length, y+h, z+u]
  }
  function section(t, right) {
    const p = Array.from({ length:n }, (_, i) => point(i,t)), px = x + length*t
    const faceParts = [face(right ? p.reverse() : p, crumb, [2,1]),
      bead([px,y+.046,z+.012],[.002,.024,.028],0xffe8a9,12)]
    for (let i = 0; i < 18; i++) {
      const a = i*2.4 + seed + t
      const offset = .054 + .022*sin(i*7+seed)
      faceParts.push(bead([px,y+.044+(.03+.006*cos(3*i))*sin(a),z+offset*cos(a)],[.0022,.004+.002*sin(i),.0065],
        [0x612431,0xce391e,0x4b1b21,0x8c9e35,0xe16c22][i % 5],6))
    }
    return join(...faceParts)
  }
  // Only the two outer faces are visible until the loaf comes apart.
  const breaks = length > .1 ? [0,.17,.39,.55,.81,1] : [0,1], skins = [], caps = []
  for (let k = 1; k < breaks.length; k++) {
    const a = breaks[k-1], b = breaks[k]
    const crust = grid(n, 3, (i, j) => {
      const t = a + (b-a)*j/3, baked = 0xab5226 + 0x110600 * (i % 3)
      return [point(i, t), i > 1+sin(t*5) && i < 15+cos(t*5) ? sugar : baked]
    }, true)
    const skin = [crust], inside = []
    const left = a ? inside : skin, right = b < 1 ? inside : skin
    left.push(section(a, false))
    right.push(section(b, true))
    skins.push(join(...skin))
    caps.push(inside)
  }
  return skins.length === 1 ? skins[0] : fracture(skins, caps)
}

function bakery({ part, turned, food, cloth, timber, metal, gold, cream, red, ink }, table) {
  const board = part('board', table, 'Maple carving board', 'wood', 'board', timber, 3.6,
    turned(.079,.96,6.61,0xfff1c9,[[.422,0],[.433,.006],[.433,.036],[.423,.043]],36,.484,.18))
  part('stollen', board, 'Marzipan Christmas loaf', 'bread', 'carving', food, .91, stollen(-.259,1.003,6.583,.309,0))
  for (let i = 0; i < 3; i++) part(`slice${i}`, board, 'Stollen slice', 'bread', 'carving', food, .09,
    stollen(0,0,0,.043,i+1).rotateY(.034+i*.135).translate(.079+i*.074,1.003,6.584+.019*i))
  const pins = []
  for (let i = 0; i < 3; i++) pins.push(bead([.269+.044*i,1.025,6.746],[.005,.002,.005],gold))
  part('bread-knife', board, 'Silver bread knife', 'metal', 'fitting', metal, .21,
    join(box([.074,1.011,6.746],[.288,.003,.035],cream),box([.304,1.014,6.746],[.172,.022,.027],ink),...pins))
  // The folded tea towel lies on the stone and bends over the courtyard side.
  const folds = [[.257,.963],[.179,.963],[.074,.963],[0,.963],[-.013,.956],[-.017,.917],[-.019,.828],
    [-.024,.701],[-.026,.671],[-.025,.659],[-.024,.652],[-.023,.619]]
  part('towel', table, 'Striped linen towel', 'fabric', 'fabric', cloth, .224,
    grid(26, folds.length-1, (i,j) => {
      const [u,h] = folds[j], flute = .008*(1+sin(i*1.18))
      return [[-1.475+u-(j>=4?flute:0), h+(j<4?flute:0), 6.49+i*.014],
        i%7 === 1 || j===8 || j===9 ? red : cream]
    }))
}

function fruit({ part, turned, food, red, cream, gold, glaze, loose }, table) {
  const bowl = part('fruit-dish', table, 'Hand painted fruit bowl', 'ceramic', 'vessel', glaze, 1.27,
    turned(-.862,.96,6.61,cream,[[.092,0],[.094,.021,red],[.112,.039],[.171,.081,red],
      [.192,.123,red],[.193,.13,gold],[.182,.13,gold],[.16,.087],[.101,.05],[.075,.035]],36))
  const crop = []
  for (let i = 0; i < 11; i++) {
    const h = i < 7 ? 1.058 : 1.135, r = i === 6 ? 0 : i < 6 ? .098 : .071
    const a = i < 7 ? turn*i/6 : turn*i/4+.2
    const x = -.862 + r*cos(a), z = 6.61 + r*sin(a)
    crop.push(join(bead([x,h,z],[.049,.046,.049],i%3 ? 0xff8d1b : 0xe75615,12),
      bead([x,h+.046,z],[.009,.004,.01],0x486226),
      bead([.02,0,0],[.028,.003,.012],0x276638).rotateZ(.43).rotateY(a).translate(x,h+.045,z)))
  }
  part('mandarins', bowl, 'Christmas mandarins', 'bread', 'produce', food, 1.29, loose(crop))
}

function coffee({ part, turned, metal, glaze, bronze, gold, ink, cream, red }) {
  const moka = part('moka', 'coffee-counter', 'Octagonal espresso pot', 'metal', 'fitting', metal, 1.13,
    join(turned(-.655,.94,8.31,cream,[[.084,0],[.089,.008],[.065,.107],[.06,.111,bronze],[.06,.124,ink],
      [.062,.129],[.079,.248],[.08,.254,gold],[.026,.277],[.014,.278,ink],[.019,.314,ink]],8),
      cord([[-.72,1.164,8.31],[-.78,1.172,8.31],[-.8,1.143,8.31],[-.774,1.034,8.31]],.015,ink,14),
      cord([[-.59,1.138,8.31],[-.561,1.187,8.31]],.018,cream,2)))
  part('moka-valve', moka, 'Brass steam valve', 'metal', 'fitting', metal, .03,
    bead([-.655,1.015,8.239],[.011,.011,.012],gold))
  // Tile one scallop over the long outer course. The returns, inside
  // glaze, handle and freshly broken faces retain their own tinted clay.
  const painted=finish(.17,.08,{map:swatch(128,256,(u,v)=>{
    if(v<.05||v>.85)return [0xffffff,1]
    const x=Math.abs(u-.5),arch=.55+.19*(1-4*x*x)
    const star=Math.sqrt(x/.25)+Math.sqrt(Math.abs(v-.47)/.136)<1
    const gilt=star||Math.abs(arch-v)<.008||Math.abs(v-.247)<.01||Math.abs(v-.784)<.007
    return [gilt?gold:red,gilt?1:.82+.18*Math.cos(u*turn)]
  })})
  for (let i=0; i<2; i++) {
    const x = -.398 + .194*i, z = 8.191 + i*.11
    const saucer = part(`saucer${i}`, 'coffee-counter', 'Espresso saucer', 'ceramic', 'vessel', glaze, .24,
      turned(x,.94,z,cream,[[.054,0],[.081,.011,red],[.082,.015,gold],[.074,.013],[.049,.009]],36))
    const n=32, cup=join(turned(x,.949,z,0xffffff,[[.027,0,gold],[.033,.005],[.045,.066],[.045,.074,gold],
      [.041,.074,cream],[.039,.067,cream],[.029,.018,cream],[.022,.01,cream]],n),
      cord([[x+.041,1.009,z],[x+.061,1.014,z],[x+.065,.991,z],[x+.033,.97,z]],.0054,red,14,9))
    const uv=cup.attributes.uv
    for(let j=0;j<uv.count;j++){
      const row=Math.floor(j/(n+1))
      uv.setXY(j,uv.getX(j)*8,row===0?.025:row===1?.07:row===2?.83:.96)
    }
    part(`demi${i}`, saucer, 'Porcelain demitasse', 'ceramic', 'vessel', painted, .14, cup)
  }
}

export function prep(kit, table) {
  bakery(kit, table)
  fruit(kit, table)
  coffee(kit)
  const { part, turned, glaze, gold, cream, ink, red } = kit
  for (let i = 0; i < 3; i++) {
    const x = 2.151 + .284*i, h = .16 + .048*i
    const jar = part(`jar${i}`, 'cook-counter', 'Striped spice jar', 'ceramic', 'vessel', glaze, 1.05,
      turned(x,.94,8.365,i%2 ? ink : red,[[.089,0],[.099,.014],[.099,.03,gold],[.098,.036],[.098,h-.053],
        [.098,h-.045,cream],[.098,h-.033,cream],[.098,h-.028],[.098,h-.018],[.082,h]],24))
    part(`cap${i}`, jar, 'Porcelain lid', 'ceramic', 'vessel', glaze, .18,
      turned(x,.94+h,8.365,cream,[[.086,0],[.092,.009,gold],[.08,.02],[.02,.029],[.013,.039,gold],[.02,.058,gold]],18))
  }
}
