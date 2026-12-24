import { BufferAttribute, BufferGeometry, Color, ShapeUtils, Vector2, Vector3 } from 'three'
import { crumbColour } from './pastry-contact.js'

// A finite convex tool, in the same baked metres as the turkey. The two
// sides of the chain are parallel; the drill has flutes round a pointed end.
// A blunt strike makes a tapered divot rather than cutting the far skin.
export function cutter(hit, mesh, at, scale = 1) {
  const { tool } = hit, saw = tool === 'saw', bit = tool === 'drill', pry = tool === 'pry', hammer = tool === 'mallet'
  const n = hit.localNormal.clone().normalize()
  const drive = hit.inward ? hit.inward.clone().transformDirection(mesh.matrix.clone().invert()) :
    hit.drive?.clone() ?? new Vector3(-hit.nx, -.7, -hit.nz).normalize().transformDirection(mesh.matrix.clone().invert())
  if (n.dot(drive) > 0) n.negate()
  const axis = saw || bit ? drive : n.negate().lerp(drive, pry ? .12 : .26).normalize()
  const u = (saw ? hit.localKerf.clone() : new Vector3(-hit.nz, 0, hit.nx)).projectOnPlane(axis)
  if (u.lengthSq() < 1e-5) u.set(0, 1, 0).projectOnPlane(axis)
  if (u.lengthSq() < 1e-5) u.set(1, 0, 0).projectOnPlane(axis)
  u.normalize()
  const kerf = mesh.geometry.userData.kerf
  const follow = kerf?.tool === tool && kerf.axis.dot(axis) > .985 &&
    Math.abs(kerf.v.dot(at) - kerf.v.dot(kerf.at)) < .004 &&
    Math.abs(kerf.u.dot(at) - kerf.u.dot(kerf.at)) < (bit ? .004 : .08)
  if (follow) {
    // Following the bottom of a slot must not rotate the blade onto its wall.
    axis.copy(kerf.axis); u.copy(kerf.u)
  }
  const v = new Vector3().crossVectors(axis, u), planes = []
  const soft = hit.food && hit.food !== 'roast'
  const length = saw ? hit.cut.radius : bit ? hit.cut.radius * (soft ? .69 : .52) :
    scale * (hammer ? .083 : pry ? .059 : .035)
  const width = saw ? follow ? kerf.width - .0001 : soft ? .0075 : .0056 : bit ? length : scale * (hammer ? .071 : pry ? .023 : .013)
  const depth = saw ? soft ? .14 : .074 : bit ? soft ? .077 : .041 : scale * (hammer ? .068 : pry ? .033 : .015)
  // The rear of a running tool remains at its entry, clear of the open
  // tunnel. Advancing that plane with the point would re-cap the bore.
  const back = (saw || bit) ? follow ? Math.max(.018, at.dot(axis) - kerf.entry) : .028 : depth * .6
  function plane(normal, h) {
    const d = h / normal.length()
    normal.normalize()
    planes.push({ normal, offset: at.dot(normal) + d })
  }
  plane(axis.clone(), depth)
  plane(axis.clone().negate(), back)
  if (saw) {
    for (const side of [-1, 1]) {
      plane(v.clone().multiplyScalar(side), width)
      plane(u.clone().multiplyScalar(side), length)
    }
  } else {
    const sides = bit ? 12 : hammer ? 9 : 8
    if (!bit) for (const s of [-1, 1]) {
      plane(u.clone().multiplyScalar(s), length)
      plane(v.clone().multiplyScalar(s), width)
    }
    for (let i = 0; i < sides; i++) {
      const a = Math.PI * 2 * i / sides
      const radius = bit ? 1 : 1 + .087 * Math.sin(i * 8 + hit.seed)
      const edge = u.clone().multiplyScalar(Math.cos(a) / length).addScaledVector(v, Math.sin(a) / width)
      plane(edge.addScaledVector(axis, bit ? 0 : (pry ? .41 : .74) / depth), radius)
    }
    if (bit) for (const s of [-1, 1]) for (const t of [-1, 1])
      plane(axis.clone().addScaledVector(u, s * .52).addScaledVector(v, t * .52), depth + .0004)
  }
  return { planes, at, axis, u, v, width, depth, length, tool, entry: at.dot(axis) - back }
}

function possible({ min, max }, planes) {
  for (const { normal: n, offset } of planes) {
    if (n.x * (n.x > 0 ? min : max).x + n.y * (n.y > 0 ? min : max).y +
      n.z * (n.z > 0 ? min : max).z >= offset) return false
  }
  return true
}

