import * as T from 'three';
import { createRng } from '../util/rng.js';
import { createDrapes } from './drapes.js';
import { createRug } from './rug.js';
import { refine, refinedGeometry } from '../render/refine.js';
import { stitch } from './cloth-net.js';

// Only an actual mounting can fail. A slit through a blanket, however wide,
// never creates a rigid falling shell over the timber underneath it.
export function textileRelease(batch, p, hit, out) {
  if (!p.study) return;
  if (p.drape) {
    out.delete(p);
    return;
  }
  if (!p.loose && (p.weave === 'foam' || p.weave === 'down')) {
    const power = hit.tool === 'mallet' ? 2 : 1;
    if ((hit.textileLoad ?? hit.stage * power) >= (p.weave === 'down' ? 3 : 4)) {
      out.add(p);
      hit.effect = p.weave === 'down' ? 'Cushion freed' : 'Upholstery torn loose';
    }
  }
  if (!out.has(p)) return;
  if (p.profile === 'chair' && p.role === 'seat' && p.kind === 'wood') {
    for (const q of batch) if (!q.loose && q.role === 'seat' && q.weave === 'foam') out.add(q);
  }
  if (p.profile === 'sofa' && p.role === 'frame' && p.kind === 'wood') {
    for (const q of batch) if (!q.loose && q.weave === 'foam' && q.bay === p.bay) out.add(q);
  }
}

// These parts have their own continuous mesh. A contact belongs to the cloth at
// that point, not to a room-space grid cell or the entire metre-wide cushion.
export function weaveOf({ profile, kind, role }) {
  if (kind !== 'fabric') return;
  if (role === 'rug' || role === 'bathMat') return 'pile';
  if (role === 'duvet' || role === 'cushion' || profile === 'pillow') return 'down';
  if (profile === 'sofa' || role === 'mattress' || (profile === 'chair' && role === 'seat')) return 'foam';
  if (profile === 'cloth' && role !== 'hamper' && role !== 'shopper' && role !== 'webbing') return 'sheet';
}

// Work in metres on the original weave. Keep the centreline fixed
// as a cut grows: rebuilding the pile must never sew a hole back up.
const cuts = {
  saw: { reach: 0.045, kick: 0.42 },
  drill: { reach: 0.031, kick: 0.16 },
  pry: { reach: 0.085, kick: 1.32 },
};
function opening(tool, stage, narrow) {
  const cut = cuts[tool];
  if (!cut) return;
  const drill = tool === 'drill',
    saw = tool === 'saw',
    pry = tool === 'pry';
  const width = drill ? 0.017 + 0.003 * stage : saw ? 0.016 + 0.002 * stage : 0.023 + 0.005 * stage;
  const length = drill ? width : (saw ? 0.12 + 0.024 * stage : 0.058 + 0.014 * stage) * (narrow ? 0.72 : 1);
  const axis = (y) => (pry ? 0.48 * Math.abs(y) : saw ? 0.002 * Math.sin(310 * y) : 0);
  function distanceSq(x, y) {
    if (Math.abs(y) > 2 * length) return Infinity;
    return ((x - axis(y)) / width) ** 2 + (y / length) ** 2;
  }
  return { tool, width, length, axis, distanceSq, kick: cut.kick, short: drill };
}

export function seamAt(hit, hits) {
  const local = hit.study && hit.weave === 'sheet' && hit.role !== 'curtain' && hit.role !== 'bedding';
  const cut = cuts[hit.tool],
    normal = (cut && hit.paintNormal) || hit.localNormal;
  let closest = Math.min(local ? 0.05 : hit.study ? 0.1 : 0.14, cut?.reach ?? Infinity) ** 2,
    anchor,
    load = 0;
  for (const h of hits) {
    // A bore beside a saw slit starts its own hole, not a replacement slit.
    if (h.piece !== hit.piece || !h.seam || cuts[h.tool] !== cut || h.seam.normal.dot(normal) < 0.48) continue;
    if (
      local &&
      Math.abs(h.seam.normal.dot(hit.localPoint) - h.seam.normal.dot(h.seam.origin)) >
        (hit.role === 'foldedTowel' ? 0.0085 : 0.0165)
    )
      continue;
    const d = h.seam.origin.distanceToSquared(hit.localPoint);
    if (d < closest) {
      closest = d;
      anchor = h.seam;
      load = 0;
    }
    if (anchor === h.seam) load = Math.max(load, h.textileLoad ?? h.stage);
  }
  if (hit.study) hit.textileLoad = load + (hit.tool === 'mallet' ? 2 : 1);
  return (
    anchor ?? {
      origin: hit.localPoint,
      normal: hit.weave === 'pile' ? new T.Vector3(0, 1, 0) : normal,
      index: hits.length,
    }
  );
}

