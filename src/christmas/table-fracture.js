import { Vector3 } from 'three'
import R from '@dimforge/rapier3d-compat'
import { distanceToSkin } from './loft-fracture-support.js'
import { clip, outline, slab, facetVertices } from './table-stock.js'
import { footOf } from './rest-shade.js'

export const table = p => p.winter?.key==='suite-table' || p.winter?.key==='salon-table'
const footprint = q => q.mesh.geometry.userData.table
const loads = new WeakMap()
const maxCells = 112

function inside(poly, x, z) {
  let a = poly.at(-1)
  for (const b of poly) {
    if ((b.x-a.x)*(z-a.z) - (b.z-a.z)*(x-a.x) > 1e-8) return false
    a = b
  }
  return true
}

// The stock is convex, including each secondary cut. Project a bevel hit
// back onto its own section before seeding the crushed centre.
function nearest(poly, x, z) {
  if (inside(poly,x,z)) return {x,z}
  let a = poly.at(-1), best = Infinity, point
  for (const b of poly) {
    const u = b.x-a.x, v = b.z-a.z
    const t = Math.min(1,Math.max(0,((x-a.x)*u+(z-a.z)*v)/(u*u+v*v)))
    const X = a.x+t*u, Z = a.z+t*v, d = (x-X)**2+(z-Z)**2
    if (d < best) { point = {x:X,z:Z}; best = d }
    a = b
  }
  return point
}

function centre(poly) {
  let a = poly.at(-1), x = 0, z = 0, weight = 0
  for (const b of poly) {
    const w = a.z*b.x-a.x*b.z
    x += (a.x+b.x)*w; z += (a.z+b.z)*w; weight += w
    a = b
  }
  return {x:x/(3*weight),z:z/(3*weight)}
}

// A dense bruised core, then the broken ring and the larger arrested
// cracks. Walnut splits much further down the grain than across it.
function contactSites(poly, {x,z,rx,rz,c,s}, rng, limit) {
  const sites = [{x,z}]
  for (const [radius,count] of [[.32,5],[.77,10],[1.37,13],[2.12,11]]) {
    const turn = rng()*Math.PI*2
    for (let i=0; i<count && sites.length<limit; i++) {
      const a = turn+(i+.54*rng())*Math.PI*2/count, d = radius*(.91+.18*rng())
      const dx = rx*d*Math.cos(a), dz = rz*d*Math.sin(a)
      const u = x+c*dx-s*dz, v = z+s*dx+c*dz
      if (inside(poly,u,v)) sites.push({x:u,z:v})
    }
  }
  return sites
}

// Fill *only* the remainder with well-spaced sites. A loss of bearing
// without a strike starts here, without inventing an impact at either foot.
function fill(poly, sites, aspect, count, rng) {
  let x = 0, z = 0
  for (const a of poly) { x = Math.max(x,Math.abs(a.x)); z = Math.max(z,Math.abs(a.z)) }
  for (let i=0; i<count; i++) {
    let best = 0, pick
    for (let j=0; j<12; j++) {
      const u = x*(2*rng()-1), v = z*(2*rng()-1)
      if (!inside(poly,u,v)) continue
      let d = Infinity
      for (const a of sites) d = Math.min(d,((a.x-u)/aspect)**2+(a.z-v)**2)
      if (d>best) { best = d; pick = {x:u,z:v} }
    }
    if (pick) sites.push(pick)
  }
}

// Voronoi in the material metric. Each bisector is one shared joint;
// clipping a second time preserves the old joints on the perimeter.
function partition(p, source, hit, rng, divide, poly, impact) {
  const glass = p.kind==='glass'
  const limit = maxCells-(p.shards?.length ?? 1)+1
  if (limit<2) return
  const aspect = glass ? 1 : 2.38
  const sites = impact ? contactSites(poly,impact,rng,limit) : []
  if (source===p) fill(poly,sites,aspect,impact ? 21 : 38,rng)
  if (sites.length<2) return
  const joints = [], chunks = []
  for (const [i,s] of sites.entries()) {
    let region = poly
    for (const [j,t] of sites.entries()) if (i!==j) {
      const dx = (t.x-s.x)/(aspect*aspect), dz = t.z-s.z
      const h = .5*((t.x+s.x)*dx + (t.z+s.z)*dz)
      const key = Math.min(i,j)*sites.length + Math.max(i,j)
      region = clip(region,dx,dz,h,key)
    }
    // Only surviving bisectors need identities. Numeric keys exist only
    // on new intersections; older edges already own their reference.
    for (const a of region) if (typeof a.bank==='number') a.bank = joints[a.bank] ??= {}
    chunks.push(slab(glass,p.center.x,p.box.max.y,p.center.z,region,p.index))
  }
  const before = p.shards
  // Held divide returns zero even on success. Its copy-on-write array is
  // the commit point; the hit persisted in history never owns these cuts.
  divide(p,{...hit,shard:source.mesh.userData.shard,winterCuts:chunks},rng,chunks.length,true)
  if (p.shards===before) for (const g of chunks) g.dispose()
}

