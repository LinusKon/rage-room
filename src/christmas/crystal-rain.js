import {
  Color, DynamicDrawUsage, Float32BufferAttribute, InstancedMesh, MeshBasicMaterial,
  Object3D, OctahedronGeometry, Vector3,
} from 'three'

// Two cleaved ends per long prism, six opal flakes per lamp, both fixtures
// together. These glass splinters share a single draw and no rigid bodies.
const capacity = 108*2 + (12+9)*6
export function crystalRain(scene,room,wood) {
  const geometry = new OctahedronGeometry(1), colors = []
  // Shear the two fractured ends off axis; a perfect bipyramid reads as
  // an unbroken jewel even when it has tumbled flat onto the polished top.
  const v = geometry.attributes.position
  for (let i=0; i<v.count; i++) {
    if (v.getY(i)>0) v.setXYZ(i,.57,1,.26)
    if (v.getY(i)<0) v.setXYZ(i,.24,-.82,-.61)
  }
  for (const hue of [0x3e535e,0xe7f2ff,0x667673,0x8c9ca0,0xd8ad74,0x445961,0xfff7dc,0x273439]) {
    const color = new Color(hue)
    for (let i=0; i<3; i++) colors.push(color.r,color.g,color.b)
  }
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3))
  const pieces = new InstancedMesh(geometry,new MeshBasicMaterial({vertexColors:true}),capacity)
  pieces.frustumCulled = false; pieces.count = 0
  pieces.instanceMatrix.setUsage(DynamicDrawUsage)
  scene.add(pieces)
  const pose = new Object3D(), centre = new Vector3(), shards = []
  let top, saved, moving = false
  function scatter(p,m,table,rng) {
    top = table; moving = true; saved = undefined
    const long = p.winter.type==='vessel'
    for (const g of long ? p.cuts : [p.mesh.geometry]) {
      const box = g.boundingBox, length = box.max.y-box.min.y
      for (let j=0; j<(long ? 2 : 6); j++) {
        box.getCenter(centre)
        centre.y += (long ? (j-.5)*.45 : .62*(rng()-.5))*length
        centre.applyMatrix4(m)
        const angle = 6.283*rng(), speed = .2+2.15*rng()
        shards.push({x:centre.x,y:centre.y,z:centre.z,dx:speed*Math.cos(angle),dz:speed*Math.sin(angle),
          dy:-1.3+3.4*rng(),pitch:3*rng(),yaw:angle,spin:8+13*rng(),rest:false,
          l:long ? length*(.06+.145*rng()) : length*(.12+.22*rng()),w:.006+.013*rng(),h:.003+.006*rng()})
      }
    }
  }
  function draw() {
    pieces.count = shards.length
    for (let i=0; i<shards.length; i++) {
      const a = shards[i]
      pose.position.set(a.x,a.y,a.z)
      pose.rotation.set(a.pitch,a.yaw,0,'YXZ')
      pose.scale.set(a.w,a.l,a.h)
      pose.updateMatrix(); pieces.setMatrixAt(i,pose.matrix)
    }
    pieces.instanceMatrix.needsUpdate = true
  }
  function step(dt) {
    if (!moving) return false
    saved = undefined
    moving = false
    const floor = room.loft.level, table = top.box.max.y
    for (const a of shards) {
      const old = a.y
      if (a.rest && (old<table || wood(top,a.x,a.z))) continue
      a.rest = false
      a.x += a.dx*dt; a.z += a.dz*dt
      a.pitch += dt*a.spin; a.dy -= 9.81*dt; a.y += a.dy*dt
      const bed = old>=table && a.y<=table+a.h && wood(top,a.x,a.z) ? table : floor
      if (a.y<bed+a.h) {
        a.y = bed+a.h
        a.dx *= .56; a.dz *= .56; a.dy *= -.31; a.spin *= .65
        if (a.dy<.29) {
          a.rest = true; a.pitch = Math.PI*.5
          a.dx = a.dy = a.dz = 0
          continue
        }
      }
      moving = true
    }
    draw()
    return moving
  }
  return {
    break:scatter, step,
    // Both a direct tool strike and a lost bearing under either pier can
    // remove wood beneath settled glass. Follow the changed top itself.
    wake(p) { if (p===top && shards.length) { moving = true; saved = undefined } },
    get count() { return shards.length },
    get onTable() {
      let count = 0
      for (const a of shards) if (a.rest && a.y>=top.box.max.y) count++
      return count
    },
    get awake() { return moving },
    // Subsequent tool gestures share the immutable settled field until
    // another glass breaks, a cut removes a bank, or the player rewinds.
    snapshot:()=>saved ??= {shards:shards.map(a=>({...a})),moving,top},
    restore(state) {
      saved = state; shards.length = 0
      for (const a of state.shards) shards.push({...a})
      moving = state.moving; top = state.top; draw()
    },
  }
}
