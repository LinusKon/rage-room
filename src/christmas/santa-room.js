import { bead, box, cord, face, finish, fracture, grid, join, swatch, turn } from './craft.js'
import { shade, spline, stroke } from './neighbour-sculpt.js'
import { crystal, place, spun } from './salon-forms.js'

const gold=0xf9bf5b, bronze=0x985227, pearl=0xffecd2, lacquer=0x213339, garnet=0x9d1539, spruce=0x0d6951
const {sin,cos,PI} = Math
const sides = [-1,1]
const socket = (at,group,size=.17) => ({at,group,size,color:0xffd697})

// Two skins meet exactly at a profile knot. Preserve the local UVs and
// ring vertices in both pieces, but expose the cross-section only on break.
function splitAt(rows,level,n,sample,upper,cutColor) {
  const last=rows.length-1
  const at=(i,j)=>sample(turn*(i/n-.5),spline(rows,j/last),i/n,j/last)
  const section=(lo,hi)=>grid(n,(hi-lo)*2,(i,j)=>at(i,lo+j*.5),true)
  const rim=Array.from({length:n},(_,i)=>at(i,level)[0])
  return fracture([section(0,level),join(section(level,last),...upper)],
    [[face(rim,cutColor,[0,2])],[face(rim.slice().reverse(),cutColor,[0,2])]])
}

function transform(shape,move) {
  move(shape.geometry)
  shape.cuts.forEach(move)
  return shape
}

