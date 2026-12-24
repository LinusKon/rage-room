import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import {createRng} from '../util/rng.js';
import {loftFracture,loftGroups,primeGlass} from './loft-fracture.js';
import {bearingTest,distanceToSkin,lossPlane,unsupportedSpan} from './loft-fracture-support.js';
import {bathBearing} from './spa-fracture.js';
import {tableBearing} from './table-fracture.js';
import {glassContact} from './glass-contact.js';
import {seamContact} from './seam-contact.js';
import {ribbonContact} from './ribbon-contact.js';
import {wardrobeContact} from './wardrobe-contact.js';
import {chandelierContact} from './chandelier-contact.js';
import {firContact,firBearing} from './fir-contact.js';
import {icingContact} from './icing-contact.js';
import {placeSettings} from './place-settings.js';
import {primeWood} from './wood-set.js';
import {feastContact,feastGroups} from './feast-contact.js';
import {feastSpill} from './feast-spill.js';
import {fibres} from './feast-fibres.js';
import {edibleCaps} from './pastry-contact.js';

// The real triangles remain the picking surface. Sparse fittings must not
// acquire a solid collision box enclosing the air between the needles.
export function attachHolidayColliders(p,world,body){
  const {colliders}=p.mesh.geometry.userData;
  const groups=p.winter.loft?loftGroups(p):p.winter.key.startsWith('feast-')?feastGroups(p.winter.type):0x00020003;
  if(colliders){
    for(const {box,cylinder,at,rotation} of colliders){
      const desc=box?R.ColliderDesc.cuboid(...box):R.ColliderDesc.cylinder(...cylinder);
      if(rotation)desc.setRotation(new T.Quaternion().setFromEuler(new T.Euler(...rotation)));
      world.createCollider(desc.setTranslation(...at).setCollisionGroups(groups),body);
    }
    return;
  }
  const {x,y,z}=p.size,{type}=p.winter;
  let shape;
  if(p.winter.loft&&type==='vessel'&&Math.abs(x-z)<.18*Math.max(x,z))
    shape=R.ColliderDesc.cylinder(.476*y,.448*Math.min(x,z));
  else if(type==='bauble')shape=R.ColliderDesc.ball(.49*Math.min(x,y,z));
  else if(type==='stand'||type==='wax'||type==='plate'||type==='holder'&&x/z>.9&&x/z<1.1)
    shape=R.ColliderDesc.cylinder(y*.46,Math.min(x,z)*.47);
  else if(type==='roast'||type==='produce'||type==='carving')
    shape=R.ColliderDesc.roundCuboid(.29*x,.29*y,.29*z,.17*Math.min(x,y,z));
  else{
    let a=.455,b=.462,c=.455;
    if(type==='bough'){a=c=.27;b=.115}
    if(type==='wire'||type==='bulb'||type==='ribbon'||type==='swag'){a=c=.35;b=.12}
    if(type==='wreath'){a=.27;b=c=.39}
    if(type==='stocking'||type==='cuff'){a=.37;b=.45;c=.36}
    shape=R.ColliderDesc.cuboid(Math.max(.003,x*a),Math.max(.003,y*b),Math.max(.003,z*c));
  }
  // Branch leaves, flex and cords overlap by design. They can rest on the
  // original room, without the initial solver ejecting a whole nested tree.
  const soft=['bough','wire','ribbon','bulb','bow','tag','wreath','swag','holly','cone','pendantCord','chain','rosette','lantern','festoon'].includes(type);
  world.createCollider(shape.setCollisionGroups(soft&&!p.winter.loft?0x00020001:groups),body);
}