// Join the two copies of a ring seam by position, not by UV index or
// winding. The authored skin and fibre caps can run in opposite directions.
function seal(edges, xyz, normal, faces) {
  const sites = new Map(), links = new Map()
  function weld(i) {
    const p = xyz[i], key = `${Math.round(p.x * 1e6)},${Math.round(p.y * 1e6)},${Math.round(p.z * 1e6)}`
    if (sites.has(key)) return sites.get(key)
    sites.set(key, i); links.set(i, [])
    return i
  }
  for (let i = 0; i < edges.length; i += 2) {
    const a = weld(edges[i]), b = weld(edges[i + 1])
    if (a !== b) { links.get(a).push(b); links.get(b).push(a) }
  }
  const u = new Vector3().set(Math.abs(normal.x) < .8 ? 1 : 0, Math.abs(normal.x) < .8 ? 0 : 1, 0)
    .projectOnPlane(normal).normalize(), v = new Vector3().crossVectors(normal, u)
  const rings = []
  for (const [start, adj] of links) {
    if (!adj.length) continue
    const loop = [], ids = []
    let a = start
    do {
      const b = links.get(a).pop()
      if (b === undefined) break
      const back = links.get(b)
      back.splice(back.indexOf(a), 1)
      loop.push(new Vector2(xyz[a].dot(u), xyz[a].dot(v)))
      ids.push(a); a = b
    } while (a !== start)
    if (a !== start || ids.length < 3) continue
    rings.push({ loop, ids, area: Math.abs(ShapeUtils.area(loop)), holes: [] })
  }
  // A section through an earlier bore has nested loops. Triangulating
  // the inner loop as another solid would refill the previous tool path.
  function contains(loop, p) {
    let inside = false
    for (let j = loop.length - 1, i = 0; i < loop.length; j = i++) {
      const a = loop[j], b = loop[i]
      if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + (b.x - a.x) * (p.y - a.y) / (b.y - a.y)) inside = !inside
    }
    return inside
  }
  rings.sort((a, b) => b.area - a.area)
  for (let i = 0; i < rings.length; i++) {
    const ring = rings[i]
    // Shoulders and the folded wing intersect the silhouette of the
    // breast. A single vertex inside it does not make them a hole.
    for (let j = i - 1; j >= 0; j--) if (ring.loop.every(p => contains(rings[j].loop, p))) {
      ring.hole = !rings[j].hole
      if (ring.hole) rings[j].holes.push(ring)
      break
    }
  }
  for (const { loop, ids, holes, hole } of rings) if (!hole) {
    for (const inner of holes) for (const id of inner.ids) ids.push(id)
    for (const [i, j, k] of ShapeUtils.triangulateShape(loop, holes.map(h => h.loop)))
      faces.push([ids[i], ids[j], ids[k], normal])
  }
}

// Keep the outside scraps of each half-space, but only the final inside
// caps. Their reverse is the actual new lining of the wound. In particular
// there is no full-width backing disc left across a through-hole.
function clip(g, planes, trim) {
  const { position } = g.attributes, index = g.index.array
  const xyz = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i))
  const blends = [], rest = [], outside = new Set()
  let inside = []
  for (let i = 0; i < index.length; i += 3) inside.push([index[i], index[i + 1], index[i + 2]])
  function section({ normal, offset }, saving) {
    const next = [], rim = [], seams = new Map(), n = xyz.length
    const d = new Float64Array(n)
    for (const f of inside) {
      let mask = 0
      for (let i = 0; i < 3; i++) {
        const id = f[i]
        if (!d[id]) d[id] = xyz[id].dot(normal) - offset || -1e-12
        if (d[id] > 0) mask |= 1 << i
      }
      if (!mask) { next.push(f); continue }
      if (mask === 7) { if (saving && !f[3]) rest.push(f); continue }
      // A cutter plane is infinite. Restore unsplit triangles when a
      // later plane excludes them, rather than refining the entire bird
      // along every extension of every new drill flute.
      const original = f[4] ?? f
      if (saving && !f[3]) outside.add(original)
      const a = [], b = []
      for (let i = 0; i < 3; i++) {
        const x = f[i], y = f[(i + 1) % 3]
        if (d[x] > 0) b.push(x); else a.push(x)
        if ((d[x] > 0) === (d[y] > 0)) continue
        const key = x < y ? x * n + y : y * n + x
        let id = seams.get(key)
        if (id === undefined) {
          const t = d[x] / (d[x] - d[y])
          id = xyz.length
          xyz.push(xyz[x].clone().lerp(xyz[y], t)); blends.push({ x, y, t, internal: !!f[3] })
          seams.set(key, id)
        }
        rim.push(id); a.push(id); b.push(id)
      }
      for (let i = 2; i < a.length; i++) next.push([a[0], a[i - 1], a[i], f[3], original])
      if (saving && !f[3]) for (let i = 2; i < b.length; i++) rest.push([b[0], b[i - 1], b[i], undefined, original])
    }
    if (!next.length) return
    if (rim.length) seal(rim, xyz, normal, next)
    inside = next
    return true
  }
  for (const plane of planes) if (!section(plane, true)) return
  if (!rest.length || !inside.some(f => f[3]) || !inside.some(f => !f[3])) return
  for (const f of inside) outside.delete(f[4])
  let kept = 0
  for (const f of rest) if (!outside.has(f[4])) rest[kept++] = f
  rest.length = kept
  for (const f of outside) rest.push(f)
  let normal, back
  for (const f of inside) if (f[3]) {
    if (normal !== f[3]) { normal = f[3]; back = normal.clone().negate() }
    rest.push([f[0], f[2], f[1], back])
  }
  if (trim && !section(trim, false)) return
  return { rest, inside, xyz, blends }
}

