import * as T from 'three';

// GLBs without NORMAL default to flat shading. Compute the missing normals once on
// load, not per frame. UV islands duplicate vertices: join their lighting only,
// never their indices, UVs, opposing walls, cut faces or hard furniture edges.
export function scanNormals(geometry) {
  const { position, outside } = geometry.attributes;
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  const normal = geometry.attributes.normal;
  const count = position.count,
    capacity = 2 ** Math.ceil(Math.log2(count * 2));
  const slots = new Uint32Array(capacity),
    roots = new Uint32Array(count);
  const n = new T.Vector3(),
    sum = new T.Vector3(),
    mask = capacity - 1;
  for (let i = 0; i < count; i++) {
    if (outside && outside.getX(i) !== 1) continue;
    n.fromBufferAttribute(normal, i);
    if (!n.lengthSq()) continue;
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    // Hash for lookup only. Even two points in the same micron stay distinct.
    let k =
      (Math.imul(x * 1e6, 73856093) ^ Math.imul(y * 1e6, 19349663) ^ Math.imul(z * 1e6, 83492791)) & mask;
    for (; ; k = (k + 1) & mask) {
      if (!slots[k]) {
        slots[k] = i + 1;
        break;
      }
      const j = slots[k] - 1;
      if (position.getX(j) !== x || position.getY(j) !== y || position.getZ(j) !== z) continue;
      sum.fromBufferAttribute(normal, j);
      if (sum.dot(n) < 0.74 * sum.length()) continue;
      sum.add(n);
      normal.setXYZ(j, sum.x, sum.y, sum.z);
      roots[i] = roots[j] = j + 1;
      break;
    }
  }
  // Roots always precede their duplicates, so each sum is normalized once.
  for (let i = 0; i < count; i++)
    if (roots[i]) {
      const j = roots[i] - 1;
      n.fromBufferAttribute(normal, j);
      if (i === j) n.normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
}
