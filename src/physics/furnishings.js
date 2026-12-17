import * as T from 'three';

// A hanging shirt absorbs the visible blow. Transfer pressure only when the
// same ray continues directly into its own wooden support, not into a distant
// wall or through the handhold. Keep this contact on the original undo entry.
export function chairContact(room, hit, eye) {
  if (hit.role !== 'garment' || !hit.weave) return;
  const cloth = room.parts[hit.piece];
  if (cloth.free || cloth.loose) return;
  const back = room.byId
    .get(cloth.parent)
    ?.find((p) => p.profile === 'chair' && p.role === 'back' && p.kind === 'wood');
  if (!back || back.loose) return;
  const direction = new T.Vector3().subVectors(hit.point, eye).normalize();
  // At the overlap, the two loose folds stand 11 cm proud of the raked oak.
  const ray = new T.Raycaster(hit.point.clone().addScaledVector(direction, -0.008), direction, 0, 0.148);
  const contact = ray.intersectObject(back.mesh, false)[0];
  if (!contact) return;
  const { point, face } = contact,
    { id, index: piece, role, kind, profile, axis, bay, size } = back;
  return {
    id,
    piece,
    role,
    kind,
    profile,
    axis,
    bay,
    index: room.colors.indexOf(kind),
    point,
    unmapped: true,
    woodSpan: Math.max(size.x, size.y, size.z),
    woodDepth: Math.min(size.x, size.y, size.z),
    localPoint: back.mesh.worldToLocal(point.clone()),
    localNormal: face.normal.clone(),
    nx: hit.nx,
    nz: hit.nz,
    variant: hit.variant,
    seed: hit.seed ^ 9173,
    pan: hit.pan,
  };
}

// Trace the finish in bind space. The chair back is raked, with a rounded
// perimeter and a handhold; a flat decal across its bounds would bridge air.
function split(part, point, normal, load, layer, positions, colors) {
  const along = new T.Vector3().crossVectors(normal, new T.Vector3(0, 1, 0));
  if (along.lengthSq() < 0.1) along.set(1, 0, 0).projectOnPlane(normal);
  along.normalize();
  const across = new T.Vector3().crossVectors(normal, along);
  const probe = new T.Mesh(part.mesh.geometry, part.mesh.material),
    hits = [];
  const cast = new T.Raycaster(new T.Vector3(), normal.clone().negate(), 0, 0.036);
  const length = 0.035 + 0.029 * load,
    width = 0.0059 * (1 + load),
    steps = Math.ceil(length / 0.0048);
  let prev = [],
    row = [];
  function face(a, b, c, shade) {
    if (!a || !b || !c) return;
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let i = 0; i < 3; i++) colors.push(0.91 * shade, 0.59 * shade * shade, 0.28 * shade * shade);
  }
  for (let i = -steps; i <= steps; i++) {
    const t = i / steps,
      x = t * length,
      run = 1 - Math.abs(t);
    const bend = 0.00125 * Math.sin(138 * x) + 0.00051 * Math.sin(420 * x) + 0.083 * x;
    const span = width * (0.025 + 0.22 * run + 0.76 * run * run);
    for (let j = 0; j < 7; j++) {
      const k = j - 3,
        side = k < 0 ? -1 : 1;
      const tooth = Math.sin(253 * x + side) + 0.57 * Math.cos(510 * x + side * 2);
      const y = bend + ((span * k) / 3) * (1 + 0.22 * tooth);
      cast.ray.origin
        .copy(point)
        .addScaledVector(along, x)
        .addScaledVector(across, y)
        .addScaledVector(normal, 0.025);
      hits.length = 0;
      const hit = cast.intersectObject(probe, false, hits)[0];
      row[j] = null;
      if (!hit || normal.dot(hit.face.normal) < 0.32) continue;
      const ridge = Math.abs(k) === 2 ? 1 : Math.abs(k) === 1 ? 0.26 : 0;
      const height = ridge * run * (0.0027 + 0.00096 * load) * (1 + 0.48 * tooth);
      const p = (row[j] = hit.point.addScaledVector(normal, 0.00042 + 0.00018 * layer + height));
      if (!j || !prev[j - 1]) continue;
      const a = prev[j - 1],
        b = prev[j],
        shade = Math.abs(k - 0.5) < 1 ? 0.055 : 0.71 + 0.17 * tooth;
      face(a, b, p, shade);
      face(a, p, row[j - 1], shade);
      if (!b || (j !== 2 && j !== 6) || (i + j * 3) % 6 || run < 0.38) continue;
      // A handful of fibres peel back towards the knot, still hinged at the lip.
      const root = a.clone().lerp(b, 0.5),
        tip = root
          .clone()
          .addScaledVector(along, -side * (0.014 + run * load * 0.0067))
          .addScaledVector(normal, (0.0053 + 0.0027 * load) * run);
      root.addScaledVector(normal, 0.0019).addScaledVector(along, 0.0023);
      face(a, b, root, 0.73);
      face(a, root, tip, 0.94);
      face(root, b, tip, 0.67);
      face(b, a, tip, 0.13);
    }
    const tmp = prev;
    prev = row;
    row = tmp;
  }
}

export function createFurnishings(parts) {
  const reliefs = new Map();
  function discard(p) {
    const { mesh } = reliefs.get(p);
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.dispose();
    reliefs.delete(p);
  }
  function mark(hit) {
    const p = parts[hit.piece];
    if (p.profile !== 'chair' || p.role !== 'back' || p.kind !== 'wood' || hit.rehit) return;
    if (p.shards) {
      if (reliefs.has(p)) discard(p);
      return;
    }
    const { localPoint: point, localNormal: normal } = hit;
    let relief = reliefs.get(p);
    if (!relief) {
      const material = new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        flatShading: true,
        roughness: 0.81,
      });
      const mesh = new T.Mesh(new T.BufferGeometry(), material);
      mesh.castShadow = mesh.receiveShadow = true;
      p.mesh.add(mesh);
      relief = { mesh, marks: [] };
      reliefs.set(p, relief);
    }
    const { mesh, marks } = relief;
    const prior = marks.find(
      (m) => m.normal.dot(normal) > 0.72 && point.distanceToSquared(m.point) < 0.025 ** 2,
    );
    if (prior) prior.load = Math.min(6, prior.load + 2);
    else marks.push({ point, normal, load: 2 });
    hit.reach = 0.035 + 0.029 * (prior?.load ?? 2);
    const positions = [],
      colors = [];
    marks.forEach((m, i) => split(p, m.point, m.normal, m.load, i, positions, colors));
    if (mesh.geometry.attributes.position) {
      mesh.geometry.dispose();
      mesh.geometry = new T.BufferGeometry();
    }
    mesh.geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    mesh.geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  }
  // A different joint can also split this board. Its fragments inherit the
  // shader crack, but never a raised strip spanning two independent bodies.
  function tick() {
    for (const p of reliefs.keys()) if (p.shards) discard(p);
  }
  function clear() {
    for (const p of reliefs.keys()) discard(p);
  }
  return { mark, tick, clear };
}
