import * as T from 'three';
import { createRng } from '../util/rng.js';

const up = new T.Vector3(0, 1, 0);
const smooth = T.MathUtils.smoothstep;
const detailRoles = new Set([
  'plate',
  'basin',
  'tumbler',
  'mugHandle',
  'window',
  'mirror',
  'showerScreen',
  'ovenPane',
]);

// The native door has a real rounded opening but only the outer skin is in the
// pack. Recess a second copy of that exact profile towards the oven cavity.
// Share immutable vertex channels, not an entire copy of the packed buffer.
function inset(source, axis, shift, index) {
  const g = new T.BufferGeometry(),
    pos = source.attributes.position;
  const points = new T.BufferAttribute(new Float32Array(3 * pos.count), 3);
  for (let i = 0; i < pos.count; i++) {
    points.setXYZ(i, pos.getX(i), pos.getY(i), pos.getZ(i));
    points.setComponent(i, axis, pos.getComponent(i, axis) + shift);
  }
  for (const [name, attr] of Object.entries(source.attributes))
    if (name !== 'position' && name !== 'partId') g.setAttribute(name, attr);
  g.setAttribute('position', points);
  g.setAttribute('partId', new T.BufferAttribute(new Uint16Array(pos.count).fill(index), 1));
  g.setIndex(source.index);
  g.computeBoundingBox();
  return g;
}

export function addOvenLining(parts, pieces, fragments) {
  for (const [i, p] of parts.entries()) {
    if (p.study !== 'oven' || p.role !== 'ovenPane' || p.innerPane) continue;
    const frame = parts.findIndex((q) => q.id === p.id && q.role === 'ovenDoor');
    if (frame < 0) continue;
    const { geometry, material } = pieces.get(i + 1),
      box = geometry.boundingBox;
    const door = pieces.get(frame + 1).geometry.boundingBox;
    const size = box.getSize(new T.Vector3()),
      axis = size.x < size.z ? 0 : 2;
    const sign = Math.sign(
      door.getCenter(new T.Vector3()).getComponent(axis) - box.getCenter(new T.Vector3()).getComponent(axis),
    );
    const shift = sign * (size.getComponent(axis) + 0.0052);
    const index = parts.push({ ...p, innerPane: true });
    pieces.set(index, { geometry: inset(geometry, axis, shift, index), material });
    const cuts = fragments.get(i + 1);
    if (cuts)
      fragments.set(
        index,
        cuts.map((g) => inset(g, axis, shift, index)),
      );
  }
}

function protects(p, at) {
  const { role, study } = p,
    box = p.mesh.geometry.boundingBox;
  if (study === 'plates' && role === 'plate') {
    const c = box.getCenter(new T.Vector3());
    return Math.hypot(at.x - c.x, at.z - c.z) > 0.68 * (box.max.x - c.x);
  }
  if (study === 'basin' && role === 'basin') return at.y > T.MathUtils.lerp(box.min.y, box.max.y, 0.68);
  if (study === 'tumbler' && role === 'tumbler') return at.y < T.MathUtils.lerp(box.min.y, box.max.y, 0.36);
  return study === 'mirror' && role === 'mirror';
}

