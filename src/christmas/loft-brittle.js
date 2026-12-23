import { Vector3 } from 'three'
import { createRng } from '../util/rng.js'
import { blend, disc, fragment, stock, tube } from './loft-brittle-stock.js'
import { globe, turned } from './loft-brittle-wall.js'

const china = Object.assign(new Vector3(.93,.885,.80),{ bisque:true }), crystal = new Vector3(.61,.86,.93)
const ice = new Vector3(.81,.98,1), brass = new Vector3(.55,.29,.115)

function part({ groups, copy }, first, last = first) {
  const piece = fragment()
  copy(piece,groups[first].start,groups[last].end)
  return piece
}

function handle(stock, group) {
  const piece = fragment()
  tube(stock,stock.groups[group],piece,stock.edge)
  return piece
}

// A fluorescent diffuser breaks across the stock, not into a long, hollow
// longitudinal wedge. Follow BoxGeometry's local X, even on the tilted ice.
function strip({ at, copy, random, edge }, count) {
  const axis = at(0).n, length = new Vector3().subVectors(at(0).p,at(4).p).dot(axis)
  const high = [0,2,3,1].map(at), low = []
  const sides = []
  for (let i = 8; i < 24; i++) {
    const v = at(i), end = new Vector3().subVectors(high[0].p,v.p).dot(axis) < length/2
    const p = v.p.clone().addScaledVector(axis,end ? 0 : length)
    const corner = high.findIndex(a => a.p.distanceToSquared(p) < 1e-10)
    if (!end) low[corner] = v
    sides.push({ v, corner, end })
  }
  const pieces = Array.from({ length:count },fragment)
  copy(pieces[0],6,12); copy(pieces.at(-1),0,6)
  const cuts = [low], runs = Array.from({length:count},()=>.32+1.36*random())
  const lengthSum = runs.reduce((a,b)=>a+b)
  let run = 0
  for (let i = 1; i < count; i++) {
    const t = (run+=runs[i-1])/lengthSum
    const tilt = .78*Math.min(runs[i-1],runs[i])/lengthSum
    const r = low.map((v,k) => blend(v,high[k],t+tilt*(random()-.5)))
    disc(pieces[i-1],r,edge); disc(pieces[i],r.slice().reverse(),edge)
    cuts.push(r)
  }
  cuts.push(high)
  for (let j = 0; j < 16; j += 4) {
    const face = sides.slice(j,j+4)
    for (let i = 0; i < count; i++) {
      const v = face.map(({ v, corner, end }) => {
        const p = cuts[i+Number(end)][corner].p
        const other = face.find(o => o.corner === corner && o.end !== end)
        return blend(v,other.v,v.p.distanceTo(p)/length)
      })
      pieces[i].quad(v[0],v[2],v[3],v[1])
    }
  }
  return pieces
}

function fairyLights(s) {
  const { groups, indices, at, copy } = s
  // Pear lights have a separate garland parent. Keep every bulb independent
  // rather than making one collider around the empty centre of the tree.
  const wire = groups.find(g => indices[g.start+2]-indices[g.start] === 1)
  if (!wire) return groups.map((_,i) => part(s,i))
  const base = indices[wire.start], stride = indices[wire.start+1]-base
  const steps = (wire.end-wire.start)/(6*(stride-1))
  const bulbs = groups.filter(g => g !== wire)
  // The two wired strings have the same order as their spline. Find the
  // actual sockets in arc length; equally spaced indices miss sagging wire.
  const sockets = bulbs.map(g => {
    const p = at(indices[g.start]).p, q = at(g.last).p
    const centre = new Vector3().lerpVectors(p,q,.5)
    let best = Infinity, j
    for (let i = 0; i <= steps; i++) {
      const d = centre.distanceToSquared(at(base+stride*i).p)
      if (d < best) { best = d; j = i }
    }
    return j
  })
  const pieces = [], span = Math.ceil(bulbs.length/10)
  let first = 0
  for (let i = 0; i < bulbs.length; i += span) {
    const k = Math.min(i+span,bulbs.length), piece = fragment()
    const last = k === bulbs.length ? steps : Math.round((sockets[k-1]+sockets[k])/2)
    tube(s,wire,piece,brass,first,last)
    copy(piece,bulbs[i].start,bulbs[k-1].end)
    pieces.push(piece); first = last
  }
  return pieces
}

function numeral(s) {
  const pieces = [], ends = []
  for (let i = 0; i < s.groups.length; i += 3) {
    const piece = fragment()
    // Only one terminal per joint. Turn its original half-bead into the
    // tangent frame of the tube: the old back hemisphere would protrude
    // inside the stroke and share edges with the new cross section.
    tube(s,s.groups[i],piece,s.edge,0,undefined,(piece,ring,colour,end) => {
      const g = s.groups[i+1+end], start = s.indices[g.start], pole = s.at(start)
      if (ends.some(p => p.equals(pole.p))) return disc(piece,ring,colour)
      ends.push(pole.p)
      const centre = new Vector3().lerpVectors(pole.p,s.at(g.last).p,.5)
      const axis = new Vector3().subVectors(ring[0].p,centre)
        .cross(new Vector3().subVectors(ring[1].p,centre)).normalize()
      const radius = pole.p.distanceTo(centre), n = ring.length
      // Reuse aligned bead vertices (including the silhouette extrema)
      // with their painted UVs. A quarter step keeps adjacent sites distinct.
      const aligned = Math.cos(Math.PI/(2*n))
      function terminal(normal, sample) {
        for (let j = start; j <= g.last; j++) {
          const v = s.at(j)
          if (v.n.dot(normal) >= aligned) return v
        }
        return { ...sample, n:normal, p:centre.clone().addScaledVector(normal,radius) }
      }
      const tip = terminal(axis,pole)
      const shoulder = ring.map((v,j) => {
        const normal = new Vector3().subVectors(v.p,centre).normalize().add(axis).normalize()
        return terminal(normal,s.at(start+n+1+j))
      })
      for (let j = 0; j < n; j++) {
        const k = (j+1)%n
        piece.quad(ring[j],ring[k],shoulder[k],shoulder[j])
        piece.tri(shoulder[j],shoulder[k],tip)
      }
    })
    pieces.push(piece)
  }
  return pieces
}

