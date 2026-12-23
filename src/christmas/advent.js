import {bead,box,cord,face,finish,grid,join,turn} from './craft.js';

// Raised numerals in bent gilt wire. The flat base is over the breakfast bar;
// the cabinet, open cubbies and drawer shells are built in the same frame, mm.
const digits=[
  [[0,0],[.69,.25],[.79,1],[.65,1.65],[0,2],[-.65,1.65],[-.79,1],[-.69,.25],[0,0]],
  [[-.58,1.52],[0,2],[0,1.46],[0,0]],
  [[-.7,1.5],[-.46,1.91],[.12,2],[.67,1.69],[.59,1.08],[.05,.69],[-.63,.12],[-.55,.01],[.69,0]],
  [[-.62,1.79],[-.17,2],[.54,1.86],[.6,1.36],[.02,1.08],[.58,.91],[.69,.45],[.37,.06],[-.34,.04],[-.73,.29]],
  [[.29,0],[.29,1.2],[.24,2],[-.17,1.52],[-.76,.68],[-.53,.55],[.78,.55]],
  [[.58,2],[-.32,2],[-.56,1.85],[-.66,1.08],[.06,1.23],[.63,.98],[.66,.38],[.19,.03],[-.4,.07],[-.72,.31]],
  [[.54,1.83],[.04,2],[-.59,1.52],[-.73,.6],[-.43,.1],[.18,.02],[.65,.4],[.56,.93],[.14,1.18],[-.42,1.08],[-.72,.73]],
  [[-.7,1.92],[-.38,2],[.68,1.98],[.26,1.34],[-.31,0]],
  [[0,1.02],[.58,1.39],[.54,1.82],[0,2],[-.56,1.82],[-.55,1.36],[0,1.02],[.66,.7],[.56,.19],[0,0],[-.56,.17],[-.66,.7],[0,1.02]],
  [[-.51,.15],[0,0],[.61,.58],[.7,1.43],[.36,1.93],[-.16,2],[-.61,1.7],[-.61,1.16],[-.26,.87],[.37,.91],[.65,1.29]],
];
const red=0xac1628,pine=0x18594b,cream=0xffeac1,gold=0xe7ae57,oak=0xbd7537,dark=0x471e16;
function snowStar(x,y,z,r,color){
  return face(Array.from({length:16},(_,i)=>{
    const a=i*turn/16,t=r*(i%2?.31:i%4?.69:1);
    return [x+t*Math.cos(a),y+t*Math.sin(a),z];
  }),color);
}
function drawer(number,shade){
  const ink=shade===cream?red:cream;
  const panel=[box([0,0,69],[90,82,7],shade),bead([0,-24,74],[5,5,3],gold,10),
    bead([0,-24,80],[7,7,5.2],gold,12)];
  for(const side of [-1,1]){
    panel.push(box([side*42,0,72.8],[1.3,76,.8],gold),box([0,side*38,72.8],[84,1.3,.8],gold));
    panel.push(snowStar(side*32,-.3,73,6.4,ink));
  }
  const text=String(number);
  for(const [i,digit] of [...text].entries()){
    const size=text.length===1?15:13;
    const x=(i-.5*(text.length-1))*24;
    const points=digits[digit].map(([u,v])=>[x+u*size,9+(v-1)*size,73.6]);
    panel.push(cord(points,1.92,ink,points.length*3,6));
  }
  const base=[box([0,-36,39],[84,4,54],oak),box([0,-8,14],[84,54,4],oak)];
  for(const side of [-1,1])base.push(box([side*40,-8,40],[4,52,52],oak));
  return [join(...panel),join(...base)];
}
function gable(){
  const facade=[face([[-300,182,64],[300,182,64],[0,336,64]],pine),
    face([[-300,182,9],[0,336,9],[300,182,9]],dark),
    box([180,266,32],[48,90,43],red),box([180,315,32],[61,12,50],cream),
    box([0,183,35],[612,11,74],gold)];
  const pitch=Math.atan2(154,300);
  for(const side of [-1,1]){
    facade.push(box([0,0,0],[368,21,92],red).rotateZ(-side*pitch).translate(side*156,259,37));
    facade.push(box([0,0,0],[367,9,96],cream).rotateZ(-side*pitch).translate(side*156,273,37));
    for(let i=0;i<9;i++){
      const u=side*(20+36*i),y=350-Math.abs(u)*154/300;
      facade.push(bead([u,y,84],[21,7+5*Math.cos(.6+i*2.48)**2,2],cream,10));
    }
    for(let i=0;i<3;i++){
      const x=side*(87+43*i),h=71-19*i;
      facade.push(box([x,199,66],[4,18,3],gold));
      for(let j=0;j<3;j++){
        const y=200+h*(.24*j),r=(.27-.049*j)*h;
        facade.push(face([[x-r,y,67+j],[x+r,y,67+j],[x,y+h*.55,67+j]],cream));
      }
    }
    facade.push(snowStar(side*54,272,67,9,gold),snowStar(side*138,233,67,7,gold));
  }
  // Clock in the attic: ring, dial, hour studs and two hands.
  facade.push(bead([0,252,66],[46,46,4],gold,36),bead([0,252,70],[40,40,4],cream,36));
  for(let i=0;i<12;i++)facade.push(bead([33*Math.cos(i*turn/12),252+33*Math.sin(i*turn/12),74],[2,2,1.2],red));
  facade.push(cord([[-21,273,76],[0,252,76],[19,259,76]],2.25,dark,6,6),bead([0,252,77],[4,4,2],red));
  return join(...facade);
}

export function advent(add){
  const paint=finish(.55,.09),metal=finish(.28,.6);
  function place(key,type,label,parent,mass,skins,x=0,y=0,z=0){
    for(const g of skins)g.translate(x,y,z).scale(.001,.001,.001).rotateY(-Math.PI/2).translate(2.2,1.463,5.832);
    const brass=type==='anchor';
    add({key:'advent-'+key,type,label,parent,kind:brass?'metal':'wood',mass,
      geometry:join(...skins),cuts:skins.length>1?skins:undefined,material:brass?metal:paint});
  }
  for(const i of [-1,1])place(`hook${i}`,'anchor','Calendar hook',9019,.031,[
    join(box([0,0,1],[20,45,6],gold),bead([0,14,6],[4,4,3],dark),box([0,-13,10],[17,6,14],gold)),
  ],i*207,182);
  const rails=[];
  for(let i=0;i<6;i++){
    const x=(i-2.5)*97;
    const row=[box([x,0,6],[97,349,9],dark),box([x-48.5,0,38],[6,352,62],oak)];
    for(let j=-2;j<=2;j++)row.push(box([x,j*89,39],[91,6,65],j===-2?red:oak));
    if(i===5)row.push(box([291,0,38],[6,352,62],oak));
    rails.push(join(...row));
  }
  place('case','calendar','Advent calendar',['advent-hook-1','advent-hook1'],2.13,rails);
  place('roof','gable','Snowy clock tower','advent-case',.47,[gable()]);
  const dates=[3,19,8,14,5,22,17,6,24,11,16,1,12,21,4,18,2,10,23,9,15,7,20,13];
  const paints=[red,pine,cream,red,cream,pine,cream,red,pine,cream,pine,red,pine,cream,red,pine,red,cream,red,pine,cream,red,cream,pine];
  for(const [i,n] of dates.entries()){
    const gap=n===18?20:n===6?8:n===9?5:0;
    place(`day${n}`,'drawer',`Advent drawer ${n}`,'advent-case',.074,drawer(n,paints[i]),
      (i%6-2.5)*97,(1.5-Math.floor(i/6))*89,gap);
  }
}