// A millimetre of silvered glass is about one solver tolerance thick.
// Its many almost tangent contact triangles can work through the floor.
// Give each flake a flat bearing in its own tangent plane. Only its proxy
// is inset: keep the jagged edges, silvering and true pose for light and picks.
const shellUp=new T.Vector3(0,1,0),radial=new T.Vector3(),vertex=new T.Vector3();
const span=new T.Box3(),basis=new T.Quaternion();
export function shellProxy(p,g,center,size){
  if(p.winter.type==='plate')
    return R.ColliderDesc.cuboid(.408*size.x,Math.max(.003,.49*size.y),.408*size.z);
  p.mesh.geometry.boundingBox.getCenter(radial);
  radial.subVectors(center,radial).normalize();
  basis.setFromUnitVectors(radial,shellUp);
  const {position}=g.attributes;
  span.makeEmpty();
  for(let i=0;i<position.count;i++)
    span.expandByPoint(vertex.fromBufferAttribute(position,i).sub(center).applyQuaternion(basis));
  span.getSize(vertex);
  const proxy=R.ColliderDesc.cuboid(.392*vertex.x,Math.max(.002,.49*vertex.y),.392*vertex.z);
  span.getCenter(vertex).applyQuaternion(basis.invert());
  return proxy.setRotation(basis).setTranslation(vertex.x,vertex.y,vertex.z);
}

function needleRaycast(ray,hits){
  const first=hits.length;
  T.Mesh.prototype.raycast.call(this,ray,hits);
  const {width,height,data}=this.material.map.image;
  let kept=first;
  for(let i=first;i<hits.length;i++){
    const {x,y}=hits[i].uv;
    const pixel=Math.min(height-1,Math.floor(y*height))*width+Math.min(width-1,Math.floor(x*width));
    if(data[4*pixel+3]>=255*this.material.alphaTest)hits[kept++]=hits[i];
  }
  hits.length=kept;
}

// One parent-first traversal. Exact supports include the real wall sections,
// boards and table tops. A local desk cut only drops the load over its hole.
const down=new T.Vector3(0,-1,0);
function supportTest(child,parent){
  if(parent.winter?.type==='trunk')return firBearing(child,parent);
  if(parent.winter?.loft&&!['gift','lid'].includes(parent.winter.type))
    return bathBearing(child,parent)??tableBearing(child,parent)??bearingTest(child,parent);
  if(parent.winter?.type==='prepTop'||parent.winter?.type==='board')return bearingTest(child,parent);
  if(parent.winter)return ()=>{
    if(!parent.shards)return !parent.loose;
    const type=parent.winter.type;
    if(type==='lid')return parent.shards.some(q=>!q.loose&&q.mesh.geometry.userData.layer==='stock');
    if(type==='gift'){
      if(child.winter.type==='toy')return !parent.shards[16].loose;
      // The lid still bridges two standing sides. Tearing the jacket alone
      // cannot knock the bow or lift the toy out of the box.
      let sides=0;
      for(let i=0;i<8;i+=2)if(!parent.shards[i].loose||!parent.shards[i+1].loose)sides++;
      return sides>=2;
    }
    return false;
  };
  if(parent.role==='entryDoor')return ()=>!parent.loose;
  const at=child.center.clone().clamp(parent.box.min,parent.box.max);
  const {x,y,z}=parent.size;
  const n=y<=Math.min(x,z)?down:x<z?new T.Vector3(Math.sign(parent.center.x-child.center.x)||1,0,0):
    new T.Vector3(0,0,Math.sign(parent.center.z-child.center.z)||1);
  if(n===down)at.y=parent.box.max.y;
  const ray=new T.Raycaster(at.addScaledVector(n,-.07),n,0,.16),hits=[];
  return ()=>{
    if(parent.free)return false;
    if(!parent.shards){
      if(parent.loose)return false;
      if(!parent.moved&&!parent.bored)return true;
      hits.length=0;parent.mesh.updateMatrixWorld();
      return ray.intersectObject(parent.mesh,false,hits).length>0;
    }
    for(const piece of parent.shards){
      if(piece.loose)continue;
      hits.length=0;piece.mesh.updateMatrixWorld();
      if(ray.intersectObject(piece.mesh,false,hits).length)return true;
    }
    return false;
  };
}

