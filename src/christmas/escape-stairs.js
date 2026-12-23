import * as T from 'three';

// Same leading-edge ramp as landing.pitch. A tread projects 23 mm beyond
// its riser. The upper flight runs towards +X, the lower one towards -X.
const run=.295,nose=.023,steps=8;
const middle=4.835,radius=.795,bend=Math.PI*radius;
const north=3.14,split=4.98;
export const stairGuide={run,nose,steps,middle,radius,bend,split};
// The lower leaf swings out to x=3.32 at z=4.21. Fill each wall from
// the far corner first, leaving a passage from the door to the first tread.
const berths=[[3.03,5.68],[2.82,3.56],[3.85,5.68],[3.47,3.56]];
export function escapeStairs({level,east,sill,wingEnd},rug,camera){
  const turn=sill+steps*run,slope=level/(2*steps*run),foot=sill-run-nose;
  const fork=foot-.12,end=bend+turn-fork;
  const {min,max}=rug.box;
  const view=new T.Frustum(),projection=new T.Matrix4(),body=new T.Box3();
  function floorAt(x,z,previousFloor=level){
    // The landing is directly under the salon. Carry the last root height
    // into both ankle queries, even when a foot steps across the sill first.
    if(previousFloor<level/2&&x<=sill)return Math.max(0,slope*(x-foot));
    if(x>=min.x&&x<=max.x&&z>=min.z&&z<=max.z)return rug.winter.footing(x,z)||level;
    if(x<=east||z<north)return level;
    if(z>=split)return Math.max(level/2,level-slope*Math.max(0,x-sill-run-nose));
    return Math.min(level/2,slope*(x-foot));
  }
  // Recover progress from the root, including halfway around the iron
  // handrail. No waypoint cursor to save, skip on rewind or share by mistake.
  function progress({x,z,floor,berth}){
    if(berth>=0)return end+Math.hypot(x-fork,z-(middle-radius));
    if(floor<level/2&&x<=turn)return bend+turn-x;
    if(x<east-.01||z<=wingEnd)return -Infinity;
    if(x<=turn)return z>middle?x-turn:bend+turn-x;
    return radius*Math.atan2(x-turn,z-middle);
  }
  function aim(s,target){
    const lead=Math.min(end,s+.36),theta=Math.max(0,Math.min(Math.PI,lead/radius));
    target.x=turn+radius*Math.sin(theta)+Math.min(0,lead,bend-lead);
    target.z=middle+radius*Math.cos(theta);
  }
  function park(p,runners,target){
    if(p.berth<0){
      let taken=0;
      for(const q of runners)if(q.berth>=0)taken|=1<<q.berth;
      // A nearer occupant closes access to the far corner on that side.
      taken|=taken>>2;
      p.berth=0;
      while(taken&(1<<p.berth))p.berth++;
    }
    const berth=berths[p.berth];
    target.x=berth[0];target.z=berth[1];
  }
  function visible({x,z}){
    // All four places are under the permanent concrete slab. Outside
    // the flat, cull only when the *whole* runner (including hands, hat
    // and shoes) has left the lens, not when the root crosses an edge.
    const eye=camera.position;
    if(eye.y>level&&(eye.x<=sill||eye.z<=wingEnd))return false;
    const {min:lo,max:hi}=body;
    lo.set(x-.68,0,Math.max(north,z-.68));hi.set(x+.68,2.25,z+.68);
    view.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    if(!view.intersectsBox(body))return false;
    if(eye.x<=sill)return true;
    // A ray from the stairs must also fit through the opening under the
    // landing slab. Clip the near face first: an offscreen foot or hand
    // must not widen the projected silhouette at the opening.
    for(const {normal:n,constant} of view.planes)if(n.x<0){
      const reach=constant+n.y*(n.y>0?hi.y:lo.y)+n.z*(n.z>0?hi.z:lo.z);
      hi.x=Math.min(hi.x,-reach/n.x);
    }
    const dx=eye.x-sill,near=dx/(eye.x-hi.x),far=dx/(eye.x-lo.x);
    lo.x=hi.x=sill;
    lo.y=eye.y*(1-near);
    hi.y=Math.min(level-.14,eye.y+(hi.y-eye.y)*(hi.y>eye.y?near:far));
    lo.z=eye.z+(lo.z-eye.z)*(lo.z<eye.z?near:far);
    hi.z=Math.min(split,eye.z+(hi.z-eye.z)*(hi.z>eye.z?near:far));
    if(body.isEmpty()||!view.intersectsBox(body))return false;
    // Seen across the divider, the solid return flight masks more of the
    // opening. At the last possible crossing of the divider, all rays
    // are on the stair side. Test the solid tread there, not the ramp.
    if(eye.z>split){
      const cross=(split-lo.z)/(eye.z-lo.z);
      const tread=Math.min(steps,Math.floor(dx*cross/run));
      if(hi.y+cross*(eye.y-hi.y)<level*(1-tread/(2*steps)))return false;
    }
    return true;
  }
  return {progress,aim,end,floorAt,park,visible};
}
