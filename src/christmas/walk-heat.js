// Downstairs only. Use the simulation's live fuel patches, not their original
// parent boxes, the smoke volume, or a timer following the first ignition.
const pitch=.105,limit=18,width=limit*2+1,origin=limit*(width+1);
const offsets=[1,-1,width,-width,width+1,width-1,1-width,-1-width];
export const retreatReach=Math.SQRT2*limit*pitch;

export function heatGuard(radius,headroom,entry,clipBox){
  const nearby=[],queue=new Uint16Array(width*width),first=new Int16Array(queue.length);
  let version=-1,cx=0,cz=0,count=0,goal=false,gx,gz;
  function sync(burn,x,z){
    if(version===burn.revision&&Math.abs(cx-x)<.5&&Math.abs(cz-z)<.5)return;
    version=burn.revision;cx=x;cz=z;count=0;goal=false;
    // Include the whole escape search and a running stride beyond the cache.
    const reach=limit*pitch+1.35;
    for(const {at,half,foot,chart,flame,tree,part} of burn.active){
      if(!flame||Math.abs(at.x-x)>reach||Math.abs(at.z-z)>reach)continue;
      const {min,max}=nearby[count++]??={min:{},max:{}};
      const root=at.y+foot,skirt=.025+.055*flame;
      min.x=at.x-half.x-skirt;max.x=at.x+half.x+skirt;
      min.z=at.z-half.z-skirt;max.z=at.z+half.z+skirt;
      min.y=root-Math.max(half.y,.06);
      const height=tree&&part.loose?.47:chart.height;
      max.y=Math.min(2.735,root+height*(.54+.78*flame));
    }
  }
  function hot(x,z,y){
    for(let i=0;i<count;i++){
      const {min,max}=nearby[i];
      if(max.y<=y||min.y>=y+headroom)continue;
      const a=Math.max(min.x-x,0,x-max.x),b=Math.max(min.z-z,0,z-max.z);
      if(a*a+b*b<radius*radius)return true;
    }
    return false;
  }
  function clip(x,z,dx,dz,y,t){
    for(let i=0;i<count;i++){
      const box=nearby[i];
      if(box.max.y>y&&box.min.y<y+headroom)t=clipBox(x,z,dx,dz,box,t);
    }
    return t;
  }
  // Grow a local wave only if fire *overtakes* the player. Each link must
  // fit the real swept body, including railings, doors and moving obstacles.
  // Prefer the nearest dry edge; break close ties towards the apartment exit.
  // Keep only the first hop: neither a door nor a burning shard stays put.
  function plan(x,z,level,floor,sweep,raised){
    const ex=(entry?.x??x)-x,ez=(entry?.z??z)-z,d=Math.hypot(ex,ez)||1;
    first.fill(0);first[origin]=origin;queue[0]=origin;
    let end=1,best=Infinity,escape=0,front=0,progress=0;
    for(let i=0;i<end;i++){
      const k=queue[i],u=k%width-limit,v=Math.floor(k/width)-limit;
      const a=x+u*pitch,b=z+v*pitch,h=k===origin||raised?level:floor(a,b);
      for(const offset of offsets){
        const j=k+offset;
        if(first[j])continue;
        const m=j%width-limit,n=Math.floor(j/width)-limit;
        const dx=(m-u)*pitch,dz=(n-v)*pitch,base=floor(x+m*pitch,z+n*pitch);
        const next=raised?Math.max(level,base):base;
        if(!Number.isFinite(next)||Math.abs(next-h)>.21||sweep(a,b,dx,dz,h)<1)continue;
        first[j]=k===origin?j:first[k];
        const gain=(ex*m+ez*n)/d;
        if(!hot(x+m*pitch,z+n*pitch,next)){
          const cost=Math.hypot(m,n)-.2*gain;
          if(cost<best){best=cost;escape=first[j]}
        }else if(Math.abs(m)===limit||Math.abs(n)===limit){
          // A very broad front can cover the search. Only advance along a
          // verified path towards the exit; never jump to a distant spawn.
          if(gain>progress){progress=gain;front=first[j]}
        }else if(!escape)queue[end++]=j;
      }
    }
    const target=escape||front;
    if(!target)return false;
    gx=x+(target%width-limit)*pitch;gz=z+(Math.floor(target/width)-limit)*pitch;
    return true;
  }
  function retreat(x,z,level,dt,floor,sweep,advance,raised){
    if(!goal)goal=plan(x,z,level,floor,sweep,raised);
    if(!goal)return;
    const dx=gx-x,dz=gz-z,portion=Math.min(1,dt*2.35/Math.hypot(dx,dz));
    const blocked=advance(dx*portion,dz*portion,true);
    if(blocked||portion===1)goal=false;
  }
  function clear(){goal=false}
  return {sync,hot,clip,retreat,clear,get planning(){return !goal}};
}
