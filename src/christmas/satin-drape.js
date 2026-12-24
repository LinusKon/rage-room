import { DynamicDrawUsage, Vector3 } from 'three'
import { deck } from './boxboard.js'

const edge = new Vector3(), normal = new Vector3(), along = new Vector3(), offset = new Vector3()
const v = new Vector3(), spin = new Vector3(), centre = new Vector3(), shift = new Vector3()
const decks = new WeakMap()

// Solve just the two selvedges. The rest of the strip follows the moving
// frame of each cross-section, including the raised stitching and V cuts.
function frame(row) {
  const { a, b, prev, next } = row
  edge.subVectors(b, a)
  along.addVectors(next.a, next.b).sub(prev.a).sub(prev.b)
  normal.crossVectors(edge, along).normalize()
  along.crossVectors(normal, edge).normalize()
}

function bind(stock) {
  const pos = stock.attributes.position
  const rows = [], links = [], profile = new Float32Array(pos.count * 3)
  function tie(a, b, stiffness) { links.push({ a, b, length: a.distanceTo(b), stiffness }) }
  let start = 0
  for (const [n, columns] of stock.userData.strips) {
    const first = rows.length
    const curl = Math.sin(7.31 * first + 1.3)
    for (let j = 0; j < n; j++, start += columns) {
      const a = new Vector3().fromBufferAttribute(pos, start)
      const b = new Vector3().fromBufferAttribute(pos, start + columns - 1)
      const row = { start, columns, a, b, oldA: a.clone(), oldB: b.clone(), phase: j / (n - 1), curl }
      row.prev = j ? rows.at(-1) : row
      row.prev.next = row.next = row
      rows.push(row)
      tie(a, b, 1)
      if (j) {
        const prev = row.prev
        tie(prev.a, a, .98); tie(prev.b, b, .98)
        tie(prev.a, b, .42); tie(prev.b, a, .42)
        if (j > 1) {
          // A little memory along the grain, not a hinge at every row.
          tie(prev.prev.a, a, .064); tie(prev.prev.b, b, .064)
        }
      }
    }
    for (let j = first; j < rows.length; j++) {
      const row = rows[j]
      frame(row)
      // The pressed satin has a little curl once unstrapped. A few
      // stronger creases interrupt the grain; short rolled hems stay short.
      const reach = Math.min(row.a.distanceTo(row.prev.a), row.a.distanceTo(row.next.a))
      const phase = j * 1.26 + curl * 3
      row.bend = reach * (.24 * Math.sin(phase) + .42 * Math.sin(.7 * phase) ** 7)
      for (let i = row.start; i < row.start + columns; i++) {
        offset.fromBufferAttribute(pos, i).sub(row.a)
        profile[3*i] = offset.dot(edge) / edge.lengthSq()
        profile[3*i+1] = offset.dot(normal)
        profile[3*i+2] = offset.dot(along)
      }
    }
  }
  return { rows, links, profile }
}

// Rasterise the toy once, at about half a cloth link per sample. A blanket
// AABB would prop up both ends over empty space beside the cab and chimney.
function toyDeck(toy) {
  if (decks.has(toy)) return decks.get(toy)
  const { min, max } = toy.box, step = .009
  const cols = Math.ceil((max.x - min.x) / step) + 1, rows = Math.ceil((max.z - min.z) / step) + 1
  const heights = new Float32Array(cols * rows)
  const { index, attributes: { position } } = toy.mesh.geometry
  const a = new Vector3(), b = new Vector3(), c = new Vector3()
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i)).sub(min)
    b.fromBufferAttribute(position, index.getX(i + 1)).sub(min)
    c.fromBufferAttribute(position, index.getX(i + 2)).sub(min)
    const x0 = Math.ceil(Math.min(a.x, b.x, c.x) / step), x1 = Math.max(a.x, b.x, c.x) / step
    const z0 = Math.ceil(Math.min(a.z, b.z, c.z) / step), z1 = Math.max(a.z, b.z, c.z) / step
    b.sub(a); c.sub(a)
    const det = b.x * c.z - b.z * c.x
    if (Math.abs(det) < 1e-10) continue
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const dx = x * step - a.x, dz = z * step - a.z
      const u = (dx * c.z - dz * c.x) / det, v = (dz * b.x - dx * b.z) / det
      if (u >= 0 && v >= 0 && u + v <= 1) {
        const k = z * cols + x
        heights[k] = Math.max(heights[k], min.y + a.y + u * b.y + v * c.y)
      }
    }
  }
  const at = p => {
    const x = Math.round((p.x - min.x) / step), z = Math.round((p.z - min.z) / step)
    return x >= 0 && x < cols && z >= 0 && z < rows ? heights[z * cols + x] : 0
  }
  decks.set(toy, at)
  return at
}

