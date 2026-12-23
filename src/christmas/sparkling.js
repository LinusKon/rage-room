import { DynamicDrawUsage, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, SphereGeometry } from 'three'
import { finish, turn } from './craft.js'
import { spun } from './salon-forms.js'

// Two pours, not two more glass solids. A loose flute sheds its contents;
// calculate the streams from simulation time so a rewind restores the pour.
export function sparkling(group, furniture, level, reduced) {
  const wine = finish(.105, .13, {transparent:true, opacity:.86, depthWrite:false, emissive:0x461a02})
  const glasses = [.641,.585].map((top,i)=>{
    const glass = furniture.get(`toast-flute-${i}`)
    const radius = i ? .032 : .034
    const profile = [[.013,.545],[.023,.557],[.032,.582]]
    if (!i) profile.push([.0358,.611])
    profile.push([radius,top,0xffc652],[radius-.001,top+.001,0xffebad],[radius-.002,top,0xffde84])
    const volume = new Mesh(spun(profile,0xf5ac30),wine)
    const {x,z} = glass.center
    volume.position.set(x,level,z)
    group.add(volume)
    return {glass,volume,x,z,top}
  })
  const perGlass=30, pose=new Object3D()
  const drops=new InstancedMesh(new SphereGeometry(1,6,4),new MeshStandardMaterial({color:0xffedb4,
    emissive:0x8f500e,roughness:.12,metalness:.23}),2*perGlass)
  drops.frustumCulled=false
  drops.instanceMatrix.setUsage(DynamicDrawUsage)
  group.add(drops)
  const table=furniture.get('salon-table'), ages=[-1,-1]
  let phase=0
  function draw(){
    let count=0
    for(let i=0;i<2;i++){
      const {x,z,top,volume}=glasses[i],t=ages[i]
      volume.visible=t<0
      if(t>.62)continue
      for(let j=0;j<perGlass;j++){
        const a=j*turn*.618+i, seed=(j*.3137)%1
        if(t<0){
          const v=(phase*(.83+seed)+j*.781)%1, r=.006+.01*seed
          pose.position.set(x+r*Math.cos(a),level+.557+v*(top-.556),z+r*Math.sin(a))
          pose.scale.setScalar((.00074+.0008*seed)*Math.min(1,v*10))
        }else{
          const r=.012+t*(.28+1.024*seed),dx=r*Math.cos(a),dz=r*Math.sin(a)
          const y=top+(.67+1.35*((j*.743)%1))*t-4.905*t*t
          const onTable=!table.loose&&Math.abs((x+dx-2.27)/.51)**2.82+Math.abs((z+dz-1.29)/.96)**2.82<1
          if(y<(onTable?.425:.016))continue
          pose.position.set(x+dx,level+y,z+dz)
          pose.scale.set(.004,.006+.008*seed,.004).multiplyScalar(Math.min(1,(.62-t)*9))
        }
        pose.updateMatrix();drops.setMatrixAt(count++,pose.matrix)
      }
    }
    drops.count=count
    if(count)drops.instanceMatrix.needsUpdate=true
  }
  function step(dt){
    let changed=false
    if(!reduced.matches)phase=(phase+dt*.62)%10000
    for(let i=0;i<2;i++){
      const before=ages[i]
      if(glasses[i].glass.loose)ages[i]=reduced.matches?1:before<0?0:Math.min(1,before+dt)
      if(before!==ages[i])changed=true
    }
    if(changed||!reduced.matches&&ages.includes(-1))draw()
  }
  draw()
  return {step,snapshot:()=>({ages:ages.slice(),phase}),restore(state){
    phase=state.phase;ages[0]=state.ages[0];ages[1]=state.ages[1];draw()
  },status:()=>glasses.map(g=>g.volume.visible)}
}
