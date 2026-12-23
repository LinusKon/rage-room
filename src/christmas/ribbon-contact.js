import { Box3, Vector3 } from 'three'
import { createRng } from '../util/rng.js'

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

  // Match the velocity at the foot of the fold, not a second tool blow.
  // Positive spin opens a vertical cheek; negative spin lifts the near rim.
  function roll(q, nx, nz, speed, up, rate) {
    const b = chips.world.getRigidBody(q.handle)
    b.setLinvel(velocity.set(nx * speed, up, nz * speed), true)
    b.setAngvel(spin.set(nz * rate, 0, -nx * rate), true)
  }

  function after(p, hit) {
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
  }

  return {
    after, step,
    snapshot: () => pending.map(job => ({ ...job })),
    restore(saved) {
      pending.length = 0
      for (const job of saved) pending.push({ ...job })
    },
    status: () => pending.map(({ lid, side, remaining }) => ({ lid: room.parts[lid].winter.key, side, remaining })),
  }
}
