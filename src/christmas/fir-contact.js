import { Matrix4, Quaternion, Vector3 } from 'three'
import R from '@dimforge/rapier3d-compat'
import { createRng } from '../util/rng.js'
import { blankOf } from './blank.js'
import { bearingTest } from './loft-fracture-support.js'
import { sheetGeometry, sheetStock, splitSheet } from './loft-impact-stock.js'

// Each bough starts at the six-sided collar of the leader. Sprays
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

// As a log settles, adjacent needle blades flicker in and out of a
// stationary kerf. The chain remains under load if the new pick lies in
// the same bar and belongs to the very same moving bank. Keep the host's
// normal tick count, scoring and pressure reset for every other surface.
export function steadyFirBar(held, hit, tool, parts) {
  const last = held.last
  if (tool !== 'saw' || !last || !held.pressure ||
      hit.role !== 'winter-bough' && last.role !== 'winter-bough' ||
      hit.kind !== 'wood' || last.kind !== 'wood') return
  const a = parts[last.piece], b = parts[hit.piece]
  if (!a.loose || !b.loose || !b.winter || b.winter.type !== 'bough' && b.winter.type !== 'trunk' ||
      !a.winter || a.winter.type !== 'bough' && a.winter.type !== 'trunk') return
  const prev = a.shards?.[last.shard] ?? a, next = b.shards?.[hit.shard] ?? b
  if (!prev.mesh.matrix.equals(next.mesh.matrix)) return
  delta.subVectors(hit.point, last.point)
  const depth = delta.dot(last.inward)
  if (Math.abs(depth) <= .46 && delta.lengthSq() - depth * depth <= .12 ** 2) held.last = hit
}

const up = new Vector3(0, 1, 0), right = new Vector3(1, 0, 0), back = new Vector3(0, 0, -1)
const delta = new Vector3(), point = new Vector3(), blade = new Vector3(), side = new Vector3()
const velocity = new Vector3(), spin = new Vector3(), pivot = new Vector3(), rotation = new Quaternion()

// The skirt has flats between the strongest leaders. A smooth cylinder
// keeps rolling like a wheel and makes a sustained saw cut impossible.
const skirt = new Float32Array(12 * 2 * 3)
for (let i = 0; i < 12; i++) {
  const a = (i + .5) * Math.PI / 6
  for (const j of [0, 1]) skirt.set([Math.cos(a), j ? .063 : -.063, Math.sin(a)], 6 * i + 3 * j)
}
function whorl(radius) {
  const hull = skirt.slice()
  for (let i = 0; i < hull.length; i += 3) {
    hull[i] *= radius
    hull[i + 2] *= radius
  }
  return R.ColliderDesc.convexHull(hull)
}

