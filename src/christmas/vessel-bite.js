import { BufferAttribute, Vector3 } from 'three'
import { createRng } from '../util/rng.js'
import { brittlePieces } from './loft-brittle.js'
import { blend, stock } from './loft-brittle-stock.js'
import { distanceToSkin } from './loft-fracture-support.js'

const turn = 2*Math.PI

// Develop the wall at the blow, not at the bounding-box centre (a handle
// shifts that centre). Positive U follows the winding of the turned stock.
function contact(rows, hit, china, fracture) {
  const { localPoint:at, localNormal, drive, seed } = hit
  const n = rows[0].length-1, rim = rows.at(-1)
  const centre = rim[0].a.p.clone().lerp(rim[n/2].a.p,.5)
  const radial = at.clone().sub(centre).setY(0).normalize()
  const tangent = new Vector3(radial.z,0,-radial.x)
  const u = Math.atan2(-radial.z,radial.x)/turn
  const height = v => (v.a.p.y+v.b.p.y)*.5
  let j = 1
  while (j < rows.length-1 && height(rows[j][0]) < at.y) j++
  const lo = rows[j-1][0], hi = rows[j][0]
  const t = Math.min(1,Math.max(0,(at.y-height(lo))/(height(hi)-height(lo))))
  const v = lo.v+(hi.v-lo.v)*t
  const radius = lo.a.p.x+(hi.a.p.x-lo.a.p.x)*t-centre.x
  const meridian = radial.clone().multiplyScalar(hi.a.p.x-lo.a.p.x).setY(hi.a.p.y-lo.a.p.y).normalize()
  const shear = { x:drive.dot(tangent), y:drive.dot(meridian) }
  const phase = createRng(seed)()*turn, power = .55+.45*Math.abs(drive.dot(localNormal))
  const thickness = lo.a.p.clone().lerp(hi.a.p,t).distanceTo(lo.b.p.clone().lerp(hi.b.p,t))
  const wave = fracture(power,shear,phase,thickness)
  const width = (china ? .019 : .024)*(.76+.24*power), reach = width*(china ? .82 : .91)
  const arc = lo.a.p.distanceTo(hi.a.p)/(hi.v-lo.v)
  const x = s => (s-u-Math.round(s-u))*turn*radius
  const y = s => (s-v)*arc
  // Just under the mouth the wave runs out through it. It never leaves a
  // two-millimetre bridge of glaze across the top of the hole.
  const lip = y(rim[0].v), run = lip<1.9*reach ? Math.min(1,.68*reach/lip) : 1
  function field(p) {
    const h = y(p.v), a = x(p.u)/width, b = (h>0 ? h*run : h)/reach
    if (!p.v || Math.abs(a)>2 || Math.abs(b)>2) return -thickness
    // The percussion bulb starts the hole. A few narrow runs carry the
    // outer wave front past the scallops into sharp, tapering teeth.
    const spur = Math.max(0,1-4*(1-Math.cos(3*Math.atan2(b,a)+phase)))
    const r = 1/(1+.33*spur)
    return wave(a*r,b*r)-.06*thickness
  }
  return { x, y, field, width, reach, around:s => Math.abs(s-u-Math.round(s-u)), top:rim[0].v }
}