export const seamRadius = (stage) => 0.045 + 0.047 * Math.min(5, stage);

// The outer face and the inside of the loose knit are both indexed. Remove
// only triangles crossed by the slit. Picking and shadow depth see the same gap.
function slit(p, patch, indices) {
  const g = p.mesh.geometry,
    { fibreRest: rest, uv } = g.attributes,
    index = g.index;
  const { origin, normal, tangent, along, radius, depth, cut } = patch;
  const center = new T.Vector3(),
    corner = new T.Vector3();
  // Match front and reverse in material space through the depth of the
  // eiderdown. On a shirt, keep a nearby cuff out of a tear in the body.
  const tailored = p.study === 'shirt' || p.study === 'jeans';
  const mapped =
    p.study && uv && (tailored || p.role === 'duvet' || p.role === 'bathTowel' || p.role === 'curtain');
  const at = new T.Vector3();
  function pattern(i, v) {
    if (tailored) stitch(uv, i, v);
    else v.set(uv.getX(i), uv.getY(i), 0);
    return v;
  }
  let width, length;
  if (mapped) {
    let nearest,
      dist = Infinity;
    for (const i of indices) {
      const d = corner.fromBufferAttribute(rest, i).distanceToSquared(origin);
      if (d < dist) {
        nearest = i;
        dist = d;
      }
    }
    pattern(nearest, at);
    if (tailored) {
      width = at.z ? 0.14 : p.study === 'shirt' ? 0.32 : 0.23;
      length = at.z ? 0.64 : p.study === 'shirt' ? 1.42 : 1.26;
    } else if (p.role === 'duvet') {
      width = 1.9;
      length = 1.78;
    } else if (p.role === 'bathTowel') {
      width = 0.49;
      length = 1.19;
    } else {
      width = Math.max(p.size.x, p.size.z);
      length = p.size.y;
    }
  }
  function inside(x, y) {
    if (cut) return cut.distanceSq(x, y) < 1;
    x /= radius;
    y /= radius;
    const bend = mapped ? 0.012 * Math.sin(y * 89) : 0.26 * y + 0.029 * Math.sin(y * 17);
    return (x + bend) ** 2 * 15 + y * y < 0.55;
  }
  // A coarse fold can cover an entire drill bit between three vertices.
  // Always remove the actual contact face, even if its centroid lies outside.
  const face = cut && new T.Triangle();
  let write = 0;
  const count = Math.min(index.count, g.drawRange.count);
  for (let i = 0; i < count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2);
    if (mapped) {
      pattern(a, center)
        .add(pattern(b, corner))
        .add(pattern(c, corner))
        .multiplyScalar(1 / 3)
        .sub(at);
      const x = center.x * width,
        y = center.y * length;
      const cross = p.role === 'duvet' ? y : x,
        run = p.role === 'duvet' ? x : y;
      if (center.z === 0 && inside(cross, run)) continue;
    } else {
      center
        .fromBufferAttribute(rest, a)
        .add(corner.fromBufferAttribute(rest, b))
        .add(corner.fromBufferAttribute(rest, c))
        .multiplyScalar(1 / 3)
        .sub(origin);
      if (Math.abs(center.dot(normal)) < depth && inside(center.dot(tangent), center.dot(along))) continue;
    }
    if (
      face &&
      corner.fromBufferAttribute(rest, a).distanceToSquared(origin) < 0.15 ** 2 &&
      face.setFromAttributeAndIndices(rest, a, b, c).closestPointToPoint(origin, corner).distanceToSquared(origin) < 1e-10
    )
      continue;
    index.array[write++] = a;
    index.array[write++] = b;
    index.array[write++] = c;
  }
  g.setDrawRange(0, write);
  index.needsUpdate = true;
}