// Look for opaque wood in the bar's swept strip, not the transparent corners
// of a needle card. Depth stops at the axis of the tree and at player reach.
function sweep(tree, target, hit, world, crown) {
  // Keep the swept volume in stock space even on a rolling log. Only the
  // final obstruction ray goes back into the room.
  const cut = new Set([target]), { barRange } = hit
  const inverse = target.mesh.matrix.clone().invert()
  const at = hit.point.clone().applyMatrix4(inverse)
  const inward = hit.inward.clone().transformDirection(inverse)
  blade.copy(hit.kerf).transformDirection(inverse).projectOnPlane(inward)
  if (blade.lengthSq() < .001) blade.copy(Math.abs(inward.y) < .95 ? up : right).projectOnPlane(inward)
  blade.normalize()
  side.crossVectors(inward, blade)
  const eye = at.clone().addScaledVector(inward, -barRange)
  const near = new Vector3().subVectors(at, tree.base).setY(0).normalize()
  const candidates = []
  for (const p of tree.boughs) {
    if (p === target || (crown ? !crown.carried.has(p) : p.loose) || p.box.distanceToPoint(at) > .5) continue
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
  const obstacle = c => !tree.handles.has(c.parent()?.handle) && c.parent()?.handle !== crown?.head.handle
  for (const { p, contact } of candidates) {
    contact.add(at).applyMatrix4(target.mesh.matrix).sub(hit.point)
    if (world.castRay(new R.Ray(hit.point, contact), 1, true, undefined, undefined, undefined, undefined, obstacle)) continue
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
  const trees = new WeakMap(), crowns = [], rocking = new Map()
  const bodyOf = q => chips.world.getRigidBody(q.handle)
  const transform = new Matrix4()
  let swaying = false
  function register(p, parents) {
    let tree = trees.get(parents[0])
    if (!tree) {
      if (p.winter.type !== 'trunk') return
      tree = { root: p, stand: parents[0], base: parents[0].center, floor: parents[0].box.min.y,
        members: [], boughs: [], handles: new Set(), mass: 0, out: p.winter.key.startsWith('santa-') ? -1 : 1 }
      trees.set(parents[0], tree)
    }
    trees.set(p, tree)
    tree.members.push({ p, parents, y: socket(p) })
    tree.mass += p.weight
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

  // A trunk with its attached load rides a single moving body. Approximate
  // the live needle skirt with a few short, compressible whorls, not a
  // conical hull spanning the empty space under a fresh cut. Rebuild only
  // on joint loss. Even a naked stem needs contact along the entire log.
  function load(crown) {
    const { head, carried, tree } = crown, b = bodyOf(head)
    crown.pendants.length = 0
    while (b.numColliders() > 1) chips.world.removeCollider(b.collider(b.numColliders() - 1), true)
    const origin = head.mesh.geometry.boundingBox.getCenter(new Vector3())
    const groups = tree.root.winter.loft ? 0x00020009 : 0x00020001
    b.collider(0).setCollisionGroups(groups)
    let top = head.mesh.geometry.boundingBox.max.y
    const foot = head.mesh.geometry.boundingBox.min.y
    const rows = new Map()
    for (const [p, q] of carried) {
      if (p.winter.type === 'trunk') {
        const box = q.mesh.geometry.boundingBox
        top = Math.max(top, box.max.y)
        box.getCenter(delta).sub(origin)
        chips.world.createCollider(R.ColliderDesc.cylinder(q.size.y * .49, Math.min(q.size.x, q.size.z) * .41)
          .setTranslation(delta.x, delta.y, delta.z).setMass(q.weight).setFriction(.86).setCollisionGroups(groups), b)
        continue
      }
      if (p.winter.type === 'bauble' || p.winter.type === 'vessel') crown.pendants.push(p)
      // Keep the wider, lower tiers heavier. Sparse branches only carry
      // their own share of the skirt; a stripped log sinks as it is limbed.
      const y = p.center.y, tier = Math.floor((y - foot) / (tree.root.winter.loft ? .36 : .28))
      let row = rows.get(tier)
      if (!row) rows.set(tier, row = { mass: 0, sum: 0, radius: 0 })
      row.mass += q.weight
      row.sum += q.weight * y
      const { min, max } = p.box
      const reach = Math.max(max.x - origin.x, origin.x - min.x, max.z - origin.z, origin.z - min.z)
      row.radius = Math.max(row.radius, reach)
    }
    for (const { mass, sum, radius } of rows.values()) {
      const y = sum / mass - origin.y
      chips.world.createCollider(whorl(radius * .89)
        .setTranslation(0, y, 0).setMass(mass).setFriction(.92).setCollisionGroups(groups), b)
    }
    b.recomputeMassPropertiesFromColliders()
    b.wakeUp()
    return top - foot
  }

  function cluster(tree, head, carried) {
    const crown = { tree, head, carried, pendants: [], last: new Matrix4() }
    crowns.push(crown)
    return crown
  }

  function release(tree, p, leaf, y, hit, rng, direction) {
    const winterCuts = crosscut(p, leaf, y)
    if (!winterCuts) {
      hit.effect = 'Kerf deepened'; hit.scatter = 4
      return
    }
    divide(p, { ...hit, shard: leaf.mesh.userData.shard, winterCuts }, rng, 2, true)
    const head = p.shards.at(-1), cut = winterCuts[0].boundingBox.max.y
    kick(head, hit, rng, false)
    hit.broken++
    const carried = new Map(), shed = new Set()
    let torn = 0
    for (const { p: owner, parents, y } of tree.members) {
      // A higher cut already vacated its owner slot. Its rooted bank is
      // still real wood, but the other bank belongs to a different crown.
      const foot = owner.shards?.[0]
      const q = foot?.mesh.geometry.userData.stump ? foot : owner
      if (owner === p || q.loose || !parents.some(a => a === p ? y > cut : carried.has(a) || shed.has(a)) ||
          !parents.every(a => a.loose)) continue
      const twig = owner.winter.type === 'bough'
      if (parents.every(a => shed.has(a)) || twig && (owner.index === hit.piece ||
          hit.tool === 'saw' && torn < 2 && y - cut < .61)) {
        if (twig) torn++
        shed.add(owner)
        throwOff(q, hit, rng)
        continue
      }
      carried.set(owner, q)
      bodyOf(q).setEnabled(false)
      q.loose = true
      hit.broken++
    }
    const b = bodyOf(head), length = load(cluster(tree, head, carried))
    // Match the bottom tip's velocity to the stand. A lighter, partly
    // stripped crown accelerates faster under the same blow.
    const leverage = Math.min(1, (hit.point.y - tree.floor) / (tree.root.winter.loft ? 1.7 : 1.2))
    const speed = (hit.tool === 'saw' ? 3.5 : 3.55 + .92 * leverage) *
      Math.min(1.25, Math.sqrt(tree.mass / b.mass()))
    spin.crossVectors(up, direction).multiplyScalar(Math.min(4.4, speed / length))
    pivot.set(tree.base.x, cut, tree.base.z)
    b.worldCom(point)
    velocity.crossVectors(spin, point.sub(pivot)).addScaledVector(direction, .16)
    b.setAngvel(spin, true); b.setLinvel(velocity, true)
    hit.effect = hit.tool === 'saw' ? 'Fir trunk sawn through' : 'Fir toppled'
    hit.scatter = 23
    room.refresh()
  }

  // The stand flexes around its socket, then rocks back under the load.
  // Repeated blows loosen the clamp independently of the spring phase.
  function pose(tree, motion) {
    const base = tree.root.box.min.y
    if (motion) {
      const { x, z } = motion
      rotation.setFromAxisAngle(delta.set(z, 0, -x).normalize(), Math.hypot(x, z))
      pivot.set(tree.base.x, base, tree.base.z)
      point.copy(pivot).applyQuaternion(rotation).negate().add(pivot)
      transform.makeRotationFromQuaternion(rotation).setPosition(point)
    } else transform.identity()
    for (const { p } of tree.members) {
      const q = p.shards?.[0] ?? p
      if (q.loose) continue
      q.mesh.matrix.copy(transform)
      q.mesh.matrixWorldNeedsUpdate = true
    }
  }

  function blow(tree, foot, p, hit, rng) {
    const m = rocking.get(tree) ?? { x: 0, z: 0, vx: 0, vz: 0, wear: 0 }
    // The stand catches the heel and deflects a head-on blow away from
    // the window. The wardrobe window faces the opposite side of the flat.
    const direction = new Vector3(tree.out * Math.max(.61, Math.abs(hit.nx)), 0, -hit.nz * .88).normalize()
    const pry = hit.tool === 'pry'
    const gain = p.winter.type === 'bough' ? .34 : .52
    m.wear += pry ? .61 : gain
    if (hit.tool === 'mallet' || m.wear >= 1) {
      rocking.delete(tree)
      release(tree, tree.root, foot, tree.root.box.min.y + .04, hit, rng, direction)
      return true
    }
    swaying = true
    m.vx += direction.x * .67
    m.vz += direction.z * .67
    rocking.set(tree, m)
    if (p.winter.type === 'bough') return false
    hit.effect = 'Tree stand rocked'
    hit.scatter = 3
    return true
  }

  function moving(crown) {
    const body = bodyOf(crown.head)
    body.rotation(rotation); body.translation(point)
    transform.makeRotationFromQuaternion(rotation).setPosition(point).multiply(crown.head.local)
    return { center: body.worldCom(), w: body.angvel(), v: body.linvel() }
  }

  // A severed socket takes only its own descendants with it. Light chains
  // that still have a hook on this bank keep riding it. Re-enable each
  // original body at the moving joint, never at its old position on the tree.
  function detach(crown, targets, hit, rng) {
    const { head, carried, tree } = crown
    const owner = room.parts[head.index], inherited = moving(crown)
    const supported = p => p === owner || carried.has(p)
    for (const { p, parents } of tree.members) {
      const q = carried.get(p)
      if (!q || !p.ash && !targets?.has(p) && parents.some(supported)) continue
      carried.delete(p)
      if (p.ash) continue
      const b = bodyOf(q)
      q.mesh.geometry.boundingBox.getCenter(point).applyMatrix4(transform)
      point.y = Math.max(point.y, tree.floor + .5 * Math.min(q.size.x, q.size.y, q.size.z))
      b.setTranslation(point, false)
      b.setRotation(rotation, false)
      b.setEnabled(true)
      q.loose = false
      if (targets && hit.tool) throwOff(q, hit, rng)
      else {
        kick(q, hit, rng, false, inherited)
        hit.broken++
      }
    }
    load(crown)
  }

  function consume(spent, hit, rng) {
    for (const crown of crowns) {
      if (spent.some(p => crown.carried.has(p))) detach(crown, null, hit, rng)
    }
  }

  // Cut in the struck leaf's own stock. A carried stem has a disabled
  // body, not a slot in the host's active debris list. Divide just this
  // slot and start one new body, preserving the lower bank's old anchor.
  function buck(crown, p, leaf, hit, rng, height = hit.localPoint.y) {
    const { tree, carried, head } = crown
    const winterCuts = crosscut(p, leaf, height)
    if (!winterCuts) {
      kick(head, hit, rng, true)
      hit.effect = 'Debris moved'
      return
    }
    const inherited = moving(crown)
    const slot = leaf.mesh.userData.shard ?? 0
    if (leaf !== head) leaf.loose = false
    divide(p, { ...hit, shard: slot, winterCuts }, rng, 2, true)
    const low = p.shards[slot], high = p.shards.at(-1), upper = new Map()
    const cut = winterCuts[0].boundingBox.max.y
    if (leaf === head) {
      crown.head = low
      kick(low, hit, rng, false, inherited)
    } else {
      low.loose = true
      bodyOf(low).setEnabled(false)
      carried.set(p, low)
    }
    for (const { p: child, parents, y } of tree.members) {
      const q = carried.get(child)
      if (!q || !parents.some(a => a === p ? y > cut : upper.has(a))) continue
      carried.delete(child)
      upper.set(child, q)
    }
    kick(high, hit, rng, false, inherited)
    load(crown)
    load(cluster(tree, high, upper))
    // Offset the cut faces with opposite impulses so the two logs read as
    // distinct pieces. Continue the old rotation about each new mass centre.
    const axis = up.clone().applyQuaternion(rotation)
    const power = hit.tool === 'mallet' ? 2.13 : 1.75
    for (const q of [crown.head, high]) {
      const b = bodyOf(q), sign = q === high ? 1 : -1
      b.worldCom(point)
      velocity.crossVectors(inherited.w, point.sub(inherited.center)).add(inherited.v)
      velocity.addScaledVector(axis, sign * power)
      velocity.y += .66 * power
      b.setLinvel(velocity, true)
      spin.set(-axis.z, 0, axis.x).multiplyScalar(sign * power * 1.34).add(inherited.w)
      b.setAngvel(spin, true)
    }
    hit.effect = hit.tool === 'saw' ? 'Fir log sawn through' : 'Fir log split'
    hit.broken += 2
    hit.scatter = 19
    room.refresh()
  }

  // A bar can enter the compressed skirt and meet the log underneath in
  // the same bite. Find the nearest point on its line to the trunk axis;
  // never reach across an intervening table or past the end of the bar.
  function underneath(crown, hit) {
    const { head, tree, carried } = crown
    const at = hit.localPoint
    const { x, z } = tree.base
    let y = at.y
    if (hit.tool === 'saw') {
      const dir = delta.copy(hit.inward).transformDirection(head.mesh.matrix.clone().invert())
      const d = dir.x ** 2 + dir.z ** 2
      if (d < .04) return
      const depth = ((x - at.x) * dir.x + (z - at.z) * dir.z) / d
      if (depth < 0 || depth > .46 || depth + hit.barRange > 2.2) return
      point.copy(at).addScaledVector(dir, depth)
      if (Math.hypot(point.x - x, point.z - z) > .094) return
      const obstacle = c => !tree.handles.has(c.parent()?.handle) && c.parent()?.handle !== head.handle
      if (chips.world.castRay(new R.Ray(hit.point, hit.inward), depth, true,
        undefined, undefined, undefined, undefined, obstacle)) return
      y = point.y
    } else if (Math.hypot(at.x - x, at.z - z) > .27) return
    for (const { p } of tree.members) {
      if (p.winter.type !== 'trunk') continue
      const leaf = p.index === head.index ? head : carried.get(p)
      if (!leaf) continue
      const { min, max } = leaf.mesh.geometry.boundingBox
      if (y > min.y && y < max.y && max.y - min.y >= .055) return { p, leaf, y }
    }
  }

  function strike(p, hit, rng) {
    const tree = trees.get(p)
    if (!tree || hit.tool === 'spray') return false
    const { type } = p.winter, leaf = p.shards?.[hit.shard] ?? p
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
        if (hit.tool === 'mallet' || hit.tool === 'saw') buck(crown, p, leaf, hit, rng)
        else {
          kick(crown.head, hit, rng, true)
          hit.effect = 'Debris moved'
        }
        return true
      }
      const sawing = type === 'bough' && hit.tool === 'saw'
      const log = type === 'bough' && (sawing || hit.tool === 'mallet') && underneath(crown, hit)
      detach(crown, sawing ? sweep(tree, p, hit, chips.world, crown) : new Set([p]), hit, rng)
      hit.effect = sawing ? 'Fir boughs sawn off' : 'Fir trimming knocked free'
      hit.scatter = type === 'bough' ? 14 : 2
      if (log) buck(crown, log.p, log.leaf, hit, rng, log.y)
      else room.refresh()
      return true
    }
    if (rocking.has(tree)) pose(tree, null)
    // Splitting vacates the original slot even if its foot still bears
    // branches. Only the bottom bank tells us whether the stand can rock.
    const foot = tree.root.shards?.[0] ?? tree.root
    if (!foot.loose && (type === 'trunk' || type === 'bough' || p === tree.stand)) {
      if (p === tree.stand && (hit.tool === 'saw' || hit.tool === 'drill')) {
        rocking.delete(tree)
        release(tree, tree.root, foot, tree.root.box.min.y + .04, hit, rng,
          new Vector3(tree.out * Math.max(.48, tree.out * hit.nx), 0, hit.nz * .62).normalize())
        return true
      }
      if (hit.tool === 'mallet' || hit.tool === 'cane' || hit.tool === 'pry') return blow(tree, foot, p, hit, rng)
    }
    if (type === 'trunk' && hit.tool === 'drill') {
      hit.effect = 'Bore deepened'; hit.scatter = 3
      return true
    }
    if (hit.tool !== 'saw') return false
    if (type === 'bough') strip(tree, p, hit, rng)
    else if (type === 'trunk') {
      if (p === tree.root) rocking.delete(tree)
      release(tree, p, leaf, hit.localPoint.y, hit, rng, new Vector3(tree.out * Math.max(.48, tree.out * hit.nx), 0, hit.nz * .62).normalize())
    } else return false
    return true
  }

  function step(dt) {
    let shifted = false
    // The first low hooks catch on the floor before the flexible skirt
    // compresses. Free them at the velocity of the rolling tree, so a
    // drop can bounce or break on its own actual landing. No polling
    // after the body sleeps and no mutation inside collision callbacks.
    for (const crown of crowns) {
      if (!crown.pendants.length) continue
      const b = bodyOf(crown.head)
      if (b.isSleeping()) continue
      b.rotation(rotation); b.translation(point)
      transform.makeRotationFromQuaternion(rotation).setPosition(point).multiply(crown.head.local)
      let caught
      for (const p of crown.pendants) {
        point.copy(p.center).applyMatrix4(transform)
        if (point.y > crown.tree.floor + p.size.x * .58) continue
        caught ??= new Set()
        caught.add(p)
      }
      if (caught) {
        const hit = { point: crown.tree.base, nx: 0, nz: 0, broken: 0 }
        detach(crown, caught, hit, createRng(crown.head.index))
        room.refresh()
        shifted = true
      }
    }
    if (!swaying) return shifted
    swaying = false
    for (const [tree, m] of rocking) {
      m.vx -= (m.x * 92 + m.vx * 6) * dt
      m.vz -= (m.z * 92 + m.vz * 6) * dt
      m.x += m.vx * dt; m.z += m.vz * dt
      if (Math.abs(m.x) + Math.abs(m.z) + Math.abs(m.vx) + Math.abs(m.vz) < .002) {
        m.x = m.z = m.vx = m.vz = 0
      } else swaying = true
      pose(tree, m)
    }
    return true
  }

  function draw() {
    for (const crown of crowns) {
      const { head, carried, last } = crown
      if (last.equals(head.mesh.matrix)) continue
      last.copy(head.mesh.matrix)
      for (const p of carried.values()) {
        p.mesh.matrix.copy(last)
        p.mesh.matrixWorldNeedsUpdate = true
      }
    }
  }

  function snapshot() {
    return { crowns: crowns.map(({ tree, head, carried }) => ({ tree, head, carried: new Map(carried) })),
      rocking: Array.from(rocking, ([tree, m]) => [tree, { ...m }]) }
  }
  function restore(saved) {
    for (const tree of rocking.keys()) pose(tree, null)
    rocking.clear()
    swaying = false
    for (const { carried } of crowns) for (const p of carried.values()) if (!p.ash && !p.shards) {
      p.loose = false
      p.mesh.matrix.copy(p.fit); p.mesh.matrixWorldNeedsUpdate = true
    }
    crowns.length = 0
    for (const { tree, head, carried } of saved.crowns) {
      for (const p of carried.values()) p.loose = true
      const crown = cluster(tree, head, new Map(carried))
      for (const p of carried.keys()) {
        if (p.winter.type === 'bauble' || p.winter.type === 'vessel') crown.pendants.push(p)
      }
    }
    for (const [tree, m] of saved.rocking) {
      rocking.set(tree, { ...m })
      if (m.vx || m.vz || m.x || m.z) swaying = true
      pose(tree, m)
    }
  }
  function status() {
    return crowns.map(({ tree, head, carried }) => ({ root: tree.root.winter.key, key: room.parts[head.index].winter.key,
      shard: head.mesh.userData.shard, carried: carried.size, mass: bodyOf(head).mass() }))
  }
  return { register, strike, consume, draw, snapshot, restore, status, step, get awake() { return swaying } }
}
