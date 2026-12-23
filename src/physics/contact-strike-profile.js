import { Vector3 } from 'three'
const hammer = Object.freeze({ pressure:1, impulse:1, spread:1, radius:.017 })
const bat = Object.freeze({ pressure:.64, impulse:1.22, spread:1.6 })
const projectile = Object.freeze({ pressure:1.85, impulse:.21, spread:.12, radius:.0065 })
const axe = Object.freeze({ pressure:1.24, impulse:.91, spread:.54, halfEdge:.044 })
const knife = Object.freeze({ pressure:.23, impulse:.18, spread:.22, halfEdge:.028 })
const yielding = new Set(['bread','organic','foam','paper','fabric'])
const axeSoft = Object.freeze({ ...axe, pressure:1.39 })
const knifeSoft = Object.freeze({ ...knife, pressure:1.14 })
const knifeWood = Object.freeze({ ...knife, pressure:.36 })
const knifePolymer = Object.freeze({ ...knife, pressure:.45 })
export function strikeProfile(striker,kind) {
  if (striker === 'projectile') return projectile
  if (striker === 'knife') {
    if (kind === 'wood') return knifeWood
    if (kind === 'plastic') return knifePolymer
    return yielding.has(kind) ? knifeSoft : knife
  }
  if (striker === 'axe') return yielding.has(kind) ? axeSoft : axe
  return striker === 'bat' ? bat : hammer
}
export function bladeAxis(edge,normal,size) {
  if (!normal.lengthSq()) return null
  const axis = new Vector3()
  if (edge) {
    axis.fromArray(edge).normalize().projectOnPlane(normal)
    return axis.lengthSq() >= 1e-12 ? axis.normalize() : null
  }
  let best = 0, index = 0
  for (let i=0; i<3; i++) {
    const span = size[i]**2*(1-normal.getComponent(i)**2)
    if (span>best) { best=span; index=i }
  }
  return axis.setComponent(index,1).projectOnPlane(normal).normalize()
}