// Test the *remaining* lid quadrants in the box's own frame. A loose
// length can slide off the cut, but cannot jump up through a shelf.
function bearing(lid, gift, toy) {
  const { w, d, yaw } = lid.mesh.geometry.userData.cover
  const c = Math.cos(yaw), s = Math.sin(yaw), top = lid.box.max.y, floor = gift.box.min.y
  const contents = toy && !toy.loose && toyDeck(toy)
  return (p, old) => {
    const dx = p.x - lid.center.x, dz = p.z - lid.center.z
    const x = dx * c - dz * s, z = dx * s + dz * c
    if (Math.abs(x) > w / 2 || Math.abs(z) > d / 2) return floor
    if (old.y >= top - .0001 && (lid.shards ? !lid.shards[(x > 0) + 2 * (z > 0)].loose : !lid.loose)) return top
    if (contents && !toy.loose) {
      const height = contents(p)
      if (height && old.y >= height - .001) return height
    }
    const bottomGone = gift.shards ? gift.shards[16].loose : gift.loose
    return bottomGone ? floor : floor + deck
  }
}

function integrate(p, old, gravity) {
  offset.subVectors(p, old)
  old.copy(p)
  p.addScaledVector(offset, .949)
  p.y -= gravity
}

// Equal and opposite corrections across each hinge. Only bend about
// the weft; longitudinal and diagonal links still carry the tension.
function buckle(row) {
  const { a, b, prev, next, bend } = row
  if (!bend) return
  frame(row)
  offset.addVectors(a, b).multiplyScalar(2).sub(prev.a).sub(prev.b).sub(next.a).sub(next.b)
  normal.multiplyScalar((bend - .25 * offset.dot(normal)) * .135)
  a.add(normal); b.add(normal)
  normal.multiplyScalar(.5)
  prev.a.sub(normal); prev.b.sub(normal); next.a.sub(normal); next.b.sub(normal)
}

function rest(p, old, surface) {
  // A turned-over 41 mm band puts its crown ~2 mm below its edges.
  const base = surface(p, old) + .0036
  if (p.y >= base) return
  p.y = base
  old.y = base
  old.x += (p.x - old.x) * .43
  old.z += (p.z - old.z) * .43
}