const sample = new Vector3(), closest = new Vector3(), tint = new Color()
function muscle(p, tissue, skin) {
  const { bone, kind } = tissue
  if (bone) {
    let distance = Infinity
    for (const line of bone) {
      line.closestPointToPoint(p, true, closest)
      distance = Math.min(distance, closest.distanceToSquared(p))
    }
    const r = kind === 'breast' ? .008 : .006
    if (distance < r * r * 1.45) return distance < r * r * .26 ? 0xae6646 : distance < r * r ? 0xfff4db : 0xedb68a
  }
  const fleck = Math.sin(p.x * 675 + p.z * 336) + Math.cos(p.y * 504 - p.z * 238)
  if (tissue.pastry) return crumbColour(p, tissue, fleck)
  if (kind === 'stuffing') return fleck < -.99 ? 0x84301b : fleck > 1.3 ? 0x879545 : fleck < 0 ? 0xc27a38 : 0xf2b860
  if (kind === 'fruit') return fleck < -.9 ? 0xffce76 : 0xff9421
  if (kind === 'relish') return fleck > .4 ? 0xd0112f : 0x8d1321
  if (kind === 'potato') return skin ? 0xec983d : 0xffefbe
  if (skin) return 0xf7b266
  if (kind === 'leg' || kind === 'wing') return fleck > .25 ? 0xecad84 : 0xcf8566
  return fleck < -.75 ? 0xeccbb9 : fleck > .92 ? 0xfff4e3 : 0xffebde
}