const failures={
  toy:'Wooden toy knocked free',ribbon:'Ribbon split',bow:'Bow unravelled',tag:'Tag pulled free',
  shelf:'Shelf split along the grain',hook:'Hook pulled free',stocking:'Knit torn at the seam',cuff:'Cuff unravelled',
  plate:'Glaze shattered',cookie:'Gingerbread crumbled',holder:'Holder knocked loose',wax:'Wax snapped · flame out',
  stand:'Tree stand tipped',trunk:'Trunk snapped',bough:'Fir branch snapped',bauble:'Bauble shattered',
  star:'Brass star knocked off',cap:'Hanger torn free',wire:'Light cord cut',bulb:'Fairy light shattered',anchor:'Mount torn out',
  wreath:'Wreath broken apart',swag:'Fir garland split',holly:'Holly snapped',cone:'Pine cone knocked off',bell:'Bell knocked off',
  pendantCord:'Pendant cord cut',lantern:'Paper star torn · light out',chain:'Paper link torn',rosette:'Paper fan torn',
  prepLeg:'Trestle broken',prepTop:'Butcher block split',board:'Chopping board split',
  calendar:'Advent calendar split',gable:'Clock tower knocked off',drawer:'Advent drawer broken open',
  glazing:'Plate glass shattered',fitting:'Fitting torn free',festoon:'Decoration torn free',
  fabric:'Cloth torn loose',paper:'Paper ripped',lamp:'Light out',upholstery:'Upholstery torn',
  vessel:'Vessel shattered',panel:'Panel fractured',
};
const resistance={anchor:2,stand:3,trunk:2,shelf:2,stocking:2,prepLeg:2,prepTop:2,board:2,calendar:2};
const supported=fn=>fn();
// At a folded corner, two neighbouring sheets have overlapping bounds. Use
// triangle distance in the unbroken object's space, not a box-centre guess.
function firstCut(cuts,at){
  let pick,minimum=Infinity;
  for(const [i,cut] of cuts.entries()){
    // A blade entering the exterior crosses the paper before the board.
    const depth=distanceToSkin(cut,at)-(cut.userData.layer==='wrap'?.003:0);
    if(depth<minimum){minimum=depth;pick=i}
  }
  return pick;
}

// Feet, their shadows and footsteps share one height query. The intact
// patches never move; a detached patch no longer covers the marble.
function rugContact(p){
  const cuts=p.cuts;
  for(const g of cuts)g.computeBoundingBox();
  return (x,z)=>{
    if(p.loose&&!p.shards)return 0;
    for(let i=0;i<cuts.length;i++){
      const g=cuts[i],{min,max}=g.boundingBox;
      if(x<min.x||x>max.x||z<min.z||z>max.z||p.shards?.[i].loose)continue;
      const v=g.attributes.position,n=g.userData.border;
      let inside=false;
      for(let a=n-1,b=0;b<n;a=b++){
        const az=v.getZ(a),bz=v.getZ(b);
        if((az>z)===(bz>z))continue;
        if(x<v.getX(a)+(z-az)*(v.getX(b)-v.getX(a))/(bz-az))inside=!inside;
      }
      if(inside)return v.getY(0);
    }
    return 0;
  };
}

