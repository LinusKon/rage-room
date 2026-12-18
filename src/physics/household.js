import { Box3, BufferAttribute, BufferGeometry, Vector3 } from 'three';

// Paper doesn't take a solid fracture. Open the carton at its folds instead:
// the bottom fixes the four wall planes, including the flaps folded out past
// them. Keep both printed faces of each panel and all its original UV seams.
function cartonPanels(g) {
  const pos = g.attributes.position,
    ids = g.index.array,
    bottom = new Box3(),
    v = new Vector3();
  const { min, max } = g.boundingBox,
    floor = min.y + 0.01 * (max.y - min.y);
  for (let i = 0; i < pos.count; i++)
    if (pos.getY(i) <= floor) bottom.expandByPoint(v.fromBufferAttribute(pos, i));
  const center = bottom.getCenter(new Vector3()),
    size = bottom.getSize(new Vector3());
  const panels = Array.from({ length: 5 }, () => []);
  for (let i = 0; i < ids.length; i += 3) {
    const a = ids[i],
      b = ids[i + 1],
      c = ids[i + 2];
    const x = (pos.getX(a) + pos.getX(b) + pos.getX(c) - 3 * center.x) / size.x;
    const z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c) - 3 * center.z) / size.z;
    const side = Math.abs(x) > Math.abs(z) ? (x < 0 ? 0 : 1) : z < 0 ? 2 : 3;
    panels[Math.max(pos.getY(a), pos.getY(b), pos.getY(c)) <= floor ? 4 : side].push(a, b, c);
  }
  // Tight vertex ranges are necessary: collision uses the part's vertices,
  // not the triangles referenced by its index buffer.
  const slots = new Int32Array(pos.count);
  return panels.map((indices) => {
    const part = new BufferGeometry(),
      vertices = [];
    slots.fill(-1);
    for (let i = 0; i < indices.length; i++) {
      const j = indices[i];
      if (slots[j] < 0) slots[j] = vertices.push(j) - 1;
      indices[i] = slots[j];
    }
    part.setIndex(indices);
    for (const [name, src] of Object.entries(g.attributes)) {
      const n = src.itemSize,
        attr = new BufferAttribute(new src.array.constructor(n * vertices.length), n, src.normalized);
      for (let i = 0; i < vertices.length; i++)
        for (let j = 0; j < n; j++) attr.setComponent(i, j, src.getComponent(vertices[i], j));
      part.setAttribute(name, attr);
    }
    return part;
  });
}

// The flat pack numbers most fronts, drawers and burners as bay zero. Pair a
// fitting to its original mounting surface, never to a moving piece on re-hit.
const fronts = ['door', 'drawer', 'cupboard', 'ovenDoor', 'fridgeDoor', 'freezer'];
const coldDoors = ['fridgeDoor', 'freezer'];
const fridgeMounts = {
  pull: coldDoors,
  pullSocket: coldDoors,
  hinge: coldDoors,
  doorLiner: coldDoors,
  seal: coldDoors,
  strip: coldDoors,
  insulation: coldDoors,
  doorRack: ['doorLiner'],
  drawerGrip: ['crisper'],
  dial: ['thermostat'],
  indicator: ['dial'],
  circuit: ['thermostat'],
  chip: ['circuit'],
  connector: ['circuit'],
  status: ['circuit'],
};
const bathMounts = {
  standoff: ['flange'],
  spindle: ['flange'],
  stem: ['flange'],
  dial: ['thermostat'],
  coupling: ['thermostat'],
  rainHead: ['riser'],
  nozzles: ['rainHead'],
  handShower: ['cradle'],
  sprayer: ['handShower'],
  hose: ['coupling'],
};
const mounts = {
  pull: fronts,
  knob: ['door'],
  drawerBox: ['drawer'],
  ovenPane: ['ovenDoor'],
  gasket: ['ovenDoor'],
  seal: ['fridgeDoor', 'freezer'],
  hinge: ['fridgeDoor', 'freezer', 'toilet'],
  vent: ['compressor'],
  fridgeDoor: ['cooler'],
  freezer: ['cooler'],
  bin: ['cooler'],
  filter: ['extractor'],
  trim: ['extractor'],
  button: ['extractor'],
  hobRing: ['hotplate'],
  hotplate: ['hob'],
  hob: ['oven'],
  ovenDoor: ['oven'],
  rack: ['oven'],
  warmer: ['oven'],
  controls: ['oven'],
  dial: ['controls'],
  indicator: ['dial'],
  guard: ['caddy'],
  ferrule: ['leg'],
  ear: ['casserole'],
  lid: ['casserole'],
  finial: ['lid'],
  spoon: ['crock'],
  mugHandle: ['mug'],
  cap: ['bottle', 'toiletry', 'cosmetics'],
  label: ['bottle'],
  mirror: ['mirrorFrame'],
  frontPage: ['newsprint'],
  fold: ['newsprint'],
  tissue: ['paperRoll'],
  // The drain and pressurised mixer share a pack object, not a mounting.
  waste: ['basin'],
  strainer: ['waste'],
  drain: ['waste'],
  stopper: ['waste'],
  spout: ['mixer'],
  aerator: ['spout'],
  lever: ['mixer'],
  valve: ['mixer'],
  tap: ['valve'],
  wax: ['votive'],
  wick: ['wax'],
  calyx: ['citrus'],
  webbing: ['marketBag'],
  feltUpper: ['slipperSole'],
  cistern: ['toilet'],
  tankLid: ['cistern'],
  flush: ['tankLid'],
  seat: ['toilet'],
  toiletLid: ['toilet'],
  buffer: ['seat', 'toiletLid'],
  trapSeal: ['toilet'],
  magnet: ['memo'],
  splashback: ['grout'],
};

