import { Matrix4, Quaternion, Vector3 } from 'three'
import R from '@dimforge/rapier3d-compat'
import { blankOf } from './blank.js'
import { bearingTest } from './loft-fracture-support.js'
import { sheetGeometry, sheetStock, splitSheet } from './loft-impact-stock.js'

// Both growers start a bough at the six-sided collar of the leader. Sprays
// can droop well below that socket; their bounds are not a bearing height.
function socket(p) {
  if (p.winter.type !== 'bough') return Infinity
  const { position } = p.mesh.geometry.attributes
  let y = 0
  for (let i = 0; i < 6; i++) y += position.getY(i)
  return y / 6
}

export function firBearing(child, parent) {
  const height = socket(child), bearing = bearingTest(child, parent)
  return () => {
    const stump = parent.shards?.[0]
    if (!stump?.mesh.geometry.userData.stump) return bearing()
    return !stump.loose && height <= stump.mesh.geometry.boundingBox.max.y
  }
}

const up = new Vector3(0, 1, 0), right = new Vector3(1, 0, 0), back = new Vector3(0, 0, -1)
const delta = new Vector3(), point = new Vector3(), blade = new Vector3(), side = new Vector3()
const velocity = new Vector3(), spin = new Vector3(), pivot = new Vector3(), rotation = new Quaternion()

// Look for opaque wood in the bar's swept strip, not the transparent corners
// of a needle card. Depth stops at the axis of the tree and at player reach.
function sweep(tree, target, hit, world) {
  const cut = new Set([target]), { inward, point: at, kerf, barRange } = hit
  blade.copy(kerf).projectOnPlane(inward)
  if (blade.lengthSq() < .001) blade.copy(Math.abs(inward.y) < .95 ? up : right).projectOnPlane(inward)
  blade.normalize()
  side.crossVectors(inward, blade)
  const eye = at.clone().addScaledVector(inward, -barRange)
  const near = new Vector3().subVectors(at, tree.base).setY(0).normalize()
  const candidates = []
  for (const p of tree.boughs) {
    if (p === target || p.loose || p.box.distanceToPoint(at) > .5) continue
    const { position, uv } = p.mesh.geometry.attributes
    let best = 1, contact
    for (let i = 0; i < position.count; i += 3) {
      if (uv.getX(i) < .87) continue
      point.fromBufferAttribute(position, i)
      if (delta.subVectors(point, tree.base).dot(near) < 0 || point.distanceToSquared(eye) > 2.2 ** 2) continue
      delta.subVectors(point, at)
      const depth = delta.dot(inward)
      if (depth < -.14 || depth > .29) continue
      const d = (delta.dot(blade) / .32) ** 2 + (delta.dot(side) / .16) ** 2 + (depth / .36) ** 2
      if (d >= best) continue
      best = d
      contact ??= new Vector3()
      contact.copy(delta)
    }
    if (contact) candidates.push({ p, contact, best })
  }
  candidates.sort((a, b) => a.best - b.best)
  const obstacle = c => !tree.handles.has(c.parent()?.handle)
  for (const { p, contact } of candidates) {
    if (world.castRay(new R.Ray(at, contact), 1, true, undefined, undefined, undefined, undefined, obstacle)) continue
    cut.add(p)
    if (cut.size === (target.winter.loft ? 7 : 4)) break
  }
  return cut
}

// One real capped cross-section, even if the cane has already bruised the
// bark. The host imprints the old marks and keeps both leaves for Undo.
function crosscut(p, leaf, height) {
  const g = blankOf(leaf.mesh.geometry), { min, max } = g.boundingBox
  if (max.y - min.y < .055) return
  const y = Math.min(max.y - .024, Math.max(min.y + .024, height))
  const origin = new Vector3(0, y, 0)
  const halves = splitSheet(sheetStock(g, p.winter.key), { origin, n: up, u: right, v: back })
  if (!halves) return
  const cuts = halves.map(cell => sheetGeometry(cell, p.index, false))
  cuts[0].userData.stump = true
  return cuts
}

