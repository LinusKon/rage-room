import {Vector3} from 'three';
function dish(dx, dy, radius) {
  const q = (dx*dx + 1.35*dy*dy)/(radius*radius)
  if (q >= 1) return 0
  const fold = (dy - .24*dx)/(.18*radius)
  return (1-q)**2 * (.74 + .26/(1+fold*fold))
}
export {dish};
