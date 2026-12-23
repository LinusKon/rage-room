import * as T from 'three';
import { createRng } from '../util/rng.js';

// The bathroom pack adds a millimetre chamfer to all twelve edges. Read
// the six flat UV islands, not the bevel strips. Extrapolate to the arris
// so breaking a tile doesn't stretch or shift its terrazzo pattern.
function rectangle(g, bath, tile) {
  const { position, normal, uv, outside } = g.attributes;
  const bevel = bath && position.count === 96 && g.index?.count === 132;
  if (!normal || (!bevel && (position.count !== 24 || g.index?.count !== 36))) return;
  const box = g.boundingBox ?? new T.Box3().setFromBufferAttribute(position);
  const size = box.getSize(new T.Vector3()),
    d = tile && size.y < Math.min(size.x, size.z) ? 1 : size.x < size.z ? 0 : 2;
  const u = (d + 1) % 3,
    v = (d + 2) % 3;
  const short = Math.min(size.getComponent(u), size.getComponent(v)),
    depth = size.getComponent(d);
  if (short < 0.05 || depth < 0.0004 || depth > 0.08 * short) return;
  const faces = [];
  const center = box.getCenter(new T.Vector3());
  for (let i = 0; i < g.index.count; i += 3) {
    const first = g.index.getX(i);
    let axis = 0;
    while (axis < 3 && Math.abs(normal.getComponent(first, axis)) !== 1) axis++;
    if (axis === 3) {
      if (!bevel) return;
      continue;
    }
    const sign = normal.getComponent(first, axis),
      key = axis * 2 + (sign > 0 ? 1 : 0);
    const a = (axis + 1) % 3,
      b = (axis + 2) % 3,
      face = (faces[key] ??= { corners: [], a, b });
    const tri = [];
    for (let k = i; k < i + 3; k++) {
      const j = g.index.getX(k);
      if (
        normal.getComponent(j, axis) !== sign ||
        (outside && outside.getX(j) !== 1) ||
        position.getComponent(j, axis) !== (sign > 0 ? box.max : box.min).getComponent(axis)
      )
        return;
      const x = position.getComponent(j, a),
        y = position.getComponent(j, b);
      const right = x > center.getComponent(a),
        up = y > center.getComponent(b);
      const dx = Math.abs(x - (right ? box.max : box.min).getComponent(a));
      const dy = Math.abs(y - (up ? box.max : box.min).getComponent(b));
      if (Math.max(dx, dy) > (bevel ? 0.002 : 0)) return;
      const corner = (right ? 1 : 0) + (up ? 2 : 0);
      if (face.corners[corner] !== undefined && face.corners[corner] !== j) return;
      face.corners[corner] = j;
      tri.push(corner);
    }
    // The two triangles must share a diagonal, not a side or all three corners.
    const [l, m, n] = tri,
      missing = 6 - l - m - n;
    if (l === m || m === n || n === l || (face.missing !== undefined && face.missing + missing !== 3)) return;
    face.missing = missing;
  }
  for (let i = 0; i < 6; i++) {
    const face = faces[i];
    if (!face || face.corners.includes(undefined) || face.corners.length !== 4) return;
    if (!uv) continue;
    const [origin, across, up, end] = face.corners.map((j) => new T.Vector2().fromBufferAttribute(uv, j));
    across.sub(origin);
    up.sub(origin);
    if (end.sub(origin).sub(across).sub(up).lengthSq() > 1e-10) return;
    if (bevel) {
      const {
        a,
        b,
        corners: [lo, r, t],
      } = face;
      const x = position.getComponent(lo, a),
        y = position.getComponent(lo, b);
      across.divideScalar(position.getComponent(r, a) - x);
      up.divideScalar(position.getComponent(t, b) - y);
      origin
        .addScaledVector(across, box.min.getComponent(a) - x)
        .addScaledVector(up, box.min.getComponent(b) - y);
      across.multiplyScalar(size.getComponent(a));
      up.multiplyScalar(size.getComponent(b));
    }
    Object.assign(face, { origin, across, up });
  }
  return { box, size, d, u, v, short, depth, faces, uv };
}

