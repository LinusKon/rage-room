import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three'

// Work on the unrolled outside in metres. Opposite sides of a crack use
// the same bisector, even when the new blow crosses an older break.
export function clip(poly, x, y, c) {
  const out = []
  let a = poly.at(-1), d = a[0]*x+a[1]*y-c
  for (const b of poly) {
    const e = b[0]*x+b[1]*y-c
    if ((d<0) !== (e<0) && d && e) {
      const f = d/(d-e)
      out.push([a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])])
    }
    if (e<=0) out.push(b)
    a = b; d = e
  }
  return out
}
function area(poly) {
  let a = poly.at(-1), sum = 0
  for (const b of poly) { sum += a[0]*b[1]-a[1]*b[0]; a = b }
  return .5*sum
}
function pattern(u, y, hit, tangent, rng) {
  const {tool,localKerf} = hit
  const drill = tool==='drill', saw = tool==='saw', mallet = tool==='mallet', pry = tool==='pry'
  // Rotate the metric, not the unrolled patch. The saw tracks the bar even
  // around the return. A lever opens towards the nearest rolled seam.
  const angle = saw ? Math.atan2(-tangent,localKerf.y) : 0
  const c = Math.cos(angle), s = Math.sin(angle)
  const rx = drill ? .038 : saw ? .023 : mallet ? .135 : pry ? .056 : .083
  const ry = drill ? .034 : saw ? hit.cut.radius : mallet ? .109 : pry ? .108 : .071
  if (pry) y += y>.305 ? .047 : -.047
  const seeds = [[0,0,true]]
  function ring(count, r, loose) {
    const phase = rng()
    for (let i = 0; i < count; i++) {
      const t = (i+phase+.41*(rng()-.5))*Math.PI*2/count, d = r*(.79+.42*rng())
      seeds.push([Math.cos(t)*d,Math.sin(t)*d,loose])
    }
  }
  if (!drill) ring(mallet ? 6 : 4,.64,true)
  ring(drill ? 7 : 11,drill ? 1.83 : 1.32,false)
  return seeds.map(([a,b,loose]) => {
    const planes = []
    for (const [x,y0] of seeds) {
      if (a===x && b===y0) continue
      const du = (x-a)/rx, dv = (y0-b)/ry
      const dx = c*du-s*dv, dy = s*du+c*dv
      planes.push([dx,dy,u*dx+y*dy+.5*(x*x+y0*y0-a*a-b*b)])
    }
    return { loose, planes }
  })
}

function cutAxis(poly,rng) {
  const angle = Math.PI*2*rng(), x = Math.cos(angle), y = Math.sin(angle)
  let lo = Infinity, hi = -Infinity
  for (const [u,v] of poly) {
    const d = x*u+y*v
    lo = Math.min(lo,d); hi = Math.max(hi,d)
  }
  return {x,y,lo,hi}
}

// Split only the ejected stock; the standing banks keep the same perimeter.
// Offset the chord towards a corner to leave a small flake and a larger core.
function flake(poly,rng) {
  const {x,y,lo,hi} = cutAxis(poly,rng)
  const c = lo+(.29+.19*rng())*(hi-lo)
  return [clip(poly,x,y,c),clip(poly,-x,-y,-c)]
}

// An independent inclined cleavage at each depth. Bounding the slope over
// the polygon keeps the two matching faces clear of the next cleavage.
function cleavage(patch,i,layers,rng) {
  const {x,y,lo,hi} = cutAxis(patch,rng)
  const slope = (.58+.25*rng())/(hi-lo)
  return (u,v) => (i+slope*(x*u+y*v-.5*(lo+hi)))/layers
}

function cells(poly, stencil) {
  const cuts = []
  for (const {loose,planes} of stencil) {
    let p = poly
    for (const [x,y,c] of planes) {
      p = clip(p,x,y,c)
      if (p.length<3) break
    }
    if (p.length>=3 && area(p)>1e-9) cuts.push({patch:p,loose})
  }
  return cuts
}

