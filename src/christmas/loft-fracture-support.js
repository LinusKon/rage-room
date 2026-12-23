import {Box3,Triangle,Vector3} from 'three';
import {blankOf,joints} from './blank.js';

// Work on the actual severed sections. Matching every subdivision of a
// pulled fibre would rediscover the same joints with thousands of edges.
const courses=q=>{
  const skin=blankOf(q.mesh.geometry);
  return joints.get(skin)?.section??skin;
};

// Loft meshes and their cuts are baked in the same rest frame. Test the
// original triangles even after a piece has fallen or the user has rewound.
const face=new Triangle(),near=new Vector3();
export function distanceToSkin(g,at,best=Infinity,exterior=false){
  if(g.boundingBox&&g.boundingBox.distanceToPoint(at)>=best)return best;
  const {position,outside}=g.attributes,ids=g.index.array;
  let d2=best*best;
  for(let i=0;i<ids.length;i+=3){
    if(exterior&&outside&&outside.getX(ids[i])<=0&&outside.getX(ids[i+1])<=0&&outside.getX(ids[i+2])<=0)continue;
    face.setFromAttributeAndIndices(position,ids[i],ids[i+1],ids[i+2]);
    // At the pole of a curved grid two vertices coincide. Its zero-area
    // triangle can return NaN; it must not erase the nearest real face.
    const candidate=face.closestPointToPoint(at,near).distanceToSquared(at);
    if(candidate<d2){
      if(candidate<1e-12)return 0;
      d2=candidate;
    }
  }
  return Math.min(best,Math.sqrt(d2));
}

// The closest face pair determines the joint normal: this also works for a
// lamp hung underneath a ceiling, or a hook screwed into a vertical panel.
const axes=['x','y','z'];
function seat(child,parent){
  if(parent.winter.key.endsWith('-front')&&child.winter.key.endsWith('-pull')){
    // The bowed grip clears the veneer. Only the centres of the two end
    // rings of its tube are screwed in; a hole between them is not a loss.
    const {attributes:{position},index}=child.mesh.geometry,stride=index.getX(1);
    const pin=start=>{
      const point=new Vector3();
      for(let i=start;i<start+stride-1;i++)point.add(near.fromBufferAttribute(position,i));
      return point.multiplyScalar(1/(stride-1));
    };
    return [pin(0),pin(position.count-stride)];
  }
  const a=child.box,b=parent.box,at=new Vector3(),span=new Vector3();
  let depth=-Infinity,axis,side;
  for(const k of axes){
    const lo=Math.max(a.min[k],b.min[k]),hi=Math.min(a.max[k],b.max[k]);
    at[k]=(lo+hi)*.5;
    span[k]=Math.max(0,hi-lo);
    const pos=a.min[k]-b.max[k],neg=b.min[k]-a.max[k];
    if(Math.max(pos,neg)>depth){axis=k;side=pos>neg;depth=Math.max(pos,neg)}
  }
  at[axis]=side?b.max[axis]:b.min[axis];
  span[axis]=0;
  const probes=[at];
  for(const k of axes)if(span[k]>.009){
    for(const sign of [-.34,.34]){
      const p=at.clone();p[k]+=sign*span[k];probes.push(p);
    }
  }
  return probes;
}

// A drink needs a continuous wall below the fill line, not just a bed.
// Allow the authored clearance between the liner and its inner glaze.
// Losing a handle or a dry lip does not empty a cup.
function contains(fill,cells){
  pad.copy(fill.box).expandByScalar(.003);
  pad.max.y=fill.box.max.y;
  for(const q of cells){
    if(!q.loose)continue;
    const g=q.mesh.geometry;
    if(!pad.intersectsBox(g.boundingBox))continue;
    const {position}=g.attributes,ids=g.index.array;
    for(let i=0;i<ids.length;i+=3){
      face.setFromAttributeAndIndices(position,ids[i],ids[i+1],ids[i+2]);
      if(pad.intersectsTriangle(face))return false;
    }
  }
  return true;
}

