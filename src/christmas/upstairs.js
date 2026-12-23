import * as T from 'three';
import {box,finish,join} from './craft.js';
import {frontDoor} from './threshold.js';
import {addressLantern} from './landing-sconce.js';
import {landingLight} from './landing-light.js';

const storey=2.88;
const west=-2.32,east=4.34,north=-6.20,south=8.75;
const sill=4.54,door=[5.12,6.10],wing=8.76,wingEnd=2.82;
const solidSpans=[[-6.251,-4.87],[-3.54,-2.21],[-.88,door[0]],[door[1],8.801]];

// The original landing was capped against a blank wall. Retain the two stair
// flights, concrete skin and handrail. Cut back the two returns above the slab
// only, so the lower entrance, mouldings and load-bearing corners stay put.
function openLanding({scenery,model}){
  const find=id=>{
    const mesh=scenery.find(m=>m.name==='S_Landing'+String(id).padStart(3,'0'));
    if(!mesh)throw Error(`Missing stair casting ${id}`);
    return mesh;
  };
  // The ivory pinstripe has the plain daylight hook, without a normal map.
  const cap=find(7),concrete=cap.material,light=landingLight(find(19).material.onBeforeCompile);
  // Only the upper flight and the contiguous ceiling/return receive this
  // practical. The hidden backing mounted on E retains its native material.
  const plaster=concrete.clone();
  Object.assign(plaster.defines,concrete.defines);
  light.wrap(plaster,undefined,concrete.onBeforeCompile);
  for(const id of [6,8,14,18,19,20,21,22,78,79,80,81,82])light.wrap(find(id).material,id===80?'rail':undefined);
  const limestone=find(60).material;
  for(const mesh of scenery)if(mesh.userData.bay===2&&mesh.name.startsWith('S_Landing')){
    const {material,geometry}=mesh;
    if(mesh.userData.role!=='masonryCore'){
      light.wrap(material,'step');
      material.color.setRGB(.435,.379,.32);
      continue;
    }
    // Continue the existing travertine map over the rest of the riser,
    // picking up at the v-coordinate of the lower edge of the nosing.
    mesh.material=limestone;
    const {max}=geometry.boundingBox,{position:p,uv}=geometry.attributes;
    const phase=(6.9-max.x)/.295*.381;
    for(let i=0;i<p.count;i++)
      uv.setXY(i,(p.getZ(i)-4.98)*.51+phase,.6-1.65*(max.x-p.getX(i)+p.getY(i)-max.y-.023));
  }
  const add=(name,g,material,role)=>{
    g.computeBoundingBox();
    const mesh=new T.Mesh(g,material);
    mesh.name=name;mesh.userData.role=role;mesh.renderOrder=1;
    mesh.receiveShadow=true;mesh.matrixAutoUpdate=false;
    model.add(mesh);scenery.push(mesh);
    return mesh;
  };
  function block(x,y,z,X,Y,Z,role='masonryCore',material=concrete){
    const g=new T.BoxGeometry(X-x,Y-y,Z-z).translate((x+X)/2,(y+Y)/2,(z+Z)/2);
    if(material===plaster){
      // Only the middle of the common limewash atlas is plaster. The coarse
      // aggregate in its margin used to look like an exposed concrete slab.
      const {position:p,uv}=g.attributes;
      for(let i=0;i<p.count;i++)uv.setXY(i,(p.getZ(i)-3.1)*.3,.32+(p.getY(i)-2.8)*.19);
    }
    return add('5B-cast',g,material,role);
  }
  function shorten(mesh,axis,side,edge){
    const g=mesh.geometry,{min,max}=g.boundingBox,anchor=side==='min'?max[axis]:min[axis];
    const s=(edge-anchor)/(g.boundingBox[side][axis]-anchor);
    const scale=new T.Vector3(1,1,1),shift=new T.Vector3();
    scale[axis]=s;shift[axis]=anchor*(1-s);
    g.scale(...scale);g.translate(...shift);
  }
  for(const id of [8,14,21,22]){
    const wall=find(id);
    const upper=add('5B-return',wall.geometry.clone(),wall.material,'masonryCore');
    // Do not rescale the pitch of the skirt and frames: moving the whole
    // casting puts their moulding above the dado and cuts across the stair.
    const g=upper.geometry,p=g.attributes.position,scale=(sill-4.397)/(sill-g.boundingBox.min.x);
    for(let i=0;i<p.count;i++){
      const x=p.getX(i);
      if(x<sill)p.setX(i,sill+(x-sill)*scale);
    }
    g.computeBoundingBox();g.computeBoundingSphere();
    shorten(wall,'x','max',4.397);
    shorten(wall,'y','max',2.84);
  }
  shorten(find(5),'y','max',2.84);
  const {min,max}=cap.geometry.boundingBox;
  if(Math.abs(min.y-storey)>.001||Math.abs(max.x-sill)>.001)throw Error('The upstairs landing has moved');
  cap.removeFromParent();scenery.splice(scenery.indexOf(cap),1);
  block(4.396,storey,3.14,sill,4.9,door[0],'masonryCore',plaster);
  block(4.396,storey,door[1],sill,4.9,6.20,'masonryCore',plaster);
  block(east,2.835,door[0],sill,storey,door[1],'slabCore',plaster);
  const stone=finish(.57,.03),alloy=finish(.29,.63);
  light.apply(stone);light.apply(alloy);
  const {casting,trim}=casing();
  for(const [g,m] of [[casting,stone],[trim,alloy]]){
    const mesh=new T.Mesh(g,m);
    mesh.receiveShadow=true;mesh.matrixAutoUpdate=false;
    model.add(mesh);
  }
  // Everything beyond the leaf, including hidden slab and collision surfaces,
  // belongs to the visit. Leave a continuous load-bearing skin behind the tile.
  function backing(){
    const first=scenery.length;
    for(const [x,X,z] of [[-2.43,4.396,8.87],[4.396,8.88,2.94]]){
      block(x,2.766,-6.31,X,storey-.0305,z,'slabCore');
      block(x,storey+3.721,-6.31,X,storey+3.80,z,'slabCore');
    }
    block(-2.48,storey-.05,-6.34,8.88,storey+3.8,-6.251);
    block(-2.48,storey-.05,8.801,4.48,storey+3.8,8.89);
    block(8.811,storey-.05,-6.251,8.89,storey+3.8,2.94);
    block(4.396,storey-.05,2.871,8.811,storey+3.8,2.94);
    block(4.396,storey-.05,-2.879,8.811,storey+3.8,-2.861);
    // These four permanent casts interrupt the sight line into both wings
    // even after the stone and plaster veneers have been struck away.
    for(const [a,b] of solidSpans)block(4.396,storey-.04,a,4.428,storey+3.78,b).userData.wingDivider=true;
    for(const [a,b] of [[-4.87,-3.54],[-2.21,-.88]])block(4.396,storey+2.39,a,4.428,storey+3.78,b);
    block(4.396,4.90,door[0],4.478,storey+3.78,door[1]);
    for(const [a,b] of [[-.03,.38],[3.32,3.76]])block(-2.45,storey+a,-6.251,-2.371,storey+b,8.801);
    for(const [a,b] of [[-6.251,-6],[-3.64,-3.4],[-.96,-.72],[1.72,1.96],[4.4,4.64],[7.08,7.32],[8.55,8.801]])
      block(-2.45,storey+.38,a,-2.371,storey+3.32,b);
    return scenery.slice(first);
  }
  return {backing,light,oak:find(80).material.map};
}

