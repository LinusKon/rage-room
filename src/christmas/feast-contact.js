import { Triangle, Vector3 } from 'three'
import { carve, cutter } from './feast-cut.js'
import { join } from './craft.js'
import { pastryKind, pastryProfile, settleLayers } from './pastry-contact.js'
import { distanceToSkin } from './loft-fracture-support.js'

// Bit 5 is a food bearing. The loose roast, vegetables and their crumbs
// can land in the tin or on the chopping board without mutually repelling
// the intersecting undersides of every thigh, leaf and sprig.
const bearing = 0x00220007, morsel = 0x00020021
const edible = type => type === 'roast' || type === 'produce' || type === 'carving'
export function feastGroups(type) {
  return edible(type) ? morsel : type === 'prepTop' || type === 'board' || type === 'roastingPan' || type === 'plate' ? bearing : 0x00020003
}

function meat(p) {
  const { key, type } = p.winter
  if (type === 'carving') return 'breast'
  if (key.startsWith('feast-spud')) return 'potato'
  if (key === 'feast-sauce') return 'relish'
  if (/^feast-(?:berries|herb|sprig|peel|bunch)/.test(key)) return 'garnish'
  return 'fruit'
}

const tri = new Triangle(), sample = new Vector3()
// Prefer a cut or the chef's existing pale cheek when the hook is close
// enough to catch it. Do not jump to the other side of the breast.
function lip(g, at) {
  const { position, outside, uv } = g.attributes, index = g.index.array
  let radius = .023 ** 2
  const anchor = at.clone()
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2]
    if (outside.getX(a) > 0 && (uv.getY(a) < .7 || uv.getY(a) > .96)) continue
    tri.setFromAttributeAndIndices(position, a, b, c).closestPointToPoint(at, sample)
    const d = sample.distanceToSquared(at)
    if (d < radius) { radius = d; anchor.copy(sample) }
  }
  return anchor
}

function nearest(cuts, at) {
  let best = Infinity, target
  for (const g of cuts) {
    const d = distanceToSkin(g, at, best, true)
    if (d < best) { best = d; target = g }
    if (!d) break
  }
  return target
}

// Follow the real seam back to a foot, not the original slot number. A
// transverse saw cut can leave only one half of a joint on the carcass.
const sockets = new WeakMap()
function socket(position, i) {
  const x = Math.round(position.getX(i) * 10000), y = Math.round(position.getY(i) * 10000), z = Math.round(position.getZ(i) * 10000)
  return (x * 65536 + y) * 65536 + z
}
function contacts(g) {
  if (sockets.has(g)) return sockets.get(g)
  const { position, outside } = g.attributes, keys = new Set()
  for (let i = 0; i < position.count; i++) {
    if (outside.getX(i) > 0) continue
    keys.add(socket(position, i))
  }
  sockets.set(g, keys)
  return keys
}
function stretch(p, target, strands, rng) {
  const tip = p.shards.find(q => q.mesh.geometry === target)
  const { position, outside } = target.attributes
  let base, best = []
  for (const q of p.shards) if (!q.loose) {
    const keys = contacts(q.mesh.geometry), common = []
    for (let i = 0; i < position.count; i++) if (outside.getX(i) <= 0 && keys.has(socket(position, i))) common.push(i)
    if (common.length > best.length) { base = q; best = common }
  }
  if (!base) return
  const seeds = []
  for (let i = 0; i < Math.min(12, best.length); i++) {
    const start = new Vector3().fromBufferAttribute(position, best[Math.floor(rng() * best.length)])
    const width = new Vector3(Math.cos(2.4 * i), 0, Math.sin(2.4 * i)).multiplyScalar(.00054 + .00085 * rng())
    seeds.push({ start, width, limit: .042 + .073 * rng() })
  }
  strands.attach({ tip, base, seeds })
}