// A crumb on the far lip must not hold up a plate over the hole. Assign
// each bearing sample to the *original* nearest skin (including missing
// cells), not to the nearest surviving AABB. Cache only immutable geometry.
export function bearingTest(child,parent){
  let seats;
  return ()=>{
    const cells=parent.shards;
    if(!cells)return !parent.loose;
    if(cells.every(q=>q.loose))return false;
    if(child.winter.response==='drink')return contains(child,cells);
    let owners=seats?.get(cells);
    if(!owners){
      owners=seat(child,parent).map(at=>{
        let best=Infinity,owner;
        for(const q of cells){
          const d=distanceToSkin(courses(q),at,best,true);
          if(d<best){owner=q;best=d}
          if(!best)break;
        }
        return owner;
      });
      seats??=new WeakMap();
      seats.set(cells,owners);
    }
    let retained=0;
    for(const q of owners)if(q&&!q.loose)retained++;
    return retained*2>=owners.length;
  };
}

// For a trestle the centre may lie on the diagonal of the remaining three
// legs. A bounding rectangle would also call a pair of adjacent feet stable.
// Find the closest point on their supporting polygon. Each bearing is a pad,
// not a mathematical pin. The neutral line is perpendicular to the fall.
export function lossPlane(p,standing){
  const centre=p.center,foot=new Vector3(),nearest=new Vector3();
  let best=Infinity;
  for(const a of standing)for(const b of standing){
    const dx=b.center.x-a.center.x,dz=b.center.z-a.center.z;
    const t=a===b?0:Math.max(0,Math.min(1,((centre.x-a.center.x)*dx+(centre.z-a.center.z)*dz)/(dx*dx+dz*dz||1)));
    foot.set(a.center.x+dx*t,centre.y,a.center.z+dz*t);
    const distance=foot.distanceTo(centre);
    if(distance<.012||Math.abs(foot.x-centre.x)<.38*((1-t)*a.size.x+t*b.size.x)&&
      Math.abs(foot.z-centre.z)<.38*((1-t)*a.size.z+t*b.size.z))return;
    if(distance<best){best=distance;nearest.copy(foot)}
  }
  if(!Number.isFinite(best))return;
  const n=centre.clone().sub(nearest).normalize();
  // Projection on the nearest edge separates a real overhang from an
  // interior point, for which some other support lies beyond that edge.
  if(standing.some(a=>(a.center.x-centre.x)*n.x+(a.center.z-centre.z)*n.z>=0))return;
  const origin=centre.clone().lerp(nearest,.22),u=new Vector3(0,1,0);
  return {origin,n,u,v:new Vector3().crossVectors(n,u)};
}

const point=new Vector3(),extent=new Vector3();
export function beyondFulcrum(box,{origin,n}){
  return box.getCenter(point).sub(origin).dot(n)>0;
}
export function overhang(box,{origin,n}){
  const d=box.getCenter(point).sub(origin).dot(n),size=box.getSize(extent);
  const r=.5*(Math.abs(n.x)*size.x+Math.abs(n.y)*size.y+Math.abs(n.z)*size.z);
  return d>=r-.002?1:d<=.002-r?-1:0;
}

// The stem and bowl can have different tessellation. At a flat butt joint
// test for a seated face rather than requiring identical perimeter edges.
function seatedFace(upper,lower){
  const y=upper.boundingBox.min.y;
  if(Math.abs(y-lower.boundingBox.max.y)>.0002)return false;
  const {position}=upper.attributes,ids=upper.index.array;
  for(let k=0;k<ids.length;k+=3){
    if(position.getY(ids[k])>y+.0002||position.getY(ids[k+1])>y+.0002||position.getY(ids[k+2])>y+.0002)continue;
    face.setFromAttributeAndIndices(position,ids[k],ids[k+1],ids[k+2]);
    if(face.getArea()>1e-9&&distanceToSkin(lower,face.getMidpoint(point),.0002)<.0002)return true;
  }
  return false;
}

// A second cut can end half-way along an earlier edge. The vertices on
// the two sides then differ, but the internal *faces* must still coincide.
// Only test fresh caps, on the smaller pieces, after the cheap edge flood.
function touchesBank(a,b){
  if(!a.userData.rim&&!a.userData.sheet||!a.boundingBox.intersectsBox(b.boundingBox))return false;
  const {position,outside}=a.attributes,ids=a.index.array;
  for(let j=0;j<ids.length;j+=3){
    if(outside.getX(ids[j])!==0)continue;
    face.setFromAttributeAndIndices(position,ids[j],ids[j+1],ids[j+2]);
    if(face.getArea()<1e-8)continue;
    face.getMidpoint(point);
    if(distanceToSkin(b,point,.00002)<.00002)return true;
  }
  return false;
}

