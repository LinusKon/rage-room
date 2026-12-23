import {BufferAttribute,Vector3} from 'three';
import {fragment,section,stock} from './loft-brittle-stock.js';

// These shells are thinner than the host's minimum solid cut. Grow a crack
// across the actual triangles of the lacquer instead. Weld only for routing:
// the original UVs on the two sides of a printed seam remain independent.
export function baubleCuts(p,at,rng,hit){
  const source=stock(p.mesh.geometry),ids=source.indices;
  // The original shell has paired outer and reversed inner triangles. Read
  // the depth and the silvering of this particular finish, not a glass fill.
  const sample=stock(p.cuts[0]);
  const back=sample.at(sample.indices[5]),depth=back.p.distanceTo(sample.at(sample.indices[0]).p);
  const weld=new Map(),nodes=[];
  function node(i){
    if(nodes[i])return nodes[i];
    const a=source.at(i),key=`${a.p.x}:${a.p.y}:${a.p.z}`;
    if(!weld.has(key))weld.set(key,weld.size);
    const b={p:a.p.clone().addScaledVector(a.n,-depth),n:a.n.clone().negate(),uv:a.uv,c:back.c,outside:0};
    return nodes[i]={a,b,id:weld.get(key)};
  }
  const faces=[],open=new Map(),stride=p.mesh.geometry.attributes.position.count;
  for(let j=0;j<ids.length;j+=3){
    const vertices=[node(ids[j]),node(ids[j+1]),node(ids[j+2])];
    const normal=new Vector3();
    const face={vertices,normal,adjacent:[]};
    faces.push(face);
    for(let k=0;k<3;k++){
      const a=vertices[k],b=vertices[(k+1)%3],key=Math.min(a.id,b.id)*stride+Math.max(a.id,b.id);
      normal.add(a.a.n);
      const other=open.get(key);
      if(!other)open.set(key,{face,k});
      else{
        face.adjacent[k]=other.face;other.face.adjacent[other.k]=face;
        open.delete(key);
      }
    }
    normal.normalize();
  }
  // A spiral about the strike pole puts several small chips under the cane
  // and fewer, wider flakes round the back. Flood from all seeds at once;
  // every fragment has a continuous path back to its first triangle.
  const pole=new Vector3().subVectors(at,p.center).normalize();
  const u=new Vector3().setComponent(Math.abs(pole.y)<.9?1:0,1).projectOnPlane(pole).normalize();
  const v=new Vector3().crossVectors(pole,u),direction=new Vector3();
  // A drop from a branch splits the shell. A concentrated blow pulverises
  // more of the contact patch. Don't simulate 39 mallet strikes in a fire.
  const seeds=hit.landing?5:hit.tool==='mallet'?15:10;
  const queue=[],pieces=[],phase=rng()*Math.PI*2,count=seeds+Math.floor(4*rng());
  for(let i=0;i<count;i++){
    const t=1-2*(i/(count-.5))**1.55,r=Math.sqrt(1-t*t),a=phase+i*2.39996+.54*(rng()-.5);
    direction.copy(pole).multiplyScalar(t).addScaledVector(u,r*Math.cos(a)).addScaledVector(v,r*Math.sin(a));
    let seed,best=-Infinity;
    for(const face of faces)if(!face.piece){
      const d=face.normal.dot(direction);
      if(d>best){best=d;seed=face}
    }
    seed.piece=fragment();pieces.push(seed.piece);queue.push(seed);
  }
  for(let i=0;i<queue.length;i++){
    const {vertices:[a,b,c],adjacent,piece}=queue[i];
    piece.tri(a.a,b.a,c.a);piece.tri(c.b,b.b,a.b);
    for(const other of adjacent)if(!other.piece){other.piece=piece;queue.push(other)}
  }
  for(const {vertices,adjacent,piece} of faces)for(let k=0;k<3;k++){
    const a=vertices[k],b=vertices[(k+1)%3],other=adjacent[k].piece;
    if(a.id>b.id||piece===other)continue;
    section(piece,back.c,b.a,a.a,a.b,b.b);
    section(other,back.c,a.b,a.a,b.a,b.b);
  }
  return pieces.map(piece=>{
    const g=piece.finish();
    g.setAttribute('partId',new BufferAttribute(new Uint16Array(g.attributes.position.count).fill(p.index),1));
    return g;
  });
}
