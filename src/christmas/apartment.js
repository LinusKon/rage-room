import * as T from 'three';
import {evergreen} from './evergreen.js';
import {hearth} from './hearth.js';
import {parcels} from './parcels.js';
import {feast} from './feast.js';
import {greens} from './greens.js';
import {papercraft} from './papercraft.js';
import {advent} from './advent.js';
import {winterFinishes} from './finishes.js';
import {winterNight} from './night.js';
import {scorchAtlas} from './scorch.js';
import {fireSignal} from './yule-log.js';
import {fireFields} from './fire-field.js';
import {lighting} from './lighting.js';
import {upstairs} from './upstairs.js';
import {visit} from './visit.js';

const up=new T.Vector3(0,1,0);
const start=new T.Vector3(-.18,1.51,2.51);

// Resolve native part numbers before extending the dense object/part tables. Decorative
// joints use exact parent slots, not the nearest object or a guessed cupboard shelf.
export async function dress({layout,recipe,regions},{studio,model}){
  const {parts}=recipe,{pieces,fragments}=studio;
  const slots=new Map(),native=new Map(),floor=[];
  // The live renderer compiles the underlying stock into the impact shader.
  // A shared finish (e.g. gilt wood and metal) must not alias those programs.
  const finishes=new WeakMap();
  function substrate(source,kind){
    let variants=finishes.get(source);
    if(!variants){
      variants=new Map([[kind,source]]);
      finishes.set(source,variants);
    }else if(!variants.has(kind)){
      const material=source.clone();
      Object.assign(material.defines,source.defines);
      variants.set(kind,material);
    }
    return variants.get(kind);
  }
  for(const [i,p] of parts.entries()){
    native.set(p.nativePart,i+1);
    if(p.role==='tile'&&p.kind==='wood')floor.push(i+1);
  }
  function parquet(g){
    const at=g.boundingBox.getCenter(new T.Vector3());
    at.y=0;
    let best=Infinity,slot;
    for(const i of floor){
      const d=pieces.get(i).geometry.boundingBox.distanceToPoint(at);
      if(d<best){slot=i;best=d}
    }
    if(best>.012)throw Error(`No parquet under ${at.toArray()}`);
    return slot;
  }
  function add({key,type,label,kind,parent,geometry,material,cuts,mass,lights,entry=false,loft=false,mount,exterior=false,study,motion}){
    if(slots.has(key))throw Error(`Duplicate Christmas part: ${key}`);
    if(!loft)geometry.computeBoundingBox();
    const supports=(Array.isArray(parent)?parent:[parent]).map(link=>
      typeof link==='number'?native.get(link):link==='floor'?parquet(geometry):slots.get(link));
    if(supports.some(i=>!i))throw Error(`Missing mount ${parent} for ${key}`);
    const id=regions.push({label,profile:'prop',rect:[0,0,1600,1000]});
    const winter={key,type,supports,mass,lights,entry,loft,mount,exterior};
    const slot=parts.push({id,profile:'prop',role:`winter-${type}`,apartment:true,winter,
      kind:kind==='bread'?'paper':kind,stockKind:type==='wax'?'wax':kind});
    slots.set(key,slot);
    // Only our support graph releases these. The general prop solver would place
    // a hanging sock ON TOP of its hook, or move an entire strand as a tabletop load.
    layout.placed['src-'+String(id).padStart(2,'0')]={idx:id,parent:'wall'};
    material=substrate(material,parts[slot-1].kind);
    if(lights?.length)material=material.clone(); // a broken bulb cannot dim its neighbours
    if(type==='bulb'||lights&&/^(santa-bulb|santa-fairy|salon-lights)-/.test(key))material.defines.FILAMENT=1;
    material.defines.APARTMENT=1;
    if(type==='bough'&&material.alphaTest>0)material.defines.EVERGREEN=1;
    if(loft){
      material.defines.LOFT=1;
      if(type==='glazing'&&material.transparent)material.defines.PLATE_GLASS=1;
      winter.study=study;
      winter.motion=motion;
      if(material.transparent&&kind==='glass'){
        material.defines.CLEAR_GLASS=1;
        material.forceSinglePass=true;
      }
    }
    if(type==='plate')material.defines.FIRED_GLAZE=1;
    pieces.set(slot,{geometry,material});
    if(cuts?.length){
      for(const g of cuts){
        const count=g.attributes.position.count;
        if(!g.attributes.outside)g.setAttribute('outside',new T.BufferAttribute(new Uint8Array(count).fill(1),1));
        g.setAttribute('partId',new T.BufferAttribute(new Uint16Array(count).fill(slot),1));
      }
      if(loft)winter.cuts=cuts;
      else fragments.set(slot,cuts);
    }
  }
  const media=Promise.all([winterNight(model),winterFinishes(studio,native,parts),fireSignal(),fireFields(),lighting()]);
  evergreen(add);parcels(add);hearth(add);
  feast(add);greens(add);papercraft(add);advent(add);
  const [snow,dyes,signal,fields,lights]=await media;
  upstairs(studio,layout,add);
  // Reserve addresses in the two small damage directories, not objects,
  // geometry or physics bodies. Neither directory has to move mid-stroke.
  recipe.capacity=parts.length+1+1408;
  const original=parts.length;
  studio.loft.visit=visit;
  studio.loft.assign=specs=>{
    if(original+specs.length>=recipe.capacity)throw Error('5B exceeds the part directory');
    for(const spec of specs)add(spec);
    return parts.slice(original);
  };
  studio.loft.unassign=()=>{
    while(parts.length>original){
      pieces.delete(parts.length);
      const {id,winter}=parts.pop();
      delete layout.placed['src-'+String(id).padStart(2,'0')];
      slots.delete(winter.key);regions.pop();
    }
  };
  parts[native.get(11209)-1].broadcast=signal;
  studio.christmas={snow,dyes,atlas:scorchAtlas(parts,pieces),signal,fields,lights};
  layout.camera=start.toArray();
  // Put the first swing on glass, inside the same 2.2 m reach as the other tools.
  const target=pieces.get(slots.get('fir-ball27')).geometry.boundingBox.getCenter(new T.Vector3());
  layout.rotation=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(start,target,up)).toArray();
}
