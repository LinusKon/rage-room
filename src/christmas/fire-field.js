import * as T from 'three';
import {createRng} from '../util/rng.js';
import small from '../../content/christmas/flame.webp?url';
import crown from '../../content/christmas/crown.webp?url';

// The third axis is time. Trilinear filtering interpolates the moving
// contour and the loop seam without uploading a frame on each draw.
async function motion(url){
  const image=await new T.ImageLoader().loadAsync(url);
  const w=image.width/8,h=image.height/8,pixels=new Uint8Array(w*h*64);
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=8*h;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  for(let row=0;row<8;row++){
    for(let i=0;i<8;i++)ctx.drawImage(image,i*w,row*h,w,h,0,i*h,w,h);
    const {data}=ctx.getImageData(0,0,w,8*h);
    for(let i=0,k=row*8*w*h;i<data.length;i+=4)pixels[k++]=data[i];
  }
  const field=new T.Data3DTexture(pixels,w,h,64);
  field.format=T.RedFormat;field.wrapS=field.wrapT=field.wrapR=T.RepeatWrapping;
  field.minFilter=field.magFilter=T.LinearFilter;field.needsUpdate=true;
  return field;
}

// Bake the curl of a periodic vector potential into RGB. Independent
// offsets in one scalar field give the three components; A stays available
// for oxygen variation. The shader gets a rolling eddy in one filtered tap.
function airField(){
  const random=createRng(2544),data=new Uint8Array(4*64**3);
  const rgb=new Uint8ClampedArray(data.buffer);
  for(let i=3;i<data.length;i+=4)data[i]=256*random();
  const a=(x,y,z)=>data[4*((x&63)+64*(y&63)+4096*(z&63))+3];
  let i=0;
  for(let z=0;z<64;z++)for(let y=0;y<64;y++)for(let x=0;x<64;x++,i+=4){
    const u=z+11,v=z+29,w=z+47;
    rgb[i]=127.5+.49*(a(x,y+1,w)-a(x,y-1,w)-a(x,y,v+1)+a(x,y,v-1));
    rgb[i+1]=127.5+.49*(a(x,y,u+1)-a(x,y,u-1)-a(x+1,y,w)+a(x-1,y,w));
    rgb[i+2]=127.5+.49*(a(x+1,y,v)-a(x-1,y,v)-a(x,y+1,u)+a(x,y-1,u));
  }
  const air=new T.Data3DTexture(data,64,64,64);
  air.wrapS=air.wrapT=air.wrapR=T.RepeatWrapping;
  air.magFilter=air.minFilter=T.LinearFilter;air.needsUpdate=true;
  return air;
}

export async function fireFields(){
  const [flame,tree]=await Promise.all([motion(small),motion(crown)]);
  return {flame,tree,air:airField()};
}

// Render cache only. No gas cell can ignite a part. The stock and embers
// stay in the surface simulation, even if a burning fragment is carried away.
// The two lattices share world coordinates. Fine: reaction strength and the
// fraction lofted off the fuel. Coarse: soot, which spreads much further.
// Each voxel packs two ticks; both uploads total 1,451,392 bytes per revision.
const nx=92,ny=32,nz=116,ceiling=2.735;
const origin=new T.Vector3(-2.75,-.25,-5.25),extent=new T.Vector3(11.5,3.25,14.5);
const density=nx/extent.x,vertical=ny/extent.y;

// Relative width, volatile fraction, soot yield. The stock's own height
// and instantaneous burning area still set the size and supply of the fire.
const profiles={
  needles:[1.19,.91,.88],resin:[.91,.81,.96],greens:[.89,.68,.73],
  paper:[.83,.98,.48],cloth:[.97,.75,.91],wool:[1.11,.43,.94],
  parquet:[1.03,.32,.45],timber:[.95,.47,.63],polymer:[.86,.54,1],
};

function lattice(w,h,d,coarse){
  const words=coarse?new Uint16Array(w*h*d):new Uint32Array(w*h*d);
  const data=new Uint8Array(words.buffer),stride=coarse?2:4;
  const map=new T.Data3DTexture(data,w,h,d);
  if(coarse)map.format=T.RGFormat;
  map.magFilter=map.minFilter=T.LinearFilter;
  // History occupies the trailing byte(s). Shift just the dirty z slabs,
  // including the oldest one that must now disappear from the texture.
  let first=d,end=0;
  function advance(box,interpolate){
    const from=Math.max(0,Math.floor((box.min.z-origin.z)*d/extent.z));
    const to=Math.min(d,Math.ceil((box.max.z-origin.z)*d/extent.z));
    const start=Math.min(first,from)*w*h,stop=Math.max(end,to)*w*h;
    if(interpolate){
      const shift=stride*4;
      for(let i=start;i<stop;i++)words[i]<<=shift;
    }else words.fill(0,start,stop);
    first=from;end=to;
  }
  // Hoist the row falloff and let the strongest local source win,
  // independent of chart count.
  function disc(x,j,z,r,power,loft){
    const x0=Math.max(0,Math.ceil(x-r)),x1=Math.min(w-1,Math.floor(x+r));
    const z0=Math.max(0,Math.ceil(z-r)),z1=Math.min(d-1,Math.floor(z+r));
    const falloff=power/(r*r);
    for(let k=z0;k<=z1;k++){
      const row=power-(k-z)*(k-z)*falloff;
      let idx=stride*(x0+w*(j+h*k));
      for(let i=x0;i<=x1;i++,idx+=stride){
        const v=row-(i-x)*(i-x)*falloff;
        if(v>data[idx]){
          data[idx]=v;
          if(!coarse)data[idx+1]=v*loft;
        }
      }
    }
  }
  return {map,advance,disc};
}

