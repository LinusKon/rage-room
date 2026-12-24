import {Vector3,MathUtils} from 'three';
import {ceilingLeak} from './ceiling-leak.js';

// Conduction between neighbouring patches and a bounded, rising plume. The
// grid is an index, not a voxel world: empty air never becomes a fuel cell.
const tick=.125, pitch=.42;
const bucket=v=>Math.floor(v/pitch);
// Wrap far-away debris into the same bins. Distances are always tested in
// world space; neither a falling shard nor a rewind can grow the index.
const column=(x,z)=>(x&31)+((z&63)<<5);
const address=(x,y,z)=>column(x,z)+((y&15)<<11);
const clamp=x=>Math.min(1,Math.max(0,x));
const canVanish=new Set(['bough','trunk','wreath','swag','holly','cone','stocking','cuff','ribbon','bow','tag',
  'gift','lid','chain','lantern','rosette','drawer','gable','calendar','shelf','prepLeg','prepTop','board','wire']);

// Preserve the rest-space pattern on a moving shard. At a through-cut the
// chart travels with the piece which retained the most nearby stock.
function locate(c){
  const {part,rest,at}=c;
  if(part.shards!==c.split){
    c.split=part.shards;c.carrier=part;
    let best=Infinity;
    for(const leaf of part.shards??[]){
      const d=leaf.mesh.geometry.boundingBox.distanceToPoint(rest);
      if(d<best){best=d;c.carrier=leaf}
    }
  }
  const mesh=c.carrier.mesh;
  if(part.drape){
    const {position,fibreRest}=mesh.geometry.attributes;
    if(c.fibre!==fibreRest){
      c.fibre=fibreRest;
      let best=Infinity;
      for(let j=0;j<fibreRest.count;j++){
        const d=at.fromBufferAttribute(fibreRest,j).distanceToSquared(rest);
        if(d<best){best=d;c.thread=j}
      }
    }
    at.fromBufferAttribute(position,c.thread);
  }else at.copy(rest);
  at.applyMatrix4(mesh.matrix);
}

function patches(atlas,parts){
  const cells=[];
  for(const chart of atlas.charts){
    const {slot,box,nx,ny,u,v,du,dv,offset,thin,type}=chart;
    const part=parts[slot],center=box.getCenter(new Vector3()),size=box.getSize(new Vector3());
    size[u]=du;size[v]=dv;
    const half=size.multiplyScalar(.5).min(new Vector3(.136,.152,.136));
    const tree=type==='needles'||type==='resin';
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      const rest=center.clone();rest[u]=box.min[u]+du*(i+.5);rest[v]=box.min[v]+dv*(j+.5);
      const k=cells.length;
      cells.push({k,part,chart,half,rest,at:rest.clone(),carrier:part,split:null,tree,
        salt:((Math.imul(k+31,2654435761)>>>0)/4294967296),
        foot:thin==='y'?half.y:0,pixel:2*(offset+j*atlas.width+i),flame:0});
    }
  }
  return cells;
}

function blockers(parts){
  const columns=[];
  // The widest possible transfer is two patch half-widths plus a branch's
  // reach. Reject distant partitions once, not per neighbouring pair.
  const margin=.136*2+.24;
  for(const p of parts){
    if(!p||p.role!=='wall'&&p.role!=='window'&&p.role!=='showerScreen')continue;
    const axis=p.size.x<p.size.z?'x':'z',across=axis==='x'?'z':'x';
    if(p.size[across]<.22||p.size.y<.22)continue;
    const wall={p,axis,across,cut:p.center[axis]};
    for(let x=bucket(p.box.min.x-margin);x<=bucket(p.box.max.x+margin);x++)
      for(let z=bucket(p.box.min.z-margin);z<=bucket(p.box.max.z+margin);z++)
        (columns[column(x,z)]??=[]).push(wall);
  }
  return columns;
}
function blocked(walls,a,b){
  if(!walls)return false;
  for(const {p,axis,across,cut} of walls){
    if((a[axis]-cut)*(b[axis]-cut)>=0||p.loose)continue;
    const f=(cut-a[axis])/(b[axis]-a[axis]);
    const w=MathUtils.lerp(a[across],b[across],f),y=MathUtils.lerp(a.y,b.y,f);
    if(w>=p.box.min[across]&&w<=p.box.max[across]&&y>=p.box.min.y&&y<=p.box.max.y)return true;
  }
  return false;
}