export function mountOf(batch, p, roles) {
  let owner,
    best = Infinity;
  for (const q of batch) {
    if (!roles.includes(q.role)) continue;
    if (q.study === 'fridge' && p.bay !== q.bay) continue;
    const d = q.box.distanceToPoint(p.center);
    if (d < best) {
      owner = q;
      best = d;
    }
  }
  return owner;
}

export function fasten(batch) {
  if (batch.length < 2) return;
  for (const p of batch) {
    const roles =
      p.study === 'fridge'
        ? (fridgeMounts[p.role] ?? mounts[p.role])
        : p.study === 'oven' && p.role === 'gasket'
          ? ['oven']
          : p.study === 'dresser' && p.role === 'handle'
            ? ['board']
            : p.study === 'shower-rail' || p.study === 'towel-rail' || p.study === 'paper-roll'
              ? bathMounts[p.role]
              : mounts[p.role];
    if (!roles) continue;
    const owner = mountOf(batch, p, roles);
    if (!owner) continue;
    owner.contents.push(p);
    if (['pull', 'knob', 'drawerBox', 'hinge', 'handle', 'drawerGrip'].includes(p.role)) p.front = owner;
  }
}

// Striking a lid or a pump must not charge the wear budget on its vessel.
// Device controls, on the other hand, retain their shared circuit history.
const fittings = new Set([
  'cap',
  'pump',
  'label',
  'wax',
  'wick',
  'calyx',
  'ear',
  'lid',
  'finial',
  'spoon',
  'cistern',
  'tankLid',
  'flush',
  'seat',
  'toiletLid',
  'buffer',
  'trapSeal',
  'hinge',
  'magnet',
  'webbing',
  'feltUpper',
]);
const bathFixture = (p) =>
  p.study === 'towel-rail' ||
  p.study === 'shower-rail' ||
  (p.study === 'paper-roll' && (p.role === 'spindle' || p.role === 'flange'));
export const separateFitting = (hit) =>
  hit.profile === 'prop' && (fittings.has(hit.role) || bathFixture(hit));

// A new apartment object can contain several mechanically independent systems
// (hob + oven, extractor + cupboard). A count of missing pieces in bay zero
// says nothing about the fixings of the others.
const banks = new Set([
  'fridge',
  'hob',
  'oven',
  'extractor',
  'cupboard',
  'kitchen-drawer',
  'console',
  'vanity',
  'shoe-rack',
  'caddy',
  'wall-shelf',
  'linen-shelf',
  'breakfast-bar',
  'dresser',
]);
function hardware(p, hit, out) {
  const { role, kind } = p;
  const filter = role === 'extractor' && p.contents.find((q) => q.role === 'filter' && !q.loose);
  if (filter) {
    out.add(filter);
    hit.effect = 'Filter knocked loose';
    hit.scatter = 0;
    return;
  }
  const brittle = kind === 'glass' || kind === 'ceramic';
  const limit = brittle
    ? 2
    : role === 'compressor' || role === 'compressorMotor'
      ? 6
      : role === 'cooler' || role === 'coolerSkin' || role === 'upright' || role === 'base' || role === 'back'
        ? 5
        : kind === 'wood'
          ? 4
          : 3;
  if ((hit.power ?? (hit.tool === 'mallet' ? 4 : hit.tool === 'axe' ? 2 : 1)) * hit.stage < limit) {
    hit.effect = brittle
      ? kind === 'glass'
        ? 'Glass cracked'
        : 'Glaze chipped'
      : kind === 'wood'
        ? 'Wood splintered'
        : kind === 'metal'
          ? 'Metal dented'
          : 'Mount loosened';
    hit.scatter = kind === 'glass' ? 0 : 2;
    return;
  }
  out.add(p);
  hit.effect = brittle
    ? kind === 'glass'
      ? 'Glass shattered'
      : 'Ceramic shattered'
    : role === 'hotplate'
      ? 'Hotplate unseated'
      : kind === 'wood'
        ? 'Board torn free'
        : 'Fitting knocked loose';
}

