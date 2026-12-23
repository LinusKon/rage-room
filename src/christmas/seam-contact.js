import {BufferAttribute, BufferGeometry, DynamicDrawUsage, Float32BufferAttribute, Line3, MathUtils, Mesh, Vector3} from 'three'

const rise = MathUtils.smoothstep
const duration = .56
const spring = t => t <= 0 ? 0 : t < .08 ? rise(t, 0, .08) :
  Math.cos(21 * (t - .08)) * Math.exp(-9 * (t - .08)) * (1 - rise(t, .34, .47))

// A light pull can catch the cord. After a split the two banks must belong
// to the released piece and a real, still attached neighbour respectively.
function contact(p, hit, welts) {
  const slot = hit.broken ? hit.shard ?? p.shards.findIndex(q => q.loose) : null
  const at = hit.localPoint ?? hit.point, line = new Line3(), closest = new Vector3()
  const centre = new Vector3(), along = new Vector3(), n = new Vector3(), tmp = new Vector3()
  let best = Infinity, neighbour
  function consider(g, i, j, other) {
    const {position, normal} = g.attributes
    line.start.fromBufferAttribute(position, i); line.end.fromBufferAttribute(position, j)
    if (line.distanceSq() < 1e-10) return
    const t = line.closestPointToPointParameter(at, true)
    const d = line.at(t, closest).distanceToSquared(at)
    if (d >= best) return
    best = d; neighbour = other
    centre.copy(closest); line.delta(along).normalize()
    n.fromBufferAttribute(normal, i).lerp(tmp.fromBufferAttribute(normal, j), t).normalize()
  }
  const {piping} = p.mesh.geometry.userData
  if (slot === null && piping) {
    const [start, count] = piping
    for (let i = start; i < start + count; i++) consider(p.mesh.geometry, i, i + 1)
  }
  for (const pair of welts) {
    const k = pair[1][0] === slot ? 1 : 0
    const [cell, i, j] = pair[k], other = pair[1 - k][0]
    if (slot !== null && (cell !== slot || p.shards[other].loose)) continue
    consider(p.cuts[cell], i, j, other)
  }
  if (best === Infinity) return
  const across = new Vector3().crossVectors(n, along).normalize()
  if (slot !== null && across.dot(p.cuts[slot].boundingBox.getCenter(tmp).sub(centre)) < 0) across.negate()
  return {piece:p.index, key:p.winter.key, slot, neighbour, first:slot !== null && hit.shard === undefined,
    at:at.clone(), centre, across, n, normal:(hit.localNormal ?? n).clone()}
}

// Cache only the nearby vertices. The loft's existing compression channel
// moves the drawn skin without moving paint coordinates or bearing probes.
// Downstairs the native solver writes its own positions on every draw.
function gather(g, s, side) {
  const {position, fibreRest, color, outside} = g.attributes
  const rest = fibreRest ?? position, v = new Vector3(), d = new Vector3(), field = []
  const pull = s.centre.clone().sub(s.at).projectOnPlane(s.normal).clampLength(0, .12)
  const run = new Vector3().crossVectors(s.normal, s.across).normalize()
  const radius = s.native ? .187 : .245
  let shift = g.attributes.compression
  if (!s.native && !shift) {
    shift = new BufferAttribute(new Float32Array(position.count * 3), 3).setUsage(DynamicDrawUsage)
    g.setAttribute('compression', shift)
  }
  for (let i = 0; i < rest.count; i++) {
    v.fromBufferAttribute(rest, i)
    const dist = d.subVectors(v, s.at).length(), seam = side ? v.distanceTo(s.centre) : Infinity
    const lining = side && !outside.getX(i)
    if (dist >= radius && seam >= .165 && !lining) continue
    const x = d.dot(s.across), y = d.dot(run)
    const falloff = Math.max(0, 1 - (dist / radius) ** 2) ** 2
    const fold = Math.sin(89 * y + 4 * Math.sin(13 * x)) * Math.sin(42 * x - 11 * y)
    const dip = (s.native ? .009 : .047) * (1 - .42 * Math.min(1, dist / .105))
    d.copy(pull).multiplyScalar(.23).addScaledVector(s.across, -.235 * x)
      .addScaledVector(run, -.12 * y).addScaledVector(s.normal, .009 * fold - dip).multiplyScalar(falloff)
    const lip = side * (1 - rise(seam, .025, .165))
    field.push(i, d.x, d.y, d.z, dist * .31)
    if (!s.native) field.push(lip, lining ? 1 : 0, falloff * (.28 * fold - .24),
      color.getX(i), color.getY(i), color.getZ(i))
  }
  let version
  return age => {
    if (s.native && version === position.version) return
    for (let j = 0; j < field.length; j += s.native ? 5 : 11) {
      const i = field[j], t = spring(age - field[j + 4])
      const x = t * field[j + 1], y = t * field[j + 2], z = t * field[j + 3]
      if (s.native) {
        position.setXYZ(i, position.getX(i) + x, position.getY(i) + y, position.getZ(i) + z)
        continue
      }
      const lip = field[j + 5], delay = (1 - Math.abs(lip)) * .09
      const open = lip * rise(age - delay, .038, .125) * (1 - rise(age, .29, .52))
      v.set(x,y,z).addScaledVector(s.across, .017 * open).addScaledVector(s.n, .009 * Math.abs(open))
      shift.setXYZ(i, v.x, v.y, v.z)
      const gain = field[j + 6] ? .085 + .915 * rise(age, .148, .33) : 1 + t * field[j + 7]
      color.setXYZ(i, gain * field[j + 8], gain * field[j + 9], gain * field[j + 10])
    }
    if (s.native) { position.needsUpdate = true; version = position.version }
    else shift.needsUpdate = color.needsUpdate = true
  }
}

