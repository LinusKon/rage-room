import { mineralLayer, plasterContact } from './plaster.js';

// The stretcher groups are cut at the head joints. Unlike a plaster panel,
// they have no overlapping cell bounds: a tap on a bed still belongs to a
// single real block. Keep the slot as the key when the group is sectioned.
function blockAt(p, hit) {
  if (hit.shard !== undefined) return hit.shard;
  let slot = 0,
    best = Infinity;
  if (p.cuts)
    for (const [i, g] of p.cuts.entries()) {
      if (!g.boundingBox) g.computeBoundingBox();
      const d = g.boundingBox.distanceToPoint(hit.localPoint ?? hit.point);
      if (d < best) {
        best = d;
        slot = i;
      }
      if (!d) break;
    }
  return slot;
}

const strength = { lime: 10, screed: 6, grout: 3, brick: 8, splashback: 3 };
function material(p) {
  if ((p.study === 'brick' && p.role === 'brick') || (p.study === 'wall-tile' && p.role === 'splashback'))
    return p.role;
  return mineralLayer(p);
}

// No mutable damage counters on the pack. History is also the source of
// truth after undo; alternating tools add their own load, not stage*lastTool.
export function masonryContact(p, hit, hits) {
  const layer = material(p);
  if (!layer || p.loose || hit.scoring || hit.tool === 'spray') return;
  const sheet = layer !== 'brick' && layer !== 'splashback';
  const site = sheet ? (hit.plaster ??= plasterContact(p, hit, hits)) : null;
  const index = site?.index ?? `${p.index}:${blockAt(p, hit)}`;
  const power = hit.tool === 'saw' ? 8 : hit.tool === 'mallet' ? 4 : hit.tool === 'pry' ? 3 : 2;
  let load = power;
  for (let i = hits.length - 1; i >= 0; i--) {
    const m = hits[i].masonry;
    if (m?.index === index) {
      load += m.load;
      break;
    }
  }
  hit.masonry = { index, layer, load, power };
}

// Thin layers erode in place: their ray and collision meshes lose the same
// patch. In particular a 65 mm screed bed cannot eject an entire slab up
// through a narrow hole in the oak. The backing has its own next contact.
export function masonryRelease(p, hit) {
  if (!material(p) || p.loose || hit.scoring || hit.tool === 'spray') return;
  if (!hit.masonry) {
    // A direct structural strike (without the aim/history pass) already
    // carries the local stage, e.g. when driven by a contact probe.
    masonryContact(p, hit, []);
    hit.masonry.load *= hit.stage ?? 1;
  }
  const { layer, load } = hit.masonry,
    site = hit.plaster;
  const limit = site?.lip ? 4 : strength[layer];
  const open = load >= limit || hit.tool === 'drill' || hit.tool === 'saw';
  if (site) {
    site.open = open;
    site.wear = Math.min(1, load / limit);
    hit.scatter = hit.tool === 'drill' ? 3 : Math.min(18, 4 + load * 2);
    if (hit.tool === 'saw') hit.effect = 'Channel cut through';
    else if (layer === 'screed') hit.effect = open ? 'Screed hollowed out' : 'Aggregate loosened';
    else if (layer === 'grout') hit.effect = open ? 'Mortar removed' : 'Mortar chipped';
    else
      hit.effect = open
        ? p.role === 'roof'
          ? 'Ceiling coat broken'
          : 'Plaster opened'
        : load <= 4
          ? 'Paint flaked off'
          : 'Plaster crumbled';
    return new Set();
  }
  const clay = layer === 'brick';
  if (clay) {
    const { y } = hit.localPoint ?? hit.point;
    hit.masonry.bed = Math.min(p.box.max.y - y, y - p.box.min.y) < 0.0056;
    hit.effect = open ? 'Brick loosened' : hit.masonry.bed ? 'Mortar crumbled' : 'Clay chipped';
  } else hit.effect = open ? 'Tile corner freed' : 'Glaze cracked';
  hit.scatter = open ? 12 : clay ? 7 : 4;
  hit.reach = clay ? 0.046 : 0.078;
  if (!open) return new Set();
  hit.masonryRadius = 0;
  return new Set([p]);
}
