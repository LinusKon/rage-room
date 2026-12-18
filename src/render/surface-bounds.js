// Matrices change in place, even on attached parts. Check every coefficient
// against constants rather than walking a second matrix in each hot loop.
export function isIdentity(matrix) {
  const e = matrix.elements;
  return (
    e[12] === 0 &&
    e[13] === 0 &&
    e[14] === 0 &&
    e[15] === 1 &&
    e[0] === 1 &&
    e[1] === 0 &&
    e[2] === 0 &&
    e[3] === 0 &&
    e[4] === 0 &&
    e[5] === 1 &&
    e[6] === 0 &&
    e[7] === 0 &&
    e[8] === 0 &&
    e[9] === 0 &&
    e[10] === 1 &&
    e[11] === 0
  );
}

// Pick the farthest corner along a plane normal or matrix row. Keep the
// multiply/add order of Three's dot product and Vector3.applyMatrix4.
export function maxProjection(min, max, x, y, z, offset) {
  return x * (x > 0 ? max.x : min.x) + y * (y > 0 ? max.y : min.y) + z * (z > 0 ? max.z : min.z) + offset;
}

// Read-only result: either the live geometry bounds or the caller's scratch.
export function surfaceBounds(box, matrix, scratch) {
  if (isIdentity(matrix)) return box;
  const e = matrix.elements;
  if (e[3] !== 0 || e[7] !== 0 || e[11] !== 0 || e[15] !== 1) return scratch.copy(box).applyMatrix4(matrix);
  if (box.isEmpty()) return box;
  const { min, max } = box;
  // Affine extrema are independent per row. Swap corners for the minimum.
  scratch.min.set(
    maxProjection(max, min, e[0], e[4], e[8], e[12]),
    maxProjection(max, min, e[1], e[5], e[9], e[13]),
    maxProjection(max, min, e[2], e[6], e[10], e[14]),
  );
  scratch.max.set(
    maxProjection(min, max, e[0], e[4], e[8], e[12]),
    maxProjection(min, max, e[1], e[5], e[9], e[13]),
    maxProjection(min, max, e[2], e[6], e[10], e[14]),
  );
  return scratch;
}
