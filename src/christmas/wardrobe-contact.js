import { BufferAttribute, DynamicDrawUsage } from 'three'
import { wardrobeDrape } from './wardrobe-drape.js'

export function wardrobeContact({ room, chips, kick, divide }) {
  const clothes = new Map(), moving = new Set(), luggage = new Set()
  const body = p => chips.world.getRigidBody(p.handle)

  function register(p) {
    if (p.winter.key === 'santa-trunk' || p.winter.key.startsWith('santa-hatbox-')) luggage.add(p.index)
    const g = p.mesh.geometry
    if (!g.userData.garment) return
    // The existing nap shader, marks and barycentric picker all use the same
    // yarn coordinates. Like a quilt, the live surface supplies its normals.
    const { position, normal } = g.attributes
    g.setAttribute('fibreRest', position.clone())
    const shade = new Uint8Array(position.count)
    const { yaw, x, z } = g.userData.garment, c = Math.cos(yaw), s = Math.sin(yaw)
    for (let i = 0; i < shade.length; i++) {
      const depth = (position.getX(i)-x)*s + (position.getZ(i)-z)*c
      shade[i] = Math.max(0, 26-285*Math.abs(depth))
    }
    g.setAttribute('foldShade', new BufferAttribute(shade, 1, true))
    position.setUsage(DynamicDrawUsage); normal.setUsage(DynamicDrawUsage)
    Object.assign(p.base.defines, { SOFT_WEAVE:1, QUILT_GRID:1, THIN_WEAVE:1 })
  }

  function take(p) {
    let cloth = clothes.get(p)
    if (!cloth) {
      const boxes = Array.from(luggage, index => room.parts[index])
      cloth = wardrobeDrape(p, room.loft.level, boxes)
      clothes.set(p, cloth)
    }
    moving.add(cloth)
    return cloth
  }

  function strike(p, hit, rng) {
    if (hit.tool === 'spray') return false
    if (!p.loose && p.winter.key.startsWith('santa-hanger-')) {
      // There is no surrounding timber to hold the other arm in the air
      // once this joint opens. Both arms, and only their own coat, fall.
      if (hit.tool === 'pry') {
        kick(p, hit, rng, true)
        hit.broken = 1; hit.effect = 'Hanger unhooked'
      } else {
        hit.broken = divide(p, hit, rng, p.cuts.length)
        hit.scatter = 4; hit.effect = 'Cedar hanger split'
      }
      room.refresh()
      return true
    }
    if (!p.mesh.geometry.userData.garment) return false
    const cloth = take(p), slip = cloth.strike(hit)
    if (slip && !p.loose) {
      kick(p, hit, rng, true)
      cloth.drop(body(p))
      hit.broken = 1
      hit.effect = 'Costume slipped off hanger'
      room.refresh()
    } else hit.effect = hit.tool === 'drill' || hit.tool === 'saw' ? 'Cloth torn' : 'Cloth pulled'
    hit.scatter = hit.tool === 'saw' || hit.tool === 'drill' ? 2 : 0
    return true
  }

  // A broken rail, upright or hanger is resolved by the ordinary support
  // traversal. Intercept its newly loose load before Rapier advances it.
  function release(p) {
    if (p.mesh.geometry.userData.garment && p.loose) take(p).drop(body(p))
    if (luggage.has(p.index)) wakeLoads()
  }

  function wakeLoads() {
    for (const cloth of clothes.values()) {
      if (cloth.p.loose && !cloth.p.ash) { cloth.wake(); moving.add(cloth) }
    }
  }

  function step(dt) {
    if (!moving.size) return false
    for (const cloth of moving) {
      const { p } = cloth
      if (p.ash || !cloth.step(p.loose ? body(p) : null, dt)) moving.delete(cloth)
    }
    return true
  }

  function snapshot() {
    return Array.from(clothes.values(), cloth => ({ cloth, state:cloth.snapshot(), awake:moving.has(cloth) }))
  }
  function restore(saved) {
    for (const cloth of clothes.values()) if (!saved.some(s => s.cloth === cloth)) cloth.remove()
    clothes.clear(); moving.clear()
    for (const { cloth, state, awake } of saved) {
      clothes.set(cloth.p, cloth)
      if (awake) moving.add(cloth)
      cloth.restore(body(cloth.p), state, awake)
    }
  }
  return { register, strike, release, step, snapshot, restore,
    after(p, hit) { if (hit.broken && luggage.has(p.index)) wakeLoads() },
    get awake() { return moving.size > 0 },
    status:() => Array.from(clothes.values(), cloth => ({ ...cloth.status(), moving:moving.has(cloth) })),
  }
}