// Release only the struck shell and what was fixed to it. Stacked dishes and
// contents on other objects are passengers, resolved by the mobility solver.
export function brittleRelease(p, hit, batch) {
  if (
    !p.study ||
    p.loose ||
    p.shards ||
    hit.cut ||
    hit.tool === 'drill' ||
    hit.tool === 'saw' ||
    hit.tool === 'pry' ||
    hit.tool === 'spray'
  )
    return;
  const { role, study, kind } = p;
  if (
    (kind !== 'glass' && kind !== 'ceramic') ||
    p.stockKind === 'stone' ||
    role === 'tile' ||
    role === 'wall' ||
    role === 'brick' ||
    role === 'screed' ||
    study === 'fridge'
  )
    return;
  const oven = study === 'oven' && role === 'ovenPane',
    window = study === 'window' && role === 'window';
  // Keep the cereal sample hand-off in joints; hardware owns the shelves,
  // vanity top, splashback and refrigerator, even when made from glass.
  if (!oven && !window && (p.profile !== 'prop' || role === 'oatBowl')) return;
  const shower = study === 'shower' && role === 'showerScreen',
    handle = study === 'coffee' && role === 'mugHandle';
  const first = hit.stage === 1 && !p.free && !hit.landing && !hit.ovenDrop;
  const strong = hit.tool === 'mallet' || hit.tool === 'axe';
  const at = hit.localPoint ?? hit.point.clone().applyMatrix4(p.mesh.matrix.clone().invert());
  const edge = first && protects(p, at);
  const hold = first && (edge || oven || !strong);
  // A light contact may slide a portable vessel, but a chipped bearing or a
  // handle strike must not move the cup or dislodge the stack above a plate.
  if (hold && !edge && !oven && !window && !shower && !handle) return;
  if (handle) hit.vessel = batch.find((q) => q.role === 'mug' && !q.loose);
  if (oven && first && strong) hit.ovenDelay = true;
  const out = new Set();
  if (detailRoles.has(role) && (study === role || edge || handle || oven || shower || study === 'plates')) {
    hit.brittle = true;
    hit.localPoint = at;
  }
  if (hold) {
    hit.effect = handle
      ? 'Handle joint cracked'
      : role === 'mirror'
        ? 'Mirror foil lifted'
        : oven
          ? 'Door glass crazed'
          : shower
            ? 'Safety glass crazed'
            : window
              ? 'Pane cracked'
              : kind === 'glass'
                ? 'Glass foot cracked'
                : 'Glaze chipped';
    hit.scatter = kind === 'glass' ? 0 : strong ? 4 : 1;
    return out;
  }
  out.add(p);
  if (
    (study === 'coffee' && role === 'mug') ||
    study === 'basin' ||
    study === 'shower-tray' ||
    study === 'plant' ||
    study === 'diffuser'
  ) {
    for (const q of batch) if (!q.loose) out.add(q);
  }
  // Toilet tank, lid and flush, bottle cap, wrap, crock spoons and votive
  // wax have directed mount chains. A lid never tears out the bowl below.
  for (const q of out)
    for (const child of q.contents ?? []) if (child.id === p.id && !child.loose) out.add(child);
  hit.effect = handle
    ? 'Handle snapped off'
    : oven
      ? p.innerPane
        ? 'Inner glass shattered'
        : 'Outer glass shattered'
      : kind === 'glass'
        ? 'Glass shattered'
        : 'Ceramic shattered';
  hit.scatter = handle ? 5 : kind === 'glass' ? 17 : 11;
  return out;
}

// Project short marks onto the real rim or flared wall. A decal in the first
// tangent plane would jump the central void in a bowl, or cross a thick foot.
function surface(g, at, facing) {
  const tri = new T.Triangle(),
    nearest = new T.Vector3(),
    normal = new T.Vector3();
  const { position } = g.attributes,
    index = g.index;
  const point = at.clone(),
    n = facing.clone();
  let best = Infinity;
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    tri.setFromAttributeAndIndices(
      position,
      index ? index.getX(i) : i,
      index ? index.getX(i + 1) : i + 1,
      index ? index.getX(i + 2) : i + 2,
    );
    if (tri.getNormal(normal).dot(facing) < 0.18) continue;
    const d = tri.closestPointToPoint(at, nearest).distanceToSquared(at);
    if (d < best) {
      best = d;
      point.copy(nearest);
      n.copy(normal);
    }
  }
  return point.addScaledVector(n, 0.00029);
}

function tangent(n, towards) {
  const v = towards.projectOnPlane(n);
  if (v.lengthSq() < 1e-9) v.set(1, 0, 0).projectOnPlane(n);
  if (v.lengthSq() < 1e-9) v.set(0, 0, 1).projectOnPlane(n);
  return v.normalize();
}

const shadow = [0.02, 0.028, 0.03],
  ivory = [0.94, 0.87, 0.73],
  shine = [0.82, 0.97, 1],
  clay = [0.64, 0.4, 0.22];
