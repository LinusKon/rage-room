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
  // Keep the convex footprint for later passes. A tilted leaf's AABB can
  // cover most of the hole even when the glass ends well outside the cut.
  g.userData.footprint = ring;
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
function cells(width, height, center, glass, rng, hit) {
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
  if (hit.tool === 'drill') ring(8, 0.023);
  else {
    ring(5, glass ? 0.009 : 0.043);
    ring(10, glass ? 0.019 : 0.091);
  }
  const loose = hit.tool === 'drill' ? 1 : sites.length;
  if (glass) ring(12, 0.055);
  ring(10, glass ? 0.156 : 0.171);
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

function depths(g, { origin, n }) {
  const { position } = g.attributes,
    delta = new Vector3();
  let max = -Infinity,
    min = Infinity;
  for (let i = 0; i < position.count; i++) {
    const z = delta.fromBufferAttribute(position, i).sub(origin).dot(n);
    min = Math.min(min, z);
    max = Math.max(max, z);
  }
  return { min, max };
}

const stock = ({ width, height }) => [
  new Vector2(),
  new Vector2(width, 0),
  new Vector2(width, height),
  new Vector2(0, height),
];

export function cutLaminate(p, frame, hit) {
  const { origin, u, v, n, width, height } = frame,
    g = p.mesh.geometry,
    glass = p.kind === 'screen';
  const print = printUV(g, frame),
    rng = createRng(hit.seed);
  const delta = hit.localPoint.clone().sub(origin);
  const center = new Vector2(
    MathUtils.clamp(u.dot(delta), 0.002, width - 0.002),
    MathUtils.clamp(v.dot(delta), 0.002, height - 0.002),
  );
  const { min, max } = depths(g, frame),
    front = origin.clone().addScaledVector(n, max),
    chunks = [];
  const corners = stock(frame);
  const { sites, loose } = cells(width, height, center, glass, rng, hit);
  for (let i = 0; i < sites.length; i++) {
    const ring = outline(corners, sites, sites[i]);
    const chunk = sector(frame, front, max - min, ring, p.index, print);
    chunk.userData.seated = i >= loose;
    chunks.push(chunk);
  }
  return chunks;
}

// Split both neighbours at the very same edge, including a blade through
// a corner. Snapping distances avoids zero-length edges on the Float32 mesh.
function split(ring, axis, offset) {
  const low = [],
    high = [];
  const side = (p) => {
    const d = axis.dot(p) - offset;
    return Math.abs(d) < 1e-6 ? 0 : d;
  };
  let a = ring.at(-1),
    da = side(a);
  for (const b of ring) {
    const db = side(b);
    if (da * db < 0) {
      const cross = a.clone().lerp(b, da / (da - db));
      low.push(cross);
      high.push(cross);
    }
    if (db <= 0) low.push(b);
    if (db >= 0) high.push(b);
    a = b;
    da = db;
  }
  return [low, high];
}

function bands(ring, axis, levels) {
  const out = [];
  for (const level of levels) {
    if (ring.length < 3) break;
    const [lo, hi] = split(ring, axis, level);
    out.push(lo);
    ring = hi;
  }
  out.push(ring);
  return out;
}

// Separating axes of a convex sector and the rectangular kerf. Merely
// touching a shared edge must not release the next plate on a repeat hit.
function crossed(ring, mid, along, across, span, width) {
  let a = ring.at(-1),
    left = Infinity,
    right = -Infinity,
    bottom = Infinity,
    top = -Infinity;
  for (const b of ring) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      x = b.x - mid.x,
      y = b.y - mid.y;
    const reach =
      Math.abs(dx * along.y - dy * along.x) * span + Math.abs(dx * across.y - dy * across.x) * width;
    if (dy * x - dx * y + reach <= 1e-9) return false;
    const s = x * along.x + y * along.y,
      t = x * across.x + y * across.y;
    left = Math.min(left, s);
    right = Math.max(right, s);
    bottom = Math.min(bottom, t);
    top = Math.max(top, t);
    a = b;
  }
  return left < span - 1e-6 && right > 1e-6 - span && bottom < width - 1e-6 && top > 1e-6 - width;
}

// A single bar passes through all three sheets. Project both faces of each
// layer along the pick ray so even a raking view sees the board, not a lip
// of diffuser. Only the middle strip ejects; each plate costs <=25 bodies
// once. Further passes unseat intersected cells rather than subdividing them.
export function sawStack(layers, frame, hit) {
  const { origin, u, v, n } = frame,
    at = hit.localPoint.clone().sub(origin);
  const dir = hit.localKerf ?? v,
    along = new Vector2(dir.dot(u), dir.dot(v)).normalize();
  if (!along.lengthSq()) along.y = 1;
  const across = new Vector2(-along.y, along.x),
    center = new Vector2(at.dot(u), at.dot(v));
  const ray = hit.inward?.clone().transformDirection(layers[0].mesh.matrix.clone().invert());
  // At a near-parallel edge, the usable length of the bar limits its
  // travel across the 18 mm stack; an infinite ray would tear out a rail.
  const slope =
    ray && Math.abs(ray.dot(n)) > 0.001
      ? new Vector2(ray.dot(u), ray.dot(v)).divideScalar(ray.dot(n)).clampLength(0, 10)
      : new Vector2();
  const parts = [];
  for (const p of layers) {
    if (p.loose && !p.shards) continue;
    const g = p.mesh.geometry,
      { min, max } = depths(g, frame);
    const mid = center.clone().addScaledVector(slope, (max + min) * 0.5 - at.dot(n));
    const span = 0.155 + Math.abs(along.dot(slope)) * (max - min) * 0.5;
    const width = 0.016 + Math.abs(across.dot(slope)) * (max - min) * 0.5;
    const x = mid.dot(along),
      y = mid.dot(across);
    if (p.shards) {
      for (const q of p.shards) {
        if (!q.loose && crossed(q.mesh.geometry.userData.footprint, mid, along, across, span, width))
          parts.push(q);
      }
      continue;
    }
    const sheet = stock(frame);
    if (!crossed(sheet, mid, along, across, span, width)) continue;
    const chunks = [],
      front = origin.clone().addScaledVector(n, max),
      print = printUV(g, frame);
    const rows = bands(sheet, along, [x - span, x - span / 3, x + span / 3, x + span]);
    const edges = [y - width - 0.12, y - width, y + width, y + width + 0.12];
    for (const [i, row] of rows.entries()) {
      if (row.length < 3) continue;
      for (const [j, ring] of bands(row, across, edges).entries()) {
        if (ring.length < 3) continue;
        const chunk = sector(frame, front, max - min, ring, p.index, print);
        chunk.userData.seated = i === 0 || i === 4 || j !== 2;
        chunks.push(chunk);
      }
    }
    (hit.deviceCuts ??= new Map()).set(p, chunks);
    parts.push(p);
  }
  return parts;
}