// The mirror, its glass and the two vertical ranks of porcelain bulb holders
// are separate loads. Each bulb takes its own pool of light away when struck.
function vanity(add,m) {
  const put=place(add,8.63,-5.23,-PI/2)
  const legs=[]
  for (const s of sides) for (const v of [.066,.53]) {
    legs.push(put(`santa-leg-${legs.length}`,'board','Turned dressing table leg','slab',2.1,m.polish,
      spun([[.035,0,gold],[.044,.013,gold],[.04,.062,gold],[.026,.1],[.046,.5],[.055,.55,gold],
        [.065,.57],[.06,.604],[.046,.624,gold],[.047,.7]],lacquer,14).translate(s*.713,0,v)))
  }
  const frame=put('santa-case','board','Dressing table carcass',legs,15,m.polish,
    join(box([0,.716,.3],[1.57,.136,.601],lacquer),box([0,.65,.299],[1.59,.023,.614],gold)))
  for (let i=0;i<3;i++) {
    const x=(i-1)*.516
    const detail = [box([x,.717,.61],[.506,.112,.039],0x572338),bead([x,.717,.65],[.034,.025,.035],gold,10)]
    for (let k=-7;k<=7;k++) detail.push(box([x+k*.032,.717,.632],[.011,.094,.008],k%2?0xa75942:0x753842))
    put(`santa-drawer-${i}`,'board','Fluted rosewood drawer',frame,2.3,m.polish,join(...detail))
  }
  const top=put('santa-vanity','panel','Ivory dressing table top',frame,19,m.polish,
    join(box([0,.806,.313],[1.646,.056,.654],0xf5cfae),box([0,.789,.313],[1.651,.011,.659],gold)))
  const back=put('santa-mirror-back','board','Backstage mirror surround',top,13,m.polish,
    join(box([0,1.617,.002],[1.564,1.566,.082],lacquer),
      ...sides.flatMap(s=>[box([s*.772,1.617,.056],[.021,1.565,.051],gold),
        box([0,1.617+s*.769,.057],[1.56,.028,.05],gold),
        box([s*.602,1.617,.071],[.027,1.255,.051],gold),
        box([0,1.617+s*.617,.071],[1.215,.021,.051],gold)])))
  put('santa-mirror','glazing','Silvered dressing mirror',back,6,m.mirror,
    box([0,1.617,.068],[1.18,1.222,.044],0xffffff))
  const bulbs=[]
  for (const s of sides) for (let i=-2;i<=2;i++) bulbs.push([s*.692,1.617+i*.299])
  for (const s of sides) for (let i=-1;i<=1;i++) bulbs.push([i*.371,1.617+s*.692])
  bulbs.forEach(([x,y],i) => {
    const at=[x,y,.142]
    put(`santa-bulb-${i}`,'lamp','Vanity bulb',back,.088,m.lamp,
      join(bead(at,[.054,.054,.056],0xffe5b9,24),
        spun([[.047,.04],[.048,.046,gold],[.045,.052],[.034,.057],[.033,.078],
          [.035,.08,gold],[.035,.086,gold],[.026,.09],[.025,.109]],bronze,16).rotateX(PI/2).translate(x,y,0)),
      [socket(at,'santaMirror',.22)])
  })
  // Stage makeup: individually breakable flacons, rouge cakes, and the
  // fan of powder brushes in the tall one. All rest on the marble.
  for (let i=0;i<4;i++) {
    const h=[.247,.181,.109,.157][i], r=[.059,.051,.046,.052][i]
    const bottle=crystal([[r*.92,0],[r,.012],[r,h*.66],[r*.78,h*.78],[r*.32,h*.81],
      [r*.32,h*.89,gold],[r*.54,h*.9,gold],[r*.52,h,gold]],[0x4d978c,0xaa4152,0xdf8d49,0xa27c9a][i],12,3)
    const move=g=>g.translate([-.654,-.51,-.591,.363][i],.834,[.219,.265,.386,.227][i])
    put(`santa-flacon-${i}`,'vessel','Cologne flacon',top,.23,m.polish,transform(bottle,move))
  }
  const brushes=[spun([[.049,0],[.059,.13],[.055,.138,gold],[.051,.128],[.047,.019]],garnet,14)]
  for(let i=0;i<8;i++) {
    brushes.push(spun([[.005,0],[.007,.169],[.011,.193,gold],[.016,.205,gold],[.024,.223,0x774339],
      [.021,.258,0xa66552],[.008,.271,0xf4ceae]],lacquer,8).rotateZ(.244+.051*sin(i)).rotateY(i*2.4).translate(0,.016,0))
  }
  put('santa-brushes','vessel','Makeup brushes',top,.38,m.polish,join(...brushes).translate(.638,.834,.235))
  put('santa-powder','fitting','Open powder compact',top,.16,m.brass,
    join(spun([[.072,0],[.078,.01],[.077,.029],[.068,.029],[.067,.03,0xee8c7e]],gold,20),
      spun([[.073,0],[.077,.007],[.074,.014],[.067,.014,0xd7f3ed]],gold,20).rotateX(1.15).translate(0,.085,-.104)).translate(.491,.834,.46))
  put('santa-mug','vessel','Cold coffee',top,.44,m.polish,
    join(spun([[.043,0],[.051,.012],[.055,.064],[.057,.11,pearl],[.056,.121,garnet],
      [.05,.121,pearl],[.05,.097,pearl],[.049,.096,0x4b231c]],garnet,20),
      cord([[-.042,.031,0],[-.091,.044,0],[-.087,.092,0],[-.045,.099,0]],.009,pearl)).translate(-.23,.834,.49))
  // A spare pair of felt antlers on the foam wig block.
  const block=[cord([[-.087,.235,0],[-.098,.331,0],[0,.39,0],[.098,.331,0],[.087,.235,0]],.015,garnet,18)]
  for (const s of sides) {
    const fork = pts=>stroke(pts.map(([x,y,r])=>[s*x,y,0,r]),0xbe7546,7)
    block.push(fork([[.063,.372,.025],[.125,.441,.024],[.142,.506,.02],[.199,.582,.016],[.19,.619,.002]]),
      fork([[.113,.432,.021],[.076,.493,.014],[.085,.527,.002]]),
      fork([[.144,.51,.017],[.212,.525,.015],[.239,.553,.002]]),
      bead([s*.069,.376,.021],[.039,.04,.026],spruce),bead([s*.077,.378,.042],[.025,.025,.018],garnet))
  }
  const wig=splitAt([[0,0],[.116,0],[.126,.026],[.069,.065],[.06,.163],[.082,.21],
    [.097,.281],[.083,.339],[.049,.377],[0,.385]],4,24,(a,[r,y],u,v)=>
    [[r*sin(a),Math.max(y,0),1.17*r*cos(a)],y<.033?gold:0xe6b598,u,v],block,0xffebd2)
  put('santa-antlers','upholstery','Stand-in reindeer',top,.62,m.cloth,transform(wig,g=>g.translate(.037,.834,.319)))
}

