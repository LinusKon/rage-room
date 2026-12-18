import * as T from 'three';

// The packed reading glasses contain just the wire frame. Fit the lenses
// between the two rims, in the same rest coordinates as the folded arms.
function lenses(parts, pieces, fragments) {
  const rims = [];
  for (const [i, p] of parts.entries())
    if (p.study === 'glasses') {
      const box = pieces.get(i + 1).geometry.boundingBox;
      const width = box.max.x - box.min.x;
      if (width > 0.045 && width < 0.075) rims.push({ p, center: box.getCenter(new T.Vector3()) });
    }
  if (rims.length !== 2) return;
  const axis = new T.Vector3().subVectors(rims[1].center, rims[0].center);
  const yaw = -Math.atan2(axis.z, axis.x);
  const material = new T.MeshStandardMaterial({
    color: 0xd2e0df,
    transparent: true,
    opacity: 0.18,
    side: T.DoubleSide,
    depthWrite: false,
    forceSinglePass: true,
    roughness: 0.074,
  });
  Object.assign(material.defines, { APARTMENT: 1, CLEAR_GLASS: 1 });
  for (const { p, center } of rims) {
    const slot = parts.push({
      id: p.id,
      role: 'lens',
      kind: 'glass',
      stockKind: 'glass',
      profile: p.profile,
      bay: p.bay,
      apartment: true,
      study: p.study,
      motion: p.motion,
    });
    function fit(g) {
      return g.scale(0.0264, 1, 0.0205).rotateY(yaw).translate(center.x, center.y, center.z);
    }
    const geometry = fit(new T.CylinderGeometry(1, 1, 0.0026, 36));
    pieces.set(slot, { geometry, material });
    // Closed sectors retain both faces and the reflective fracture edge.
    const cuts = [];
    for (const [a, b] of [
      [0, 8],
      [8, 13],
      [13, 24],
      [24, 30],
      [30, 36],
    ]) {
      const shape = new T.Shape();
      shape.moveTo(0.19, -0.13);
      for (let i = a; i <= b; i++) shape.lineTo(Math.sin((i * Math.PI) / 18), -Math.cos((i * Math.PI) / 18));
      shape.closePath();
      const g = new T.ExtrudeGeometry(shape, { depth: 0.0026, bevelEnabled: false })
        .translate(0, 0, -0.0013)
        .rotateX(-Math.PI / 2);
      const n = g.attributes.position.count;
      g.setAttribute('partId', new T.Uint16BufferAttribute(new Uint16Array(n).fill(slot), 1));
      g.setAttribute('outside', new T.Uint8BufferAttribute(new Uint8Array(n).fill(1), 1));
      cuts.push(fit(g));
    }
    fragments.set(slot, cuts);
  }
}

// Mount a second set on the bedroom side of the partition. Each set owns
// its electronics, fracture coordinates and paint, but shares the textures.
export function dressBedside(parts, pieces, fragments, regions, placed, key) {
  lenses(parts, pieces, fragments);
  const screen = parts.findIndex((p) => p.study === 'tv' && p.kind === 'screen');
  if (screen < 0) return;
  const source = parts[screen],
    center = pieces.get(screen + 1).geometry.boundingBox.getCenter(new T.Vector3());
  const mount = new T.Matrix4()
    .makeRotationY(Math.PI / 2)
    .setPosition(-1.15, 1.36, 0.757)
    .multiply(new T.Matrix4().makeTranslation(-center.x, -center.y, -center.z));
  const id = regions.push({ label: 'Bedroom TV', profile: 'tv', rect: [0, 0, 1600, 1000] });
  placed[key(id)] = { idx: id, parent: 'wall' };
  const count = parts.length;
  for (let i = 0; i < count; i++) {
    const p = parts[i];
    if (p.id !== source.id || p.role === 'stand') continue;
    const { geometry, material } = pieces.get(i + 1);
    const slot = parts.push({
      id,
      role: p.role,
      kind: p.kind,
      stockKind: p.stockKind,
      profile: p.profile,
      bay: p.bay,
      apartment: true,
      study: p.study,
      motion: p.motion,
    });
    pieces.set(slot, { geometry: geometry.clone().applyMatrix4(mount), material });
    const cuts = fragments.get(i + 1);
    if (cuts)
      fragments.set(
        slot,
        cuts.map((g) => {
          const copy = g.clone().applyMatrix4(mount);
          copy.attributes.partId.array.fill(slot);
          return copy;
        }),
      );
  }
}
