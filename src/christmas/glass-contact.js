import {
  BufferGeometry, DynamicDrawUsage, Float32BufferAttribute, InstancedMesh, LineBasicMaterial,
  LineSegments, Object3D, ShaderMaterial, SphereGeometry, Vector3,
} from 'three'
import { createRng } from '../util/rng.js'
import { exposeEdges, table } from './table-fracture.js'

// Branch at kinks in a radial fracture. A short circumferential crack
// sometimes connects two rays, but neither can cross an existing hole.
function fan({x,z,seed,tool,angle}) {
  const random = createRng(seed), segments = []
  function spoke(x,z,angle,length,n,fork) {
    for (let i=0; i<n; i++) {
      const a = angle + .46*(random()-.5), d = length*(.6+.8*random())/n
      const dx = d*Math.cos(a), dz = d*Math.sin(a)
      segments.push({x,z,dx,dz})
      x += dx; z += dz
      if (fork && (i===1 || i===4)) {
        const turn = (.33+.56*random()) * (random()<.5 ? -1 : 1)
        spoke(x,z,a+turn,length*(.18+.24*random()),4,false)
      }
    }
  }
  // A cutter starts cracks at the two ends of the slit; a small rotary
  // bit crazes only the lip. A lever fans open on the lifted side.
  const drill = tool==='drill', saw = tool==='saw', pry = tool==='pry'
  const count = drill ? 7 : saw ? 10 : pry ? 9 : 14
  const reach = drill ? .26 : saw ? .53 : pry ? .68 : tool==='cane' ? .77 : 1
  for (let i=0; i<count; i++) {
    const sweep = ((i+.83*random())/count-.5)*2*Math.PI
    const a = angle+(saw ? (i%2)*Math.PI+sweep*.32 : pry ? sweep*.63 : sweep)
    const start = segments.length, d = saw ? (i%2 ? -.11 : .11) : 0
    spoke(x+d*Math.cos(angle),z+d*Math.sin(angle),a,reach*(.29+.31*random()),8,!drill)
    if (!drill && random()<.6) {
      const kink = segments[start+10]
      spoke(kink.x,kink.z,a+1.64,reach*(.055+.112*random()),4,false)
    }
  }
  return segments
}

// Work on the struck side of the pane. Clip against the actual triangles,
// so neither the frame, the bevel nor a hole left by an earlier hit glows.
function clipFace(g,{axis,u,v,depth,offset},segments) {
  const ids=g.index.array, attr=g.attributes.position, points=[], tip=[0,0,0]
  tip[axis]=depth+offset
  const put=(a,b)=>{tip[u]=a;tip[v]=b;points.push(tip[0],tip[1],tip[2])}
  const U=[],V=[],nx=[],nz=[]
  for (let i=0; i<ids.length; i+=3) {
    let j=0
    for (;j<3;j++) {
      const k=ids[i+j]
      if (Math.abs(attr.getComponent(k,axis)-depth)>.0001) break
      U[j]=attr.getComponent(k,u);V[j]=attr.getComponent(k,v)
    }
    if (j<3) continue
    const sign=Math.sign((U[1]-U[0])*(V[2]-V[0])-(V[1]-V[0])*(U[2]-U[0]))
    if (!sign) continue
    for (j=0;j<3;j++) {
      const next=(j+1)%3
      nx[j]=sign*(V[j]-V[next]);nz[j]=sign*(U[next]-U[j])
    }
    for (const {x,z,dx,dz} of segments) {
      let lo=0, hi=1
      for (j=0;j<3 && hi>lo;j++) {
        const distance=nx[j]*(x-U[j])+nz[j]*(z-V[j]), slope=nx[j]*dx+nz[j]*dz
        if (slope>0) lo = Math.max(lo,-distance/slope)
        else if (slope<0) hi = Math.min(hi,-distance/slope)
        else if (distance<0) hi = 0
      }
      if (hi>lo) {put(x+lo*dx,z+lo*dz);put(x+hi*dx,z+hi*dz)}
    }
  }
  return points
}