// Insert courses only near the strike. A turned facet is a planar trapezoid;
// interpolating each skin independently stays on the real glaze. Keep the
// duplicated UV seam, but give both copies the same logical edge IDs.
function traceWall(rows, patch, { x, y, field, width, reach }, loose, wall) {
  const n = rows[0].length-1, crossings = new Map()
  let id = rows.length*n
  function between(a,b,t) {
    return { id:id++, a:blend(a.a,b.a,t), b:blend(a.b,b.b,t),
      u:a.u+(b.u-a.u)*t, v:a.v+(b.v-a.v)*t }
  }
  function split(a,b) {
    const key = Math.min(a.id,b.id)*65536+Math.max(a.id,b.id)
    const other = crossings.get(key)
    if (other && Math.abs(other.u-a.u)<.5) return other
    const t = Math.max(.04,Math.min(.96,a.f/(a.f-b.f)))
    const v = between(a,b,t)
    if (other) v.id = other.id
    else crossings.set(key,v)
    return v
  }
  let peak = 0, root, heel
  function face(a,b,c,chip) {
    const f = patch(a,b,c)
    if (f) wall.push(f)
    heel ??= f
    if (!chip) return
    f.chip = true
    const strength = Math.max(a.f ?? 0,b.f ?? 0,c.f ?? 0)
    if (strength>peak) { root = f; peak = strength }
  }
  function triangle(a,b,c) {
    const i = a.f>0, j = b.f>0, k = c.f>0
    if (i===j && j===k) return face(a,b,c,i)
    // Rotate, never reflect: a is the single corner across the fracture.
    if (i===j) [a,b,c] = [c,a,b]
    else if (i===k) [a,b,c] = [b,c,a]
    const d = split(a,b), e = split(a,c)
    face(a,d,e,a.f>0); face(d,b,c,a.f<=0); face(c,e,d,a.f<=0)
  }
  const steps = []
  for (let i=0; i<n; i++) steps.push(Math.abs(x((i+.5)/n))<2*width ? 3 : 1)
  let low = rows[0]
  for (const v of low) v.f = field(v)
  for (let j=1; j<rows.length; j++) {
    const a = rows[j-1], b = rows[j], from = y(a[0].v), to = y(b[0].v)
    const count = from<1.7*reach && to>-1.7*reach ? Math.ceil((to-from)/.0065) : 1
    for (let k=1; k<=count; k++) {
      // Taper the extra courses into a fan one station beyond the wound.
      // Across the back of the vessel retain the original facets verbatim.
      const row = k===count ? b : a.map((v,i) =>
        steps[i%n]>1 || steps[(i+n-1)%n]>1 ? between(v,b[i],k/count) : v)
      row[n].id = row[0].id
      const high = []
      for (let i=0; i<n; i++) {
        high.push(row[i])
        for (let m=1; m<steps[i]; m++) high.push(between(row[i],row[i+1],m/steps[i]))
      }
      high.push(row[n])
      for (const v of high) v.f ??= field(v)
      // Only the first strip has more stations at its top than below.
      for (let i=0, h=0; i<low.length-1; i++) {
        if (low[i]!==high[h]) triangle(low[i],low[i+1],high[h])
        const runs = low===rows[0] ? steps[i] : 1
        for (let m=0; m<runs; m++,h++)
          if (low[i+1]!==high[h+1]) triangle(high[h],low[i+1],high[h+1])
      }
      low = high
    }
  }
  const rim = [low[0]]
  for (let i=1; i<low.length; i++) {
    const a = low[i-1], b = low[i]
    if ((a.f>0)!==(b.f>0)) rim.push(split(a,b))
    rim.push(b)
  }
  // Only the component reached from the bulb comes out. A sampled spike
  // across an intact ligament is not another blow. Conversely, where two
  // cracks reach the rim, the tongue between them loses its bearing too.
  if (!root) return rim
  root.site = loose
  loose.push(root)
  for (const f of loose) for (const q of f.neighbours) if (q?.chip && q.site!==loose) {
    q.site = loose
    loose.push(q)
  }
  if (rim.length>low.length+2) {
    const supported = [heel]
    heel.seated = true
    for (const f of supported) for (const q of f.neighbours) if (q && !q.seated && q.site!==loose) {
      q.seated = true
      supported.push(q)
    }
    for (const f of loose) for (const q of f.neighbours) if (q && !q.seated && q.site!==loose) {
      q.site = loose
      loose.push(q)
    }
  }
  return rim
}

// Half a millimetre of blown glass is held up by its own hoop. Once the
// wave has cut it, the upper wall on the struck side comes down in long
// shards. The far side keeps its fangs over the stem, not a neat porthole.
function crown(wall, loose, { around, top }, lost) {
  const pieces = new Map()
  for (const f of wall) if (f.site!==loose) {
    let sum = pieces.get(f.piece)
    if (!sum) pieces.set(f.piece,sum = { side:0, level:0, n:0 })
    for (const v of f.nodes) { sum.side += around(v.u); sum.level += v.v/top; sum.n++ }
  }
  for (const [piece,{ side, level, n }] of pieces)
    if (side/n<(level/n>.5 ? .34 : .115)) lost.add(piece)
}

// Two dry runs behind the closed door compile the whole path. The first
// glass of the evening used to drop four frames on its own.
export function primeVessel(p, fracture) {
  const localNormal = new Vector3(.8,0,.6), drive = new Vector3(-.76,-.31,-.57).normalize()
  const localPoint = p.center.clone().addScaledVector(localNormal,.45*p.size.x).setY(p.box.min.y+.78*p.size.y)
  for (let seed = 1; seed<3; seed++) vesselBite(p,{ localPoint, localNormal, drive, seed },fracture)
}

export function vesselBite(p, hit, fracture) {
  const { key, type } = p.winter, china = key.startsWith('suite-demi')
  if (type!=='vessel' || !china && !key.startsWith('suite-goblet')) return null
  const at = hit.localPoint
  if (at.y < p.box.min.y+(china ? .02 : .119)) return null
  if (china && distanceToSkin(p.cuts.at(-1),at,.002)<.002) return null
  const loose = [], wall = []
  let blow
  const pieces = brittlePieces({ key,type,kind:china ? 'ceramic' : 'glass' },p.mesh.geometry,
    (rows,patch) => traceWall(rows,patch,blow = contact(rows,hit,china,fracture),loose,wall))
  if (!loose.length) return null
  const lost = new Set(loose.map(f => f.piece))
  if (!china) crown(wall,loose,blow,lost)
  // The tube is fired into the side, not balanced on the saucer. Keep it
  // with the seated wall at its socket rather than releasing it at the lip.
  if (china) {
    const handle = stock(p.cuts.at(-1))
    const upper = handle.at(handle.indices[0]).p, lower = handle.at(handle.indices.at(-3)).p
    let owner, best = Infinity
    for (const piece of pieces) if (!lost.has(piece)) {
      const d = Math.min(piece.distance(upper),piece.distance(lower))
      if (d<best) { owner = piece; best = d }
    }
    handle.copy(owner,0,handle.indices.length)
  }
  const free = new Set()
  const cuts = pieces.map(piece => {
    const g = piece.finish()
    g.setAttribute('partId',new BufferAttribute(new Uint16Array(g.attributes.position.count).fill(p.index),1))
    if (lost.has(piece)) free.add(g)
    return g
  })
  return { cuts, free }
}