function relief(owner, opacity = 1) {
  const xyz = [],
    rgb = [];
  function tri(a, b, c, color) {
    for (const v of [a, b, c]) {
      xyz.push(v.x, v.y, v.z);
      rgb.push(...color);
    }
  }
  function quad(a, b, c, d, color) {
    tri(a, b, c, color);
    tri(c, d, a, color);
  }
  function line(a, b, n, width, end = width * 0.6) {
    const side = new T.Vector3().crossVectors(n, b.clone().sub(a)).normalize();
    quad(a.clone().addScaledVector(side, -width), b.clone().addScaledVector(side, -end), b, a, shadow);
    quad(
      a,
      b,
      b.clone().addScaledVector(side, end * 0.59),
      a.clone().addScaledVector(side, width * 0.59),
      shine,
    );
  }
  function build() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    const mat = new T.MeshBasicMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      transparent: opacity < 1,
      opacity,
      depthWrite: opacity === 1,
      forceSinglePass: true,
    });
    const mesh = new T.Mesh(g, mat);
    mesh.renderOrder = 4;
    owner.add(mesh);
    return mesh;
  }
  return { tri, quad, line, build };
}

function reveal(mesh, delay, duration) {
  const g = mesh.geometry,
    count = g.attributes.position.count;
  return {
    mesh,
    update(age) {
      g.setDrawRange(0, 3 * Math.ceil((count / 3) * smooth(age, delay, delay + duration)));
    },
  };
}

function fissure(owner, start, end, n, width, delay = 0) {
  const lines = relief(owner, 0.95),
    delta = end.clone().sub(start),
    side = new T.Vector3().crossVectors(n, delta);
  let a = surface(owner.geometry, start, n);
  for (const [i, kink] of [0.49, -0.34, 0.17, 0.64, -0.21, 0].entries()) {
    const q = start
      .clone()
      .addScaledVector(delta, (i + 1) / 6)
      .addScaledVector(side, 0.055 * kink);
    const b = surface(owner.geometry, q, n);
    lines.line(a, b, n, width * (1 - i * 0.145), width * (1 - (i + 1) * 0.145));
    a = b;
  }
  return reveal(lines.build(), delay, 0.13);
}

function glaze(owner, role, point, n, opened, rng) {
  const g = owner.geometry,
    box = g.boundingBox,
    center = box.getCenter(new T.Vector3());
  const mug = role === 'mugHandle',
    basin = role === 'basin';
  const along = tangent(n, mug ? up.clone() : center.sub(point)),
    across = new T.Vector3().crossVectors(n, along);
  const span = mug ? 0.0065 : basin ? 0.0113 : 0.0083;
  const end = point
    .clone()
    .addScaledVector(basin ? across : along, mug ? box.max.y - point.y : span * (basin ? 1.57 : 2.12));
  if (mug) end.addScaledVector(n, -0.005);
  const effects = [fissure(owner, point, end, n, 0.00051, basin ? 0.055 : 0)];
  if (!opened) return effects;
  const patch = relief(owner);
  let last;
  for (let i = -3; i <= 3; i++) {
    const x = i / 3,
      width = (1 - 0.83 * x * x) * (0.37 + rng() * 0.19) * span;
    const at = point.clone().addScaledVector(across, x * span);
    const left = surface(g, at.clone().addScaledVector(along, -width * 0.71), n).addScaledVector(n, 0.00042);
    const mid = surface(g, at, n),
      right = surface(g, at.addScaledVector(along, width), n).addScaledVector(n, 0.00079);
    if (last) {
      patch.quad(last.left, left, mid, last.mid, ivory);
      patch.quad(last.mid, mid, right, last.right, mug || basin ? ivory : clay);
      patch.quad(
        last.left,
        left,
        left.clone().addScaledVector(n, -0.0006),
        last.left.clone().addScaledVector(n, -0.0006),
        shadow,
      );
      const pit = last.mid.clone().lerp(mid, 0.51).addScaledVector(n, 0.00018),
        r = (0.021 + rng() * 0.031) * span;
      patch.tri(
        pit.clone().addScaledVector(across, -r),
        pit.clone().addScaledVector(along, r),
        pit.addScaledVector(across, 1.4 * r),
        shadow,
      );
    }
    last = { left, mid, right };
  }
  effects.push(reveal(patch.build(), basin ? 0 : 0.048, 0.07));
  return effects;
}