function lamp(s,key) {
  if (key === 'ph-5B') return numeral(s)
  if (/^(ph-fairies|salon-lights-|santa-fairy-)/.test(key)) return fairyLights(s)
  if (/^suite-(bar-light|high-light|hood-light)/.test(key)) return strip(s,8+Math.floor(s.random()*4))
  if (key === 'salon-opal') return turned(s).shade(.006)
  if (key.startsWith('suite-lamp')) return turned(s).shade(.002)
  const pieces = globe(s,key === 'suite-bar-moon' ? .004 : .0018)
  if (key.startsWith('santa-bulb-')) pieces.push(part(s,1,3)) // complete brass socket
  return pieces
}

function vessel(s,key) {
  if (key === 'salon-ice') return strip(s,2)
  const lathe = turned(s)
  if (key.startsWith('toast-ice-') || key.startsWith('suite-stopper')) return lathe.crystal(1)
  if (key.startsWith('suite-cap')) return lathe.crystal(2)
  if (key.startsWith('suite-goblet'))
    return lathe.open([[8,19],[9,18],[10,17],[11,16],[12,15],[13,14]],4)
  if (key === 'suite-fruit-dish') return lathe.open([[1,9],[2,8],[3,7],[4,6.25],[5,6]])
  if (key.startsWith('suite-saucer')) return lathe.open([[0,4],[.5,3.5],[1,3]])
  if (key.startsWith('suite-demi')) {
    const pieces = lathe.open([[1,7],[1.2,6],[1.6,5.5],[2,5],[3,4]])
    if (!s.trace) pieces.push(handle(s,3))
    return pieces
  }
  if (key.startsWith('suite-bowl')) return lathe.sealed(.008,3)
  if (key.startsWith('suite-jar')) return lathe.sealed(.007)
  if (key.startsWith('suite-decanter')) return lathe.sealed(.005)
  if (key.startsWith('suite-vintage')) {
    const pieces = lathe.sealed(.0033,16)
    // The wax seal belongs to the front of the paper label, not the cork.
    const seal = s.groups[3], p = s.at(s.indices[seal.start]).p
    const owner = pieces.reduce((a,b) => a.distance(p) <= b.distance(p) ? a : b)
    s.copy(owner,seal.start,seal.end)
    return pieces
  }
  if (key === 'santa-mug') return [...lathe.mug(),handle(s,3)]
  if (key === 'santa-brushes') {
    const pieces = lathe.open([[0,4],[.46,3.5],[1,3]])
    for (let i = 3; i < s.groups.length; i += 3) pieces.push(part(s,i,i+2))
    return pieces
  }
}

// These small enamel fittings are catalogued as panels but are assemblies,
// unlike architectural stone, glazing and worktops handled by live solvers.
function fitting(s,key) {
  if (key === 'lobby-handset') return [handle(s,0),part(s,1,3),part(s,4,6)]
  if (key === 'lobby-phone') return [part(s,0,2),part(s,3),part(s,4,11),part(s,12,19)]
  if (key === 'salon-stylus') {
    const needle = handle(s,9)
    s.copy(needle,s.groups[3].start,s.groups[8].end)
    return [part(s,0,2),needle]
  }
  const pieces = globe(s,.003)
  for (let i = 1; i < s.groups.length; i++) {
    const p = s.at(s.indices[s.groups[i].start]).p
    const owner = pieces.reduce((a,b) => a.distance(p) <= b.distance(p) ? a : b)
    tube(s,s.groups[i],owner,brass)
  }
  return pieces
}

export function brittlePieces({ key, type, kind }, geometry, trace) {
  if (type === 'panel' && !/^(lobby-phone$|lobby-handset$|salon-stylus$|spa-wing-)/.test(key)) return
  if (type !== 'lamp' && type !== 'vessel' && type !== 'panel') return
  // Decorative contents have glass as their picking material only.
  if (/^(salon-brandy|salon-nightcap|aperitivo-spritz|aperitivo-espresso-)/.test(key)) return
  let seed = 0
  for (const c of key) seed = Math.imul(seed,31)+c.charCodeAt(0)
  const s = stock(geometry)
  s.random = createRng(seed)
  s.edge = kind === 'ceramic' ? china : key.includes('-ice') ? ice : crystal
  if (trace) s.trace = trace
  return type === 'lamp' ? lamp(s,key) : type === 'vessel' ? vessel(s,key) : fitting(s,key)
}

export function brittleCuts(spec, geometry) {
  return brittlePieces(spec,geometry)?.map(p => p.finish())
}