function distance(a,{x,z,c,s,rx,rz}) {
  const dx = a.x-x, dz = a.z-z
  return ((c*dx+s*dz)/rx)**2 + ((c*dz-s*dx)/rz)**2
}

export function strikeTable(p,hit,rng,{room,divide,kick}) {
  if (!table(p)) return false
  const glass = p.kind==='glass', at = hit.localPoint ?? hit.point
  const source = p.shards?.[hit.shard] ?? p
  const scale = hit.tool==='mallet' || hit.landing ? 1 : .67
  const poly = source===p ? outline(glass) : footprint(source)
  const x = (at.x-p.center.x) / (!glass && at.y>p.box.max.y-.005 ? .988 : 1)
  const impact = {...nearest(poly,x,at.z-p.center.z),c:1,s:0,rx:scale*(glass ? .197 : .26),rz:scale*(glass ? .25 : .11)}
  if (hit.tool==='saw' || hit.tool==='pry') {
    // Project onto the table, not the camera plane. The rolled edge can
    // leave a vertical bar with no projection; cut in towards the centre.
    const dir = hit.localKerf
    const angle = dir && Math.hypot(dir.x,dir.z)>.01 ? Math.atan2(dir.z,dir.x) : Math.atan2(impact.z,impact.x)
    impact.c = Math.cos(angle); impact.s = Math.sin(angle)
    if (dir) { impact.rx = hit.cut.radius; impact.rz = glass ? .042 : .029 }
    else { impact.rx = .185; impact.rz = .064 }
  } else if (hit.tool==='drill') {
    impact.rx = impact.rz = glass ? .043 : .031
  }
  partition(p,source,hit,rng,divide,poly,impact)
  if (!p.shards) return false
  const target = p.shards[hit.shard ?? 0]
  for (const q of p.shards) if (!q.loose) {
    const shape = footprint(q)
    if (q!==target && (distance(centre(shape),impact)>1 || shape.some(a=>distance(a,impact)>2.35))) continue
    kick(q,hit,rng,q===target)
    hit.broken++
  }
  hit.scatter = hit.tool==='drill' ? 2 : glass ? 8 : 12
  if (hit.tool==='drill') hit.chipSize = .4
  hit.effect = glass ? 'Glass punched through' : 'Timber split'
  room.refresh()
  return true
}

// Overlap along the original bank, not a test for identical vertex pairs.
// A later cut can divide *one* neighbour and leave a T-junction in the edge.
function joinBanks(p, draw) {
  const sides = new Map(), links = draw ? null : new Map()
  for (const q of p.shards) {
    const g = q.mesh.geometry
    if (!q.loose) links?.set(q,[])
    if (q.loose && !draw) continue
    const skin = g.attributes.outside
    for (const edge of g.userData.banks) {
      const {joint,a,b,count,base} = edge
      if (draw) skin.array.fill(0,base,base+count*facetVertices)
      if (q.loose) continue
      const axis = Math.abs(b.x-a.x)>Math.abs(b.z-a.z) ? 'x' : 'z'
      let matching = sides.get(joint)
      if (!matching) sides.set(joint,matching=[])
      const start = a[axis], end = b[axis]
      const side = {q,skin,start,end,base,count}
      for (const other of matching) {
        const lo = Math.max(Math.min(start,end),Math.min(other.start,other.end))
        const hi = Math.min(Math.max(start,end),Math.max(other.start,other.end))
        if (hi-lo<1e-6) continue
        if (draw) {
          for (const s of [side,other]) {
            const index = t => s.base + Math.round(s.count*(t-s.start)/(s.end-s.start))*facetVertices
            const i = index(lo), j = index(hi)
            s.skin.array.fill(-2,Math.min(i,j),Math.max(i,j))
          }
        } else if (hi-lo>.003) {
          links.get(q).push(other.q); links.get(other.q).push(q)
        }
      }
      matching.push(side)
    }
    if (draw) skin.needsUpdate = true
  }
  return links
}

