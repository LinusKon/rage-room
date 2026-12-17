import { MathUtils, Vector3 } from 'three';

const axes = ['x', 'y', 'z'];

// The stroke and the contact ray are in world space, even on a tumbling leaf.
// Carry the line of the kerf through the stock, not along its thin outer skin.
export function sectionPlane(box, scale, point, inverse, hit, attempt) {
  const size = box.getSize(new Vector3()).multiply(scale);
  const [a, b, c] = axes.slice().sort((i, j) => size[j] - size[i]);
  if (size[a] < 0.059 || size[b] < 0.012 || size[c] < 0.0004) return;
  const n = new Vector3();
  if (attempt < 2 && hit.kerf) {
    const through = hit.localNormal ?? hit.inward.clone().transformDirection(inverse);
    n.copy(hit.kerf).transformDirection(inverse).cross(through);
    if (size[c] < 0.33 * size[b]) n[c] = 0;
  }
  if (n.lengthSq() < 0.001) n[a] = 1;
  n.normalize();
  const u = new Vector3();
  u[Math.abs(n.x) < 0.8 ? 'x' : 'y'] = 1;
  u.projectOnPlane(n).normalize();
  const v = new Vector3().crossVectors(n, u),
    origin = box.getCenter(new Vector3());
  const reach =
    0.5 *
    (Math.abs(size.x * n.x) / scale.x + Math.abs(size.y * n.y) / scale.y + Math.abs(size.z * n.z) / scale.z);
  const offset = n.dot(point) - n.dot(origin);
  // Edge strikes need enough stock on both sides. Retry just off a vertex or,
  // for a thin point on an irregular shard, across its largest remaining span.
  const margin = attempt === 2 ? 0.47 : 0.91;
  origin.addScaledVector(
    n,
    MathUtils.clamp(offset, -margin * reach, margin * reach) + reach * [0, 0.0021, -0.0037][attempt],
  );
  return { origin, n, u, v };
}

// An interior bore has two circular boundaries, not two disks. The bore is
// a single through-cut only when each skin surrounds the bit independently.
export function borePlane(box, scale, point) {
  const size = box.getSize(new Vector3()).multiply(scale);
  const [a, b, c] = axes.slice().sort((i, j) => size[j] - size[i]);
  if (size[c] < 0.004 || size[c] > 0.105 || size[c] > 0.56 * size[b]) return;
  const radius = Math.min(0.014, size[b] * 0.16);
  if (radius < 0.007) return;
  for (const k of [a, b])
    if (Math.min(point[k] - box.min[k], box.max[k] - point[k]) * scale[k] < radius * 1.4) return;
  const n = new Vector3(),
    u = new Vector3();
  n[c] = 1;
  u[a] = 1;
  const v = new Vector3().crossVectors(n, u);
  const steps = [-1.19, -0.62, 0.017, 0.62, 1.19];
  const slices = [a, b].map((k) => ({
    axis: axes.indexOf(k),
    levels: Float32Array.from(steps, (t) => point[k] + (t * radius) / scale[k]),
  }));
  const lift = n
    .clone()
    .multiplyScalar((point[c] < (box.min[c] + box.max[c]) * 0.5 ? -1 : 1) * (size[c] + 0.003));
  return { n, u, v, origin: point, slices, lift, bore: { a, b, radius, scale } };
}

export function sleeve(shells, holes, { origin, u, v }) {
  if (shells.length !== 1 || holes.length !== 1) return;
  const lower = shells[0].loop,
    upper = holes[0].reverse();
  const x = origin.dot(u),
    y = origin.dot(v);
  let near = -Infinity,
    far = Infinity;
  for (const loop of [lower, upper]) {
    for (const p of loop) {
      p.angle = Math.atan2(p.y - y, p.x - x);
      if (loop === lower) near = Math.max(near, p.z);
      else far = Math.min(far, p.z);
    }
    let starts = 0;
    for (let i = 0; i < loop.length; i++) if (loop[i].angle >= loop[(i + 1) % loop.length].angle) starts++;
    if (starts !== 1) return;
    loop.sort((a, b) => a.angle - b.angle);
  }
  if (near >= far) return;
  // Zip by polar angle. UV seams on opposite faces generally have different
  // tessellations; neither loop may gain a T-junction or lose a corner.
  const faces = [];
  let a = lower.at(-1),
    b = upper.at(-1),
    i = 0,
    j = 0;
  while (i < lower.length || j < upper.length) {
    if (j === upper.length || (i < lower.length && lower[i].angle < upper[j].angle)) {
      faces.push(a, lower[i], b);
      a = lower[i++];
    } else {
      faces.push(a, upper[j], b);
      b = upper[j++];
    }
  }
  return faces;
}