function cracks(p,source,slots,age=0) {
  const segments = fan(source), patches = []
  const material = new LineBasicMaterial({color:0xe3ffff,transparent:true,depthWrite:false})
  for (const slot of slots) {
    const {mesh} = p.shards[slot]
    const points = clipFace(mesh.geometry,source,segments)
    if (!points.length) continue
    const geometry = new BufferGeometry().setAttribute('position',new Float32BufferAttribute(points,3))
    const lines = new LineSegments(geometry,material)
    lines.renderOrder = 1
    // Shard vertices are baked in room coordinates. Inherit its exact pose,
    // including any subsequent blow or removal in a secondary fracture.
    mesh.add(lines)
    patches.push({slot,lines})
  }
  // The impact flash dies; the fine white fracture stays in the glass.
  function update() {
    material.opacity = .175+.44*Math.max(0,1-age/.46)+.385*Math.max(0,1-age/.09)
  }
  update()
  const attached = ({slot,lines}) => lines.parent === p.shards[slot].mesh
  return {
    step(dt) { if (age<.46) { age += dt; update() } },
    snapshot:()=>({index:p.index,source,age,slots:patches.filter(attached).map(q=>q.slot)}),
    status:()=>patches.reduce((n,q)=>n+Number(attached(q) && !p.shards[q.slot].loose),0),
    dispose() {
      for (const {lines} of patches) { lines.removeFromParent(); lines.geometry.dispose() }
      material.dispose()
    },
  }
}

// Fine spray follows the opening, not the flying neck. Deterministic flight
// from the torn lip makes a rewind possible without storing particle poses.
function spray(scene,source,age=0) {
  const {x,y,z,angle,bed,seed} = source, random = createRng(seed)
  const pose = new Object3D(), up = new Vector3(0,1,0), direction = new Vector3()
  // Millimetre-scale drops transmit most of the background. A broken
  // highlight and a bright rim survive when the centre is almost clear.
  const drops = new InstancedMesh(new SphereGeometry(1,8,6),new ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader:`
      varying vec3 eye,n;
      void main(){
        #include <beginnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <project_vertex>
        eye=-mvPosition.xyz;
        n=transformedNormal;
      }`,
    fragmentShader:`
      varying vec3 eye,n;
      void main(){
        vec3 normal=normalize(n), view=normalize(eye);
        float rim=pow(1.-clamp(dot(normal,view),0.,1.),2.);
        vec3 r=reflect(-view,normal);
        float glint=smoothstep(.66,.97,dot(r,vec3(-.48,.72,.5)));
        float light=rim+.93*glint;
        vec3 col=mix(vec3(.68,.395,.118),vec3(1.,.965,.85),min(1.,light));
        gl_FragColor=vec4(col,min(1.,.18+.85*light));
        #include <colorspace_fragment>
      }`,
  }),58)
  const jets = Array.from({length:drops.count},(_,i)=>{
    const a = angle+.42+1.85*(random()-.5), speed = .45+1.92*random()
    return {vx:speed*Math.cos(a), vz:speed*Math.sin(a), vy:.62+1.88*random(),
      radius:.0012+.0027*random(), delay:i<12 ? 0 : .087*random()}
  })
  drops.instanceMatrix.setUsage(DynamicDrawUsage)
  drops.frustumCulled = false
  scene.add(drops)
  function update() {
    let count = 0
    for (const {vx,vy,vz,radius,delay} of jets) {
      const t = age-delay, height = y+t*(vy-4.905*t)
      if (t<0 || height<bed) continue
      pose.position.set(x+vx*t,height,z+vz*t)
      pose.quaternion.setFromUnitVectors(up,direction.set(vx,vy-9.81*t,vz).normalize())
      pose.scale.set(1,1+1.85*Math.max(0,1-t/.27),1).multiplyScalar(radius)
      pose.updateMatrix(); drops.setMatrixAt(count++,pose.matrix)
    }
    drops.count = count
    drops.instanceMatrix.needsUpdate = true
  }
  update()
  return {
    step(dt) { age += dt; update(); return drops.count>0 },
    snapshot:()=>({source,age}),
    status:()=>drops.count,
    dispose() {
      drops.removeFromParent(); drops.dispose(); drops.geometry.dispose(); drops.material.dispose()
    },
  }
}