export function drape(q, lid, gift, toy) {
  // Prepared cuts are also Undo stock. Never write a crease into them.
  const stock = q.mesh.geometry, g = stock.clone()
  stock.dispose()
  q.mesh.geometry = g
  const { position } = g.attributes
  position.setUsage(DynamicDrawUsage)
  g.attributes.normal.setUsage(DynamicDrawUsage)
  const origin = stock.boundingBox.getCenter(new Vector3())
  const { rows, links, profile } = bind(stock), surface = bearing(lid, gift, toy)
  let age = 0, still = 0, settled

  function launch(body, dt) {
    body.linvel(v); body.angvel(spin); body.translation(centre)
    v.clampLength(0, 1.37); spin.clampLength(0, 5)
    // An edge-on strap needs a buckle seed even on a purely vertical
    // drop. The free end rolls outwards, with a bias across the weave.
    for (const row of rows) {
      const { a, b, oldA, oldB, phase, curl } = row
      const wave = Math.sin(row.start * .083 + q.index * 3.7)
      const u = (a.x + b.x) / 2 - lid.center.x, w = (a.z + b.z) / 2 - lid.center.z
      const speed = .12 + phase * .51 + wave * .32
      const scale = speed / Math.max(.054, Math.hypot(u, w))
      offset.addVectors(a, b).multiplyScalar(.5).sub(centre).cross(spin).negate().add(v)
      offset.x += (u + wave * w) * scale - .18 * curl
      offset.z += (w - wave * u) * scale + .23 * curl * (phase * 2 - 1)
      offset.y += .12 + wave * .25
      oldA.addScaledVector(offset, -dt); oldB.addScaledVector(offset, -dt)
      oldA.y += wave * .075 * dt; oldB.y -= wave * .075 * dt
    }
    // No rigid, U-shaped hull remains to prop up the fabric. Keep the
    // body's handle, mass and pose for the host, re-hits and rewind.
    body.collider(0).setCollisionGroups(0)
    body.setGravityScale(0, true)
    body.setLinvel(v.setScalar(0), true); body.setAngvel(v, true)
    age = still = 0; settled = undefined
  }

  function skin(body, restoring = false) {
    if (restoring) body.translation(centre)
    else {
      centre.setScalar(0)
      for (const row of rows) centre.add(row.a).add(row.b)
      centre.multiplyScalar(.5 / rows.length)
      body.setTranslation(centre, false)
      // Draw uses the engine's rounded translation, including on Undo.
      body.translation(centre)
    }
    shift.subVectors(origin, centre)
    for (const row of rows) {
      frame(row)
      for (let i = row.start; i < row.start + row.columns; i++) {
        offset.copy(row.a).addScaledVector(edge, profile[3*i]).addScaledVector(normal, profile[3*i+1])
          .addScaledVector(along, profile[3*i+2]).add(shift)
        position.setXYZ(i, offset.x, offset.y, offset.z)
      }
    }
    position.needsUpdate = true
    g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere()
    g.boundingBox.getSize(q.size)
  }

  function step(body, dt) {
    const gravity = 7.1 * dt * dt
    for (const row of rows) {
      integrate(row.a, row.oldA, gravity); integrate(row.b, row.oldB, gravity)
    }
    for (let pass = 0; pass < 6; pass++) {
      for (const row of rows) buckle(row)
      for (const { a, b, length, stiffness } of links) {
        offset.subVectors(b, a)
        const span = offset.length()
        if (!span) continue
        offset.multiplyScalar(.5 * stiffness * (1 - length / span))
        a.add(offset); b.sub(offset)
      }
      for (const row of rows) {
        rest(row.a, row.oldA, surface); rest(row.b, row.oldB, surface)
      }
    }
    let speed = 0
    for (const row of rows) speed = Math.max(speed, row.a.distanceToSquared(row.oldA), row.b.distanceToSquared(row.oldB))
    skin(body)
    age += dt
    still = speed < .00032 ** 2 ? still + 1 : 0
    if (still < 5 && age < 2) return true
    body.sleep()
    settled = snapshot()
    return false
  }

  function snapshot() {
    if (settled) return settled
    const at = new Float64Array(rows.length * 12)
    rows.forEach(({ a, b, oldA, oldB }, i) => {
      a.toArray(at, 12*i); b.toArray(at, 12*i+3); oldA.toArray(at, 12*i+6); oldB.toArray(at, 12*i+9)
    })
    return { at, age, still }
  }
  function restore(body, state, asleep) {
    const { at } = state
    rows.forEach(({ a, b, oldA, oldB }, i) => {
      a.fromArray(at, 12*i); b.fromArray(at, 12*i+3); oldA.fromArray(at, 12*i+6); oldB.fromArray(at, 12*i+9)
    })
    age = state.age; still = state.still; settled = asleep ? state : undefined
    skin(body, true)
  }
  return { q, launch, step, snapshot, restore,
    remove() { g.dispose(); q.mesh.geometry = stock; stock.boundingBox.getSize(q.size) },
    wake() { still = age = 0; settled = undefined },
  }
}