export function exposeEdges(p) {
  joinBanks(p,true)
}

function under(p, x, z, group = p.shards) {
  const u = (x-p.center.x)/(p.kind==='glass' ? 1 : .988), v = z-p.center.z
  for (const q of group) if (!q.loose && inside(footprint(q),u,v)) return true
  return false
}

// A narrow remaining lip on one side alone cannot balance the load.
function balanced(top,{x,z,rx,rz}) {
  let seated = under(top,x,z) ? 1 : 0
  for (let i=0; i<8; i++) {
    const a = i*Math.PI/4
    if (under(top,x+rx*Math.cos(a),z+rz*Math.sin(a))) seated++
  }
  return seated>=5
}

export function tableBearing(child,parent) {
  const linen = parent.winter?.key==='suite-runner'
  if (!linen && !table(parent)) return
  let load = loads.get(parent)
  if (!load) loads.set(parent,load=[])
  load.push(child)
  // The ordinary joint still owns the contact between a foot and the
  // fabric. The runner below also needs that load when testing the wood.
  if (linen) return
  return () => {
    if (!parent.shards) return !parent.loose
    if (child.winter.key==='suite-runner') return parent.shards.some(q=>!q.loose)
    return balanced(parent,footOf(child))
  }
}

// The live world owns all the folds, including after undo. An actual strike
// frees the picked panel, even if it was already dangling from the table.
export function tearRunner(q,world) {
  const joints = []
  world.impulseJoints.forEachJointHandleAttachedToRigidBody(q.handle,h=>joints.push(h))
  for (const h of joints) world.removeImpulseJoint(world.getImpulseJoint(h),true)
}

function fold(p,i,world) {
  const a = p.shards[i], b = p.shards[i+1]
  const seam = new Vector3(a.mesh.geometry.userData.fold,p.center.y,p.center.z)
  const hinge = R.JointData.revolute(seam.clone().applyMatrix4(a.local),seam.applyMatrix4(b.local),{x:0,y:0,z:1})
  world.createImpulseJoint(hinge,world.getRigidBody(a.handle),world.getRigidBody(b.handle),true)
}

// A runner can bridge a nick in the end. Over a broken span release its
// unsupported lengths, so the tablecloth cannot levitate a vase or salver.
function runner(p,top,hit,rng,{divide,kick,chips}) {
  if (top && !top.shards) return true
  const {world} = chips
  // A foot straddling a fold can pull both adjacent lengths down.
  const unsupported = []
  if (top) for (const child of loads.get(p) ?? []) if (!child.loose) {
    const foot = footOf(child)
    if (!balanced(top,foot)) unsupported.push(foot)
  }
  const point = new Vector3()
  function loaded(g) {
    for (const {x,z,rx,rz} of unsupported) {
      const radius = Math.min(rx,rz)
      point.set(x,p.box.max.y,z)
      if (distanceToSkin(g,point,radius,true)<radius) return true
    }
    return false
  }
  function seated(g) {
    if (!top) return false
    if (!g.boundingBox) g.computeBoundingBox()
    if (loaded(g)) return false
    // Integrate the bearing across each actual length, including the
    // side bands. A missing corner should not drop a whole strip.
    const {min,max} = g.boundingBox
    const count = Math.ceil((max.x-min.x)/.055)
    let held = 0
    for (let i=0; i<count; i++) {
      const x = min.x+(max.x-min.x)*(i+.5)/count
      for (let j=0; j<3; j++) if (under(top,x,min.z+(max.z-min.z)*(j+.5)/3)) held++
    }
    return held*2>=3*count
  }
  // Choose the live slots afresh every time: an earlier breach may have
  // already released a different length of the same runner.
  for (let i=0; i<p.cuts.length;) {
    if (p.shards?.[i].loose || seated(p.cuts[i])) { i++; continue }
    const start = i++
    while (i<p.cuts.length && !p.shards?.[i].loose && !seated(p.cuts[i])) i++
    // A single panel can bridge a nick, but not after a neighbour has
    // torn away or a foot has pulled the span down.
    if (top && i===start+1 && !p.shards?.[start-1]?.loose && !p.shards?.[i]?.loose && !loaded(p.cuts[start])) continue
    if (!p.shards) divide(p,{...hit,shard:0,winterCuts:p.cuts},rng,p.cuts.length,true)
    // Join only this new run. A previous tear must not be stitched back
    // together. Leave one end free rather than tensioning across a hole.
    for (let j=start; j<i; j++) {
      const q = p.shards[j]
      kick(q,hit,rng,false); hit.broken++
      const body = world.getRigidBody(q.handle), cloth = body.collider(0)
      // Slide over the remaining lip (16) and room (1). Moving splinters
      // must not pin the cloth under the dishes or fling the entire chain.
      cloth.setCollisionGroups(0x00020011)
      cloth.setFriction(.15)
      cloth.setFrictionCombineRule(R.CoefficientCombineRule.Min)
      body.setAdditionalSolverIterations(1)
      if (j>start) fold(p,j-1,world)
    }
    if (start && !p.shards[start-1].loose) fold(p,start-1,world)
    else if (i<p.cuts.length && !p.shards[i].loose) fold(p,i-1,world)
  }
  return true
}

