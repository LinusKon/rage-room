import { Matrix4, Quaternion, Vector3 } from 'three'

// The export has world-aligned bind axes. Reconstruct a grip frame from
// each actual palm: +Y runs along the handle, +Z towards the fingertips.
function basis(up,forward) {
  const z=forward.clone().normalize(), x=new Vector3().crossVectors(up,z).normalize()
  const y=new Vector3().crossVectors(z,x)
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z))
}

export function arm(bones,s) {
  const prefix=s<0?'Right':'Left', get=name=>bones[prefix+name]
  const shoulder=get('Shoulder'), upper=get('Arm'), fore=get('ForeArm'), wrist=get('Hand'), roll=get('Roll')
  const index=get('HandIndex1').position, pinky=get('HandPinky1').position
  const shaft=index.clone().sub(pinky), palm=basis(shaft,index.clone().add(pinky))
  const forearm=basis(shaft,wrist.position), unroll=forearm.clone().invert()
  // The blade rakes forward across the right palm. Cancel that rake at
  // the wrist so the edge still follows the authored strike, not the fist.
  const grip=s<0?palm.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),.16)):palm
  const lower=grip.clone().invert(), socket=upper.position.clone()
  const align=new Quaternion().setFromUnitVectors(fore.position.clone().normalize(),new Vector3(.1*s,-.24,0).normalize())
  const undo=align.clone().invert(), across=new Vector3(1,0,0).applyQuaternion(palm)
  const arch=new Vector3(0,-s,0).applyQuaternion(palm), twist=wrist.position.clone().normalize()
  // Three bends, spread, axial roll and (right only) distal pivot shift
  // in cm. Fit the weighted pads around the scales, with the thumb
  // opposing the seam between index and middle.
  const curl=s<0?[
    [.526,.602,1.400,.106,-.507,.931],[1.018,.328,1.542,-.077,-.248,1.079],
    [.882,.506,1.388,.236,-.073,.448],[.650,.384,1.244,.058,.397,1.194],
    [.134,1.045,.271,.561,-.033,.154]
  ]:[
    [.789,.696,.875,-.071],[1.107,.594,.902,-.02],[.799,.788,.988,.24],
    [.206,.723,.797,-.117],[.06,1.231,.38,.527]
  ]
  const axis=new Vector3(0,0,1).applyQuaternion(palm), rotation=new Quaternion()
  const fingers=['Index','Middle','Ring','Pinky','Thumb'].map((name,i)=>{
    const thumb=i===4, fan=thumb?arch:across
    const joints=[1,2,3].map((n,j)=>{
      const closed=new Quaternion().setFromAxisAngle(thumb?across:arch,curl[i][j])
      if(!j){
        closed.premultiply(rotation.setFromAxisAngle(fan,curl[i][3]))
        if(s<0)closed.multiply(rotation.setFromAxisAngle(axis,curl[i][4]))
      }
      return {bone:get('Hand'+name+n),closed}
    })
    const spread=new Quaternion().setFromAxisAngle(fan,thumb?-.14:(i-1.4)*.058)
    // Meshy's last joint is well behind the crease. Pivot about the
    // crease instead; at full extension this recovers the bind position.
    const shift=s<0?axis.clone().multiplyScalar(.01*curl[i][5]):null
    const pivot=shift?joints[2].bone.position.clone().add(shift):null
    return {joints,spread,shift,pivot}
  })
  const straight=new Quaternion(), offset=new Vector3()
  let lastOpen
  function flex(open) {
    if(open===lastOpen)return
    lastOpen=open
    for(const {joints,spread,shift,pivot} of fingers){
      for(let j=0;j<3;j++){
        const {bone,closed}=joints[j]
        bone.quaternion.slerpQuaternions(closed,j?straight:spread,open)
      }
      if(shift){
        const tip=joints[2].bone
        tip.position.subVectors(pivot,offset.copy(shift).applyQuaternion(tip.quaternion))
      }
    }
  }
  const lever=new Vector3()
  function swing(pitch,spread,bend,turn,tilt,yaw,bank,open,swivel) {
    upper.rotation.set(pitch,0,s*spread,'ZXY')
    upper.quaternion.multiply(align)
    fore.rotation.set(bend-pitch,turn,0,'XYZ')
    fore.quaternion.premultiply(undo).multiply(unroll)
    wrist.rotation.set(tilt,yaw,bank,'XZY')
    const q=wrist.quaternion.premultiply(forearm).multiply(lower)
    // Let the elbow lead outwards under load rather than folding the
    // wrist back. Rotate around shoulder → wrist, cancelling at the hand:
    // even a deflected strike keeps both of its exact edge positions.
    if(swivel){
      lever.copy(fore.position).applyQuaternion(rotation.copy(fore.quaternion).invert())
        .add(wrist.position).normalize()
      q.premultiply(rotation.setFromAxisAngle(lever,-swivel))
      upper.quaternion.multiply(rotation.setFromAxisAngle(lever.applyQuaternion(fore.quaternion),swivel))
    }
    // Transfer just the twist along the ulna. Transferring wrist flexion
    // as well would bend the watch and collapse the forearm on a parry.
    const d=q.x*twist.x+q.y*twist.y+q.z*twist.z
    roll.quaternion.set(twist.x*d,twist.y*d,twist.z*d,q.w).normalize()
    flex(open)
  }
  return {s,shoulder,upper,wrist,socket,palm:grip,swing,rotations:[shoulder,upper,fore,wrist,roll],
    get open(){return lastOpen}}
}

