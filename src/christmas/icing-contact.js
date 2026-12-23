import { Color, IcosahedronGeometry, InstancedMesh, MeshStandardMaterial, Object3D, Vector3 } from 'three'
import { createRng } from '../util/rng.js'
import { distanceToSkin } from './loft-fracture-support.js'

// The unpainted vertex colours distinguish the piped sugar from the biscuit.
// Find its nearest actual edge on the struck skin, not the centre of the prop.
function sugarEdge(mesh, at, radius) {
  const { position, color } = mesh.geometry.attributes
  const v = new Vector3()
  let nearest = -1, best = radius * radius
  for (let i = 0; i < position.count; i++) {
    if (color.getY(i) < .74 || color.getZ(i) < .5) continue
    const d = v.fromBufferAttribute(position, i).distanceToSquared(at)
    if (d < best) { nearest = i; best = d }
  }
  if (nearest >= 0) return v.fromBufferAttribute(position, nearest).applyMatrix4(mesh.matrix)
}

// One finite helping per break. Thin chips of hard icing turn edge-on in
// flight; the porous middle sheds smaller, rounder crumbs a few ticks later.
function scatter(p, hit, mesh) {
  const small = !p.winter.loft, rng = createRng(hit.seed + 109)
  const sugar = sugarEdge(mesh, hit.localPoint ?? hit.point, small ? .032 : .06)
  const origin = hit.point.clone(), normal = hit.localNormal.clone().transformDirection(mesh.matrix)
  if (normal.x * hit.nx + normal.z * hit.nz < 0) normal.negate()
  const flakes = sugar ? small ? 4 : 7 : 0, count = flakes + (small ? 7 : 13)
  const scale = small ? .56 : 1
  return Array.from({ length: count }, (_, i) => {
    const pale = i < flakes, a = rng() * 2 * Math.PI
    const speed = (.22 + rng() * .58) * (small ? .66 : 1)
    const rise = (.56 + .61 * rng()) * (small ? .78 : 1)
    const r = (.65 + .65 * rng()) * scale
    return {
      pale, start: pale ? sugar : origin,
      delay: pale ? 0 : (small ? .018 : .04) + rng() * .024,
      vx: speed * Math.cos(a) + .34 * normal.x, vy: rise, vz: speed * Math.sin(a) + .34 * normal.z,
      life: (rise + Math.sqrt(rise * rise + .49 * scale)) / 9.81,
      angle: a, spin: (rng() - .5) * (pale ? 35 : 23),
      tint: pale ? i % 2 ? 0xfff9ea : 0xffedcf : i % 2 ? 0x9e461e : 0xd68740,
      width: r * (pale ? .017 : .011), height: r * (pale ? .003 : .008), depth: r * (pale ? .009 : .01),
    }
  })
}

