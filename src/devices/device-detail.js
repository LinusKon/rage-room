import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three';

const dark = new Color(0x0e1112),
  ivory = new Color(0xe5e2d5),
  steel = new Color(0xa7b1b6),
  charcoal = new Color(0x373c40);

// A small folded surface belongs to the struck fitting, not to a billboard in
// front of the camera. All dimensions here are millimetres in the tangent plane.
function patch(p, at, normal, role) {
  const n = normal.clone().normalize(),
    u = new Vector3();
  const span = p.size;
  u.setComponent(span.x > Math.max(span.y, span.z) ? 0 : span.y > span.z ? 1 : 2, 1).projectOnPlane(n);
  if (u.lengthSq() < 0.01)
    u.set(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).projectOnPlane(n);
  u.normalize();
  const v = new Vector3().crossVectors(n, u),
    stock = p.base.color;
  // Keep a complete footprint on the remaining stock at edges and corners.
  const bounds = p.mesh.geometry.boundingBox,
    half = bounds.getSize(new Vector3()).multiplyScalar(0.5);
  const offset = bounds.getCenter(new Vector3()).sub(at),
    center = at.clone();
  const length =
    role === 'bezel'
      ? 66
      : role === 'routerCover'
        ? 17
        : role === 'contactPad'
          ? 11
          : role === 'hinge'
            ? 10
            : 6;
  const width = role === 'routerCover' ? 6.5 : role === 'pivot' ? 4 : role === 'bezel' ? 3.5 : 3;
  const extent = (axis) => Math.abs(axis.x) * half.x + Math.abs(axis.y) * half.y + Math.abs(axis.z) * half.z;
  const scale = Math.min(0.001, (extent(u) * 0.96) / length, (extent(v) * 0.96) / width);
  function fit(axis, r) {
    const margin = extent(axis) - r * scale,
      d = offset.dot(axis);
    center.addScaledVector(axis, d - MathUtils.clamp(d, -margin, margin));
  }
  fit(u, length);
  fit(v, width);
  const points = [],
    colors = [],
    finishes = [],
    delays = [];
  const point = new Vector3(),
    end = new Vector3();
  function vertex(x, y, z, dx, dy, dz, tint, delay) {
    point
      .copy(center)
      .addScaledVector(u, x * scale)
      .addScaledVector(v, y * scale)
      .addScaledVector(n, (0.16 + z) * scale);
    end
      .copy(center)
      .addScaledVector(u, dx * scale)
      .addScaledVector(v, dy * scale)
      .addScaledVector(n, (0.16 + dz) * scale);
    points.push(...point);
    finishes.push(...end);
    colors.push(...tint);
    delays.push(delay);
  }
  function strip(x, y, z, X, Y, Z, w, tint, delay = 0, start = 0) {
    for (const i of [0, 1, 2, 2, 3, 0]) {
      const b = i === 1 || i === 2,
        side = i < 2 ? -w * 0.5 : w * 0.5;
      const px = b ? X : x,
        py = (b ? Y : y) + side,
        pz = b ? Z : z;
      vertex(x + (px - x) * start, py, 0, px, py, pz, tint, delay);
    }
  }
  if (role === 'bezel') {
    strip(-66, 0, 0, 66, 0, 0, 4.5, dark);
    strip(-66, -2, 0.14, 66, -2, 0.14, 0.68, ivory);
    for (let i = 0; i < 3; i++) {
      const x = -48 + i * 46;
      strip(x, 1.9, 0.22, x + 6.2, -1.1, 3.5, 3.1, charcoal, i * 0.061);
      strip(x + 5.7, -1.1, 3.5, x + 6.2, -1.1, 3.5, 3.1, ivory, i * 0.061);
    }
  } else if (role === 'hinge') {
    strip(-10, 0, 0, 7, 0, 4.4, 5.8, charcoal, 0.1, 1);
    strip(7, 0, 4.4, 9, 0, 0.3, 5.8, dark, 0.1, 1);
    strip(-0.7, 0, 3.5, 3, 0, 4.4, 3.4, steel, 0.11, 1);
    strip(-0.25, 0, 3.8, 2.5, 0, 4.49, 0.52, dark, 0.11, 1);
  } else if (role === 'routerCover') {
    strip(-17, 0, 0.1, -2, 0, 3.4, 2.6, stock, 0, 1);
    strip(-2, 0, 3.4, 17, 0, 0.1, 2.6, stock, 0, 1);
    strip(-16, 5, 0.05, 3, 5, 2.2, 2.5, stock, 0.064, 1);
    strip(3, 5, 2.2, 3.6, 5, 2.2, 2.5, ivory, 0.064);
  } else if (role === 'contactPad') {
    strip(-2, 0, 0, 2, 0, 0, 5, dark);
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 6; j++) {
        const a = j / 6,
          b = (j + 1) / 6;
        strip(
          sign * (11 - 10 * a),
          0,
          2.6 * a * (2 - a),
          sign * (11 - 10 * b),
          0,
          2.6 * b * (2 - b),
          5.8 - 1.3 * a,
          stock,
          0.045 * a,
          1,
        );
      }
      strip(sign, 0, 2.6, sign * 0.7, 0, 1.3, 4.5, charcoal, 0.099, 1);
      strip(sign * 1.4, 0, 2.64, sign * 0.84, 0, 2.64, 4.5, ivory, 0.099);
    }
  } else if (role === 'pivot') {
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5,
        b = a + Math.PI / 5;
      vertex(0, 0, 0.5, 0, 0, 0.15, dark, 0);
      for (const t of [a, b]) vertex(0, 0, 0.5, 3 * Math.cos(t), 3 * Math.sin(t), 0.15, dark, 0);
      const x = 3.45 * Math.cos(a),
        y = 3.45 * Math.sin(a);
      strip(x, y, 0.38, 3.45 * Math.cos(b), 3.45 * Math.sin(b), 0.38, 0.91, stock);
    }
  } else {
    strip(-5.7, 0, 0.15, -1.4, 0, 0.97, 3.5, stock, 0, 1);
    strip(-1.4, 0, 0.99, -0.7, 0, 0.99, 3.5, ivory, 0.018, 1);
    strip(-0.7, 0, 0.97, 2.7, 0, 3.3, 3.1, stock, 0.062, 1);
  }
  const g = new BufferGeometry(),
    position = new BufferAttribute(new Float32Array(points), 3);
  g.setAttribute('position', position);
  g.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  function pose(age) {
    for (let i = 0; i < delays.length; i++) {
      const t = MathUtils.smoothstep(age - delays[i], 0, 0.18),
        j = i * 3;
      for (let k = j; k < j + 3; k++) position.array[k] = points[k] + t * (finishes[k] - points[k]);
    }
    position.needsUpdate = true;
  }
  return { g, pose };
}