// Fixed reveals sit outside the swinging leaf. The short ceiling allows a
// shallow stepped cap, not an overdoor; the flutes carry its line to the floor.
function casing(){
  const stone=[],metal=[];
  const ivory=0xdfd3b9,shade=0x948267,reed=0xf3e3c2,bronze=0x724a2a,gold=0xd79f50,seal=0x271f1a;
  function run(parts,x,X,y,Y,z,Z,c){
    parts.push(box([(x+X)/2,(y+Y)/2,(z+Z)/2],[X-x,Y-y,Z-z],c));
  }
  // Close the old slab joint even before the visit loads. Recess the backing
  // from the plaster by 4 mm, and bridge it with a continuous stone bed.
  run(stone,4.398,4.536,2.839,2.885,3.14,5.12,shade);
  run(stone,4.398,4.536,2.839,2.885,6.1,6.2,shade);
  run(stone,4.533,4.558,2.823,2.931,3.14,5.038,0x897961);
  run(stone,4.543,4.564,2.919,2.943,3.14,5.038,ivory);
  run(stone,4.539,4.548,2.932,3.957,3.14,5.038,0x486762);
  run(stone,4.544,4.561,3.944,3.983,3.14,5.038,ivory);
  run(metal,4.546,4.565,3.98,4.001,3.14,5.038,gold);
  for(let i=0;i<2;i++){
    const a=3.24+i*.886,b=a+.798;
    for(const z of [a,b])run(stone,4.548,4.557,3.039,3.845,z,z+.013,0x698478);
    for(const y of [3.039,3.832])run(stone,4.548,4.557,y,y+.013,a+.013,b,0x698478);
  }
  for(const side of [-1,1]){
    const z=5.61+side*.49;
    function upright(parts,x,X,a,b,y,Y,c){
      run(parts,x,X,y,Y,z+(side<0?-b:a),z+(side<0?-a:b),c);
    }
    upright(stone,4.39,4.552,-.003,.046,2.88,4.9,shade);
    upright(stone,4.504,4.551,-.022,.001,2.88,4.857,seal);
    upright(metal,4.525,4.558,-.018,.005,2.88,4.86,bronze);
    upright(stone,4.537,4.565,0,.081,2.88,4.872,ivory);
    upright(stone,4.561,4.577,.003,.016,2.89,4.853,reed);
    upright(stone,4.561,4.574,.068,.078,2.89,4.853,reed);
    for(const a of [.023,.037,.051])upright(stone,4.565,4.571,a,a+.008,3.048,4.795,reed);
    upright(stone,4.563,4.582,.001,.081,2.88,3.05,shade);
    upright(stone,4.563,4.583,.001,.081,4.791,4.839,ivory);
    for(const y of [3.044,4.8,4.827])upright(metal,4.57,4.585,0,.081,y,y+.006,gold);
  }
  run(stone,4.392,4.551,4.895,4.906,5.12,6.10,shade);
  run(stone,4.505,4.553,4.847,4.898,5.117,6.103,seal);
  run(stone,4.539,4.577,4.836,4.874,5.04,6.18,ivory);
  run(metal,4.556,4.581,4.842,4.849,5.036,6.184,gold);
  run(stone,4.538,4.562,4.847,4.9,3.14,5.037,shade);
  run(stone,4.554,4.585,4.869,4.9,3.14,6.185,reed);
  run(stone,4.574,4.605,4.886,4.9,3.14,6.185,ivory);
  run(metal,4.346,4.54,2.88,2.884,5.121,6.099,bronze);
  run(metal,4.463,4.487,2.884,2.895,5.125,6.095,gold);
  return {casting:join(...stone),trim:join(...metal)};
}