function batch(scene, bits, age = 0) {
  const mesh = new InstancedMesh(new IcosahedronGeometry(.56), new MeshStandardMaterial({ roughness: .76 }), bits.length)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  const pose = new Object3D(), tint = new Color()
  scene.add(mesh)
  function draw() {
    mesh.count = 0
    let alive = false, flakes = 0
    for (const b of bits) {
      const t = age - b.delay
      if (t >= b.life) continue
      alive = true
      if (t < 0) continue
      const { x, y, z } = b.start, end = Math.min(1, (b.life - t) * 24)
      pose.position.set(x + b.vx * t, y + (b.vy - 4.905 * t) * t, z + b.vz * t)
      pose.rotation.set(.4 + b.spin * t, b.angle, .6 * b.spin * t)
      pose.scale.set(b.width * end, b.height * end, b.depth * end)
      pose.updateMatrix()
      mesh.setColorAt(mesh.count, tint.setHex(b.tint))
      mesh.setMatrixAt(mesh.count++, pose.matrix)
      if (b.pale) flakes++
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.userData.flakes = flakes
    return alive
  }
  draw()
  return {
    mesh,
    step(dt) { age += dt; return draw() },
    snapshot: () => ({ bits, age }),
    dispose() {
      mesh.removeFromParent()
      mesh.dispose(); mesh.geometry.dispose(); mesh.material.dispose()
    },
  }
}

export function icingContact({ room, scene, chips, kick, divide, loseSupport }) {
  const bursts = [], cracks = []
  let panels = 0, chimney = false, last = null

  function strike(p, hit, rng) {
    const slope = p.mesh.geometry.userData.roofSlope
    if (!slope || hit.landing || p.loose && !p.shards || p.shards?.[hit.shard]?.loose) return false
    const previous = p.shards?.[hit.shard]
    if (!p.shards) divide(p, hit, rng, p.cuts.length, true)
    if (!p.shards) return false
    const at = hit.localPoint ?? hit.point
    let slot = hit.shard
    if (!previous) {
      let best = Infinity
      for (const [i, q] of p.shards.entries()) {
        const d = distanceToSkin(q.mesh.geometry, at, best)
        if (d < best) { slot = i; best = d }
      }
    }
    // The split has already replaced the picking surface. The icing goes
    // now; the broken biscuit bears on the seam for another three ticks.
    const { piece, seed, tool, nx, nz } = hit
    const point = hit.point.clone()
    function crack(index, delay) {
      const pending = cracks.find(c => c.piece === piece && c.slot === index)
      if (pending) { pending.delay = Math.min(pending.delay, delay); return false }
      cracks.push({ piece, seed, tool, nx, nz, point, slope, slot: index, delay })
      return true
    }
    const fresh = crack(slot, .05)
    const partner = p.shards[slot].mesh.geometry.userData.partner
    const adjacent = p.shards[partner]
    if (tool === 'mallet' && adjacent && !adjacent.loose && distanceToSkin(adjacent.mesh.geometry, at, .13) < .13)
      crack(partner, .1)
    hit.effect = previous ? 'Edge knocked out' : 'Crumb torn apart'
    hit.broken = fresh ? 1 : 0
    hit.icing = true
    room.refresh()
    return true
  }

  function after(p, hit) {
    if (!hit.broken || !p.mesh.geometry.userData.icedBiscuit) return
    const mesh = p.shards?.[hit.shard]?.mesh ?? p.mesh
    hit.icing = true // replaces the generic crumb spill, including its paper puff
    last = p.winter.key
    bursts.push(batch(scene, scatter(p, hit, mesh)))
  }

  function release(c) {
    const p = room.parts[c.piece], q = p.shards[c.slot]
    if (q.loose) return // the salver or all three supports already went
    const stack = c.slope > 0 && room.parts.findLast(part => part?.winter?.key === 'pastry-chimney')
    const seated = stack && (stack.shards ?? [stack]).filter(leaf => !leaf.loose)
    const hit = { ...c, broken: 1 }
    kick(q, hit, createRng(c.seed + c.slot), true)
    // The pitch points along -Z on the loaded half, +Z on its opposite.
    // Keep the leading rim just clear of the shingles below as gravity takes over.
    const body = chips.world.getRigidBody(q.handle)
    const side = Math.sign(q.mesh.geometry.boundingBox.getCenter(new Vector3()).x - c.point.x)
    const speed = c.tool === 'mallet' ? 1.04 : .86
    body.setLinvel({ x: side * .16, y: -.32, z: -c.slope * speed }, true)
    body.setAngvel({ x: -c.slope * 1.25, y: side * .45, z: side * .72 }, true)
    panels++
    loseSupport(hit)
    // The real bearing test owns the chimney. Don't relaunch a stack
    // that was already sliding, or free one over a still-supported bay.
    if (seated) for (const leaf of seated) if (leaf.loose) {
      const b = chips.world.getRigidBody(leaf.handle)
      b.setLinvel({ x: -.085, y: -.39, z: -1.07 }, true)
      b.setAngvel({ x: -2.45, y: .2, z: .47 }, true)
      chimney = true
    }
    room.refresh()
  }

  function step(dt) {
    for (let i = cracks.length - 1; i >= 0; i--) {
      const c = cracks[i]
      c.delay -= dt
      if (c.delay > 1e-6) continue
      cracks.splice(i, 1)
      release(c)
    }
    for (let i = bursts.length - 1; i >= 0; i--) if (!bursts[i].step(dt)) {
      bursts[i].dispose()
      bursts.splice(i, 1)
    }
  }

  function snapshot() {
    return { last, panels, chimney, cracks: cracks.map(c => ({ ...c })), bursts: bursts.map(b => b.snapshot()) }
  }
  function restore(saved) {
    last = saved.last; panels = saved.panels; chimney = saved.chimney
    cracks.length = 0
    for (const c of saved.cracks) cracks.push({ ...c })
    for (const b of bursts) b.dispose()
    bursts.length = 0
    for (const b of saved.bursts) bursts.push(batch(scene, b.bits, b.age))
  }
  function status() {
    let flakes = 0, crumbs = 0
    for (const { mesh } of bursts) {
      flakes += mesh.userData.flakes
      crumbs += mesh.count - mesh.userData.flakes
    }
    return { last, flakes, crumbs, pending: cracks.length, panels, chimney }
  }
  return { strike, after, step, snapshot, restore, status }
}