export function deviceDetail() {
  const all = [],
    active = new Set();
  const material = new MeshStandardMaterial({
    vertexColors: true,
    side: DoubleSide,
    flatShading: true,
    roughness: 0.54,
  });
  function mark(item, p, hit, now) {
    if (!hit.deviceRelease && !hit.deviceHeld) return;
    let role = p.role,
      at = hit.localPoint,
      normal = hit.localNormal ?? new Vector3(0, 1, 0);
    if (item.study === 'laptop' && hit.swingDevice) {
      p = item.batch.find((q) => q.role === 'hinge');
      if (!p) return;
      const bounds = p.mesh.geometry.boundingBox;
      role = 'hinge';
      at = bounds.getCenter(new Vector3());
      at.y = bounds.max.y;
      normal = new Vector3(0, 1, 0);
    } else if (item.study === 'remote' && (role === 'key' || role === 'dial')) {
      p = item.batch.find((q) => q.role === 'contactPad');
      if (!p) return;
      role = p.role;
      at = at.clone();
      at.y = p.mesh.geometry.boundingBox.max.y;
      normal = new Vector3(0, 1, 0);
    } else if (!['contactPad', 'remoteCase', 'batteryCover', 'pivot', 'routerCover', 'bezel'].includes(role))
      return;
    if (
      p.shards ||
      all.some(
        (entry) =>
          entry.p === p &&
          ((role !== 'contactPad' && role !== 'routerCover') || entry.at.distanceToSquared(at) < 0.018 ** 2),
      )
    )
      return;
    const { g, pose } = patch(p, at, normal, role);
    const mesh = new Mesh(g, material);
    mesh.frustumCulled = false;
    p.mesh.add(mesh);
    const entry = { p, at, mesh, pose, start: now };
    all.push(entry);
    if (now === undefined) pose(1);
    else active.add(entry);
  }
  function tick(now) {
    for (const entry of active) {
      const age = now - entry.start;
      entry.pose(age);
      if (age > 0.34) active.delete(entry);
    }
  }
  function clear() {
    for (const { mesh } of all) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    active.clear();
    all.length = 0;
  }
  return { material, mark, tick, clear };
}
