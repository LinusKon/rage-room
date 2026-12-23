import {escapeStairs} from './escape-stairs.js';

// One obstacle raster, two reverse floods: moving target for pursuit, fixed
// target for the evacuees. Rebuild the latter only when the furniture changes.
export function pursuit(room,camera){
  const {level,west,east,north,south,wing,wingEnd,barriers}=room.loft,cell=.125,r=.33,runner=.28;
  const eyeHeight=room.bindPose.elements[13];
  // Keep a column down the single-file aisle between sofa and table.
  const left=west+runner,back=north+r,cols=1+Math.floor((wing-r-left)/cell),rows=1+Math.floor((south-r-back)/cell);
  const n=cols*rows,blocked=new Uint8Array(n),queue=new Int16Array(n);
  const chase=1,flee=2,pursue=new Int16Array(n),exit=new Int16Array(n),order=new Uint16Array(n);
  const X=i=>left+i%cols*cell,Z=i=>back+Math.floor(i/cols)*cell;
  const toX=x=>Math.min(cols-1,Math.max(0,Math.round((x-left)/cell)));
  const toZ=z=>Math.min(rows-1,Math.max(0,Math.round((z-back)/cell)));
  const slot=(x,z)=>toX(x)+toZ(z)*cols;
  const body=({box})=>box.min.y<level+1.86&&box.max.y>level+.132;
  const walls=room.parts.filter(p=>p?.winter?.loft&&body(p));
  const cores=[...room.loft.enclosure(),...barriers].filter(body);
  const stairs=escapeStairs(room.loft,room.parts.find(p=>p?.winter?.type==='rug'),camera);
  const runners=[],target={x:0,z:0},door=slot(east,5.63);
  // Combat stops at the edge of the flat. Only an escaping actor can
  // cross onto the stair guide, through the gap between the real jambs.
  const well={min:{x:east,z:wingEnd},max:{x:wing,y:level+1.86,z:south}};
  let dest=-1,approach=-1,dirty=true,routed=false;
  function mark({min,max},mask=chase|flee){
    const a=toX(min.x-r),b=toX(max.x+r),c=toZ(min.z-r),d=toZ(max.z+r);
    // The gap between the glass table and the sofa is 33 cm wide below
    // the knee. The runners can sidestep there, but not through a tall prop.
    const clearance=max.y<level+.50 ? .14 : runner;
    for(let j=c;j<=d;j++)for(let i=a;i<=b;i++){
      const k=j*cols+i,dx=Math.max(0,min.x-X(k),X(k)-max.x),dz=Math.max(0,min.z-Z(k),Z(k)-max.z);
      const d2=dx*dx+dz*dz;
      if(d2<r*r)blocked[k]|=d2<clearance*clearance?mask:chase;
    }
  }
  function refresh(){
    if(!dirty)return;
    blocked.fill(0);dest=-1;dirty=false;routed=false;
    mark(well,chase);
    for(const p of cores)mark(p.box);
    for(const p of walls){
      if(!p.loose)mark(p.box);
      else if(p.shards)for(const leaf of p.shards)if(!leaf.loose)mark(leaf.mesh.geometry.boundingBox);
    }
  }
  function flood(next,goal,mask){
    next.fill(-1);next[goal]=goal;queue[0]=goal;
    if(mask===flee)order.fill(n);
    let tail=1;
    for(let head=0;head<tail;head++){
      const k=queue[head],col=k%cols;
      if(mask===flee)order[k]=head;
      for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
        const v=k+dx+dz*cols;
        if(col+dx<0||col+dx>=cols||v<0||v>=n||next[v]!==-1||blocked[v]&mask)continue;
        if(dx&&dz&&((blocked[k+dx]|blocked[k+dz*cols])&mask))continue;
        next[v]=k;queue[tail++]=v;
      }
    }
  }
  function route(x,z){
    const index=slot(x,z);
    if(index===dest)return;
    dest=index;let best=Infinity,goal=index;
    if(blocked[index]&chase)for(let i=0;i<n;i++)if(!(blocked[i]&chase)){
      const d=(x-X(i))**2+(z-Z(i))**2;
      if(d<best){goal=i;best=d}
    }
    approach=goal;
    flood(pursue,goal,chase);
  }
  // Fixed-distance probes skip the tip of a cell at a chair corner. A
  // short simulation tick could then stop in a cell with no route out.
  // Walk every grid crossing, forbidding diagonal squeezes as in flood().
  function line(x,z,a,b,mask=chase){
    if(a<left||a>wing-r||b<back||b>south-r)return false;
    let i=toX(x),j=toZ(z);
    const u=toX(a),v=toZ(b);
    if(blocked[u+v*cols]&mask)return false;
    const sx=Math.sign(u-i),sz=Math.sign(v-j),dx=Math.abs(a-x),dz=Math.abs(b-z);
    let tx=(sx*(left+i*cell-x)+cell/2)*dz,tz=(sz*(back+j*cell-z)+cell/2)*dx;
    while(i!==u||j!==v){
      if(i!==u&&(j===v||tx<=tz)){
        if(j!==v&&tx===tz&&blocked[i+(j+sz)*cols]&mask)return false;
        i+=sx;tx+=cell*dz;
      }else{j+=sz;tz+=cell*dx}
      if(blocked[i+j*cols]&mask)return false;
    }
    return true;
  }
  function aim(p,x,z,mask){
    if(line(p.x,p.z,x,z,mask)){target.x=x;target.z=z;return true}
    if(mask===chase){
      route(x,z);
      // Beside a jamb or chair the player's capsule can fit where a
      // fighter cannot. Once in sight, head for that last *free* cell.
      if(approach!==dest&&line(p.x,p.z,X(approach),Z(approach))){
        target.x=X(approach);target.z=Z(approach);return true;
      }
    }
    const next=mask===chase?pursue:exit;
    let i=slot(p.x,p.z);
    if(next[i]<0){
      if(!(blocked[i]&mask))return false;
      // Standing up or restoring furniture can leave a root in the
      // padded clearance. Step out, never across a disconnected aisle.
      let best=.25**2;
      for(let j=toZ(p.z-.25);j<=toZ(p.z+.25);j++)for(let k=toX(p.x-.25);k<=toX(p.x+.25);k++){
        const v=j*cols+k,d=(p.x-X(v))**2+(p.z-Z(v))**2;
        if(next[v]>=0&&d<best){i=v;best=d}
      }
      if(next[i]<0)return false;
    }
    // Aim beyond the next cell when possible, instead of rotating through
    // eight discrete headings or cutting over the foot of a chaise longue.
    for(let k=0;k<8&&next[i]!==i;k++){
      const v=next[i];if(!line(p.x,p.z,X(v),Z(v),mask))break;i=v;
    }
    target.x=X(i);target.z=Z(i);return true;
  }
  function move(p,x,z,distance){
    refresh();
    if(!aim(p,x,z,chase))return 0;
    const dx=target.x-p.x,dz=target.z-p.z,d=Math.hypot(dx,dz);
    if(d<1e-5)return 0;
    const step=Math.min(distance,d);
    p.x+=dx*step/d;p.z+=dz*step/d;
    return step;
  }
  function recoil(p,dx,dz){
    if(!dx&&!dz)return;
    refresh();
    // A chair can catch one hip. Preserve the tangential component of
    // the impulse but never push the root across a blocked cell.
    if(line(p.x,p.z,p.x+dx,p.z+dz)){p.x+=dx;p.z+=dz}
    else if(dx&&line(p.x,p.z,p.x+dx,p.z))p.x+=dx;
    else if(dz&&line(p.x,p.z,p.x,p.z+dz))p.z+=dz;
  }
  function land(at,dx,dz){
    // Resolve the flight along the floor raster. Its 33 cm clearance is
    // measured at cell centres, not at the boundary between two cells.
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/cell));
    for(let i=0;i<steps;i++)recoil(at,dx/steps,dz/steps);
    const k=slot(at.x,at.z);
    at.x=X(k);at.z=Z(k);
  }
  function track(p){if(!p.escaped&&!runners.includes(p))runners.push(p)}
  function priority(p){
    const s=stairs.progress(p);
    return s===-Infinity?order[slot(p.x,p.z)]+4:-s;
  }
  function escape(p,distance,feet){
    if(p.escaped)return 0;
    track(p);
    if(p.waiting){
      if(!stairs.visible(p)){
        p.waiting=false;p.escaped=true;runners.splice(runners.indexOf(p),1);
      }
      return 0;
    }
    p.floor=stairs.floorAt(p.x,p.z,p.floor);
    const s=stairs.progress(p),inside=s===-Infinity,landing=s>=stairs.end-1e-5;
    if(landing)stairs.park(p,runners,target);
    else if(inside){
      refresh();
      if(blocked[door]&flee){dirty=true;return 0}
      if(!routed){flood(exit,door,flee);routed=true}
      if(!aim(p,X(door),Z(door),flee))return 0;
    }else stairs.aim(s,target);
    let dx=target.x-p.x,dz=target.z-p.z,d=Math.hypot(dx,dz);
    if(d<1e-6){if(landing)p.waiting=true;return 0}
    // Lean away from a visitor in the path, but keep making forward
    // progress even when they stand in the only door or on a narrow tread.
    if((inside||s<stairs.end-.36)&&Math.abs(feet.y-eyeHeight-p.floor)<1.6){
      const x=feet.x-p.x,z=feet.z-p.z,along=(x*dx+z*dz)/d,side=(z*dx-x*dz)/d;
      if(along>0&&along<1.18&&Math.abs(side)<.54){
        const offset=(side<0?1:-1)*Math.min(inside ? .55 : .15,.54-Math.abs(side));
        const a=p.x+(dx*Math.min(d,.63)-dz*offset)/d,b=p.z+(dz*Math.min(d,.63)+dx*offset)/d;
        if(!inside||line(p.x,p.z,a,b,flee)){dx=a-p.x;dz=b-p.z;d=Math.hypot(dx,dz)}
      }
    }
    // The first root down the flow field has right of way, independent of
    // animation update order. A slower runner can set the pace at the jamb.
    for(const q of runners){
      if(q===p||Math.abs(q.floor-p.floor)>1.86)continue;
      const x=q.x-p.x,z=q.z-p.z,gap=x*x+z*z;
      if(gap>=(.62+distance)**2||x*dx+z*dz<=0||priority(q)>=priority(p))continue;
      distance=Math.min(distance,Math.max(0,Math.sqrt(gap)-.62));
    }
    const y=p.floor,rise=inside?0:stairs.floorAt(p.x+dx,p.z+dz,y)-y;
    const fraction=Math.min(1,distance/(rise?Math.hypot(d,rise):d));
    p.x+=dx*fraction;p.z+=dz*fraction;
    p.floor=stairs.floorAt(p.x,p.z,y);
    if(landing&&fraction===1)p.waiting=true;
    return p.floor===y?d*fraction:Math.hypot(d*fraction,p.floor-y);
  }
  return {move,recoil,land,escape,track,floorAt:stairs.floorAt,invalidate(restoring=false){
    dirty=true;if(restoring)runners.length=0;
  }};
}
