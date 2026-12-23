import {Vector3} from 'three';
function fracture(power, shear, phase, stock) {
  // Attenuate the bulb on a second bite rather than planing off its tip.
  const depth = Math.min(.001+.0035*power,stock/1.16)
  // Relief above one contact skin preloads the loose chip's support hull
  // against the bed. Extra work extends the wave train, not its height.
  const relief = Math.min(.105*depth,.00016)
  const tilt = Math.atan2(shear.y,shear.x)+.18*Math.sin(phase)
  const along = Math.cos(tilt), across = Math.sin(tilt)
  const lead = .10+.18*Math.min(1,Math.hypot(shear.x,shear.y))
  const bend = .22*Math.cos(phase), rake = .16*Math.sin(phase)
  return (x,y)=>{
    const a = x*along+y*across, b = y*along-x*across-a*(rake+bend*a)
    const run = a/Math.max(.72,1+lead*a)
    const angle = Math.atan2(b,run)
    const fringe = .12*Math.sin(5*angle+phase)+.075*Math.sin(9*angle-phase)+.045*Math.cos(15*angle+phase)
    const radius2 = run*run+b*b
    const r2 = radius2*(1+Math.min(1,radius2)*fringe)
    const wave = Math.hypot(a+.19,b*1.15)
    const bulb = .32*Math.exp(-9*wave*wave)
    const ripple = relief*Math.sin(15*wave-.6)*Math.exp(-1.15*wave)
    return depth*(.77*(1-r2)+bulb)+ripple
  }
}
export {fracture};