// Each polygon is CCW in the cyclic (u,v,d) frame. The two skins and each
// fracture wall have separate property vertices but bit-identical positions.
function shard(frame, ring, owner) {
  const { box, size, d, u, v, faces, uv } = frame,
    n = ring.length,
    g = new T.BufferGeometry();
  function attribute(name, width, Type = Float32Array) {
    const attr = new T.BufferAttribute(new Type(6 * n * width), width);
    g.setAttribute(name, attr);
    return attr;
  }
  const position = attribute('position', 3),
    normal = attribute('normal', 3),
    tex = uv && attribute('uv', 2);
  const outside = attribute('outside', 1, Uint8Array);
  attribute('partId', 1, owner > 255 ? Uint16Array : Uint8Array).array.fill(owner);
  const index = new Uint16Array(12 * (n - 1));
  let cursor = 0;
  const norm = new T.Vector3(),
    edge = new T.Vector3();
  function vertex(i, pt, face) {
    position.setXYZ(i, pt.x, pt.y, pt.z);
    normal.setXYZ(i, norm.x, norm.y, norm.z);
    if (!face) return;
    outside.setX(i, 1);
    if (!tex) return;
    const { a, b, origin, across, up } = face;
    const x = (pt.getComponent(a) - box.min.getComponent(a)) / size.getComponent(a);
    const y = (pt.getComponent(b) - box.min.getComponent(b)) / size.getComponent(b);
    tex.setXY(i, origin.x + x * across.x + y * up.x, origin.y + x * across.y + y * up.y);
  }
  for (let side = 0; side < 2; side++) {
    norm.setComponent(d, side ? 1 : -1);
    for (let i = 0; i < n; i++) vertex(side * n + i, ring[i].points[side], faces[2 * d + side]);
  }
  if (n > 4) {
    // The chipped edge at the frame can be concave. A fan would cover
    // the notches with overlapping triangles.
    const outline = ring.map(({ points: [pt] }) => new T.Vector2(pt.getComponent(u), pt.getComponent(v)));
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(outline, [])) {
      index.set([a, c, b, n + a, n + b, n + c], cursor);
      cursor += 6;
    }
  } else
    for (let i = 1; i < n - 1; i++) {
      index.set([0, i + 1, i, n, n + i, n + i + 1], cursor);
      cursor += 6;
    }
  for (let i = 0; i < n; i++) {
    const a = ring[i],
      b = ring[(i + 1) % n],
      j = 2 * n + 4 * i;
    const [lo, hi] = a.points,
      [next, top] = b.points;
    norm.subVectors(next, lo).cross(edge.subVectors(hi, lo)).normalize();
    let face;
    for (const k of [u, v]) {
      const x = lo.getComponent(k);
      if (x === next.getComponent(k)) {
        if (x === box.min.getComponent(k)) face = faces[2 * k];
        if (x === box.max.getComponent(k)) face = faces[2 * k + 1];
      }
    }
    vertex(j, lo, face);
    vertex(j + 1, next, face);
    vertex(j + 2, top, face);
    vertex(j + 3, hi, face);
    // Both neighbours choose the same diagonal, even on a flared wall.
    if (a.id < b.id) index.set([j, j + 1, j + 2, j, j + 2, j + 3], cursor);
    else index.set([j + 1, j + 2, j + 3, j + 1, j + 3, j], cursor);
    cursor += 6;
  }
  g.setIndex(new T.BufferAttribute(index, 1));
  g.computeBoundingBox();
  return g;
}

// Reserve the whole authored web (including the wide 72-cell shower).
// The procedural fallback still has four rings of twelve spokes.
export const paneLimit = 72;
const fanLimit = 48;
const webs = new WeakMap();