// Short strips sewn to actual vertices at the torn lip. The root follows the
// same spring as the cushion. Free tips sag and flutter longer than the fabric.
function threads(p, patch, indices) {
  const { tangent, along, normal, origin, stage, radius, cut } = patch;
  const g = p.mesh.geometry,
    { fibreRest: rest } = g.attributes;
  const roots = [],
    rng = createRng(p.index * 911 + stage * 131 + patch.index * 47),
    v = new T.Vector3();
  const point = new T.Vector3(),
    lateral = new T.Vector3(),
    colors = [],
    tris = [],
    uv = [];
  const sheet = p.weave === 'sheet',
    count = 5 * stage,
    depth = sheet ? 0.029 : 0.038;
  const terry = p.role === 'bathTowel' || p.role === 'foldedTowel' || p.role === 'faceCloth';
  const foam = p.weave === 'foam',
    native = !!p.study;
  const skin = p.mesh.material,
    tex = g.attributes.uv;
  // A cut vertex can survive in the position buffer after its last face was
  // removed. Sew the fringe only to triangles that still exist.
  let attached;
  if (patch.open) {
    attached = new Uint8Array(rest.count);
    for (let i = 0; i < g.drawRange.count; i++) attached[g.index.getX(i)] = 1;
  }
  for (let i = 0; i < count; i++) {
    const y = (cut ? 1.86 : 1.28) * ((i + 0.12 + 0.76 * rng()) / count - 0.5);
    const release =
      cut?.tool === 'saw' ? (0.045 * i) / count : (terry ? 0.13 : 0.077) + ((terry ? 0.27 : 0.19) * i) / count;
    const first = roots.length,
      run = y * radius;
    const ripple = cut ? 0 : 0.029 * Math.sin(17 * y) * radius;
    const axis = cut ? cut.axis(run) : -0.26 * run - ripple;
    const bank = cut
      ? cut.width * Math.sqrt(1 - y * y)
      : radius *
        (attached
          ? Math.sqrt(Math.max(0, (0.55 - y * y) / 15))
          : (0.03 + 0.053 * stage) * Math.sqrt(1 - y * y));
    for (const side of [-1, 1]) {
      point
        .copy(origin)
        .addScaledVector(tangent, axis + side * bank)
        .addScaledVector(along, run);
      let nearest,
        dist = depth * depth;
      for (const j of indices) {
        if (attached && !attached[j]) continue;
        const d = v.fromBufferAttribute(rest, j).distanceToSquared(point);
        if (d >= dist || Math.abs(v.sub(origin).dot(normal)) > Math.min(depth, patch.depth)) continue;
        if (side * (v.dot(tangent) - (cut ? axis : -0.26 * v.dot(along) - ripple)) <= 0) continue;
        dist = d;
        nearest = j;
      }
      if (nearest === undefined) continue;
      const strip = cut ? cut.tool === 'pry' && side > 0 : stage >= 3 && i % 6 === 1,
        offset = roots.length * 8;
      const width = strip ? 0.004 + rng() * 0.005 : 0.0005 + rng() * 0.0007;
      const length =
        ((strip ? 0.027 : 0.008) + (0.008 + 0.007 * stage) * rng()) *
        (cut?.tool === 'pry' ? 1.65 : cut?.short ? 0.45 : 1);
      const color = skin.color.clone().multiplyScalar(0.64 + 0.55 * rng());
      const u = tex?.getX(nearest) ?? 0,
        v0 = tex?.getY(nearest) ?? 0;
      // Sample the original yarn at its stitch, including printed stripes.
      for (let k = 0; k < 8; k++) uv.push(u, v0);
      const direction = normal
        .clone()
        .multiplyScalar(0.48 + rng() * 0.33)
        .addScaledVector(tangent, side * (0.2 + rng() * 0.64));
      direction.y -= 0.34;
      direction.normalize().multiplyScalar(length);
      lateral.copy(along).multiplyScalar(width);
      roots.push({ nearest, direction, edge: lateral.clone(), phase: rng() * 6.28, release });
      for (let k = 0; k < 8; k++) colors.push(color.r, color.g, color.b);
      for (let a = offset; a < offset + 6; a += 2) tris.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    if (roots.length === first + 2 && !cut?.short) {
      roots[first].other = roots[first + 1].nearest;
      roots[first + 1].other = roots[first].nearest;
    }
  }
  const geometry = new T.BufferGeometry();
  const yarn = tris.length,
    fill = [];
  // Span consecutive stitches with one irregular ribbon of batting. The
  // edges retreat into the seam; loose fibres break the outline at its crest.
  if (!sheet && !cut && stage >= (native ? 2 : 3)) {
    const down = p.weave === 'down',
      rows = Math.ceil(radius * 190),
      cols = 12;
    const color = new T.Color(down ? 0xfff6e6 : 0xd9bd8b),
      base = new T.Vector3();
    let last;
    for (let i = 0; i <= rows; i++) {
      const y = (native && down ? 0.62 : 1.32) * (i / rows - 0.5);
      const bank = patch.open ? 0.19 * radius : 0;
      point
        .copy(origin)
        .addScaledVector(along, y * radius)
        .addScaledVector(tangent, bank - (0.26 * y + 0.029 * Math.sin(17 * y)) * radius);
      let nearest,
        dist = 0.032 ** 2;
      for (const j of indices) {
        if (attached && !attached[j]) continue;
        const d = v.fromBufferAttribute(rest, j).distanceToSquared(point);
        if (d < dist) {
          dist = d;
          nearest = j;
        }
      }
      if (nearest === undefined) {
        last = undefined;
        continue;
      }
      const offset = colors.length / 3,
        shape = [];
      const taper = Math.sqrt(Math.max(0, 1 - (y / (native && down ? 0.32 : 0.67)) ** 2));
      const width = (native && down ? 0.012 : 0.014 + 0.009 * Math.max(0, stage - 3)) * taper;
      const loft =
        (down ? 0.026 : 0.019) * taper * (0.82 + 0.24 * Math.sin(21 * y) + 0.16 * Math.sin(44 * y));
      // Retain the smooth run between stitches even on a coarse seat mesh.
      base.fromBufferAttribute(rest, nearest).sub(point);
      base.addScaledVector(normal, -base.dot(normal));
      function vertex(v, tone) {
        shape.push(v.x, v.y, v.z);
        colors.push(color.r * tone, color.g * tone, color.b * tone);
        uv.push(0, 0);
      }
      for (let j = 0; j <= cols; j++) {
        const x = (2 * j) / cols - 1,
          crown = 1 - x * x;
        const grain = rng() - 0.5;
        const lift =
          (foam && native ? 0.005 - 0.018 * crown : loft * crown - 0.009 * x * x) +
          0.005 * grain +
          0.003 * Math.sin(9 * x + 19 * y);
        v.copy(tangent)
          .multiplyScalar(width * x)
          .addScaledVector(normal, lift)
          .sub(base);
        vertex(v, 0.18 + 0.44 * crown + 0.26 * grain);
        if (j && last !== undefined) {
          const a = last + j,
            b = offset + j;
          tris.push(a - 1, b - 1, b, a - 1, b, a);
        }
      }
      if (down || rng() < 0.72) {
        for (let k = 0; k < (down ? 6 : 3); k++) {
          const j = 1 + Math.floor(rng() * (cols - 1)),
            a = colors.length / 3;
          v.fromArray(shape, 3 * j);
          vertex(v, 0.59);
          v.addScaledVector(along, 0.0006 + rng() * 0.0008);
          vertex(v, 0.64);
          v.addScaledVector(normal, 0.002 + rng() * (down ? 0.014 : 0.006))
            .addScaledVector(tangent, (rng() - 0.5) * 0.018)
            .addScaledVector(along, 0.005);
          vertex(v, 0.88);
          tris.push(a, a + 1, a + 2);
        }
      }
      last = offset;
      fill.push({ nearest, shape, offset, phase: 4 * y });
    }
  }
  // A raised cord follows one bank. The pale lining initially spans the
  // exposed pit, then peels back towards that cord as the stitches snap.
  const welts = [];
  if (foam && native && !cut) {
    let previous;
    for (let i = 0; i < roots.length; i++) {
      const root = roots[i];
      if (root.other === undefined || (i && roots[i - 1].other === root.nearest)) continue;
      const offset = colors.length / 3;
      for (let j = 0; j < 6; j++) {
        const light = j < 2 ? 0.45 : j === 2 ? 0.86 : 0.72;
        colors.push(light, light * 0.945, light * 0.8);
        uv.push(0, 0);
      }
      if (previous !== undefined)
        for (const j of [0, 1, 2, 4]) {
          const a = previous + j,
            b = offset + j;
          tris.push(a, a + 1, b, a + 1, b + 1, b);
        }
      welts.push({ root, offset });
      previous = offset;
    }
  }
  const attr = new T.BufferAttribute(new Float32Array(colors.length), 3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position', attr);
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(tris);
  const fabric = { vertexColors: true, side: T.DoubleSide, roughness: 0.95, flatShading: true };
  const materials = [new T.MeshStandardMaterial({ ...fabric, map: skin.map })];
  if (yarn) geometry.addGroup(0, yarn, 0);
  if (fill.length || welts.length) {
    geometry.addGroup(yarn, tris.length - yarn, 1);
    geometry.setAttribute(
      'normal',
      new T.BufferAttribute(new Float32Array(colors.length), 3).setUsage(T.DynamicDrawUsage),
    );
    materials.push(new T.MeshStandardMaterial({ ...fabric, flatShading: false }));
  }
  const mesh = new T.Mesh(geometry, materials);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  p.mesh.add(mesh);
  const across = new T.Vector3();
  function draw(age) {
    let k = 0;
    const swing = Math.exp(-age * 3.7) * 0.021;
    for (const { nearest, direction, edge, phase, release, other } of roots) {
      point.fromBufferAttribute(g.attributes.position, nearest);
      const recoil = other === undefined ? 1 : T.MathUtils.smoothstep(age - release, 0, 0.047);
      if (recoil < 1) across.fromBufferAttribute(g.attributes.position, other).sub(point).multiplyScalar(0.5);
      for (let j = 0; j <= 3; j++) {
        const t = j / 3;
        v.copy(point).addScaledVector(direction, t * recoil);
        if (recoil < 1) v.addScaledVector(across, t * (1 - recoil));
        const lift =
          0.006 * t * (2 - t) + recoil * t * (0.023 * (1 - t) + swing * Math.sin(23 * age + phase - 2 * t));
        v.addScaledVector(normal, lift);
        v.y -= 0.015 * t * t * recoil;
        for (const sign of [-1, 1]) {
          lateral.copy(v).addScaledVector(edge, sign * (1 - 0.78 * t));
          attr.setXYZ(k++, lateral.x, lateral.y, lateral.z);
        }
      }
    }
    for (const { nearest, shape, offset, phase } of fill) {
      point.fromBufferAttribute(g.attributes.position, nearest);
      const bloom = T.MathUtils.smoothstep(age, 0.045 + 0.018 * phase, 0.25 + 0.033 * phase);
      point.addScaledVector(normal, Math.sin(age * 22 + phase) * swing * 0.15 - (1 - bloom) * 0.011);
      for (let j = 0; j < shape.length; j += 3) {
        v.fromArray(shape, j);
        v.addScaledVector(normal, (bloom - 1) * 0.85 * v.dot(normal));
        v.add(point);
        attr.setXYZ(offset + j / 3, v.x, v.y, v.z);
      }
    }
    for (const { root, offset } of welts) {
      point.fromBufferAttribute(g.attributes.position, root.nearest);
      across.fromBufferAttribute(g.attributes.position, root.other).sub(point);
      const peel = T.MathUtils.smoothstep(age - root.release, 0, 0.16);
      for (let j = 0; j < 6; j++) {
        const f = j / 3;
        v.copy(point);
        if (j < 4)
          v.addScaledVector(normal, 0.003 + 0.007 * Math.sin(f * Math.PI)).addScaledVector(
            tangent,
            0.009 * f - 0.005,
          );
        else
          v.addScaledVector(normal, 0.004 + peel * 0.006).addScaledVector(
            across,
            j === 4 ? 0 : 1 - peel * 0.94,
          );
        attr.setXYZ(offset + j, v.x, v.y, v.z);
      }
    }
    if (fill.length || welts.length) geometry.computeVertexNormals();
    attr.needsUpdate = true;
  }
  return {
    draw,
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      for (const mat of materials) mat.dispose();
    },
  };
}

function panel(p, drapes) {
  // The moulded seat has a dense rounded edge but only a few long triangles
  // across the centre. Refine the closed skin once, never the rigid body.
  let g = p.mesh.geometry;
  if (p.study && !p.drape && p.weave === 'foam') {
    const change = refine(g, 0.017, 18000, () => true);
    if (change.parents.length) {
      p.mesh.geometry = g = refinedGeometry(g, change);
      g.computeBoundingBox();
    }
  }
  const rest = g.attributes.fibreRest;
  const position = new T.BufferAttribute(drapes.vertices(p) ?? new Float32Array(3 * rest.count), 3).setUsage(
    T.DynamicDrawUsage,
  );
  const v = new T.Vector3(),
    shift = new T.Vector3(),
    base = new T.Vector3();
  for (let i = 0; i < rest.count; i++) position.setXYZ(i, rest.getX(i), rest.getY(i), rest.getZ(i));
  g.setAttribute('position', position);
  const settled = position.array.slice(),
    trim = new Map(),
    waves = [];
  const original = g.index;
  let torn = false,
    lastTime = 0,
    rewind;
  const foam = p.weave === 'foam',
    sheet = p.weave === 'sheet',
    limit = foam ? 0.091 : 0.134;
  let slip;
  function slide(seat, time) {
    if (slip) return;
    const seatBox = seat.rest?.box ?? seat.box;
    const center = seatBox.getCenter(new T.Vector3());
    const base = seatBox.max.y;
    const target = new Float32Array(settled.length);
    // Fold the high hanging section onto the cushion. The hems that
    // already drape over the edge stay down rather than lifting as a block.
    for (let i = 0; i < rest.count; i++) {
      const x = rest.getX(i),
        y = rest.getY(i),
        z = rest.getZ(i);
      const height = Math.max(0, y - base),
        fall = T.MathUtils.smoothstep(height, 0, 0.46);
      const fold = height * 32 + 5 * x + 9 * z;
      target[3 * i] = fall * ((center.x - x) * 0.37 + 0.044 * Math.sin(fold));
      target[3 * i + 1] = Math.min(0, 0.105 * height + 0.017 * (1 + Math.cos(fold)) + 0.011 - height);
      target[3 * i + 2] = fall * ((center.z - z) * 0.71 + 0.065 * Math.cos(fold * 0.84));
    }
    slip = { target, time: time ?? -Infinity };
  }
  const backing = p.role === 'seat' || p.role === 'mattress' ? g.boundingBox.min.y : 0;
  const { kick = 1, spread: width = 1, lift = 1, peak, tail = 1, echo = 0 } = p.motion ?? {};
  const tempo = peak ? T.MathUtils.clamp(0.092 / peak, 0.64, 1.42) : 1;
  // Thin textiles can crumple upward but cannot travel through their support.
  const floorAt = (y) => Math.min(y, backing + 0.002 + Math.max(0, y - backing) * 0.22);
  if (!g.boundingSphere) g.computeBoundingSphere();
  g.boundingSphere.radius += limit;
  function apply(patch, time, primary) {
    const { origin, normal, along, tangent, stage, radius, cut } = patch;
    const spread = (cut ? radius + 0.09 : foam ? 0.32 : p.drape && p.study && sheet ? 0.32 : 0.53) * width;
    const amplitude = (foam ? 0.061 : sheet ? 0.112 : 0.087) * kick * (cut?.kick ?? 1);
    const indices = [],
      delays = [],
      weights = [],
      folds = [];
    for (let i = 0; i < rest.count; i++) {
      base.fromBufferAttribute(rest, i);
      v.subVectors(base, origin);
      const d = v.lengthSq();
      if (d >= spread * spread) continue;
      const r = Math.sqrt(d),
        x = v.dot(tangent),
        y = v.dot(along),
        z = v.dot(normal);
      const falloff = (1 - d / (spread * spread)) ** 2;
      const fold = Math.sin(47 * x + 4 * Math.sin(13 * y) + 9 * z) * Math.sin(27 * y + 13 * x);
      const pressure = Math.exp(-d / (foam ? 0.013 : 0.028));
      const across = cut ? x - cut.axis(y) : x + 0.26 * y;
      const lip = primary
        ? Math.exp(
            -(
              (Math.abs(across) - (cut?.width ?? 0.23 * radius)) ** 2 / 0.00075 +
              (y * y) / (radius * radius) +
              (z * z) / 0.006
            ),
          )
        : 0;
      // Approach the new resting fold, not an additional translation per hit.
      // Otherwise the lips eventually cross over the opening and seal it again.
      const open = patch.open && primary;
      const pit =
        !open && foam && primary && p.study && stage >= 2
          ? Math.exp(-((x * x) / 0.0013 + (y * y) / 0.006 + (z * z) / 0.0016)) * 0.021
          : 0;
      const sink = open ? 0.004 : foam ? (p.study ? 0.008 : 0.014) * stage + pit : 0.016 + stage * 0.005;
      shift
        .fromArray(settled, i * 3)
        .sub(base)
        .multiplyScalar(1 - falloff);
      const snag = cut?.tool === 'pry' && across > 0,
        stress = cut?.kick ?? 1;
      shift.addScaledVector(
        normal,
        snag ? 0.045 * lip : stress * (-sink * pressure + 0.003 * stage * lip + falloff * fold * (foam ? 0.002 : 0.012)),
      );
      const pull = open ? 0.013 * Math.tanh(across * 67) : -0.085 * x;
      shift.addScaledVector(tangent, stress * falloff * ((foam ? 0.003 : 0.006) * fold + pull));
      shift.y -= stress * falloff * (1 - Math.abs(normal.y)) * (sheet ? 0.018 : 0.004);
      shift.clampLength(0, foam ? 0.066 : 0.074).add(base);
      shift.y = Math.max(floorAt(base.y), shift.y);
      shift.toArray(settled, i * 3);
      indices.push(i);
      delays.push(r / (foam ? 3.3 : 1.92));
      weights.push(falloff * amplitude * (0.62 + 0.38 * pressure + 0.19 * fold));
      folds.push(fold);
    }
    if (!indices.length) return;
    if (primary) {
      if (patch.open) {
        if (!torn) {
          g.setIndex(original.clone());
          torn = true;
        }
        slit(p, patch, indices);
      }
      if (stage >= 2 || cut) {
        trim.get(patch.index)?.dispose();
        const tuft = threads(p, patch, indices);
        tuft.time = time;
        trim.set(patch.index, tuft);
      }
    }
    if (time !== undefined) waves.push({ time, normal, tangent, indices, delays, weights, folds });
  }
  function hook(n, restore) {
    const index = -1 - n.x;
    if (trim.has(index)) return;
    const normal = p.size.x < p.size.z ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 0, 1);
    const tangent = new T.Vector3().crossVectors(normal, new T.Vector3(0, 1, 0));
    const along = new T.Vector3().crossVectors(normal, tangent);
    apply(
      { origin: n.bind, normal, tangent, along, index, stage: 2, radius: 0.063, depth: 0.036, open: true },
      restore ? undefined : lastTime,
      true,
    );
  }
  function draw(now) {
    if (rewind) {
      for (const w of rewind.waves) waves.push({ ...w, time: now - w.age });
      for (const [index, age] of rewind.ages) if (trim.has(index)) trim.get(index).time = now - age;
      rewind = null;
    }
    lastTime = now;
    position.array.set(settled);
    for (let w = waves.length - 1; w >= 0; w--) {
      const { time, normal, tangent, indices, delays, weights, folds } = waves[w];
      const age = now - time;
      if (age > 1.64 * tail) {
        waves.splice(w, 1);
        continue;
      }
      for (let j = 0; j < indices.length; j++) {
        const t = age - delays[j];
        if (t <= 0) continue;
        const i = indices[j],
          decay = weights[j] * Math.exp((-t * (foam ? 8.2 : 4.4)) / tail);
        const phase = t * tempo * (foam ? 29 : 18) + folds[j] * t * 3;
        v.fromBufferAttribute(position, i).sub(base.fromBufferAttribute(rest, i));
        v.addScaledVector(
          normal,
          -decay * lift * (Math.sin(phase) + echo * 0.17 * Math.sin(phase * 2.37)),
        ).addScaledVector(tangent, 0.15 * decay * Math.sin(1.44 * phase));
        v.clampLength(0, limit).add(base);
        position.setXYZ(i, v.x, Math.max(floorAt(base.y), v.y), v.z);
      }
    }
    if (slip) {
      const age = now - slip.time;
      for (let i = 0; i < rest.count; i++) {
        const t = T.MathUtils.clamp((age - 0.09 * Math.abs(slip.target[3 * i + 1])) / 0.42, 0, 1);
        const f = t * t * (2.6 - 1.6 * t);
        for (let j = 3 * i; j < 3 * i + 3; j++) position.array[j] += f * slip.target[j];
      }
    }
    if (p.drape || p.role === 'curtain') drapes.skin(p, position);
    else g.computeBoundingBox();
    position.needsUpdate = true;
    if (p.drape || slip) g.boundingBox.getBoundingSphere(g.boundingSphere);
    let pulling = false;
    for (const tuft of trim.values()) {
      const age = tuft.time === undefined ? 2 : Math.min(2, now - tuft.time);
      tuft.draw(age);
      if (age < 1.64) pulling = true;
    }
    return pulling || waves.length > 0 || (!!slip && now - slip.time < 0.56);
  }
  function snapshot() {
    const ages = [];
    for (const [index, tuft] of trim)
      if (lastTime - tuft.time < 1.64) ages.push([index, lastTime - tuft.time]);
    if (ages.length || waves.length)
      return { ages, waves: waves.map((w) => ({ ...w, age: lastTime - w.time })) };
  }
  function clear() {
    for (const tuft of trim.values()) tuft.dispose();
    trim.clear();
    waves.length = 0;
    slip = null;
    rewind = null;
    for (let i = 0; i < rest.count; i++) position.setXYZ(i, rest.getX(i), rest.getY(i), rest.getZ(i));
    settled.set(position.array);
    if (p.drape && p.role === 'garment') drapes.skin(p, position);
    else g.computeBoundingBox();
    position.needsUpdate = true;
    if (p.drape || p.role === 'garment') g.boundingBox.getBoundingSphere(g.boundingSphere);
    if (torn) {
      g.index.array.set(original.array);
      g.index.needsUpdate = true;
      g.setDrawRange(0, original.count);
    }
  }
  return {
    apply,
    draw,
    clear,
    slide,
    hook,
    snapshot,
    restore(saved) {
      rewind = saved;
    },
    cover: p.role === 'bedding',
  };
}

