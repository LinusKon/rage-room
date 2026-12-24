import { Matrix4, Quaternion, Vector3 } from 'three'
import { createRng } from '../util/rng.js'
import { clip, outline, slab } from './table-stock.js'
import { crystalRain } from './crystal-rain.js'

const rim = outline(false)
const point = new Vector3(), velocity = new Vector3(), rotation = new Quaternion(), pose = new Matrix4()
const up = new Vector3(0,1,0)

// Test the same clockwise bevel polygons as the actual tabletop, including
// the banks of earlier cuts. Never hit an already missing section.
function wood(top,x,z) {
  x = (x-top.center.x)/.988; z -= top.center.z
  if (Math.abs(x)>1.425 || Math.abs(z)>.624) return
  const count = top.shards?.length ?? 1
  cells: for (let i=0; i<count; i++) {
    const q = top.shards ? top.shards[i] : top
    if (q.loose) continue
    const shape = q===top ? rim : q.mesh.geometry.userData.table
    let a = shape.at(-1)
    for (const b of shape) {
      if ((b.x-a.x)*(z-a.z) > (b.z-a.z)*(x-a.x)+1e-8) continue cells
      a = b
    }
    return q
  }
}

// A heavy blunt load splits two long banks with the grain and shears the
// timber between them. Keep the table's real edge identities so another
// tool can recut, or remove the support of, either bank afterwards.
function punch(top,source,hit,rng,{divide,kick,chips}) {
  const x = (hit.point.x-top.center.x)/.988, z = hit.point.z-top.center.z
  const cuts = [], slot = source.mesh.userData.shard ?? 0
  let core = source===top ? rim : source.mesh.geometry.userData.table
  const split = (u,v,d) => {
    const bank = {}, h = u*x+v*z+d
    const off = clip(core,-u,-v,-h,bank)
    if (off.length<3) return
    core = clip(core,u,v,h,bank)
    cuts.push(slab(false,top.center.x,top.box.max.y,top.center.z,off,top.index))
  }
  const old = top.shards
  let torn
  if (!old || old.length<106) {
    split(.036,1,.195); split(.025,-1,.175)
    split(1,.36,.43); split(-1,.27,.41)
    torn = cuts.length
    split(.12,1,.035)
    if (cuts.length) {
      cuts.push(slab(false,top.center.x,top.box.max.y,top.center.z,core,top.index))
      divide(top,{...hit,shard:slot,winterCuts:cuts},rng,cuts.length,true)
    }
  }
  const drop = q => {
    kick(q,hit,rng,false)
    const b = chips.world.getRigidBody(q.handle)
    b.setLinvel(velocity.set(.13*(rng()-.5),-1.5-.7*rng(),.35*(rng()-.5)),true)
    b.setAngvel(velocity.set((rng()-.5)*7,.24,(rng()-.5)*3),true)
    hit.broken++
  }
  if (old!==top.shards) {
    // Imprinting dents may replace either piece's geometry. Divide puts
    // cut zero into the struck slot and appends the others in cut order.
    const append = old?.length ?? 1
    for (let i=torn; i<cuts.length; i++) drop(top.shards[i ? append+i-1 : slot])
  } else if (source!==top) drop(source)
}

function matrix(body,head) {
  body.rotation(rotation); body.translation(point)
  return pose.makeRotationFromQuaternion(rotation).setPosition(point).multiply(head.local)
}

function blow(p,at,speed,seed) {
  const hit = {piece:p.index,id:p.id,kind:p.kind,profile:p.profile,role:p.role,point:at.clone(),
    localPoint:at.clone(),localNormal:up,nx:0,nz:1,stage:2,broken:0,landing:true,scatter:2,speed,seed}
  if (p.kind==='wood') {
    const {x,y,z} = p.size
    hit.woodSpan = Math.max(x,y,z)
    hit.woodDepth = Math.min(x,y,z)
  }
  return hit
}

