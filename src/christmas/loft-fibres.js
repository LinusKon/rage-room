import {BufferAttribute, BufferGeometry} from 'three'
import {createRng} from '../util/rng.js'

// Only the worker sees these vertices. Keep the original corner attributes
// together: the UVs on opposite sides of a welt need not coincide.
function skin({attributes, index}) {
  const {position:p, normal:n, uv, color:c, outside} = attributes
  const corners = Array.from({length:p.count}, (_, i) => [p.getX(i), p.getY(i), p.getZ(i),
    n.getX(i), n.getY(i), n.getZ(i), uv.getX(i), uv.getY(i), c.getX(i), c.getY(i), c.getZ(i), outside.getX(i)])
  const faces = [], ids = index.array
  for (let i = 0; i < ids.length; i += 3) faces.push([corners[ids[i]], corners[ids[i+1]], corners[ids[i+2]]])
  return faces
}

function pack(faces, banks) {
  const corners = new Map(), ids = []
  function index(p) {
    let i = corners.get(p)
    if (i === undefined) { i = corners.size; corners.set(p,i) }
    return i
  }
  // At the tip of a seam an entire row converges to one point. Discard
  // collapsed fans at the precision the worker actually transfers.
  const f = Math.fround
  for (const face of faces) for (let i = 2; i < face.length; i++) {
    const a = face[0], b = face[i-1], c = face[i]
    const x = f(b[0])-f(a[0]), y = f(b[1])-f(a[1]), z = f(b[2])-f(a[2])
    const X = f(c[0])-f(a[0]), Y = f(c[1])-f(a[1]), Z = f(c[2])-f(a[2])
    if (x*Y !== y*X || x*Z !== z*X || y*Z !== z*Y) ids.push(index(a),index(b),index(c))
  }
  const g = new BufferGeometry(), count = corners.size
  const attributes = {position:3, uv:2, color:3, outside:1}
  for (const [name, width] of Object.entries(attributes))
    g.setAttribute(name, new BufferAttribute(new Float32Array(width * count), width))
  const {position, uv, color, outside} = g.attributes
  for (const [p, i] of corners) {
    position.setXYZ(i, p[0], p[1], p[2]); uv.setXY(i, p[6], p[7])
    color.setXYZ(i, p[8], p[9], p[10]); outside.setX(i, p[11])
  }
  g.setIndex(ids)
  banks?.push(corners)
  g.computeVertexNormals()
  // Do not re-light the rolls, crush marks and folds when a neighbour goes.
  for (const [p, i] of corners) if (p[11]) g.attributes.normal.setXYZ(i, p[3], p[4], p[5])
  return g
}

function mix(a, b, t) {
  const p = []
  for (let i = 0; i < a.length; i++) p.push(a[i] + (b[i] - a[i]) * t)
  return p
}

// Split a convex polygon once. Both fragments own the exact same edge in
// rest space. A new normal discontinuity is only introduced on the lining.
function slice(face, distance, left, right, crossing, seam) {
  const low = [], high = []
  let a = face.at(-1), da = distance(a), start, end
  for (const b of face) {
    const db = distance(b)
    if ((da < 0) !== (db < 0)) {
      const p = da === 0 ? a : db === 0 ? b : da < 0 ? crossing(a,b,da,db) : crossing(b,a,db,da)
      if (p !== a && p !== b) { low.push(p); high.push(p) }
      if (da < 0) start = p
      else end = p
    }
    if (db <= 0) low.push(b)
    if (db >= 0) high.push(b)
    a = b; da = db
  }
  if (low.length >= 3) left.push(low)
  if (high.length >= 3) right.push(high)
  if (seam && start && end && start !== end) seam.push([start, end])
}

