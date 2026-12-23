import { Color, Group, Mesh } from 'three'
import { bead, grid, join, turn } from './craft.js'

// Sculpt in centimetres in one rest space. Bake down to one draw per finish
// per moving part. The pivots are retained, not empty collision proxies.
export function joint(parent, name, x, y, z, Type = Group) {
  const node = new Type()
  node.name = name
  node.position.set(x, y, z)
  parent.add(node)
  return node
}

export function dress(node, material, pieces, pivot = node.position) {
  const mesh = new Mesh(join(...pieces).translate(-pivot.x, -pivot.y, -pivot.z), material)
  mesh.name = node.name
  mesh.castShadow = mesh.receiveShadow = true
  node.add(mesh)
  return mesh
}

export const brass = 0xffbf48, gilt = 0xffe597
export const mix = (a,b,t) => a + t*(b-a)
export const clamp = x => Math.min(1,Math.max(0,x))
export const bell = x => Math.exp(-x*x)
export const shade = (a,b,t) => new Color(a).lerp(new Color(b),clamp(t))
export const oval = (p, radii, tint, roll = 0, n = 12) =>
  bead([0,0,0],radii,tint,n).rotateZ(roll).translate(...p)

// Cubic profiles, indexed by ring rather than height so that the silhouette
// can turn back under itself at a chin, a cuff or the lip of a shoe.
export function spline(rows, t) {
  const q = clamp(t)*(rows.length-1), i = Math.min(rows.length-2,Math.floor(q)), f = q-i
  const a = rows[Math.max(0,i-1)], b = rows[i], c = rows[i+1], d = rows[Math.min(rows.length-1,i+2)]
  return b.map((v,k) => v + f*.5*(c[k]-a[k] + f*(2*a[k]-5*v+4*c[k]-d[k] + f*(3*(v-c[k])+d[k]-a[k]))))
}

// Full and partial revolutions about a moving centreline. Positive angle
// travels from the breastbone around the wearer's left side.
export function garment(rows, tint, segments = 24, shape, steps = 2, open = false) {
  const count = (rows.length-1)*steps
  let ring
  return grid(segments,count,(i,j) => {
    const u = i/segments, v = j/count
    if (!i) ring = spline(rows,v)
    const [y,rx,rz,z=0,x=0] = ring, a = turn*(u-.5)
    if (shape) return shape(a,ring,u,v)
    return [[x+rx*Math.sin(a),y,z+rz*Math.cos(a)],tint]
  },!open)
}

// A tapering swept brush stroke with parallel-transport frames, used for
// everything from comb marks to fingers. Knots are [x,y,z,radius].
export function stroke(knots, tint, sides = 6, steps = 2) {
  const count = (knots.length-1)*steps
  const centres = Array.from({length:count+1},(_,j) => spline(knots,j/count))
  let nx=1, ny=0, nz=0, bx, by, bz
  return grid(sides,count,(i,j) => {
    if (!i) {
      const p = centres[Math.max(j-1,0)], q = centres[Math.min(j+1,count)]
      const dx=q[0]-p[0], dy=q[1]-p[1], dz=q[2]-p[2]
      bx=dy*nz-dz*ny; by=dz*nx-dx*nz; bz=dx*ny-dy*nx
      if (Math.hypot(bx,by,bz)<1e-6) { bx=-dy; by=dx; bz=0 }
      const b = Math.hypot(bx,by,bz)
      bx/=b; by/=b; bz/=b
      const n = Math.hypot(dx,dy,dz)
      nx=(by*dz-bz*dy)/n; ny=(bz*dx-bx*dz)/n; nz=(bx*dy-by*dx)/n
    }
    const [x,y,z,r] = centres[j], s = Math.max(.005,r)*Math.sin(i*turn/sides), c = Math.max(.005,r)*Math.cos(i*turn/sides)
    return [[x+c*nx+s*bx,y+c*ny+s*by,z+c*nz+s*bz],tint]
  },true)
}
