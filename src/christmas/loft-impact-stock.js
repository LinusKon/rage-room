import {Box3,BufferAttribute,BufferGeometry,Vector3} from 'three';
import {blankOf} from './blank.js';

// Keep polygon faces until the last cut. A triangle fan made after each cut
// would feed ever more short diagonals to the next one. Coordinates on both
// sides of a UV seam are interpolated in the same direction, in doubles.
function mix(a,b,t){
  return {x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y),z:a.z+t*(b.z-a.z),
    nx:a.nx+t*(b.nx-a.nx),ny:a.ny+t*(b.ny-a.ny),nz:a.nz+t*(b.nz-a.nz),
    r:a.r+t*(b.r-a.r),g:a.g+t*(b.g-a.g),b:a.b+t*(b.b-a.b),
    u:a.u+t*(b.u-a.u),v:a.v+t*(b.v-a.v),outside:a.outside};
}
function cap(p,n,u,v){
  return {x:p.x,y:p.y,z:p.z,nx:n.x,ny:n.y,nz:n.z,r:1,g:1,b:1,u:u.dot(p),v:v.dot(p),outside:0};
}

// The outside of each new bank has its own normal, UVs and virgin paint.
// Convex sections (including long runs of collinear inlay vertices) stay
// polygons. A moulded/reeded profile can fold back and needs real ears.
function turn(a,b,c){return (b.u-a.u)*(c.v-a.v)-(b.v-a.v)*(c.u-a.u)}
function ear(poly,i){
  const a=poly.at(i-1),b=poly[i],c=poly[(i+1)%poly.length];
  if(turn(a,b,c)<=1e-13)return false;
  // A diagonal along several aligned flute valleys must not hop over any
  // of them. The opposite bank needs those edges for a subsequent cut.
  for(const p of poly)if(p!==a&&p!==b&&p!==c&&turn(a,b,p)>=-1e-13&&
    turn(b,c,p)>=-1e-13&&turn(c,a,p)>=-1e-13)return false;
  return true;
}
function close(faces,loop,n,u,v){
  const poly=loop.map(p=>cap(p,n,u,v));
  if(poly.every((b,i)=>turn(poly.at(i-1),b,poly[(i+1)%poly.length])>=-1e-13)){
    faces.push(poly);return true;
  }
  let i=0,skipped=0;
  while(poly.length>3){
    if(ear(poly,i)){
      faces.push([poly.at(i-1),poly[i],poly[(i+1)%poly.length]]);
      poly.splice(i,1);skipped=0;
    }else{
      if(++skipped===poly.length)return false;
      i++;
    }
    if(i===poly.length)i=0;
  }
  faces.push(poly);return true;
}

function seal(faces,loop){
  const a=loop[0],u=new Vector3().subVectors(loop[1],a).normalize();
  const n=new Vector3().crossVectors(u,new Vector3().subVectors(loop.at(-1),a)).normalize();
  close(faces,loop,n,u,new Vector3().crossVectors(n,u));
}

// The door's reed field and back are open where the four applied mouldings
// hide their joint. Return the actual grid perimeter to the four rear edges.
function door(faces,points,stride){
  const last=4*stride-1,end=stride-1,back=points.slice(-4);
  const corners=[0,end,last,last-end];
  for(let i=0;i<4;i++){
    const a=corners[i],b=corners[(i+1)%4],step=[1,stride,-1,-stride][i];
    const rear=p=>back.find(q=>p.x===q.x&&p.y===q.y);
    const loop=[rear(points[b])];
    for(let j=b;j!==a;j-=step)loop.push(points[j]);
    loop.push(points[a],rear(points[a]));
    seal(faces,loop);
  }
}

// Close the drift against the sill; it has a continuous base and two
// separate end profiles. Do not fill the space above the projecting nose.
function drift(faces,points,stride){
  const last=points.length-stride;
  for(let i=1;i<stride;i++)seal(faces,[points[i],points[i-1],points[last+i-1],points[last+i]]);
  const end=points.filter((_,i)=>i%stride===0);
  seal(faces,end);
  seal(faces,points.filter((_,i)=>i%stride===stride-1).reverse());
}