function unsupported(p, fall) {
  const floating = [], rooted = new Set()
  function seat(g) { for (const key of contacts(g)) rooted.add(key) }
  for (const q of p.shards) if (!q.loose) {
    const g = q.mesh.geometry
    if (g.boundingBox.min.y <= p.box.min.y + .0035) seat(g)
    else floating.push(q)
  }
  let moved
  do {
    moved = false
    for (let i = floating.length - 1; i >= 0; i--) {
      const g = floating[i].mesh.geometry
      let linked = 0
      for (const key of contacts(g)) if (rooted.has(key) && ++linked >= 2) break
      if (linked < 2) continue
      seat(g); floating.splice(i, 1); moved = true
    }
  } while (moved && floating.length)
  for (const q of floating) fall(q)
}

function crumbs(p, hit) {
  const { tool, tissue } = hit, dry = p.winter.type !== 'produce' || tissue === 'potato'
  const count = tool === 'drill' ? 5 : tool === 'mallet' ? 22 : tool === 'pry' ? 4 : tool === 'saw' ? 11 : 6
  const scale = tool === 'drill' ? .39 : tool === 'mallet' ? 1.12 : tool === 'saw' ? .62 : .71
  hit.spill = { kind: dry ? 'crumb' : 'pulp', origin: hit.point, count, scale }
}

