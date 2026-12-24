import * as T from 'three';
import {sugarBurst} from './cane.js';
import {simmer} from './simmer.js';
import {combustion} from './combustion.js';
import {ceilingLeak} from './ceiling-leak.js';
import {leakFilm} from './leak-film.js';
import {plumes} from './plumes.js';
import {television} from './yule-log.js';

// All fairy lights share one depth-tested draw. Only a few pools of warm bounce
// enter the apartment's actual lighting pass; no shadow pass per little lamp.
function glowMap(){
  const n=96,data=new Uint8Array(n*n*4);
  for(let i=0;i<n*n;i++){
    const x=(2*(i%n)+1)/n-1,y=(2*Math.floor(i/n)+1)/n-1,r=Math.hypot(x,y);
    data.fill(255,4*i,4*i+3);
    data[4*i+3]=Math.round(255*Math.max(0,(.67*Math.exp(-r*r*42)+.34*Math.exp(-r*r*4))*(1-r*r)));
  }
  const map=new T.DataTexture(data,n,n);map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}
function flameGeometry(){
  const profile=[[0,-.017],[.005,-.013],[.0075,-.006],[.006,.002],[.0038,.009],[.0017,.017],[0,.024]];
  return new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),14);
}
function flameMaterial(){
  // Thin blue rim at the wick, a dark inner cone and hot wax vapour above.
  // Only the tip bends; the foot must not skate when the candle rolls.
  return new T.ShaderMaterial({
    uniforms:{seconds:{value:0}},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float seconds;
      varying float height,face;
      void main(){
        height=(position.y+.017)/.041;
        float phase=seconds*9.75+float(gl_InstanceID)*11.48;
        vec3 p=position;
        p.x+=height*height*(.0025+.0026*sin(phase-3.*height)+.0018*sin(phase*2.21-height));
        vec4 view=modelViewMatrix*instanceMatrix*vec4(p,1.);
        face=abs(dot(normalize(-view.xyz),normalize(normalMatrix*mat3(instanceMatrix)*normal)));
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      varying float height,face;
      void main(){
        float inner=smoothstep(.16,.49,height+.25*(1.-face));
        float rim=smoothstep(.0,.49,face);
        float hot=inner*rim*(1.-smoothstep(.46,1.04,height));
        vec3 colour=mix(vec3(.106,.162,.74),vec3(1.1,.29,.014),smoothstep(.06,.24,height));
        colour+=vec3(.34,.64,.42)*hot;
        gl_FragColor=vec4(colour,(.22+.75*inner)*(.37+.63*rim));
        #include <colorspace_fragment>
      }`,
  });
}

// Radiant contribution of the complete fixture, range, then the offset
// between the sockets and their pool of reflected light, in metres.
const loftPools={
  salonTree:[2.5,3.75,.38,-.07,.26],salonLamp:[1.72,3.45,-.26,.06,0],
  salonSide:[3.75,4.5,.21,-.15,0],suiteDinner:[5.1,4.9,0,-.24,0],
  suiteKitchen:[2.35,3.8,0,-.23,-.36],suiteBar:[1.9,3.3,0,-.17,.4],
  phEast:[2.6,4.25,-.46,0,0],phGate:[1.46,3.5,-.42,-.15,0],
  spaTub:[3.85,4.55,-.3,-.30,-.18],spaMirror:[3.4,3.75,-.06,.02,.56],
  santaMirror:[3.35,3.8,-.32,-.07,.43],santaTree:[2.5,3.35,-.24,.09,.06],
};
function emitters(parts,lights){
  const sources=[],pools=new Map();
  let candles=0;
  for(const p of parts){
    const w=p?.winter;
    if(!w?.lights?.length)continue;
    const candle=w.type==='wax',intensity=p.base.emissiveIntensity;
    for(const light of w.lights){
      const at=new T.Vector3(...light.at);
      // Keep the two pools above the actual candle groups, not over the cookies.
      const group=light.group??(candle?(at.x< -1.3?'left':'right'):
        at.y>2.06&&at.x< -2?'window':at.y>1.23?'top':'lower');
      // A row of sconces needs a pool *at each shade*, not one very bright
      // spot between them. Keep strings and each chandelier grouped.
      const individual=group==='phEast'||group==='spaMirror'||group==='suiteBar';
      const key=individual?p:group;
      if(!pools.has(key)){
        const lamp=w.loft?lights.add(light.color,loftPools[group][1],true):
          lights.add(candle?0xffa051:group==='supperStars'?0xffda9e:0xffbd70,candle?2.12:2.65);
        pools.set(key,{lamp,group,total:0,active:0,energy:0});
      }
      const pool=pools.get(key);
      pool.total++;pool.lamp.position.add(at);
      pool.energy+=group==='presents'?.164:candle?.096:group==='supperStars'?1.43:w.type==='lantern'?.084:
        group==='window'?.006:group==='sofa'?.071:light.group?.034:.0095;
      sources.push({p,at,group,candle,pool,intensity,size:light.size,color:new T.Color(light.color)});
      if(candle)candles++;
    }
  }
  for(const pool of pools.values()){
    const key=pool.group,pos=pool.lamp.position.divideScalar(pool.total);
    if(loftPools[key]){
      const [power,,x,y,z]=loftPools[key];
      pool.energy=key==='phEast'?1.24:key==='spaMirror'?1.7:key==='suiteBar'?(pos.y>4.8?.44:.29):power;
      pos.x+=x;pos.y+=y;pos.z+=z;
    }else if(key==='lower'||key==='top'){pos.x+=key==='top'?.41:.54;pos.z-=.37}
    else if(key==='supperStars'){pos.y-=.23;pos.z-=.104;pos.x+=.07}
    else if(key==='presents'){pos.y+=.108;pos.z-=.087}
    else if(key==='window'||key.endsWith('Stars'))pos.x+=.18;
    else if(key==='sofa'){pos.x-=.525;pos.y-=.33}
    else if(key==='lintel'){pos.z+=.238;pos.y+=.019}
    else if(key==='cupboard'){pos.z-=.407;pos.y-=.42}
    else if(key==='headboard')pos.z+=.293;
    else if(key==='breakfast'){pos.x-=.109;pos.y+=.11;pos.z-=.088}
    else{pos.y+=.048;pos.z+=.043}
  }
  return {sources,pools,candles};
}
export function practicals(scene,parts,{snow,atlas,signal,fields,lights},consume,audio,pause,reduced){
  const sugar=sugarBurst(scene),steam=simmer(scene,parts);
  const ceiling=ceilingLeak(),burn=combustion(atlas,parts,consume,ceiling),gas=plumes(scene,burn,fields,lights);
  const rain=leakFilm(scene,parts,ceiling,fields.air);
  const screen=television(signal,lights,pause,reduced);
  const plane=new T.PlaneGeometry(1,1),glow=new T.MeshBasicMaterial({map:glowMap(),
    blending:T.AdditiveBlending,transparent:true,opacity:.70,depthWrite:false});
  const lower=emitters(parts,lights);
  const fire=new T.InstancedMesh(flameGeometry(),flameMaterial(),lower.candles);
  function install(mesh,order){
    mesh.renderOrder=order;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);return mesh;
  }
  install(fire,6);
  const floors=[];
  function mount(floorParts,level){
    if(floorParts)lights.mountUpper(floorParts,level);
    const group=floorParts?emitters(floorParts,lights):lower;
    group.halos=install(new T.InstancedMesh(plane,glow,group.sources.length),5);
    floors.push(group);
    return ()=>{
      floors.pop();
      group.halos.removeFromParent();group.halos.dispose();lights.clearUpper();
    };
  }
  mount();
  const pose=new T.Object3D(),offset=new T.Vector3(),wick=new T.Vector3();
  const right=new T.Vector3(),listener=new T.Vector3(),toward=new T.Vector3();
  let heard=-1,gain=0,cutoff=0,landed=0,quenched=0;
  function sound(camera){
    if(!burn.active.length||!audio.floors.down.level){
      if(heard!==-1)audio.fire(0,0);
      heard=-1;return;
    }
    // Turning changes the pan, not which patch is loudest. Re-sample
    // distance only when the listener or the actual flame field moves.
    if(heard!==burn.revision||!listener.equals(camera.position)){
      listener.copy(camera.position);heard=burn.revision;
      // Sum independent patches as power, limiting the source *before*
      // propagation. A densely sampled crown mustn't cancel distance loss.
      let power=0,received=0,loudest=0;
      for(const c of burn.active){
        const source=(c.tree?.73:.24)*c.flame;
        const level=source/(1+.16*c.at.distanceToSquared(listener));
        power+=source*source;received+=level*level;
        if(level>loudest){loudest=level;toward.subVectors(c.at,listener)}
      }
      cutoff=10800/(1+.045*toward.lengthSq());
      gain=Math.min(1,Math.sqrt(received/Math.max(1,power/2.25)));
      toward.normalize();
    }
    right.setFromMatrixColumn(camera.matrixWorld,0);
    audio.fire(gain,toward.dot(right),cutoff);
  }
  function update(camera,time){
    steam.update(time);snow.value=time;
    fire.material.uniforms.seconds.value=time;
    screen();gas.update(reduced.matches?0:burn.time);
    rain.update(camera,burn.time,burn.revision,reduced.matches);
    // Consume each real impact once, even upstairs or muted. A stationary
    // view, pause, or restored snapshot must not replay an earlier splash.
    const water=ceiling.state,hit=water.landed>landed,cold=water.quenched>quenched;
    landed=water.landed;quenched=water.quenched;
    if((hit||cold)&&camera.position.y<2.77)audio.drip(ceiling,camera,hit,cold);
    sound(camera);
    for(const group of floors)draw(group,camera,time);
    lights.update(camera.position);
  }
  function draw({sources,pools,halos,candles},camera,time){
    for(const pool of pools.values())pool.active=0;
    let i=0,j=0;
    for(const s of sources){
      const {p,candle,pool}=s;
      const out=candle?!burn.wick(p):p.loose;
      p.base.emissiveIntensity=p.loose||out?0:s.intensity;
      if(out)continue;
      const at=candle?wick.copy(s.at):s.at;
      if(p.loose){
        // Keep the flame vertical even when the wax is on its side.
        at.y-=.014;at.applyMatrix4(p.mesh.matrix);at.y+=.017;
      }else if(candle)at.applyMatrix4(p.mesh.matrix);
      const phase=time*8.1+p.index*2.3;
      const flicker=candle?1+.071*Math.sin(phase)+.05*Math.sin(phase*2.63):1;
      if(!p.loose)pool.active+=flicker;
      if(candle){
        pose.position.copy(at);pose.rotation.set(.083*Math.cos(phase),0,.15*Math.sin(phase*.77));
        pose.scale.set(1,flicker,1);pose.updateMatrix();fire.setMatrixAt(j++,pose.matrix);
      }
      offset.subVectors(camera.position,at).setLength(candle?.008:.014);
      pose.position.copy(at).add(offset);pose.quaternion.copy(camera.quaternion);
      pose.scale.setScalar(s.size*flicker);pose.updateMatrix();
      halos.setMatrixAt(i,pose.matrix);halos.setColorAt(i++,s.color);
    }
    for(const pool of pools.values())pool.lamp.intensity=pool.energy*pool.active/pool.total;
    halos.count=i;halos.instanceMatrix.needsUpdate=true;
    if(halos.instanceColor)halos.instanceColor.needsUpdate=true;
    if(candles){fire.count=j;fire.instanceMatrix.needsUpdate=true}
  }
  return {sugar,steam,burn,gas,ceiling,air:fields.air,update,mount,bindActor:lights.bindActor,
    get sockets(){return floors.at(-1).sources},
    get lit(){return floors.reduce((n,g)=>n+g.halos.count,0)},get candles(){return fire.count},
    get screen(){return signal.driver?.y??0}};
}
