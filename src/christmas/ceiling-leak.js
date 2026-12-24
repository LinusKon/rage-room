// Slab coordinates, in metres. The spa overhangs the *side* of the short
// flat. Travel inside the concrete first: no falling water over the street
// or stair. Outlets follow the real 1.467 x 1.307 m plaster bays downstairs.
const joints=[], mouths=[];
function joint(from,x,z,...outlets){
  const dx=x-from.x,dz=z-from.z,length=Math.abs(dx||dz);
  joints.push({x:from.x,z:from.z,dx,dz,length,start:from.distance});
  for(const at of outlets){
    const u=dx?at:from.x,v=dz?at:from.z;
    mouths.push({x:u,z:v,alongX:!!dx,distance:from.distance+Math.abs(u-from.x||v-from.z)});
  }
  return {x,z,distance:from.distance+length};
}
const edge=joint({x:7.43,z:1.22,distance:0},2.2,1.22);
const east=joint(edge,2.2,2.317);
const table=joint(east,.733,2.317,1.93,1.24,.74);
const centre=joint(table,.733,3.623,2.89,3.47);
const gifts=joint(centre,-.733,3.623,.41,-.24,-.69);
const tree=joint(gifts,-.733,4.93,4.07,4.42,4.85);
joint(tree,-1.99,4.93,-1.13,-1.48,-1.81);
const sofa=joint(centre,.733,4.93,4.25,4.93);
joint(sofa,1.97,4.93,1.21,1.87);
const supper=joint(sofa,.733,6.237,5.82);
joint(supper,2.08,6.237,1.38,1.98);
const shelf=joint(table,-.733,2.317,.12,-.71);
joint(shelf,-.733,1.08,1.28);
joint(shelf,-1.99,2.317,-1.61);
const desk=joint(table,.733,-1.90,1.51,.18,-1.12,-1.87);
const bed=joint(desk,-.733,-1.90,.08,-.73);
joint(bed,-2.09,-1.90,-1.91);
const sill=joint(bed,-.733,-3.275,-2.66);
joint(sill,-2.07,-3.275,-1.33,-2.01);
joint(sill,1.76,-3.275,.52,1.48);

const far=Math.max(...joints.map(j=>j.start+j.length));
const share=.16,flight=6; // 6 x 125 ms for a full storey under gravity
const dry={source:0,front:0,litres:0,rate:0,landed:0,outlets:0,tail:0,step:0,
  steam:0,hotX:0,hotY:0,hotZ:0,quenched:0,drenched:false,extinguished:false};

export function ceilingLeak(){
  const state={...dry};
  const empty={flow:0,load:0,hit:0,fall:0,pulse:false,age:0,gap:0,accent:0,reach2:0};
  const taps=mouths.map((m,i)=>({...m,weight:.54+(i*17%31)/31,...empty}));
  const drops=new Float64Array(flight*taps.length);
  let hottest=0,runoff=0;
  function spread(){
    // Only a broad flood can bridge the dry strips between outlets. As
    // the last bays fill, let the connected fronts sweep the room before
    // taking the fully drenched shortcut. Keep the per-cell test cheap.
    if(!state.landed||state.drenched)return;
    const fill=Math.max(0,Math.min((state.landed-16)/16,state.front/far));
    runoff=3.8*fill*fill*fill;
    for(const t of taps){
      const local=t.load?Math.min(2.25,.034+1.5*t.load):0;
      t.reach2=local&&runoff?(Math.sqrt(local)+runoff)**2:local;
    }
  }
  function supply(water){
    if(water?.seepage>state.source)state.source=water.seepage;
  }
  function moving(){return state.litres<state.source*share||state.tail>0||state.steam>0}
  function advance(dt){
    hottest=0;
    if(state.steam)state.steam=Math.max(0,state.steam-dt/18);
    const total=state.source*share,reserve=total-state.litres;
    if(!reserve&&!state.tail)return;
    // Capillary travel stops short on small spills. Larger breaches feed a
    // broad sheet first, then individual beads as the head drops to zero.
    state.front=Math.min(far,mouths[0].distance+.1+2.4*Math.sqrt(total),state.front+2.25*dt);
    if(state.front<=mouths[0].distance)return;
    const volume=Math.min(reserve,dt*Math.min(5.6,.045*reserve+.089*Math.sqrt(reserve)));
    state.rate=volume/dt;
    state.litres=volume===reserve?total:state.litres+volume;
    let sum=0;
    state.outlets=0;
    for(const t of taps){
      t.flow=t.weight*Math.min(1,Math.max(0,(state.front-t.distance)*1.8));
      sum+=t.flow;
      if(t.flow&&volume)state.outlets++;
    }
    const start=state.step*taps.length;
    for(let i=0;i<taps.length;i++){
      const t=taps[i];
      t.flow*=state.rate/sum;
      const landed=drops[start+i];
      drops[start+i]=t.flow*dt;
      // Coalesce arrivals for both the audible slap and its crown. The
      // quota is measured in whole heat ticks, never presentation frames.
      t.age+=dt;
      t.pulse=landed>0&&(!t.hit||t.age>=t.gap);
      t.hit=landed/dt;
      t.load+=landed;
      if(t.pulse){
        const phase=t.load*17.13+i*.618;
        const beats=2+Math.floor((phase-Math.floor(phase))*3);
        t.gap=dt*(beats+Math.max(0,Math.ceil(2-40*t.hit)));
        t.age=0;
        t.accent=t.hit;
      }
      t.fall=t.flow?Math.min(.75,t.fall+dt):0;
      state.landed+=landed;
    }
    state.step=(state.step+1)%flight;
    state.tail=volume?flight+1:state.tail-1;
    if(!state.tail)state.landed=state.litres;
    state.drenched=state.landed>=32&&state.front>=far;
    spread();
  }
  function wet({x,z}){
    if(state.drenched)return true;
    if(!state.landed)return false;
    // The pantry receives runoff around its door, not through its wall.
    if(z>6.56&&x>.08){
      const dx=x-.08,dz=z-6.56;
      return dx*dx+dz*dz<runoff*runoff;
    }
    for(const t of taps){
      if(!t.reach2||(z<.93)!==(t.z<.93))continue;
      const dx=x-t.x,dz=z-t.z;
      if(dx*dx+dz*dz<t.reach2)return true;
    }
    return false;
  }
  function quench({at,flame}){
    state.quenched++;
    state.steam=Math.min(1,state.steam+.14+.32*flame);
    if(flame>hottest){
      hottest=flame;
      state.hotX=at.x;state.hotY=at.y;state.hotZ=at.z;
    }
  }
  function snapshot(){
    if(!state.source)return null;
    return {state:{...state},drops:drops.slice(),taps:taps.map(({flow,hit,load,fall,pulse,age,gap,accent})=>
      ({flow,hit,load,fall,pulse,age,gap,accent}))};
  }
  function restore(s){
    Object.assign(state,s?.state??dry);
    if(s)drops.set(s.drops);else drops.fill(0);
    for(let i=0;i<taps.length;i++){
      const t=taps[i];
      Object.assign(t,s?s.taps[i]:empty);
    }
    spread();
  }
  return {state,joints,taps,supply,moving,advance,wet,quench,snapshot,restore};
}