// Match the upper severed lug in the authored C-shaped handle to the cup.
// The two parts share rest coordinates, even when the complete cup has slid.
function root(handle, cup) {
  const g = handle.mesh.geometry,
    box = g.boundingBox,
    c = box.getCenter(new T.Vector3());
  const center = cup.mesh.geometry.boundingBox.getCenter(new T.Vector3());
  const n = c.clone().sub(center).setY(0).normalize(),
    at = new T.Vector3(),
    point = c.clone();
  let best = Infinity;
  for (let i = 0; i < g.attributes.position.count; i++) {
    at.fromBufferAttribute(g.attributes.position, i);
    if (at.y <= c.y) continue;
    const distance = at.dot(n);
    if (distance < best) {
      best = distance;
      point.copy(at);
    }
  }
  return { point, n };
}

function glassFoot(owner, at, normal) {
  const box = owner.geometry.boundingBox,
    size = box.getSize(new T.Vector3()),
    center = box.getCenter(new T.Vector3());
  const radial = at.clone().sub(center).setY(0);
  if (radial.lengthSq() < 1e-8) radial.copy(normal).setY(0);
  if (radial.lengthSq() < 1e-8) radial.x = 1;
  radial.normalize();
  const wall = (t) =>
    center
      .clone()
      .setY(box.min.y + size.y * t)
      .addScaledVector(radial, 0.5 * Math.min(size.x, size.z));
  return [fissure(owner, wall(0.103), wall(0.43), radial, 0.00066)];
}

function craze(owner, at, n, oven, rng) {
  const cracks = relief(owner, 0.91),
    frost = oven && relief(owner, 0.31);
  const box = owner.geometry.boundingBox,
    right = tangent(n, new T.Vector3(1, 0, 0));
  const vertical = new T.Vector3().crossVectors(n, right),
    pitch = oven ? 0.0136 : 0.024;
  const previous = [],
    segments = [];
  for (let row = -3; row <= 3; row++) {
    let left;
    for (let col = 0; col <= 8; col++) {
      const x = col - 4 + (rng() - 0.5) * 0.72,
        y = row + (rng() - 0.5) * 0.7;
      const point = at
        .clone()
        .addScaledVector(right, x * pitch)
        .addScaledVector(vertical, y * pitch);
      const below = previous[col];
      let next;
      if (box.distanceToPoint(point) < 0.0001) {
        next = point.addScaledVector(n, 0.00029);
        segments.push({ next, left, below, d: x * x + y * y });
      }
      previous[col] = left = next;
    }
  }
  for (const { next, left, below } of segments.sort((a, b) => a.d - b.d)) {
    if (left) cracks.line(left, next, n, 0.00042, 0.00057);
    if (below) cracks.line(below, next, n, 0.00046, 0.00041);
    if (frost && left && below) frost.tri(left, next.clone().addScaledVector(n, 0.00043), below, shine);
  }
  const effects = [reveal(cracks.build(), 0, 0.105)];
  if (frost) effects.push(reveal(frost.build(), 0.012, 0.11));
  return effects;
}