function paneWeb(p) {
  const saved = webs.get(p.cuts);
  if (saved) return saved;
  const frame = p.mesh.geometry.boundingBox,
    span = frame.getSize(new T.Vector3());
  const along = span.x > span.z ? 'x' : 'z',
    depth = along === 'x' ? 'z' : 'x';
  const shower = p.role === 'showerScreen',
    seams = new Map(),
    edge = new T.Vector3();
  const cells = p.cuts.map((g, i) => {
    if (!g.boundingBox) g.computeBoundingBox();
    return {
      i,
      g,
      box: g.boundingBox,
      center: g.boundingBox.getCenter(new T.Vector3()),
      neighbours: [],
      rim: false,
      rail: 0,
    };
  });
  // Only shared *edges* transmit load. All spokes touch the same point,
  // which is not a surviving bond when their two neighbours have gone.
  for (const cell of cells) {
    const { position } = cell.g.attributes,
      index = cell.g.index;
    const corners = new Map();
    for (let i = 0; i < position.count; i++) {
      edge.fromBufferAttribute(position, i);
      if (Math.abs(edge[depth] - frame.max[depth]) > 0.00005) continue;
      const x = Math.round(edge[along] * 100000),
        y = Math.round(edge.y * 100000);
      corners.set(i, { key: `${x},${y}`, x: edge[along], y: edge.y });
    }
    for (let j = 0; j < (index?.count ?? position.count); j += 3) {
      const a = corners.get(index ? index.getX(j) : j),
        b = corners.get(index ? index.getX(j + 1) : j + 1),
        c = corners.get(index ? index.getX(j + 2) : j + 2);
      if (!a || !b || !c) continue;
      join(a, b);
      join(b, c);
      join(c, a);
    }
    function join(a, b) {
      const key = a.key < b.key ? a.key + '/' + b.key : b.key + '/' + a.key;
      const other = seams.get(key);
      if (other) {
        if (other !== cell) {
          cell.neighbours.push(other);
          other.neighbours.push(cell);
        }
        return;
      }
      seams.set(key, cell);
      if (Math.max(a.y, b.y) < frame.min.y + 0.0008) cell.rail = -1;
      if (Math.min(a.y, b.y) > frame.max.y - 0.0008) cell.rail = 1;
      if (
        cell.rail ||
        (!shower &&
          (Math.max(a.x, b.x) < frame.min[along] + 0.0008 || Math.min(a.x, b.x) > frame.max[along] - 0.0008))
      )
        cell.rim = true;
    }
  }
  const web = { cells, frame, shower };
  webs.set(p.cuts, web);
  return web;
}

function disconnected(cells, removed) {
  const queue = cells.filter((c) => c.rim && !removed.has(c)),
    supported = new Set(queue);
  for (const cell of queue)
    for (const n of cell.neighbours) {
      if (removed.has(n) || supported.has(n)) continue;
      queue.push(n);
      supported.add(n);
    }
  for (const c of cells) if (!supported.has(c)) removed.add(c);
}

function nearestCell(cells, at) {
  // Bounding boxes of the long radial splinters overlap at the strike.
  const tri = new T.Triangle(),
    closest = new T.Vector3();
  let nearest,
    best = Infinity;
  for (const c of cells) {
    if (c.box.distanceToPoint(at) ** 2 >= best) continue;
    const { position } = c.g.attributes,
      index = c.g.index;
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      tri.setFromAttributeAndIndices(
        position,
        index ? index.getX(i) : i,
        index ? index.getX(i + 1) : i + 1,
        index ? index.getX(i + 2) : i + 2,
      );
      const d = tri.closestPointToPoint(at, closest).distanceToSquared(at);
      if (d < best) {
        best = d;
        nearest = c;
      }
    }
  }
  return nearest;
}

function openPane(p, hit) {
  const { cells, shower } = paneWeb(p),
    at = hit.localPoint ?? hit.point;
  const first = nearestCell(cells, at),
    radius =
      hit.tool === 'mallet'
        ? 0.26
        : hit.tool === 'pry'
          ? 0.092
          : hit.tool === 'drill' || hit.tool === 'saw'
            ? 0
            : 0.14;
  const removed = new Set([first]);
  // A chain cuts a run of adjoining real cells, not the entire window. The
  // surviving rim still supports nearby glass. A bit only punches one cell.
  if (hit.localKerf) {
    const sample = new T.Vector3();
    for (let i = -6; i <= 6; i++)
      if (i) removed.add(nearestCell(cells, sample.copy(at).addScaledVector(hit.localKerf, i * 0.036)));
  }
  let stub,
    best = Infinity;
  for (const c of cells) {
    const d = c.center.distanceToSquared(at);
    if (c !== first && d < radius ** 2) {
      removed.add(c);
      if (!shower && c.rim && d < best) {
        best = d;
        stub = c;
      }
    }
  }
  if (stub) removed.delete(stub);
  disconnected(cells, removed);
  for (const c of cells) {
    c.g.userData.seated = !removed.has(c);
    if (shower) c.g.userData.rail = c.rail;
  }
  return p.cuts;
}

