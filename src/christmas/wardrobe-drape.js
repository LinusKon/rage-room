import { Triangle, Vector3 } from 'three'

// Solve the lining, not every stitch. The two faces of the coat, its sleeves,
// lapels and buttons are offsets from the same moving piece of cloth.
const columns = 6, rows = 14, stride = columns + 1, width = .68
const delta = new Vector3(), across = new Vector3(), down = new Vector3(), point = new Vector3()
const zero = new Vector3(), centre = new Vector3(), shift = new Vector3()

function bind(g, floor) {
  const { yaw, x, z, bottom } = g.userData.garment, c = Math.cos(yaw), s = Math.sin(yaw)
  const knots = [], links = [], top = floor + 2.019, length = 2.035 - bottom
  function sew(a, b, stiffness) { links.push({ a, b, rest:a.pos.distanceTo(b.pos), stiffness }) }
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
    const u = width * (i / columns - .5), k = knots.length
    const pos = new Vector3(x + c*u, top - length*j/rows, z - s*u)
    const knot = { pos, old:pos.clone(), rest:pos.clone(), normal:new Vector3(),
      left:i ? k-1 : k, right:i < columns ? k+1 : k, up:j ? k-stride : k, down:j < rows ? k+stride : k,
      pinned:!j || j === 1 && i > 0 && i < columns, u, drop:j/rows }
    knots.push(knot)
    if (i) sew(knot, knots[k-1], .98)
    if (i > 1) sew(knot, knots[k-2], .075)
    if (j) {
      sew(knot, knots[k-stride], .998)
      if (i) sew(knot, knots[k-stride-1], .46)
      if (i < columns) sew(knot, knots[k-stride+1], .46)
      if (j > 1) sew(knot, knots[k-2*stride], .058)
    }
  }
  const rest = g.attributes.fibreRest, weights = new Float32Array(6*rest.count)
  for (let i = 0; i < rest.count; i++) {
    const dx = rest.getX(i)-x, dz = rest.getZ(i)-z
    const u = columns*(.5 + (c*dx-s*dz)/width), v = rows*(top-rest.getY(i))/length
    const a = Math.floor(u), b = Math.floor(v), fx = u-a, fy = v-b, k = 6*i
    weights[k] = a+b*stride
    weights[k+1] = (1-fx)*(1-fy); weights[k+2] = fx*(1-fy)
    weights[k+3] = (1-fx)*fy; weights[k+4] = fx*fy
    weights[k+5] = s*dx+c*dz
  }
  return { knots, links, weights }
}

// A motor only opens the yarn along its actual pass. Work in the garment's
// paint coordinates, never through both faces of a folded coat at once.
function cut(rest, indices, hit) {
  const face = new Triangle(), at = hit.localPoint, saw = hit.tool === 'saw'
  const run = saw ? hit.localKerf : null, radius = saw ? .015 : .011
  const open = indices.slice()
  let kept = 0
  for (let i = 0; i < indices.length; i += 3) {
    face.setFromAttributeAndIndices(rest, indices[i], indices[i+1], indices[i+2])
    face.closestPointToPoint(at, point)
    delta.subVectors(point, at)
    if (run && delta.lengthSq() < .14**2) {
      const t = Math.max(-.108, Math.min(.108, delta.dot(run)))
      point.copy(at).addScaledVector(run, t)
      face.closestPointToPoint(point, delta).sub(point)
    }
    if (delta.lengthSq() < radius*radius) continue
    open[kept++] = indices[i]; open[kept++] = indices[i+1]; open[kept++] = indices[i+2]
  }
  return open.subarray(0, kept)
}

function blend(knot, weight, depth) {
  point.addScaledVector(knot.pos, weight).addScaledVector(knot.normal, weight*depth)
}

