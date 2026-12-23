import { bead, box, cord, finish, grid, join, swatch, turn } from './craft.js'
import { place, power, spun } from './salon-forms.js'

const {sin, cos, PI} = Math
const gold=0xffc15c, cream=0xffecd2, red=0x971832, ink=0x112928
const separate=cuts=>({geometry:join(...cuts),cuts})

// Coordinates follow the upholstered chair, not its axis-aligned hit box.
// The silk crosses the arm, falls almost to the marble, and unravels in
// three panels. The fringe stays attached to the lower hem of each panel.
function stole(put) {
  const print=swatch(128,128,(u,v)=>{
    const edge=Math.min(u,1-u), a=turn*(3*u+v),b=turn*(3*u-v)
    const bud=Math.sin(a)*Math.cos(b)+.18*Math.cos(a*3)
    const color=edge<.018||edge>.038&&edge<.054?gold:edge<.085?ink:bud>.21?0xffb755:bud<-.23?0xb02d30:cream
    return [color,.91+.077*Math.sin(u*turn*38)+.025*Math.sin(v*turn*57)]
  })
  const silk=finish(.47,.072,{map:print})
  const folds=[[-.332,.475],[-.408,.51],[-.454,.579],[-.5,.647],[-.543,.66],[-.594,.67],[-.64,.671],
    [-.688,.664],[-.724,.654],[-.75,.627],[-.765,.579],[-.774,.507],[-.772,.398],[-.78,.296],[-.79,.221],[-.81,.143]]
  function point(i,j){
    const [x,y]=folds[j],u=i/30,v=j/(folds.length-1),z=.014+.326*u-.019*v+.018*sin(5*u+3*v)
    const fold=.5+.5*cos(32*u+3*v+sin(14*u-v))
    return [x-.022*fold*v*v,y+.015*fold+.056*(1-u)**1.7+.025*v*sin(u*5),z]
  }
  const strips=[]
  for(let s=0;s<3;s++){
    const panel=grid(10,folds.length-1,(i,j)=>[point(10*s+i,j),0xffffff,(10*s+i)/30,j/6])
    const hem=[]
    for(let i=0;i<10;i++){
      const [x,y,z]=point(s*10+i,folds.length-1)
      hem.push(cord([[x,y,z],[x-.01,y-.027,z+.004],[x-.006,y-.063+.012*sin(i*3),z-.006]],.0026,i%2?gold:cream,4,4))
    }
    strips.push(join(panel,...hem))
  }
  put('party-shawl','fabric','Silk paisley stole','salon-chair-roll-1',.24,silk,separate(strips))
}

function purse(put, {brass}) {
  const leather=finish(.39,.041),body=[],y=.469
  const layer=(h,w,d)=>[h,w,d]
  const rows=[layer(0,.14,.05),layer(.013,.161,.065),layer(.091,.154,.061),layer(.159,.14,.048),layer(.168,.128,.036)]
  const center=g=>g.rotateY(-.26).translate(.087,y,.302)
  const edge=(u,j)=>{
    const a=u*turn,[h,w,d]=rows[j]
    return [power(cos(a),.38)*w,h,-power(sin(a),.49)*d]
  }
  body.push(grid(32,4,(i,j)=>[edge(i/32,j),j===4?0xc63540:red],true),
    box([0,.004,0],[.274,.008,.106],0x59141f),box([0,.16,0],[.249,.012,.077],0x52131d))
  for(const j of [1,4])body.push(cord(Array.from({length:33},(_,i)=>edge(i/32,j)),.0034,0xefaa63,32,5))
  for(const k of [-1,1])for(let i=-6;i<=6;i++){
    const points=[]
    for(let j=0;j<=16;j++){
      const v=j/16,x=.046*i+k*(v-.5)*.14
      if(Math.abs(x)>.142-.013*v)continue
      points.push([x,.015+.136*v,.066-.014*v-.006*v*v-.003*(x/.142)**4])
    }
    if(points.length>1)body.push(cord(points,.0018,0xdb4a48,points.length,4))
  }
  const bag=put('party-purse','fabric','Quilted evening bag','salon-chair-seat-0',.54,leather,center(join(...body)))
  const trim=[]
  for(const s of [-1,1]){
    const edge=s*.093
    trim.push(bead([edge,.162,.015],[.014,.014,.011],gold,10))
    for(let i=0;i<15;i++){
      const a=i*PI/14,x=.093*cos(a)*s,h=.169+.113*sin(a)
      trim.push(spun([[.004,-.009],[.0065,-.006],[.0065,.006],[.004,.009]],gold,6)
        .rotateZ(s*a).translate(x,h,s*.022))
    }
  }
  put('party-handles','fitting','Linked gold handles',bag,.136,brass,center(join(...trim)))
  put('party-clasp','fitting','Emerald clasp',bag,.068,brass,center(join(box([0,.111,.063],[.067,.036,.007],gold),
    bead([0,.111,.07],[.022,.014,.009],0x188f76,9))))
}

