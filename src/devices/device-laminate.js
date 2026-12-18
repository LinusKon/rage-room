import { BufferAttribute, BufferGeometry, MathUtils, Vector2, Vector3 } from 'three';
import { createRng } from '../util/rng.js';

// The standby picture is a planar print. Recover its actual orientation from
// the front face, including flips introduced by the room coordinate conversion.
function printUV(g, { origin, u, v, n }) {
  const { position, uv } = g.attributes;
  if (!uv) return;
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  const index = g.index.array;
  for (let i = 0; i < index.length; i += 3) {
    const j = index[i],
      k = index[i + 1],
      l = index[i + 2];
    a.fromBufferAttribute(position, j).sub(origin);
    b.fromBufferAttribute(position, k).sub(origin);
    c.fromBufferAttribute(position, l).sub(origin);
    if (Math.max(Math.abs(n.dot(a)), Math.abs(n.dot(b)), Math.abs(n.dot(c))) > 0.00001) continue;
    b.sub(a);
    c.sub(a);
    const det = u.dot(b) * v.dot(c) - v.dot(b) * u.dot(c);
    if (!det) continue;
    const start = new Vector2().fromBufferAttribute(uv, j);
    const s = new Vector2().fromBufferAttribute(uv, k).sub(start).divideScalar(det);
    const t = new Vector2().fromBufferAttribute(uv, l).sub(start).divideScalar(det);
    const dx = s.clone().multiplyScalar(v.dot(c)).addScaledVector(t, -v.dot(b));
    const dy = t.multiplyScalar(u.dot(b)).addScaledVector(s, -u.dot(c));
    return { dx, dy, start: start.addScaledVector(dx, -u.dot(a)).addScaledVector(dy, -v.dot(a)) };
  }
}

// Each sector is convex and closed; normals are split at the arrises. A single
// hull around a whole sheet with a hole would leave an invisible collider.
function sector(frame, front, depth, ring, id, print) {
  const { n, u, v } = frame,
    count = ring.length,
    vertices = count * 6;
  const g = new BufferGeometry(),
    indices = [];
  const position = new BufferAttribute(new Float32Array(3 * vertices), 3);
  const normal = new BufferAttribute(new Float32Array(3 * vertices), 3);
  const outside = new BufferAttribute(new Uint8Array(vertices), 1);
  const uv = print && new BufferAttribute(new Float32Array(vertices * 2), 2);
  const point = new Vector3(),
    side = new Vector3();
  function vertex(i, { x, y }, z, axis) {
    point.copy(front).addScaledVector(u, x).addScaledVector(v, y).addScaledVector(n, z);
    position.setXYZ(i, point.x, point.y, point.z);
    normal.setXYZ(i, axis.x, axis.y, axis.z);
    if (uv)
      uv.setXY(
        i,
        print.start.x + x * print.dx.x + y * print.dy.x,
        print.start.y + x * print.dx.y + y * print.dy.y,
      );
  }
  for (let i = 0; i < count; i++) {
    const a = ring[i],
      b = ring[(i + 1) % count];
    vertex(i, a, 0, n);
    vertex(i + count, a, -depth, side.copy(n).negate());
    outside.setX(i, 1);
    outside.setX(i + count, 1);
    if (i > 1) indices.push(0, i - 1, i, count, count + i, count + i - 1);
    const j = 2 * count + 4 * i;
    side
      .copy(u)
      .multiplyScalar(b.y - a.y)
      .addScaledVector(v, a.x - b.x)
      .normalize();
    vertex(j, a, 0, side);
    vertex(j + 1, a, -depth, side);
    vertex(j + 2, b, -depth, side);
    vertex(j + 3, b, 0, side);
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3);
  }
  g.setAttribute('position', position);
  g.setAttribute('normal', normal);
  g.setAttribute('outside', outside);
  g.setAttribute('partId', new BufferAttribute(new Uint16Array(vertices).fill(id), 1));
  if (uv) g.setAttribute('uv', uv);
  g.setIndex(indices);
  g.computeBoundingBox();
  return g;
}

// Clip a Voronoi cell to the actual stock. The common perpendicular bisector
// closes both neighbours, so the seated leaves never bridge the puncture.
function outline(corners, sites, site) {
  let ring = corners;
  for (const other of sites) {
    if (other === site) continue;
    const dx = other.x - site.x,
      dy = other.y - site.y;
    const offset = ((other.x + site.x) * dx + (other.y + site.y) * dy) * 0.5;
    const side = (a) => a.x * dx + a.y * dy - offset;
    let a = ring.at(-1),
      da = side(a),
      next;
    for (let i = 0; i < ring.length; i++) {
      const b = ring[i],
        db = side(b);
      if (da > 0 !== db > 0) {
        next ??= ring.slice(0, i);
        next.push(a.clone().lerp(b, da / (da - db)));
      }
      if (db <= 0) next?.push(b);
      else next ??= ring.slice(0, i);
      a = b;
      da = db;
    }
    if (next) ring = next;
  }
  return ring;
}

