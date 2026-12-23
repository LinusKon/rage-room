import { clip } from './spa-shell.js'
import { bottom } from './spa-footwell.js'

// Scan the missing through-cells in the unrolled jacket. Never use a shard
// AABB: it would join two holes across intact porcelain or drain below a lip.
function touches(a,b) {
  for (const p of a) {
    let q = b.at(-1), inside = true
    for (const r of b) {
      if ((r[0]-q[0])*(p[1]-q[1])-(r[1]-q[1])*(p[0]-q[0]) < -1e-8) { inside = false; break }
      q = r
    }
    if (inside) return true
  }
  return false
}

function connected(patches) {
  const groups = []
  for (const p of patches) {
    const next = [p]
    for (let i = groups.length-1; i >= 0; i--) {
      if (!groups[i].some(q => touches(p,q) || touches(q,p))) continue
      next.push(...groups[i]); groups.splice(i,1)
    }
    groups.push(next)
  }
  return groups
}

// At each vertex in the outline either the sloping sill or the lintel may
// change. Between two vertices these are exact linear trapezoids. A surviving
// island leaves two independent vertical intervals in the same column.
function strips(patches, bed, sample) {
  const xs = [...new Set(patches.flatMap(p => p.map(v => v[0])))].sort((a,b) => a-b)
  const lanes = []
  for (let i = 1; i < xs.length; i++) {
    const a = xs[i-1], b = xs[i], x = (a+b)*.5
    if (b-a<1e-7) continue
    const intervals = []
    for (const poly of patches) {
      let l, h
      for (let j = 0; j < poly.length; j++) {
        const q = poly[j], r = poly[(j+1)%poly.length]
        if ((q[0]<x)===(r[0]<x)) continue
        const slope = (r[1]-q[1])/(r[0]-q[0]), y = q[1]+slope*(x-q[0])
        if (r[0]>q[0]) l = {y,slope}; else h = {y,slope}
      }
      if (l && h) intervals.push({l,h})
    }
    intervals.sort((a,b) => a.l.y-b.l.y)
    for (let j = 0; j < intervals.length; j++) {
      let {l,h} = intervals[j]
      while (intervals[j+1] && intervals[j+1].l.y<=h.y+1e-6) h = intervals[++j].h
      const n = Math.ceil((b-a)/.018)
      function lip(u) {
        const low = Math.max(bed,l.y+(u-x)*l.slope), high = Math.max(low,h.y+(u-x)*h.slope)
        return {...sample(u),low,high}
      }
      let left = lip(a)
      for (let k = 1; k <= n; k++) {
        const right = lip(a+(b-a)*k/n)
        if (left.high>left.low || right.high>right.low) {
          const low = .5*(left.low+right.low), high = .5*(left.high+right.high)
          lanes.push({left,right,low,high,width:right.u-left.u,...sample((left.u+right.u)*.5)})
        }
        left = right
      }
    }
  }
  return lanes
}

// Above the footwell the liner is exposed directly. Below it, water can
// only leave through the intersection with a missing vertical base face.
function accessible(patches,side,span,wells) {
  const wet = []
  for (const patch of patches) {
    const top = clip(patch,0,-1,-bottom)
    if (top.length>=3) wet.push(top)
    if (!patch.some(p => p[1]<bottom)) continue
    for (const well of wells) for (const edge of well.edges) {
      if (edge.side!==side) continue
      let part = patch
      for (let i = 0; i < 3; i++) {
        const [u,y] = edge.triangle[i], [v,h] = edge.triangle[(i+1)%3]
        const a = h-y, b = (u-v)*span
        part = clip(part,a,b,a*u*span+b*y)
        if (part.length<3) break
      }
      if (part.length<3) continue
      let area = 0, last = part.at(-1)
      for (const p of part) { area += last[0]*p[1]-last[1]*p[0]; last = p }
      if (area<1e-10) continue
      wet.push(part)
      for (const [,y] of part) well.sill = Math.min(well.sill,Math.max(0,y))
    }
  }
  return wet
}

export function openings(wall,side,at,wells,prior,age) {
  const span = wall.mesh.geometry.userData.span, missing = new Set()
  if (wall.shards?.some(q => !q.loose)) {
    for (const q of wall.shards) if (q.loose) missing.add(q.mesh.geometry.userData.patch)
  } else missing.add([[0,0],[span,0],[span,.609],[0,.609]])
  function sample(u) {
    const [x,z,a] = at(u/span)
    return {u,x,z,nx:Math.cos(a),nz:-Math.sin(a)}
  }
  return connected(missing).map(patches => {
    let lo = span, hi = 0, sill = .609, top = 0, born = age, fresh = false
    for (const poly of patches) {
      const old = prior.find(m => m.side===side && m.patches.includes(poly))
      if (old) born = Math.min(born,old.born)
      else fresh = true
      for (const [u,y] of poly) {
        lo = Math.min(lo,u); hi = Math.max(hi,u); sill = Math.min(sill,y); top = Math.max(top,y)
      }
    }
    const lanes = strips(accessible(patches,side,span,wells),0,sample)
    let threshold = Math.max(sill,bottom)
    for (const lane of lanes) threshold = Math.min(threshold,lane.left.low,lane.right.low)
    const left = sample(lo), right = sample(hi)
    for (const lane of lanes) {
      for (const point of [lane.left,lane.right]) point.across = 2*(point.u-lo)/(hi-lo)-1
    }
    return { side,patches,born,fresh,lanes,left,right,width:hi-lo,sill:threshold,top,
      y:.5*(top+sill),...sample((lo+hi)*.5) }
  }).sort((a,b) => a.born-b.born)
}