export function upstairs(studio,layout,add){
  const {backing,light,oak}=openLanding(studio);
  const [left,right,back,near]=layout.box;
  const barrier=(x,y,z,X,Y,Z)=>({box:new T.Box3(new T.Vector3(x,y,z),new T.Vector3(X,Y,Z))});
  const barriers=[
    // The lower, shorter apartment ends at the original perimeter.
    barrier(west-.2,0,north,left,2.74,near),barrier(west,0,north,right,2.74,back),
    barrier(right,0,north,wing+.1,2.74,near),
    barrier(west,2.74,north,sill,storey-.02,south),barrier(sill,4.90,3.14,right,5.06,6.2),
    barrier(right,storey-.12,3.1,wing+.1,6.6,6.3),
    barrier(east,storey,3.1,sill,6.6,door[0]),barrier(east,storey,door[1],sill,6.6,6.3),
    barrier(east,4.9,door[0],sill,6.6,door[1]),
  ];
  // A horizontal floor at the return is valid only when entered FROM the
  // high flight. Both flats share x,z; never infer a floor from x,z alone.
  const loft=studio.loft={bounds:[west,wing,north,near],barriers,level:storey,sill,west,east,north,south,wing,wingEnd,backing,
    inside:(x,z)=>x<=east+.015||x<=wing&&z<=wingEnd};
  loft.door=frontDoor(studio,loft,light,oak);
  add(addressLantern(storey));
  loft.enclosure=()=>[
    barrier(west-.12,storey,north,west,6.6,south),barrier(west,storey,north-.1,wing,6.6,north),
    barrier(west,storey,south,east,6.6,south+.1),barrier(wing,storey,north,wing+.12,6.6,wingEnd),
    barrier(4.39,storey,wingEnd,wing,6.6,2.94),barrier(4.39,storey,-2.93,wing,6.6,-2.81),
    ...solidSpans.map(([a,b])=>barrier(east,storey,a,4.48,6.6,b)),
    ...[-4.87,-2.21].map(z=>barrier(east,storey+2.36,z,4.48,6.6,z+1.33)),
  ];
}