// A rip is a piecewise linear path through the weave. Subdivide *only*
// polygons meeting its envelope. Even a carton with two triangles on its
// face gets actual teeth, not a straight plane with a distressed texture.
function rip(faces, u, v, centre, width, run, stock) {
  const {random, pad, paper, fold} = stock
  const pitch = run / Math.max(4, Math.min(pad ? 12 : 9, Math.ceil(run / (pad ? .057 : .026))))
  const drift = fold ? 0 : (random() - .5) * Math.min(.53, .43 * width / run)
  const amplitude = fold ? .0018 : Math.min(pitch * (paper ? .44 : .68), width * .089, pad ? .036 : .021)
  // Successive folds share stations across the cloth; otherwise each cut
  // would subdivide the whole remaining length into ever thinner triangles.
  const phase = random() * 6, zero = fold ? centre[v] : centre[v] - (6 + random()) * pitch
  const steps = new Map(), seam = [], left = [], right = []
  function knot(i) {
    if (!steps.has(i)) steps.set(i, centre[u] + drift * (zero + i*pitch - centre[v]) +
      amplitude * (.53 * Math.sin(i * .79 + phase) + .94 * (random() - .5)))
    return steps.get(i)
  }
  // Neighbouring triangles normally encounter the same edge in opposite
  // directions. Share its inserted vertex, without welding across UV seams.
  const cache = new Map()
  function crossing(a,b,da,db) {
    let links = cache.get(a)
    if (!links) cache.set(a,links = new Map())
    const t = da / (da-db), saved = links.get(b)
    if (saved && saved.t === t) return saved.p
    const p = mix(a,b,t)
    links.set(b,{t,p})
    return p
  }
  function split(face) {
    // A strand travels with its root. Clipping through its loose tip would
    // both detach it in midair and add an open spur to a closed foam loop.
    if (face.yarn) {
      const p = face[0], t = (p[v]-zero)/pitch, i = Math.floor(t)
      const owner = p[u] < knot(i) + (knot(i+1)-knot(i))*(t-i) ? left : right
      owner.push(face)
      return
    }
    let low = Infinity, high = -Infinity, min = Infinity, max = -Infinity
    for (const p of face) {
      const d = p[u] - centre[u] - drift * (p[v] - centre[v])
      low = Math.min(low, d); high = Math.max(high, d)
      min = Math.min(min, p[v]); max = Math.max(max, p[v])
    }
    if (low > amplitude) { right.push(face); return }
    if (high < -amplitude) { left.push(face); return }
    const i = Math.floor((min - zero) / pitch + 1e-8), j = Math.ceil((max - zero) / pitch - 1e-8)
    if (j > i + 1) {
      const edge = zero + Math.floor((i + j) / 2) * pitch, bands = []
      slice(face, p => p[v] - edge, bands, bands, crossing)
      for (const band of bands) split(band)
    } else {
      const a = knot(i), slope = (knot(i+1) - a) / pitch, origin = zero + i*pitch
      slice(face, p => p[u] - a - (p[v] - origin) * slope, left, right, crossing, seam)
    }
  }
  for (const face of faces) {
    // A previous seam can bulge out of plane. Cut its two actual triangles;
    // a bent quad could otherwise meet this rip four times and lose a span.
    if (!face[0][11] && !face.yarn && face.length === 4) {
      split([face[0],face[1],face[2]])
      split([face[0],face[2],face[3]])
    } else split(face)
  }
  if (!left.length || !right.length) return [faces]
  lining(seam, u, v, left, right, stock)
  return [left, right]
}

// Weld *only* for finding section loops across UV seams. An open chain is
// a folded sheet or a trim strip, never an invitation to fill its hull.
function contours(segments, open) {
  const points = new Map(), edges = []
  function point(p) {
    const id = `${Math.round(p[0]*1e5)}:${Math.round(p[1]*1e5)}:${Math.round(p[2]*1e5)}`
    if (!points.has(id)) points.set(id, {p, links:[]})
    return points.get(id)
  }
  for (const segment of segments) {
    const start = point(segment[0]), end = point(segment[1])
    if (start === end) continue
    const edge = {start, end, segment}
    start.links.push(edge); end.links.push(edge); edges.push(edge)
  }
  const paths = []
  function trace(node) {
    const path = [node.p], pieces = []
    for (let edge; (edge = node.links.find(e => !e.used));) {
      edge.used = true
      pieces.push(edge.segment)
      node = node === edge.start ? edge.end : edge.start
      path.push(node.p)
      if (node.links.length !== 2) break
    }
    if (path[0] !== path.at(-1)) for (const piece of pieces) open.add(piece)
    else if (path.length > 3) paths.push(path)
  }
  for (const node of points.values()) if (node.links.length !== 2) trace(node)
  for (const edge of edges) if (!edge.used) trace(edge.start)
  return paths
}

