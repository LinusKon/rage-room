import { Vector3 } from 'three';

const stock = (p) => p.stockKind ?? p.kind;
// The four woody leaders are over 80 cm tall; petioles and terminal buds
// are under 9 cm. The native pack calls every one of these parts 'body'.
const leader = (p) => p.kind === 'wood' && p.size.y > 0.3;

// Work in the original lofts, not world-space centres: neighbouring blades
// overlap, and even a short stalk can lean closer to the wrong leader.
export function fastenBotany(batch) {
  const { study } = batch[0];
  if (batch.length < 2 || (study !== 'plant' && study !== 'diffuser')) return;
  const vessel = batch.find((p) => stock(p) === 'ceramic');
  if (vessel) {
    // Reeds sit in the neck, not the decorative brass collar. The canopy
    // is a separate load on the soil, handled by the support solver.
    for (const p of batch) if (p !== vessel) vessel.contents.push(p);
    return;
  }
  const leaders = batch.filter(leader),
    stems = batch.filter((p) => p.kind === 'wood' && !leader(p));
  const root = new Vector3();
  for (const p of batch) {
    if (leader(p)) continue;
    // flat_storage._tree: V runs from petiole to tip even on a drooping
    // leaf. Each petiole and terminal bud starts at its lowest ring.
    const blade = p.kind === 'fabric',
      { position, uv } = p.mesh.geometry.attributes;
    const along = blade ? uv : position;
    let base = 0;
    for (let i = 1; i < along.count; i++) if (along.getY(i) < along.getY(base)) base = i;
    root.fromBufferAttribute(position, base);
    let owner,
      distance = Infinity;
    for (const q of blade ? stems : leaders) {
      const d = q.mesh.geometry.boundingBox.distanceToPoint(root);
      if (d < distance) {
        distance = d;
        owner = q;
      }
    }
    owner.contents.push(p);
  }
}

// The joint cascade follows these same mountings on a completed tool cut.
// Fired clay uses the normal brittle path; stone soil also presents as
// ceramic to the picker, but must release without breaking its container.
export function botanyRelease(batch, p, hit) {
  if (p.loose || (p.study !== 'plant' && p.study !== 'diffuser')) return;
  const kind = stock(p);
  if (kind === 'ceramic') return;
  const first = hit.stage === 1 && hit.tool !== 'mallet';
  let held = false;
  if (p.study === 'diffuser') {
    if (kind === 'metal') {
      held = first;
      hit.effect = held ? 'Brass collar dented' : 'Brass collar knocked off';
      hit.scatter = 1;
    } else {
      hit.effect = 'Reed knocked loose';
      hit.scatter = 1;
    }
  } else if (kind === 'stone') {
    held = first;
    hit.effect = held ? 'Soil loosened' : 'Roots exposed';
    hit.scatter = 0;
  } else if (kind === 'fabric') {
    hit.effect = 'Leaf torn off';
    hit.scatter = 0;
  } else if (leader(p)) {
    held = first;
    hit.effect = held ? 'Bark split' : 'Main stem snapped';
    hit.scatter = held ? 2 : 6;
  } else {
    hit.effect = p.contents.some((q) => !q.loose)
      ? 'Sprig snapped off'
      : p.contents.length
        ? 'Leaf stalk snapped'
        : 'Bud knocked off';
    hit.scatter = 1;
  }
  const out = new Set();
  if (!held) out.add(p);
  return out;
}