export function createTextiles(parts) {
  const panels = new Map(),
    active = new Set(),
    soft = parts.filter((p) => p?.weave);
  const drapes = createDrapes(parts, redraw),
    wet = new Set();
  const { snapshot, restore } = drapes;
  drapes.snapshot = () => {
    const state = snapshot();
    for (const cloth of active) {
      const movement = cloth.snapshot?.();
      if (movement) state.push({ cloth, movement });
    }
    return state;
  };
  drapes.restore = (state) => {
    restore(state.filter((s) => !s.cloth));
    for (const { cloth, movement } of state)
      if (cloth) {
        cloth.restore(movement);
        active.add(cloth);
      }
  };
  function redraw(p) {
    if (!panels.has(p)) panels.set(p, p.weave === 'pile' ? createRug(p) : panel(p, drapes));
    const cloth = panels.get(p);
    active.add(cloth);
    return cloth;
  }
  // Bind the two-skin grids before the first draw. A first grab should
  // only update their streams, not change the driver's vertex layout.
  for (const p of soft) if (drapes.vertices(p)) panels.set(p, panel(p, drapes));
  // The authored pleats already dip into the cushion. Publish a fitted
  // query/render skin before the first hit, without changing pattern space.
  for (const p of soft)
    if (p.study === 'shirt' || p.study === 'jeans') {
      const cloth = redraw(p);
      cloth.draw(0);
      active.delete(cloth);
    }
  function shake(parent, time, h) {
    if (time !== undefined) drapes.shake(parent, h);
    const seat = soft.find((p) => p.id === parent && p.role === 'seat');
    if (!seat || seat.study || (h && !h.broken)) return;
    for (const q of soft)
      if (q.role === 'garment' && !q.drape && q.parent === parent) redraw(q).slide(seat, time);
  }
  function hit(p, h, time) {
    const { origin, normal, index } = h.seam;
    const stage = Math.min(h.textileLoad ?? h.stage + (p.study && h.tool === 'mallet' ? 1 : 0), 5);
    if (p.study) {
      if (p.role === 'dishRag' && !wet.has(p)) {
        wet.add(p);
        h.wetRag = true;
      }
      if (p.weave === 'sheet' || p.weave === 'pile') h.scatter = stage > 1 ? Math.min(12, stage * 3) : 0;
      else if (stage > 1) h.scatter = Math.min(14, stage * 3);
    }
    const narrow =
      p.study &&
      (p.role === 'bathTowel' || p.role === 'sock' || p.role === 'faceCloth' || p.role === 'foldedTowel');
    const cut = opening(h.tool, stage, narrow);
    if (p.weave === 'pile') {
      redraw(p).apply({ origin, index, stage, cut }, time);
      return;
    }
    const tangent = new T.Vector3()
      .crossVectors(normal, Math.abs(normal.y) > 0.91 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0))
      .normalize();
    const open = p.study ? p.drape && stage >= 2 : p.weave === 'sheet' && stage >= 4;
    const depth =
      p.role === 'duvet' ? 0.25 : p.role === 'foldedTowel' ? 0.009 : p.drape && p.study ? 0.019 : 0.065;
    const patch = {
      origin,
      normal,
      index,
      tangent,
      along: new T.Vector3().crossVectors(normal, tangent),
      stage,
      cut,
      radius: cut?.length ?? seamRadius(stage) * (narrow ? 0.57 : 1),
      depth,
      open: !!cut || open,
    };
    // Record which layers touched at impact. On undo they may since have
    // moved with a chair, or an entire garment may have lost its support.
    h.layers ??= soft
      .filter((q) => {
        if (q === p) return true;
        if (q.weave === 'pile' || q.loose || p.loose || q.role === 'fringe') return false;
        const linked = q.parent === p.id || q.id === p.parent || (q.parent != null && q.parent === p.parent);
        return (
          linked &&
          !q.moved &&
          !p.moved &&
          q.box.distanceToPoint(origin) <= 0.53 &&
          (!h.point ||
            (q.mesh.geometry.boundingBox.distanceToPoint(h.point) < 0.21 &&
              h.point.distanceTo(origin) < 0.22))
        );
      })
      .map((q) => q.index);
    for (const q of soft) {
      if (!h.layers.includes(q.index)) continue;
      redraw(q).apply(patch, time, q === p);
    }
    if (time !== undefined) drapes.impact(p, stage === h.stage ? h : { ...h, stage }, cut?.kick);
    if (p.role === 'garment' && !p.drape && (h.tool === 'mallet' || stage >= 2)) shake(p.parent, time);
  }
  function tick(now) {
    if (!active.size) return false;
    // Resolve the down before fitting the knit to this frame's creases.
    for (const cloth of active) if (!cloth.cover && !cloth.draw(now)) active.delete(cloth);
    for (const cloth of active) if (cloth.cover && !cloth.draw(now)) active.delete(cloth);
    return true;
  }
  function clear() {
    drapes.clear();
    wet.clear();
    active.clear();
    for (const cloth of panels.values()) cloth.clear();
  }
  return { hit, tick, clear, drapes, shake };
}