// Build only referenced vertices. A property seam is always duplicated,
// but its position is shared exactly, including the dent at the lip.
function model(source, cut, faces, tissue, tool, loose) {
  const { xyz, blends } = cut, old = source.attributes, first = old.position.count
  const colors = [], normals = [], positions = [], uv = [], outside = [], ids = []
  const map = new Map(), mixes = []
  function read(id) {
    const k = id - first
    if (k < 0) return [old.normal.getX(id), old.normal.getY(id), old.normal.getZ(id), old.uv.getX(id), old.uv.getY(id),
      old.color.getX(id), old.color.getY(id), old.color.getZ(id), old.outside.getX(id)]
    if (!mixes[k]) {
      const { x, y, t } = blends[k], a = read(x), b = read(y)
      mixes[k] = a.map((value, i) => value + t * (b[i] - value))
    }
    return mixes[k]
  }
  function emit(p, n, skin) {
    const i = outside.length
    tint.setHex(muscle(p, tissue, skin))
    positions.push(p.x, p.y, p.z); normals.push(n.x, n.y, n.z); colors.push(tint.r, tint.g, tint.b)
    const h = p.y - tissue.floor
    if (tissue.kind === 'pudding') uv.push(p.x * 1.64 + p.z * 1.23, h > .138 ? .875 : .038 + h * 4.7)
    else if (tissue.pastry) uv.push(p.x * 4.6 + p.z * 3.2, h * 4.6 + p.z * 1.7)
    else uv.push(p.x * 3.6 + p.z * 2.3, .72 + h * .9266)
    outside.push(-3)
    return i
  }
  function vertex(id, n) {
    if (map.has(id)) return map.get(id)
    const i = outside.length, p = xyz[id]
    if (n) emit(p, n, !blends[id - first]?.internal && read(id)[8] > .9)
    else if (id < first) {
      positions.push(p.x, p.y, p.z); normals.push(old.normal.getX(id), old.normal.getY(id), old.normal.getZ(id))
      uv.push(old.uv.getX(id), old.uv.getY(id)); outside.push(old.outside.getX(id))
      colors.push(old.color.getX(id), old.color.getY(id), old.color.getZ(id))
    } else {
      const a = read(id)
      positions.push(p.x, p.y, p.z); normals.push(a[0], a[1], a[2]); uv.push(a[3], a[4])
      colors.push(a[5], a[6], a[7]); outside.push(a[8])
    }
    map.set(id, i)
    return i
  }
  let normal
  const center = new Vector3()
  for (const [a, b, c, n] of faces) {
    if (n !== normal) { normal = n; map.clear() }
    const i = vertex(a, n), j = vertex(b, n), k = vertex(c, n)
    if (n && xyz[a].distanceToSquared(xyz[c]) + xyz[b].distanceToSquared(xyz[c]) > .00013) {
      center.copy(xyz[a]).add(xyz[b]).add(xyz[c]).multiplyScalar(1 / 3)
      const h = emit(center, n, false)
      ids.push(i, j, h, j, k, h, k, i, h)
    } else ids.push(i, j, k)
  }
  const g = new BufferGeometry()
  function attribute(name, values, n) { g.setAttribute(name, new BufferAttribute(new Float32Array(values), n)) }
  attribute('position', positions, 3); attribute('normal', normals, 3); attribute('uv', uv, 2)
  attribute('color', colors, 3); attribute('outside', outside, 1)
  g.setAttribute('partId', new BufferAttribute(new Uint16Array(outside.length).fill(old.partId.getX(0)), 1))
  g.setIndex(ids)
  g.userData.tissue = tissue
  if (!loose && (tool.tool === 'saw' || tool.tool === 'drill')) {
    const { axis, u, v, width, at, entry } = tool
    g.userData.kerf = { tool: tool.tool, axis, u, v, width, at, entry }
  }
  if (tool.tool === 'mallet') {
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) {
      sample.fromBufferAttribute(pos, i).sub(tool.at)
      const amount = Math.max(0, 1 - sample.lengthSq() / (2.55 * tool.length ** 2))
      if (!amount) continue
      const shift = amount * amount * (loose ? .41 : .28) * tool.depth
      sample.fromBufferAttribute(pos, i).addScaledVector(tool.axis, shift)
      pos.setXYZ(i, sample.x, Math.max(tissue.floor, sample.y), sample.z)
    }
    g.computeVertexNormals()
  }
  g.computeBoundingBox()
  return g
}

// On a complete traversal the two banks no longer share material. During
// a partial cut the uncut ligament, even underneath the bar, keeps them one.
function banks(rest, xyz, tool) {
  const left = [], right = [], mid = tool.v.dot(tool.at)
  for (const f of rest) {
    const a = tool.v.dot(xyz[f[0]]) - mid, b = tool.v.dot(xyz[f[1]]) - mid, c = tool.v.dot(xyz[f[2]]) - mid
    if (Math.min(a, b, c) < -1e-7 && Math.max(a, b, c) > 1e-7) return [rest]
    if (a + b + c < 0) left.push(f); else right.push(f)
  }
  return left.length && right.length ? [left, right] : [rest]
}

// A stationary bit reuses the unbored skin. Recutting nearly coincident
// facets at every pressure tick leaves pinholes or a film across the exit.
// Only the new length of core comes off this time. Moving the bit, cutting
// across a previous hole or undoing to a different bank changes the blank.
const bores = new WeakMap()
export function carve(g, tool, tissue) {
  if (!g.boundingBox) g.computeBoundingBox()
  if (!possible(g.boundingBox, tool.planes)) return
  const bore = tool.tool === 'drill' && bores.get(g)
  const advance = bore && sample.subVectors(tool.at, bore.at).dot(tool.axis)
  const repeat = advance > .002 && sample.addScaledVector(tool.axis, -advance).lengthSq() < 1e-10 &&
    bore.axis.dot(tool.axis) > .99999 && Math.abs(tool.entry - bore.entry) < .00001
  const source = repeat ? bore.g : g
  const trim = repeat && { normal: tool.axis.clone().negate(), offset: -tool.axis.dot(tool.at) }
  const cut = clip(source, tool.planes, trim)
  if (!cut) return
  const pieces = tool.tool === 'saw' ? banks(cut.rest, cut.xyz, tool) : [cut.rest]
  const stock = pieces.map(faces => model(source, cut, faces, tissue, tool, false))
  const chip = model(source, cut, cut.inside, tissue, tool, true)
  if (tool.tool === 'drill') bores.set(stock[0], { g: source, at: tool.at, axis: tool.axis, entry: tool.entry })
  if (chip.boundingBox.getSize(sample).lengthSq() < .000009) return
  if (stock.length > 1) stock.sort((a, b) => b.index.count - a.index.count)
  return { stock, chip }
}