function fresh(p, value, tone) {
  return [p[0],p[1],p[2], 0,0,0, p[0]+p[2],p[1], value,value*tone,value*tone*tone,0]
}

// Sweep between the two actual skins. Pairing crossings at each station
// respects a folded / concave section. Thin braid stays thin; only a thick
// foam core or down bag swells out from under the pinched hem.
function close(path, u, v, left, right, {pad, down, paper}) {
  const w = 3 - u - v, edges = [], stations = [], forks = new Set()
  let area = 0
  for (let i = 1; i < path.length; i++) {
    let a = path[i-1], b = path[i]
    // The filling faces against the winding of the exposed seam. Some
    // double-sided backs are built inside out relative to their seat.
    area += a[v]*b[w] - b[v]*a[w]
    const next = path[i+1] ?? path[1]
    if ((b[v]-a[v])*(next[v]-b[v]) <= 0) forks.add(b[v])
    if (a[v] > b[v]) [a,b] = [b,a]
    stations.push(path[i][v])
    if (b[v] - a[v] > 1e-8) edges.push({a,b})
  }
  stations.sort((a,b) => a-b)
  function at({a,b}, s) { return mix(a,b,(s-a[v])/(b[v]-a[v])) }
  const reverse = area > 0, tone = down ? .97 : paper ? .88 : .79
  let near = Infinity, far = -Infinity
  for (const p of path) { near = Math.min(near,p[w]); far = Math.max(far,p[w]) }
  const layers = pad && far-near > .025 ? [0,.047,.24,.63,.953,1] : [0,1]
  function row(a,b,s) {
    const start = at(a,s), end = at(b,s), thickness = end[w] - start[w]
    if (thickness < 1e-7) return Array(layers.length).fill(fresh(start,paper ? .81 : .45,tone))
    if (layers.length === 2) return [fresh(start,paper ? .81 : .45,tone),fresh(end,paper ? .81 : .45,tone)]
    // When one interval becomes two, the subdivided and continuous spans
    // meet on the same chord. No bulge at this station, even on a down bag.
    const lift = forks.has(s) ? 0 : Math.min(down ? .035 : .016, .16 * thickness)
    return layers.map(t => {
      const p = mix(start,end,t), inner = t > .05 && t < .95
      const loft = Math.sin(63*s + p[w]*19) * Math.cos(35*s - p[w]*53)
      p[u] += lift *
        (inner ? loft : t === 0 || t === 1 ? 0 : -.39)
      return fresh(p, inner ? .91 + .15*loft : .28, tone)
    })
  }
  edges.sort((a,b) => a.a[v]-b.a[v])
  const crossings = [], previous = []
  let next = 0
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i-1], b = stations[i], mid = (a+b)*.5
    if (b-a < 1e-7) continue
    while (next < edges.length && edges[next].a[v] < mid) crossings.push(edges[next++])
    for (let j = crossings.length-1; j >= 0; j--) {
      const e = crossings[j]
      if (e.b[v] <= mid) crossings.splice(j,1)
      else e.z = e.a[w] + (e.b[w]-e.a[w]) * (mid-e.a[v]) / (e.b[v]-e.a[v])
    }
    crossings.sort((p,q) => p.z-q.z)
    // At a fork, start a new pair of rows instead of stretching a bridge
    // over the opening. Otherwise share the preceding row, normals included.
    if (previous.length !== crossings.length/2) previous.length = 0
    for (let k = 0; k+1 < crossings.length; k += 2) {
      const lo = crossings[k], hi = crossings[k+1]
      const x = previous[k/2] ?? row(lo,hi,a), y = row(lo,hi,b)
      previous[k/2] = y
      for (let j = 1; j < layers.length; j++) {
        // The two sides must use the same diagonal on a bumpy section.
        const a = x[j-1], b = y[j-1], c = y[j], d = x[j]
        left.push(reverse ? [a,d,c,b] : [a,b,c,d])
        right.push(reverse ? [a,b,c,d] : [a,d,c,b])
      }
    }
  }
}

