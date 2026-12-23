import { openings } from './spa-aperture.js'
import { bottom, recesses, volumeAt } from './spa-footwell.js'

// Metres in room space. One closed column at the party wall, including the
// two jambs; only the 1.33 m brass saddle connects the bath to the salon.
const dx = .125, x0 = 4.41 - 55*dx, z0 = -1.545 - 39*dx
const cols = 92, rows = 123, size = cols*rows
const hz = 60, dt = 1/hz, step = dt/dx, gravity = 9.81
const full = .556
// The first third of the sheet follows the wall, the rest falls to the floor.
export const fallTime = .26
const jacketRadius = y => y >= .112 ? .617 : y >= .08 ? .606+.011*(y-.08)/.032 :
  y >= .064 ? .562+.044*(y-.064)/.016 : .562
const area = r => .86*1.48 + 4.68*r + Math.PI*r*r

// Integrate the actual rounded rectangle through the changes of slope of
// the liner. Inverting this table makes the last centimetres fall faster.
const profile = [[bottom,.195],[.16,.238],[.209,.302],[.273,.356],[.39,.407],[.549,.448],[.594,.458]]
const levels = new Float64Array(257), radii = new Float64Array(levels.length)
for (let i = 0, j = 1; i < levels.length; i++) {
  const y = bottom + (full-bottom)*i/256
  while (profile[j][0] < y) j++
  const [y0,r0] = profile[j-1], [y1,r1] = profile[j]
  radii[i] = r0 + (r1-r0)*(y-y0)/(y1-y0)
  if (i) levels[i] = levels[i-1] + .5*(area(radii[i])+area(radii[i-1]))*(full-bottom)/256
}
const capacity = levels[256]

function floorPlan(cx, cz) {
  const mask = new Int8Array(size), cells = [], cuts = []
  for (let row = 1; row < rows-1; row++) for (let col = 1; col < cols-1; col++) {
    const x = x0+col*dx, z = z0+row*dx, i = col+row*cols
    if (x < -2.32 || z < -6.2 || z > 8.75) continue
    if (x > 4.34 && x < 4.48 && (z < -2.21 || z > -.88)) continue
    if (x >= 4.48 && (x > 8.76 || z < -2.81 || z > 2.82)) continue
    if (x >= 6.13 && x <= 8.11 && z < -2.29) continue // vanity plinth
    const u = x-cx, v = z-cz, a = Math.abs(u)-.43, b = Math.abs(v)-.74
    const r = Math.hypot(Math.max(0,a),Math.max(0,b))
    // A hole above the plinth is not a passage for floor water. Open the
    // corresponding floor cells only if the shell itself has left the floor.
    if (r < .195) mask[i] = 16
    else if (r < .562) {
      if (b <= 0) mask[i] = (u>0 ? 0 : 8) + Math.min(2,Math.floor((.74+(u>0 ? -v : v))*3/1.48))
      else if (a <= 0) mask[i] = v<0 ? 5 : 13
      else {
        const arc = Math.atan2(b,a)*4/Math.PI
        const start = v<0 ? (u>0 ? 3 : 6) : (u<0 ? 11 : 14)
        mask[i] = start + Math.min(1,Math.floor(u*v<0 ? arc : 2-arc))
      }
    } else mask[i] = -1
    if (mask[i] >= 0) cuts.push(i)
    cells.push(i)
  }
  return { mask, cells: new Uint16Array(cells), cuts }
}