// Crush only the small contact core. A wider ring remains attached to the
// polarizer until the next blow opens the diffuser and backing together.
function cells(width, height, center, glass, rng, hit, u, v) {
  const sites = [center],
    count = glass ? 48 : 32;
  function clearance(point) {
    let nearest = Infinity;
    for (const site of sites) nearest = Math.min(nearest, site.distanceToSquared(point));
    return nearest;
  }
  function ring(n, radius) {
    const phase = rng() * 2 * Math.PI;
    for (let i = 0; i < n; i++) {
      const angle = phase + ((i + 0.24 * (rng() - 0.5)) * 2 * Math.PI) / n,
        r = radius * (0.93 + 0.13 * rng());
      const p = new Vector2(
        MathUtils.clamp(center.x + r * Math.cos(angle), 0.002, width - 0.002),
        MathUtils.clamp(center.y + r * Math.sin(angle), 0.002, height - 0.002),
      );
      if (p.distanceToSquared(center) > (0.72 * radius) ** 2 && clearance(p) > (0.37 * radius) ** 2)
        sites.push(p);
    }
  }
  let loose;
  if (hit.localKerf) {
    // Three rows of Voronoi sites. Only the central row leaves the panel;
    // the two flanking rows bound a narrow, continuous slot at the bezel.
    const direction = new Vector2(hit.localKerf.dot(u), hit.localKerf.dot(v)).normalize();
    if (!direction.lengthSq()) direction.y = 1;
    const side = new Vector2(-direction.y, direction.x);
    for (const offset of [0, -0.017, 0.017]) {
      for (let i = -4; i <= 4; i++) {
        const p = center
          .clone()
          .addScaledVector(direction, 0.031 * i)
          .addScaledVector(side, offset);
        if (
          p.x < 0.001 ||
          p.x > width - 0.001 ||
          p.y < 0.001 ||
          p.y > height - 0.001 ||
          clearance(p) < 0.001 ** 2
        )
          continue;
        sites.push(p);
      }
      if (!offset) loose = sites.length;
    }
  } else if (hit.tool === 'drill') ring(8, 0.023);
  else {
    ring(5, glass ? 0.009 : 0.043);
    ring(10, glass ? 0.019 : 0.091);
  }
  loose ??= hit.tool === 'drill' ? 1 : sites.length;
  if (!hit.localKerf) {
    if (glass) ring(12, 0.055);
    ring(10, glass ? 0.156 : 0.171);
  }
  // Spread the rest over the intact stock rather than running triangular
  // slivers from the hole to the bezel. A corner uses the same body budget.
  const candidate = new Vector2();
  while (sites.length < count) {
    let best = -1;
    const site = new Vector2();
    for (let i = 0; i < 24; i++) {
      candidate.set(width * (0.025 + 0.95 * rng()), height * (0.025 + 0.95 * rng()));
      const d = clearance(candidate);
      if (d > best) {
        best = d;
        site.copy(candidate);
      }
    }
    sites.push(site);
  }
  return { sites, loose };
}

export function cutLaminate(p, frame, hit) {
  const { origin, u, v, n, width, height } = frame,
    g = p.mesh.geometry,
    glass = p.kind === 'screen';
  const print = printUV(g, frame),
    rng = createRng(hit.seed);
  const delta = hit.localPoint.clone().sub(origin);
  const x = MathUtils.clamp(u.dot(delta), 0, width),
    y = MathUtils.clamp(v.dot(delta), 0, height);
  const center = new Vector2(
    MathUtils.clamp(x, 0.002, width - 0.002),
    MathUtils.clamp(y, 0.002, height - 0.002),
  );
  const { position } = g.attributes;
  let max = -Infinity,
    min = Infinity;
  for (let i = 0; i < position.count; i++) {
    const z = delta.fromBufferAttribute(position, i).sub(origin).dot(n);
    min = Math.min(min, z);
    max = Math.max(max, z);
  }
  const front = origin.clone().addScaledVector(n, max),
    chunks = [];
  const corners = [new Vector2(), new Vector2(width, 0), new Vector2(width, height), new Vector2(0, height)];
  const { sites, loose } = cells(width, height, center, glass, rng, hit, u, v);
  for (let i = 0; i < sites.length; i++) {
    const ring = outline(corners, sites, sites[i]);
    const chunk = sector(frame, front, max - min, ring, p.index, print);
    chunk.userData.seated = i >= loose;
    chunks.push(chunk);
  }
  return chunks;
}