export function firContact({ room, chips, divide, kick }) {
  const trees = new WeakMap(), crowns = []
  function register(p, parents) {
    let tree = trees.get(parents[0])
    if (!tree) {
      if (p.winter.type !== 'trunk') return
      tree = { base: parents[0].center, floor: parents[0].box.min.y, members: [], boughs: [], handles: new Set() }
    }
    trees.set(p, tree)
    tree.members.push({ p, parents })
    tree.handles.add(p.handle)
    if (p.winter.type === 'bough') tree.boughs.push(p)
  }

  // Keep the struck twigs, their actual ornaments and the cords as individual
  // bodies. A lost hook does not pull down a chain held by the rest of a row.
  function throwOff(p, hit, rng) {
    kick(p, hit, rng, p.index === hit.piece)
    const b = chips.world.getRigidBody(p.handle), wood = p.winter.type === 'bough'
    const fan = (rng() - .5) * (wood ? 2.1 : 3.4), out = (wood ? .58 : .83) + rng() * .8
    velocity.set(out * hit.nx - fan * hit.nz, rng() * 1.2, out * hit.nz + fan * hit.nx)
    b.setLinvel(velocity, true)
    b.setAngvel(spin.set(rng() - .5, rng() - .5, rng() - .5).multiplyScalar(wood ? 11 : 20), true)
    hit.broken++
  }

  function strip(tree, target, hit, rng) {
    const cut = sweep(tree, target, hit, chips.world)
    for (const { p, parents } of tree.members) {
      if (p.loose || !cut.has(p) && !(parents.some(q => cut.has(q)) && parents.every(q => q.loose))) continue
      cut.add(p)
      throwOff(p, hit, rng)
    }
    hit.effect = 'Fir boughs sawn off'
    hit.scatter = 15
    room.refresh()
  }

  // The intact crown rides the upper cut leaf, not two hundred mutually
  // penetrating rigid bodies. Three bearing volumes along its stem take
  // the weight on landing. The original meshes still own picking and fire.
  function fell(tree, p, leaf, hit, rng) {
    const winterCuts = crosscut(p, leaf, hit.point.y)
    if (!winterCuts) {
      hit.effect = 'Kerf deepened'; hit.scatter = 4
      return
    }
    divide(p, { ...hit, winterCuts }, rng, 2, true)
    const head = p.shards.at(-1), y = winterCuts[0].boundingBox.max.y
    kick(head, hit, rng, false)
    hit.broken++
    const carried = new Map(), shed = new Set(), root = head.mesh.geometry.boundingBox.getCenter(new Vector3())
    let top = head.mesh.geometry.boundingBox.max.y, weight = 0, torn = 0
    for (const { p: owner, parents } of tree.members) {
      // A higher cut already vacated its owner slot. Its rooted bank is
      // still real wood, but the other bank belongs to a different crown.
      const foot = owner.shards?.[0]
      const q = foot?.mesh.geometry.userData.stump ? foot : owner
      if (q.loose || !parents.some(a => a === p ? socket(owner) > y : carried.has(a) || shed.has(a)) ||
          !parents.every(a => a.loose)) continue
      const twig = owner.winter.type === 'bough'
      if (parents.some(a => shed.has(a)) || twig && torn < 2 && socket(owner) - y < .61) {
        if (twig) torn++
        shed.add(owner)
        throwOff(q, hit, rng)
        continue
      }
      if (owner.winter.type === 'trunk') top = q.mesh.geometry.boundingBox.max.y
      weight += q.weight
      carried.set(owner, q)
      chips.world.getRigidBody(q.handle).setEnabled(false)
      q.loose = true
      hit.broken++
    }
    const b = chips.world.getRigidBody(head.handle), length = top - y
    if (carried.size) {
      crowns.push({ head, carried, last: new Matrix4() })
      const reach = Math.min(length * .35, p.winter.loft ? .82 : .55)
      for (const [t, fraction] of [[.25, .52], [.61, .34], [.98, .14]]) {
        const radius = Math.min(t * length, Math.max(p.winter.loft ? .26 : .16, reach * (1.16 - t)))
        chips.world.createCollider(R.ColliderDesc.ball(radius).setTranslation(0, y + length * t - root.y, 0)
          .setMass(weight * fraction).setFriction(.85).setCollisionGroups(0x00020001), b)
      }
      b.recomputeMassPropertiesFromColliders()
    }
    // Both trees stand against the west wall. Pull the top out of the
    // window recess. Match velocities at the stump, rather than launching
    // all the branches horizontally at the same speed.
    const pull = new Vector3(Math.max(.48, hit.nx), 0, hit.nz * .62).normalize()
    spin.crossVectors(up, pull).multiplyScalar(Math.min(4.4, 3.5 / length))
    pivot.set(root.x, y, root.z)
    b.worldCom(point)
    velocity.crossVectors(spin, point.sub(pivot)).addScaledVector(pull, .16)
    b.setAngvel(spin, true); b.setLinvel(velocity, true)
    hit.effect = 'Fir trunk sawn through'
    hit.scatter = 23
    room.refresh()
  }

  // Branches already riding a crown are loose in the host but their own
  // bodies are disabled. Fire and a second strike both break these joints.
  // Walk the actual remaining parents, including multi-hook light strings.
  function detach(crown, target, hit, rng) {
    const { head, carried } = crown
    const owner = room.parts[head.index], tree = trees.get(owner)
    const body = chips.world.getRigidBody(head.handle)
    body.rotation(rotation); body.translation(point)
    const matrix = new Matrix4().makeRotationFromQuaternion(rotation).setPosition(point).multiply(head.local)
    const inherited = !target && { center: body.worldCom(), w: body.angvel(), v: body.linvel() }
    const supported = p => p === owner || carried.has(p)
    for (const { p, parents } of tree.members) {
      const q = carried.get(p)
      if (!q || !p.ash && p !== target && parents.some(supported)) continue
      carried.delete(p)
      if (p.ash) continue
      const b = chips.world.getRigidBody(q.handle)
      q.mesh.geometry.boundingBox.getCenter(point).applyMatrix4(matrix)
      // The skirt compresses when the crown lands. A pendant below its
      // coarse contact envelope must come free on this side of the slab.
      point.y = Math.max(point.y, tree.floor + .5 * Math.min(q.size.x, q.size.y, q.size.z))
      b.setTranslation(point, false)
      b.setRotation(rotation, false)
      b.setEnabled(true)
      q.loose = false
      if (target) throwOff(q, hit, rng)
      else {
        kick(q, hit, rng, false, inherited)
        hit.broken++
      }
    }
    if (!carried.size) {
      // The bare cut end keeps its own hull, not a vanished canopy's mass
      // and three phantom contacts holding it up off the floor.
      while (body.numColliders() > 1) chips.world.removeCollider(body.collider(body.numColliders() - 1), true)
      body.recomputeMassPropertiesFromColliders()
      body.wakeUp()
      crowns.splice(crowns.indexOf(crown), 1)
    }
  }

  function consume(spent, hit, rng) {
    for (let i = crowns.length - 1; i >= 0; i--) {
      const crown = crowns[i]
      if (spent.some(p => crown.carried.has(p))) detach(crown, null, hit, rng)
    }
  }

  function strike(p, hit, rng) {
    const tree = trees.get(p)
    if (!tree) return false
    const { type } = p.winter, leaf = p.shards?.[hit.shard] ?? p
    // A whole row can land on the marble in the same tick. Use the four
    // authored radial shells rather than recutting each into impact slivers.
    // A direct strike on a hanging drop still uses the full glass solver.
    if (hit.landing && p.loose && type === 'vessel' && !p.shards) {
      hit.broken = divide(p, hit, rng, p.cuts.length)
      hit.effect = 'Bauble shattered'; hit.scatter = 2
      room.refresh()
      return true
    }
    if (leaf.loose) {
      const crown = crowns.find(c => c.head === leaf || c.carried.get(p) === leaf)
      if (!crown) return false
      if (type === 'trunk') {
        kick(crown.head, hit, rng, true)
        hit.effect = 'Debris moved'
        return true
      }
      detach(crown, p, hit, rng)
      hit.effect = 'Fir trimming knocked free'
      room.refresh()
      return true
    }
    if (type === 'trunk' && hit.tool === 'drill') {
      hit.effect = 'Bore deepened'; hit.scatter = 3
      return true
    }
    if (hit.tool !== 'saw') return false
    if (type === 'bough') strip(tree, p, hit, rng)
    else if (type === 'trunk') fell(tree, p, leaf, hit, rng)
    else return false
    return true
  }

  function draw() {
    if (!crowns.length) return
    for (const { head, carried, last } of crowns) {
      if (last.equals(head.mesh.matrix)) continue
      last.copy(head.mesh.matrix)
      for (const p of carried.values()) {
        p.mesh.matrix.multiplyMatrices(last, p.fit)
        p.mesh.matrixWorldNeedsUpdate = true
      }
    }
  }
  function snapshot() {
    return crowns.map(({ head, carried }) => ({ head, carried: new Map(carried) }))
  }
  function restore(saved) {
    for (const { carried } of crowns) for (const p of carried.values()) if (!p.ash) {
      p.loose = false
      p.mesh.matrix.copy(p.fit); p.mesh.matrixWorldNeedsUpdate = true
    }
    crowns.length = 0
    for (const { head, carried } of saved) {
      for (const p of carried.values()) p.loose = true
      crowns.push({ head, carried: new Map(carried), last: new Matrix4() })
    }
  }
  return { register, strike, consume, draw, snapshot, restore }
}