// A whole edge of the bevel meets multiple inlays on the main floor.
// Insert their real T vertices in that edge (not new paint seams).
function mitres(faces,points,top){
  for(const face of faces){
    if(face.every(p=>p.y===top))continue;
    for(let i=0;i<3;i++){
      const a=face[i],b=face[(i+1)%3];
      if(a.y!==top||b.y!==top)continue;
      const axis=a.x===b.x?'z':'x',side=axis==='x'?'z':'x',cuts=new Set();
      for(const p of points)if(p.y===top&&p[side]===a[side]){
        const t=(p[axis]-a[axis])/(b[axis]-a[axis]);
        if(t>0&&t<1)cuts.add(p[axis]);
      }
      const order=Math.sign(b[axis]-a[axis]);
      for(const x of [...cuts].sort((l,r)=>order*(l-r))){
        const p=mix(a,b,(x-a[axis])/(b[axis]-a[axis]));p[axis]=x;face.splice(++i,0,p);
      }
      break;
    }
  }
}

function stock(layers){
  const boundingBox=new Box3();
  let count=0;
  for(const layer of layers)for(const face of layer){
    count++;for(const p of face)boundingBox.expandByPoint(p);
  }
  return {layers,boundingBox,count};
}

// Undo owns the previous leaves. Keep the unrounded polygons only for the
// seated ones, so a re-hit never has to cut through triangulated cap fans.
const seated=new WeakMap();

// Build only the touched stock. Keep independent solids separate even when
// their edges coincide (a door frame over the skin, gilt strips on a rail).
export function sheetStock(g,key){
  const previous=seated.get(g);
  if(previous)return previous;
  const {position:p,normal:n,uv,color:c,outside}=g.attributes,ids=g.index.array;
  const points=[];
  for(let i=0;i<p.count;i++)points.push({x:p.getX(i),y:p.getY(i),z:p.getZ(i),
    nx:n.getX(i),ny:n.getY(i),nz:n.getZ(i),r:c.getX(i),g:c.getY(i),b:c.getZ(i),
    u:uv.getX(i),v:uv.getY(i),outside:outside.getX(i)});
  const layers=[];
  function layer(start,end,flip=false,faces=[]){
    if(!faces.length)layers.push(faces);
    for(let i=start;i<end;i+=3){
      const a=points[ids[i]],b=points[ids[i+1]],c=points[ids[i+2]];
      faces.push(flip?[a,c,b]:[a,b,c]);
    }
    return faces;
  }
  function boxes(start,end){for(let i=start;i<end;i+=36)layer(i,i+36)}
  if(key.startsWith('ph-floor-wing-')||key.startsWith('spa-ceiling-')){
    // The tablet builder uses the same double-sided fill at both ends,
    // and walks the moulding down for plaster, up for marble.
    const floor=key.startsWith('ph-floor-'),last=ids.length-6;
    const faces=layer(0,last,floor);
    layer(last,ids.length,!floor,faces);
    for(let i=0;i<points.length;i++)if((i<points.length-4)===floor){
      const p=points[i];p.nx*=-1;p.ny*=-1;p.nz*=-1;
    }
  }else if(key.endsWith('-front')){
    const stride=ids[2],end=18*(stride-1),faces=layer(0,end);
    const rear=ids.length-6,reverse=points[0].x>points[1].x;
    layer(rear,ids.length,reverse,faces);
    if(reverse)for(const p of points.slice(-4))p.nz*=-1;
    door(faces,points,stride);boxes(end,rear);
  }else if(key.startsWith('spa-cabinet-')&&ids.length>36){
    // The vanity has separately prepared banks of half-round vertical
    // reeds. Close their flat backs and ends, not the air between them.
    const stride=ids[2],step=6*(stride-1);
    for(const p of points){p.nx*=-1;p.ny*=-1;p.nz*=-1}
    for(let i=0;i<ids.length;i+=step){
      const faces=layer(i,i+step,true),j=ids[i];
      const a=points.slice(j,j+stride),b=points.slice(j+stride,j+2*stride);
      seal(faces,a);seal(faces,b.slice().reverse());
      seal(faces,[a[0],a.at(-1),b.at(-1),b[0]]);
    }
  }else if(key.startsWith('ph-sill-')){
    boxes(0,72);drift(layer(72,ids.length),points.slice(48),ids[74]-48);
  }else if(key.startsWith('spa-wall-'))boxes(0,ids.length);
  else{
    const faces=layer(0,ids.length);
    if(key.startsWith('ph-floor-'))mitres(faces,points,g.boundingBox.max.y);
  }
  return stock(layers);
}