export function holidayJoints(room,scene,divide,kick,chips,active,ring){
  const joints=[],jackets=[],loads=[],ash=new Set();
  const spin=new T.Vector3();
  primeWood();
  function launch(q,hit,rng,direct,inherited,plug){
    const recoil=!q.loose&&q.mesh.geometry.userData.bathRecoil;
    kick(q,hit,rng,direct,inherited,plug);
    if(!recoil)return;
    // A through-cut has two exits. Keep the host's CCD, mass and contacts,
    // but don't twist the liner back into the jacket before it clears.
    const body=chips.world.getRigidBody(q.handle);
    body.setLinvel(recoil,true);
    body.angvel(spin);
    body.setAngvel(spin.multiplyScalar(.25),true);
  }
  function divideLoft(p,hit,rng,limit,held){
    const released=divide(p,hit,rng,limit,held);
    const cuts=hit.winterCuts;
    if(cuts?.[0]?.userData.patch){
      // Wet ceramic slides against the cut banks; the floor still contributes
      // its normal grip. Touch only new bodies, not debris from older hits.
      const offset=p.shards.length-cuts.length;
      for(let i=0;i<cuts.length;i++){
        const q=p.shards[i?offset+i:hit.shard];
        chips.world.getRigidBody(q.handle).collider(0).setFriction(.035);
      }
    }
    return released;
  }
  const loft=loftFracture(room,divideLoft,launch,chips,retire);
  const context={room,scene,chips,active,divide,kick,loseSupport,retire,ring};
  const settings=placeSettings(context),seam=seamContact(context),icing=icingContact(context);
  const strands=fibres(scene),dinner=feastContact(context,strands);
  const fir=firContact(context),chandelier=chandelierContact(context);
  const gravy=feastSpill(context),wardrobe=wardrobeContact(context);
  const reactions={settings,seam,icing,ribbon:ribbonContact(context),glass:glassContact(context),
    strands,fir,gravy,wardrobe,chandelier};
  const effects=Object.values(reactions);
  function register(parts){
    const base=joints.length,lower=loads.length,bath=jackets.length;
    for(const p of parts)if(p?.winter){
      if(p.base.alphaTest>0&&p.base.map?.isDataTexture)p.mesh.raycast=needleRaycast;
      if(p.winter.motion)p.motion=p.winter.motion;
      if(p.winter.type==='rug')p.winter.footing=rugContact(p);
      const parents=p.winter.supports.map(i=>room.parts[i]);
      if(!parents.length){
        if(!p.winter.mount)throw Error(`No anchor for ${p.winter.key}`);
        continue;
      }
      const joint={p,parents,tests:parents.map(parent=>supportTest(p,parent))};
      // Jacket cells share their seams. Resolve their floor bearings as
      // one group before any rim or nozzle, not as independent sockets.
      if(p.winter.key.startsWith('spa-tub-side-'))jackets.push(joint);
      else joints.push(joint);
      settings.register(p,parents);
      fir.register(p,parents);
      wardrobe.register(p);
      if(p.stockKind==='bread')edibleCaps(p);
      if(!p.winter.loft&&p.winter.type==='produce'&&p.winter.key.startsWith('feast-'))dinner.register(p);
      if(parents.some(parent=>!parent.winter&&parent.role!=='entryDoor'))loads.push(joint);
      if(p.winter.key==='suite-goblet1')primeGlass(p);
    }
    return ()=>{joints.length=base;loads.length=lower;jackets.length=bath};
  }
  register(room.parts);
  function loseSupport(hit,spent){
    const root=room.parts[hit.piece];
    const changed=root?.winter?.loft?new Set([root]):spent&&new Set(spent);
    const affected=parent=>changed.has(parent);
    const before=hit.broken;
    let n=0,rng;
    if(changed)for(const {p,parents,tests} of jackets){
      if(p.loose&&!p.shards||!parents.some(affected)||tests.some(supported))continue;
      const prior=hit.broken;
      loft.settle(p,[],hit,rng??=createRng(hit.seed+223));
      if(hit.broken>prior){
        changed.add(p);
        p.winter.lostBathFoot(hit,rng,context);
      }
    }
    if(hit.bathSides)for(const i of hit.bathSides)changed.add(room.parts[i]);
    for(const {p,parents,tests} of joints){
      if(p.ash||p.loose&&!p.shards)continue;
      if(p.winter.loft){
        if(!changed||p!==root&&!parents.some(affected))continue;
        const standing=parents.filter((_,i)=>tests[i]());
        const prior=hit.broken;
        loft.settle(p,standing,hit,rng??=createRng(hit.seed+223));
        reactions.glass.settle(p);
        if(hit.broken>prior){
          changed.add(p);
          wardrobe.release(p);
          chandelier.release(p);
          if(!standing.length)settings.released(p);
        }
        continue;
      }
      if(p.winter.type==='prepTop'&&(p.shards?p===root||parents.some(q=>q.loose):
        !spent&&parents.some(q=>q.loose))){
        // A leg can go without a blow to the block, even with the floor
        // under it. Every severed stave needs its own path to a trestle;
        // a whole block only has to keep its weight between the others.
        const standing=parents.filter((_,i)=>tests[i]());
        const drop=q=>{kick(q,hit,rng??=createRng(hit.seed+223),false);n++};
        if(p.shards)unsupportedSpan(p.shards,standing,drop);
        else if(standing.length&&!lossPlane(p,standing))continue;
        else{drop(p);settings.released(p)}
        changed?.add(p);continue;
      }
      // Ash only changes the bearings underneath its own descendants.
      // A moved or cut native surface is still ray-tested for a tool hit.
      if(root?.winter?.loft||spent&&!parents.some(affected)||tests.some(supported))continue;
      rng??=createRng(hit.seed+223);
      if(p.shards){
        for(const q of p.shards)if(!q.loose&&!dinner.drop(p,q,parents[0],hit,rng)){kick(q,hit,rng,false);n++}
      }else{
        if(!dinner.drop(p,p,parents[0],hit,rng)){kick(p,hit,rng,false);n++}
        settings.released(p);
      }
      changed?.add(p);
    }
    if(spent)fir.consume(spent,hit,rng??createRng(hit.seed+223));
    reactions.ribbon.release(root,hit,spent);
    hit.broken+=n;
    if(spent||hit.broken!==before)room.refresh();
  }
  // A displaced tabletop can leave a load behind without breaking. Gravity
  // releases the stack in the existing gesture, without a second tool impulse.
  function slide(){
    for(const {p,tests} of loads)if(!p.loose&&!tests.some(supported)){
      loseSupport({point:p.center,seed:p.index,nx:0,nz:0,broken:0});
      break;
    }
  }
  function peel(p,hit,rng){
    const heavy=hit.tool==='mallet';
    const i=p.shards?hit.shard:firstCut(p.cuts,hit.localPoint??hit.point);
    if(!p.shards)divide(p,hit,rng,p.cuts.length,true);
    const leaves=p.shards,target=leaves[i];
    if(target.loose){kick(target,hit,rng,true);hit.effect='Debris moved';return}
    function release(q){
      if(!q.loose){kick(q,hit,rng,q===target);hit.broken++}
    }
    release(target);
    if(p.winter.type==='rug'){
      hit.effect='Wool torn away';hit.scatter=4;
    }else{
      const {layer,panel}=target.mesh.geometry.userData;
      const lid=p.winter.type==='lid',count=lid?4:8;
      if(layer==='floor')leaves.forEach(release);
      else{
        release(leaves[panel+count]);
        if(heavy||layer==='stock')release(leaves[panel]);
        if(heavy&&!lid){release(leaves[panel^1]);release(leaves[(panel^1)+count])}
      }
      hit.effect=hit.broken===1&&layer==='wrap'?'Wrapping torn':lid?'Lid split open':'Carton ripped open';
      hit.scatter=hit.broken===1?3:7;
    }
    room.refresh();
  }
  // A burned-through paper shell, branch or ribbon no longer supports a
  // neighbour. Retain its body handle in the same Rapier snapshot as a hit.
  function disable(p){
    chips.world.getRigidBody(p.handle).setEnabled(false);
    p.ash=p.loose=true;ash.add(p);
  }
  function prune(){
    // Keep the order and identity of the host's active array. Shards have
    // separate handles and do not go away with a neighbouring whole part.
    let kept=0;
    for(const p of active)if(!p.ash)active[kept++]=p;
    active.length=kept;
  }
  function retire(p){
    const loose=p.loose;
    disable(p);
    if(loose)prune();
  }
  function consume(spent){
    let loose=false;
    for(const p of spent){
      if(p.loose)loose=true;
      disable(p);
    }
    if(loose)prune();
    const root=spent[0];
    const burn={point:root.center,seed:root.index,nx:0,nz:0,broken:0};
    loseSupport(burn,spent);
    gravy.after(null,burn);
  }
  // Secondary releases belong to the original gesture. The host restores
  // Rapier and surviving leaves before rebuilding these short-lived details.
  function snapshot(){
    return {ash:Array.from(ash),motion:effects.map(effect=>effect.snapshot?.())};
  }
  function restore(saved){
    // A decoration may have fallen before the saved blow and burnt away
    // after it. The host has already restored that loose body's pose.
    if(ash.size)for(const p of active)if(ash.delete(p))p.ash=false;
    for(const p of ash){
      p.ash=p.loose=false;
      p.mesh.matrix.copy(p.fit);p.mesh.matrixWorldNeedsUpdate=true;
    }
    ash.clear();
    for(const p of saved.ash){p.ash=p.loose=true;ash.add(p)}
    effects.forEach((effect,i)=>effect.restore?.(saved.motion[i]));
  }
  function after(hit){
    if(hit.broken)loseSupport(hit);
    if(hit.tool==='spray')return;
    const p=room.parts[hit.piece];
    dinner.after(p,hit);
    if(hit.scoring)return;
    for(const effect of effects)effect.after?.(p,hit);
  }
  function step(){
    let moved=false;
    for(const effect of effects)if(effect.step?.(1/60))moved=true;
    return moved;
  }
  function status(){
    return Object.fromEntries(Object.entries(reactions).map(([key,effect])=>[key,effect.status?.()]));
  }
  function strike(p,hit,rng){
    const {type}=p.winter;
    const strong=hit.tool==='mallet'||hit.tool==='saw'||hit.tool==='drill'||hit.tool==='pry'||hit.landing;
    const whole=!p.loose,leaf=p.shards?.[hit.shard??0]??p;
    hit.broken=0;hit.scatter=0;
    if(wardrobe.strike(p,hit,rng))return;
    if(chandelier.strike(p,hit,rng))return;
    if(fir.strike(p,hit,rng))return;
    if(p.winter.loft){
      if((whole||p.shards)&&(type==='gift'||type==='lid'||type==='rug'))return loft.peel(p,hit,rng,firstCut);
      if(icing.strike(p,hit,rng))return;
      if(dinner.strike(p,hit,rng))return;
      return loft.strike(p,hit,rng);
    }
    if(dinner.strike(p,hit,rng))return;
    if(whole&&!strong&&hit.stage<(resistance[type]??1)){
      hit.effect=p.kind==='metal'?'Bracket bent':p.kind==='fabric'?'Threads pulled':'Grain split';
      hit.scatter=p.kind==='wood'?5:1;return;
    }
    if(type==='wax'&&whole&&hit.tool!=='saw'&&hit.tool!=='drill'){
      kick(p,hit,rng,true);hit.effect='Candle tipped';hit.broken=1;
      room.refresh();return;
    }
    if((whole||p.shards)&&(type==='gift'||type==='lid'||type==='rug'))return peel(p,hit,rng);
    if(loft.breakLower(p,hit,rng))return;
    if(p.shards||!whole&&!p.cuts){
      const seated=!leaf.loose;
      kick(leaf,hit,rng,true);
      if(seated){hit.broken=1;room.refresh()}
      hit.effect=seated?'Edge knocked out':'Debris moved';return;
    }
    const limit=p.cuts?.length??0;
    const split=limit&&!(p.kind==='metal'&&p.mesh.geometry.userData.colliders)&&divide(p,hit,rng,limit);
    if(!split&&!p.shards)kick(p,hit,rng,true);
    hit.broken=split||1;hit.effect=failures[type];
    hit.scatter=p.stockKind==='bread'||type==='wax'?0:p.kind==='glass'?6:p.kind==='wood'?12:p.kind==='paper'?4:p.kind==='fabric'?2:1;
    if(type==='cookie'||type==='wax')hit.spill={kind:type==='cookie'?'crumb':'shaving',origin:hit.point};
    room.refresh();
  }
  function draw(){settings.draw();strands.draw();fir.draw();chandelier.draw()}
  return {register,strike,after,step,draw,weave:seam.weave,slide,consume,restore,snapshot,status,
    get awake(){return reactions.ribbon.awake||fir.awake||gravy.awake||wardrobe.awake||chandelier.awake}};
}