// A later saw plane cuts through the actual teeth. If even one sibling
// has been replaced, its neighbours must present that same torn bank to
// the new pieces. Pick per leaf set, not per mesh: Undo restores siblings.
function matingSkins(leaves){
  const skins=leaves.map(q=>blankOf(q.mesh.geometry)),counts=new Map();
  for(const skin of skins){
    const joint=joints.get(skin);
    if(joint)counts.set(joint.tear,1+(counts.get(joint.tear)??0));
  }
  if(counts.size)for(let i=0;i<skins.length;i++){
    const joint=joints.get(skins[i]);
    if(joint&&counts.get(joint.tear)===joint.tear.count)skins[i]=joint.section;
  }
  return skins;
}

// Joins require a shared edge, never one common spoke at a fan's centre.
function neighbours(leaves,vessel){
  const edges=new Map(),links=leaves.map(()=>new Set()),skins=matingSkins(leaves);
  // Weld UV and normal seams at the same 0.1 mm precision as the cuts.
  // Number each site once; don't concatenate coordinates for every edge.
  const sites=new Map(),keys=[],stride=skins.reduce((n,g)=>n+g.attributes.position.count,0);
  for(const [i,g] of skins.entries()){
    const {position}=g.attributes,ids=g.index.array;
    for(let j=0;j<position.count;j++){
      point.fromBufferAttribute(position,j).multiplyScalar(10000).round();
      const at=`${point.x},${point.y},${point.z}`;
      let id=sites.get(at);
      if(id===undefined)sites.set(at,id=sites.size);
      keys[j]=id;
    }
    for(let j=0;j<ids.length;j+=3)for(let k=0;k<3;k++){
      const a=keys[ids[j+k]],b=keys[ids[j+(k+1)%3]];
      if(a===b)continue;
      const key=a<b?a*stride+b:b*stride+a,other=edges.get(key);
      if(other===undefined)edges.set(key,i);
      else if(i!==other){links[i].add(other);links[other].add(i)}
    }
  }
  if(vessel)for(const [i,a] of skins.entries())for(const [j,b] of skins.entries()){
    if(i!==j&&!links[i].has(j)&&seatedFace(a,b)){
      links[i].add(j);links[j].add(i);
    }
  }
  return {links,skins};
}

const graph=new WeakMap(),pad=new Box3();
// Flood from physical anchors: the sole of a cup, a pane's perimeter
// or the load-bearing pads under a horizontal span. Only islands drop.
export function unsupportedSpan(leaves,standing,drop,{frame,sole,parted}={}){
  const anchored=new Set();
  let remaining=0;
  for(const [i,q] of leaves.entries()){
    if(q.loose)continue;
    remaining++;
    const g=courses(q);
    if(sole!==undefined){
      if(g.boundingBox.min.y<=sole+.001)anchored.add(i);
      continue;
    }
    if(frame){
      const {min,max}=g.boundingBox,depth=Math.min(frame.size.x,frame.size.y,frame.size.z);
      for(const k of axes)if(frame.size[k]>depth&&(min[k]<frame.box.min[k]+.001||max[k]>frame.box.max[k]-.001)){
        anchored.add(i);break;
      }
      continue;
    }
    for(const base of standing){
      pad.copy(base.box);pad.max.y+=.021;
      if(!pad.intersectsBox(g.boundingBox))continue;
      pad.intersect(g.boundingBox).getCenter(point);
      point.y=g.boundingBox.min.y;
      if(distanceToSkin(g,point,.012,true)<.012){anchored.add(i);break}
    }
  }
  if(anchored.size===remaining)return;
  if(parted){
    // The glue has sheared. A neighbour no longer carries anything.
    for(const [i,q] of leaves.entries())if(!q.loose&&!anchored.has(i))drop(q);
    return;
  }
  if(!graph.has(leaves))graph.set(leaves,neighbours(leaves,sole!==undefined));
  const {links,skins}=graph.get(leaves);
  for(const i of anchored){
    for(const j of links[i])if(!leaves[j].loose)anchored.add(j);
    if(anchored.size===remaining)return;
    const a=skins[i];
    if(!a.userData.rim&&!a.userData.sheet)continue;
    for(const [j,q] of leaves.entries())if(!q.loose&&!anchored.has(j)){
      const b=skins[j];
      if(touchesBank(b,a)||touchesBank(a,b)){
        links[i].add(j);links[j].add(i);anchored.add(j);
      }
    }
  }
  for(const [i,q] of leaves.entries())if(!q.loose&&!anchored.has(i))drop(q);
}