export function chandelierContact(context) {
  const {room,scene,chips,kick,divide,loseSupport,retire,ring} = context
  const flights = [], rain = crystalRain(scene,room,wood)
  let last
  function release(head,hit,rng) {
    const dining = head.winter.key==='suite-chandelier', load = [], targets = []
    const attached = dining ? /^suite-(prisms|lamp\d)/ : /^salon-(moon|rod)-/
    let top
    for (const p of room.parts) {
      if (!p?.winter) continue
      const key = p.winter.key
      if (key==='suite-table') top = p
      if (p.loose) continue
      if (dining && /^suite-(goblet|bowl|plate|pudding)/.test(key)) targets.push(p)
      if (!attached.test(key)) continue
      // One moving body, not 108 mutually overlapping glass hulls. The
      // original meshes still receive picks, paint and follow-up blows.
      chips.world.getRigidBody(p.handle).setEnabled(false)
      p.loose = true
      const tips = []
      if (p.kind==='glass') for (const g of key.startsWith('suite-prisms') ? p.cuts : [p.mesh.geometry]) {
        if (!g.boundingBox) g.computeBoundingBox()
        tips.push(g.boundingBox.getCenter(new Vector3()).setY(g.boundingBox.min.y))
      }
      load.push({p,tips}); hit.broken++
    }
    kick(head,hit,rng,true)
    const body = chips.world.getRigidBody(head.handle)
    for (let i=0; i<body.numColliders(); i++) body.collider(i).setCollisionGroups(dining ? 0x00020011 : 0x00020009)
    // The weight of the still-hanging chains damps the initial swing.
    body.linvel(velocity); body.setLinvel(velocity.clampLength(0,.46),true)
    body.angvel(velocity); body.setAngvel(velocity.clampLength(0,.55),true)
    flights.push({head,load,targets,top,dining,seed:hit.seed,speed:0,broken:0})
    hit.broken++; hit.scatter = 3; hit.effect = 'Chandelier torn free'
    room.refresh()
  }

  function detach(f,item,hit,rng) {
    const {p} = item
    f.load.splice(f.load.indexOf(item),1)
    const parent = chips.world.getRigidBody(f.head.handle), m = matrix(parent,f.head)
    if (p.kind==='glass') {
      rain.break(p,m,f.top,rng)
      retire(p)
    } else {
      const b = chips.world.getRigidBody(p.handle)
      b.setTranslation(point.copy(p.center).applyMatrix4(m),false)
      b.setRotation(rotation,false); b.setEnabled(true)
      p.loose = false
      kick(p,hit,rng,p.index===hit.piece)
      b.setAngvel(velocity.set(6*rng()-3,4*rng()-2,6*rng()-3),true)
    }
  }

  function strike(p,hit,rng) {
    if (hit.tool==='spray') return false
    for (const f of flights) {
      const item = f.load.find(a=>a.p===p)
      if (!item) continue
      detach(f,item,hit,rng)
      hit.broken = 1; hit.scatter = 4; hit.effect = p.kind==='glass' ? 'Glass shattered' : 'Stem torn free'
      room.refresh(); return true
    }
    const key = p.winter.key
    if (key!=='suite-chandelier' && key!=='suite-rose' && key!=='salon-ceiling') return false
    if (p.loose) {
      kick(p,hit,rng,true); hit.effect = 'Debris moved'; return true
    }
    if (hit.tool==='cane' && hit.stage<2) {
      hit.scatter = 2; hit.effect = 'Bracket bent'; return true
    }
    if (key==='suite-rose') {
      kick(p,hit,rng,true); hit.broken++
      chips.world.getRigidBody(p.handle).collider(0).setCollisionGroups(0x00020011)
      const head = room.parts.find(q=>q?.winter?.key==='suite-chandelier')
      if (!head.loose) release(head,hit,rng)
      else { hit.effect = 'Mount torn free'; room.refresh() }
    } else release(p,hit,rng)
    return true
  }

  // The joint solver already refreshes when it releases a dependent load.
  // Otherwise update picks and draw batches here, once for that contact.
  function settle(hit) {
    const before = hit.broken
    loseSupport(hit)
    if (hit.broken===before) room.refresh()
  }

  // Drops reach a goblet or the dessert before the brass work hits the
  // table. Each actual strike opens one existing set of wheel-cut joints.
  function crockery(f,at,radius) {
    if (f.broken>=4) return
    for (const p of f.targets) {
      if (p.loose || !p.cuts || at.y>p.box.max.y+.009 || at.y<p.box.min.y-.025) continue
      const x = at.x-p.center.x, z = at.z-p.center.z
      if (x*x+z*z>(p.size.x*.47+radius)**2) continue
      const hit = blow(p,at,f.speed,f.seed+p.index)
      hit.broken = divide(p,{...hit,winterCuts:p.cuts},createRng(hit.seed),p.cuts.length)
      if (!hit.broken) continue
      settle(hit)
      // The nearby bowls often go one tick apart. One clear crack before
      // the lower, much heavier crash of the whole load, not stacked copies.
      if (!f.chimed && (p.kind==='ceramic'||p.kind==='glass')) {
        f.chimed = true; ring(hit)
      }
      f.broken++
      return true
    }
  }

  // Read solved pairs on the next fixed tick, never mutate Rapier inside a
  // callback. Probe the struck bank again: it may have since been removed.
  function bearing(body) {
    const {world} = chips
    let site
    for (let i=0; i<body.numColliders() && !site; i++) {
      const c = body.collider(i)
      world.contactPairsWith(c,other=>{
        if (site || other.parent()?.isDynamic()) return
        world.contactPair(c,other,m=>{
          if (m.numSolverContacts() && !site) { m.solverContactPoint(0,point); site = point.clone() }
        })
      })
    }
    return site
  }

  function advance(f) {
    const body = chips.world.getRigidBody(f.head.handle), m = matrix(body,f.head)
    body.linvel(velocity)
    const site = f.speed>1.9 && bearing(body)
    f.speed = Math.max(f.speed,-velocity.y)
    if (f.dining && f.speed>1.9) {
      const p = point.copy(f.head.center).setY(f.head.box.min.y).applyMatrix4(m)
      if (p.y<f.top.box.max.y+.66 && !crockery(f,p,.028)) {
        probes: for (const {tips} of f.load) for (const tip of tips) {
          if (crockery(f,point.copy(tip).applyMatrix4(m),.026)) break probes
        }
      }
    }
    if (!site && !body.isSleeping()) return false
    const at = site || point.copy(f.head.center).applyMatrix4(m)
    const hit = blow(f.head,at,f.speed,f.seed), rng = createRng(f.seed)
    let glass
    while (f.load.length) {
      const item = f.load.at(-1)
      if (item.p.kind==='glass') glass = item.p
      detach(f,item,hit,rng)
    }
    if (glass) ring({...hit,kind:'glass',id:glass.id,broken:1,scatter:4})
    const {top} = f
    const section = f.dining && Math.abs(hit.point.y-top.box.max.y)<.018 && wood(top,hit.point.x,hit.point.z)
    let broken = 0
    if (section) {
      const split = blow(section,hit.point,f.speed,f.seed+31)
      punch(top,section,split,rng,context)
      broken = split.broken
      if (broken) { settle(split); split.scatter = 7; ring(split) }
    }
    if (!broken) room.refresh()
    last = {key:f.head.winter.key,at:hit.point.toArray(),speed:f.speed,table:broken,settings:f.broken}
    return true
  }

  function draw() {
    for (const {head,load} of flights) for (const {p} of load) {
      p.mesh.matrix.multiplyMatrices(head.mesh.matrix,p.fit)
      p.mesh.matrixWorldNeedsUpdate = true
    }
  }
  return {
    strike, draw,
    step(dt) {
      for (let i=flights.length-1; i>=0; i--) if (advance(flights[i])) flights.splice(i,1)
      return rain.step(dt)
    },
    release:rain.wake,
    after(p,hit) { if (hit.broken) rain.wake(p) },
    get awake() { return rain.awake },
    status:()=>({falling:flights.length,crystal:rain.count,onTable:rain.onTable,last}),
    snapshot:()=>({flights:flights.map(f=>({...f,load:f.load.slice()})),rain:rain.snapshot(),last}),
    restore(saved) {
      for (const f of flights) for (const {p} of f.load) if (!p.ash) {
        p.loose = false; p.mesh.matrix.copy(p.fit); p.mesh.matrixWorldNeedsUpdate = true
      }
      flights.length = 0
      for (const f of saved.flights) {
        for (const {p} of f.load) p.loose = true
        flights.push({...f,load:f.load.slice()})
      }
      last = saved.last; rain.restore(saved.rain)
    },
  }
}