function propagate(p, hit, release, wave = 0) {
  const { cells, frame, shower } = paneWeb(p),
    at = hit.localPoint ?? hit.point;
  const radius = hit.tool === 'mallet' ? 0.56 : 0.37;
  const gone = (c) => p.shards[c.i].loose || p.shards[c.i].mesh.geometry !== c.g;
  const removed = new Set();
  for (const c of cells) {
    if (gone(c)) {
      removed.add(c);
      continue;
    }
    if (!wave) {
      if (c.i === hit.shard || (shower && !c.rim) || c.box.distanceToPoint(at) < radius) removed.add(c);
    } else if (shower) {
      if (
        wave === 3 ||
        (!c.rim && (wave === 2 || c.center.distanceTo(at) < (frame.max.y - frame.min.y) * 0.25))
      )
        removed.add(c);
    } else if (
      !c.rim &&
      c.center.y >= at.y &&
      c.center.distanceToSquared(at) < 0.34 ** 2 &&
      c.neighbours.some(gone)
    ) {
      removed.add(c);
    }
  }
  if (!shower) disconnected(cells, removed);
  let count = 0;
  for (const c of removed)
    if (!gone(c)) {
      release(p.shards[c.i]);
      count++;
    }
  return count;
}

export function releasePane(p, hit, release) {
  hit.pane = true;
  hit.effect = 'Glass freed';
  hit.scatter = 7;
  const target = p.shards[hit.shard ?? 0];
  if (!p.cuts || target.mesh.geometry !== p.cuts[hit.shard ?? 0]) {
    release(target);
    return 1;
  }
  return propagate(p, hit, release);
}

// Timed contacts belong to the original stroke. Store the bind-space contact,
// not a world point that the bottom-hinged door has since moved away from.
export function createPaneWaves(kick, strike) {
  let pending = [];
  function schedule(p, hit) {
    if (!p.study) return;
    const oven = hit.ovenDelay,
      peak = p.motion?.peak ?? 0,
      tail = p.motion?.tail ?? 1;
    if (!oven && (!p.cuts || p.shards?.[0]?.mesh.geometry !== p.cuts[0])) return;
    const localPoint = hit.localPoint ?? hit.point.clone().applyMatrix4(p.mesh.matrix.clone().invert());
    const localNormal =
      hit.localNormal ??
      new T.Vector3(hit.nx ?? 0, 0, hit.nz ?? 1).transformDirection(p.mesh.matrix.clone().invert());
    const contact = { ...hit, localPoint, localNormal };
    function add(seconds, wave) {
      pending.push({ p, contact, wave, frames: Math.ceil(seconds * 60) });
    }
    if (oven) {
      add(0.085 + 0.38 * peak, 0);
      return;
    }
    const start = 0.052 + 0.46 * peak;
    add(start, 1);
    if (p.role === 'showerScreen') {
      add(start + 0.12 * tail, 2);
      add(start + 0.34 * tail, 3);
    }
  }
  function step() {
    let changed = false;
    for (let i = pending.length - 1; i >= 0; i--) {
      if (--pending[i].frames > 0) continue;
      const { p, contact, wave } = pending[i];
      pending.splice(i, 1);
      if (!wave) {
        if (p.loose || p.shards || p.free) continue;
        const point = contact.localPoint.clone().applyMatrix4(p.mesh.matrix);
        const normal = contact.localNormal.clone().transformDirection(p.mesh.matrix);
        strike({ ...contact, point, nx: normal.x, nz: normal.z, ovenDelay: false, ovenDrop: true });
        changed = true;
      } else if (p.shards) {
        const hit = { ...contact, paneDrop: true },
          rng = createRng(hit.seed + 71 * wave);
        if (propagate(p, hit, (q) => kick(q, hit, rng, false), wave)) changed = true;
      }
    }
    return changed;
  }
  return {
    schedule,
    step,
    snapshot: () => pending.map((e) => ({ ...e })),
    restore(saved) {
      pending = saved.map((e) => ({ ...e }));
    },
    get awake() {
      return pending.length > 0;
    },
  };
}

