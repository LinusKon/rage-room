import { Vector3 } from 'three'
import { blend, disc, fragment, section } from './loft-brittle-stock.js'

// Work on a sheet of *paired* surfaces, in developed length around and
// along the wall. A crack goes through the thickness once, not through the
// air across a glass. Off-axis sites give long splinters, lip chips and
// heel pieces instead of repeating the same radial cut through every ring.
function wall({ random, edge, trace }, rings, bottom, top, lip) {
  const n = rings[0][0].length-1, last = rings.length-1
  let circumference = 0, height = 0
  const distances = [0]
  for (const [j,[outer]] of rings.entries()) {
    let length = 0
    for (let i = 0; i < n; i++) length += outer[i].p.distanceTo(outer[i+1].p)
    circumference = Math.max(circumference,length)
    if (j) distances.push(height += outer[0].p.distanceTo(rings[j-1][0][0].p))
  }
  const ratio = height/circumference, phase = random()
  const count = trace ? 5 : Math.min(Math.floor(n/2), 5+Math.floor(random()*3))
  const sites = []
  function row(k, level) {
    const start = phase+random()/k
    for (let i = 0; i < k; i++) sites.push({
      u:(start+(i+.82*random())/k)%1, v:(level+.32*(random()-.5))*ratio,
    })
  }
  // A long bottle can shear again at the shoulder. Stagger the neck,
  // broad waist and heel instead of running one seam top to bottom.
  if (ratio > .45 && last >= 5) {
    row(count-1,.15); row(count,.49); row(count-2,.85)
  } else if (ratio > .21 && last >= 3) {
    row(count,.23); row(count-1,.78)
  } else row(count,.5)
  function nearest(u,v) {
    let best = Infinity, site
    for (const s of sites) {
      const dx = Math.abs(u-s.u), dy = v-s.v
      const d = Math.min(dx,1-dx)**2+dy*dy
      if (d < best) { best = d; site = s }
    }
    return site
  }

  // Logical edge IDs wrap the seam and collapse both poles, but vertices
  // retain their original normals and UVs on each side of the seam.
  const nodes = rings.map(([outer,inner],j) => {
    const pole = outer[0].p.equals(outer[1].p)
    return outer.map((a,i) => ({ a, b:inner[i], id:j*n+(pole ? 0 : i%n), u:i/n, v:distances[j]/circumference }))
  })
  const open = new Map(), stride = trace ? 65536 : rings.length*n, faces = []
  const key = (a,b) => Math.min(a.id,b.id)*stride+Math.max(a.id,b.id)
  function close(piece, other, a, b) {
    // Reverse both faces on the very same diagonal. Non-coplanar corners
    // must still share a boundary when their owners separate.
    section(piece,edge,b.a,a.a,a.b,b.b)
    section(other,edge,a.b,a.a,b.a,b.b)
  }
  function patch(a,b,c) {
    if (a.id === b.id || b.id === c.id || c.id === a.id) return
    const face = { nodes:[a,b,c], neighbours:[], site:nearest((a.u+b.u+c.u)/3,(a.v+b.v+c.v)/3) }
    faces.push(face)
    for (let i = 0; i < 3; i++) {
      const k = key(face.nodes[i],face.nodes[(i+1)%3]), other = open.get(k)
      if (!other) open.set(k,{ face, i })
      else {
        face.neighbours[i] = other.face
        other.face.neighbours[other.i] = face
        open.delete(k)
      }
    }
    return face
  }
  // A live bite can refine both skins together and return the new lip.
  // Keep the original low course: it must mate to the unsplit heel.
  let rim = nodes[last]
  if (trace) rim = trace(nodes,patch)
  else for (let j = 0; j < last; j++) for (let i = 0; i < n; i++) {
    const low = nodes[j], high = nodes[j+1]
    patch(low[i],low[i+1],high[i]); patch(high[i],low[i+1],high[i+1])
  }
  // Grow edge-connected patches. Near a junction, rounding a Voronoi
  // boundary to a coarse mesh can leave two tips touching at a single
  // vertex. Do not weld them into a four-sided, non-manifold fracture.
  const pieces = [], touched = [], queue = []
  for (const seed of faces) {
    if (seed.piece) continue
    const piece = fragment()
    pieces.push(piece)
    queue.length = 0
    queue.push(seed)
    for (let j = 0; j < queue.length; j++) {
      const face = queue[j], { nodes, neighbours } = face
      if (face.piece) continue
      if (nodes.some((v,i) => touched[v.id] === piece &&
        neighbours[i]?.piece !== piece && neighbours[(i+2)%3]?.piece !== piece)) continue
      face.piece = piece
      const [a,b,c] = nodes
      piece.tri(a.a,b.a,c.a)
      if (a.b.outside && b.b.outside && c.b.outside) piece.tri(c.b,b.b,a.b)
      else piece.tri(c.b.lining ?? c.b,b.b.lining ?? b.b,a.b.lining ?? a.b)
      for (let i = 0; i < 3; i++) {
        touched[nodes[i].id] = piece
        const other = neighbours[i]
        if (!other) continue
        if (!other.piece && other.site === seed.site) queue.push(other)
        if (other.piece && other.piece !== piece) close(piece,other.piece,nodes[i],nodes[(i+1)%3])
      }
    }
  }
  for (const row of [nodes[0],rim]) for (let i = 0; i < row.length-1; i++) {
    const a = row[i], b = row[i+1]
    if (a.id === b.id) continue
    const piece = open.get(key(a,b)).face.piece
    if (row === nodes[0]) close(piece,bottom,a,b)
    else if (top) close(piece,top,b,a)
    else if (lip) {
      piece.quad(a.a,b.a,lip[i+1],lip[i])
      piece.quad(lip[i],lip[i+1],b.b,a.b)
      const previous = open.get(key(row[(i+n-1)%n],a)).face.piece
      if (piece !== previous) {
        section(piece,edge,a.a,lip[i],a.b)
        section(previous,edge,a.b,lip[i],a.a)
      }
    } else piece.quad(a.a,b.a,b.b,a.b)
  }
  return pieces
}

