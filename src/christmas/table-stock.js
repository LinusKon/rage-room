import { BufferAttribute, BufferGeometry, Color, Float32BufferAttribute } from 'three'

// Rest coordinates in the plane of the top. Clockwise in XZ (+Y normal).
// A vertex owns its incoming edge. The same bank survives further cuts of
// either half, even if the other half is now three small pieces.
export function outline(glass) {
  const points = []
  if (glass) {
    const rounded = v => Math.sign(v) * Math.abs(v) ** .71
    for (let i = 0; i < 64; i++) {
      const a = Math.PI * i / 32
      points.push({ x:.51 * rounded(Math.cos(a)), z:-.96 * rounded(Math.sin(a)) })
    }
  } else {
    for (const sign of [1, -1]) for (let i = 0; i <= 30; i++) {
      const t = 1 - i / 15
      points.push({ x:sign * (1.425 - .23 * t ** 6), z:sign * .624 * t })
    }
  }
  return points
}

// Sutherland-Hodgman, keeping nx*x + nz*z <= h. Unchanged polygons are
// shared. Never mutate a predecessor: undo owns exactly those vertices.
export function clip(poly, nx, nz, h, bank) {
  let a = poly.at(-1), d = nx*a.x + nz*a.z - h, out
  for (let i = 0; i < poly.length; i++) {
    const b = poly[i], e = nx*b.x + nz*b.z - h
    if ((d > 0) !== (e > 0)) {
      out ??= poly.slice(0, i)
      const t = d / (d - e)
      out.push({ x:a.x + (b.x-a.x)*t, z:a.z + (b.z-a.z)*t, bank:d > 0 ? bank : b.bank })
    }
    if (e > 0) out ??= []
    else if (out) out.push(b)
    a = b; d = e
  }
  return out ?? poly
}

// Scale each horizontal section about the centre, not about its own shard.
// The moulding, polished bevel, grain and UVs thus line up across every cut.
const honey = 0xffefc0, dark = 0x764638, nut = 0xf6dbc0, smoke = 0x7a9c9c
const walnut = [[.978,-.09,dark],[.998,-.073,nut],[1,-.065,dark],[1,-.053,dark],
  [1,-.048,honey],[1,-.041,honey],[1,-.036,dark],[1,-.017,nut],[.995,-.005,nut],[.988,0,dark]]
const crystal = [[1,-.033,0x537777],[1.009,-.028,0x93beba],[1.009,-.006,0xe3ffff],[1,0,0x93beba]]

export function slab(glass, x, y, z, poly = outline(glass), part) {
  const profile = glass ? crystal : walnut, last = profile.length-1
  const positions = [], colors = [], outside = [], uv = [], indices = [], banks = []
  // The lips of a timber cut, where the drawn fibres stand out. Every other
  // tooth of each lip, so one table leaves room for the rest of the flat.
  const rim = []
  const color = new Color()
  const hull = []
  function vertex(a, j, tint, surface, tooth = 0) {
    const [scale, depth] = profile[j]
    const u = x + a.x*scale + tooth, v = z + a.z*(glass ? scale : 1)
    positions.push(u,y+depth,v)
    uv.push(u*.74,(v-z+.624)*1.378 + depth*3)
    color.setHex(tint).toArray(colors, colors.length)
    outside.push(surface)
  }
  function face(points, j, tint) {
    const base = outside.length
    for (const a of points) vertex(a, j, tint, 1)
    for (let i = 2; i < points.length; i++) {
      if (j) indices.push(base,base+i-1,base+i)
      else indices.push(base,base+i,base+i-1)
    }
  }
  face(poly,0,glass ? smoke : dark)
  if (glass) face(poly,last,smoke)
  else {
    // The inlaid stripe is in the skin, not a decal bridging a new hole.
    // Peel off the nested convex end bands before filling the centre.
    let field = poly
    for (const [scale,tint] of [[.972,dark],[.964,honey],[.945,dark]]) {
      for (const sign of [1,-1]) for (let i = 0; i < 30 && field.length; i++) {
        const t = i/15 - 1, a = (1.425 - .23*t**6)*scale/.988
        const b = (1.425 - .23*(t+1/15)**6)*scale/.988, k = (a-b)/.0416, h = a+k*.624*t
        const inner = clip(field, sign, k, h)
        if (inner !== field) {
          face(clip(field, -sign, -k, -h),last,tint)
          field = inner
        }
      }
    }
    face(field,last,nut)
  }
  let a = poly.at(-1)
  for (const b of poly) {
    const joint = b.bank, base = outside.length
    const dx = b.x-a.x, dz = b.z-a.z, length = Math.hypot(dx,dz)
    if (length < 1e-8) { a = b; continue }
    // Independent glass facets can disappear behind a partly seated bank
    // after a second cut. In timber the cross-grain ends tear into teeth.
    const count = !joint ? 1 : Math.max(1, Math.ceil((glass ? length : Math.abs(dz))/.014))
    const edge = i => {
      if (!i) return a
      if (i === count) return b
      return { x:a.x+dx*i/count, z:a.z+dz*i/count }
    }
    function column(point, i) {
      const grain = joint && !glass && i && i<count ? Math.sin(point.z*917+point.x*4)*.013 : 0
      for (let j = 0; j <= last; j++) {
        const splinter = j && j<last ? grain*(j===1 || j===last-1 ? .49 : 1) : 0
        vertex(point,j,profile[j][2],joint ? 0 : 1,splinter)
      }
    }
    column(a,0)
    if (part !== undefined) hull.push(outside.length-1)
    for (let i = 1; i <= count; i++) {
      const start = outside.length-profile.length
      column(edge(i),i)
      for (let j = 0; j < last; j++) {
        const u = start+j, v = u+profile.length
        indices.push(u,v,u+1,u+1,v,v+1)
      }
      if (joint && !glass) {
        const a = start + i%2*last
        rim.push({a,b:a+profile.length})
      }
      if (glass && i<count) column(edge(i),i)
    }
    if (joint) banks.push({joint,a,b,base,count})
    a = b
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions,3))
  g.setAttribute('uv', new Float32BufferAttribute(uv,2))
  g.setAttribute('color', new Float32BufferAttribute(colors,3))
  g.setAttribute('outside', new Float32BufferAttribute(outside,1))
  g.setIndex(indices)
  g.computeVertexNormals()
  if (part !== undefined) {
    g.setAttribute('partId',new BufferAttribute(new Uint16Array(outside.length).fill(part),1))
    g.userData.table = poly
    g.userData.banks = banks
    if (rim.length) g.userData.rim = rim
    // A convex proxy only needs both lips. Don't sample the thin decorative
    // bands or let a coarse sample miss a sliver on the far side of a chip.
    for (let i = 0; i < poly.length; i++) hull.push(i)
    g.userData.hullIndices = hull
  }
  return g
}

export const facetVertices = 2 * crystal.length
