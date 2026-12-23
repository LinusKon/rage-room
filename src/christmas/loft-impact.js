import {Vector3} from 'three';
import {distanceToSkin} from './loft-fracture-support.js';
import {sheetGeometry,sheetStock,splitSheet} from './loft-impact-stock.js';
import {blankOf} from './blank.js';
import {tearEnds} from './wood-set.js';
import {cutter} from './upper-contact.js';

const axis=i=>new Vector3().setComponent(i,1);
const tau=2*Math.PI;
function plane(origin,n){
  n.normalize();
  const u=axis(Math.abs(n.y)<.88?1:0).projectOnPlane(n).normalize();
  return {origin,n,u,v:new Vector3().crossVectors(n,u)};
}

// Work only on a struck cell. Prepared assemblies retain their other joints,
// e.g. splitting the top of a rail must not cut through its feet or fittings.
function nearest(cuts,at){
  let pick,best=Infinity;
  for(const g of cuts){
    const d=distanceToSkin(g,at,best);
    if(d<best){pick=g;best=d}
    if(!best)break;
  }
  return pick;
}

// Charge the same bounded budget for polygon sheets and host-triangulated
// stock. Both interpolate the original paint, including on a second strike.
function capper(split,owner){
  let work=28000;
  return (g,section)=>{
    work-=g.count??g.index.count/3;
    if(work<0)return;
    if(g.layers)return splitSheet(g,section);
    const pair=split(g,section,owner,1);
    if(pair)return [pair[0].g,pair[1].g];
  };
}

// The run of a crack depends on the contact face. In wood the longest
// fibres resist cross cuts; glass/stone can branch in any direction.
function branches(stock,at,rng,cut,count,grain){
  const pieces=stock.slice(),failed=new Set(),size=new Vector3();
  // On seated timber, break long fibres across the impact before peeling
  // them lengthwise. Keep the mouth of the hole and its bearing pads full
  // width; shortening the whole crater would leave a struck pull attached.
  const fibreLimit=grain!==undefined&&stock[0].layers ? .28**2 : Infinity;
  while(pieces.length<count){
    let score=0,index,crosscut;
    for(const [i,g] of pieces.entries()){
      if(failed.has(g))continue;
      const box=g.boundingBox;
      box.getSize(size);
      const span=size.lengthSq();
      if(span<.00048)continue;
      const d=span>fibreLimit?0:box.distanceToPoint(at);
      const priority=span/(.0011+d*d);
      if(priority>score){index=i;score=priority;crosscut=span>fibreLimit}
    }
    if(index===undefined)break;
    const g=pieces[index],box=g.boundingBox;
    box.getSize(size);
    const [a,b,c]=[0,1,2].sort((i,j)=>size.getComponent(j)-size.getComponent(i));
    const along=!crosscut&&grain===a&&size.getComponent(b)>.017&&rng()<.74;
    const primary=along?b:a,second=along?a:b;
    const origin=box.getCenter(new Vector3());
    if(crosscut)origin.setComponent(a,origin.getComponent(a)+(rng()-.5)*.40*size.getComponent(a));
    else origin.lerp(at.clone().clamp(box.min,box.max),.18+.21*rng());
    // Slash across the skin and rake a little through its thickness. The
    // two banks use the same plane, leaving bevels, not a missing wedge.
    const n=axis(primary).addScaledVector(axis(second),(rng()-.5)*(along?.33:1.85))
      .addScaledVector(axis(c),(rng()-.5)*.72);
    const pair=cut(g,plane(origin,n));
    if(pair)pieces.splice(index,1,...pair);
    else failed.add(g);
  }
  return pieces;
}

// Leave a few teeth on the lip. Only an actual shared cap counts: a
// splinter whose bound happens to touch the retaining wall must fall.
function attached(g,rim){
  if(g.layers){
    for(const layer of g.layers)for(const face of layer){
      if(!face[0].outside&&rim.some(({n,origin})=>face.every(p=>Math.abs(n.dot(p)-n.dot(origin))<1e-7)))return true;
    }
    return false;
  }
  const {position,outside}=g.attributes,ids=g.index.array;
  const point=new Vector3();
  for(let i=0;i<ids.length;i+=3){
    if(outside.getX(ids[i])!==0)continue;
    point.set(0,0,0);
    for(let k=i;k<i+3;k++){
      point.x+=position.getX(ids[k]);point.y+=position.getY(ids[k]);point.z+=position.getZ(ids[k]);
    }
    point.multiplyScalar(1/3);
    for(const bank of rim)if(Math.abs(bank.n.dot(point)-bank.n.dot(bank.origin))<.000002)return true;
  }
  return false;
}

