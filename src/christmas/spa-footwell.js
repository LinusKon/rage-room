import { Vector3 } from 'three'
import { distanceToSkin } from './loft-fracture-support.js'

export const bottom = .149
const steps = 32

// Integrate the positive part of H-y over a triangle. The horizontal
// projection is signed: bottom faces add water, oblique upper faces remove
// it. Summed over a closed chip this gives its submerged volume at H.
function integral(h,a,b,c) {
  if (h<=a) return 0
  const all = h-(a+b+c)/3
  if (h>=c) return all
  if (h<=b) return (h-a)**3/(3*(b-a)*(c-a))
  return all+(c-h)**3/(3*(c-a)*(c-b))
}

function chip(g,floor) {
  const {position,uv,outside} = g.attributes, ids = g.index.array
  const depth = new Float64Array(steps+1), edges = [], cuts = []
  const y = i => Math.max(0,Math.min(bottom,position.getY(i)-floor))
  let open = false
  for (let i = 0; i < ids.length; i+=3) {
    const a = ids[i], b = ids[i+1], c = ids[i+2]
    const x = position.getX(a), z = position.getZ(a)
    const area = .5*((position.getX(b)-x)*(position.getZ(c)-z)-(position.getX(c)-x)*(position.getZ(b)-z))
    const h = [y(a),y(b),y(c)].sort((a,b) => a-b)
    if (area) for (let j = 1; j <= steps; j++) depth[j] += area*integral(j*bottom/steps,...h)
    if (outside.getX(a)<=0) {
      cuts.push(new Vector3((x+position.getX(b)+position.getX(c))/3,
        (position.getY(a)+position.getY(b)+position.getY(c))/3,(z+position.getZ(b)+position.getZ(c))/3))
    } else if (h[0]>bottom-.00001 && Math.abs(area)>1e-10) open = true
    else if (h[2]-h[0]>.000001) {
      // grid() on the original vertical return unwraps its UV once around
      // all sixteen jacket sections. New, internal cap triangles never count.
      const side = Math.floor(16*(uv.getX(a)+uv.getX(b)+uv.getX(c))/3)
      const triangle = [a,b,c].map(j => [Math.max(0,Math.min(1,16*uv.getX(j)-side)),y(j)])
      edges.push({side,triangle})
    }
  }
  if (depth[steps]<0) for (let i = 1; i <= steps; i++) depth[i] = -depth[i]
  return {g,depth,edges,cuts,open}
}

// Adjacent missing pieces share an actual cut face, not merely overlapping
// boxes. A second hit may join two previously independent recesses. Only a
// component exposed to the pool can receive water or feed a low side hole.
export function recesses(base) {
  const groups = []
  for (const q of base.shards ?? [base]) if (q.loose) {
    const p = chip(q.mesh.geometry,base.box.min.y), group = [p]
    for (let i = groups.length-1; i >= 0; i--) {
      if (!groups[i].some(other => p.cuts.some(v => distanceToSkin(other.g,v,.00002)<.00002) ||
        other.cuts.some(v => distanceToSkin(p.g,v,.00002)<.00002))) continue
      group.push(...groups[i]); groups.splice(i,1)
    }
    groups.push(group)
  }
  const wells = []
  for (const group of groups) if (group.some(p => p.open)) {
    const depth = new Float64Array(steps+1), edges = []
    for (const p of group) {
      edges.push(...p.edges)
      for (let j = 1; j <= steps; j++) depth[j] += p.depth[j]
    }
    wells.push({depth,edges,sill:bottom})
  }
  return wells
}

export function volumeAt(depth,y) {
  const f = steps*Math.min(1,y/bottom), j = Math.min(steps-1,Math.floor(f))
  return depth[j]+(depth[j+1]-depth[j])*(f-j)
}