// Interpolate the actual outer glaze and the sloping liner independently.
// Facet the returns between them, with a narrow chipped enamel arris and a
// warm white bisque core. Cuts through the thick foot split in depth too.
function porcelain(p, at, cx, cz, floor) {
  const {profile,span} = p.mesh.geometry.userData
  const rows = profile.map(([r,y,rgb], i) => {
    const [a,b] = profile[(i+profile.length-1)%profile.length], [c,d] = profile[(i+1)%profile.length]
    const n = Math.hypot(d-b,a-c)
    return {r,y,color:new Color(rgb),nr:(d-b)/n,ny:(a-c)/n}
  })
  const coats = [rows.slice(0,7),rows.slice(7).reverse()]
  const heights = [...new Set(rows.map(row => row.y))].sort((a,b) => a-b)
  const columns = at(0)[2]===at(1)[2] ? 1 : 18
  const bands = Array.from({length:columns+1},(_,i) => span*i/columns)
  const samples = [new Map(),new Map()]
  const sample = (side,y) => {
    const cache = samples[side], known = cache.get(y)
    if (known) return known
    const layer = coats[side]
    let i = 1
    while (i<layer.length-1 && y>layer[i].y) i++
    const a = layer[i-1], b = layer[i], w = (y-a.y)/(b.y-a.y)
    const value = { r:a.r+w*(b.r-a.r), color:a.color.clone().lerp(b.color,w),
      nr:a.nr+w*(b.nr-a.nr), ny:a.ny+w*(b.ny-a.ny) }
    cache.set(y,value)
    return value
  }
  const core = new Color(0xfff8e9), n = new Vector3(), edge = new Vector3()
  return (patch, start, end) => {
    const xyz = [], normal = [], color = [], uv = [], outside = [], ids = []
    function vertex([u,y], depth, skin, glazed=false) {
      const t = u/span, [x,z,a] = at(t), nx = Math.cos(a), nz = -Math.sin(a)
      const front = sample(0,y), back = sample(1,y), layer = depth===0 ? front : back
      const d = typeof depth==='number' ? depth : depth(u,y)
      const r = front.r+(back.r-front.r)*d
      const k = outside.length
      xyz.push(cx+x+r*nx,floor+y,cz+z+r*nz)
      uv.push(t,y)
      outside.push(skin || glazed ? 1 : -1)
      if (skin) normal.push(nx*layer.nr,layer.ny,nz*layer.nr)
      else normal.push(0,0,0)
      const c = skin ? layer.color : glazed ? (d<.5 ? front : back).color : core
      c.toArray(color,3*k)
      return k
    }
    function tri(a,b,c,flat) {
      ids.push(a,b,c)
      if (!flat) return
      n.fromArray(xyz,3*b).sub(edge.fromArray(xyz,3*a))
      edge.set(xyz[3*c]-xyz[3*a],xyz[3*c+1]-xyz[3*a+1],xyz[3*c+2]-xyz[3*a+2])
      n.cross(edge).normalize()
      n.toArray(normal,3*a); n.toArray(normal,3*b); n.toArray(normal,3*c)
    }
    for (let i = 1; i < heights.length; i++) {
      let strip = clip(patch,0,-1,-heights[i-1])
      if (strip.length<3) continue
      strip = clip(strip,0,1,heights[i])
      if (strip.length<3) continue
      for (let j = 1; j <= columns; j++) {
        let face = strip
        if (columns>1) {
          face = clip(strip,-1,0,-bands[j-1])
          if (face.length<3) continue
          face = clip(face,1,0,bands[j])
          if (face.length<3) continue
        }
        for (const depth of [start,end]) {
          const skin = depth===0 || depth===1, base = outside.length
          for (const point of face) vertex(point,depth,skin)
          for (let k = 2; k < face.length; k++) {
            if (depth===start) tri(base,base+k-1,base+k,!skin)
            else tri(base,base+k,base+k-1,!skin)
          }
        }
      }
    }
    // Divide each return at the very same profile knots as the two skins.
    for (let i = 0; i < patch.length; i++) {
      const a = patch[i], b = patch[(i+1)%patch.length], du = b[0]-a[0], dy = b[1]-a[1]
      const knots = [0,1]
      if (dy) for (const y of heights) { const t = (y-a[1])/dy; if (t>0 && t<1) knots.push(t) }
      if (du) for (const x of bands) { const t = (x-a[0])/du; if (t>0 && t<1) knots.push(t) }
      knots.sort((a,b) => a-b)
      const cross = t => [a[0]+du*t,a[1]+dy*t]
      const lip = ([u,y]) => (.0048+.0024*Math.sin(149*u+99*y))/(sample(0,y).r-sample(1,y).r)
      for (let j = 1; j < knots.length; j++) {
        if (knots[j]-knots[j-1]<1e-7) continue
        const v = cross(knots[j-1]), w = cross(knots[j])
        const seam = v[1]===w[1] && (v[1]===0 || v[1]===.609)
        function quad(a,b,c,d,glazed) {
          const k = vertex(v,a,false,glazed)
          vertex(v,b,false,glazed); vertex(w,c,false,glazed); vertex(w,d,false,glazed)
          tri(k,k+1,k+2,true); tri(k,k+2,k+3,true)
        }
        const l = lip(v), r = lip(w)
        if (!start) quad(0,l,r,0,true)
        quad(start||l,end<1?end:1-l,end<1?end:1-r,start||r,seam)
        if (end===1) quad(1-l,1,1,1-r,true)
      }
    }
    const g = new BufferGeometry()
    for (const [key,values,size] of [['position',xyz,3],['normal',normal,3],['color',color,3],['uv',uv,2],['outside',outside,1]])
      g.setAttribute(key,new BufferAttribute(new Float32Array(values),size))
    g.setAttribute('partId',new BufferAttribute(new Uint16Array(outside.length).fill(p.index),1))
    g.setIndex(ids); g.userData.patch = patch
    return g
  }
}

