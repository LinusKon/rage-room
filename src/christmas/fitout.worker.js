// Only launched by a knock. Generate stone, cloth, cut surfaces and joinery
// off the render thread. Transfer the *original* arrays, not a JSON/GLB copy.
import {penthouse} from './penthouse.js';
import {salon} from './salon.js';
import {salonLife} from './salon-life.js';
import {suite} from './suite.js';
import {spa} from './spa.js';
import {greenRoom} from './santa-room.js';
import {patisserie} from './patisserie.js';
import {horloge} from './horloge.js';
import {afterHours} from './after-hours.js';
import {backstage} from './backstage.js';
import {souvenirs} from './souvenirs.js';
import {fibreCuts} from './loft-fibres.js';
import {brittleCuts} from './loft-brittle.js';
import {studyFor} from './loft-studies.js';

const buffers=new Set(),materials=new Map(),parts=[],tiles=[];
function array(a){buffers.add(a.buffer);return a}
function finish(m){
  if(materials.has(m))return materials.get(m);
  const {roughness,metalness,emissive,emissiveIntensity,transparent,opacity,depthWrite,flatShading,side,map}=m;
  const result={roughness,metalness,emissive:emissive.getHex(),emissiveIntensity,transparent,opacity,depthWrite,flatShading,side,alphaTest:m.alphaTest};
  if(map){
    const {data,width,height}=map.image;
    result.map={data:array(data),width,height};
  }
  materials.set(m,result);return result;
}
function surface(g,level){
  g.translate(0,level,0);
  const attributes={};
  for(const [name,a] of Object.entries(g.attributes))attributes[name]=[array(a.array),a.itemSize,a.normalized];
  return {index:array(g.index.array),attributes,userData:g.userData};
}
function build(level){
  function add({geometry,cuts,material,parent,lights,...spec}){
    geometry.computeBoundingBox();
    const {min,max}=geometry.boundingBox;
    const mount=['slab','ceiling','wall'].includes(parent)?parent:null;
    let links=mount?[]:parent;
    if(mount==='slab'){
      if(spec.key.startsWith('ph-floor-'))tiles.push({key:spec.key,min,max});
      else{
        // Load-bearing area, not the nearest tile centre. An object spanning
        // a grout line can survive the loss of *one* contact.
        links=tiles.filter(t=>Math.min(max.x,t.max.x)-Math.max(min.x,t.min.x)>.001&&
          Math.min(max.z,t.max.z)-Math.max(min.z,t.min.z)>.001).map(t=>t.key);
      }
    }
    // Cut in the modelling frame. The skin and every fragment then make
    // the same trip upstairs, without replacing authored joints or seams.
    if(!cuts?.length){
      if(spec.kind==='glass'||spec.kind==='ceramic')cuts=brittleCuts(spec,geometry);
      else if(spec.kind==='fabric'||spec.kind==='paper')cuts=fibreCuts(spec,geometry);
    }
    if(lights)for(const light of lights)light.at[1]+=level;
    const skin=surface(geometry,level);
    // The visible skins now have their final world coordinates. Calculate
    // their exact bounds here, not on the first render or when opening 5B.
    geometry.computeBoundingSphere();
    skin.box=geometry.boundingBox;skin.sphere=geometry.boundingSphere;
    parts.push({...spec,...studyFor(spec),loft:true,mount,parent:links,lights,material:finish(material),
      geometry:skin,cuts:cuts?.map(g=>surface(g,level))});
  }
  penthouse(add);spa(add);salon(add);suite(add);salonLife(add);greenRoom(add);
  patisserie(add);horloge(add);
  afterHours(add);backstage(add);souvenirs(add);
  self.postMessage(parts,[...buffers]);
}
self.onmessage=({data})=>build(data);
