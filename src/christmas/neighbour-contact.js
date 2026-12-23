import { Box3, Matrix4, Sphere, Triangle, Vector3 } from 'three'

// The union of a page's bind box under *all* its joint transforms contains
// every convex combination on that page. Never cull on the A-pose boxes.
// Only the narrow phase skins vertices, with Three's ordinary triangle test.
export function contactSkin(mesh) {
  const {geometry,skeleton,raycast}=mesh, pages=mesh.userData.pages
  const {position,skinIndex,skinWeight}=geometry.attributes, {bones,boneInverses}=skeleton
  const transforms=bones.map(()=>new Matrix4()), bind=new Box3(), bounds=new Box3(), piece=new Box3()
  const original=mesh.getVertexPosition, vertex=new Vector3(), weighted=new Vector3()
  // bruno.py exports identity bind axes and contiguous nonzero weights.
  // Precompose each joint once instead of multiplying two 4×4 matrices
  // for every corner visited by Three during a continuous spray stroke.
  function skinned(index,out){
    vertex.fromBufferAttribute(position,index)
    out.set(0,0,0)
    for(let i=0;i<4;i++){
      const weight=skinWeight.getComponent(index,i)
      if(!weight)break
      const joint=transforms[skinIndex.getComponent(index,i)]
      out.addScaledVector(weighted.copy(vertex).applyMatrix4(joint),weight)
    }
    // Match Three's operation order at shared edges. Moving the inverse
    // inside the weighted sum can round a vertex onto the other triangle.
    return out.applyMatrix4(mesh.bindMatrixInverse)
  }
  const sphere=mesh.boundingSphere=new Sphere(new Vector3(0,1,0),1.4), broad=new Sphere()
  mesh.raycast=(cast,hits)=>{
    const {ray}=cast
    if(!ray.intersectsSphere(broad.copy(sphere).applyMatrix4(mesh.matrixWorld)))return
    for(let i=0;i<bones.length;i++)transforms[i].multiplyMatrices(bones[i].matrixWorld,boneInverses[i])
    const {start,count}=geometry.drawRange
    let first=-1, end=0
    mesh.getVertexPosition=skinned
    try {
      for(const page of pages){
        bind.min.fromArray(page,1).multiplyScalar(.0001)
        bind.max.fromArray(page,4).multiplyScalar(.0001)
        bounds.makeEmpty()
        for(let i=7;i<page.length;i++)bounds.union(piece.copy(bind).applyMatrix4(transforms[page[i]]))
        if(ray.intersectsBox(bounds.expandByScalar(.00001))){
          if(first<0)first=end
        }else if(first>=0){
          geometry.setDrawRange(first,end-first)
          raycast.call(mesh,cast,hits)
          first=-1
        }
        end=page[0]
      }
      if(first>=0){geometry.setDrawRange(first,end-first);raycast.call(mesh,cast,hits)}
    }finally{
      mesh.getVertexPosition=original
      geometry.setDrawRange(start,count)
    }
  }
  const arm=bones.map(b=>/Arm|Hand|Roll/.test(b.name)), at=new Vector3()
  return ({object,face,barycoord})=>{
    if(object!==mesh)return {zone:'arm',side:-1} // Carving knife in his right hand.
    const {a,b,c}=face
    Triangle.getInterpolatedAttribute(position,a,b,c,barycoord,at)
    const nearest=barycoord.x>barycoord.y?(barycoord.x>barycoord.z?a:c):(barycoord.y>barycoord.z?b:c)
    const zone=arm[skinIndex.getX(nearest)]?'arm':at.y>1.42?'head':at.y>1.105?'chest':at.y>.7?'belly':'leg'
    return {zone,side:at.x<0?-1:1}
  }
}