// Release only metal crossing the opening. The remaining reeds keep their
// own mounts and pick slots when the second strike is on another side.
function trim(flute, holes, hit, rng, {divide,kick}) {
  if (flute.loose && !flute.shards) return
  for (const [i,g] of flute.cuts.entries()) {
    if (flute.shards?.[i].loose) continue
    const [x,y,w,h] = g.userData.railSeat
    let severed = false
    for (const patch of holes) {
      let rest = patch
      for (const plane of [[-1,0,-x],[1,0,x+w],[0,-1,-y],[0,1,y+h]]) {
        rest = clip(rest,...plane)
        if (!rest.length) break
      }
      if (rest.length) { severed = true; break }
    }
    if (!severed) continue
    if (!flute.shards) divide(flute,{...hit,winterCuts:flute.cuts},rng,flute.cuts.length,true)
    kick(flute.shards[i],hit,rng,false); hit.broken++
  }
}

// Chips enclosed between multiple blows no longer have a load path. A
// corner contact alone does not carry an island; require a shared edge.
function shareEdge(p,q) {
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i+1)%p.length], x = b[0]-a[0], y = b[1]-a[1]
    const length = Math.hypot(x,y)
    if (length<.0001) continue
    let lo = Infinity, hi = -Infinity
    for (const v of q) {
      const u = v[0]-a[0], w = v[1]-a[1]
      if (Math.abs(x*w-y*u) > 1e-6*length) continue
      const along = (u*x+w*y)/length
      lo = Math.min(lo,along); hi = Math.max(hi,along)
    }
    if (Math.min(length,hi)-Math.max(0,lo)>.0001) return true
  }
  return false
}

function edgeInterval(patch,axis,at) {
  let lo = Infinity, hi = -Infinity
  for (const v of patch) if (Math.abs(v[axis]-at)<1e-7) {
    lo = Math.min(lo,v[1-axis]); hi = Math.max(hi,v[1-axis])
  }
  if (hi-lo>.0001) return [lo,hi]
}

function intact(wall) {
  return !wall.shards && !wall.loose
}