function lining(segments, u, v, left, right, stock) {
  const {paper, pad, down, shell, random} = stock
  const open = new Set(), rim = new Map(), lip = paper ? .002 : .0035
  if (!shell) for (const path of contours(segments,open)) close(path,u,v,left,right,stock)
  // Use each *unwelded* normal here: two layers of a napkin touching at
  // the crease turn back in opposite directions.
  function border(p) {
    if (!rim.has(p)) rim.set(p,[fresh(p,.84,.91),
      fresh([p[0]-lip*p[3],p[1]-lip*p[4],p[2]-lip*p[5]],.46,.74)])
    return rim.get(p)
  }
  for (const segment of segments) {
    const [a,b] = segment
    if (!a[11] || !b[11]) continue
    stock.welts?.push(segment)
    const length = Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
    // Never bridge the air between the front and back of a bag or a towel.
    if (shell || open.has(segment)) {
      const [x,y] = border(a), [z,w] = border(b)
      left.push([x,z,w,y]); right.push([x,y,w,z])
    }
    // Broken yarns lean and taper independently on the two sides. Short
    // pulp whiskers on card, longer fleece and tufts on a torn cushion.
    const n = Math.floor(length / (paper ? .024 : pad ? .031 : .019) + random())
    for (let k = 0; k < n; k++) {
      const t = (k+.2+.6*random())/n, side = random() < .5 ? 1 : -1
      const reach = (stock.fold ? .003 : down ? .043 : pad ? .029 : paper ? .006 : .016) * (.4+.6*random())
      const spread = Math.min(.19/n, reach * .14 / length)
      const tip = mix(a,b,t), fold = tip.slice()
      fold[u] += side * reach * .56; tip[u] += side * reach
      tip[1] -= reach * .32
      for (let j = 0; j < 3; j++) { fold[j] += .34*reach*tip[j+3]; tip[j] += .16*reach*tip[j+3] }
      const root = fresh(mix(a,b,t-spread),.43,.84), other = fresh(mix(a,b,t+spread),.51,.84)
      const ridge = fresh(fold,.88,.95), end = fresh(tip,.96,.96), owner = side > 0 ? left : right
      const yarn = [other,end,ridge,root]
      yarn.yarn = true
      owner.push(yarn)
    }
  }
}

function bounds(faces) {
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity]
  for (const face of faces) for (const p of face) if (p[11]) for (let j = 0; j < 3; j++) {
    min[j] = Math.min(min[j],p[j]); max[j] = Math.max(max[j],p[j])
  }
  const size = max.map((x,i) => x-min[i]), axes = [0,1,2].sort((a,b) => size[b]-size[a])
  return {size, axes, min}
}

// The two skins share endpoints, but not indices, normals or paint UVs.
// Keep only spans which still have two real owners after the second rip.
// The indices survive the final trip upstairs; no second set of positions.
function pairBanks(welts, banks) {
  const paired = []
  for (const [a,b] of welts) {
    let first
    for (const [slot, corners] of banks.entries()) {
      if (!corners.has(a) || !corners.has(b)) continue
      const edge = [slot, corners.get(a), corners.get(b)]
      if (first) { paired.push([first,edge]); break }
      first = edge
    }
  }
  return paired
}

