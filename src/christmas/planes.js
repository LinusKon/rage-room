import * as T from 'three';
import {createRng} from '../util/rng.js';

// The original plane trees have a permanent armature (bark and lichen),
// leaf volumes and a triangle per summer spray. In winter the spray triangles
// would hang in space. Recover the real fork each grew from and continue the
// branch in wood, with a broken ridge of snow on the upper side.
export function planeTrees(model,wood){
  const random=createRng(50461),sprays=[];
  const a=new T.Vector3(),b=new T.Vector3(),tip=new T.Vector3();
  for(const g of wood){
    const {position,uv}=g.attributes,index=g.index.array;
    let written=0;
    for(let i=0;i<index.length;i+=3){
      const first=index[i],last=index[i+2];
      const swatch=Math.floor(uv.getX(first)*8)+8*Math.floor(uv.getY(first)*8);
      const x=position.getX(first),z=position.getZ(first);
      // Keep the low hedges and window boxes elsewhere in the street atlas.
      const crown=Math.abs(x)<13.5&&z> -13&&z<16&&position.getY(first)>-14;
      if(crown&&swatch>=24&&swatch<=30)continue;
      if(swatch===20&&Math.abs(uv.getX(last)*8%1-.5)<.001){
        // Only a triangular spray has a centred UV tip. Its root is 39% out
        // along the spray and its tip continues another 19 cm beyond the bud.
        a.fromBufferAttribute(position,first);
        b.fromBufferAttribute(position,index[i+1]);
        tip.fromBufferAttribute(position,last);
        a.lerp(b,.5);
        const length=a.distanceTo(tip),stem=(length-.19)/.61;
        a.lerp(tip,-.39*stem/length);
        sprays.push(a.x,a.y,a.z,tip.x,tip.y,tip.z);
        continue;
      }
      index[written++]=first;index[written++]=index[i+1];index[written++]=last;
    }
    g.setIndex(new T.BufferAttribute(index.subarray(0,written),1));
  }

  // Four rings form a crooked taper. A second, smaller taper forks off at
  // one of its bends. One batch for the entire court, not a mesh per twig.
  const count=sprays.length/6;
  const xyz=new Float32Array(count*24*3),colors=new Uint8Array(xyz.length);
  const faces=new Uint16Array(count*4*4*6);
  const axis=new T.Vector3(),across=new T.Vector3(),sky=new T.Vector3();
  let vertices=0,indices=0;
  function ring(center,r,cap,connect){
    const base=vertices;
    for(let i=0;i<4;i++){
      const side=i===0?-1:i===2?1:0;
      const h=i===1?1+cap*1.55:i===3?-1:0;
      const color=i===1?16+cap*89:i===0?9:4;
      const j=3*vertices++;
      xyz[j]=center.x+r*(across.x*side+sky.x*h);
      xyz[j+1]=center.y+r*sky.y*h;
      xyz[j+2]=center.z+r*(across.z*side+sky.z*h);
      colors[j]=color*.67;colors[j+1]=color*.85;colors[j+2]=color*1.29;
      if(connect){
        const s=base+i,t=base+(i+1)%4;
        faces[indices++]=s-4;faces[indices++]=t-4;faces[indices++]=t;
        faces[indices++]=s-4;faces[indices++]=t;faces[indices++]=s;
      }
    }
  }
  function aim(start,end){
    axis.subVectors(end,start).normalize();
    across.set(axis.z,0,-axis.x).normalize();
    sky.crossVectors(axis,across);
    return Math.max(0,1-Math.abs(axis.y)*1.24);
  }
  const bend=new T.Vector3(),bud=new T.Vector3();
  for(let i=0;i<sprays.length;i+=6){
    a.fromArray(sprays,i);tip.fromArray(sprays,i+3);
    const r=.009+.009*random();
    const snow=aim(a,tip)*(.35+.65*random());
    bend.lerpVectors(a,tip,.32).addScaledVector(across,(random()-.5)*.16);
    b.lerpVectors(a,tip,.71).addScaledVector(across,(random()-.5)*.21);
    b.y+=.1*(random()-.37);
    ring(a,r,snow*.6,false);
    ring(bend,r*.83,snow,true);
    ring(b,r*.55,snow*random(),true);
    ring(tip,.002,0,true);
    const fork=random()<.5?bend:b;
    bud.lerpVectors(fork,tip,.69).addScaledVector(across,(random()>.5?1:-1)*(.09+.29*random()));
    bud.y+=.02+.21*random();
    const rim=aim(fork,bud);
    ring(fork,r*.48,rim*.34,false);
    ring(bud,.0015,0,true);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(xyz,3));
  geometry.setAttribute('color',new T.BufferAttribute(colors,3,true));
  geometry.setIndex(new T.BufferAttribute(faces,1));
  const tree=new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  tree.name='courtyard';tree.renderOrder=2;model.add(tree);
}