// Flood the damaged run from the floor and intact sections, never from a
// seam itself. Two detached banks can touch without either being grounded.
function unsupported(walls,side) {
  const pending = new Map(), held = []
  function collect(i) {
    const wall = walls[i]
    if (!wall.shards || pending.has(i)) return
    const bank = new Set(), span = wall.mesh.geometry.userData.span
    const prev = (i+walls.length-1)%walls.length, next = (i+1)%walls.length
    pending.set(i,bank)
    for (const q of wall.shards) if (!q.loose) {
      const patch = q.mesh.geometry.userData.patch
      const left = edgeInterval(patch,0,0), right = edgeInterval(patch,0,span)
      const cell = {q,patch,bank,left,right,prev,next}
      if (edgeInterval(patch,1,0) || left && intact(walls[prev]) || right && intact(walls[next]))
        held.push(cell)
      else bank.add(cell)
    }
    collect(prev); collect(next)
  }
  function cross(interval,i,edge) {
    const bank = pending.get(i)
    if (!bank) return
    for (const cell of bank) {
      const other = cell[edge]
      if (other && Math.min(interval[1],other[1])-Math.max(interval[0],other[0])>.0001) {
        held.push(cell); bank.delete(cell)
      }
    }
  }
  if (walls[side].shards) collect(side)
  else {
    // The last floor bearing let go under a previously whole section.
    collect((side+walls.length-1)%walls.length)
    collect((side+1)%walls.length)
  }
  for (const {patch,bank,left,right,prev,next} of held) {
    for (const cell of bank) if (shareEdge(patch,cell.patch)) {
      held.push(cell); bank.delete(cell)
    }
    if (left) cross(left,prev,'right')
    if (right) cross(right,next,'left')
  }
  return pending
}

function station(at,x,z) {
  const [u,v,a] = at(0), [p,q,b] = at(1)
  const t = a===b ? ((x-u)*(p-u)+(z-v)*(q-v))/((p-u)**2+(q-v)**2) :
    Math.atan2(-(z-v)*Math.cos(a)-(x-u)*Math.sin(a),(x-u)*Math.cos(a)-(z-v)*Math.sin(a))/(b-a)
  return Math.max(0,Math.min(1,t))
}