function shopping(add, palette, id, x, z, angle, scale, tint) {
  const put=place(add,x,z,angle),move=g=>g.scale(scale,scale,scale)
  const paper=palette.paper,key=`party-bag-${id}`
  const stock=[box([0,.004,0],[.424,.008,.188],tint)]
  const height=.373
  for(const s of [-1,1]){
    const front=grid(18,10,(i,j)=>{
      const u=i/18,v=j/10,fold=.009*v*sin(9*u+v)*sin(4*u)
      const y=height*v-.016*sin(PI*u)*v*v
      return [[.424*(u-.5),y,s*(.094+fold-.014*v)],j===9||j===1?gold:tint]
    })
    const side=grid(6,8,(i,j)=>[[s*(.212-.041*sin(PI*i/6)*j/8),height*j/8,(i/3-1)*(.094-.014*j/8)],i===3?0x7c422a:tint])
    const medallion=spun([[.066,-.003],[.068,.001],[.066,.004]],gold,28).rotateX(PI/2).translate(0,.188,s*.098)
    const star=Array.from({length:8},(_,k)=>bead([0,0,0],[.009,.027,.002],ink,7)
      .translate(0,.027,0).rotateZ(turn*k/8).translate(0,.188,s*.104))
    stock.push(join(front,medallion,...star),side)
  }
  const bag=put(key,'paper','Gift bag with folded gussets','slab',.178,paper,separate(stock.map(move)))
  for(const s of [-1,1]){
    const cordage=cord([[-.106,.325,s*.086],[-.114,.414,s*.102],[-.054,.495,s*.117],[.057,.497,s*.124],
      [.106,.415,s*.111],[.106,.325,s*.086]],.006,ink,24,6)
    put(`${key}-cord-${s}`,'fabric','Twisted rope handle',bag,.012,palette.velvet,move(cordage))
  }
  for(let k=0;k<3;k++){
    const taffeta=grid(18,8,(i,j)=>{
      const a=turn*i/18, v=j/8,fold=sin(6*a+1.6*k+v),r=.016+v*(.073+.031*fold)
      return [[.126*(k-1)+cos(a)*r,.288+v*(.148+.063*sin(2*a+3*k)+.032*fold+.04*(k%2)),
        .014*sin(5*k)-sin(a)*r*.66],i%3===1?0xf4c988:k===1?0xffebd5:cream]
    },true)
    put(`${key}-tissue-${k}`,'paper','Crumpled tissue',bag,.008,paper,move(taffeta))
  }
}

export function partyWear(add,palette) {
  const chair=place(add,-1.09,.706,1.064)
  stole(chair);purse(chair,palette)
  shopping(add,palette,0,-1.298,2.02,1.25,1.12,0x811937)
  shopping(add,palette,1,-.936,1.851,.79,.74,0xffd4a5)
}
