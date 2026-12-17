import { Box3, DynamicDrawUsage, Frustum, Matrix4, Ray, Vector3 } from 'three';

// Contiguous triangles in the apartment pack follow neighbouring streets or
// rows of cloth. Trim only the ends of the draw, so both passes use the
// same immutable GPU index buffer even while the eye and shadows move.
const vertex = new Vector3(),
  localRay = new Ray(),
  cache = new WeakMap();

// A moving sheet needs an exact refit before picking. Avoid Vector3 dispatch
// for every corner. Static/interleaved buffers take the ordinary path below.
function refit(box, xyz, indices, from, end) {
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let j = from; j < end; j++) {
    const i = 3 * indices[j],
      x = xyz[i],
      y = xyz[i + 1],
      z = xyz[i + 2];
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    z0 = Math.min(z0, z);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
    z1 = Math.max(z1, z);
  }
  box.min.set(x0, y0, z0);
  box.max.set(x1, y1, z1);
}
export function trianglePages(mesh) {
  if (cache.has(mesh)) return cache.get(mesh);
  const pages = [],
    frustum = new Frustum(),
    clip = new Matrix4();
  const pageSize = (mesh.userData.part?.weave ? 32 : 128) * 3;
  let position,
    index,
    posVersion,
    indexVersion,
    start,
    count,
    used = 0,
    originalCount;
  function prepare(g, forRay = false) {
    const pos = g.attributes.position,
      src = g.index;
    if (!src || src.count < 24000 || g.groups.length) return false;
    const version = pos.isInterleavedBufferAttribute ? pos.data.version : pos.version;
    const first = g.drawRange.start,
      length = Math.min(g.drawRange.count, src.count - first);
    if (
      pos !== position ||
      version !== posVersion ||
      index !== src ||
      src.version !== indexVersion ||
      first !== start ||
      length !== count
    ) {
      const changed = position !== undefined;
      position = pos;
      posVersion = version;
      index = src;
      indexVersion = src.version;
      start = first;
      count = length;
      used = 0;
      // A changing sheet can be drawn whole. Refit only for a real pick or
      // once it stops moving, not again for the second camera in one frame.
      if (changed && !forRay) return false;
    }
    if (!count) return false;
    if (used) return true;
    const xyz = !pos.isInterleavedBufferAttribute && !pos.normalized && pos.itemSize === 3 ? pos.array : null;
    for (let i = start; i < start + count; i += pageSize) {
      const box = (pages[used] ??= new Box3()),
        end = Math.min(start + count, i + pageSize);
      if (xyz) refit(box, xyz, index.array, i, end);
      else {
        box.makeEmpty();
        for (let j = i; j < end; j++) box.expandByPoint(vertex.fromBufferAttribute(pos, index.array[j]));
      }
      box.expandByScalar(0.0002);
      used++;
    }
    return true;
  }
  function select(g, projection, shadow = false) {
    // The sun draws first. Leave stale pages for the eye to invalidate; a
    // moving blanket must not pay for a second refit on the same frame.
    const pos = g.attributes.position;
    if (shadow && pos.usage === DynamicDrawUsage && (pos !== position || pos.version !== posVersion)) return;
    if (!prepare(g)) return;
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(projection, mesh.matrixWorld));
    let first = 0,
      end = used;
    while (first < end && !frustum.intersectsBox(pages[first])) first++;
    while (end > first && !frustum.intersectsBox(pages[end - 1])) end--;
    if (!first && end === used) return;
    originalCount = g.drawRange.count;
    const from = Math.min(first * pageSize, count);
    g.setDrawRange(start + from, Math.min(end * pageSize, count) - from);
  }
  function restore() {
    if (originalCount === undefined) return;
    mesh.geometry.setDrawRange(start, originalCount);
    originalCount = undefined;
  }
  // Keep Three's exact winding, barycentrics and face indices. A ray can
  // cross more than one fold, so include every overlapping run in the sort.
  function intersect(ray, hits) {
    const g = mesh.geometry;
    if (!prepare(g, true)) return ray.intersectObject(mesh, false, hits)[0];
    localRay.copy(ray.ray).applyMatrix4(clip.copy(mesh.matrixWorld).invert());
    originalCount = g.drawRange.count;
    try {
      for (let i = 0; i < used;) {
        if (!localRay.intersectsBox(pages[i])) {
          i++;
          continue;
        }
        const first = i++;
        while (i < used && localRay.intersectsBox(pages[i])) i++;
        g.setDrawRange(start + first * pageSize, Math.min(i * pageSize, count) - first * pageSize);
        ray.intersectObject(mesh, false, hits);
      }
    } finally {
      restore();
    }
    return hits[0];
  }
  const ranges = { select, restore, intersect };
  cache.set(mesh, ranges);
  return ranges;
}