export function bindShell(walls, flutes, side, rim, at, cx, cz, segment, water, jet) {
  const wall = walls[side], floor = wall.box.min.y, span = wall.mesh.geometry.userData.span
  function spall(face,shape,tool,rng,chunks,eject) {
    let u = 0, v = 0
    for (const [x,h] of face) { u += x; v += h }
    u /= face.length; v /= face.length
    const layers = area(face)<.0003 ? 1 : v<.255 ? 4 : v<.39 ? 3 : 2
    const angle = at(u/span)[2], nx = Math.cos(angle), nz = -Math.sin(angle)
    const head = Math.sqrt(2*9.81*Math.max(0,water.y-v))
    // The low liner turns into the solid foot. A mounted nozzle likewise
    // backs the ceramic around it: shed both skins outwards at these seats.
    const blocked = v<.255 || jet && !jet.loose && Math.abs(u-span*.5)<.13 &&
      v>jet.box.min.y-floor-.025 && v<jet.box.max.y-floor+.025
    let start = 0
    for (let i = 1; i <= layers; i++) {
      const end = i===layers ? 1 : cleavage(face,i,layers,rng)
      const g = shape(face,start,end)
      const inner = !blocked && i>layers/2 && layers>1
      const pull = blocked ? .66*(.5-(i-.5)/layers) : 0
      const thrust = tool==='mallet' ? 2.65 : tool==='drill' ? .78 : tool==='pry' ? 1.19 : 1.8
      const speed = (inner ? -1 : 1)*(thrust+.45*rng()+.29*head+pull)
      const drift = .24*(rng()-.5), lift = tool==='pry' ? .8 : v<.255 ? .26 : inner ? .13 : .03
      g.userData.bathRecoil = new Vector3(nx*speed-nz*drift,lift+.06*rng(),nz*speed+nx*drift)
      eject.push(chunks.length)
      chunks.push(g); start = end
    }
  }
  function unseat(hit,rng,context,holes) {
    for (const [i,bank] of unsupported(walls,side)) {
      const missing = i===side ? holes : bank.size && new Set()
      if (!missing) continue
      for (const {q} of bank) {
        context.kick(q,hit,rng,false); hit.broken++
        missing.add(q.mesh.geometry.userData.patch)
      }
      if (i!==side) (hit.bathSides ??= []).push(walls[i].index)
      trim(flutes[i],missing,hit,rng,context)
    }
  }
  function strike(p,hit,rng,context) {
    const {room,divide,kick} = context, point = hit.localPoint ?? hit.point
    const t = station(at,point.x-cx,point.z-cz), y = point.y-floor
    const old = p.shards ?? [p], missing = new Set()
    const shape = p===wall && porcelain(wall,at,cx,cz,floor)
    const theta = at(t)[2], dir = hit.localKerf
    const tangent = dir ? -Math.sin(theta)*dir.x-Math.cos(theta)*dir.z : 0
    const stencil = shape && pattern(t*span,y,hit,tangent,rng)
    function release(q,direct) {
      kick(q,hit,rng,direct); hit.broken++
      if (shape) missing.add(q.mesh.geometry.userData.patch)
    }
    for (const [slot,q] of old.entries()) {
      if (q.loose) continue
      const data = q.mesh.geometry.userData, chunks = [], eject = []
      if (shape) {
        const patch = data.patch ?? [[0,0],[span,0],[span,.609],[0,.609]]
        const split = cells(patch,stencil)
        if (!split.some(c => c.loose)) continue
        // Keep a single stencil consistent across all of its source cells.
        // Counting newly appended depth layers mid-blow tears out the next
        // intact bank wholesale, even when only its corner was struck.
        if (q!==p && (split.every(c => c.loose) || area(patch)<.0008 || old.length>=64)) {
          release(q,slot===hit.shard); continue
        }
        for (const cell of split) {
          if (!cell.loose) { chunks.push(shape(cell.patch,0,1)); continue }
          const flakes = area(cell.patch)>.0042 ? flake(cell.patch,rng) : [cell.patch]
          for (const face of flakes) spall(face,shape,hit.tool,rng,chunks,eject)
        }
      } else {
        const [a,b] = data.interval ?? [0,1]
        const radius = (hit.tool==='drill' ? .028 : hit.tool==='mallet' ? .115 :
          hit.tool==='pry' ? .098 : hit.tool==='saw' ? .014+hit.cut.radius*Math.abs(tangent) : .072)/span
        const l = Math.max(a,t-radius), r = Math.min(b,t+radius)
        if (r<=l) continue
        if ((b-a)*span<.049 || p.shards?.length>=32) { release(q,slot===hit.shard); continue }
        function cut(from,to,loose) {
          if (to<=from) return
          const g = segment(at,data.profile,false,from,to).translate(cx,floor,cz)
          g.setAttribute('partId',new BufferAttribute(new Uint16Array(g.attributes.position.count).fill(p.index),1))
          if (loose) eject.push(chunks.length)
          chunks.push(g)
        }
        const left = l-a<.012/span ? a : l, right = b-r<.012/span ? b : r
        cut(a,left,false)
        const count = Math.max(1,Math.ceil((right-left)*span/.062))
        let u = left
        for (let i = 1; i <= count; i++) {
          const v = i===count ? right : left+(right-left)*(i+.55*(rng()-.5))/count
          cut(u,v,true); u = v
        }
        cut(right,b,false)
      }
      if (chunks.length===1) { release(q,true); continue }
      // divide returns the number already in flight (zero for held cuts).
      // Slot 0 of the new cut replaces the source, the others append.
      const offset = p.shards?.length ?? 1
      divide(p,{...hit,shard:slot,winterCuts:chunks},rng,chunks.length,true)
      for (const i of eject) release(p.shards[i ? offset+i-1 : slot],i===eject[0])
    }
    if (missing.size) unseat(hit,rng,context,missing)
    hit.effect = shape ? old[0]===p ? 'Enamel breached' : 'Opening widened' : 'Porcelain lip chipped'
    hit.scatter = hit.tool==='drill' ? 2 : 6
    if (hit.tool==='drill' || hit.tool==='saw') hit.chipSize = hit.tool==='drill' ? .39 : .64
    room.refresh()
    return true
  }
  wall.winter.cutBath = rim.winter.cutBath = strike
  wall.winter.lostBathFoot = unseat
}