// Offset along the smooth normals, never towards the centre of a flattened
// medallion (which would give it a paper-thin, pinched equator).
function blown(outer,thickness,edge) {
  return outer.map(v => ({ p:v.p.clone().addScaledVector(v.n,-thickness),
    n:v.n.clone().negate(), c:edge, uv:v.uv, outside:0 }))
}

export function globe(stock, thickness) {
  const { at, indices, groups, edge } = stock
  const stride = indices[1], rows = (groups[0].last+1)/stride
  const rings = []
  for (let j = rows-1; j >= 0; j--) {
    const outer = Array.from({ length:stride }, (_,i) => at(j*stride+i))
    rings.push([outer,blown(outer,thickness,edge)])
  }
  return wall(stock,rings)
}

// suite.turned and salon.spun share a grid followed by two planar end
// faces. Keep their actual contours (also the squared-off decanters),
// painted bands and superelliptical sections, including on interpolated rows.
export function turned(stock) {
  const { at, groups, indices, copy, edge, random } = stock
  const stride = indices[2], n = stride-1, last = (groups[0].last+1)/stride-1
  const rows = []
  function row(j) {
    const k = Math.floor(j)
    return rows[j] ??= Array.from({ length:stride }, (_,i) => {
      const a = at(k*stride+i)
      return k === j ? a : blend(a,at((k+1)*stride+i),j-k)
    })
  }
  function band(piece,a,b) {
    for (let i = 0; i < n; i++) piece.quad(a[i],a[i+1],b[i+1],b[i])
  }
  function range(piece,lo,hi) { copy(piece,6*n*lo,6*n*hi) }
  function end(piece,i) { copy(piece,groups[i].start,groups[i].end) }
  // Split a solid neck, ice crystal or stem along a slightly chipped scarf.
  function snap(j,upper) {
    const low = fragment(), a = row(j), b = row(j+1), start = random()*Math.PI*2
    const cut = a.slice(0,n).map((v,i) => blend(v,b[i],.5+.28*Math.cos(i*2*Math.PI/n+start)+.19*(random()-.5)))
    cut.push(cut[0])
    end(low,1); range(low,0,j); band(low,a,cut); band(upper,cut,b)
    disc(low,cut.slice(0,n),edge); disc(upper,cut.slice(0,n).reverse(),edge)
    return low
  }
  function crystal(j) {
    const top = fragment(), foot = snap(j,top)
    range(top,j+1,last); end(top,2)
    return [foot,top]
  }
  // Existing inner glaze is the second side of the wall, not a separate
  // sheet to thicken. Pair by contour, not by equal Y (saucers flare out).
  function open(pairs, stem) {
    const base = fragment(), pieces = []
    if (stem !== undefined) pieces.push(snap(stem,base))
    else end(base,1)
    range(base,stem === undefined ? 0 : stem+1,pairs[0][0])
    range(base,pairs[0][1],last); end(base,2)
    const rings = pairs.map(([a,b]) => [row(a),row(b)])
    const [a,b] = pairs.at(-1)
    pieces.push(base,...wall(stock,rings,base,null,b-a === 2 ? row(a+1) : null))
    return pieces
  }
  function inset(outer,thickness) {
    const centre = new Vector3().lerpVectors(outer[0].p,outer[n/2].p,.5)
    return outer.map(v => {
      const radial = new Vector3().subVectors(centre,v.p).normalize()
      return { p:v.p.clone().addScaledVector(radial,thickness), n:v.n.clone().negate(),
        c:edge, uv:v.uv, outside:0 }
    })
  }
  // These sealed vessels were modelled only from the outside. The thick
  // punt and neck stay solid, with the fracture between them in a shell.
  function sealed(thickness, neck = last-1, heel = 1) {
    const foot = fragment(), top = fragment(), rings = []
    end(foot,1); range(foot,0,heel); range(top,neck,last); end(top,2)
    for (let j = heel; j <= neck; j++) {
      const outer = row(j)
      rings.push([outer,heel ? inset(outer,thickness) : blown(outer,thickness,edge)])
    }
    disc(foot,rings[0][1].slice(0,n),edge)
    disc(top,rings.at(-1)[1].slice(0,n).reverse(),edge)
    return [foot,...wall(stock,rings,foot,top),top]
  }
  function mug() {
    // Above the coffee line the real inner paint returns over the lip.
    // Below it the mesh has a flat brown liquid surface, not a glass disk.
    const foot = fragment(), inner = inset(row(1),.006)
    end(foot,1); range(foot,0,1); disc(foot,inner.slice(0,n),edge)
    // Carry both sides of the paint seam at the exact same position. Match
    // the 1 mm stain band by height so the section cannot fold back on itself.
    const stain = row(7).map(v => ({ ...v, lining:{ ...v, outside:0 } }))
    const rings = [[row(1),inner],[row(2),inset(row(2),.006)],[row(2+32/46),stain],
      [row(2+33/46),row(6)],[row(3),row(5+11/24)],[row(4),row(5)]]
    return [foot,...wall(stock,rings,foot)]
  }
  // A blown lampshade has neither a punt nor a solid shoulder.
  return { crystal, open, sealed, mug, shade:thickness => sealed(thickness,last,0) }
}