// One enamel panel per flute. The gilt at the turned lip runs into the
// spine; the smaller inlaid rays follow the two sides of the stamped fold.
function enamel(u,v) {
  const x=Math.abs(u-.5)
  if(v<.14||v>.97)return [0x104645,1]
  if(v<.19)return [v<.151||v>.181 ? gold : bronze,1]
  const chevron=v-.52*x
  const inlay=x<.009 || (x<.32 && chevron>.246 && chevron<.57 && (chevron-.246)%.078<.007)
  if(inlay||v<.204||v>.226&&v<.233)return [gold,1]
  return [0x208165,1.1-.54*x-.34*v]
}

// Both sides of each radial cut use the same folded edge.
function firTier(y,r,n,tier) {
  const skins=[],caps=[],steps=12,N=n*steps
  const ring = (i,j) => {
    const a=i*turn/N+tier*.49, t=i/steps%1, spike=1-Math.abs(2*t-1)
    const fold=spike-.12*Math.cos(t*turn*3)
    const edge=r*(.74+.26*spike)
    const radius=[.022,edge,edge,r*(.45+.18*fold),.034][j]
    const level=[.14,-.081*spike,.018-.081*spike,.175+.048*fold,.41][j]
    return [radius*sin(a),y+level,radius*cos(a)]
  }
  const notch = (i,reverse)=>{
    const points=Array.from({length:5},(_,j)=>ring(i,reverse ? 4-j : j))
    const axis=Math.abs(points[1][0])>Math.abs(points[1][2])?0:2
    return face(points,0x7f572a,[axis,1])
  }
  for(let k=0;k<3;k++) {
    const lo=k*N/3, hi=(k+1)*N/3
    skins.push(grid(hi-lo,5,(i,j) => [ring(i+lo,j%5),0xffffff,(i+lo)/steps,[.02,.14,.19,.58,.97,.99][j]]))
    caps.push([notch(lo,false),notch(hi,true)])
  }
  return fracture(skins,caps)
}

function tree(add,m) {
  const put=place(add,8.08,-3.614,-PI/2)
  let parent = put('santa-planter','fitting','Champagne bucket tree stand','slab',8,m.brass,
    spun([[.211,0],[.238,.031],[.213,.078],[.26,.292,gold,.017],[.276,.312],[.272,.342],[.061,.37]],gold,32))
  for(let i=0;i<5;i++) {
    const y=.33+i*.345, r=.565-.081*i, n=15-i*2
    const stem=put(`santa-stem-${i}`,'board','Fir column',parent,1.17,m.polish,
      spun([[.053,y],[.054,y+.32],[.047,y+.351,gold]],bronze,10))
    const tier=put(`santa-tree-${i}`,'fitting','Pleated evergreen',stem,1.7,m.fir,firTier(y+.18,r,n,i))
    parent=stem
    const wire=[],beads=[],lights=[]
    for(let j=0;j<=2*n;j++) {
      const a=turn*(j+1)/(2*n)+i*.49
      const at=[(r-.035)*sin(a),y+.127-(j%2)*.083,(r-.035)*cos(a)]
      wire.push(at)
      if(j%2) {
        beads.push(bead(at,[.017,.023,.017],0xffdb93,14))
        lights.push(socket(at,'santaTree',.119))
      }
    }
    put(`santa-fairy-${i}`,'lamp','String of fairy lights',tier,.23,m.lamp,
      join(cord(wire,.003,0xa96832,wire.length*2,4),...beads),lights)
    for(let j=0;j<3;j++) {
      const a=turn*(Math.round(j*n/3)+.5)/n+i*.49
      const drop=crystal([[.01,-.154,gold],[.042,-.131],[.054,-.097],[.054,-.085,pearl],[.042,-.054],
        [.015,-.04,gold],[.013,-.021,gold],[.003,0,gold]],[garnet,gold,0x86c0cc][(j+i)%3],24,3)
      const move=g=>g.translate((r-.034)*sin(a),y+.137,(r-.034)*cos(a))
      put(`santa-drop-${i}-${j}`,'vessel','Foil bauble',tier,.079,m.polish,transform(drop,move))
    }
  }
  const crown=[spun([[.044,2.03],[.041,2.28],[.014,2.39]],gold,10)]
  for (let i=0;i<10;i++) crown.push(spun([[.061,0],[.042,.072],[.002,i%2?.102:.221]],gold,5)
    .rotateZ(turn*i/10).translate(0,2.354,0))
  const star=put('santa-topper','fitting','Pantomime star',parent,.46,m.brass,join(...crown))
  put('santa-star','lamp','Morning star',star,.12,m.lamp,bead([0,2.354,.061],[.06,.06,.052],pearl,14),
    [socket([0,2.354,.061],'santaTree',.29)])
}

