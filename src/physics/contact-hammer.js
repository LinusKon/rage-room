import {Vector3} from 'three';
const sat = x=>Math.max(0,Math.min(1,x))
const smooth = x=>{ x=sat(x); return x*x*(3-2*x) }
function pressureField({centre,normal,along,side,drive,depth,sign,free,bite,width,length,seed}) {
  const phase = (Math.imul(seed,2654435761)>>>0)*Math.PI/2147483648
  const rake=drive.dot(along), shear=drive.dot(side), p=new Vector3()
  return q=>{
    p.subVectors(q,centre)
    const s=p.dot(along), x=p.dot(side), h=p.dot(normal)
    const mask=(s < -length ? 1 : s>length ? 2 : 0) | (x < -1.28*width ? 4 : x>1.28*width ? 8 : 0) |
      (h <= -.95*depth ? 16 : 0)
    let set=0
    if (!mask) {
      const u=s/length, y=x/width
      const axis = x-.0008*Math.sin(112*s+phase)-.00046*Math.sin(289*s-phase)-.035*s*shear
      const lane = axis/.0031+phase
      const fibre = Math.sin(lane*6.28+.41*Math.sin(149*s))
      const snap = .78+.13*Math.sin(8.4*lane+Math.sign(s))+.09*Math.cos(4.1*lane-phase)
      const radius = Math.hypot((s/width-.21*rake)*.74,(y-.19*shear)*.94)
      const cup = smooth((1.12+.075*fibre-radius)/.63)
      const draw = smooth((snap-Math.abs(u)+.13*u*rake)/.24)*smooth((.87-Math.abs(y))/.55)
      const slit = smooth((1-Math.abs(u))/.38)*Math.exp(-((axis/(.0011+.0014*(1-u*u)))**2))
      const shoulder = free*smooth(sign*y+.45)*smooth((.75-Math.abs(u))/.32)
      // Stop short of the rear bevel. Keep the compression continuous
      // and monotone down the wall, even at the maximum depth of set.
      set=bite*Math.min(1.32,.62*cup+(.19+.125*fibre)*draw+.36*slit+.52*shoulder)*sat(1+h/(.9*depth))
    }
    return {q,s,x,h,mask,set,bed:set ? q.clone().addScaledVector(normal,-set) : q}
  }
}
export {pressureField};