export function feastContact({ room, chips, divide, kick }, strands) {
  const neighbours = new Map()
  function register(p) {
    const seat = p.winter.supports[0]
    let items = neighbours.get(seat)
    if (!items) neighbours.set(seat, items = [])
    items.push(p)
  }
  const impulse = new Vector3(), lever = new Vector3(), spin = new Vector3(), center = new Vector3()
  function launch(q, hit, rng, action, parent) {
    const body = chips.world.getRigidBody(q.handle)
    const loose = q.loose
    kick(q, hit, rng, true, parent)
    body.worldCom(center)
    if (parent) impulse.crossVectors(parent.w, lever.subVectors(center, parent.center)).add(parent.v)
    else impulse.set(0, 0, 0)
    const lift = action === 'pry', hammer = action === 'mallet', saw = action === 'saw', bit = action === 'drill'
    const force = lift ? 1.52 : hammer ? 2.13 : saw ? 1.06 : bit ? .79 : .98
    const strength = force * Math.sqrt(q.motion?.kick ?? 1) / (1 + Math.sqrt(body.mass()))
    if (action === 'slice') {
      // The wider slice slips off the bar toward the open, forward lip.
      // The wafer in the kerf follows the chain instead.
      impulse.set(.61 * hit.nx, .11, .61 * hit.nz)
      spin.set(hit.nz * 3.1, .3, -hit.nx * 3.1)
    } else if (bit) {
      // The flutes carry a core back along the bore before dropping it.
      // A downward blow should not bury the plug in the next layer.
      impulse.addScaledVector(hit.inward, -1.28 * strength)
      impulse.y += .51
      spin.copy(hit.inward).multiplyScalar(14)
    } else if (action === 'carry') {
      spin.copy(parent.w)
    } else if (action === 'fall') {
      // Nothing struck the food when its support moved. Transfer the
      // vertical and tangential velocity at this actual point on the tray.
      if (parent) impulse.multiplyScalar(.65)
      spin.set(0, 0, 0)
    } else {
      lever.subVectors(center, hit.point)
      const spread = hammer ? 1.48 : .37
      spin.set(lever.x, 0, lever.z).clampLength(0, .03).multiplyScalar(spread / .03)
      if (saw && hit.kerf) spin.addScaledVector(hit.kerf, -.72)
      const pull = lift ? .88 : hammer ? -.7 : -.53
      spin.x += hit.nx * pull; spin.z += hit.nz * pull
      spin.y += lift ? 1.35 : hammer ? .62 : .57
      impulse.addScaledVector(spin, strength)
      spin.crossVectors(lever.negate(), spin).multiplyScalar(5.6 / Math.max(.014, q.size.length() * .35))
      spin.clampLength(0, 17)
    }
    body.setLinvel(impulse, true); body.setAngvel(spin, true)
    if (!loose) hit.broken++
  }
  function motion(q) {
    if (!q.loose || q.ash) return
    const body = chips.world.getRigidBody(q.handle)
    return { v: body.linvel(), w: body.angvel(), center: body.worldCom() }
  }
  function drop(p, q, parent, hit, rng) {
    if (!p.winter.key.startsWith('feast-') || !edible(p.winter.type) && p.winter.type !== 'knife' && p.winter.type !== 'roastingPan') return false
    launch(q, hit, rng, 'fall', parent.shards ? null : motion(parent))
    return true
  }
  function after(p, hit) {
    if (!p?.winter) return
    const pastry = pastryKind(p.winter)
    if (!pastry && !p.winter.key.startsWith('feast-')) return
    const { type } = p.winter
    if ((type === 'prepTop' || type === 'board') && p.shards) {
      for (const q of p.shards) chips.world.getRigidBody(q.handle).collider(0).setCollisionGroups(bearing)
    }
    if (edible(type) && hit.scoring) {
      hit.food = pastry ? 'cake' : type; hit.scatter = 0
      hit.tissue = p.shards?.[hit.shard]?.mesh.geometry.userData.tissue?.kind ?? pastry ?? (type === 'roast' ? 'breast' : meat(p))
      if (pastry) hit.bite = true
    }
  }
  function timber(p, hit, rng, source) {
    if (source.loose || !['saw', 'drill', 'pry'].includes(hit.tool)) return false
    // Same polygon cutter as upstairs, but on the exact glued stave under
    // the tip. The other staves can still carry the tray and the knife.
    const free = new Set(), notch = { mode: 'board', at: hit.localPoint, free, rng, toolContact: hit }
    if (!p.shards || p.shards.length < 72) divide(p, { ...hit, notch }, rng, 24, true)
    if (free.size) for (const q of p.shards) if (free.has(q.mesh.geometry)) launch(q, hit, rng, hit.tool)
    hit.effect = hit.tool === 'pry' ? hit.broken ? 'Timber split' : 'Edge chipped' :
      hit.tool === 'drill' ? hit.broken ? 'Drilled through' : 'Bore deepened' : hit.broken ? 'Timber split' : 'Kerf deepened'
    hit.scatter = hit.tool === 'drill' ? 3 : 6
    hit.chipSize = .48
    if (hit.broken) room.refresh()
    return true
  }
  function strike(p, hit, rng) {
    const { type, key } = p.winter
    const kind = pastryKind(p.winter)
    if (!kind && !key.startsWith('feast-')) return false
    const previous = p.shards?.[hit.shard], source = previous ?? p, { tool } = hit
    if (type === 'board' || type === 'prepTop') return timber(p, hit, rng, source)
    if (type === 'knife' || type === 'roastingPan') {
      const body = chips.world.getRigidBody(p.handle), pan = type === 'roastingPan'
      if (pan && tool !== 'pry' && tool !== 'mallet' && !p.loose) {
        hit.effect = 'Bracket bent'; hit.scatter = 1
        return true
      }
      launch(p, hit, rng, tool, motion(p))
      // Torque is about the grip or struck edge. A heavy tin slides with
      // much less lift than a hook underneath its handle.
      if (pan) {
        body.linvel(impulse); impulse.y *= tool === 'pry' ? .7 : .13
        body.setLinvel(impulse, true)
      }
      hit.effect = pan ? 'Roasting tin knocked loose' : 'Carving knife knocked loose'
      room.refresh(); return true
    }
    if (!edible(type)) return false
    if (key === 'feast-sauce') {
      // The finite helping is replaced in after(), just like a broken drink.
      // Never kick a rigid quarter of the jelly out of the bowl.
      hit.food = type; hit.tissue = 'relish'; hit.bite = true
      hit.broken = 1; hit.effect = 'Fruit crushed'
      return true
    }
    const bird = type === 'roast', at = hit.localPoint ?? hit.point
    const g = source.mesh.geometry, inherited = motion(source)
    const pastry = kind && pastryProfile(p, source, kind, tool)
    const portioned = pastry ? pastry.portioned : !previous && p.cuts &&
      (bird || meat(p) === 'garnish' || tool === 'mallet' || tool === 'cane' || tool === 'pry')
    const target = portioned ? nearest(p.cuts, at) : g
    const tissue = target.userData.tissue ?? pastry?.tissue ?? { kind: meat(p), floor: p.box.min.y }
    hit.food = pastry ? 'cake' : type; hit.tissue = tissue.kind
    const joint = tool === 'pry' && tissue.joint && !g.userData.morsel
    const trim = tissue.kind === 'garnish'
    const small = source.size.length() < .036 || source.weight < .003
    const exhausted = (p.shards?.length ?? 0) >= (bird ? 104 : 24)
    // The roast has real load-bearing bones. A sponge or cooked vegetable
    // has only the crumb between the cuts. Already detached servings are
    // also the damage record, including across undo and secondary strikes.
    const soft = !bird && !trim
    const crush = soft && (tool === 'mallet' || exhausted || !inherited && previous &&
      (tool === 'cane' || tool === 'pry' || p.shards.length >= (tool === 'drill' ? 3 : 2)))
    const free = new Set()
    function release(q) {
      if (free.has(q.mesh.geometry)) {
        const slice = tool === 'saw' && (!q.mesh.geometry.userData.morsel || q.size.lengthSq() > .085 ** 2)
        launch(q, hit, rng, slice ? 'slice' : tool, inherited)
      } else if (inherited) launch(q, hit, rng, 'carry', inherited)
    }
    function replace(slot, chunks) {
      if (inherited && portioned && free.size < chunks.length - 1) {
        // A bird hit after its tin falls is not thirteen separate falling
        // bodies. Keep the unbroken meat together with the old velocity.
        const stock = join(...chunks.filter(g => !free.has(g)))
        stock.userData.tissue = pastry ? tissue : { kind: tissue.kind, floor: tissue.floor }
        chunks = [stock, ...free]
      }
      const before = p.shards, start = before?.length ?? 1
      divide(p, { ...hit, shard: slot, winterCuts: chunks }, rng, chunks.length, true)
      if (p.shards === before) return
      for (let i = 0; i < chunks.length; i++) {
        const q = p.shards[i ? start + i - 1 : slot]
        if (!p.winter.loft) chips.world.getRigidBody(q.handle).collider(0).setCollisionGroups(morsel)
        release(q)
      }
    }
    if (trim || joint || small || exhausted || pastry?.lift) {
      free.add(target)
      if (portioned) {
        if (tool === 'mallet') for (const piece of p.cuts) free.add(piece)
        replace(0, p.cuts)
      } else launch(source, hit, rng, tool, inherited)
    } else {
      const anchor = tool === 'pry' ? lip(target, at) : at
      let scale = bird ? 1 : Math.min(1, .49 + source.size.length() * 2.5) *
        (tool === 'cane' ? 2.05 : tool === 'mallet' ? 1.32 : 1.24)
      if (tissue.bone && (tool === 'mallet' || tool === 'cane')) {
        // A glancing blow onto an already exposed shaft takes a shaving;
        // it cannot drive the same crater as a hit to the soft breast.
        let closest = Infinity
        for (const line of tissue.bone)
          closest = Math.min(closest, line.closestPointToPoint(anchor, true, sample).distanceTo(anchor))
        scale *= Math.max(.37, Math.min(1, closest / (tool === 'mallet' ? .047 : .024)))
      }
      const blade = cutter(hit, source.mesh, anchor, scale)
      const broad = !source.loose && (bird && tool === 'mallet' || (bird || pastry) && (tool === 'saw' || tool === 'drill'))
      function divideMeat(piece) {
        const cut = carve(piece, blade, piece.userData.tissue ?? tissue)
        if (!cut) return
        cut.chip.userData.morsel = true
        free.add(cut.chip)
        for (let i = 1; i < cut.stock.length; i++) free.add(cut.stock[i])
        return [...cut.stock, cut.chip]
      }
      if (portioned) {
        const chunks = []
        for (const piece of p.cuts) {
          const split = (piece === target || broad) && divideMeat(piece)
          if (split) {
            chunks.push(...split)
            if (soft && (crush || tool === 'cane')) free.add(split[0])
          } else {
            chunks.push(piece)
            if (soft && (crush || piece === target)) free.add(piece)
          }
        }
        if (free.size) replace(0, chunks)
      } else {
        const leaves = p.shards
        const split = divideMeat(g)
        if (split) {
          if (crush || soft && tool === 'cane' && source.size.length() < .16) free.add(split[0])
          replace(hit.shard ?? 0, split)
        }
        if (broad && leaves) for (const [slot, q] of leaves.entries()) {
          if (q.loose || q === previous) continue
          const more = divideMeat(q.mesh.geometry)
          if (more) replace(slot, more)
        }
      }
      if (!free.size) {
        // A loose berry or the last thin ligament can fit under the whole
        // face of the tool. Do not free a carcass on a grazing contact.
        if (soft || previous && source.size.length() < .088 || inherited) launch(source, hit, rng, tool, inherited)
        else hit.effect = 'Edge chipped'
      }
    }
    if (p.shards && !inherited) {
      const fall = q => launch(q, hit, rng, 'fall')
      if (crush) {
        for (const q of p.shards) if (!q.loose) launch(q, hit, rng, tool)
      } else if (bird) {
        if (joint) stretch(p, target, strands, rng)
        unsupported(p, fall)
      } else if (pastry?.layer || pastry?.pile) settleLayers(p, fall, pastry.pile)
      else if (key.startsWith('feast-berries')) {
        // The top berry can rest between two neighbours, not on one.
        const floor = p.box.min.y + .003
        let seats = 0
        for (const q of p.shards) if (!q.loose && q.mesh.geometry.boundingBox.min.y <= floor) seats++
        if (seats < 2) for (const q of p.shards) if (!q.loose && q.mesh.geometry.boundingBox.min.y > floor) fall(q)
      } else for (const q of p.shards) if (!q.loose && q.mesh.geometry.boundingBox.min.y > p.box.min.y + .0035) fall(q)
    }
    // This is real soft food, not the paper substrate used for scorches.
    // Even a graze at the lip must not stamp a grey paper tear on the cake.
    hit.bite = true
    if (hit.broken) {
      hit.effect = trim ? 'Garnish scattered' : joint ? 'Joint pulled apart' : tool === 'saw' ? 'Kerf deepened' :
        tool === 'drill' ? 'Bore deepened' : tissue.kind === 'stuffing' ? 'Stuffing scattered' :
          type === 'produce' ? 'Fruit crushed' : pastry ? 'Crumb torn apart' : tool === 'mallet' ? 'Carcass split' : 'Breast carved'
      if (!trim) crumbs(p, hit)
      if (!pastry && tool === 'mallet' && !inherited) {
        // A low hammer face can catch an adjacent trimming. The tall crown
        // cannot spray every potato out of the tin through 15 cm of air.
        const adjacent = neighbours.get(p.winter.supports[0])
        if (adjacent) for (const other of adjacent) {
          if (other === p || other.loose || other.box.distanceToPoint(hit.point) >= .066) continue
          if (distanceToSkin(other.mesh.geometry, hit.point, .066) < .066) launch(other, hit, rng, 'mallet')
        }
      }
      room.refresh()
    } else hit.effect ??= 'Debris moved'
    return true
  }
  return { register, strike, after, drop }
}
