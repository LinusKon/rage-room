import * as T from 'three';

// The pack splits normals at triangle and UV boundaries. Weld the direction,
// not the vertex: a painted seam still needs both texture coordinates.
function keysFor(g) {
  const origin = g.boundingBox.min;
  return (a, i) => {
    const x = Math.round((a.getX(i) - origin.x) * 50000),
      y = Math.round((a.getY(i) - origin.y) * 50000);
    return (x * 65536 + y) * 65536 + Math.round((a.getZ(i) - origin.z) * 50000);
  };
}

// Weight by corner angle so a diagonal, or a fracture subdividing a face,
// does not bias the highlight. Average across cells, never onto cut faces.
function smoothSkin(meshes, key) {
  const groups = new Map(),
    a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    face = new T.Vector3();
  const rows = meshes.map((g) => {
    const { position, normal, outside } = g.attributes,
      idx = g.index.array,
      knots = [];
    for (let i = 0; i < position.count; i++) {
      if (outside && !outside.getX(i)) continue;
      const k = key(position, i);
      let knot = groups.get(k);
      if (!knot) {
        knot = { sum: new T.Vector3(), sharp: false };
        groups.set(k, knot);
      }
      knots[i] = knot;
    }
    for (let t = 0; t < idx.length; t += 3) {
      if (!knots[idx[t]] || !knots[idx[t + 1]] || !knots[idx[t + 2]]) continue;
      for (let j = 0; j < 3; j++) {
        const i = idx[t + j];
        a.fromBufferAttribute(position, i);
        b.fromBufferAttribute(position, idx[t + ((j + 1) % 3)]).sub(a);
        c.fromBufferAttribute(position, idx[t + ((j + 2) % 3)]).sub(a);
        face.crossVectors(b, c);
        const angle = Math.atan2(face.length(), b.dot(c));
        knots[i].sum.addScaledVector(face.normalize(), angle);
      }
    }
    return { knots, normal };
  });
  for (const { sum } of groups.values()) sum.normalize();
  for (const { knots, normal } of rows)
    for (let i = 0; i < knots.length; i++) {
      if (knots[i] && a.fromBufferAttribute(normal, i).dot(knots[i].sum) < 0.79) knots[i].sharp = true;
    }
  for (const { knots, normal } of rows)
    for (let i = 0; i < knots.length; i++)
      if (knots[i] && !knots[i].sharp) {
        const n = knots[i].sum;
        normal.setXYZ(i, n.x, n.y, n.z);
      }
  return rows[0].knots;
}

export function turnPorcelain(g, subdivide) {
  const knots = smoothSkin([g], keysFor(g));
  if (!subdivide) return;
  const { position, normal, uv } = g.attributes,
    idx = g.index.array;
  const a = new T.Vector3(),
    b = new T.Vector3();
  // A cubic Hermite midpoint bows out to the two tangent planes. Both
  // sides of a UV seam use the same position; moulded lips stay sharp.
  const vertices = [],
    triangles = [],
    edges = new Map();
  const na = new T.Vector3(),
    nb = new T.Vector3(),
    delta = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    a.fromBufferAttribute(position, i);
    na.fromBufferAttribute(normal, i);
    vertices.push(a.x, a.y, a.z, na.x, na.y, na.z, uv.getX(i), uv.getY(i));
  }
  function mid(i, j) {
    const id = Math.min(i, j) * position.count + Math.max(i, j);
    if (edges.has(id)) return edges.get(id);
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, j);
    na.fromBufferAttribute(normal, i);
    nb.fromBufferAttribute(normal, j);
    delta.subVectors(b, a);
    a.lerp(b, 0.5);
    if (!knots[i].sharp && !knots[j].sharp)
      a.addScaledVector(nb, delta.dot(nb) / 8).addScaledVector(na, -delta.dot(na) / 8);
    na.add(nb).normalize();
    let u = uv.getX(i),
      v = uv.getX(j);
    if (Math.abs(u - v) > 0.5) u += Math.sign(v - u);
    const next = vertices.length / 8;
    vertices.push(a.x, a.y, a.z, na.x, na.y, na.z, (u + v) * 0.5, (uv.getY(i) + uv.getY(j)) * 0.5);
    edges.set(id, next);
    return next;
  }
  for (let i = 0; i < idx.length; i += 3) {
    const x = idx[i],
      y = idx[i + 1],
      z = idx[i + 2],
      xy = mid(x, y),
      yz = mid(y, z),
      zx = mid(z, x);
    triangles.push(x, xy, zx, xy, y, yz, zx, yz, z, xy, yz, zx);
  }
  const stream = new T.InterleavedBuffer(new Float32Array(vertices), 8);
  for (const [name, n, offset] of [
    ['position', 3, 0],
    ['normal', 3, 3],
    ['uv', 2, 6],
  ])
    g.setAttribute(name, new T.InterleavedBufferAttribute(stream, n, offset));
  g.setIndex(triangles);
  g.computeBoundingBox();
}