const id=p=>`${p.x},${p.y},${p.z}`;
function section(faces,{origin,n,u,v},low,high){
  const next=new Map(),h=n.dot(origin);
  for(const face of faces){
    let a=face.at(-1),d=n.dot(a)-h,entry,exit,left,right;
    for(let i=0;i<face.length;i++){
      const b=face[i],e=n.dot(b)-h;
      if((d>0)!==(e>0)){
        if(!left){left=d>0?[]:face.slice(0,i);right=d>0?face.slice(0,i):[]}
        // Pair by parent edge, not by rounded intersection: a slice through
        // several aligned reed valleys can revisit the same position.
        const p=d>0?mix(a,b,d/(d-e)):mix(b,a,e/(e-d));
        left.push(p);right.push(p);
        if(d>0)entry=id(a)+'|'+id(b);
        else exit={key:id(b)+'|'+id(a),p};
      }
      if(left)(e>0?right:left).push(b);
      a=b;d=e;
    }
    if(!left)(d>0?high:low).push(face);
    else{
      if(face.joint)left.joint=right.joint=face.joint;
      low.push(left);high.push(right);
      if(next.has(entry))return false;
      next.set(entry,exit);
    }
  }
  while(next.size){
    const start=next.keys().next().value,loop=[];
    let k=start;
    do{
      const edge=next.get(k);
      if(!edge)return false;
      loop.push(edge.p);next.delete(k);k=edge.key;
    }while(k!==start);
    const startFace=low.length;
    if(loop.length<3||!close(low,loop,n,u,v))return false;
    const back=n.clone().negate();
    for(let i=startFace;i<low.length;i++){
      const front=low[i],rear=front.map(p=>cap(p,back,u,v)).reverse();
      // Both halves and any later subdivision remember the same cut plane.
      front.joint=rear.joint=n;
      high.push(rear);
    }
  }
  return true;
}

export function splitSheet(g,plane){
  const low=[],high=[];
  for(const layer of g.layers){
    const a=[],b=[];
    if(!section(layer,plane,a,b))return;
    if(a.length)low.push(a);
    if(b.length)high.push(b);
  }
  if(!low.length||!high.length)return;
  const pair=[stock(low),stock(high)];
  for(const piece of pair){
    const size=piece.boundingBox.getSize(new Vector3());
    if(Math.min(size.x,size.y,size.z)<.001||size.x*size.y*size.z<.000004)return;
  }
  return pair;
}

