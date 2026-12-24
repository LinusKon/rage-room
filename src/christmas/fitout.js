import * as T from 'three';
import {colourMap,finish} from './craft.js';
import owner from '../../content/christmas/5b-owner.webp?url&no-inline';
import silver from '../../content/christmas/silver.webp?url';

function geometry({index,attributes,userData,box,sphere}){
  const g=new T.BufferGeometry();
  g.setIndex(new T.BufferAttribute(index,1));
  for(const [name,a] of Object.entries(attributes))g.setAttribute(name,new T.BufferAttribute(...a));
  if(box){
    g.boundingBox=new T.Box3().copy(box);
    g.boundingSphere=new T.Sphere().copy(sphere);
  }
  g.userData=userData;
  return g;
}
function unpack([parts,portrait,mirrors]){
  mirrors.flipY=false;
  mirrors.colorSpace=portrait.colorSpace=T.SRGBColorSpace;
  portrait.anisotropy=4;
  const finishes=new Map();
  for(const p of parts){
    const source=p.material;
    if(!finishes.has(source)){
      const {roughness,metalness,map,...extra}=source;
      if(map)extra.map=colourMap(map);
      if(p.key==='lobby-portrait')extra.map=portrait;
      finishes.set(source,finish(roughness,metalness,extra));
    }
    p.material=finishes.get(source);p.geometry=geometry(p.geometry);
    if(p.key==='santa-mirror'||p.key==='spa-mirror'){
      // The map slot owns the silver field until Undo unloads this floor.
      // Don't put it on the shared brass of the surrounding frame.
      p.material=p.material.clone();
      p.material.map=mirrors;
      p.material.defines.SILVERED=1;
    }
    if(p.cuts)p.cuts=p.cuts.map(geometry);
  }
  return parts;
}
// Don't leave a stalled image request alive for the next knock to join.
async function texture(url,signal){
  const image=new Image();
  const cancel=()=>image.removeAttribute('src');
  signal.addEventListener('abort',cancel,{once:true});
  image.crossOrigin='anonymous';image.src=url;
  try{await image.decode()}finally{signal.removeEventListener('abort',cancel)}
  signal.throwIfAborted();
  const map=new T.Texture(image);map.needsUpdate=true;
  return map;
}
export function furnish(level,signal,progress){
  const furniture=new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./fitout.worker.js',import.meta.url),{type:'module'});
    function done(){worker.terminate();signal.removeEventListener('abort',cancel)}
    function cancel(){done();reject(signal.reason)}
    signal.addEventListener('abort',cancel,{once:true});
    worker.onmessage=({data})=>{done();resolve(data)};
    worker.onerror=e=>{done();reject(Error(e.message))};
    worker.postMessage(level);
  });
  const loads=[furniture,texture(owner,signal),texture(silver,signal)];
  let loaded=0;
  return Promise.all(loads.map(p=>p.then(value=>{
    progress(++loaded/loads.length);return value;
  }))).then(unpack);
}

// Link the room and morph variants with the player's lights and target while
// the door is shut. Only game ticks advance this work; Undo drops it outright.
function reveal({renderer,target,camera,scene,lighting},root){
  const sample=lighting(scene),batch=new T.Group(),seen=new Set(),meshes=[];
  root.traverse(mesh=>{
    if(!mesh.material)return;
    if(!mesh.morphTargetInfluences&&!mesh.isSkinnedMesh){
      if(seen.has(mesh.material))return;
      seen.add(mesh.material);
    }
    // compile traverses both its arguments. Visit each attachment once,
    // and only the apartment's lights, not thousands of downstairs props.
    meshes.push(mesh.children.length?Object.create(mesh,{children:{value:[]}}):mesh);
  });
  // Keep a small window of links in flight. Count only the contiguous prefix
  // whose programs have all passed first use, including cache hits behind them.
  const gl=renderer.getContext(),links=[];
  const work={step,done:0,total:meshes.length};
  let cache,limit,sent,idle;
  function link(){
    const until=performance.now()+3;
    // Only query programs submitted on earlier ticks. Without KHR, isReady()
    // is unconditional and getUniforms() may block: drain at most one per tick.
    for(let i=0;i<links.length&&performance.now()<until;){
      const {program}=links[i];
      if(!program.isReady()){i++;continue}
      program.getUniforms();
      links.copyWithin(i,i+1);links.pop();
      idle=0;
      if(limit===1)break;
    }
    if(sent===meshes.length||links.length>=limit||performance.now()>=until)return;
    const previous=renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    try{
      do{
        const first=cache.length,from=sent,size=Math.min(4,limit-links.length);
        batch.children.length=0;
        while(batch.children.length<size&&sent<meshes.length)batch.children.push(meshes[sent++]);
        renderer.compile(batch,camera,sample);
        // A double-sided transparent material can add two programs at once.
        for(let i=first;i<cache.length;i++)links.push({program:cache[i],from});
      }while(sent<meshes.length&&links.length<limit&&performance.now()<until);
    }finally{renderer.setRenderTarget(previous)}
  }
  function step(dt){
    // Loss can precede webglcontextlost by one tick, even inside getUniforms.
    // Recovery replaces the whole program cache; never admit on an old link.
    if(gl.isContextLost())return false;
    if(cache!==renderer.info.programs){
      cache=renderer.info.programs;links.length=sent=work.done=idle=0;
      limit=renderer.extensions.has('KHR_parallel_shader_compile')?8:1;
    }
    try{link()}catch(error){
      if(!gl.isContextLost())throw error;
      return false;
    }
    if(gl.isContextLost()||cache!==renderer.info.programs)return false;
    const done=links[0]?.from??sent;
    if(work.done!==done){work.done=done;idle=0}
    if(done<work.total){
      if((idle+=dt)>45)throw Error('5B material link timed out');
      return false;
    }
    scene.add(root);
    return true;
  }
  return work;
}

// All registries append a contiguous suffix. The old Rapier snapshot restores
// the world itself, including the *original* door handle, before this is undone.
export function mount(game,specs){
  const {room,structure,winter,sight,input}=game,{loft}=room;
  const root=new T.Group(),rows=loft.assign(specs),backing=loft.backing();
  root.matrixAutoUpdate=false;
  const parts=loft.attach(rows,root);
  const unlight=winter.mount(parts,loft.level),detach=structure.attach(parts,backing);
  const unblock=input.attach(parts,loft.enclosure()),uncull=sight.attach(parts,backing);
  room.refresh();
  return {parts,stage(cast){
    root.add(cast);
    return reveal(game,root);
  },remove(rollback=false){
    root.removeFromParent();
    unlight();detach(rollback);unblock();uncull();
    loft.detach(parts);loft.unassign();
    for(const surface of backing){surface.removeFromParent();surface.geometry.dispose()}
    room.scenery.length-=backing.length;
    room.refresh();
  }};
}
