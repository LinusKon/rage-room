// 24 fps motion studies. Release to extension, frame numbers inclusive.
// Cumulative absolute luma change at 25, 50, 75% of each observed interval.
// A screen-space timing guide, not reconstructed joint angles. The rig and
// the game clock still decide where and exactly when contact is possible.
const curves={
  chop:     [0,.286,.590,.821,1], // 29–39
  sweep:    [0,.253,.581,.848,1], // 34–47
  thrust:   [0,.330,.687,.877,1], // 14–24
  jab:      [0,.251,.623,.869,1], // 27–32
  straight: [0,.265,.599,.915,1], // 44–50
  hook:     [0,.246,.586,.892,1], // 40–47
  upper:    [0,.308,.699,.957,1], // 40–49
  diagonal: [0,.275,.591,.837,1], // 22–30
  return:   [0,.222,.513,.803,1], // 36–47
};
// Monotone Hermite slopes: no overshoot, stationary at the two pose keys.
const slope=(a,b)=>2*a*b/(a+b);
export function extension(name,t){
  if(t<=0)return 0;
  if(t>=1)return 1;
  const p=curves[name],i=Math.floor(4*t),u=4*t-i,d=p[i+1]-p[i];
  const left=i?slope(p[i]-p[i-1],d):0,right=i<3?slope(d,p[i+2]-p[i+1]):0;
  return p[i]+d*u*u*(3-2*u)+u*(1-u)*((1-u)*left-u*right);
}
