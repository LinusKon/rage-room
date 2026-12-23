import {Vector3} from 'three';
import {distanceToSkin} from './loft-fracture-support.js';

// The stroke lives in the same bind space as the scored finish. The cutter
// sweeps a narrow strip, not a radial hammer crater of a different size.
export function cutter(stock,at,mode,hit,cut){
  const box=stock.boundingBox,size=box.getSize(new Vector3());
  const [long,,depth]=[0,1,2].sort((a,b)=>size.getComponent(b)-size.getComponent(a));
  const normal=new Vector3().setComponent(depth,1);
  // The exposed edge of a previously cut panel is narrow. Work through the
  // gauge again instead of boring down the whole length of the wall.
  if(hit.localNormal&&size.getComponent(depth)>.35*size.getComponent(long))normal.copy(hit.localNormal);
  const saw=hit.tool==='saw',pry=hit.tool==='pry';
  const along=new Vector3();
  if(saw&&hit.localKerf)along.copy(hit.localKerf).projectOnPlane(normal);
  if(pry){
    // Wedge towards the nearest free edge; the heel is half as wide as
    // the lifted end. The contact stays inside the lever's mouth.
    let best=Infinity;
    for(const k of ['x','y','z'])if(Math.abs(normal[k])<.5){
      for(const end of [box.min,box.max]){
        const d=Math.abs(at[k]-end[k]);
        if(d<best){best=d;along.set(0,0,0)[k]=end===box.min?-1:1}
      }
    }
  }
  if(along.lengthSq()<.001)along.set(0,0,0).setComponent(long,1).projectOnPlane(normal);
  if(along.lengthSq()<.001)along.set(0,0,0).setComponent((long+1)%3,1).projectOnPlane(normal);
  along.normalize();
  const across=new Vector3().crossVectors(normal,along).normalize();
  const brittle=mode==='pane'||mode==='stone'||mode==='bath';
  const radius=hit.cut?.radius??(saw?.15:.019);
  const major=pry?.099:saw?radius:radius*(brittle?1.33:1);
  const minor=pry?.052:saw?(brittle?.021:mode==='metal'?.009:.013):major;
  const centre=at.clone();
  if(pry)centre.addScaledVector(along,.047);
  const shell=[];
  let core=stock;
  function bank(x,y,offset){
    const n=along.clone().multiplyScalar(x).addScaledVector(across,y).normalize();
    const origin=centre.clone().addScaledVector(n,offset/Math.hypot(x,y));
    const u=new Vector3().crossVectors(normal,n);
    const pair=cut(core,{origin,n,u,v:normal});
    if(pair){core=pair[0];shell.push(pair[1])}
  }
  // Cut the opposing long banks first. A bore instead peels successive
  // chords around the bit so the remaining proxies cannot span the hole.
  if(saw||pry){
    for(const sign of [-1,1])bank(pry?-.21:0,sign,minor);
    for(const sign of [-1,1])bank(sign,0,major);
  }else{
    for(const angle of [.14,1.71,.93,2.50])for(const sign of [-1,1])
      bank(sign*Math.cos(angle),sign*Math.sin(angle),major);
  }
  if(!shell.length)return;
  // A cap can legitimately miss at an edge. An open trim or an exhausted
  // clipping budget must never eject an entire half panel as the core.
  const p=new Vector3();
  for(const layer of core.layers)for(const face of layer)for(const point of face){
    p.subVectors(point,centre);
    if(Math.abs(p.dot(along))>major*1.45||Math.abs(p.dot(across))>minor*1.5)return;
  }
  return {shell,chips:[core]};
}

// On prepared assemblies (wiring, petals, welts, carton folds) the joints
// are already closed solids. Only tear neighbours touched by the bar, not
// every overlapping AABB, and never the cloth or glass across an air gap.
export function swept(g,hit){
  const at=hit.localPoint??hit.point,axis=hit.localKerf;
  if(!axis)return false;
  const reach=hit.cut.radius,step=.022;
  if(g.boundingBox.distanceToPoint(at)>reach+step)return false;
  const probe=new Vector3();
  for(let t=-reach;t<=reach;t+=step){
    probe.copy(at).addScaledVector(axis,t);
    if(distanceToSkin(g,probe,.017)<.017)return true;
  }
  return false;
}

// Preserve the authored layer and sole slots; ribbon tension, walkable
// pile, the toy and a bridging lid all address those exact bodies on Undo.
export function peelLayers(p,hit,target,release){
  const leaves=p.shards,tool=hit.tool;
  release(target);
  if(p.winter.type==='rug'){
    if(tool==='saw'){
      for(const q of leaves)if(!q.loose&&swept(q.mesh.geometry,hit))release(q);
    }else if(tool==='pry'){
      const at=(hit.localPoint??hit.point).clone();
      at.x+=hit.nx*.27;at.z+=hit.nz*.27;
      for(const q of leaves)if(!q.loose&&distanceToSkin(q.mesh.geometry,at,.015)<.015){release(q);break}
    }
    hit.effect='Wool torn away';hit.scatter=tool==='drill'?1:tool==='saw'?7:4;
    return;
  }
  const {layer,panel}=target.mesh.geometry.userData;
  const lid=p.winter.type==='lid',count=lid?4:8;
  function through(i){release(leaves[i+count]);release(leaves[i])}
  if(layer==='floor')leaves.forEach(release);
  else if(tool==='mallet'){
    through(panel);
    if(!lid)through(panel^1);
  }else if(tool==='saw'){
    through(panel);
    for(let i=0;i<count;i++)if(i!==panel&&swept(leaves[i].mesh.geometry,hit))through(i);
  }else if(tool==='pry'){
    // Unzip the jacket along the full fold before lifting the board.
    if(lid)leaves.forEach(release);
    else{through(panel);release(leaves[(panel^1)+count])}
  }else if(layer==='stock')release(leaves[panel+count]);
  hit.effect=hit.broken===1&&layer==='wrap'?'Wrapping torn':lid?'Lid split open':'Carton ripped open';
  hit.scatter=tool==='drill'?1:hit.broken===1?3:7;
}
