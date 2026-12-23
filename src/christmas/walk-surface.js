import {Vector3} from 'three';

// An assembled part (e.g. two legs and a rail) can have a much wider box
// than its timber. Only visit its triangles when the box sweep can matter.
// Clip to the walker's height *before* projecting: a lintel doesn't fill
// the doorway, and a sloping brace only blocks at its actual height.
const a=new Vector3(),b=new Vector3(),c=new Vector3();
const polygon=Array.from({length:5},()=>new Vector3());
function segment(u,v,low,high,n){
  if(u.y>=low&&u.y<=high)polygon[n++].copy(u);
  if(u.y<low&&v.y>low||u.y>high&&v.y<high){
    const y=u.y<low?low:high;
    polygon[n++].lerpVectors(u,v,(y-u.y)/(v.y-u.y));
  }
  if(v.y<low&&u.y>low||v.y>high&&u.y<high){
    const y=v.y<low?low:high;
    polygon[n++].lerpVectors(u,v,(y-u.y)/(v.y-u.y));
  }
  return n;
}

// Moving disc against each projected edge and its round end. Both clear
// endpoints can straddle a glancing hit; sampling the destination isn't enough.
export function sweepSurface(p,x,z,dx,dz,low,high,r,t){
  const {geometry,matrix}=p.mesh,fit=p.fit??matrix;
  const {index,attributes:{position}}=geometry;
  const count=index?index.count:position.count,v2=dx*dx+dz*dz,r2=r*r;
  const x0=Math.min(x,x+t*dx)-r,x1=Math.max(x,x+t*dx)+r;
  const z0=Math.min(z,z+t*dz)-r,z1=Math.max(z,z+t*dz)+r;
  let winding=0;
  for(let i=0;i<count;i+=3){
    a.fromBufferAttribute(position,index?index.getX(i):i).applyMatrix4(fit);
    b.fromBufferAttribute(position,index?index.getX(i+1):i+1).applyMatrix4(fit);
    c.fromBufferAttribute(position,index?index.getX(i+2):i+2).applyMatrix4(fit);
    if(Math.max(a.y,b.y,c.y)<low||Math.min(a.x,b.x,c.x)>x1||Math.max(a.x,b.x,c.x)<x0||
       Math.min(a.z,b.z,c.z)>z1||Math.max(a.z,b.z,c.z)<z0)continue;
    // A rewind may enclose the entire capsule in solid stock. Count oriented
    // crossings above it, using half-open edges so a shared seam counts once.
    if(!v2&&Math.max(a.y,b.y,c.y)>high){
      const ab=(b.x-a.x)*(z-a.z)-(b.z-a.z)*(x-a.x);
      const bc=(c.x-b.x)*(z-b.z)-(c.z-b.z)*(x-b.x);
      const ca=(a.x-c.x)*(z-c.z)-(a.z-c.z)*(x-c.x);
      const area=ab+bc+ca;
      if(area&&(ab>0||!ab&&(a.z>b.z||a.z===b.z&&a.x<b.x))===(area>0)&&
         (bc>0||!bc&&(b.z>c.z||b.z===c.z&&b.x<c.x))===(area>0)&&
         (ca>0||!ca&&(c.z>a.z||c.z===a.z&&c.x<a.x))===(area>0)&&
         (ab*c.y+bc*a.y+ca*b.y)/area>high)winding+=Math.sign(area);
    }
    if(Math.min(a.y,b.y,c.y)>high)continue;
    const n=segment(c,a,low,high,segment(b,c,low,high,segment(a,b,low,high,0)));
    let positive=false,negative=false;
    for(let k=0;k<n;k++){
      const u=polygon[k],v=polygon[k+1===n?0:k+1];
      const ex=v.x-u.x,ez=v.z-u.z,ox=x-u.x,oz=z-u.z;
      const side=ex*oz-ez*ox,len=ex*ex+ez*ez;
      if(!v2){
        const f=len?Math.min(1,Math.max(0,(ox*ex+oz*ez)/len)):0;
        if((ox-f*ex)**2+(oz-f*ez)**2<r2)return 0;
        positive||=side>0;negative||=side<0;
        continue;
      }
      const dot=-ox*dx-oz*dz;
      if(dot>0){
        const d=dot*dot-v2*(ox*ox+oz*oz-r2);
        if(d>0)t=Math.min(t,Math.max(0,(dot-Math.sqrt(d))/v2));
      }
      const rate=ex*dz-ez*dx;
      if(side*rate<0){
        const entry=Math.max(0,(Math.sign(side)*r*Math.sqrt(len)-side)/rate);
        if(entry>=t)continue;
        const along=(ox+dx*entry)*ex+(oz+dz*entry)*ez;
        if(along>=0&&along<=len)t=entry;
      }
    }
    if(!v2&&positive!==negative)return 0;
    if(!t)return 0;
  }
  return winding?0:t;
}
