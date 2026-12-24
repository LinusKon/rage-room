import { Box3, Vector3 } from 'three'
import { createRng } from '../util/rng.js'
import { drape } from './satin-drape.js'

// Downstairs the two straps are separate parts. In 5B the first two cuts
// of the cockade are the complete Z and X straps; cut 2 is just the loops.
function bandSide(p, hit) {
  if (!p.winter.loft) return p.mesh.geometry.userData.bandSide
  if (p.winter.type !== 'bow') return
  const slot = hit.shard ?? p.shards.findIndex(q => q.loose)
  if (slot === 0 || slot === 1) return slot
}

export function ribbonContact({ room, chips, divide, kick, loseSupport }) {
  const pending = []
  const velocity = new Vector3(), spin = new Vector3()
  const silk = new Map(), moving = []
  const toys = new WeakMap()
  function wake(fold, pull) {
    if (!fold.moving) {
      moving.push(fold)
      fold.moving = true
    }
    // A second fall gets a full settling interval even if the previous
    // one was about to time out. Keep both Verlet positions (velocity).
    fold.wake()
    if (pull) fold.pull = true
  }

  // The lid may still bridge a hole, and the toy bears on the bottom.
  // Release only the band that lost a cheek; the printed jacket carries
  // no tension. A detached lid, including a burned one, drops everything.
  function release(root, hit, spent) {
    const type = root?.winter?.type
    const floor = !type || root.winter.key.startsWith('ph-floor-')
    if (!spent && !floor && type !== 'gift' && type !== 'lid' && type !== 'toy' &&
      type !== 'bow' && type !== 'ribbon') return
    let rng
    for (const p of room.parts) {
      if (p?.winter?.type !== 'ribbon' && p?.winter?.type !== 'bow' || p.ash || !p.mesh.geometry.userData.strips) continue
      const lid = room.parts[p.winter.supports[0]], gift = room.parts[lid.winter.supports[0]]
      const underToy = type === 'toy' && root.winter.supports[0] === gift.index
      if (!spent && !floor && p !== root && gift !== root && lid !== root && !underToy) continue
      const walls = gift.shards, top = lid.shards
      const missing = top ? top[0].loose | top[1].loose << 1 | top[2].loose << 2 | top[3].loose << 3 : lid.loose ? 15 : 0
      const free = missing === 15, open = missing !== 0
      const z = open || walls && (walls[0].loose && walls[1].loose || walls[4].loose && walls[5].loose)
      const x = open || walls && (walls[2].loose && walls[3].loose || walls[6].loose && walls[7].loose)
      const axis = p.mesh.geometry.userData.bandSide
      const slack = p.winter.loft ? x || z : axis === 0 ? z : axis === 1 && x
      if ((free || slack) && (!p.shards || p.shards.some(q => !q.loose))) {
        const load = { piece: lid.index, point: hit.point, seed: hit.seed, nx: hit.nx, nz: hit.nz }
        rng ??= createRng(hit.seed + 319)
        // A generic support failure may have just unseated the whole
        // assembly. Divide before the first step, while still in bind pose.
        if (!p.shards) divide(p, load, rng, p.cuts.length, true)
        for (let i = 0; i < p.shards.length; i++) {
          const q = p.shards[i]
          if (q.loose || !free && p.winter.loft && !(i === 0 && z || i === 1 && x)) continue
          kick(q, load, rng, false)
          hit.broken++
        }
      }
      if (!p.shards) continue
      if (!p.winter.loft && !toys.has(gift))
        toys.set(gift, room.parts.find(part => part?.winter?.type === 'toy' && part.winter.supports[0] === gift.index))
      const toy = toys.get(gift)
      // Compare the actual bearing surfaces, not the source of the hit.
      // A floor or fire can take them indirectly. Conversely a scuff on
      // the same box, or a floor cut elsewhere, changes none of them.
      const lost = missing | ((walls ? walls[16].loose : gift.loose) << 4) | (toy?.loose << 5)
      for (const q of p.shards) if (q.loose) {
        let fold = silk.get(q)
        if (!fold) {
          fold = drape(q, lid, gift, toy)
          silk.set(q, fold)
          wake(fold, true)
        } else if (lost !== fold.lost) wake(fold, false)
        fold.lost = lost
      }
    }
  }

  // Match the velocity at the foot of the fold, not a second tool blow.
  // Positive spin opens a vertical cheek; negative spin lifts the near rim.
  function roll(q, nx, nz, speed, up, rate) {
    const b = chips.world.getRigidBody(q.handle)
    b.setLinvel(velocity.set(nx * speed, up, nz * speed), true)
    b.setAngvel(spin.set(nz * rate, 0, -nx * rate), true)
  }

  function after(p, hit) {
    if (p.shards && !hit.scoring) {
      const fold = silk.get(p.shards[hit.shard])
      if (fold) wake(fold, true)
    }
    if (!hit.broken || hit.landing || hit.rehit || !p.winter || !p.shards) return
    const axis = bandSide(p, hit)
    if (axis === undefined) return
    const lid = room.parts[p.winter.supports[0]]
    // A cut or displaced lid no longer transmits tension across the box.
    if (lid.winter.type !== 'lid' || lid.loose || pending.some(job => job.lid === lid.index)) return
    const gift = room.parts[lid.winter.supports[0]]
    if (gift.shards ? gift.shards[16].loose : gift.loose) return

    const rng = createRng(hit.seed)
    if (!gift.shards) divide(gift, hit, rng, gift.cuts.length, true)
    const leaves = gift.shards
    // Both halves together give the true wall centre even on a rotated box
    // with an asymmetric tear. Near the crossing, pull towards the player.
    const normal = new Box3().copy(leaves[axis * 2].mesh.geometry.boundingBox)
      .union(leaves[axis * 2 + 1].mesh.geometry.boundingBox).getCenter(new Vector3()).sub(gift.center).setY(0)
    const reach = normal.length()
    normal.normalize()
    const along = (hit.point.x - gift.center.x) * normal.x + (hit.point.z - gift.center.z) * normal.z
    const reverse = (Math.abs(along) > .012 ? along : hit.nx * normal.x + hit.nz * normal.z) < 0
    const side = axis + (reverse ? 2 : 0), first = 2 * side
    if (leaves[first].loose && leaves[first + 1].loose) return
    if (reverse) normal.negate()
    const { x: nx, z: nz } = normal.addScaledVector(velocity.set(hit.nx, 0, hit.nz), .32).normalize()

    // Carry the severed length out with the stock. On the lower boxes the
    // strip across the top has its own body, separate from the two ends.
    if (p.winter.loft) roll(p.shards[axis], nx, nz, 1.45, .73, 4.6)
    else {
      roll(p.shards[reverse ? 0 : 1], nx, nz, 1.42, .49, 7.6)
      roll(p.shards[2], nx, nz, 1.16, .68, 3.4)
    }
    let broken = 0
    for (const i of [first, first + 1, first + 8, first + 9]) {
      const q = leaves[i]
      if (q.loose) continue
      kick(q, hit, rng, false)
      const paper = i >= 8, rate = paper ? 7.6 : 6.6
      roll(q, nx, nz, q.size.y * .5 * rate + (paper ? .29 : .12), paper ? .23 : .14, rate)
      broken++
    }
    loseSupport({ piece: gift.index, point: hit.point, seed: hit.seed, nx, nz, broken })
    room.refresh()
    // A previously weakened box can already have lost its last bearing.
    if (!lid.loose) pending.push({ lid: lid.index, side, nx, nz, reach, seed: hit.seed, remaining: .18 })
  }

  function step(dt) {
    for (let i = pending.length - 1; i >= 0; i--) {
      const job = pending[i], lid = room.parts[job.lid]
      // A strike, fire or loss of support can beat the stored recoil.
      if (!lid.loose && (job.remaining -= dt) > 0) continue
      pending.splice(i, 1)
      if (lid.loose) continue
      const { nx, nz, seed, reach } = job
      const load = { piece: lid.index, point: lid.center, seed, nx, nz, broken: 1 }
      kick(lid, load, createRng(seed), false)
      roll(lid, nx, nz, -1.18, .51 + reach * 6, -6)
      loseSupport(load)
      room.refresh()
    }
    if (!moving.length) return false
    for (let i = moving.length - 1; i >= 0; i--) {
      const fold = moving[i], body = chips.world.getRigidBody(fold.q.handle)
      if (fold.pull) { fold.launch(body, dt); fold.pull = false }
      if (!fold.step(body, dt)) {
        fold.moving = false
        moving.splice(i, 1)
      }
    }
    return true
  }

  return {
    after, release, step,
    get awake() { return !!(pending.length || moving.length) },
    snapshot: () => ({
      pending: pending.map(job => ({ ...job })),
      folds: Array.from(silk.values(), fold => ({ fold, state: fold.snapshot(), moving: fold.moving, pull: fold.pull, lost: fold.lost })),
    }),
    restore(saved) {
      pending.length = moving.length = 0
      for (const job of saved.pending) pending.push({ ...job })
      for (const fold of silk.values()) if (!saved.folds.some(s => s.fold === fold)) fold.remove()
      silk.clear()
      for (const { fold, state, moving: awake, pull, lost } of saved.folds) {
        silk.set(fold.q, fold)
        fold.moving = awake; fold.pull = pull; fold.lost = lost
        if (awake) moving.push(fold)
        fold.restore(chips.world.getRigidBody(fold.q.handle), state, !awake)
      }
    },
    status: () => pending.map(({ lid, side, remaining }) => ({ lid: room.parts[lid].winter.key, side, remaining })),
  }
}
