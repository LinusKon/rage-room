import { BufferAttribute, Mesh, Vector3 } from 'three'
import { grid, join } from './craft.js'

// Thin strips of pale connective tissue run between actual matching
// socket vertices. They follow both bodies until their own breaking strain.
export function fibres(scene) {
  const threads = [], a = new Vector3(), b = new Vector3(), point = new Vector3()
  function attach({ tip, base, seeds, age = 0 }) {
    const g = join(...seeds.map(({ start }, i) => grid(1, 3, (k, j) =>
      [start.toArray(), i % 3 ? 0xffe6c2 : 0xe2b488, .21 + k * .003, .75 + j * .044])))
    g.attributes.outside.array.fill(-3)
    g.setAttribute('partId', new BufferAttribute(new Uint16Array(g.attributes.position.count).fill(tip.index), 1))
    const mesh = new Mesh(g, tip.mesh.material)
    mesh.frustumCulled = false
    scene.add(mesh)
    threads.push({ tip, base, seeds, age, mesh })
  }
  function draw() {
    for (const { tip, base, seeds, mesh, age } of threads) {
      const g = mesh.geometry, pos = g.attributes.position
      let i = 0
      for (const { start, width, limit } of seeds) {
        a.copy(start).applyMatrix4(base.mesh.matrix)
        b.copy(start).applyMatrix4(tip.mesh.matrix)
        const strain = Math.max(age / .19, a.distanceTo(b) / limit)
        const size = Math.max(0, Math.min(1, 4 * (1 - strain)))
        for (let j = 0; j <= 3; j++) {
          const t = j / 3
          point.lerpVectors(a, b, t)
          if (j && j < 3) point.y -= .003 * size
          const w = size * (j && j < 3 ? .54 : 1)
          pos.setXYZ(i++, point.x - w * width.x, point.y, point.z - w * width.z)
          pos.setXYZ(i++, point.x + w * width.x, point.y, point.z + w * width.z)
        }
      }
      pos.needsUpdate = true; g.computeVertexNormals()
    }
  }
  function remove(i) {
    const [{ mesh }] = threads.splice(i, 1)
    mesh.removeFromParent(); mesh.geometry.dispose()
  }
  function step(dt) {
    for (let i = threads.length - 1; i >= 0; i--) {
      const link = threads[i]
      link.age += dt
      if (link.age >= .19 || !link.tip.mesh.parent || !link.base.mesh.parent) remove(i)
    }
    return threads.length > 0
  }
  function snapshot() { return threads.map(({ tip, base, seeds, age }) => ({ tip, base, seeds, age })) }
  function restore(saved) {
    while (threads.length) remove(threads.length - 1)
    for (const link of saved) attach(link)
  }
  return { attach, step, draw, snapshot, restore }
}