// On the very first split even a side wall opposite the moving piece
// can become visible. Don't flash bright cut faces through the dark slit.
function lining(g) {
  const {outside, color} = g.attributes, inside = []
  for (let i = 0; i < outside.count; i++) if (!outside.getX(i))
    inside.push(i,color.getX(i),color.getY(i),color.getZ(i))
  let previous
  return age => {
    const gain = .085 + .915 * rise(age, .148, .33)
    if (gain === previous) return
    previous = gain
    for (let j = 0; j < inside.length; j += 4)
      color.setXYZ(inside[j],gain*inside[j+1],gain*inside[j+2],gain*inside[j+3])
    color.needsUpdate = true
  }
}

// Fold a strip of batting out of the surviving bank, one stitch at a time.
// Each root interpolates two vertices of that very edge, including its curl.
// The child inherits the bank's pose if a later strike knocks that piece out.
function batting(p, s) {
  const parent = p.shards[s.neighbour].mesh, {position, normal, compression} = parent.geometry.attributes
  const g = new BufferGeometry(), roots = [], points = [], colors = [], triangles = []
  const a = new Vector3(), b = new Vector3(), v = new Vector3(), n = new Vector3(), tmp = new Vector3()
  const section = [[-.012,-.011,.27],[-.006,.011,.72],[.005,.026,1],[.021,.015,.83],[.029,-.013,.42]]
  for (const pair of p.mesh.geometry.userData.welts) {
    const k = pair[0][0] === s.neighbour ? 0 : 1
    const [slot,i,j] = pair[k]
    if (slot !== s.neighbour || pair[1-k][0] !== s.slot) continue
    a.fromBufferAttribute(position,i); b.fromBufferAttribute(position,j)
    const count = Math.ceil(a.distanceTo(b) / .007)
    let last
    for (let m = 0; m <= count; m++) {
      const t = m / count, distance = v.lerpVectors(a,b,t).distanceTo(s.centre)
      if (distance > .143) continue
      n.fromBufferAttribute(normal,i).lerp(tmp.fromBufferAttribute(normal,j),t).normalize()
      const phase = 127*v.x + 89*v.y + 163*v.z
      const scale = (1 - rise(distance, .047, .143)) * (.98 + .23*Math.sin(phase) + .13*Math.sin(phase*2.51))
      const start = points.length / 3
      roots.push({i,j,t,start,delay:.148 + .52*distance})
      for (const [x,y,tone] of section) {
        tmp.copy(v).addScaledVector(s.across, x*scale).addScaledVector(n, y*scale)
        points.push(tmp.x,tmp.y,tmp.z)
        colors.push(tone, .96*tone, .86*tone)
        const id = points.length / 3 - 1
        if (last !== undefined && id > start) {
          const prev = last + id - start
          triangles.push(prev-1,id-1,id, prev-1,id,prev)
        }
      }
      last = start
    }
  }
  const rest = new Float32BufferAttribute(points,3), count = rest.count
  const offset = new BufferAttribute(new Float32Array(3*count),3).setUsage(DynamicDrawUsage)
  g.setAttribute('position',rest); g.setAttribute('compression',offset)
  g.setAttribute('color',new Float32BufferAttribute(colors,3))
  g.setAttribute('outside',new BufferAttribute(new Uint8Array(count),1))
  g.setAttribute('partId',new BufferAttribute(new Uint16Array(count).fill(p.index),1))
  g.setAttribute('uv',new BufferAttribute(new Float32Array(count*2),2))
  g.setIndex(triangles); g.computeVertexNormals()
  const mesh = new Mesh(g,parent.material)
  mesh.receiveShadow = true; parent.add(mesh)
  function draw(age) {
    mesh.visible = age > .148
    if (!mesh.visible) return
    for (const {i,j,t,start,delay} of roots) {
      const bloom = rise(age - delay, 0, .193)
      v.fromBufferAttribute(position,i).lerp(tmp.fromBufferAttribute(position,j),t)
      a.fromBufferAttribute(compression,i).lerp(tmp.fromBufferAttribute(compression,j),t)
      for (let k = start; k < start + section.length; k++) {
        b.fromBufferAttribute(rest,k).sub(v).multiplyScalar(bloom - 1).add(a)
        offset.setXYZ(k,b.x,b.y,b.z)
      }
    }
    offset.needsUpdate = true
  }
  return {draw, mesh}
}

