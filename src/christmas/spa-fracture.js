// The shell cutter lives with the lazily loaded bath. The physics module is
// also in the downstairs bundle: do not pull the spa or its worker into it.
export function breakBath(p, hit, rng, context) {
  if (!p.winter.cutBath || (p.loose && !p.shards)) return false
  return p.winter.cutBath(p,hit,rng,context)
}

// Intersect this particular surviving interval with the actual top edges of
// the standing wall. A pin-point contact cannot hold up a heavy rolled lip.
function seated(q, wall) {
  if (!wall.shards) return !wall.loose
  const [a,b] = q.mesh.geometry.userData.interval, width = wall.mesh.geometry.userData.span
  const need = Math.min(.032,.22*(b-a)*width)
  let overlap = 0
  for (const c of wall.shards) if (!c.loose) {
    let lo = b*width, hi = a*width
    for (const [u,y] of c.mesh.geometry.userData.patch) if (y>=.609-1e-7) {
      lo = Math.min(lo,u); hi = Math.max(hi,u)
    }
    overlap += Math.max(0,Math.min(hi,b*width)-Math.max(lo,a*width))
    if (overlap>=need) return true
  }
  return false
}

export function settleBath(p, standing, hit, rng, {kick}) {
  if (!p.shards || !standing.length || !p.winter.key.startsWith('spa-tub-rim-')) return false
  for (const q of p.shards) if (!q.loose && !seated(q,standing[0])) {
    kick(q,hit,rng,false)
    hit.broken++
  }
  return true
}

// A nozzle is fixed to the *liner*, not to the centre of the shell's box.
// The rolled coping can bridge a local hole; its anchors are on the top seam.
// Test the unwrapped skin, including on bends where a world AABB is misleading.
export function bathBearing(child, parent) {
  const key = child.winter.key
  if (key.startsWith('spa-grip-') && parent.winter?.key.startsWith('spa-tub-rim-')) {
    const offset = .2/parent.mesh.geometry.userData.span
    return () => {
      if (!parent.shards) return !parent.loose
      for (const q of parent.shards) if (!q.loose) {
        const [a,b] = q.mesh.geometry.userData.interval
        if (a<=.5-offset && b>=.5-offset || a<=.5+offset && b>=.5+offset) return true
      }
      return false
    }
  }
  if (!parent.winter?.key.startsWith('spa-tub-side-')) return
  if (key.startsWith('spa-tub-rim-')) return () => child.shards
    ? child.shards.some(q => !q.loose && seated(q,parent)) : seated(child,parent)
  const jet = key.startsWith('spa-jet-')
  if (!jet && !key.startsWith('spa-tub-flute-')) return
  return () => {
    if (!parent.shards) return !parent.loose
    if (!jet) return parent.shards.some(q => !q.loose)
    const width = parent.mesh.geometry.userData.span
    let fixed = 0
    for (let i = -2; i <= 2; i++) {
      const u = width*.5+.032*(i%2), y = .39+.018*(i-i%2)
      for (const q of parent.shards) {
        if (q.loose) continue
        const poly = q.mesh.geometry.userData.patch
        let inside = true
        for (let j = 0, a = poly.at(-1); j < poly.length; j++) {
          const b = poly[j]
          if ((b[0]-a[0])*(y-a[1]) < (b[1]-a[1])*(u-a[0])-1e-8) { inside = false; break }
          a = b
        }
        if (inside) { fixed++; break }
      }
    }
    return fixed >= 3
  }
}