function pattern(p, hit, limit) {
  const count = Math.min(fanLimit, Math.floor(limit));
  const tile = p.kind === 'ceramic' && p.role === 'tile',
    shower = p.role === 'showerScreen';
  if (tile ? count < 12 : count < 2 || p.kind !== 'glass' || (!shower&&p.role!=='window'&&p.winter?.type!=='glazing')) return;
  const frame = rectangle(p.mesh.geometry, tile || shower, tile);
  if (!frame) return;
  const { box, d, u, v, short, depth } = frame,
    { min, max } = box;
  const contact = hit.localPoint ?? hit.point.clone().applyMatrix4(p.mesh.matrix.clone().invert());
  const entry = hit.localNormal?.getComponent(d) < 0 ? 0 : 1;
  const rng = createRng(hit.seed + Math.imul(p.index, 7919));
  const bands = tile ? 2 : count === fanLimit ? 4 : count >= 24 ? 3 : count >= 12 ? 2 : 1,
    spokes = Math.floor(count / bands);
  const rim = [
    min.clone(),
    min.clone().setComponent(u, max.getComponent(u)),
    max.clone().setComponent(d, min.getComponent(d)),
    min.clone().setComponent(v, max.getComponent(v)),
  ];
  // Keep all four corners. Seed extra rays on the longest remaining spans,
  // so that a near-frame strike still reaches all of the opposite rail.
  while (rim.length < spokes) {
    let longest = 0;
    for (let i = 1; i < rim.length; i++)
      if (
        rim[i].distanceToSquared(rim[(i + 1) % rim.length]) >
        rim[longest].distanceToSquared(rim[(longest + 1) % rim.length])
      )
        longest = i;
    rim.splice(
      longest + 1,
      0,
      rim[longest].clone().lerp(rim[(longest + 1) % rim.length], 0.28 + 0.44 * rng()),
    );
  }
  const center = contact.clone().setComponent(d, min.getComponent(d));
  for (const k of [u, v])
    center.setComponent(
      k,
      T.MathUtils.clamp(center.getComponent(k), min.getComponent(k) + depth, max.getComponent(k) - depth),
    );
  let id = 0;
  function node(pt, flare = 0) {
    const points = [pt, pt.clone().setComponent(d, max.getComponent(d))];
    if (flare)
      for (const k of [u, v])
        points[1 - entry].setComponent(
          k,
          pt.getComponent(k) + (pt.getComponent(k) - center.getComponent(k)) * flare,
        );
    return { points, id: id++ };
  }
  const origin = node(center),
    rows = [];
  // Shared concentric fractures flare slightly towards the exit face. Scale a
  // whole ring by one factor so each bevel remains a planar trapezoid.
  for (let band = 1; band < bands; band++) {
    const inner = band === 1,
      reach = short * (tile ? 0.245 : inner ? 0.115 : 0.43);
    rows.push(
      rim.map((pt, i) => {
        if (band === 3) {
          const fraction = i % 2 ? 0.65 + 0.28 * rng() : 0.08 + 0.48 * rng();
          return node(rows[1][i].points[0].clone().lerp(pt, fraction));
        }
        const fraction =
          Math.min(tile ? 0.56 : inner ? 0.21 : 0.74, reach / center.distanceTo(pt)) * (0.51 + 0.49 * rng());
        return node(center.clone().lerp(pt, fraction), inner ? Math.min(0.12, depth / reach) : 0);
      }),
    );
  }
  rows.push(rim.map((pt) => node(pt)));
  // Shared points on the boundary between free glass and the putty.
  // Keep every notch inside its own radial strip, even for corner strikes.
  const lips = [];
  if (bands === 4)
    for (let i = 0; i < spokes; i++) {
      const next = (i + 1) % spokes,
        lip = [];
      for (const t of [0.19, 0.28, 0.54, 0.81]) {
        const x = rows[2][i].points[0].clone().lerp(rows[2][next].points[0], t);
        const side = rng() < 0.5 ? 1 : 3;
        const toward = rows[side][i].points[0].clone().lerp(rows[side][next].points[0], t);
        lip.push(node(x.lerp(toward, 0.035 + 0.115 * rng())));
      }
      lips.push(lip);
    }
  return { frame, entry, origin, rows, rim, spokes, bands, lips };
}