export function combustion(atlas,parts,consume,ceiling=ceilingLeak()){
  const leak=ceiling.state;
  const cells=patches(atlas,parts),walls=blockers(parts),n=cells.length;
  const heat=new Float32Array(n),age=new Float32Array(n),incoming=new Float32Array(n);
  const grid=new Int32Array(32*16*64),next=new Int32Array(n),active=[],spent=[];
  const remaining=new Uint16Array(parts.length);
  for(const chart of atlas.charts)remaining[chart.slot]=chart.nx*chart.ny;
  const wicks=parts.filter(p=>p?.winter?.type==='wax').map(p=>({p,at:new Vector3(),
    rest:new Vector3(...p.winter.lights[0].at).addScaledVector(new Vector3(0,1,0),-.014),seconds:0}));
  const wicksByPart=new Map(wicks.map(w=>[w.p,w]));
  const signal=parts.find(p=>p?.broadcast).broadcast;
  let carry=0,time=0,awake=false,scars=0,crown=0,peak=0,first=null,treeAt=0,flash=0,revision=0;
  let warm=false,visiting=false,coals=0;
  // Track the ceiling layer even before the upstairs rooms are mounted.
  // A banked ember smokes less than open flame; neither hot wax nor a
  // historical ignition is a source. Vent the residue in at most 7 seconds.
  let smoke=0,previousSmoke=0;
  function ventilate(){
    previousSmoke=smoke;
    if(!active.length){
      smoke=Math.max(0,smoke-tick/7);
      return;
    }
    const load=active.length-.8*coals;
    const target=.28+.72*load/(14+load);
    smoke+=(target-smoke)*tick/(target>smoke?4:9);
  }
  function loftSmoke(){
    return previousSmoke+(smoke-previousSmoke)*(carry/tick);
  }
  function supply(water){
    visiting=!!water;
    ceiling.supply(water);
  }

  function index(){
    grid.fill(-1);
    // Only unignited stock receives heat. A spent chart cannot make the
    // neighbourhood of a later fire more expensive to traverse.
    for(let k=0;k<n;k++){
      if(age[k])continue;
      const c=cells[k];
      if(c.part.ash)continue;
      locate(c);
      const {x,y,z}=c.at,key=address(bucket(x),bucket(y),bucket(z));
      next[k]=grid[key];grid[key]=k;
    }
  }
  function candle(w){
    // The wick moves with the cylinder. No timer ignites the tree; a candle
    // tumbling through air or lying on an isolated metal surface can go out.
    w.seconds+=tick;
    const {p,at}=w;
    at.copy(w.rest).applyMatrix4(p.mesh.matrix);
    if(p.mesh.matrix.elements[5]>.72)return;
    const x=bucket(at.x),y=bucket(at.y),z=bucket(at.z),near=walls[column(x,z)];
    let nearest=-1,distance=.084**2;
    for(let i=x-1;i<=x+1;i++)for(let l=z-1;l<=z+1;l++)for(let j=y-1;j<=y+1;j++){
      for(let k=grid[address(i,j,l)];k>=0;k=next[k]){
        const c=cells[k];
        const dx=Math.max(0,Math.abs(c.at.x-at.x)-c.half.x),dz=Math.max(0,Math.abs(c.at.z-at.z)-c.half.z);
        const dy=Math.max(0,Math.abs(c.at.y-at.y)-c.half.y);
        const d=dx*dx+dy*dy+dz*dz;
        if((d<distance||d===distance&&k<nearest)&&!blocked(near,at,c.at)){distance=d;nearest=k}
      }
    }
    if(nearest>=0)incoming[nearest]+=1.24;
  }
  function radiate(c){
    const {at:a,half,tree,flame,chart}=c;
    // A burning branch can light the one above it, not the whole crown
    // in one tick. Several overlapping needle charts share the same air.
    const lift=tree?.57:chart.height*.78,reach=tree?.24:.146;
    const x=bucket(a.x),z=bucket(a.z),low=bucket(a.y-.39),high=bucket(a.y+lift+.29);
    const near=walls[column(x,z)],power=flame*(tree?2.08:1.05);
    const rx=half.x+.136+reach,rz=half.z+.136+reach;
    const right=bucket(a.x+rx),back=bucket(a.z+rz);
    for(let i=bucket(a.x-rx);i<=right;i++)for(let l=bucket(a.z-rz);l<=back;l++)for(let j=low;j<=high;j++){
      for(let k=grid[address(i,j,l)];k>=0;k=next[k]){
        const q=cells[k],b=q.at;
        if(incoming[k]>=(q.tree?1.16:2.6))continue;
        const dx=Math.max(0,Math.abs(b.x-a.x)-half.x-q.half.x),dz=Math.max(0,Math.abs(b.z-a.z)-half.z-q.half.z);
        const sy=b.y-a.y,dy=Math.max(0,Math.abs(sy)-half.y-q.half.y);
        const d2=(dx*dx+dz*dz)/(reach*reach)+(dy/(sy>0?lift:.109))**2;
        if(d2>=1||c.part!==q.part&&blocked(near,a,b))continue;
        // Shared edges conduct better than corners. A tall flame heats the
        // next branch faster than it can ignite wet, varnished floorboards.
        const overlap=Math.abs(b.x-a.x)+Math.abs(b.z-a.z);
        const weight=overlap>.275?.49:1;
        incoming[k]+=power*(1-d2)*weight;
      }
    }
  }
  // Retain a scattering of deep embers during the visit, not a frozen
  // blaze. Decorative loads still exhaust and the unmounted flat burns out.
  function banked(c){
    return visiting&&c.salt<.024&&!c.part.winter&&
      (c.chart.type==='parquet'||c.chart.type==='timber')&&age[c.k]>=c.chart.life*(.81+3*c.salt);
  }
  function paint(c){
    // Negative age is a quenched patch: keep its exact char, never advance
    // its fuel to exhaustion or put the damaged stock back in the heat grid.
    const {k,chart,pixel,salt,part}=c,t=age[k],f=Math.abs(t)/chart.life;
    const char=t?clamp(.26+f*1.75):Math.min(.21,heat[k]*.23);
    let strength=clamp(t/(c.tree?.88:1.19))*clamp((1-f)*3.5)*(.72+salt*.28);
    c.coal=!!strength&&banked(c);
    if(c.coal)strength*=.64+.25*Math.sin(time*(1.4+salt*51)+c.k);
    c.flame=strength;
    if(t&&part.study==='tv'&&(part.role==='circuit'||part.role==='backlight'))signal.failed=true;
    if(strength&&!part.ash){
      active.push(c);
      if(c.coal)coals++;
      if(c.tree)crown++;
    }
    const ink=Math.round(char*255),glow=Math.round(255*Math.max(strength,clamp(heat[k])*.42));
    if(atlas.data[pixel]===ink&&atlas.data[pixel+1]===glow)return false;
    atlas.data[pixel]=ink;atlas.data[pixel+1]=glow;
    return true;
  }
  function unbind(c){
    // A retired leaf can carry an entire discarded split and its GPU skin.
    c.split=null;c.carrier=c.part;c.fibre=null;
  }
  function step(){
    time+=tick;revision++;
    ventilate();
    if(ceiling.moving())ceiling.advance(tick);
    if(leak.landed){
      for(const w of wicks)if(w.seconds<7&&!w.p.shards){
        w.at.copy(w.rest).applyMatrix4(w.p.mesh.matrix);
        if(ceiling.wet(w.at))w.seconds=7;
      }
    }
    // An empty flat can drip for a minute after the last ember goes out.
    // Don't traverse or repaint the entire atlas just to advance the water.
    if(!active.length&&!warm&&!flash&&!pending()){
      awake=ceiling.moving()||smoke>0||previousSmoke>0;
      if(!awake)carry=0;
      return false;
    }
    incoming.fill(0);
    if(active.length>coals||pending()){
      index();
      for(const w of wicks)if(w.p.loose&&!w.p.shards&&w.seconds<7)candle(w);
    }
    for(const source of active){
      locate(source);
      if(!source.coal&&(!leak.landed||!ceiling.wet(source.at)))radiate(source);
    }
    const failed=signal.failed,quenched=leak.quenched;
    let dirty=false;
    warm=false;active.length=spent.length=crown=coals=0;
    for(let k=0;k<n;k++){
      if(!age[k]&&!heat[k]&&!incoming[k])continue;
      const c=cells[k],{chart,part}=c;
      if(age[k]<0||age[k]>=chart.life)continue;
      if(leak.landed&&ceiling.wet(c.at)){
        if(age[k]){
          ceiling.quench(c);age[k]=-age[k];unbind(c);
        }else if(heat[k]){
          heat[k]=0;scars--;
        }else continue;
      }else if(age[k]){
        if(!banked(c))age[k]+=tick;
        // A joint fails only once, on the last exhausted patch of its
        // intact chart. Existing shards keep their own physical stock.
        if(age[k]>=chart.life){
          unbind(c);
          if(--remaining[chart.slot]===0&&part.winter&&!part.shards&&!part.ash&&canVanish.has(part.winter.type))
            spent.push(part);
        }
      }else{
        const rate=Math.min(c.tree?1.16:2.6,incoming[k]);
        const before=heat[k];
        heat[k]=Math.max(0,before+tick*(rate?rate/chart.delay:-.28));
        if(!before&&heat[k])scars++;
        if(!heat[k]&&before)scars--;
        if(heat[k]>=.91+c.salt*.18){
          heat[k]=0;age[k]=tick;
          first??={part:part.winter?.key??part.role,at:time};
          leak.extinguished=false;
          if(c.tree&&!treeAt)treeAt=time;
        }else if(heat[k])warm=true;
      }
      if(paint(c))dirty=true;
    }
    peak=Math.max(crown,peak);
    atlas.update(scars>0,dirty);
    atlas.soot.settle(active,tick);
    if(spent.length)consume(spent);
    flash=clamp(.82*flash+.18*clamp(crown/172));
    if(leak.quenched>quenched&&!active.length)leak.extinguished=true;
    awake=warm||!!active.length||flash>.005||pending();
    if(!awake){
      flash=0;
      for(const c of cells)unbind(c);
      awake=ceiling.moving()||smoke>0||previousSmoke>0;
      if(!awake)carry=0;
    }
    // A melted backlight also needs a display tick in a stationary room.
    return spent.length>0||signal.failed!==failed;
  }
  function pending(){return wicks.some(w=>w.p.loose&&!w.p.shards&&w.seconds<7)}
  function advance(dt,rate){
    if(!awake&&!pending()&&!ceiling.moving())return false;
    // The QA time lapse applies only after the wick has gone out. The candle
    // falls, rolls, heats its actual contact and dies at the normal rate.
    awake=true;carry+=dt*(rate>1&&!pending()?rate:1);
    let changed=false;
    while(carry>=tick&&awake){carry-=tick;changed=step()||changed}
    return changed;
  }
  function snapshot(){
    if(!time&&!carry&&!leak.source)return null;
    return {time,carry,peak,flash,first,treeAt,awake,warm,visiting,smoke,previousSmoke,ceiling:ceiling.snapshot(),heat:heat.slice(),age:age.slice(),
      soot:atlas.soot.snapshot(),wicks:wicks.map(w=>w.seconds)};
  }
  function restore(s){
    time=s?.time??0;carry=s?.carry??0;peak=s?.peak??0;flash=s?.flash??0;first=s?.first??null;treeAt=s?.treeAt??0;awake=s?.awake??false;
    warm=s?.warm??false;visiting=s?.visiting??false;ceiling.restore(s?.ceiling);
    smoke=s?.smoke??0;previousSmoke=s?.previousSmoke??0;
    if(s){heat.set(s.heat);age.set(s.age)}else{heat.fill(0);age.fill(0)}
    wicks.forEach((w,i)=>{w.seconds=s?.wicks[i]??0});
    atlas.soot.restore(s?.soot);
    revision++;active.length=spent.length=scars=crown=coals=0;signal.failed=false;
    remaining.fill(0);
    for(const c of cells){
      unbind(c);
      if(age[c.k]<c.chart.life)remaining[c.chart.slot]++;
      if(age[c.k]||heat[c.k])scars++;
      paint(c);
    }
    atlas.update(scars>0);
    for(const c of active)locate(c);
  }
  function status(){
    const touched=new Set();let native=0;
    for(const c of cells)if(age[c.k]){touched.add(c.part.winter?.type??c.part.role);if(!c.part.winter)native++}
    return {time,first,ignited:!!first,leak:{...leak},scars,native,touched:[...touched],burning:active.length,coals,crown,peak,treeAt,
      loftSmoke:loftSmoke(),awake:awake||pending()||ceiling.moving(),
      ash:parts.filter(p=>p?.ash).length,fallen:wicks.filter(w=>w.p.loose&&w.seconds<7&&!w.p.shards).length};
  }
  return {advance,restore,snapshot,active,status,supply,leak,get ignited(){return !!first},get loftSmoke(){return loftSmoke()},
    get awake(){return awake||pending()||ceiling.moving()},get flash(){return flash},get revision(){return revision},
    get time(){return time+carry},get fraction(){return Math.min(1,carry/tick)},wick:p=>wicksByPart.get(p).seconds<7&&!p.shards};
}