function gifts(add,m) {
  const packages=[[7.4,-3.354,.42,.24,.4,-.32],[7.906,-3.166,.31,.314,.274,.13],
    [8.407,-3.166,.369,.226,.283,-.08],[7.63,-3.826,.268,.19,.27,.14],[8.536,-3.767,.232,.249,.3,-.14]]
  packages.forEach(([x,z,w,h,d,a],i)=>{
    const put=place(add,x,z,a), color=[garnet,0x488389,0xe4bc81,0xad3859,spruce][i%5]
    const paper=put(`santa-gift-${i}`,'paper','Wrapped prop present','slab',.79,m.paper,
      join(box([0,h/2,0],[w,h,d],color),box([0,h-.021,0],[w+.011,.043,d+.011],color)))
    const ribbon=[box([0,h*.5+.002,0],[.041,h+.003,d+.014],gold),box([0,h*.5+.002,0],[w+.014,h+.004,.041],gold)]
    for (let j=0;j<4;j++) {
      ribbon.push(grid(3,12,(k,l) => {
        const t=turn*l/12
        return [[.054*(1-cos(t)),h+.025*(1-cos(t))+.022*sin(t),.013*(k-1.5)],k===1?pearl:gold]
      }).rotateY(j*PI/2+.51))
    }
    put(`santa-bow-${i}`,'fabric','Satin bow',paper,.042,m.brass,join(...ribbon))
  })
}