export function wardrobeDrape(p, floor, boxes) {
  const g = p.mesh.geometry, { position, normal, fibreRest } = g.attributes
  const { knots, links, weights } = bind(g, floor)
  const normals = normal.array.slice(), original = g.index.array.slice()
  let indices = original, age = 0, quiet = 0, pulls = 0, settled

  function use(next) {
    if (indices === next) return
    indices = next
    g.index.array.set(next); g.index.array.fill(0, next.length)
    g.index.needsUpdate = true
    g.setDrawRange(0, next.length)
  }

  function wake() { age = quiet = 0; settled = undefined }

  function drop(body) {
    // Retain the game's active part, pose, shadow and Rapier undo handle, but
    // never leave a torso-sized rigid collider behind a pile of fabric.
    body.collider(0).setCollisionGroups(0)
    body.setGravityScale(0, true)
    body.setLinvel(zero, true); body.setAngvel(zero, true)
    for (const k of knots) {
      // As the shoulders slip, the hem rolls out first. A perfectly vertical
      // release still buckles rather than balancing on the edge of the skirt.
      k.old.z -= (.23 + .45*k.drop + .31*Math.sin(10*k.drop + 4*k.u))/60
      k.old.x -= (.16*Math.cos(7*k.drop + p.index) - .39*k.u)/60
    }
    wake()
  }

  function strike(hit) {
    const pry = hit.tool === 'pry', saw = hit.tool === 'saw', drill = hit.tool === 'drill'
    if (saw || drill) use(cut(fibreRest, indices, hit))
    const speed = pry ? -3.7 : hit.tool === 'mallet' ? 5.7 : drill ? 1.6 : saw ? 2.8 : 4.4
    for (const k of knots) {
      const r2 = k.rest.distanceToSquared(hit.localPoint ?? hit.point)
      const local = Math.exp(-r2/(drill ? .024 : .064))
      const pull = (.19*k.drop + local) * speed / 60
      k.old.x += hit.nx*pull; k.old.z += hit.nz*pull
      k.old.y -= (.28*k.drop + (pry ? 1.4 : .52)*local)/60
    }
    wake()
    pulls++
    return pry || saw || hit.tool === 'mallet' || pulls >= 2
  }

  function skin(body, restoring) {
    shift.setScalar(0)
    if (p.loose) {
      if (!restoring) {
        centre.setScalar(0)
        for (const k of knots) centre.add(k.pos)
        body.setTranslation(centre.multiplyScalar(1/knots.length), false)
      }
      body.translation(centre)
      shift.subVectors(p.center, centre)
    }
    for (const k of knots) {
      across.subVectors(knots[k.right].pos, knots[k.left].pos)
      down.subVectors(knots[k.down].pos, knots[k.up].pos)
      k.normal.crossVectors(down, across).normalize()
      // Crush the air out of a folded layer, not the embroidery on its face.
      if (p.loose) k.normal.multiplyScalar(Math.min(1, .15 + 3.5*(k.pos.y-bearing(k))))
    }
    for (let i = 0, j = 0; i < position.count; i++, j += 6) {
      const a = weights[j], depth = weights[j+5]
      point.setScalar(0)
      blend(knots[a], weights[j+1], depth); blend(knots[a+1], weights[j+2], depth)
      blend(knots[a+stride], weights[j+3], depth); blend(knots[a+stride+1], weights[j+4], depth)
      position.setXYZ(i, point.x+shift.x, Math.max(floor+.004, point.y)+shift.y, Math.max(-6.189, point.z)+shift.z)
    }
    position.needsUpdate = true
    g.computeVertexNormals(); g.computeBoundingBox(); g.boundingBox.getBoundingSphere(g.boundingSphere)
    g.boundingBox.getSize(p.size)
  }

  function bearing({ pos, old }) {
    let base = floor
    for (const q of boxes) {
      if (q.loose) continue
      const { min, max } = q.box
      if (old.y < max.y-.002 || pos.x < min.x || pos.x > max.x || pos.z < min.z || pos.z > max.z) continue
      if (q.winter.type === 'paper' && (pos.x-q.center.x)**2+(pos.z-q.center.z)**2 > .184**2) continue
      base = Math.max(base, max.y)
    }
    return base
  }

  function rest(k) {
    const { pos, old } = k
    pos.z = Math.max(-6.134, pos.z)
    const base = bearing(k)
    if (pos.y >= base+.034) return
    pos.y = old.y = base+.034
    old.x += .38*(pos.x-old.x); old.z += .38*(pos.z-old.z)
  }

  function step(body, dt) {
    const loose = p.loose, damping = loose ? age < .78 ? .986 : .938 : .975
    for (const k of knots) {
      if (k.pinned && !loose) { k.old.copy(k.pos); continue }
      delta.subVectors(k.pos, k.old); k.old.copy(k.pos)
      k.pos.addScaledVector(delta, damping)
      k.pos.y -= 9.2*dt*dt
      if (!loose) k.pos.lerp(k.rest, .002)
    }
    for (let pass = 0; pass < 5; pass++) {
      for (const { a, b, rest, stiffness } of links) {
        delta.subVectors(b.pos, a.pos)
        const length = delta.length()
        if (!length) continue
        delta.multiplyScalar(.5*stiffness*(1-rest/length))
        a.pos.add(delta); b.pos.sub(delta)
      }
      for (const k of knots) {
        if (k.pinned && !loose) k.pos.copy(k.rest)
        else rest(k)
      }
    }
    let speed = 0
    for (const k of knots) speed = Math.max(speed, k.pos.distanceToSquared(k.old))
    age += dt
    quiet = speed < .00066**2 ? quiet+1 : 0
    skin(body, false)
    if (quiet < 8 && age < (loose ? 3.4 : 4.6)) return true
    if (loose) body.sleep()
    settled = snapshot()
    return false
  }

  function snapshot() {
    if (settled) return settled
    const at = new Float64Array(knots.length*6)
    knots.forEach(({ pos, old }, i) => { pos.toArray(at, 6*i); old.toArray(at, 6*i+3) })
    return { at, indices, age, pulls, quiet }
  }
  function restore(body, state, awake) {
    use(state.indices)
    knots.forEach(({ pos, old }, i) => { pos.fromArray(state.at, 6*i); old.fromArray(state.at, 6*i+3) })
    age = state.age; pulls = state.pulls; quiet = state.quiet; settled = awake ? undefined : state
    skin(body, true)
  }
  function remove() {
    use(original)
    position.array.set(fibreRest.array); normal.array.set(normals)
    position.needsUpdate = normal.needsUpdate = true
    g.boundingBox.copy(p.box); g.computeBoundingSphere(); p.box.getSize(p.size)
  }
  function status() {
    return { key:p.winter.key, loose:p.loose, age, pulls, torn:(original.length-indices.length)/3,
      shoulder:knots[columns/2].pos.toArray(), waist:knots[rows/2*stride+columns/2].pos.toArray(),
      hem:knots.at(-1-columns/2).pos.toArray() }
  }
  return { p, strike, drop, step, wake, remove, snapshot, restore, status }
}
