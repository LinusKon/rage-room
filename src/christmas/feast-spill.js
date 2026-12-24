import { Box3, Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshStandardMaterial, Raycaster, SphereGeometry, Vector3 } from 'three'
import { createRng } from '../util/rng.js'
import { catchLamps } from './loose-light.js'

// Each helping is finite, including the berries on the roasting tin. These
// are visual drops, never extra rigid bodies or targets for the next stroke.
const gravy = 96, jelly = 54, garnish = 24, capacity = gravy + jelly + garnish
const cranberry = [0x880519, 0xac0821, 0xc51423, 0x6d0216]
const jus = [0x632208, 0x813410, 0x501b06, 0x742901]
const up = new Vector3(0, 1, 0)

function batch(scene, material, wet) {
  const shape = new SphereGeometry(1, wet ? 24 : 12, 8)
  const pos = shape.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    if (wet) {
      // Scalloped edge and a tongue in the direction of travel.
      const a = Math.atan2(z, x)
      const rim = 1 + (.12 * Math.cos(5 * a) + .085 * Math.sin(8 * a)) * (1 - y * y)
      pos.setXYZ(i, x * rim, y, z * rim * (1 - .33 * x))
    } else {
      // Neck down behind the leading bead while the stream stretches.
      const tail = Math.max(0, -x)
      pos.setXYZ(i, x - .45 * tail * tail, y * (1 - .48 * tail), z * (1 - .48 * tail))
    }
  }
  shape.computeVertexNormals()
  const mesh = new InstancedMesh(shape, material, capacity * (wet ? 3 : 1))
  mesh.count = 0
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.frustumCulled = mesh.visible = false
  mesh.receiveShadow = true
  scene.add(mesh)
  return mesh
}