export function crackMaterial() {
  return new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.87,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
  });
}

// The procedural fan traces the eventual cut. Authored glazing gets only a
// short fork at contact until the load actually opens the underlying web.
export function paneCracks(p, hit) {
  const native = p.study && p.cuts && (p.role === 'window' || p.role === 'showerScreen');
  const plan = native ? null : pattern(p, hit, fanLimit);
  if (!native && !plan) return;
  const box = native ? p.mesh.geometry.boundingBox : plan.frame.box;
  const d = native ? (box.max.x - box.min.x < box.max.z - box.min.z ? 0 : 2) : plan.frame.d;
  const u = (d + 1) % 3,
    v = (d + 2) % 3,
    entry = native ? (hit.localNormal?.getComponent(d) < 0 ? 0 : 1) : plan.entry;
  const rng = createRng(hit.seed ^ 39391),
    positions = [],
    colors = [];
  const light = [0.91, 0.985, 1],
    shadow = [0.017, 0.052, 0.055];
  function vertex(a, x, y, tone) {
    const pt = a.clone();
    pt.setComponent(u, a.getComponent(u) + x);
    pt.setComponent(v, a.getComponent(v) + y);
    pt.setComponent(d, a.getComponent(d) + (entry ? 0.0005 : -0.0005));
    positions.push(pt.x, pt.y, pt.z);
    colors.push(...tone);
  }
  function stroke(a, b, width) {
    const du = b.getComponent(u) - a.getComponent(u),
      dv = b.getComponent(v) - a.getComponent(v);
    const k = width / Math.max(0.00001, Math.hypot(du, dv)),
      x = -dv * k,
      y = du * k;
    const shine = rng() < 0.54 ? 0.48 : 1;
    for (const side of [-1, shine]) {
      const tone = side < 0 ? shadow : light;
      vertex(a, 0, 0, tone);
      vertex(b, 0, 0, tone);
      vertex(b, x * side * 0.67, y * side * 0.67, tone);
      vertex(a, 0, 0, tone);
      vertex(b, x * side * 0.67, y * side * 0.67, tone);
      vertex(a, x * side, y * side, tone);
    }
  }
  function fissure(a, b, width, fork) {
    const dir = b.clone().sub(a),
      perp = new T.Vector3().setComponent(u, -dir.getComponent(v)).setComponent(v, dir.getComponent(u));
    const n = Math.max(2, Math.ceil(dir.length() / 0.032));
    let prev = a;
    for (let i = 1; i <= n; i++) {
      const next =
        i === n
          ? b
          : a
              .clone()
              .lerp(b, i / n)
              .addScaledVector(perp, ((rng() - 0.5) * 0.19) / n);
      stroke(prev, next, width * (1 - (0.34 * i) / n) * (0.74 + 0.48 * rng()));
      if (fork && i === Math.ceil(0.4 * n)) {
        const tip = next
          .clone()
          .addScaledVector(dir, 0.29)
          .addScaledVector(perp, (rng() < 0.5 ? -1 : 1) * 0.17);
        fissure(next, tip.clamp(box.min, box.max), width * 0.57, false);
      }
      prev = next;
    }
  }
  if (native) {
    // A local fork at the putty, not the legacy full-pane fan painted over
    // an unrelated set of authored cells. The tempered net is in brittle.js.
    const at = (hit.localPoint ?? hit.point)
      .clone()
      .setComponent(d, (entry ? box.max : box.min).getComponent(d));
    const delta = box.getCenter(new T.Vector3()).sub(at);
    const angle = Math.atan2(delta.getComponent(v), delta.getComponent(u));
    for (let i = -2; i <= 2; i++) {
      const reach = (0.048 + rng() * 0.069) * (p.role === 'window' ? 1 : 0.63),
        t = angle + i * 1.17;
      const tip = at
        .clone()
        .setComponent(u, at.getComponent(u) + Math.cos(t) * reach)
        .setComponent(v, at.getComponent(v) + Math.sin(t) * reach)
        .clamp(box.min, box.max);
      fissure(at, tip, 0.00095, true);
    }
  } else
    for (let i = 0; i < plan.spokes; i++) {
      const {
        origin,
        rows,
        spokes,
        lips,
        frame: { short },
      } = plan;
      const next = (i + 1) % spokes;
      let a = origin.points[entry];
      for (let j = 0; j < rows.length; j++) {
        const b = rows[j][i].points[entry],
          c = rows[j][next].points[entry];
        const width = [0.0041, 0.0032, 0.00235, 0.00195][j];
        fissure(a, b, width, true);
        if (j < 2 && (j === 0 || rng() > 0.33)) fissure(b, c, width * 0.74, false);
        if (j === 2) {
          let prev = b;
          for (const node of lips[i]) {
            fissure(prev, node.points[entry], 0.00185, false);
            prev = node.points[entry];
          }
          fissure(prev, c, 0.00185, false);
        }
        a = b;
      }
      const tip = origin.points[entry].clone().lerp(rows[0][i].points[entry], 0.42 + 0.29 * rng());
      const other = origin.points[entry].clone().lerp(rows[0][next].points[entry], 0.37 + 0.24 * rng());
      fissure(tip, other, 0.002, false);
      for (let j = 0; j < 4; j++) {
        const at = origin.points[entry].clone().lerp(tip, rng() ** 2);
        stroke(at, at.clone().lerp(other, 0.15 + 0.34 * rng()), short * 0.004);
      }
    }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const mesh = new T.Mesh(g, crackMaterial());
  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(p.mesh.matrix);
  mesh.renderOrder = 3;
  return mesh;
}