// A loaf has a shared ring of vertices between its crust and the torn
// crumb. Split just the seam: interpolating the skin flag through the cap
// paints half the cut with crust, and carries spray onto the interior.
function splitSeam(g, inside) {
  const { position, normal, uv, outside, partId } = g.attributes;
  let idx = g.index.array;
  const copies = new Map();
  for (const t of inside)
    for (let k = t; k < t + 3; k++) {
      const i = idx[k];
      if (!outside.getX(i)) continue;
      if (!copies.has(i)) {
        const next = position.count + copies.size;
        if (next >= 65535 && idx instanceof Uint16Array) {
          idx = new Uint32Array(idx);
          g.setIndex(new T.BufferAttribute(idx, 1));
        }
        copies.set(i, next);
      }
      idx[k] = copies.get(i);
    }
  if (!copies.size) return;
  const count = position.count + copies.size;
  function extend(name, src, array) {
    const attr = new T.BufferAttribute(array, src.itemSize);
    // The native position, normal and UV share an eight-float stride.
    if (src.isInterleavedBufferAttribute) {
      for (let i = 0; i < position.count; i++)
        for (let j = 0; j < src.itemSize; j++) array[i * src.itemSize + j] = src.getComponent(i, j);
    } else array.set(src.array);
    for (const [from, to] of copies) attr.copyAt(to, attr, from);
    g.setAttribute(name, attr);
    return attr;
  }
  const pos = extend('position', position, new Float32Array(count * 3));
  const normals = extend('normal', normal, new Float32Array(count * 3));
  extend('uv', uv, new Float32Array(count * 2));
  if (partId) extend('partId', partId, new partId.array.constructor(count));
  const skin = new Uint8Array(count);
  skin.set(outside.array);
  g.setAttribute('outside', new T.BufferAttribute(skin, 1));
  // The original normals follow the crust, even at the centre of a cut.
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  for (const t of inside) for (let k = t; k < t + 3; k++) normals.setXYZ(idx[k], 0, 0, 0);
  for (const t of inside) {
    a.fromBufferAttribute(pos, idx[t]);
    b.fromBufferAttribute(pos, idx[t + 1]).sub(a);
    c.fromBufferAttribute(pos, idx[t + 2]).sub(a);
    b.cross(c);
    for (let k = t; k < t + 3; k++) {
      const i = idx[k];
      a.fromBufferAttribute(normals, i).add(b);
      normals.setXYZ(i, a.x, a.y, a.z);
    }
  }
  for (let i = 0; i < count; i++)
    if (!skin[i]) {
      a.fromBufferAttribute(normals, i).normalize();
      normals.setXYZ(i, a.x, a.y, a.z);
    }
  g.userData.hullIndices ??= Uint32Array.from({ length: position.count }, (_, i) => i);
}

// Only faces shared by two cells are fresh material. A vessel's hollow
// inner wall is glazed too. Match positions across UV and normal seams.
export function exposeCuts(g, cuts, turned = false) {
  const key = keysFor(g),
    owners = new Map();
  const masks = cuts.map(({ attributes: { position } }, j) => {
    const ids = new Float64Array(position.count),
      corners = new Map();
    for (let i = 0; i < ids.length; i++) {
      const k = (ids[i] = key(position, i));
      owners.set(k, (owners.get(k) ?? 0) | (1 << j));
      corners.set(k, i);
    }
    // Only one hull sample per position, independent of UV and normal seams.
    if (corners.size < position.count) cuts[j].userData.hullIndices = Uint32Array.from(corners.values());
    return ids;
  });
  for (const [j, chunk] of cuts.entries()) {
    const ids = masks[j],
      idx = chunk.index.array,
      skin = chunk.attributes.outside.array,
      inside = [];
    skin.fill(0);
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t],
        b = idx[t + 1],
        c = idx[t + 2];
      if ((owners.get(ids[a]) & owners.get(ids[b]) & owners.get(ids[c])) === 1 << j)
        skin[a] = skin[b] = skin[c] = 1;
      else inside.push(t);
    }
    splitSeam(chunk, inside);
  }
  if (turned) smoothSkin(cuts, key);
}