export function feastSpill({ room, scene, retire }) {
  const tin = room.parts.find(p => p?.winter?.key === 'feast-tin')
  const sauce = room.parts.find(p => p?.winter?.key === 'feast-sauce')
  const material = catchLamps(new MeshStandardMaterial({ roughness: .19 }), scene.userData.christmas)
  const air = batch(scene, material, false), skin = batch(scene, material, true)
  const flying = [], stains = [], nearby = []
  let brown = gravy, red = garnish, wait = 0, growing = 0
  const start = new Vector3(), end = new Vector3(), v = new Vector3(), dir = new Vector3()
  const span = new Box3(), ray = new Raycaster(), hits = []
  const pose = new Matrix4(), tint = new Color(), scale = new Vector3(), side = new Vector3(), across = new Vector3()

  // Only fixed surfaces near a launch can retain a film. Keep the parent,
  // not a stale mesh: a saw can open a hole while a drop is in the air.
  function gather() {
    nearby.length = 0
    span.makeEmpty()
    for (const b of flying) span.expandByPoint(b.from)
    span.expandByScalar(1.8)
    for (const p of room.parts) if (p && !p.ash && !p.winter?.loft &&
      (!p.loose || p.shards) && p.box.intersectsBox(span)) nearby.push(p)
  }

  function intersect(q) {
    if (q.loose || q.ash || q.free || q.moved) return
    const mesh = q.mesh
    if (mesh.matrixWorldNeedsUpdate) mesh.updateMatrixWorld()
    hits.length = 0
    return ray.intersectObject(mesh, false, hits)[0]
  }

  let surface, face
  function probe(q) {
    const hit = intersect(q)
    if (hit && hit.distance <= ray.far) {
      surface = q; face = hit; ray.far = hit.distance
    }
  }
  function trace(a, b, rising) {
    span.makeEmpty().expandByPoint(a).expandByPoint(b)
    dir.subVectors(b, a)
    ray.far = dir.length()
    ray.set(a, dir.normalize())
    surface = face = null
    for (const p of nearby) {
      if (p.ash || !p.box.intersectsBox(span)) continue
      // Emerging through the gaps between the potatoes and over the rolled
      // lip is part of the launch; the tray catches returning drops normally.
      if (rising && (p === tin || p.winter?.supports[0] === tin.index)) continue
      if (p.shards) {
        for (const q of p.shards) if (q.mesh.geometry.boundingBox.intersectsBox(span)) probe(q)
      } else probe(p)
    }
    if (!surface) return
    const n = face.face.normal.transformDirection(surface.mesh.matrixWorld)
    if (n.dot(dir) > 0) n.negate()
    return { surface, n, point: face.point }
  }

  // Test the footprint, not just the centre. A patch can't extend from the
  // edge of a stave over a void, or bridge a bore when the board is recut.
  function fits(q, spot, normal, axis, amount) {
    dir.copy(spot).addScaledVector(axis, amount).addScaledVector(normal, .002)
    ray.ray.origin.copy(dir); ray.ray.direction.copy(normal).negate(); ray.far = .004
    return !!intersect(q)
  }
  function seat(q, s) {
    const { point, n, axis } = s
    if (!fits(q, point, n, axis, 0)) return
    across.crossVectors(axis, n)
    let r = s.r
    while (r >= .002) {
      if (fits(q, point, n, axis, r * s.length * 1.15) && fits(q, point, n, axis, -r * s.length) &&
          fits(q, point, n, across, r * 1.15) && fits(q, point, n, across, -r * 1.15))
        return { ...s, surface: q, geometry: q.mesh.geometry, r }
      r *= .62
    }
  }
  function land(b, { surface, point, n }) {
    const axis = v.projectOnPlane(n)
    const shear = axis.length()
    if (shear < .001) axis.set(1, 0, 0).projectOnPlane(n)
    if (axis.lengthSq() < 1e-8) axis.set(0, 0, 1)
    const s = seat(surface, { point, n, axis: axis.clone().normalize(), length: 1.18 + Math.min(1.4, .57 * shear),
      r: b.r * (b.berry ? 1.33 : 1.83), color: b.color, red: b.red, berry: b.berry, age: 0 })
    if (!s) return
    stains.push(s); growing++
  }
  function settle() {
    let changed = false, kept = 0
    for (let s of stains) {
      const q = s.surface, p = q.mesh.userData.part
      if (p.ash || q.loose || q.free || q.moved || q.mesh.geometry !== s.geometry || p.shards && p.shards[q.mesh.userData.shard] !== q) {
        changed = true
        const old = s
        s = undefined
        if (!p.ash) {
          if (p.shards) {
            for (const leaf of p.shards) if (!leaf.loose && (s = seat(leaf, old))) break
          } else if (!p.loose) s = seat(p, old)
        }
        if (!s && old.age < 1) growing--
      }
      if (s) stains[kept++] = s
    }
    stains.length = kept
    return changed
  }

  function stamp(mesh, p, axis, norm, x, y, z, color) {
    across.crossVectors(axis, norm)
    pose.makeBasis(axis, norm, across).scale(scale.set(x, y, z)).setPosition(p)
    mesh.setColorAt(mesh.count, tint.setHex(color))
    mesh.setMatrixAt(mesh.count++, pose)
  }
  function upload(mesh) {
    mesh.visible = mesh.count > 0
    if (mesh.visible) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
  }
  function drawStains() {
    skin.count = 0
    for (const { point, n, axis, length, r, color, berry, age } of stains) {
      const spread = .54 + .46 * age * (2 - age)
      const width = r * spread, reach = width * length
      const h = Math.min(.0034, r * .23) / spread
      end.copy(point).addScaledVector(n, .00045)
      stamp(skin, end, axis, n, reach, h, width, color)
      if (berry) {
        end.addScaledVector(axis, .44 * reach).addScaledVector(n, width * .39)
        stamp(skin, end, axis, n, .64 * width, .53 * width, .61 * width, 0x99041d)
      }
      if (r > .006) {
        end.copy(point).addScaledVector(n, .00049).addScaledVector(axis, reach * .71).addScaledVector(across, width * .51)
        stamp(skin, end, axis, n, width * .29, h * .68, width * .18, color)
      }
    }
    upload(skin)
  }
  function position(b, t, out) {
    out.copy(b.from).addScaledVector(b.speed, t)
    out.y -= 4.905 * t * t
  }
  function advance(dt) {
    air.count = 0
    let kept = 0
    for (const b of flying) {
      const prev = Math.max(0, b.age)
      b.age += dt
      if (b.age >= 0) {
        position(b, prev, start); position(b, b.age, end)
        v.copy(b.speed); v.y -= 9.81 * b.age
        const hit = dt && trace(start, end, v.y > 0)
        if (hit) { land(b, hit); continue }
        if (end.y < -.1 || b.age > 1.2) continue
        const stretch = b.berry ? .83 : Math.min(3.4, 1 + .64 * v.length())
        side.crossVectors(v, up).normalize()
        stamp(air, end, v.normalize(), side, stretch * b.r, b.r, b.r, b.color)
      }
      flying[kept++] = b
    }
    flying.length = kept
    upload(air)
  }
  function step(dt) {
    if (wait > 0) wait -= dt
    if (flying.length) advance(dt)
    if (!stains.length) return
    const changed = settle()
    if (!changed && !growing) return
    for (const s of stains) if (s.age < 1) {
      s.age = Math.min(1, s.age + dt * 8)
      if (s.age === 1) growing--
    }
    drawStains()
  }

  function burst(p, hit, count, relish, berries) {
    const rng = createRng(hit.seed + (relish ? 583 : 677))
    const force = hit.tool === 'mallet' ? 1.23 : hit.tool === 'pry' ? .96 : hit.tool === 'drill' ? .74 : 1
    const pan = tin.center, yaw = -.131, at = hit.localPoint ?? hit.point
    const angle = relish ? Math.atan2(-hit.nz, -hit.nx) : Math.atan2(at.z - pan.z, at.x - pan.x)
    for (let i = 0; i < count; i++) {
      const berry = relish && i % 3 === 0
      const from = new Vector3(), a = angle + (rng() - .5) * (relish ? 5.9 : 2.34)
      if (berries) from.copy(hit.point)
      else if (relish) {
        const radius = .061 * Math.sqrt(rng())
        from.set(p.center.x + radius * Math.cos(a), p.box.max.y - rng() * .011, p.center.z + radius * Math.sin(a))
        from.applyMatrix4(p.mesh.matrix)
      } else {
        const theta = a + yaw
        const radius = Math.min(.182 / Math.abs(Math.cos(theta)), .208 / Math.abs(Math.sin(theta))) * (.91 + .08 * rng())
        from.set(pan.x + radius * Math.cos(a), tin.box.min.y + .011, pan.z + radius * Math.sin(a))
        from.applyMatrix4(tin.mesh.matrix)
      }
      const spread = a + (rng() - .5) * 1.83
      // A heavy lobe just clears the lip; pinpricks carry farther. Keep a
      // visible trail on the wood between the vessel and the distant spray.
      const heavy = i % 5 < 2
      const speed = heavy ? .24 + .24 * rng() : (.39 + 1.07 * rng()) * force
      const lift = (relish ? .54 : 1.15) + (heavy ? .52 : berry ? 1.59 : 1.19) * rng() * force
      const velocity = new Vector3(Math.cos(spread) * speed, lift, Math.sin(spread) * speed)
      const r = berry ? .006 + .005 * rng() : ((heavy ? .006 : .003) + .005 * rng()) * (berries ? .63 : force)
      flying.push({ from, speed: velocity, age: -rng() * .052, r, red: relish, berry, color: (relish ? cranberry : jus)[i % 4] })
    }
    gather()
  }
  function after(p, hit) {
    if (hit.tool === 'spray' || hit.scoring) return
    if (stains.length && settle()) drawStains()
    if (sauce && !sauce.ash && (p === sauce || sauce.loose)) {
      burst(sauce, hit, jelly, true, false)
      retire(sauce); room.refresh()
    }
    const key = p?.winter?.key
    if (!key?.startsWith('feast-') || !tin || wait > 0) return
    const berries = key.startsWith('feast-berries')
    if (berries && red && hit.broken) {
      const n = Math.min(red, hit.tool === 'mallet' ? 8 : 4)
      burst(p, hit, n, true, true); red -= n
    }
    if (!brown || p !== tin && (p.winter.supports[0] !== tin.index || tin.loose || hit.rehit)) return
    const count = hit.tool === 'mallet' ? 34 : hit.tool === 'drill' ? 7 : hit.tool === 'saw' ? 12 : 17
    const n = Math.min(brown, p !== tin && key !== 'feast-bird' ? Math.ceil(count * .45) : count)
    burst(p, hit, n, false, false)
    brown -= n; wait = .14
  }
  function snapshot() {
    return { brown, red, wait, growing, flying: flying.map(b => ({ ...b })), stains: stains.map(s => ({ ...s })) }
  }
  function restore(saved) {
    brown = saved.brown; red = saved.red; wait = saved.wait; growing = saved.growing
    flying.length = stains.length = 0
    for (const b of saved.flying) flying.push({ ...b })
    for (const s of saved.stains) stains.push({ ...s })
    if (flying.length) gather()
    advance(0); drawStains()
  }
  function status() {
    return { gravy: gravy - brown, berries: garnish - red, flying: flying.length, growing,
      drops: flying.map(b => {
        position(b, Math.max(0, b.age), start)
        return [b.red, start.x, start.y, start.z, b.berry]
      }),
      patches: stains.map(s => [s.red, s.surface.mesh.userData.part.winter?.key ?? s.surface.role, ...s.point.toArray(), s.r]) }
  }
  return { after, step, snapshot, restore, status, get awake() { return !!(flying.length || growing) } }
}
