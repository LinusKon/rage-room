import { Box3, Vector3 } from 'three'

const trim = /^ph-(?:base|crown|kick|cornice|panel)-/
const restBounds = new WeakMap()
const sqrtDishAspect = Math.sqrt(1.35)

function fade(t) {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
}

function slope(t) {
  return t > 0 && t < 1 ? 6 * t * (1 - t) : 0
}

const enamelled = role => role === 'fridgeDoor' || role === 'freezer'
const formed = part => trim.test(part?.winter?.key) || part?.kind === 'metal' && part.winter?.type === 'panel'

// A rounded cane end stretches the paint with the steel under it.
export function bluntSheet(part, hit) {
  return hit.tool === 'cane' && (enamelled(part.role) || formed(part))
}

export function sheetContact(mesh, strike, profile) {
  const part = mesh.userData.part, role = part?.role ?? strike.role
  const enamel = enamelled(role)
  if (!enamel && !formed(part)) return null

  let bounds = restBounds.get(mesh)
  if (!bounds) {
    bounds = (mesh.geometry.boundingBox ?? new Box3().setFromBufferAttribute(mesh.geometry.attributes.position)).clone()
    restBounds.set(mesh, bounds)
  }
  const size = bounds.getSize(new Vector3())
  const [depthAxis, shortAxis, longAxis] = [0, 1, 2].sort((a, b) => size.getComponent(a) - size.getComponent(b))
  const thickness = size.getComponent(depthAxis), span = size.getComponent(shortAxis)
  if (span < .065 || thickness > .14 || thickness > .42 * span) return null

  const { origin, dir } = strike.dent, center = origin.clone()
  const lo = bounds.min.getComponent(depthAxis), hi = bounds.max.getComponent(depthAxis)
  const front = center.getComponent(depthAxis) <= (lo + hi) / 2
  const n = new Vector3().setComponent(depthAxis, front ? 1 : -1)
  if (enamel) {
    // The native leaf has a rounded return and a recessed liner. Keep the
    // low-stretch skin in its rest plane even on a subsequent glancing hit.
    center.setComponent(depthAxis, front ? lo : hi)
  } else if (part && strike.localNormal && Math.abs(strike.localNormal.getComponent(depthAxis)) > .32) {
    // The upper skirting is extruded with angled faces, not a flat board.
    n.copy(strike.localNormal).normalize()
    if (n.dot(dir) < 0) n.negate()
  }
  const incidence = Math.min(1, Math.abs(dir.dot(n))), grazing = 1 - incidence
  const u = new Vector3().copy(dir).projectOnPlane(n)
  if (u.lengthSq() < .035) u.set(0, 0, 0).setComponent(longAxis, 1).projectOnPlane(n)
  u.normalize()
  const v = new Vector3().crossVectors(n, u)

  // Thin skins travel together through the gauge, then the set dies into
  // the air gap. Limiting each skin to its own half preserves the liner
  // even when the two sides are struck repeatedly at overlapping points.
  const gauge = enamel ? .0009 : .0012
  const back = Math.min(enamel ? .025 : .017, thickness * .48)
  if (back <= gauge) return null
  const outer = .011
  // The study loads a tall, free leaf. These doors and rails are small and
  // stiffened by their returns: the same work sets a tighter, deeper dish.
  const width = Math.min((enamel ? .068 : .047) * (profile.pressure < 1 ? 1.15 : 1.3), span * (enamel ? .34 : .76))
  const major = width * (1 + .52 * grazing), minor = width * (1 - .26 * grazing)
  const load = (.42 + .58 * incidence ** 1.4) * (.5 + .5 * profile.pressure)
  const depth = Math.min((back - gauge) * .84, width * (enamel ? .275 : .23)) * load
  const stile = enamel ? .032 : .004, feather = enamel ? .025 : .016
  return {
    center, n, u, v, major, minor, depth, gauge, back, outer, hardening: .55 * load,
    reach: center.distanceTo(origin) + Math.hypot(major, Math.max(outer, back)),
    // Inside one refinement budget. A denser grid would be halved as a whole.
    pitch: Math.max(.0043, minor / 9.6),
    // A second load in the same place deepens the creases already in the
    // sheet. Rotating the folds with the shot seed ironed them out again.
    turn: 7 * center.getComponent(longAxis) + 13 * center.getComponent(shortAxis),
    bend: .11 + .38 * grazing,
    crest: .09 + .22 * grazing,
    shortAxis, longAxis,
    left: bounds.min.getComponent(shortAxis) + stile,
    right: bounds.max.getComponent(shortAxis) - stile,
    bottom: bounds.min.getComponent(longAxis) + stile,
    top: bounds.max.getComponent(longAxis) - stile,
    feather,
  }
}