// Test the actual cross-section through the structural core. A thin ridge
// on a reed, a bevel or a common corner cannot suspend an interior island.
// A cut can terminate partway along an earlier one, so retain intervals,
// not an all-or-nothing link to the original neighbour.
function bearings(cell,parent,d,x,y){
  const level=parent.center[d],{min,max}=parent.box,banks=[];
  let fixed=false;
  for(const layer of cell.layers)for(const face of layer){
    const n=face.joint;
    if(!n&&fixed)continue;
    let a=face.at(-1),u,v;
    for(const b of face){
      if((a[d]<level)!==(b[d]<level)){
        const t=(level-a[d])/(b[d]-a[d]);
        const s=a[x]+t*(b[x]-a[x]),r=a[y]+t*(b[y]-a[y]);
        if(u===undefined){u=s;v=r}
        else{
          if(n){
            const lo=n[y]*u-n[x]*v,hi=n[y]*s-n[x]*r;
            const p=face[0],front=n.x*p.nx+n.y*p.ny+n.z*p.nz>0;
            banks.push({n,front,lo:Math.min(lo,hi),hi:Math.max(lo,hi)});
          }else if(Math.hypot(s-u,r-v)>1e-5&&
            (Math.max(u,s)<min[x]+1e-6||Math.min(u,s)>max[x]-1e-6||
             Math.max(v,r)<min[y]+1e-6||Math.min(v,r)>max[y]-1e-6))fixed=true;
          break;
        }
      }
      a=b;
    }
  }
  return {fixed,banks};
}

// Only suspended fronts and panes need a path to the perimeter. A tile
// or wall lining remains bedded across its whole surviving back instead.
export function unseatFrame(parent,drop){
  const [d,x,y]=['x','y','z'].sort((a,b)=>parent.size[a]-parent.size[b]);
  const joints=new Map(),nodes=[],held=new Set();
  for(const q of parent.shards){
    if(q.loose)continue;
    const node={q,links:new Map()};
    nodes.push(node);
    const cell=seated.get(blankOf(q.mesh.geometry));
    const {fixed,banks}=cell.frame??=bearings(cell,parent,d,x,y);
    if(fixed)held.add(node);
    for(const bank of banks){
      let sides=joints.get(bank.n);
      if(!sides)joints.set(bank.n,sides=[[],[]]);
      const side=Number(bank.front);
      for(const other of sides[1-side]){
        const span=Math.min(bank.hi,other.bank.hi)-Math.max(bank.lo,other.bank.lo);
        if(span<=0)continue;
        const contact=span+(node.links.get(other.node)??0);
        node.links.set(other.node,contact);other.node.links.set(node,contact);
      }
      sides[side].push({node,bank});
    }
  }
  for(const node of held)for(const [other,span] of node.links)if(span>.002)held.add(other);
  for(const node of nodes)if(!held.has(node))drop(node.q);
}

export function sheetGeometry(cell,owner,held){
  const g=new BufferGeometry(),indices=[],points=[],seen=new Map();
  function vertex(p){
    let i=seen.get(p);
    if(i===undefined){i=points.length;points.push(p);seen.set(p,i)}
    return i;
  }
  for(const faces of cell.layers){
    for(const face of faces){
      if(face.length===3){indices.push(vertex(face[0]),vertex(face[1]),vertex(face[2]));continue}
      // Keep every shared edge, even the collinear vertices along an inlay.
      let centre=face[0];
      for(let i=1;i<face.length;i++)centre=mix(centre,face[i],1/(i+1));
      const mid=vertex(centre);
      let a=vertex(face.at(-1));
      for(const p of face){const b=vertex(p);indices.push(a,b,mid);a=b}
    }
  }
  function buffer(name,size,Type=Float32Array){
    const attr=new BufferAttribute(new Type(points.length*size),size);
    g.setAttribute(name,attr);return attr;
  }
  const pos=buffer('position',3),normal=buffer('normal',3),uv=buffer('uv',2),color=buffer('color',3),outside=buffer('outside',1);
  buffer('partId',1,Uint16Array).array.fill(owner);
  for(const [i,p] of points.entries()){
    pos.setXYZ(i,p.x,p.y,p.z);normal.setXYZ(i,p.nx,p.ny,p.nz);
    uv.setXY(i,p.u,p.v);color.setXYZ(i,p.r,p.g,p.b);outside.setX(i,p.outside);
  }
  g.setIndex(indices);g.normalizeNormals();g.computeBoundingBox();
  if(held){
    g.userData.sheet=true;
    seated.set(g,cell);
  }
  return g;
}