export function openFitting(p, hit, out) {
  const { role, kind } = p,
    { stage } = hit;
  if (p.profile === 'prop') {
    if (p.study === 'magnet') {
      out.add(p);
      hit.effect = 'Note knocked loose';
      hit.scatter = 0;
      return true;
    }
    if (bathFixture(p)) {
      hardware(p, hit, out);
      return true;
    }
    if (separateFitting(p) || role === 'toilet' || role === 'casserole') {
      if (kind === 'ceramic' && stage < 2 && !p.free) {
        hit.effect = 'Glaze cracked';
        hit.scatter = 2;
      } else if ((role === 'ear' || role === 'casserole') && stage < 2 && !p.free) {
        hit.effect = 'Metal dented';
        hit.scatter = 1;
      } else {
        out.add(p);
        hit.effect =
          kind === 'ceramic'
            ? 'Ceramic shattered'
            : role === 'lid' || role === 'toiletLid'
              ? 'Lid knocked off'
              : role === 'spoon'
                ? 'Spoon knocked loose'
                : 'Fitting knocked loose';
        hit.scatter = kind === 'ceramic' ? 6 : 0;
      }
      return true;
    }
    if (role === 'budHeads' || role === 'budPot') {
      // These are two representations of one supply; either contact frees both.
      out.add(p);
      hit.effect = 'Swabs scattered';
      return true;
    }
    if (role === 'crispPacket' || role === 'cardStock' || role === 'cerealBox') {
      if (role === 'cerealBox' && !p.cuts && p.mesh.geometry.attributes.outside)
        p.cuts = cartonPanels(p.mesh.geometry);
      out.add(p);
      hit.effect =
        role === 'cardStock'
          ? 'Cards scattered'
          : role === 'crispPacket'
            ? 'Packet burst'
            : 'Carton torn open';
      return true;
    }
    return false;
  }
  if (p.profile !== 'cabinet' && p.profile !== 'shelf') return false;
  if (banks.has(p.study)) {
    hardware(p, hit, out);
    return true;
  }
  if (role === 'extractor' && stage === 1) {
    const filter = p.contents.find((q) => q.role === 'filter' && !q.loose);
    if (filter) {
      out.add(filter);
      hit.effect = 'Filter knocked loose';
      hit.scatter = 0;
      return true;
    }
  }
  if (role === 'ovenPane' || role === 'splashback' || role === 'counter' || role === 'caddy') {
    const glass = kind === 'glass';
    if (stage < 2) {
      hit.effect = glass ? 'Glass cracked' : 'Glaze chipped';
      hit.scatter = glass ? 0 : 2;
    } else {
      out.add(p);
      hit.effect = glass ? 'Glass shattered' : 'Ceramic shattered';
    }
    return true;
  }
  const front = p.front && role !== 'hinge' ? p.front : p;
  if (fronts.includes(front.role)) {
    if (stage < 2) {
      hit.effect =
        kind === 'metal' ? 'Latch loosened' : front.role === 'drawer' ? 'Drawer jammed' : 'Hinge loosened';
    } else {
      out.add(front);
      hit.effect = front.role === 'drawer' ? 'Drawer pulled free' : 'Door torn off';
    }
    return true;
  }
  if (role === 'hinge' && p.front) {
    if (stage < 2) hit.effect = 'Hinge bent';
    else {
      out.add(p);
      hit.effect = 'Hinge torn off';
      if (!p.front.contents.some((q) => q !== p && q.role === 'hinge' && !q.loose)) out.add(p.front);
    }
    return true;
  }
  if (
    role === 'hotplate' ||
    role === 'hobRing' ||
    role === 'filter' ||
    role === 'dial' ||
    role === 'button'
  ) {
    out.add(p);
    hit.effect = role === 'hotplate' ? 'Hotplate unseated' : 'Fitting knocked loose';
    hit.scatter = 0;
    return true;
  }
  return false;
}