// Solve the legs in actor space. The foot stays level during stance, even
// when the hip leans. A hole in the pile changes only that ankle's target.
export function leg(bones,s) {
  const prefix=s<0?'Right':'Left', get=name=>bones[prefix+name]
  const pelvis=bones.Hips, thigh=get('UpLeg'), shin=get('Leg'), foot=get('Foot'), hem=get('Hem')
  const a=shin.position.length(), b=foot.position.length(), reach=(a+b-.001)**2
  const upper=shin.position.clone().normalize(), lower=foot.position.clone().normalize()
  const home=foot.getWorldPosition(new Vector3()), hip=new Vector3(), ankle=new Vector3()
  const axis=new Vector3(), pole=new Vector3(), link=new Vector3(), inverse=new Quaternion()
  let toe=0, turn=0
  function target(root,floorAt,z,lift,angle,yaw,side=0,turning=0) {
    const x=home.x+side, sin=Math.sin(root.rotation.y), cos=Math.cos(root.rotation.y)
    z+=home.z
    const floor=floorAt?floorAt(root.position.x+x*cos+z*sin,root.position.z+z*cos-x*sin)-root.position.y:0
    toe=angle;turn=s*yaw+turning
    ankle.set(x,home.y+floor+lift,z)
    hip.copy(thigh.position).applyQuaternion(pelvis.quaternion)
    const dx=ankle.x-hip.x-pelvis.position.x, dz=ankle.z-hip.z-pelvis.position.z
    // A long stride lowers the pelvis before either knee is solved. Do
    // not stretch the shin or lift the planted heel to make up the reach.
    pelvis.position.y=Math.min(pelvis.position.y,ankle.y-hip.y+Math.sqrt(Math.max(0,reach-dx*dx-dz*dz)))
  }
  function plant(flare,sway,lag) {
    hip.add(pelvis.position)
    axis.subVectors(ankle,hip)
    const distance=axis.length(), along=(a*a-b*b+distance*distance)/(2*distance)
    axis.multiplyScalar(1/distance)
    pole.set(s*.19,0,1)
    pole.addScaledVector(axis,-pole.dot(axis)).normalize()
    link.copy(axis).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)))
    const knee=hip.add(link)
    thigh.quaternion.setFromUnitVectors(upper,link.normalize())
    inverse.copy(thigh.quaternion).invert()
    shin.quaternion.setFromUnitVectors(lower,link.subVectors(ankle,knee).normalize())
    foot.rotation.set(toe,turn,0,'YXZ')
    foot.quaternion.premultiply(linkRotation.copy(shin.quaternion).invert())
    shin.quaternion.premultiply(inverse)
    thigh.quaternion.premultiply(inverse.copy(pelvis.quaternion).invert())
    hem.quaternion.identity().slerp(thigh.quaternion,.66)
    // The robe trails the turning hips, then swings back over the
    // planted knee. Never transfer that secondary twist to the ankle.
    hem.rotateX(-.12*flare-.063*sway*s).rotateZ(s*.084*flare+.068*sway)
    if(lag)hem.rotateY(-.17*lag)
  }
  const linkRotation=new Quaternion()
  return {home,target,plant}
}
