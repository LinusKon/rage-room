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
export function furnish(level,signal){
  const furniture=new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./fitout.worker.js',import.meta.url),{type:'module'});
    function done(){worker.terminate();signal.removeEventListener('abort',cancel)}
    function cancel(){done();reject(signal.reason)}
    signal.addEventListener('abort',cancel,{once:true});
    worker.onmessage=({data})=>{done();resolve(data)};
    worker.onerror=e=>{done();reject(Error(e.message))};
    worker.postMessage(level);
  });
  const loader=new T.TextureLoader();
  return Promise.all([furniture,loader.loadAsync(owner),loader.loadAsync(silver)]).then(unpack);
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
  function* link(programs){
    // Like the host's startup pass, don't queue every variant before the first
    // uniform query. On drivers without parallel links even isReady() is a no-op.
    const size=renderer.extensions.has('KHR_parallel_shader_compile')?4:1;
    let until=performance.now()+3;
    for(let i=0;i<meshes.length;){
      const first=programs.length,previous=renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      try{
        do{
          batch.children.length=0;
          while(batch.children.length<size&&i<meshes.length)batch.children.push(meshes[i++]);
          renderer.compile(batch,camera,sample);
        }while(i<meshes.length&&programs.length===first&&performance.now()<until);
      }finally{renderer.setRenderTarget(previous)}
      const added=programs.slice(first);
      if(added.length||performance.now()>=until){
        yield;
        until=performance.now()+3;
      }
      for(const program of added){
        while(!program.isReady()||performance.now()>=until){
          yield;
          until=performance.now()+3;
        }
        program.getUniforms();
      }
    }
    return true;
  }
  // GL can already be lost on the tick before webglcontextlost pauses play.
  // Three's first uniform query can then throw and close the iterator. Only
  // an explicit success in the current cache may admit the player.
  const gl=renderer.getContext();
  let cache,steps;
  return ()=>{
    if(gl.isContextLost())return false;
    if(cache!==renderer.info.programs){
      cache=renderer.info.programs;
      steps=link(cache);
    }
    try{
      if(!steps.next().value)return false;
    }catch(error){
      if(!gl.isContextLost())throw error;
      return false;
    }
    scene.add(root);
    return true;
  };
}

// All registries append a contiguous suffix. The old Rapier snapshot restores
// the world itself, including the *original* door handle, before this is undone.
export function mount(game,specs){
  const {room,structure,winter,sight,input}=game,{loft}=room;
  const root=new T.Group(),backing=loft.backing();
  root.matrixAutoUpdate=false;
  const rows=loft.assign(specs),parts=loft.attach(rows,root);
  const release=[winter.mount(parts,loft.level),structure.attach(parts,backing),
    input.attach(parts,loft.enclosure()),sight.attach(parts,backing)];
  room.refresh();
  return {parts,stage(cast){
    root.add(cast);
    return reveal(game,root);
  },remove(){
    root.removeFromParent();
    for(const off of release)off();
    loft.detach(parts);loft.unassign();
    for(const surface of backing){surface.removeFromParent();surface.geometry.dispose()}
    room.scenery.length-=backing.length;
    room.refresh();
  }};
}
