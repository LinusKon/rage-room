import {Vector3} from 'three';
import {beyondFulcrum,distanceToSkin,lossPlane,overhang,unsupportedSpan} from './loft-fracture-support.js';
import {impactSections} from './loft-impact.js';
import {unseatFrame} from './loft-impact-stock.js';
import {baubleCuts} from './loft-brittle-bauble.js';
import {breakBath,settleBath} from './spa-fracture.js';
import {settleTable,strikeTable,table,tearRunner} from './table-fracture.js';
import {fracture} from '../physics/contact-heel.js';
import {primeVessel,vesselBite} from './vessel-bite.js';
import {blankOf} from './blank.js';
import {peelLayers,swept} from './upper-contact.js';

// Use the stock, not the render palette (the host draws bread as paper).
// These roles describe the mechanical joint, not the name of its shader.
function response(p){
  const {key,type,mount}=p.winter,{x,y,z}=p.size;
  if(p.stockKind==='bread')return type==='produce'?'fruit':'crumb';
  if(p.kind==='glass'){
    if(/^(salon-(brandy|nightcap)|aperitivo-(spritz|espresso-[01]))$/.test(key))return 'drink';
    if(type==='glazing')return 'pane';
    if(type==='lamp')return 'lamp';
    return 'glass';
  }
  if(p.kind==='ceramic'){
    if(key.startsWith('spa-tub-side-')||key==='spa-tub-base')return 'bath';
    return type==='panel'&&!(p.cuts&&Math.max(x,y,z)<.36&&p.winter.mass<2)?'stone':'china';
  }
  if(p.kind==='metal'){
    if(/(?:pull|handle|knob|latch|clasp|hook|jet|lever|hinge)/.test(key))return 'handle';
    if(type==='festoon'||/chain|garland|wire|filigree|trellis|flute|prism/.test(key))return 'trim';
    return 'metal';
  }
  if(p.kind==='wood'){
    if(type==='bough'||type==='festoon')return 'twig';
    if(mount==='wall'||/-front$|panel|veneer/.test(key))return 'veneer';
    if(type==='trunk'||type==='prepLeg'||y>1.22*Math.max(x,z)||/-(post|pier|leg|stile|stem)/.test(key))return 'post';
    return 'board';
  }
  if(p.kind==='fabric')return type==='upholstery'&&key!=='vanity-handle'?'padding':'cloth';
  return p.kind==='paper'?'paper':'trim';
}

// Work in joules for a normal impact on a sheet, not a thin hollow vessel.
// Bending resistance rises roughly with thickness squared. The upper bound
// still lets a heavy timber or a falling appliance punch through a worktop.
// Fully bedded tile and bath walls do not listen for passive impacts.
function panelEnergy(p,mode){
  const {x,y,z}=p.size;
  if(mode==='pane')return Math.min(18,1.25+11000*Math.min(x,y,z)**2);
  if(mode==='stone'&&!p.winter.mount&&p.winter.supports.length&&y<.28*Math.min(x,z))
    return Math.min(30,4+11000*y*y);
}

// Only the falling runner listens for the extra bit on the table and floor.
const runnerSupport=key=>/^suite-(table|pier|foot)/.test(key);
// Fixed room (1) and solid loft supports (2|8) can catch soft or nested
// details (2, filter 1|8). Nested details do not repel one another when
// their common mount lets go. No extra dynamic bodies are created here.
export function loftGroups(p){
  const winter=p.winter;
  if(!winter.response){
    winter.response=response(p);
    winter.panelEnergy=panelEnergy(p,winter.response);
  }
  const mode=winter.response;
  if(mode==='drink')return 0;
  if(runnerSupport(winter.key)||winter.key.startsWith('ph-floor-'))return 0x001a0003;
  return mode==='cloth'||mode==='paper'||mode==='twig'||mode==='trim'||mode==='handle'||
    mode==='crumb'||mode==='fruit'||mode==='lamp'||mode==='glass'&&winter.mass<.12||
    mode==='metal'&&winter.mass<.32?0x00020009:0x000a0003;
}