// Finite volume shallow water with a Rusanov flux at each shared face.
// Store depth, two horizontal momenta and entrained air * depth. The same
// mass leaves one cell and enters the next. A dry stone keeps a thin film
// behind the bore; it cannot seed another wave or transport momentum.
function shallows(cx, cz) {
  const { mask, cells, cuts } = floorPlan(cx,cz)
  const pass = new Uint8Array(size), field = new Float32Array(size*4)
  const delta = new Float32Array(field.length), speed = new Float32Array(field.length)
  for (const i of cells) pass[i] = +(mask[i] === -1)
  const film = .0018
  let area = 0, outside = 0, sill = 0, measured = true
  function open(bits) {
    for (const i of cuts) pass[i] = (bits>>mask[i]) & 1
    measured = false
  }
  function inject(x,z,amount,vx,vz) {
    const i = Math.round((x-x0)/dx) + cols*Math.round((z-z0)/dx)
    const k = 4*i, h = amount/(dx*dx)
    field[k] += h
    field[k+1] += h*vx
    field[k+2] += h*vz
    field[k+3] += h
  }
  function face(i,j,d) {
    const a = speed[i], b = speed[j]
    if (!(a+b)) return
    if (!pass[j>>2] || !pass[i>>2]) {
      // Reflect normal momentum at a closed face. No mass or froth crosses.
      delta[i+d] -= step*.5*gravity*a*a
      delta[j+d] += step*.5*gravity*b*b
      return
    }
    const u = speed[i+d], v = speed[j+d]
    const c = Math.max(Math.abs(u)+speed[i+3], Math.abs(v)+speed[j+3])
    const l = .5*step*a*(u+c), r = .5*step*b*(v-c), flux = l+r
    const pressure = .25*step*gravity*(a*a+b*b)
    const mx = l*speed[i+1]+r*speed[j+1], mz = l*speed[i+2]+r*speed[j+2]
    const air = l*field[i+3]/(a+film) + r*field[j+3]/(b+film)
    delta[i] -= flux; delta[j] += flux
    delta[i+1] -= mx; delta[j+1] += mx
    delta[i+2] -= mz; delta[j+2] += mz
    delta[i+d] -= pressure; delta[j+d] += pressure
    delta[i+3] -= air; delta[j+3] += air
  }
  function advance() {
    for (let n = 0; n < cells.length; n++) {
      const i = cells[n]*4, h = Math.max(0,field[i]-film)
      speed[i] = h
      if (!h) { speed[i+1] = speed[i+2] = speed[i+3] = 0; continue }
      const u = field[i+1]/h, v = field[i+2]/h, c = Math.sqrt(gravity*h)
      // CFL limiter on a wet/dry face; in particular for several adjacent
      // jets pinned against the outer wall at once.
      const limit = Math.max(0,3.65-c), scale = Math.min(1,limit/Math.max(.001,Math.abs(u),Math.abs(v)))
      speed[i+1] = u*scale; speed[i+2] = v*scale; speed[i+3] = c
      field[i+1] = speed[i+1]*h; field[i+2] = speed[i+2]*h
    }
    for (let n = 0; n < cells.length; n++) {
      const k = cells[n], i = k*4
      if (!pass[k]) continue
      face(i,i+4,1); face(i,i+4*cols,2)
      if (!pass[k-1]) face(i-4,i,1)
      if (!pass[k-cols]) face(i-4*cols,i,2)
    }
    for (let n = 0; n < cells.length; n++) {
      const i = cells[n]*4
      if (!field[i] && !delta[i]) continue
      const h = field[i] += delta[i]
      const drag = h <= film ? 0 : 1/(1+dt*(.32+.008/h))
      field[i+1] = (field[i+1]+delta[i+1])*drag
      field[i+2] = (field[i+2]+delta[i+2])*drag
      field[i+3] = Math.min(h,(field[i+3]+delta[i+3])*.983)
    }
    delta.fill(0)
    measured = false
  }
  function measure() {
    if (measured) return
    measured = true
    area = outside = sill = 0
    for (let n = 0; n < cells.length; n++) {
      const k = cells[n], h = field[k*4]
      if (h < .0008) continue
      area++
      if (k%cols < 55) outside++
      if (k%cols === 55) sill = Math.max(sill,h)
    }
    area *= dx*dx; outside *= dx*dx
  }
  return { cols, rows, dx, x0, z0, field, cells, open, inject, advance, measure,
    status: () => ({ area, outside, sill }) }
}

function stored(y,s) {
  if (y<bottom) {
    let volume = 0
    for (const well of s.wells) volume += volumeAt(well.depth,Math.max(y,well.sill))
    return s.recess ? volume*s.base/s.recess : 0
  }
  const v = Math.min(256,(y-bottom)*256/(full-bottom)), i = Math.min(255,Math.floor(v))
  return s.base+levels[i]+(levels[i+1]-levels[i])*(v-i)
}