function fold(x, y, bend, crest, turn, dish) {
  const angle = Math.atan2(y, x)
  // No blow leaves a compass circle. Pull the rim in, never out: the edges
  // refined for this footprint end at its unit ellipse.
  const q = (x * x + y * y) * (1.21 + .13 * Math.sin(2 * angle + 1.7 * turn) + .08 * Math.sin(3 * angle - turn))
  if (q >= 1) return 0
  const toe = (1 - q) ** 2
  // The three buckles bend away from the centre and die at different
  // distances. Their displaced metal rises beside the bearing surface,
  // not in a circular ridge around the whole stamp.
  const a = Math.sin(1.5 * angle + turn + .39 * q + .26 * x)
  const gather = (Math.sqrt(a * a + .01) - .1) * q * toe
  // Crests hold just below the original plane while the valleys either
  // side stretch inward. Outward crests pierced the magnet-held postcard
  // on a repeated hit. Both core and valleys ease out at zero slope.
  const core = dish(1.33 * x, 1.33 * (y - bend * (x * x + .35 * x) * toe) / sqrtDishAspect, 1)
  return core * toe + (2.76 + 3.51 * q + 1.34 * y + crest * x * 3) * gather
}

export function pressSheet(geometry, wear, stamp, dish) {
  const { position, normal } = geometry.attributes
  const { center, n, u, v, major, minor, depth, gauge, back, outer, bend, crest, turn, hardening,
    shortAxis, longAxis, left, right, bottom, top, feather } = stamp
  const xScale = 1 / major, yScale = 1 / minor, edgeScale = 1 / feather
  const innerScale = 1 / (back - gauge), outerScale = 2 / outer
  const h = .002, diff = .5 / h
  let changed = false
  for (let i = 0; i < position.count; i++) {
    const set = 1 - wear[i]
    if (set <= 0) continue
    const p = position.getComponent(i, shortAxis), r = position.getComponent(i, longAxis)
    const a = Math.min(p - left, right - p) * edgeScale, b = Math.min(r - bottom, top - r) * edgeScale
    if (a <= 0 || b <= 0) continue
    const px = position.getX(i), py = position.getY(i), pz = position.getZ(i)
    const dx = px - center.x, dy = py - center.y, dz = pz - center.z
    const d = dx * n.x + dy * n.y + dz * n.z
    const layer = d < 0 ? (d + outer) * outerScale : (back - d) * innerScale
    if (layer <= 0) continue
    const x = (dx * u.x + dy * u.y + dz * u.z) * xScale
    const y = (dx * v.x + dy * v.y + dz * v.z) * yScale
    const q = x * x + y * y
    if (q >= 1) continue

    const fa = fade(a), fb = fade(b), fl = fade(layer), allow = fa * fb * fl
    const force = depth * set * set
    const f = fold(x, y, bend, crest, turn, dish), travel = force * f * allow
    wear[i] = Math.min(1, wear[i] + hardening * (1 - q) ** 2 * allow)
    position.setXYZ(i, px + n.x * travel, py + n.y * travel, pz + n.z * travel)

    // Cofactor of the local displacement gradient. UV splits see the same
    // field; dotting it with each authored normal retains intentional arrises.
    const gx = force * allow * (fold(x + h, y, bend, crest, turn, dish) - fold(x - h, y, bend, crest, turn, dish)) * diff * xScale
    const gy = force * allow * (fold(x, y + h, bend, crest, turn, dish) - fold(x, y - h, bend, crest, turn, dish)) * diff * yScale
    const gd = force * f * fa * fb * slope(layer) * (d < 0 ? outerScale : -innerScale)
    const gp = force * f * fb * fl * slope(a) * (p - left < right - p ? edgeScale : -edgeScale)
    const gr = force * f * fa * fl * slope(b) * (r - bottom < top - r ? edgeScale : -edgeScale)
    const gradX = gx * u.x + gy * v.x + gd * n.x + (shortAxis === 0 ? gp : longAxis === 0 ? gr : 0)
    const gradY = gx * u.y + gy * v.y + gd * n.y + (shortAxis === 1 ? gp : longAxis === 1 ? gr : 0)
    const gradZ = gx * u.z + gy * v.z + gd * n.z + (shortAxis === 2 ? gp : longAxis === 2 ? gr : 0)
    const nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i)
    const facing = nx * n.x + ny * n.y + nz * n.z
    const jac = 1 + n.x * gradX + n.y * gradY + n.z * gradZ
    const ax = jac * nx - facing * gradX, ay = jac * ny - facing * gradY, az = jac * nz - facing * gradZ
    const inv = 1 / Math.sqrt(ax * ax + ay * ay + az * az)
    normal.setXYZ(i, ax * inv, ay * inv, az * inv)
    changed = true
  }
  if (changed) {
    position.needsUpdate = normal.needsUpdate = true
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
  }
}
