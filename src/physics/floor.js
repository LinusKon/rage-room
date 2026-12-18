import * as T from 'three';
import { createRng } from '../util/rng.js';
import { bands, refinedGeometry } from '../render/refine.js';

// Ease the last few handspans off the adhesive. Subdivide only across the
// bend, not the entire plank. Transform normals with the inverse transpose
// of the same bend so the highlight rolls continuously over the torn lip.
function curl(g, axis, side, height) {
  const { min, max } = g.boundingBox,
    lip = (side > 0 ? max : min).getComponent(axis);
  const length = Math.min(0.34, (max.getComponent(axis) - min.getComponent(axis)) * 0.87);
  const levels = new Float32Array(6);
  for (let i = 0; i < 6; i++) levels[i] = lip - (side * length * (side > 0 ? 6 - i : i + 1)) / 6;
  const patch = bands(g, axis, levels, 2048);
  if (patch?.parents.length) g = refinedGeometry(g, patch);
  const rise = Math.min(height, length * 0.25),
    pull = rise * 0.24;
  const { position, normal } = g.attributes,
    n = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    const x = position.getComponent(i, axis),
      t = 1 + (side * (x - lip)) / length;
    if (t <= 0) continue;
    position.setComponent(i, axis, x - side * pull * t * t);
    position.setY(i, position.getY(i) + rise * t * t);
    n.fromBufferAttribute(normal, i);
    n.setComponent(
      axis,
      (n.getComponent(axis) - (n.y * side * 2 * rise * t) / length) / (1 - (2 * pull * t) / length),
    ).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  g.computeBoundingBox();
  g.userData.seated = true;
  return g;
}

// These are the actual split solids, still held by fibres. Lever up opposite
// ends of the two strips. Their collision hulls are built in this very pose.
export function pryBoard(chunks, axis, mark) {
  const last = chunks.length - 1,
    sign = mark.seed & 1 ? 1 : -1;
  chunks[0] = curl(chunks[0], axis, 1, sign > 0 ? 0.059 : 0.032);
  chunks[last] = curl(chunks[last], axis, -1, sign > 0 ? 0.032 : 0.059);
  chunks[0].userData.torn = chunks[last].userData.torn = mark;
  for (let i = 1; i < last; i++) {
    const g = chunks[i],
      { min, max } = g.boundingBox,
      side = i === 1 ? sign : -sign;
    const root = (side > 0 ? max : min).getComponent(axis),
      span = max.getComponent(axis) - min.getComponent(axis);
    const angle = side * Math.min(0.46, (i === 1 ? 0.102 : 0.063) / span);
    const pivot = new T.Vector3(0, max.y, 0).setComponent(axis, root);
    g.userData.thickness = max.y - min.y;
    g.translate(-pivot.x, -pivot.y, -pivot.z);
    if (axis === 0) g.rotateZ(-angle);
    else g.rotateX(angle);
    g.translate(pivot.x, pivot.y + 0.008, pivot.z);
    g.userData.lever = mark;
    g.userData.tilt = angle;
  }
}

// A notched trowel leaves broken ridges in the mortar. Reuse one pitched,
// mipmapped texture across the bathroom and the darker bed under the oak.
const comb = (x, y) => (x + 0.8 * Math.sin((y * Math.PI) / 64) + 8) % 8;
function adhesive() {
  const rng = createRng(81173),
    pixels = new Uint8Array(128 * 128 * 4);
  for (let y = 0, j = 0; y < 128; y++)
    for (let x = 0; x < 128; x++, j += 4) {
      const groove = comb(x, y);
      const grit = 54 + 108 * rng() ** 2 + (groove >= 3 ? 41 : 0);
      pixels[j] = grit;
      pixels[j + 1] = grit * 0.93;
      pixels[j + 2] = grit * 0.84;
      pixels[j + 3] = 255;
    }
  const map = new T.DataTexture(pixels, 128, 128);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

// Keep the original winding for undo. When a tile sits over real stock,
// break through the combed bed too, so picks can reach the wood or plaster.
const bond = 0.0035;
function rake(g) {
  const { position, uv } = g.attributes,
    relief = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const x = comb(128 * uv.getX(i), 128 * uv.getY(i));
    relief[i] = 0.0012 * Math.max(0, 1 - Math.abs(x - 5.5) / 2.5);
    position.setZ(i, relief[i]);
  }
  g.userData.bond = { relief, source: g.index.array.slice() };
  g.computeVertexNormals();
}
function cutBed(g, reset) {
  const { position } = g.attributes,
    index = g.index.array,
    { source } = g.userData.bond;
  let n = 0;
  for (let i = 0; i < source.length; i += 3) {
    const a = source[i],
      b = source[i + 1],
      c = source[i + 2];
    if (!reset && position.getZ(a) <= -bond && position.getZ(b) <= -bond && position.getZ(c) <= -bond)
      continue;
    index[n++] = a;
    index[n++] = b;
    index[n++] = c;
  }
  // Normal generation reads the entire index buffer, not the draw range.
  index.fill(0, n);
  g.index.needsUpdate = true;
  g.setDrawRange(0, n);
}
// Mortar is a separate, stationary surface. Its pick coordinates are in
// the plane's own XY frame, unlike the packed tiles' absolute coordinates.
export function chipMortar(mesh, point, tool) {
  const g = mesh.geometry,
    { position, color } = g.attributes;
  const r = tool === 'drill' ? 0.02 : tool === 'mallet' ? 0.067 : 0.04;
  for (let i = 0; i < position.count; i++) {
    const dx = position.getX(i) - point.x,
      dy = position.getY(i) - point.y;
    const d =
      tool === 'saw'
        ? (dx * dx) / 0.013 ** 2 + (dy * dy) / 0.12 ** 2
        : (dx * dx * (tool === 'pry' ? 3 : 1) + dy * dy) / (r * r);
    if (d > 1) continue;
    const v = (1 - d) * (0.76 + 0.24 * Math.sin(i * 73));
    position.setZ(i, Math.max(-0.006, position.getZ(i) - 0.0035 * v));
    const shade = Math.max(0.28, color.getX(i) - v * 0.6);
    color.setXYZ(i, shade, shade, shade);
  }
  position.needsUpdate = color.needsUpdate = true;
  if (g.userData.bond) cutBed(g, false);
  g.computeVertexNormals();
}