const punch=new Vector3(),arm=new Vector3(),spin=new Vector3(),spread=new Vector3();
// Called after the host has changed the body type, assigned the true mass,
// queued clinks and inherited any velocity from a tumbling parent. A falling
// load has no second hammer blow; gravity and the exposed edge do the work.
export function loftLaunch(p,b,hit,direct,inherited,com,camera){
  const mode=p.winter.response,m=p.motion,mass=b.mass();
  if(runnerSupport(p.winter.key))b.collider(0).setCollisionGroups(0x000a0003);
  const soft=mode==='padding'||mode==='cloth'||mode==='paper';
  const pane=mode==='pane'||mode==='stone'||mode==='veneer'||mode==='bath';
  const glass=mode==='glass'||mode==='china'||mode==='lamp'||mode==='pane';
  if(soft){
    b.setLinearDamping((mode==='padding'?1.5:2.55)/(m?.tail??1));
    b.setAngularDamping((mode==='paper'?2.8:5)/(m?.tail??1));
    if(mass<.16)b.setGravityScale(mode==='paper'?.56:.81,true);
  }
  if(p.index!==hit.piece){
    // Tip towards the missing bearing. The angular velocity has a matching
    // downward component, so the surviving edge doesn't spring upwards.
    if(hit.buckle){
      const {n,origin}=hit.buckle;
      const reach=Math.max(0,arm.subVectors(com,origin).dot(n));
      const rate=Math.min(1.85,.73/Math.max(.16,reach));
      b.setLinvel(punch.set(.034*n.x,-rate*reach,.034*n.z),true);
      b.setAngvel(spin.set(n.z*rate,0,-n.x*rate),true);
    }
    return;
  }
  if(hit.bite){
    if(!direct){
      // The hoop has opened. Its long shards were never struck themselves:
      // they lean off the stem and turn over their lower edge.
      const {center}=p.mesh.userData.part;
      punch.subVectors(com,center).setY(0);
      if(punch.lengthSq()<1e-6)punch.copy(hit.drive).setY(0);
      punch.normalize();
      const rate=2.3+34*Math.abs(com.x-center.x+com.z-center.z);
      b.setAngvel(spin.set(punch.z,.31,-punch.x).multiplyScalar(rate),true);
      punch.multiplyScalar(.21).addScaledVector(arm.copy(hit.drive).setY(0),.27);
      b.setLinvel(punch.setY(.06),true);
      return;
    }
    // The shell recoils. The percussion flake, unlike a whole smashed
    // bowl, sheds towards the open side, with a little tangential slip.
    punch.copy(hit.localNormal);
    if(punch.dot(hit.drive)>0)punch.negate();
    punch.addScaledVector(arm.copy(hit.drive).projectOnPlane(punch),.32);
    punch.y+=.48;
    b.setLinvel(punch.setLength(.68),true);
    arm.subVectors(com,hit.point).cross(punch);
    b.setAngvel(arm.clampLength(0,.022).multiplyScalar(410),true);
    return;
  }
  const radius=Math.max(.015,.5*p.size.length()),origin=hit.from??camera.position;
  arm.subVectors(hit.point,com).clampLength(0,.82*radius);
  const distance=spread.subVectors(com,hit.point).length();
  const strength=hit.landing?Math.min(1.36,hit.speed*.21):hit.tool==='mallet'?1:hit.tool==='pry'?.55:
    hit.tool==='saw'?.67:hit.tool==='drill'?.22:.64;
  const reach=direct?1:1/(1+5*distance);
  const speed=strength*reach*(m?.kick??1)*Math.min(soft?1.27:pane?2.3:glass?3.36:2.68,
    (direct?5.6:2.65)/(.52+mass));
  if(hit.openedMagnum&&p.mesh.geometry.userData.magnum==='neck'){
    // Carry the blow through the shoulder, deflected sideways by the tear.
    // The lower wall is wedged: give the separated neck clearance to roll.
    punch.subVectors(hit.point,origin).setY(0).normalize();
    if(!punch.lengthSq())punch.set(0,0,-1);
    punch.addScaledVector(spin.set(-punch.z,0,punch.x),.57).normalize();
    b.setAngvel(spin.set(punch.z,.13,-punch.x).multiplyScalar(5.2+3.6*strength),true);
    b.setLinvel(punch.multiplyScalar(.73+strength).setY(.47+.51*strength),true);
    return;
  }
  if(p.winter.key==='salon-table'&&!inherited&&!hit.rehit&&hit.tool!=='pry'&&p.mesh.userData.shard!==undefined){
    // Start the free edge down, rotating about the inboard lip of this
    // actual shard. A glancing contact also twists it along that edge.
    const table=p.mesh.userData.part;
    punch.subVectors(hit.point,table.center).setY(0);
    if(punch.lengthSq()<.01)punch.subVectors(origin,table.center).setY(0);
    punch.normalize();
    const v=p.mesh.geometry.attributes.position;
    let lip=0;
    for(let i=0;i<v.count;i++){
      arm.fromBufferAttribute(v,i);
      lip=Math.max(lip,arm.subVectors(com,arm).dot(punch));
    }
    const rate=Math.min(5.4,(direct?1.12:.65)*strength/Math.max(.09,lip));
    const twist=Math.max(-.35,Math.min(.35,spread.x*punch.z-spread.z*punch.x));
    b.setAngvel(spin.set(punch.z,twist,-punch.x).multiplyScalar(rate),true);
    b.setLinvel(punch.multiplyScalar(.037).setY(-lip*rate),true);
    return;
  }
  if(hit.landing){
    // Keep the glancing component, but do not drive a newly fractured foot
    // back through the floor with the incoming velocity of the whole vase.
    if(inherited){
      b.linvel(punch);punch.y=Math.max(punch.y,-.34);b.setLinvel(punch,true);
    }
    punch.set(0,.52,0);
  }else if(hit.tool==='pry')punch.set(hit.nx,.88,hit.nz).normalize();
  else if((pane||mode==='handle')&&!p.winter.exterior&&hit.localNormal&&!inherited){
    // A backed mirror, veneer or fitting sheds out into the room. Horizontal
    // tabletops break down through the air below, not into the player's face.
    punch.copy(hit.localNormal).transformDirection(p.mesh.matrix);
    if(punch.dot(spin.subVectors(origin,hit.point))<0)punch.negate();
    if(punch.y>.6&&p.winter.mount!=='slab'&&mode!=='handle')punch.negate();
  }else punch.subVectors(hit.point,origin).normalize();
  const saw=hit.tool==='saw',drill=hit.tool==='drill';
  if(saw&&hit.kerf){
    // The chain carries stock back along the moving teeth. A flexible
    // strand winds on the bar; a hard facing mostly exits its opening.
    punch.multiplyScalar(soft?.28:.6).addScaledVector(hit.kerf,soft?1.25:.83);
  }else if(drill&&hit.inward){
    // The threaded flutes wind up fibres and draw the core back out, not
    // through the wall or further down into the seat.
    punch.copy(hit.inward).negate();
  }
  if(distance>.0001){
    const fan=(drill?.08:saw?.19:glass?.74:soft?.18:.39)*(m?.spread??1);
    punch.addScaledVector(spread,fan/distance);
  }
  punch.y=(punch.y+(hit.landing?0:soft?.31:.135))*(m?.lift??1);
  b.applyImpulseAtPoint(punch.multiplyScalar(mass*speed),arm.add(com),true);
  b.angvel(spin);
  const max=soft?5.7:pane?7:glass?17:11;
  if(drill&&hit.inward){
    spin.addScaledVector(hit.inward,Math.min(max,(soft?2.7:1.35)/radius)*reach);
    b.setAngvel(spin.clampLength(0,max),true);
  }else if(spin.lengthSq()>max*max)b.setAngvel(spin.setLength(max),true);
}

