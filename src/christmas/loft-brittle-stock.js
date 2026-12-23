import { BufferAttribute, BufferGeometry, Vector2, Vector3 } from 'three'

// craft.join concatenates indexed primitives. A cap has its own vertices
// (flat normal and planar UV), even where it meets a smooth turned surface.
export function stock(geometry) {
  const { position, normal, color, uv, outside } = geometry.attributes
  const indices = geometry.index.array, cache = []
  function at(i) {
    return cache[i] ??= {
      p: new Vector3().fromBufferAttribute(position, i),
      n: new Vector3().fromBufferAttribute(normal, i),
      c: new Vector3().fromBufferAttribute(color, i),
      uv: new Vector2().fromBufferAttribute(uv, i), outside: outside.getX(i),
    }
  }
  function copy(piece, start, end) {
    for (let i = start; i < end; i += 3) piece.tri(at(indices[i]), at(indices[i+1]), at(indices[i+2]))
  }
  const groups = []
  let start = 0, high = -1
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i+1], c = indices[i+2]
    if (i && Math.min(a,b,c) > high) {
      groups.push({ start, end:i, last:high })
      start = i
    }
    high = Math.max(high,a,b,c)
  }
  groups.push({ start, end:indices.length, last:high })
  return { at, copy, groups, indices }
}

export function blend(a,b,t) {
  return { p:a.p.clone().lerp(b.p,t), n:a.n.clone().lerp(b.n,t).normalize(),
    c:a.c.clone().lerp(b.c,t), uv:a.uv.clone().lerp(b.uv,t), outside:a.outside }
}

// Share vertices within smooth patches. A new cross section needs a hard
// normal at the arris, not an averaged copy of the glaze or the printed foil.
export function fragment() {
  const map = new Map(), vertices = [], indices = []
  function index(v) {
    let i = map.get(v)
    if (i === undefined) {
      i = vertices.length
      vertices.push(v)
      map.set(v,i)
    }
    return i
  }
  function tri(a,b,c) { indices.push(index(a),index(b),index(c)) }
  function quad(a,b,c,d) { tri(a,b,d); tri(d,b,c) }
  function finish() {
    const g = new BufferGeometry(), count = vertices.length
    const p = new Float32Array(3*count), n = new Float32Array(3*count), c = new Float32Array(3*count)
    const uv = new Float32Array(2*count), outside = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const v = vertices[i]
      v.p.toArray(p,i*3); v.n.toArray(n,i*3); v.c.toArray(c,i*3)
      v.uv.toArray(uv,i*2); outside[i] = v.outside
    }
    g.setIndex(indices)
    for (const [name,values] of Object.entries({ position:p, normal:n, color:c, uv, outside }))
      g.setAttribute(name,new BufferAttribute(values,values.length/count))
    return g
  }
  function distance(p) {
    let best = Infinity
    for (const v of vertices) best = Math.min(best,v.p.distanceToSquared(p))
    return best
  }
  return { tri, quad, finish, distance }
}

export function section(piece, colour, a,b,c,d) {
  const n = new Vector3().subVectors(b.p,a.p).cross(new Vector3().subVectors((d ?? c).p,a.p)).normalize()
  const fresh = v => ({ p:v.p, n, c:colour, uv:v.uv, outside:colour.bisque ? -1 : 0 })
  if (d) piece.quad(fresh(a),fresh(b),fresh(c),fresh(d))
  else piece.tri(fresh(a),fresh(b),fresh(c))
}

// Ring order is the winding of the *new* face; the duplicated UV seam is
// excluded. Fans also allow a chipped, non-planar end on a narrow stem.
export function disc(piece, ring, colour) {
  const p = new Vector3()
  for (const v of ring) p.add(v.p)
  const centre = { p:p.divideScalar(ring.length), uv:new Vector2(.5,.5) }
  for (let i = 0; i < ring.length; i++) section(piece,colour,centre,ring[i],ring[(i+1)%ring.length])
}

// TubeGeometry uses one row per step along a path, not per angle. Close
// cut wire and handle ends in the local Frenet frame, even on a curved path.
export function tube(stock, group, piece, colour, first = 0, last, cap = disc) {
  const { indices, at, copy } = stock, { start, end } = group
  const base = indices[start], stride = indices[start+1]-base, n = stride-1
  last ??= (end-start)/(6*n)
  copy(piece,start+6*n*first,start+6*n*last)
  const ring = i => Array.from({ length:n }, (_,j) => at(base+i*stride+j))
  cap(piece,ring(first),colour,0)
  cap(piece,ring(last).reverse(),colour,1)
}