export function resetMortar(mesh) {
  const g = mesh.geometry,
    { position, color } = g.attributes;
  const relief = g.userData.bond?.relief;
  for (let i = 0; i < position.count; i++) position.setZ(i, relief?.[i] ?? 0);
  color.array.fill(1);
  position.needsUpdate = color.needsUpdate = true;
  if (g.userData.bond) cutBed(g, true);
  g.computeVertexNormals();
}

export function createBeds(scene, [left, right, back, front]) {
  let map, screed, grout;
  function bed(width, height, material, native) {
    const g =
      material === grout
        ? new T.PlaneGeometry(
            width,
            height,
            Math.ceil(width * (native ? 256 : 1 / 0.009)),
            Math.ceil(height / 0.009),
          )
        : new T.PlaneGeometry(width, height);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width * 4, uv.getY(i) * height * 4);
    const mesh = new T.Mesh(g, material);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  function expose(p, hit) {
    // Native oak sits directly on individually pickable screed bays.
    if (p.study === 'floor' && p.kind === 'wood') return;
    map ??= adhesive();
    if (p.kind === 'wood') {
      if (!screed) {
        screed = bed(
          right - left,
          front - back,
          new T.MeshStandardMaterial({ map, color: 0x564334, roughness: 1 }),
        );
        screed.rotation.x = -Math.PI / 2;
        screed.position.set((left + right) * 0.5, p.box.min.y - 0.0005, (back + front) * 0.5);
      }
      screed.visible = true;
      return;
    }
    grout ??= new T.MeshStandardMaterial({ map, color: 0x877b6e, roughness: 1, vertexColors: true });
    const { size, center } = p,
      axis = size.y < Math.min(size.x, size.z) ? 1 : size.x < size.z ? 0 : 2;
    const sign = Math.sign(hit.point.getComponent(axis) - center.getComponent(axis)) || 1;
    const native = p.study === 'wall-tile';
    const mesh = (p.backing = bed(axis === 0 ? size.z : size.x, axis === 1 ? size.z : size.y, grout, native));
    if (axis === 1) mesh.rotation.x = (-sign * Math.PI) / 2;
    else mesh.rotation.y = axis === 0 ? (sign * Math.PI) / 2 : sign < 0 ? Math.PI : 0;
    if (native) rake(mesh.geometry);
    mesh.position
      .copy(center)
      .setComponent(
        axis,
        center.getComponent(axis) - sign * (size.getComponent(axis) * 0.5 - (native ? bond : 0.001)),
      );
    mesh.userData.part = p;
    mesh.userData.shard = -1;
    const count = mesh.geometry.attributes.position.count;
    mesh.geometry.setAttribute('color', new T.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
    mesh.geometry.setAttribute('outside', new T.BufferAttribute(new Uint8Array(count).fill(1), 1));
    mesh.geometry.setAttribute('partId', new T.BufferAttribute(new Uint16Array(count).fill(p.index), 1));
  }
  function restore(splits) {
    if (!screed) return;
    screed.visible = false;
    for (const p of splits)
      if (p.role === 'tile' && p.kind === 'wood' && p.study !== 'floor') {
        screed.visible = true;
        break;
      }
  }
  return { expose, restore };
}