// Initial damage stays in a contact neighbourhood. Further marks use the
// host gesture history, so a distant tap cannot complete a half-cut socket.
export function loftStage(p,hit,history){
  const at=hit.localPoint??hit.point;
  const reach=p.winter.response==='handle'?.052:Math.min(.145,.042+.08*p.size.length());
  for(let i=history.length-1;i>=0;i--){
    const h=history[i];
    if(h.piece!==p.index||h.scoring||h.landing||h.rehit||!h.loftOrigin)continue;
    if(h.loftOrigin.distanceToSquared(at)<=reach*reach){hit.loftOrigin=h.loftOrigin;return h.key}
  }
  hit.loftOrigin=at;
  return `5b:${p.index}:${hit.ordinal}`;
}

const failures={
  pane:'Glass punched through',stone:'Stone chipped out',bath:'Enamel breached',glass:'Glass shattered',
  china:'Glaze shattered',lamp:'Light out',post:'Joint sheared',board:'Timber split',veneer:'Facing split',
  twig:'Fir branch snapped',handle:'Mount pulled free',metal:'Fitting torn free',trim:'Trim torn away',
  paper:'Paper ripped',padding:'Upholstery torn',cloth:'Seam torn',crumb:'Crumb torn apart',fruit:'Fruit crushed',
};
function limit(p,mode){
  if(p.cuts)return p.cuts.length;
  switch(mode){
    case 'pane':return 48;
    case 'stone':case 'bath':return 9;
    case 'glass':case 'china':case 'lamp':return 7;
    case 'post':return 3;
    case 'board':case 'veneer':return 6;
    default:return 0; // soft skins, metalwork and open cards separate at a joint
  }
}
function resistance(p,mode){
  if(mode==='bath')return 3;
  if(mode==='stone'||mode==='post'||mode==='veneer'||mode==='padding')return 2;
  if(mode==='metal'&&p.weight>=1)return p.weight>=8?3:2;
  return mode==='board'&&p.weight>=2?2:1;
}
function mark(p,mode,hit){
  if(hit.cut){
    hit.scatter=hit.tool==='saw'?3:1;
    hit.effect=hit.tool==='saw'?'Kerf deepened':'Bore deepened';
    return;
  }
  hit.scatter=mode==='padding'||mode==='cloth'?2:p.kind==='wood'?4:1;
  hit.effect=p.kind==='metal'?'Bracket bent':p.kind==='wood'?'Grain split':p.kind==='fabric'?'Threads pulled':'Glaze chipped';
}