function carries(p,group,base) {
  const rx = base.size.x*.42, rz = base.size.z*.42
  let pads = 0
  for (let i=0; i<12; i++) {
    const a = i*Math.PI/6
    if (under(p,base.center.x+rx*Math.cos(a),base.center.z+rz*Math.sin(a),group) && ++pads>=3) return true
  }
  return false
}

function balance(p,group,[base,other]) {
  const centreOfMass = new Vector3(), point = new Vector3()
  let mass = 0
  for (const q of group) {
    const c = centre(footprint(q))
    centreOfMass.addScaledVector(point.set(p.center.x+c.x,0,p.center.z+c.z),q.weight)
    mass += q.weight
  }
  for (const q of loads.get(p) ?? []) if (!q.loose && under(p,q.center.x,q.center.z,group)) {
    centreOfMass.addScaledVector(q.center,q.weight); mass += q.weight
  }
  centreOfMass.divideScalar(mass).setY(p.center.y)
  const origin = base.center.clone().setY(p.center.y)
  if (other) {
    const span = point.subVectors(other.center,base.center).setY(0)
    const t = centreOfMass.clone().sub(origin).dot(span)/span.lengthSq()
    origin.addScaledVector(span,Math.max(0,Math.min(1,t)))
  }
  const n = centreOfMass.sub(origin), distance = n.length()
  if (distance<.01) return
  n.normalize()
  const radius = .46*Math.hypot(base.size.x*n.x,base.size.z*n.z)
  if (distance<=radius) return
  origin.addScaledVector(n,radius)
  return {n,origin}
}

export function settleTable(p,standing,hit,rng,context) {
  if (p.winter.key==='suite-runner') return runner(p,standing[0],hit,rng,context)
  if (!table(p)) return false
  const {divide,kick} = context
  if (!p.shards) {
    if (standing.length===p.winter.supports.length) return true
    partition(p,p,hit,rng,divide,outline(p.kind==='glass'))
    if (!p.shards) return false
  }
  const links = joinBanks(p,false), pending = new Set(links.keys())
  while (pending.size) {
    const group = new Set([pending.values().next().value])
    for (const q of group) {
      pending.delete(q)
      for (const neighbour of links.get(q)) if (!neighbour.loose) group.add(neighbour)
    }
    const pads = standing.filter(base=>carries(p,group,base))
    const buckle = pads.length && balance(p,group,pads)
    if (pads.length && !buckle) continue
    const load = buckle ? {piece:hit.piece,seed:hit.seed,point:buckle.origin,buckle} : hit
    const before = hit.broken
    for (const q of group) {
      if (buckle) {
        const {n,origin} = buckle, c = centre(footprint(q))
        if ((p.center.x+c.x-origin.x)*n.x+(p.center.z+c.z-origin.z)*n.z<=0) continue
      }
      kick(q,load,rng,false); hit.broken++
    }
    // A bending fracture can isolate another island on the retained side.
    if (hit.broken>before) for (const q of group) if (!q.loose) pending.add(q)
  }
  return true
}