export function fibreCuts({key, type, kind}, geometry) {
  // These are a flex, flowers, soap, wax, sweets or a brush, not sheets.
  if (kind !== 'fabric' && kind !== 'paper' || type === 'festoon' || geometry.userData.garment ||
    /^(lobby-(flex|seal)|vanity-(suds|badger)|toast-crumb-|salon-foil-)/.test(key)) return
  let seed = 419
  for (let i = 0; i < key.length; i++) seed = Math.imul(seed ^ key.charCodeAt(i), 16777619)
  const random = createRng(seed), pad = type === 'upholstery' && key !== 'vanity-handle'
  const stock = {random, pad, paper:kind === 'paper', down:key.includes('-throw-'),
    shell:/^(santa-(gift|hatbox|bow)-|party-(purse|bag-\d+-tissue-)|lobby-shoe-)/.test(key)}
  if (pad && /^(salon-(sofa|chair)-(seat|roll)-|suite-(seat|back))/.test(key)) stock.welts = []
  const faces = skin(geometry)
  if (key === 'suite-runner') {
    // Cut the original weave and both pairs of embroidered stripes together.
    // Keep the banks close to the hinge axis, even at a nearly closed fold.
    const {min,size} = bounds(faces), count = Math.round(size[0]/.14)
    const cuts = []
    stock.fold = true
    let tail = faces
    for (let i=1; i<count; i++) {
      const x = min[0] + size[0]*i/count + (random()-.5)*.015
      const [piece,rest] = rip(tail,0,2,[x,0,min[2]+size[2]/2],size[0]/count,size[2],stock)
      const g = pack(piece)
      g.userData.fold = x
      cuts.push(g)
      tail = rest
    }
    cuts.push(pack(tail))
    return cuts
  }
  function tear(patch, along, fraction, across) {
    const {size, min, axes} = bounds(patch)
    const u = along ?? axes[0], v = across ?? axes.find(a => a !== u)
    const centre = min.map((x,i) => x + size[i] * (i === u ? fraction : .5))
    return rip(patch, u, v, centre, size[u], size[v], stock)
  }
  // A seam lets go first. Broad cushions and stiff sheets then pull apart
  // across the grain on staggered lines, long runners into unequal lengths.
  const {size, axes:[long, cross]} = bounds(faces)
  const broad = size[cross] > .46 * size[long], wall = type === 'panel'
  // Part a hanging towel down its fall first: a horizontal cut alone
  // would bind two disconnected tails into a single rigid fragment.
  // The two broadest world axes of a curved arm can both be horizontal.
  // Run down a channel, then across its height, not through the bend twice.
  const channel = pad && /-roll-|-back/.test(key)
  const primary = channel ? (size[0] > size[2] ? 0 : 2) :
    key.startsWith('spa-towel-') ? 2 : broad && random() < .32 ? cross : long
  const parts = tear(faces, primary, .39 + .22*random(), channel ? 1 : undefined)
  const cuts = []
  for (const [i, patch] of parts.entries()) {
    if (wall) {
      // Upholstered wall bays are several metres tall. Tear down the warp
      // in narrow, uneven tails, then across short lengths of each tail.
      const tails = tear(patch,cross,.26+.46*random())
      for (const tail of tails) {
        const sections = tear(tail,long,.25+.5*random())
        for (const section of sections) {
          if (bounds(section).size[long] > .63) cuts.push(...tear(section,long,.24+.52*random()))
          else cuts.push(section)
        }
      }
    } else if (pad || size[long] > .66 || size[long] > .23 && i === (seed & 1)) {
      const axis = channel ? 1 : broad ? (primary === long ? cross : long) : undefined
      cuts.push(...tear(patch,axis,.32 + .35*random()))
    } else cuts.push(patch)
  }
  if (cuts.length < 2) return
  const banks = stock.welts && []
  const pieces = cuts.map(patch => pack(patch, banks))
  if (banks) geometry.userData.welts = pairBanks(stock.welts, banks)
  return pieces
}
