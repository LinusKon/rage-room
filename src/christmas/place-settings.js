import {Vector3} from 'three';
import {distanceToSkin} from './loft-fracture-support.js';

// The foot of a dish can leave a vibrating board without severing its joint.
// Keep the plate and what it carries together for this short vertical flight.
// Actual loss of the bearing hands both back to the normal rigid-body solver.
export function placeSettings({chips}){
  const tables=new WeakMap(),stacks=new WeakMap(),flights=new Map();
  const point=new Vector3(),spin=new Vector3(),velocity=new Vector3();
  const gravity=9.81;

  function register(p,parents){
    if(parents.length!==1)return;
    const parent=parents[0],stack=stacks.get(parent);
    if(stack){
      p.winter.springing=true;
      stack.items.push(p);stacks.set(p,stack);return;
    }
    const saucer=p.kind==='ceramic'&&p.size.y<=.55*Math.min(p.size.x,p.size.z);
    const cup=p.winter.type==='holder'&&parent.role==='desk';
    if(!(saucer||cup)||parent.kind!=='wood'||parent.size.y>.4*Math.min(parent.size.x,parent.size.z)||
      Math.abs(parent.box.max.y-p.box.min.y)>.018)return;
    p.winter.springing=true;
    const load={table:parent,dish:p,items:[p]};
    stacks.set(p,load);
    let places=tables.get(parent);
    if(!places)tables.set(parent,places=[]);
    places.push(load);
  }

  function after(p,hit){
    const places=tables.get(p);
    if(!places||hit.rehit||hit.landing||hit.tool!=='mallet'&&hit.tool!=='cane')return;
    for(const load of places){
      const {dish,items}=load;
      if(dish.loose||items.some(item=>item.shards))continue;
      const arm=point.subVectors(dish.center,hit.point).setY(0);
      const reach=.56+.5*Math.min(dish.size.x,dish.size.z);
      const force=1-arm.lengthSq()/(reach*reach);
      if(force<=0)continue;
      let mass=0;
      for(const item of items)if(!item.loose)mass+=item.weight;
      const speed=(hit.tool==='mallet'?.91:.73)*Math.sqrt(force/(.66+.5*mass));
      flights.set(load,{height:0,speed});
    }
  }

  function lift(load,height){
    for(const p of load.items){
      if(p.loose)continue;
      p.mesh.matrix.copy(p.fit);
      p.mesh.matrix.elements[13]+=height;
      p.mesh.matrixWorldNeedsUpdate=true;
    }
  }

  // Draw once per frame, including the paused preview after setMode()
  // has restored the bind poses. Rapier already owns the saved colliders.
  function draw(){
    for(const [load,f] of flights)lift(load,f.height);
  }

  function step(dt){
    if(!flights.size)return false;
    for(const [load,f] of flights){
      f.height+=(f.speed-.5*gravity*dt)*dt;
      f.speed-=gravity*dt;
      if(f.height<=0||load.dish.loose){
        flights.delete(load);f.height=0;
        lift(load,0);
      }
      for(const p of load.items)if(!p.loose){
        point.copy(p.center);point.y+=f.height;
        chips.world.getRigidBody(p.handle).setTranslation(point,true);
      }
    }
    return true;
  }

  // A rotating panel carries a load downslope. Sample the actual released
  // section beneath the foot, not the tip direction of the tool or a leg ID.
  function released(p){
    const load=stacks.get(p);
    if(!load||p.shards||p.ash)return;
    const {dish,table}=load;
    if(dish!==p){
      if(dish.loose&&!dish.shards&&!dish.ash){
        chips.world.getRigidBody(dish.handle).linvel(velocity);
        chips.world.getRigidBody(p.handle).setLinvel(velocity,true);
      }
      return;
    }
    let bearing=table;
    if(table.shards){
      let nearest=.035;
      bearing=null;
      point.copy(p.center);point.y=table.box.max.y;
      for(const q of table.shards)if(q.loose){
        const d=distanceToSkin(q.mesh.geometry,point,nearest,true);
        if(d<nearest){nearest=d;bearing=q}
      }
    }
    if(!bearing?.loose||bearing.ash)return;
    const body=chips.world.getRigidBody(bearing.handle);
    body.angvel(spin);body.linvel(velocity);
    // The plate is on the lip, not at the fragment's centre. Inherit the
    // velocity there before integrating the first fifth-second of slope.
    body.worldCom(point);
    point.subVectors(p.center,point);
    point.y=p.box.min.y-p.center.y+point.y;
    velocity.add(point.crossVectors(spin,point));
    const slide=.5*gravity*.2**2, fall=Math.max(-.78,Math.min(0,velocity.y));
    velocity.set(.4*velocity.x-slide*spin.z,0,.4*velocity.z+slide*spin.x).clampLength(0,.56);
    velocity.y=fall+(flights.get(load)?.speed??0);
    chips.world.getRigidBody(p.handle).setLinvel(velocity,true);
  }

  return {register,after,step,draw,released,
    snapshot:()=>Array.from(flights,([load,f])=>[load,{...f}]),
    restore(saved){
      flights.clear();
      for(const [load,f] of saved)flights.set(load,{...f});
    },
    status:()=>Array.from(flights,([{dish},f])=>({key:dish.winter.key,height:f.height,speed:f.speed})),
  };
}