export function paneFragments(p, hit, limit) {
  if (
    p.study &&
    p.kind === 'glass' &&
    (p.role === 'window' || p.role === 'showerScreen') &&
    p.cuts?.length >= 2 &&
    p.cuts.length <= limit
  )
    return openPane(p, hit);
  const plan = pattern(p, hit, limit);
  if (!plan) return [];
  const { frame, origin, rows, spokes, rim, bands, lips } = plan;
  const pieces = [];
  for (let i = 0; i < spokes; i++) {
    // Under a two- or three-body budget combine adjacent sectors, not just
    // their endpoints: skipping a rectangle corner would lose pane area.
    const lo = Math.floor((i * rim.length) / spokes),
      hi = Math.floor(((i + 1) * rim.length) / spokes);
    const fan = [origin];
    for (let j = lo; j <= hi; j++) fan.push(rows[0][j % rim.length]);
    pieces.push(shard(frame, fan, p.index));
    for (let j = 1; j < bands; j++) {
      const next = hi % spokes,
        inner = rows[j - 1],
        outer = rows[j];
      const ring = [inner[i], outer[i]];
      if (lips.length && j === 2) ring.push(...lips[i]);
      ring.push(outer[next], inner[next]);
      if (lips.length && j === 3) ring.push(...lips[i].toReversed());
      const piece = shard(frame, ring, p.index);
      if (p.role === 'tile') piece.userData.seated = true;
      else if (lips.length && j === 3) {
        // Only the top and bottom channels retain shower glass. There
        // is no sash on the open side of the walk-in screen.
        const a = outer[i].points[0],
          b = outer[next].points[0];
        if (p.role === 'showerScreen') {
          if (a.y === b.y) {
            piece.userData.seated = true;
            piece.userData.rail = a.y === frame.box.min.y ? -1 : 1;
          }
        } else piece.userData.seated = (i + (hit.seed >>> 0)) % 3 !== 0;
      }
      pieces.push(piece);
    }
  }
  return pieces;
}