// Two seated banks of blown glass have no air between them and nothing to
// reflect. Only draw a section where its other half has gone. Every joint
// is one pair of triangles on the very same three points.
function joinWalls(p) {
  const banks = new Map(), {min} = p.box
  for (const {loose,mesh:{geometry}} of p.shards) {
    const {position,outside} = geometry.attributes, ids = geometry.index.array
    for (let i=0; i<outside.count; i++) if (outside.getX(i)===-2) outside.setX(i,0)
    outside.needsUpdate = true
    if (loose) continue
    for (let i=0; i<ids.length; i+=3) {
      const face = [ids[i],ids[i+1],ids[i+2]]
      if (face.some(j => outside.getX(j)!==0)) continue
      // The sum of the corners in 20-micron steps from the vessel's own box.
      let key = 0
      for (let k=0; k<3; k++) {
        let sum = -3*min.getComponent(k)
        for (const j of face) sum += position.getComponent(j,k)
        key = key*131072+Math.round(sum*50000)
      }
      const other = banks.get(key)
      if (other) other.back = { outside,face }
      else banks.set(key,{ outside,face,back:null })
    }
  }
  for (const {outside,face,back} of banks.values()) if (back)
    for (const side of [{ outside,face },back]) for (const j of side.face) side.outside.setX(j,-2)
}

export function glassContact({room,scene,chips}) {
  const webs = [], blown = new Set(), tables = new Set()
  let jet
  return {
    settle(p) {
      if (!p.shards) return
      if (p.kind==='glass' && /^(glass|lamp)$/.test(p.winter.response)) {
        blown.add(p); joinWalls(p)
      }
      if (table(p)) { tables.add(p); exposeEdges(p) }
    },
    after(p,hit) {
      if (!hit.broken || !p.shards || hit.rehit) return
      if (p.winter?.response==='pane' && p.winter.loft) {
        const size=p.size, axis=size.y<Math.min(size.x,size.z)?1:size.x<size.z?0:2
        const u=axis===0?1:0, v=axis===2?1:2
        const at=hit.localPoint??hit.point, slots=[]
        const front=at.getComponent(axis)>=p.center.getComponent(axis)
        const depth=(front?p.box.max:p.box.min).getComponent(axis)
        const direction=hit.localKerf??hit.drive
        const angle=direction ? Math.atan2(direction.getComponent(v),direction.getComponent(u)) :
          Math.atan2(at.getComponent(v)-p.center.getComponent(v),at.getComponent(u)-p.center.getComponent(u))
        const source={axis,u,v,depth,offset:front?.00035:-.00035,tool:hit.tool,angle,
          x:at.getComponent(u),z:at.getComponent(v),seed:hit.seed}
        // A just-kicked cell is still at its bearing until the next physics
        // tick. Exclude earlier debris before intersecting the new fan.
        for (const [i,q] of p.shards.entries()) if (!q.loose || q.mesh.matrix.equals(q.fit)) slots.push(i)
        if (webs.length===3) webs.shift().dispose()
        webs.push(cracks(p,source,slots))
      } else if (hit.openedMagnum) {
        const neck = p.shards.find(q=>q.mesh.geometry.userData.magnum==='neck')
        const box = neck.mesh.geometry.boundingBox, lip = box.getCenter(new Vector3())
        const velocity = chips.world.getRigidBody(neck.handle).linvel()
        const cooler = room.parts[p.winter.supports[0]]
        jet?.dispose()
        jet = spray(scene,{x:lip.x,y:box.min.y+.016,z:lip.z,bed:cooler.box.min.y,
          angle:Math.atan2(velocity.z,velocity.x),seed:hit.seed})
      }
    },
    step(dt) {
      for (const web of webs) web.step(dt)
      if (jet && !jet.step(dt)) { jet.dispose(); jet = undefined }
    },
    snapshot:()=>({tables:Array.from(tables),blown:Array.from(blown),webs:webs.map(web=>web.snapshot()),jet:jet?.snapshot()}),
    restore(saved) {
      // A leaf keeps its mesh across an undo, so its section faces follow
      // the restored neighbours, not the blow that was taken back.
      tables.clear(); blown.clear()
      for (const p of saved.tables) if (p.shards) { tables.add(p); exposeEdges(p) }
      for (const p of saved.blown) if (p.shards) { blown.add(p); joinWalls(p) }
      for (const web of webs) web.dispose()
      webs.length = 0
      for (const w of saved.webs) webs.push(cracks(room.parts[w.index],w.source,w.slots,w.age))
      jet?.dispose()
      const j = saved.jet
      jet = j && spray(scene,j.source,j.age)
    },
    status:()=>({seatedCracks:webs.reduce((n,w)=>n+w.status(),0), sprayDrops:jet?.status() ?? 0}),
  }
}