function costumes(add,m) {
  const put=place(add,5.938,-5.873)
  const uprights=sides.map(s=>put(`santa-rack-${s}`,'fitting','Wardrobe stand','slab',5,m.brass,
    join(spun([[.087,.078],[.075,.145],[.028,.206],[.021,2.21],[.04,2.229],[.023,2.267]],gold,12),
      box([0,.079,0],[.06,.067,.511],bronze),...sides.map(t=>bead([0,.049,t*.213],[.039,.049,.048],lacquer)))
      .translate(s*1.147,0,0)))
  const rail=put('santa-rail','fitting','Costume rail',uprights,4.13,m.brass,
    spun([[.021,-1.18],[.021,1.18]],gold,10).rotateZ(PI/2).translate(0,2.18,0))
  const palette=[garnet,0x1e7361,0x571842,0xd01e32]
  for(let i=0;i<4;i++) {
    const x=(i-1.5)*.533, a=.55-.14*sin(i*2), hue=palette[i]
    const shift=g=>g.rotateY(a).translate(x,0,0)
    const hook=put(`santa-hanger-${i}`,'board','Cedar hanger',rail,.24,m.polish,shift(join(
      cord([[-.05,2.156,0],[-.047,2.205,0],[.003,2.212,0],[.031,2.172,0],[0,2.12,0],[0,2.013,0]],.007,gold),
      cord([[-.259,1.902,0],[0,2.026,0],[.259,1.902,0]],.025,bronze))))
    const bottom=.717+i%2*.186, jacket=[]
    for(const s of sides) {
      jacket.push(stroke([[s*.076,1.28,.045,.029],[s*.196,1.49,.037,.061],[s*.263,1.81,.021,.068],
        [s*.219,1.907,.008,.056]],hue,9),stroke([[s*.198,1.942,.039,.056],[s*.089,1.94,.098,.059],
        [0,1.805,.086,.024]],i===2?gold:pearl,7),
        stroke([[s*.084,1.292,.051,.052],[s*.131,1.368,.046,.068]],pearl,8),
        stroke([[s*.1,1.313,.051,.055],[s*.113,1.333,.05,.062]],gold,9))
    }
    for(let j=0;j<5;j++) jacket.push(bead([.041,1.73-.129*j,.082],[.018,.019,.021],gold))
    const costume=splitAt([[bottom,.243,.105],[bottom+.06,.236,.103],[bottom+.084,.231,.101],[1.169,.188,.071],
      [1.802,.218,.085],[1.911,.246,.077],[1.984,.119,.063],[2.004,.068,.048]],3,42,(angle,[y,w,d],u,v)=>{
        const fold=cos(angle*9+3*y)
        return [[w*sin(angle),y+.008*fold,(d+.022*fold)*cos(angle)],
          Math.abs(angle)<.146 || y<bottom+.061 ? pearl : shade(hue,0x270e28,.34+.29*fold),u,v]
      },jacket,0xc79a79)
    put(`santa-spare-${i}`,'fabric',['Choir robe','Elf tunic','Magician’s cape','Spare red suit'][i],hook,2,m.cloth,
      transform(costume,shift))
  }
  const trunk=put('santa-trunk','board','Touring trunk','slab',11,m.polish,
    join(box([0,.211,0],[1.041,.422,.489],0x60293a),box([0,.36,0],[1.058,.014,.502],gold),
      ...sides.map(s=>box([s*.364,.214,0],[.056,.428,.505],bronze)),box([0,.328,.25],[.101,.094,.038],gold)))
  for (const s of sides) put(`santa-hatbox-${s}`,'paper','Striped hatbox',trunk,.46,m.paper,
    spun([[.177,0],[.177,.142],[.186,.143,pearl],[.186,.186,pearl]],s===1?spruce:garnet).translate(s*.245,.428,0))
}

// Five minutes to midnight. The projecting hour markers and hands are
// separate from the dial so a strike can take the mechanism off the wall.
function clock(add,m) {
  const put=place(add,5.94,-2.93,PI)
  const casing=put('santa-clock-case','fitting','Stage clock frame','wall',3.9,m.brass,
    spun([[.385,0],[.408,.032],[.404,.065],[.382,.082],[.365,.075],[.357,.042]],gold,48)
      .rotateX(PI/2).translate(0,1.98,0))
  const marks=[]
  for(let i=0;i<60;i++){
    const hour=i%5===0
    marks.push(box([0,hour?.303:.323,.061],[hour?.016:.006,hour?.067:.023,.006],hour?gold:bronze).rotateZ(i*turn/60))
  }
  const dial=put('santa-clock','panel','Midnight dial',casing,1.3,m.polish,
    join(spun([[.364,.035],[.364,.059]],lacquer,48).rotateX(PI/2),...marks).translate(0,1.98,0))
  put('santa-hands','fitting','Clock hands',dial,.18,m.brass,join(
    box([0,.077,.073],[.026,.241,.012],gold).rotateZ(.044),
    box([0,.115,.087],[.021,.354,.012],pearl).rotateZ(.524),
    bead([0,0,.089],[.043,.043,.031],gold,14),bead([0,0,.114],[.024,.024,.02],garnet,12)
  ).translate(0,1.98,0))
}

export function greenRoom(add) {
  const m = {polish:finish(.29,.13),brass:finish(.25,.53),cloth:finish(.88),
    lamp:finish(.27,.07,{emissive:0xffba73,emissiveIntensity:1.48}),
    mirror:finish(.075,.97),fir:finish(.255,.52,{map:swatch(192,320,enamel)}),
    paper:finish(.49,.11,{map:swatch(128,128,(u,v)=>{
      const x=Math.abs(u*5%1-.5), y=Math.abs(v*5%1-.5)
      return [0xffffff,x*y<.014 && x+y<.38 ? .66 : 1]
    })})}
  vanity(add,m)
  tree(add,m)
  gifts(add,m)
  costumes(add,m)
  clock(add,m)
}