// Integral of v = sqrt(2 g h) over the wetted part of one narrow strip.
// Match the compact game time of the original flood, but not its assumption
// that any opening runs from the marble all the way up to the coping.
function integrated(a,b) {
  if (a<=0 && b<=0) return 0
  if (Math.abs(a-b)<1e-9) {
    const h = Math.max(0,(a+b)*.5)
    return h*Math.sqrt(h)
  }
  // Include the tip of a sloping lip even when the midpoint is dry.
  return .4*(a*a*Math.sqrt(Math.max(0,a))-b*b*Math.sqrt(Math.max(0,b)))/(a-b)
}
function discharge(y,{left,right,width}) {
  const a = integrated(y-left.low,y-right.low)
  if (!a) return 0
  const b = integrated(y-left.high,y-right.high)
  return 6.5*.64*(2/3)*Math.sqrt(2*gravity)*width*Math.max(0,a-b)
}

export function spaFlow(sections,cx,cz) {
  const floor = shallows(cx,cz)
  const s = { bits:0, lost:new Uint16Array(sections.length), sites:[], born:-1,
    foot:0, wells:[], from:0, recess:0,
    pulse:-1, u:0, v:0, x:cx, z:cz, origin:0, ticks:0, active:false, landed:0, seepage:0,
    left:capacity, rate:0, age:0, end:0, y:full, radius:radii[256], base:0 }
  // Retain the immutable apertures and head AT LAUNCH. Punching a second
  // hole must not redirect a single drop already on its way to the floor.
  const flight = Array.from({length:Math.ceil(fallTime*hz)-1},() => ({scale:0}))
  function level() {
    const v = s.left-s.base
    if (v<=0) {
      let a = 0, b = bottom
      if (s.left) for (let i = 0; i < 26; i++) {
        const mid = .5*(a+b)
        if (stored(mid,s)<=s.left) a = mid
        else b = mid
      }
      s.y = a; s.radius = .195
      return
    }
    let a = 0, b = 256
    while (b-a>1) {
      const m = (a+b)>>1
      if (levels[m]<=v) a=m; else b=m
    }
    const f = (v-levels[a])/(levels[b]-levels[a])
    s.y = bottom+(a+f)*(full-bottom)/256
    s.radius = radii[a]+f*(radii[b]-radii[a])
  }
  function land(packet) {
    const {sites,y,scale} = packet
    if (!scale) return
    for (const site of sites) for (const lane of site.lanes) {
      const load = scale*discharge(y,lane)
      if (!load) continue
      const {nx,nz,low,high} = lane
      const h = Math.sqrt(Math.max(0,y-.5*(low+Math.min(y,high)))/.407)
      const r = Math.max(.655,.62+.63*h), speed = 2.65*h
      const tx = cx+lane.x+r*nx, tz = cz+lane.z+r*nz
      floor.inject(Math.min(8.69,tx),Math.min(2.76,tz),load,
        tx>8.69 ? -.22*speed : nx*speed,tz>2.76 ? -.22*speed : nz*speed)
      s.landed += load
    }
    packet.scale = 0; packet.sites = null
  }
  function tick() {
    s.age = ++s.ticks*dt
    const packet = flight[s.ticks%flight.length]
    land(packet)
    if (s.base!==s.recess) {
      const f = Math.min(1,(s.age-s.born)/.46)
      s.base = f===1 ? s.recess : s.from+f*f*(3-2*f)*(s.recess-s.from)
      level()
    }
    let rate = 0, x = 0, z = 0, sill = full
    for (const site of s.sites) {
      if (s.y<=site.sill+1e-9 || !site.lanes.length) continue
      let flow = 0
      for (const lane of site.lanes) flow += discharge(s.y,lane)
      if (!flow) continue
      rate += flow
      x += flow*(site.x+.617*site.nx); z += flow*(site.z+.617*site.nz)
      sill = Math.min(sill,site.sill)
    }
    s.rate = 0
    if (rate) {
      s.x = cx+x/rate; s.z = cz+z/rate
      const rest = stored(sill,s), available = Math.max(0,s.left-rest)
      // Round the last few millimetres into a receding film rather than
      // running the floor solver forever on an asymptotic dribble.
      const volume = Math.min(available,dt*Math.max(rate,Math.min(.023,available*4+.005)))
      packet.sites = s.sites; packet.y = s.y; packet.scale = volume/rate
      if (volume) {
        s.left = volume===available ? rest : s.left-volume
        s.rate = volume*hz*1000
        level()
        s.end = s.age+12
      }
    }
    // Cumulative litres which actually touched the slab. A well can empty
    // through a later side cut; follow its water to the floor without counting
    // it again. The ceiling samples this tracer, never debits the bath twice.
    s.seepage = Math.max(s.seepage,1000*(s.landed+Math.min(s.left,s.base)))
    if (s.landed) floor.advance()
    if (s.age>=s.end) s.active = false
  }
  function update(now,walls,base) {
    let dirty = false
    if (s.active) {
      const until = Math.floor((now-s.origin)*hz+1e-7)
      while (s.active && s.ticks<until) { tick(); dirty = true }
    }
    let lost = 0
    if (base.shards) {
      for (const q of base.shards) if (q.loose) lost++
    } else if (base.loose) lost = 1
    let bits = lost===(base.shards?.length ?? 1) ? 65536 : 0, changed = 0
    for (let i = 0; i < walls.length; i++) {
      const p = walls[i]
      if (!p.loose && !p.shards) continue
      let count = 0
      if (p.shards) {
        for (const q of p.shards) if (q.loose) count++
      } else count = 1
      if (count===(p.shards?.length ?? 1)) bits |= 1<<i
      if (s.lost[i]!==count) changed |= 1<<i
      s.lost[i] = count
    }
    if (!changed && bits===s.bits && lost===s.foot) return dirty
    if (!s.active) s.origin = now-s.age
    if (lost!==s.foot) {
      s.wells = recesses(base)
      s.foot = lost; s.from = s.base; s.recess = 0
      for (const well of s.wells) s.recess += well.depth.at(-1)
      s.born = s.age; s.u = s.v = 0
    } else if (lost) {
      // New openings may lower the spill height of a well. Older snapshots
      // retain their own thresholds and immutable measured depth tables.
      s.wells = s.wells.map(w => ({...w,sill:bottom}))
    }
    const sites = []
    for (let i = 0; i < walls.length; i++) if (s.lost[i]) {
      const holes = openings(walls[i],i,sections[i],s.wells,s.sites,s.age)
      for (const m of holes) {
        sites.push(m)
        if (changed & (1<<i) && m.fresh) { s.u = m.x+.45*m.nx; s.v = m.z+.45*m.nz }
      }
    }
    s.bits = bits; s.sites = sites; s.pulse = s.age
    floor.open(bits)
    s.active = true; s.end = Math.max(s.end,s.age+2.4)
    return true
  }
  function status() {
    floor.measure()
    const sites = [], lips = []
    for (const m of s.sites) {
      const age = s.age-m.born, wet = s.y>m.sill+1e-9 && m.lanes.length>0 && age>=fallTime/3
      const {side,width,sill,y,top} = m
      const r = jacketRadius(y)
      sites.push({side,width,sill,y,top,age,wet,x:cx+m.x+r*m.nx,z:cz+m.z+r*m.nz})
      for (const [edge,v] of [m.left,m.right].entries()) {
        lips.push({side,edge,x:cx+v.x+r*v.nx,z:cz+v.z+r*v.nz,wet})
      }
    }
    if (s.wells.length) sites.push({side:'base',x:cx,z:cz,age:s.age-s.born})
    return { active:s.active, litres:(capacity-s.left)*1000, remaining:s.left*1000, landed:s.landed*1000,
      seepage:s.seepage, recessLitres:s.recess*1000, belowBedLitres:Math.min(s.base,s.left)*1000,
      wells:s.wells.map(w => ({litres:w.depth.at(-1)*1000,sill:w.sill})),
      level:s.y, rate:s.rate, breaches:sites.length, sites, lips, ...floor.status() }
  }
  function snapshot() {
    return { ...s, lost:s.lost.slice(), airborne:s.rate || flight.some(p => p.scale) ? flight.map(p => ({...p})) : null,
      field:s.landed ? floor.field.slice() : null }
  }
  function restore({field,airborne,lost,...state}) {
    Object.assign(s,state); s.lost.set(lost)
    floor.open(s.bits)
    for (let i = 0; i < flight.length; i++) {
      if (airborne) Object.assign(flight[i],airborne[i])
      else { flight[i].scale = 0; flight[i].sites = null }
    }
    if (field) floor.field.set(field); else floor.field.fill(0)
  }
  return { s, floor, update, status, snapshot, restore }
}