function facet(owner, at, n, mirror, index) {
  const box = owner.geometry.boundingBox,
    along = tangent(n, box.getCenter(new T.Vector3()).sub(at));
  const side = new T.Vector3().crossVectors(n, along),
    span = mirror ? 0.065 : 0.031;
  const root = at
    .clone()
    .addScaledVector(along, 0.29 * span)
    .clamp(box.min, box.max);
  const a = surface(owner.geometry, root.clone().addScaledVector(side, -0.18 * span), n);
  const b = surface(owner.geometry, root.clone().addScaledVector(side, 0.31 * span), n);
  const tip = surface(
    owner.geometry,
    at
      .clone()
      .addScaledVector(along, span)
      .addScaledVector(side, 0.12 * span),
    n,
  );
  const back = relief(owner, 0.88);
  for (const v of [a, b, tip]) v.addScaledVector(n, 0.00035);
  back.tri(a, b, tip, shadow);
  back.line(a, tip, n, 0.0008);
  back.line(b, tip, n, 0.00053);
  // Reuse the live vanity reflection. The film samples a displaced patch of
  // the reflection while its physical hinge stays pinned to the same edge.
  const offset = along.clone().multiplyScalar(mirror ? 0.026 : 0);
  const g = new T.BufferGeometry().setFromPoints([
    b.clone().add(offset),
    a.clone().add(offset),
    tip.clone().add(offset),
  ]);
  g.computeVertexNormals();
  g.setAttribute('partId', new T.Uint16BufferAttribute([index, index, index], 1));
  g.setAttribute('outside', new T.Uint8BufferAttribute([1, 1, 1], 1));
  g.setAttribute('uv', new T.BufferAttribute(new Float32Array(6), 2));
  const mesh = new T.Mesh(g, owner.material);
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 5;
  owner.add(mesh);
  const axis = b.clone().sub(a).normalize(),
    pivot = a.clone().addScaledVector(n, 0.00014);
  const anchor = pivot.clone().add(offset),
    pos = new T.Vector3();
  return [
    reveal(back.build(), 0, 0.045),
    {
      mesh,
      shared: true,
      update(age) {
        mesh.matrix.makeRotationAxis(axis, -smooth(age, 0, 0.225) * (mirror ? 0.175 : 0.35));
        mesh.matrix.setPosition(pos.copy(anchor).applyMatrix4(mesh.matrix).negate().add(pivot));
        mesh.matrixWorldNeedsUpdate = true;
      },
    },
  ];
}

function grains(owner, box, at, oven, rng) {
  const rail = relief(owner, 0.85),
    size = box.getSize(new T.Vector3()),
    axis = size.x > size.z ? 'x' : 'z';
  const depth = axis === 'x' ? 'z' : 'x',
    half = Math.min(oven ? 0.07 : 0.08, size[axis] * 0.425),
    pitch = half / 8;
  const seat = box.getCenter(new T.Vector3());
  seat[axis] = T.MathUtils.clamp(at[axis], box.min[axis] + half, box.max[axis] - half);
  seat.y = oven ? box.min.y : box.max.y;
  // Bake in arrival order so a delayed grain isn't visible suspended above
  // the channel before its fall starts.
  const grains = Array.from({ length: 15 }, (_, i) => ({ i: i - 7, delay: 0.03 + rng() * 0.215 })).sort(
    (a, b) => a.delay - b.delay,
  );
  for (const { i } of grains) {
    const r = Math.min(0.0052, pitch * 0.52) * (0.57 + 0.43 * rng());
    const p = seat.clone();
    p[axis] += (i + (rng() - 0.5) * 0.32) * pitch;
    p[depth] += (rng() - 0.5) * 0.004;
    const point = (x, z, h) =>
      p
        .clone()
        .setY(p.y + h * r)
        .setComponent(axis === 'x' ? 0 : 2, p[axis] + x * r)
        .setComponent(depth === 'x' ? 0 : 2, p[depth] + z * r);
    const base = [point(-1, -0.7, 0), point(1, -0.7, 0), point(1, 0.7, 0), point(-0.7, 0.7, 0)];
    const top = [point(-1, -0.7, 0.82), point(1, -0.7, 1.38), point(1, 0.7, 1.05), point(-0.7, 0.7, 0.71)];
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4;
      rail.quad(base[j], base[k], top[k], top[j], j % 2 ? [0.3, 0.46, 0.49] : [0.11, 0.23, 0.24]);
    }
    rail.quad(...top, shine);
  }
  const mesh = rail.build(),
    pos = mesh.geometry.attributes.position,
    rest = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) rest[i] = pos.getY(i);
  return [
    {
      mesh,
      update(age) {
        let count = 0;
        for (const { delay } of grains) {
          if (age <= delay) break;
          const drop = smooth(age, delay, delay + 0.28),
            rise = 0.07 * (1 - drop * drop);
          for (let j = count; j < count + 30; j++) pos.setY(j, rest[j] + rise);
          count += 30;
        }
        mesh.geometry.setDrawRange(0, count);
        pos.needsUpdate = true;
      },
    },
  ];
}

