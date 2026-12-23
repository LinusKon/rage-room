// Balance and contact shadow both use the actual foot ring, not the widest
// part of a wine bowl. Rest geometry is already in apartment coordinates.
const feet=new WeakMap();
export function footOf(child){
  let foot=feet.get(child);
  if(foot)return foot;
  const v=child.mesh.geometry.attributes.position,floor=child.box.min.y+.002;
  let left=Infinity,right=-Infinity,near=Infinity,far=-Infinity;
  for(let i=0;i<v.count;i++)if(v.getY(i)<=floor){
    left=Math.min(left,v.getX(i));right=Math.max(right,v.getX(i));
    near=Math.min(near,v.getZ(i));far=Math.max(far,v.getZ(i));
  }
  foot={x:(left+right)/2,z:(near+far)/2,rx:.44*(right-left),rz:.44*(far-near)};
  feet.set(child,foot);
  return foot;
}

// In the SAME two-channel atlas as the floor: to its right, the address
// of each horizontal receiver by partId; below it, a separate chart for
// each occupied top. Three tiers of a cake stand must not share a shadow.
const width=512,scale=76,step=16;
const start=a=>Math.floor((a*scale-1)/step);
const end=a=>Math.ceil((a*scale+1)/step);

export function settingsShade(parts,level){
  const groups=new Map(),first=parts[0].index;
  for(const child of parts){
    const mounts=child.winter.supports;
    if(mounts.length!==1)continue;
    const host=parts[mounts[0]-first];
    if(!host)continue;
    const {x,y,z}=host.size,{min,max}=host.box,h=max.y-level;
    if(h<.14||h>1.7||Math.min(x,z)<.18||y>.4*Math.min(x,z)||
      Math.abs(child.box.min.y-max.y)>.016||child.winter.type==='upholstery')continue;
    let row=groups.get(host);
    if(!row){
      const i=start(min.x),j=start(min.z);
      groups.set(host,row={i,j,n:end(max.x)-i,m:end(max.z)-j,host,feet:[]});
    }
    row.feet.push({child,foot:footOf(child),seated:true});
  }
  const rows=[...groups.values()].sort((a,b)=>b.m-a.m);
  let i=0,j=320/step,line=0;
  for(const row of rows){
    if(i+row.n>width/step){j+=line;i=line=0}
    row.x=i*step;row.y=j*step;
    row.u=i-row.i;row.v=j-row.j;
    if(row.n>width/step||Math.abs(row.u)>127||Math.abs(row.v)>127)throw Error('5B tabletop outside contact atlas');
    i+=row.n;line=Math.max(line,row.m);
  }
  const height=(j+line)*step,pixels=new Uint8Array(width*height*2);
  function stamp(row,foot,blur,power){
    const x=foot.x*scale+row.u*step,z=foot.z*scale+row.v*step;
    const rx=foot.rx*scale,rz=foot.rz*scale;
    const x0=Math.max(row.x,Math.floor(x-rx-blur)),x1=Math.min(row.x+row.n*step,Math.ceil(x+rx+blur));
    const y0=Math.max(row.y,Math.floor(z-rz-blur)),y1=Math.min(row.y+row.m*step,Math.ceil(z+rz+blur));
    const invX=1/(rx+blur),invZ=1/(rz+blur),edge=1+Math.min(rx,rz)/blur;
    for(let v=y0;v<y1;v++){
      const dz=(v+.5-z)*invZ;
      for(let u=x0;u<x1;u++){
        const dx=(u+.5-x)*invX,t=Math.min(1,Math.max(0,1-dx*dx-dz*dz)*edge);
        const at=(v*width+u)*2;
        pixels[at]=Math.max(pixels[at],t*t*(3-2*t)*power);
      }
    }
  }
  function update(){
    let changed=false;
    for(const row of rows){
      // A breached top still receives contact shadows on the seated
      // banks. The rest-space test below rejects any that went flying.
      const intact=!row.host.ash&&(!row.host.loose||!!row.host.shards?.length);
      let dirty=row.intact!==intact;
      row.intact=intact;
      if(intact)for(const item of row.feet){
        const p=item.child;
        const seated=!p.ash&&(!p.loose||p.winter.type==='vessel'&&!!p.shards?.some(
          q=>!q.loose&&q.mesh.geometry.boundingBox.min.y<=p.box.min.y+.001));
        if(seated!==item.seated){item.seated=seated;dirty=true}
      }
      if(!dirty)continue;
      changed=true;
      const id=row.host.index,at=((id>>8)*width+240+(id&255))*2;
      pixels[at]=intact?128+row.u:0;pixels[at+1]=128+row.v;
      if(!intact)continue;
      for(let v=row.y;v<row.y+row.m*step;v++){
        const begin=(v*width+row.x)*2;
        pixels.fill(0,begin,begin+row.n*step*2);
      }
      for(const {seated,foot,child:p} of row.feet)if(seated){
        const glass=p.base.transparent;
        stamp(row,foot,1.4,glass?113:208);
        stamp(row,foot,1.7+scale*Math.min(.105,.16*p.size.y+.18*Math.min(p.size.x,p.size.z)),glass?46:108);
      }
    }
    return changed;
  }
  update();
  return {width,height,pixels,update};
}

export const seatedShadow=`
  if(y>.09&&y<1.75&&worldN.y>.32){
    int id=int(partNumber+.5);
    vec2 address=texelFetch(loftShade,ivec2(240+(id&255),id>>8),0).rg;
    if(address.x>0.){
      vec2 at=restPoint.xz*${scale}.+(255.*address-128.)*${step}.;
      float foot=textureLod(loftShade,at/vec2(textureSize(loftShade,0)),0.).r;
      // Shards keep the original ID. A severed lip cannot take its old
      // neighbours' shadows along with it when it falls off the table.
      foot*=smoothstep(.32,.93,worldN.y)*(1.-smoothstep(.012,.062,distance(roomPoint,restPoint)));
      contact=max(contact,foot);shade=max(shade,foot);
    }
  }`;