// The host supplies its watertight capper. A buckle follows the actual
// bearing line, whereas a strike removes material around a contact point.
export function loftSections(p,hit,split){
  if(hit.notch)return impactSections(p,hit.notch,split);
  const pieces=[];
  for(const g of p.cuts??[blankOf(p.mesh.geometry)]){
    if(!g.boundingBox)g.computeBoundingBox();
    const halves=overhang(g.boundingBox,hit.buckle)===0&&split(g,hit.buckle,p.index,1);
    if(halves)pieces.push(halves[0].g,halves[1].g);
    else pieces.push(g);
  }
  return pieces.length>1?pieces:[];
}

// Small, thin instrument lights already have a fine radial web.
function livePane({cuts,size:{x,y,z}}){
  return !cuts&&(Math.max(x,y,z)>.95||Math.min(x,y,z)>.008);
}

// These are mounted skins, not the whole cabinet behind a door. The small
// prepared vessels, props and furniture retain their authored joints.
function localSheet(p,mode){
  const {key,mount}=p.winter,{x,y,z}=p.size;
  if(mode==='board')return key.startsWith('spa-cabinet-');
  if(mode==='pane')return livePane(p)&&p.mesh.geometry.index.count===36;
  return (mode==='stone'||mode==='veneer')&&Math.max(x,y,z)>.55&&Math.min(x,y,z)<.18&&
    (!!mount||key.endsWith('-front')||key.startsWith('ph-sill-')||blankOf(p.mesh.geometry).index.count===36);
}

function impactMode(p,mode,smash){
  if(mode==='pane'&&livePane(p))return mode;
  if(mode==='post'&&!p.cuts)return mode;
  if(mode==='stone'||mode==='veneer'||mode==='board'){
    // Do not cut across a small composite lid or furniture assembly.
    if(!p.cuts||mode==='board'&&p.size.getComponent(p.axis)>1.2)return mode;
  }
  if(smash&&p.cuts&&p.cuts.length<28&&!p.mesh.geometry.userData.colliders&&(mode==='china'||mode==='glass')&&
    (p.winter.type==='plate'||p.winter.type==='vessel')&&!p.winter.key.startsWith('toast-'))return 'hollow';
}

function firstLeaf(p,at,free){
  let leaf,best=Infinity;
  for(const q of p.shards){
    if(q.loose||free?.size&&!free.has(q.mesh.geometry))continue;
    if(q.mesh.geometry.userData.plug)return q;
    const d=distanceToSkin(q.mesh.geometry,at,best);
    if(d<best){leaf=q;best=d}
  }
  return leaf;
}