export function createBrittleDetails(parts) {
  const active = new Map();
  function remove(p) {
    for (const { mesh, shared } of active.get(p).effects) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      if (!shared) mesh.material.dispose();
    }
    active.delete(p);
  }
  function advance(entry, now) {
    const age = now === undefined ? 0.6 : Math.max(0, now - entry.start);
    for (const e of entry.effects) e.update(age);
    entry.settled = age >= 0.54;
  }
  function mark(hit, now) {
    if (!hit.brittle || hit.rehit || hit.shard !== undefined || hit.cut || hit.scoring) return false;
    const p = parts[hit.piece],
      role = p.role,
      opened = !!(p.shards || p.loose);
    if (active.has(p)) remove(p);
    const rng = createRng(hit.seed),
      oven = role === 'ovenPane',
      shower = role === 'showerScreen';
    let owner = p,
      effects;
    let point = hit.localPoint,
      n = hit.localNormal ?? up;
    if (oven || shower) {
      if (opened) {
        owner = parts.find(
          (q) =>
            q?.id === p.id &&
            (oven ? q.role === 'ovenDoor' : q.role === 'channel' && q.center.y < p.center.y),
        );
        if (!owner || owner.loose) return true;
        effects = grains(owner.mesh, (oven ? p : owner).mesh.geometry.boundingBox, point, oven, rng);
      } else effects = craze(p.mesh, point, n, oven, rng);
    } else if (role === 'mugHandle') {
      owner = hit.vessel;
      if (!owner || owner.loose) return true;
      ({ point, n } = root(p, owner));
      effects = glaze(owner.mesh, role, point, n, opened, rng);
    } else if (opened) {
      if (role === 'window' || role === 'plate' || role === 'basin') {
        let d = role === 'window' ? 0.115 : 0.02;
        for (const q of p.shards ?? []) {
          if (role === 'window' && (q.loose || !q.mesh.geometry.userData.seated)) continue;
          const g = q.mesh.geometry;
          if (g.boundingBox.distanceToPoint(point) >= d) continue;
          const nearest = surface(g, point, n),
            distance = nearest.distanceTo(point);
          if (distance < d) {
            owner = q;
            d = distance;
          }
        }
        if (owner !== p) {
          point = surface(owner.mesh.geometry, point, n);
          effects =
            role === 'window'
              ? facet(owner.mesh, point, n, false, p.index)
              : glaze(owner.mesh, role, point, n, true, rng);
        }
      }
    } else if (role === 'mirror') effects = facet(p.mesh, point, n, true, p.index);
    else if (role === 'tumbler') effects = glassFoot(p.mesh, point, n);
    else if (role === 'plate' || role === 'basin')
      effects = glaze(p.mesh, role, point, n, hit.tool === 'mallet' || hit.tool === 'axe', rng);
    if (effects) {
      const entry = { owner, effects, start: now, hit, opened };
      active.set(p, entry);
      advance(entry, now);
    }
    return true;
  }
  function tick(now) {
    for (const [p, e] of active) {
      if (
        e.owner.shards ||
        (e.owner.mesh.userData.shard !== undefined && !e.owner.mesh.parent) ||
        (e.owner.loose && (p.role === 'showerScreen' || p.role === 'ovenPane'))
      ) {
        remove(p);
        if (e.hit.ovenDelay && !e.opened && p.shards) mark(e.hit, now);
      } else if (!e.settled) advance(e, now);
    }
  }
  function clear() {
    for (const p of active.keys()) remove(p);
  }
  return { mark, tick, clear };
}