export function seamContact({room}) {
  const live = new Map(), opened = []
  function settle(effect) {
    live.delete(effect.spec.piece)
    if (effect.spec.native) return
    effect.age = duration
    animate(effect)
    if (effect.tuft) opened.push({spec:effect.spec, tuft:effect.tuft})
  }
  function animate(effect) {
    for (const update of effect.fields) update(effect.age)
    effect.tuft?.draw(effect.age)
    // An old tuft can be stitched to the very bank that now springs back.
    for (const {spec,tuft} of opened) if (spec.piece === effect.spec.piece) tuft.draw(duration)
  }
  function start(spec, age) {
    const {piece, slot, neighbour} = spec, p = room.parts[piece]
    if (live.has(piece)) settle(live.get(piece))
    if (age >= duration) {
      const tuft = batting(p,spec)
      tuft.draw(duration)
      opened.push({spec,tuft})
      return
    }
    const effect = {spec, age}
    live.set(piece,effect)
    if (spec.native) return
    if (slot === null) effect.fields = [gather(p.mesh.geometry,spec,0)]
    else {
      effect.fields = [gather(p.cuts[slot],spec,1), gather(p.cuts[neighbour],spec,-1)]
      if (spec.first) for (let i = 0; i < p.cuts.length; i++)
        if (i !== slot && i !== neighbour) effect.fields.push(lining(p.cuts[i]))
      effect.tuft = batting(p,spec)
    }
    animate(effect)
  }
  function after(p,hit) {
    if (p.kind !== 'fabric' || hit.scoring || hit.rehit) return
    if (p.weave === 'foam' && (p.profile === 'sofa' || p.profile === 'chair') && hit.seam) {
      // The apartment already has a sprung panel, slit, welt, and filling.
      // Draw towards that same stitch; leave blade profiles to the solver.
      if (hit.tool === 'saw' || hit.tool === 'drill') return
      const {origin,normal} = hit.seam
      const across = new Vector3().crossVectors(normal, Math.abs(normal.y) > .91 ?
        new Vector3(1,0,0) : new Vector3(0,1,0)).normalize()
      start({native:true, piece:p.index, key:p.profile, slot:null, at:hit.localPoint.clone(),
        centre:origin.clone(), normal:normal.clone(), across}, 0)
      return
    }
    const welts = p.mesh.geometry.userData.welts
    if (!welts || hit.broken && !p.shards) return
    hit.scatter = 0 // no instant white debris on a closed or just parting seam
    const spec = contact(p,hit,welts)
    if (spec) start(spec,0)
  }
  function step(dt) {
    if (!live.size) return
    for (const effect of live.values()) {
      effect.age += dt
      if (effect.age >= duration) settle(effect)
      else if (!effect.spec.native) animate(effect)
    }
  }
  function weave() {
    if (!live.size) return
    for (const effect of live.values()) if (effect.spec.native) {
      const {spec} = effect
      // First contact refines the native panel after strike, before this hook.
      effect.update ??= gather(room.parts[spec.piece].mesh.geometry,spec,0)
      effect.update(effect.age)
    }
  }
  function snapshot() {
    const state = opened.map(({spec}) => [spec,duration])
    for (const {spec,age} of live.values()) state.push([spec,age])
    return state
  }
  function restore(state) {
    for (const effect of live.values()) settle(effect)
    for (const {tuft:{mesh}} of opened) { mesh.removeFromParent(); mesh.geometry.dispose() }
    opened.length = 0
    for (const [spec,age] of state) start(spec,age)
  }
  function status() {
    return {opened:opened.length, active:Array.from(live.values(), ({spec,age,tuft}) => ({
      key:spec.key, piece:spec.piece, slot:spec.slot, age, pull:spring(age),
      opening:!!tuft && age > .038, filling:!!tuft?.mesh.visible,
    }))}
  }
  return {after, step, weave, snapshot, restore, status}
}