export const primeGlass=p=>primeVessel(p,fracture);
export function loftFracture(room,divide,kick,chips,retire){
  const tools={room,divide,kick,chips};
  // The tool drives straight into the neighbouring stave, which is where a
  // plug would jam. It leaves through its own opening: down and out of the
  // block with the severed edge turning under, or off the top of a board
  // which has the solid block beneath it.
  function shed(p,q,rng){
    const body=chips.world.getRigidBody(q.handle),{min,max}=q.mesh.geometry.boundingBox;
    const lift=p.winter.type==='board';
    punch.set(0,0,0);
    for(const k of ['x','z']){
      if(min[k]-p.box.min[k]<.004)punch[k]--;
      if(p.box.max[k]-max[k]<.004)punch[k]++;
    }
    const open=punch.lengthSq()>0;
    if(open)punch.normalize();
    else punch.set(rng()-.5,0,rng()-.5).multiplyScalar(.5);
    const turn=(lift?-1:1)*(open?1.7+1.5*rng():.7*rng());
    body.setAngvel(spin.set(punch.z,.5*(rng()-.5),-punch.x).multiplyScalar(turn),true);
    body.setLinvel(punch.multiplyScalar(lift?.5+.31*rng():.31+.17*rng())
      .setY(lift?1.05+.42*rng():-.62-.24*rng()),true);
  }
  function breakLower(p,hit,rng){
    const {type}=p.winter;
    // These two loads are glued staves, not one loose kitchen prop.
    // Split the member under the tool; the neighbouring staves can still
    // carry the tray, the knife and all the little things on the board.
    if((type==='board'||type==='prepTop')&&!hit.landing&&(hit.tool==='mallet'||hit.tool==='cane')){
      const old=p.shards?.[hit.shard]??p;
      if(old.loose)return false;
      const at=hit.localPoint,free=new Set();
      if(!p.shards||p.shards.length<48){
        const notch={at,free,rng,heavy:hit.tool==='mallet',mode:'board'};
        divide(p,{...hit,notch},rng,28,true);
      }
      if(!p.shards)divide(p,hit,rng,p.cuts.length,true);
      const target=firstLeaf(p,at,free);
      for(const q of p.shards)if(!q.loose&&(q===target||free.has(q.mesh.geometry))){
        kick(q,hit,rng,q===target);shed(p,q,rng);hit.broken++;
      }
      if(hit.tool==='mallet'){
        // A sledge opens every glue line of the slab. Only the staves over
        // a trestle still have something to stand on; a board on its block
        // jumps apart.
        const part=q=>{
          kick(q,hit,rng,false);hit.broken++;
          const body=chips.world.getRigidBody(q.handle),lift=type==='board'?.34+.3*rng():-.15*rng();
          body.setLinvel(punch.set(.16*(rng()-.5),lift,.22*(rng()-.5)),true);
          body.setAngvel(spin.set(.9*(rng()-.5),.5*(rng()-.5),.35*(rng()-.5)),true);
        };
        const legs=type==='prepTop'?p.winter.supports.map(i=>room.parts[i]).filter(leg=>!leg.loose):[];
        unsupportedSpan(p.shards,legs,part,{parted:true});
      }
      hit.scatter=13;hit.chipSize=.47;hit.effect='Timber split';
      room.refresh();return true;
    }
    if((type!=='bauble'&&type!=='plate')||p.shards||!p.cuts)return false;
    const at=hit.localPoint??hit.point,heavy=hit.landing||hit.tool==='mallet';
    const winterCuts=type==='bauble'?baubleCuts(p,at,rng,hit):null;
    const request=winterCuts?{...hit,winterCuts}:{...hit,notch:{mode:'hollow',at,heavy,rng}};
    // Downstairs all of the bowl leaves its seat. Let the host inherit the
    // parent body's velocity and launch the fragments in the same contact.
    const released=divide(p,request,rng,winterCuts?.length??p.cuts.length+10);
    if(!released)return false;
    hit.broken=released;hit.scatter=type==='bauble'?6:3;
    hit.effect=type==='bauble'?'Bauble shattered':'Glaze shattered';
    room.refresh();return true;
  }
  function peel(p,hit,rng,firstCut){
    const slot=p.shards?hit.shard:firstCut(p.cuts,hit.localPoint??hit.point);
    if(!p.shards&&hit.tool==='pry'&&p.winter.type==='lid'){
      kick(p,hit,rng,true);hit.broken=1;hit.effect='Lid lifted';
      room.refresh();return;
    }
    if(!p.shards&&p.winter.type==='rug'&&hit.tool==='cane'&&hit.stage===1){
      mark(p,'cloth',hit);return;
    }
    if(!p.shards)divide(p,hit,rng,p.cuts.length,true);
    const target=p.shards[slot];
    if(target.loose){kick(target,hit,rng,true);hit.effect='Debris moved';return}
    peelLayers(p,hit,target,q=>{
      if(q.loose)return;
      kick(q,hit,rng,q===target);hit.broken++;
    });
    room.refresh();
  }
  function strike(p,hit,rng){
    const {response:mode,type}=p.winter,at=hit.localPoint??hit.point;
    const heavy=hit.tool==='mallet',precise=hit.tool==='drill'||hit.tool==='saw';
    const previous=p.shards?.[hit.shard],falling=p.loose&&!p.shards;
    const sheet=mode==='pane'||mode==='stone';
    const wedged=p.winter.key==='toast-bottle'&&!falling;
    if(previous&&p.winter.key==='suite-runner')tearRunner(previous,chips.world);
    if(previous?.loose||falling&&!hit.landing&&!heavy&&!precise){
      // A powered follow-up can still crosscut a large flying board.
      // Replace only its live slot; never re-seat either half or respawn
      // the prepared cells. The host inherits velocity at each new COM.
      if(previous?.loose&&precise&&!table(p)&&!p.winter.cutBath&&p.shards.length<80&&previous.size.length()>.24&&
        (mode==='board'||mode==='post'||mode==='veneer'||mode==='stone'||mode==='metal'||mode==='pane')){
        const released=divide(p,hit,rng,2);
        if(released){
          hit.broken=released;
          hit.effect=hit.tool==='saw'?'Sawn through':'Drilled through';
          hit.scatter=hit.tool==='saw'?5:2;room.refresh();return;
        }
      }
      kick(previous??p,hit,rng,true);hit.effect='Debris moved';return;
    }
    if(mode==='drink'){
      retire(p);hit.spill={kind:'drink',origin:p.center};hit.poured=true;
      hit.broken=1;hit.effect='Drink spilled';room.refresh();return;
    }
    if(!p.loose&&!hit.landing&&!precise&&hit.tool!=='pry'&&
      (heavy?mode==='metal'&&p.weight>=20&&hit.stage<2:hit.stage<resistance(p,mode))){
      mark(p,mode,hit);return;
    }
    if(breakBath(p,hit,rng,tools)||strikeTable(p,hit,rng,tools))return;
    let inherited;
    if(falling){
      const b=chips.world.getRigidBody(p.handle);
      inherited={v:b.linvel(),w:b.angvel(),center:b.worldCom()};
    }
    const count=limit(p,mode)||(precise&&(mode==='metal'||mode==='handle'||mode==='trim')?2:0);
    // A low, light contact slides the unbroken vessel. Its own first hard
    // landing can still break it at a different point on the moving skin.
    const pry=hit.tool==='pry';
    const tip=!wedged&&!heavy&&!precise&&!hit.landing&&(mode==='china'||mode==='glass')&&
      (pry||at.y<p.box.min.y+.27*p.size.y);
    const lever=pry&&!p.shards&&(mode==='lamp'||mode==='handle'||mode==='metal'||
      mode==='board'&&!p.winter.mount&&p.size.length()<1.2);
    if(lever){
      kick(p,hit,rng,true);hit.broken=1;hit.effect=mode==='lamp'?failures.lamp:'Mount pulled free';
      room.refresh();return;
    }
    const smash=falling||hit.landing&&!sheet||heavy&&(
      mode==='glass'||mode==='china'||mode==='lamp'||
      mode==='crumb'&&type==='cookie'||mode==='fruit'&&p.size.length()<.24);
    let free;
    const local=count&&!tip&&!falling&&localSheet(p,mode);
    if(count&&!tip){
      const bite=!p.shards&&!smash&&type==='vessel'&&hit.tool==='cane'&&hit.drive&&vesselBite(p,hit,fracture);
      if(bite){
        divide(p,{...hit,winterCuts:bite.cuts},rng,bite.cuts.length,true);
        if(p.shards){free=bite.free;hit.bite=true;hit.chipSize=p.kind==='glass'?.46:.2}
      }
      const stock=(previous??p).mesh.geometry;
      const tooling=!falling&&!p.cuts&&precise&&stock.index.count<=18000&&
        (mode==='post'||mode==='board'||mode==='stone'||mode==='bath'||mode==='metal'||mode==='veneer');
      const material=local||tooling?mode:!precise&&!wedged&&impactMode(p,mode,smash);
      if(material&&(!p.shards||previous&&material!=='hollow'&&p.shards.length<(local?96:48))){
        free=new Set();
        const compact=local&&p.shards?.length>=48;
        const toolContact=(local&&(precise||pry)||tooling)?hit:null;
        const notch={mode:material,at,heavy:heavy||hit.landing,rng,free,local,compact,toolContact};
        divide(p,{...hit,notch},rng,count+26,true);
      }
      if((local||tooling&&previous)&&!free?.size){
        // Only an already small, seated tooth may come out in one piece.
        // A rejected cut (or a spent cut budget) is a mark, not a pry bar.
        if(!previous||previous.size.length()>.25){mark(p,mode,hit);return}
        free=new Set([previous.mesh.geometry]);
      }
      if(!p.shards)divide(p,hit,rng,count,true);
    }
    if(!p.shards){
      // A failed live cap must not turn a seated slab into a loose body.
      if(hit.landing&&!falling&&sheet){mark(p,mode,hit);return}
      if(!hit.landing||!falling)kick(p,hit,rng,true);
      hit.broken=falling?0:1;
      hit.effect=falling?'Debris moved':tip?'Vessel tipped':mode==='post'?'Joinery broken':
        mode==='board'?'Board knocked loose':mode==='glass'||mode==='china'?'Vessel knocked loose':failures[mode];
    }else{
      const target=free?.size?firstLeaf(p,at,free):previous??firstLeaf(p,at);
      const release=q=>{
        if(q.loose)return;
        kick(q,hit,rng,q===target,inherited,q.mesh.geometry.userData.plug);hit.broken++;
      };
      // A moving parent may never leave fixed pieces in mid-air. Conversely
      // a heavy impact *on* a seated sheet opens a hole, not every joint.
      if(wedged){
        // The heel stays in the well. Further contacts can still take a
        // wall or break the foot away sector by sector.
        const region=target.mesh.geometry.userData.magnum;
        const neck=p.shards.find(q=>q.mesh.geometry.userData.magnum==='neck');
        if(!neck.loose&&(region==='neck'||region==='wall'&&!precise))hit.openedMagnum=true;
        release(target);
        if(hit.openedMagnum)release(neck);
      }else release(target);
      if(free?.size)for(const q of p.shards)if(free.has(q.mesh.geometry))release(q);
      if(smash&&!wedged)p.shards.forEach(release);
      else if(hit.tool==='saw'&&!free?.size&&(p.cuts||mode==='pane')&&!wedged){
        for(const q of p.shards)if(!q.loose&&swept(q.mesh.geometry,hit)){
          if(p.winter.key==='suite-runner')tearRunner(q,chips.world);
          release(q);
        }
        if(mode==='pane')unsupportedSpan(p.shards,[],release,{frame:p});
      }else if(mode==='post'&&!precise){
        // Only the portion below a severed upright is still tenoned in.
        for(const q of p.shards)if(q.mesh.geometry.boundingBox.min.y>p.box.min.y+.007)release(q);
      }else if(free?.size){
        if(local&&(mode==='pane'||p.winter.key.endsWith('-front')))unseatFrame(p,release);
        else if(mode==='pane')unsupportedSpan(p.shards,[],release,{frame:p});
      }else if(!wedged&&(sheet||mode==='glass'||mode==='china'||mode==='lamp')){
        const radial=mode==='pane'&&!p.cuts&&p.shards.length===48;
        let radius=precise?0:radial?(heavy?.21:.092):mode==='stone'?(heavy?.104:.044):heavy?.081:.024;
        let adjacent;
        for(const q of p.shards)if(!q.loose&&radius){
          const d=distanceToSkin(q.mesh.geometry,at,radius);
          if(d>=radius)continue;
          if(radial)release(q);
          else{adjacent=q;radius=d}
        }
        if(adjacent)release(adjacent);
        if(radial)unsupportedSpan(p.shards,[],release,{frame:p});
      }
      if(precise&&mode==='post'&&free?.size)unsupportedSpan(p.shards,[],release,{sole:p.box.min.y});
      hit.effect=precise?(hit.tool==='saw'?'Sawn through':'Drilled through'):
        previous?'Edge knocked out':failures[mode];
    }
    if(!falling&&(mode==='crumb'||mode==='fruit'))hit.spill={kind:mode==='fruit'?'pulp':'crumb',origin:hit.point};
    hit.scatter=hit.bite?(p.kind==='glass'?11:3):mode==='crumb'||mode==='fruit'?0:p.kind==='glass'?6:p.kind==='wood'?9:
      p.kind==='ceramic'?5:p.kind==='fabric'?2:p.kind==='paper'?3:mode==='metal'?0:1;
    if(precise){
      hit.chipSize=hit.tool==='drill'?.39:.64;
      if(hit.tool==='drill')hit.scatter=Math.min(2,hit.scatter);
      else if(p.kind==='metal')hit.scatter=5;
    }
    room.refresh();
  }

  // A tabletop is not a single switch. Start with the authored board seams,
  // then cut across the bending moment if the centre leaves the support hull.
  function settle(p,standing,hit,rng){
    if(settleBath(p,standing,hit,rng,tools))return;
    if(settleTable(p,standing,hit,rng,tools))return;
    const mode=p.winter.response;
    if(mode==='drink'){
      if(!standing.length){retire(p);hit.spill={kind:'drink',origin:p.center};hit.broken++}
      return;
    }
    const span=p.winter.supports.length>1&&!p.winter.mount&&p.size.y<.48*Math.max(p.size.x,p.size.z)&&
      (mode==='board'||mode==='pane'||mode==='stone'||mode==='padding'||mode==='metal');
    const buckle=span&&standing.length&&standing.length<p.winter.supports.length?lossPlane(p,standing):null;
    const load=buckle?{piece:hit.piece,seed:hit.seed,point:buckle.origin,buckle}:hit;
    const drop=q=>{if(!q.loose){kick(q,load,rng,false);hit.broken++}};
    if(!standing.length){
      if(p.shards)p.shards.forEach(drop);else drop(p);
      return;
    }
    if(p.shards&&p.winter.key==='toast-bottle'){
      // The bottle is tilted inside the cooler. All four heel sectors bear
      // on the well, not just the one with the lowest world-space vertex.
      let sole=-Infinity;
      for(const q of p.shards)if(!q.loose&&q.mesh.geometry.userData.magnum==='heel')
        sole=Math.max(sole,q.mesh.geometry.boundingBox.min.y);
      unsupportedSpan(p.shards,standing,drop,{sole});
      return;
    }
    // In an upright vessel the stem, shoulder and wall carry one another.
    // A foot on the table is not evidence the bowl still reaches it.
    if(p.shards&&(mode==='glass'||mode==='china')&&standing.every(base=>base.box.max.y<=p.box.min.y+.01)){
      unsupportedSpan(p.shards,standing,drop,{sole:p.box.min.y});
      return;
    }
    // Stacked socket assemblies have one physical sole. A separated post
    // above the missing foot cannot stay suspended on its own fitting.
    if(p.shards&&p.size.y>.06&&standing.every(base=>base.box.max.y<=p.box.min.y+.01)&&
      !p.shards.some(q=>!q.loose&&q.mesh.geometry.boundingBox.min.y<p.box.min.y+.009)){
      p.shards.forEach(drop);return;
    }
    if(buckle){
      const rigid=mode==='board'||mode==='stone'||mode==='pane';
      if(rigid&&!p.shards)divide(p,load,rng,Math.max(2,p.cuts?.length??0),true);
      else if(rigid){
        // Iterate the pre-cut slots only. The host replaces them copy-on-write
        // and the original undo snapshot still owns each previous geometry.
        for(const [i,q] of p.shards.entries())if(!q.loose&&!overhang(q.mesh.geometry.boundingBox,buckle)){
          load.shard=i;divide(p,load,rng,2,true);
        }
      }
      if(!p.shards){drop(p);return}
      // A cap can meet an existing seam exactly, leaving an unsplit strip.
      // If its centre is over the void, that whole strip must pivot free.
      for(const q of p.shards)if(!q.loose&&beyondFulcrum(q.mesh.geometry.boundingBox,buckle))drop(q);
    }
    if(span&&p.shards&&(mode==='board'||mode==='stone'||mode==='pane'))unsupportedSpan(p.shards,standing,drop);
  }
  return {strike,settle,breakLower,peel};
}