export function gasGrid(){
  const heat=lattice(nx,ny,nz,false),soot=lattice(nx/2,ny/2,nz/2,true);
  const bounds=new T.Box3(),previous=new T.Box3(),edge=new T.Vector3();
  const low=new T.Vector3(),high=new T.Vector3();
  const uniforms={mixture:{value:heat.map},smog:{value:soot.map},origin:{value:origin},extent:{value:extent},
    low:{value:low},high:{value:high},interpolation:{value:1}};
  let interpolate=false;
  function clear(sequential){
    interpolate=sequential&&!bounds.isEmpty();
    heat.advance(bounds,interpolate);soot.advance(bounds,interpolate);
    previous.copy(bounds);bounds.makeEmpty();
  }
  function column(c,height,tree,centre){
    const {at,foot,flame,chart,salt}=c;
    const profile=profiles[chart.type],root=at.y+foot;
    const radius=(.137+.36*Math.min(.21,Math.max(chart.du,chart.dv)))*profile[0];
    const base=tree?.18:chart.thin==='y'?.064:.122;
    const cx=(at.x-origin.x)*density,cz=(at.z-origin.z)*density;
    const y=(root-origin.y)*vertical;
    // Lean with the local draft; detached stock follows its actual carrier.
    // The crown pulls in air horizontally, not at the roots of the branches.
    const dx=tree?.41*(centre.x-at.x):.12*salt-.041;
    const dz=tree?.41*(centre.z-at.z):.074-.15*((salt*5.31)%1);
    const intensity=255*flame;
    const y0=Math.max(0,Math.floor(y-base*vertical)),y1=Math.min(ny-1,Math.floor(y+height*vertical));
    for(let j=y0;j<=y1;j++){
      const above=(j+.5-y)/vertical,rise=Math.max(0,above),t=rise/height;
      const power=intensity*Math.min(1+above/base,1-.26*t-.74*t*t);
      if(power<1)continue;
      const pull=Math.min(1,rise)*density;
      // Entrained air widens the base before the column pinches off.
      // Keep the second channel near zero at the fuel, including paper.
      const width=radius*density*(1+.11*profile[1]+t*(.42-.88*t));
      heat.disc(cx-.5+dx*pull,j,cz-.5+dz*pull,width,power,.87*t+.13*profile[1]);
    }
    // Loft to the plaster even from a low fire. Smoke loses density on
    // the way up, then fans out where the upward velocity goes to zero.
    const strength=intensity*profile[2]*Math.min(1,.48+chart.du*chart.dv*17);
    const first=Math.max(0,Math.floor(.5*y));
    for(let j=first;j<ny/2;j++){
      const rise=(2*j+1-y)/vertical;
      if(rise<=0)continue;
      const cap=Math.min(1,Math.max(0,1-(ceiling-root-rise)*2.35));
      const veil=strength*Math.min(1,1.28*rise/height+.54*cap)*Math.min(1,1.13-.24*rise+.53*cap);
      const spread=radius+.06+.11*Math.min(1.7,rise)+.58*cap;
      const pull=.5*density*Math.min(1,rise);
      soot.disc(.5*cx-.5+dx*pull,j,.5*cz-.5+dz*pull,spread*density*.5,veil,0);
    }
    const span=1.17+Math.max(Math.abs(dx),Math.abs(dz));
    bounds.expandByPoint(edge.set(at.x-span,root-base-.16,at.z-span));
    bounds.expandByPoint(edge.set(at.x+span,ceiling,at.z+span));
  }
  function finish(centre,power){
    if(power>.001){
      const r=.66+1.72*power;
      bounds.expandByPoint(edge.set(centre.x-r,ceiling-1,centre.z-r));
      bounds.expandByPoint(edge.set(centre.x+r,ceiling,centre.z+r));
    }
    low.copy(bounds.min);high.copy(bounds.max);
    if(interpolate){low.min(previous.min);high.max(previous.max)}
    high.y=ceiling;
    heat.map.needsUpdate=soot.map.needsUpdate=true;
  }
  function blend(fraction){uniforms.interpolation.value=interpolate?fraction:1}
  return {uniforms,clear,column,finish,blend};
}