// Peel successively shorter chords off the *outside* of an impact cone.
// The retained pieces are convex on simple sheets, so their collision hulls
// cannot silently fill the hole. Opposite chords go first, then clip tips.
function crater(g,at,mode,heavy,rng,cut,compact){
  const box=g.boundingBox,size=box.getSize(new Vector3());
  const [long,cross,depth]=[0,1,2].sort((a,b)=>size.getComponent(b)-size.getComponent(a));
  const wood=mode==='board'||mode==='veneer',glass=mode==='pane';
  const span=size.getComponent(long),width=size.getComponent(cross),thick=size.getComponent(depth);
  if(span<.17||!g.layers&&width<.031||thick>.18)return;
  const reach=heavy?1:.65;
  // A heavily worked surface still opens where struck. Four short chords
  // bound the next plug, without growing another full radial chip fan.
  const major=reach*(compact?(wood?.116:.103):wood?.178:glass?.166:.113);
  const minor=wood?.053*reach:major*(.67+.31*rng());
  const phase=(rng()-.5)*(compact?.17:wood?.3:1.5),sides=compact?4:glass?10:wood?6:8;
  const centre=at.clone().clamp(box.min,box.max);
  centre.setComponent(depth,(box.min.getComponent(depth)+box.max.getComponent(depth))*.5);
  const shell=[],rim=[];
  let core=g;
  for(let i=0;i<sides;i++){
    const theta=phase+tau*((i>>1)+.5*sides*(i&1)+(compact?.12:.42)*(rng()-.5))/sides;
    const x=Math.cos(theta),y=Math.sin(theta),scale=.76+.37*rng();
    const origin=centre.clone();
    origin.setComponent(long,origin.getComponent(long)+scale*major*x);
    origin.setComponent(cross,origin.getComponent(cross)+scale*minor*y);
    const n=axis(long).multiplyScalar(x/major).addScaledVector(axis(cross),y/minor).normalize();
    n.setComponent(depth,(rng()-.5)*Math.min(.61,.53*minor/thick));
    const bank=plane(origin,n),pair=cut(core,bank);
    if(pair){core=pair[0];shell.push(pair[1]);rim.push(bank)}
  }
  // A failed cap on open trim is not a licence to detach the full facing.
  const inner=core.boundingBox.getSize(size);
  if(!shell.length||inner.getComponent(long)>major*3.3||inner.getComponent(cross)>minor*3.4)return;
  if(compact)return {shell,chips:heavy?branches([core],at,rng,cut,2,wood?long:undefined):[core]};
  const count=glass?(heavy?17:10):wood?(heavy?9:5):heavy?11:6;
  const chips=branches([core],at,rng,cut,count,wood?long:undefined);
  for(let i=chips.length-1;i>=0&&chips.length>count*.65;i--){
    const piece=chips[i];
    if(piece.boundingBox.distanceToPoint(at)<.32*minor||rng()>.58||!attached(piece,rim))continue;
    shell.push(piece);chips.splice(i,1);
  }
  return {shell,chips};
}

// A post breaks across its height first. The crushing band between the
// two sloping end-grain breaks splinters; the long heel remains tenoned.
function shear(g,at,rng,cut){
  const box=g.boundingBox,h=box.max.y-box.min.y;
  if(h<.16)return;
  const centre=Math.max(box.min.y+.14*h,Math.min(box.max.y-.14*h,at.y));
  const half=Math.min(.106*h,.042+.027*rng()),shell=[];
  let core=g;
  for(const sign of [-1,1]){
    const origin=box.getCenter(new Vector3()).setY(centre+sign*half);
    const n=new Vector3((rng()-.5)*.38,sign,(rng()-.5)*.38);
    const pair=cut(core,plane(origin,n));
    if(pair){core=pair[0];shell.push(pair[1])}
  }
  if(shell.length!==2)return;
  return {shell,chips:branches([core],at,rng,cut,6,1)};
}

// Hollow stock already has a paired inner surface and a rim. Subdivide
// those real closed cells nearest the blow, never the air between walls.
function shiver(cuts,at,heavy,rng,cut,china){
  const cells=[];
  for(const g of cuts){
    if(!g.boundingBox)g.computeBoundingBox();
    cells.push({g,d:distanceToSkin(g,at)});
  }
  cells.sort((a,b)=>a.d-b.d);
  const near=cells.slice(0,heavy?5:3).map(({g})=>g);
  const extra=Math.min(heavy?10:5,28-cuts.length);
  const chips=branches(near,at,rng,cut,near.length+extra);
  if(chips.length===near.length)return;
  // The host closes its cuts with bare white caps on raw stock. On fired
  // china they are the same bisque as the prepared sections beside them.
  if(china)for(const g of chips){
    const {outside,color}=g.attributes;
    for(let i=0;i<outside.count;i++)
      if(!outside.getX(i)&&color.getX(i)===1&&color.getZ(i)===1){
        outside.setX(i,-1);color.setXYZ(i,.93,.885,.80);
      }
  }
  return [...chips,...cells.slice(near.length).map(({g})=>g)];
}

// Called inside the host's live-cut branch. No state travels on the original
// hit, and a replacement slot receives only the volume it previously held.
export function impactSections(source,{mode,at,heavy,rng,free,local,compact,toolContact},split){
  const cut=capper(split,source.index),cuts=source.cuts;
  if(mode==='hollow')return shiver(cuts,at,heavy,rng,cut,source.winter?.response==='china')??cuts;
  const g=cuts?nearest(cuts,at):blankOf(source.mesh.geometry);
  if(!g.boundingBox)g.computeBoundingBox();
  const polygon=local||toolContact;
  const stock=polygon?sheetStock(g,local?source.winter.key:''):g;
  const result=toolContact?cutter(stock,at,mode,toolContact,cut):
    mode==='post'?shear(g,at,rng,cut):crater(stock,at,mode,heavy,rng,cut,compact);
  if(!result)return [];
  const {shell,chips}=result;
  if(!polygon&&mode==='board')tearEnds(g,at,rng,shell,chips);
  const owner=polygon&&(source.mesh.geometry.attributes.partId?.getX(0)??source.index);
  if(polygon)for(const cells of [shell,chips])for(let i=0;i<cells.length;i++){
    cells[i]=sheetGeometry(cells[i],owner,cells===shell);
  }
  for(const chip of chips)free.add(chip);
  if(cuts)for(const other of cuts)if(other!==g){
    // A prepared half-round cover has no back until its neighbour moves.
    // Its authored seam remains one seated piece, not a new parent.
    const cover=local&&source.winter.key.startsWith('spa-cabinet-')&&other.index.count>36;
    shell.push(cover?sheetGeometry(sheetStock(other,source.winter.key),owner,true):other);
  }
  return shell.concat(chips);
}
