import { Box3, Vector3 } from 'three';
import { fasten, mountOf, openFitting, separateFitting } from './household.js';
import { fastenBotany, botanyRelease } from '../materials/botany.js';
import { fastenWashroom, washroomRelease } from './washroom.js';
import { fittingsRelease } from './fittings.js';

// Keep the release rules independent of the drape solver. Menu audio imports
// the material predicates before Play can check whether WebAssembly exists.
function textileRelease(batch, p, hit, out) {
  if (!p.study) return;
  // A slit through a blanket never creates a rigid falling shell.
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

const ledges = new Set([
  'desk',
  'board',
  'base',
  'crown',
  'seat',
  'bolster',
  'frame',
  'support',
  'upright',
  'quilt',
  'mattress',
  'worktop',
  'counter',
  'breakfast',
  'slat',
  'caddy',
  'linenShelf',
  'shelf',
  'hotplate',
]);
const braces = new Set(['base', 'support', 'upright', 'back']);
const chairBack = new Set(['spindle', 'crest', 'arm', 'back']);
const shelving = (p) => p.profile === 'shelf' || p.profile === 'cabinet';
const timber = (p) =>
  p.kind === 'wood' &&
  (shelving(p) ||
    p.profile === 'chair' ||
    p.profile === 'table' ||
    p.profile === 'bed' ||
    p.profile === 'prop');
const pad = (p) => p.role !== 'frame';
const upholstery = (p) => p.profile === 'chair' && p.kind === 'fabric' && p.role !== 'leg';

// For these profiles a cut is a physical component, including on the unseen side.
export const isAssembly = (p) => p.profile === 'composite' || p.profile === 'pc';
export const isCloth = (p) =>
  p.kind === 'fabric' && (isAssembly(p) || p.weave === 'sheet' || p.weave === 'pile');
export const isDown = (p) =>
  p.profile === 'pillow' ||
  p.role === 'quilt' ||
  p.role === 'drape' ||
  p.role === 'duvet' ||
  p.weave === 'down' ||
  p.role === 'cushion';
export const isAcrylic = (p) => p.kind === 'plastic' && p.role === 'hood' && isAssembly(p);

const head = (p) => p.role === 'pendant' || p.role === 'bulb';
export function lightSources(batch) {
  const heads = new Map();
  for (const p of batch)
    if (head(p)) {
      if (!heads.has(p.bay)) heads.set(p.bay, []);
      heads.get(p.bay).push(p);
    }
  if (!heads.size) return [batch];
  const cord = batch.find((p) => p.study === 'lamp' && p.role === 'cord');
  if (cord) for (const circuit of heads.values()) circuit.push(cord);
  return [...heads.values()];
}
export const powered = (parts) => parts.every((p) => !p.loose && !p.free);

const independent = new Set([
  'speaker',
  'photo',
  'print',
  'plant',
  'diffuser',
  'lamp',
  'sconce',
  'toothbrush',
  'brush',
  'shampoo',
  'dispenser',
  'cosmetics',
  'toothpaste',
  'sink',
  'shower-tray',
]);
// A fixing or a seam wears locally. A screen and the shards of a single pane still share damage.
export function stageKey(hit) {
  const { id, profile, kind, bay = 0, role } = hit;
  if (hit.seam) return `${hit.piece}:seam:${hit.seam.index}`;
  if (hit.masonry) return `masonry:${hit.masonry.index}`;
  if (!hit.plumbing && independent.has(hit.study)) return `${id}:part:${hit.piece}`;
  if (hit.study && (role === 'ovenPane' || (profile === 'prop' && (kind === 'ceramic' || kind === 'glass'))))
    return `${id}:skin:${hit.piece}`;
  if (hit.plaster) return `plaster:${hit.plaster.index}`;
  if (role === 'showerScreen' || role === 'channel' || role === 'jamb' || separateFitting(hit))
    return `${id}:fixture:${hit.piece}`;
  if (hit.timber) return `${hit.piece}:grain:${hit.timber.index}`;
  if (hit.plumbing) return `${id}:plumbing`;
  if (isAssembly(hit)) return `${id}:joint:${hit.piece}`;
  if (profile === 'sofa') return `${id}:section:${hit.piece}`;
  if (shelving(hit) && role === 'pane') return `${id}:${bay}:pane`;
  if (profile === 'chair' || profile === 'table' || profile === 'bed' || shelving(hit) || timber(hit))
    return `${id}:${hit.piece}:${kind}`;
  if (profile === 'tv' || profile === 'monitor') return `${id}:${kind}`;
  return String(id);
}

function nearest(parts, point, accept) {
  let best,
    distance = Infinity;
  for (const q of parts) {
    if (!accept(q)) continue;
    const d = q.center.distanceToSquared(point);
    if (d < distance) {
      distance = d;
      best = q;
    }
  }
  return best;
}

function bounds(parts) {
  const box = new Box3();
  for (const p of parts) box.union(p.box);
  return box;
}

// A shelf above the child may intersect its centre. Measure from the bottom of the entire
// model to the TOP of a bearing surface instead. A whole prop can itself carry another prop.
function support(parent, child) {
  if (child[0].role === 'utensil') {
    const tray = parent.find((p) => p.role === 'drawerBox' && p.bay === child[0].bay);
    if (tray) return tray;
  }
  if (child[0].role === 'memo') {
    const door = mountOf(parent, child[0], ['fridgeDoor', 'freezer']);
    if (door) return door;
  }
  const box = bounds(child),
    foot = box.getCenter(new Vector3()),
    test = new Vector3();
  foot.y = box.min.y;
  let best,
    score = Infinity;
  const hasLedge = parent.some((p) => ledges.has(p.role));
  for (const p of parent) {
    if (hasLedge && !ledges.has(p.role)) continue;
    p.box.clampPoint(foot, test);
    test.y = p.box.max.y;
    const d = test.distanceToSquared(foot) + Math.max(0, test.y - foot.y - 0.035) * 0.48;
    if (d < score) {
      score = d;
      best = p;
    }
  }
  return best;
}

function sections(parts) {
  const bays = new Map();
  for (const p of parts) {
    const bay = p.bay ?? 0;
    if (!bays.has(bay)) bays.set(bay, []);
    bays.get(bay).push(p);
  }
  return bays;
}

function connect(batch) {
  if (shelving(batch[0])) {
    // Insert numbering is independent of timber bays. Bind the aperture as a whole so that
    // shards straddling a seam cannot get attached to two different doors.
    const panes = sections(batch.filter((p) => p.role === 'pane'));
    for (const pane of panes.values()) {
      const center = bounds(pane).getCenter(new Vector3());
      const door = nearest(batch, center, (q) => q.role === 'door' || q.role === 'lower');
      if (door) door.contents.push(...pane);
    }
    batch = batch.filter((p) => p.role !== 'pane');
  }
  const bays = sections(batch);
  const ordered = [...bays.keys()].sort((a, b) => a - b);
  for (let i = 0; i < ordered.length; i++) {
    const section = {
      parts: bays.get(ordered[i]),
      left: bays.get(ordered[i - 1]),
      right: bays.get(ordered[i + 1]),
    };
    for (const p of section.parts) p.section = section;
  }
}

// Keep the history counter in strokes. Only the joint solver sees the added
// load; changing hit.stage would skip the device, fabric and replay states.
const load = (hit) => (hit.tool === 'mallet' ? 2 * hit.stage + 2 : hit.stage);

function tear(p, hit, out) {
  const { parts, left, right } = p.section;
  const cushion = pad(p),
    exposed = parts.some((q) => pad(q) && q.loose);
  hit.filling = hit.kind === 'fabric';
  if (load(hit) < (exposed ? 3 : 4)) {
    if (cushion) hit.effect = ['', 'Seam ripped', 'Padding exposed', 'Stuffing torn out'][hit.stage];
    else
      hit.effect =
        hit.stage === 1 && hit.filling
          ? 'Cover torn open'
          : hit.stage < 3
            ? 'Frame cracked'
            : 'Joint loosened';
    return;
  }
  out.add(p);
  hit.effect = 'Padding torn off';
  const failed = (bay) => bay?.some((q) => !pad(q) && q.loose);
  const bare = !parts.some((q) => pad(q) && !q.loose && q !== p);
  // A bare rail can still hang between two sound sections. A broken adjacent rail removes that support.
  if (!cushion || (bare && (failed(left) || failed(right)))) {
    for (const q of parts) if (!q.loose) out.add(q);
    hit.effect = 'Frame section snapped';
    for (const bay of [left, right]) {
      if (!bay?.some((q) => pad(q) && q.loose) || bay.some((q) => pad(q) && !q.loose)) continue;
      for (const q of bay) if (!q.loose) out.add(q);
    }
  }
}

function splitBed(batch, p, hit, out) {
  if (p.apartment && hit.kind === 'metal') {
    if (load(hit) < 3) hit.effect = hit.stage === 1 ? 'Metal dented' : 'Fitting loosened';
    else {
      out.add(p);
      hit.effect = 'Fitting torn off';
    }
    return;
  }
  const fabric = hit.kind === 'fabric';
  if (fabric) {
    hit.filling = true;
    const mattress = p.role === 'mattress';
    if (load(hit) < (mattress ? 4 : 3)) {
      hit.effect = hit.stage === 1 ? 'Seam ripped' : hit.stage === 2 ? 'Filling exposed' : 'Padding torn out';
      return;
    }
    hit.effect = mattress ? 'Mattress torn open' : 'Bedding torn off';
  } else hit.effect = p.role === 'headboard' ? 'Headboard split' : 'Rail splintered';
  out.add(p);
  // Only the layers above the broken support give way. The headboard never
  // holds up the mattress, and a torn cover doesn't release the frame.
  // Scans divide each bed into bays. The authored mattress spans the slats;
  // neither an end rail nor an individual brass fitting carries it alone.
  if (p.apartment) {
    if (p.role === 'base' && !batch.some((q) => q !== p && q.role === 'base' && !q.loose)) {
      for (const q of batch) if (q.role === 'mattress' && !q.loose) out.add(q);
    }
  } else if (p.role === 'rail' || p.role === 'mattress') {
    for (const q of batch) if (q.bay === p.bay && !q.loose && q.kind === 'fabric') out.add(q);
  }
}

function timberLimit(p) {
  if (p.apartment && p.profile === 'chair' && p.role === 'back') return 3;
  if (p.profile === 'prop') return 2;
  if (p.role === 'door' || p.role === 'spindle' || p.role === 'arm') return 3;
  if (p.role === 'support' || p.role === 'upright' || p.role === 'base') return 5;
  return 4;
}

function splitChair(batch, p, hit, out) {
  out.add(p);
  if (chairBack.has(p.role)) {
    // Only the nearest tenon tears out with the top rail. The other half is still anchored.
    if (p.role === 'crest') {
      const spindle = nearest(batch, hit.point, (q) => q.role === 'spindle' && !q.loose);
      if (spindle) out.add(spindle);
    }
    hit.effect = 'Backrest splintered';
    return;
  }
  const legs = batch.filter((q) => q.role === 'leg'),
    seats = batch.filter((q) => q.role === 'seat');
  const standing = (q) => !q.loose && !out.has(q);
  if (p.role === 'seat') {
    const foot = nearest(legs, hit.point, standing);
    if (foot) out.add(foot);
  }
  const supported = legs.filter(standing).length;
  if ((!p.footed && legs.length >= 2 && supported < 2) || (seats.length && !seats.some(standing))) {
    for (const q of batch) if (!q.loose) out.add(q);
    hit.effect = 'Frame collapsed';
  } else hit.effect = p.role === 'leg' ? 'Leg snapped off' : 'Seat split';
}

function splitShelf(p, hit, out) {
  const { parts } = p.section;
  const brace = braces.has(p.role);
  const live = parts.reduce((n, q) => n + !q.loose, 0);
  if (load(hit) === 1 && hit.kind === 'metal') {
    hit.effect = p.role === 'handle' || p.role === 'pull' ? 'Handle dented' : 'Metal dented';
    return;
  }
  if (hit.kind === 'metal' && load(hit) < 3) {
    hit.effect = 'Fitting loosened';
    return;
  }
  out.add(p);
  hit.effect =
    p.role === 'desk'
      ? 'Top split'
      : brace
        ? 'Support snapped'
        : p.role === 'board'
          ? 'Board knocked loose'
          : 'Panel knocked loose';
  if (brace && live > 2) {
    // Losing a fixing pulls out the nearest supported board, not the whole stack or the
    // adjoining worktop. Contents follow their own ledge in the same simulation tick.
    const board = nearest(parts, hit.point, (q) => q.role === 'board' && !q.loose);
    if (board) out.add(board);
  }
  if (live === parts.length) return;
  // Opposing braces carry more load than a board. A tall stack can lose more fixings
  // than a small compartment; count actual detachments, never neighbouring bays or glass.
  let lost = 0;
  for (const q of parts) if (q.loose || out.has(q)) lost += braces.has(q.role) ? 2 : 1;
  if (live - out.size <= 1 || lost >= Math.min(8, Math.max(4, Math.ceil(parts.length * 0.48)))) {
    for (const q of parts) if (!q.loose) out.add(q);
    hit.effect = 'Shelf collapsed';
  }
}

// Cases transfer load through their bottom sections. Fastenings, a dust cover or
// speaker cloth cannot keep the rest hovering after the last bearing section goes.
function splitAssembly(batch, p, hit, out) {
  const { kind } = hit,
    stage = load(hit),
    pc = p.profile === 'pc',
    bearing = pc ? 'case' : 'housing';
  const structural = p.role === bearing;
  if (p.role === 'keys') {
    hit.keycaps = true;
    hit.scatter = stage === 1 ? 4 : 8;
    hit.effect = stage === 1 ? 'Keys knocked loose' : 'Key block split';
    if (stage >= 2) out.add(p);
    return;
  }
  if (p.role === 'pane') {
    hit.effect = stage === 1 ? 'Pane cracked' : 'Pane shattered';
    if (stage >= 2) out.add(p);
    return;
  }
  if (p.role === 'print') {
    hit.paper = true;
    hit.effect = 'Print torn out';
    out.add(p);
    return;
  }
  if (p.role === 'neck') {
    hit.effect = stage === 1 ? 'Neck cracked' : 'Neck snapped';
    if (stage >= 2) for (const q of batch) if (q.role === 'neck' && q.bay >= p.bay && !q.loose) out.add(q);
    return;
  }
  const limit = kind === 'metal' || kind === 'wood' || (kind === 'plastic' && structural) ? 3 : 2;
  if (stage < limit) {
    if (kind === 'wood') hit.effect = stage === 1 ? 'Wood chipped' : 'Wood splintered';
    else if (kind === 'fabric') hit.effect = 'Fabric torn';
    else if (kind === 'metal') hit.effect = stage === 1 ? 'Metal dented' : 'Fastener loosened';
    else if (p.role === 'hood') hit.effect = 'Cover cracked';
    else if (kind === 'glass') hit.effect = 'Glass cracked';
    else if (kind === 'ceramic') hit.effect = 'Glaze cracked';
    else if (kind === 'plastic') hit.effect = stage === 1 ? 'Plastic cracked' : 'Mount loosened';
    else hit.effect = 'Joint loosened';
    if (kind !== 'wood') hit.scatter = kind === 'metal' ? 1 : 2;
    return;
  }
  if (p.role === 'pedestal') {
    for (const part of batch) if (!part.loose) out.add(part);
    hit.effect = 'Stand snapped off';
    return;
  }
  out.add(p);
  hit.effect =
    p.role === 'grille'
      ? kind === 'fabric'
        ? 'Grille cloth torn off'
        : 'Grille knocked loose'
      : p.role === 'hood'
        ? 'Cover snapped off'
        : p.role === 'hardware'
          ? 'Fitting knocked loose'
          : structural && kind === 'wood'
            ? 'Case splintered'
            : 'Panel knocked loose';
  // Only the first breach of a powered tower can short it. Detachment and supply
  // state already live in the physics snapshot, so undo restores the circuit too.
  if (pc && !p.free && !batch.some((q) => q.loose)) {
    hit.electric = true;
    hit.effect = 'Short circuit · ' + hit.effect;
  }
  if (!structural) return;
  if (batch.some((q) => q.role === 'keys') && p.bay === 2) {
    // The keyboard and the fallboard rest on the same supporting rail.
    for (const q of batch) if (!q.loose && (q.role === 'keys' || q.bay === 3)) out.add(q);
    return;
  }
  if (batch.some((q) => q.role === 'print')) {
    if (batch.filter((q) => q.role === bearing && !q.loose && q !== p).length < 2)
      for (const q of batch) if (!q.loose) out.add(q);
    return;
  }
  let bottom = Infinity,
    remaining = Infinity;
  for (const q of batch)
    if (q.role === bearing) {
      const y = (q.rest?.box ?? q.box).min.y;
      bottom = Math.min(bottom, y);
      if (q !== p && !q.loose) remaining = Math.min(remaining, y);
    }
  if (remaining > bottom + 0.035) for (const q of batch) if (!q.loose) out.add(q);
}

function pickBreak(batch, p, hit) {
  const { kind } = hit,
    stage = p.weave ? hit.stage : load(hit),
    profile = p.profile,
    out = new Set();
  function take(condition) {
    for (const q of batch) if (!q.loose && condition(q)) out.add(q);
  }
  const all = () => take(() => true);
  const fitting = fittingsRelease(batch, p, hit);
  if (fitting) return fitting;
  if (p.study === 'sconce' || p.study === 'lamp') {
    const live = batch.every((q) => (!head(q) && q.role !== 'cord') || (!q.loose && !q.free));
    if (p.role === 'shade') {
      if (stage < 2 && hit.tool === 'axe') {
        hit.effect = kind === 'fabric' ? 'Linen slit' : 'Wire bent';
        hit.scatter = 3;
      } else {
        take((q) => q.role === 'shade');
        hit.effect = 'Shade torn off';
      }
    } else if (p.role === 'cap') {
      out.add(p);
      hit.effect = 'End cap knocked off';
    } else if (p.role === 'cord') {
      out.add(p);
      hit.effect = 'Cord severed';
    } else if (head(p)) {
      take((q) => head(q) || q.role === 'cap');
      hit.effect = 'Light shattered';
    } else if (p.role === 'stem' || p.role === 'sconce') {
      if (stage === 1 && hit.tool === 'axe') hit.effect = 'Mount bent';
      else {
        take((q) => p.role === 'sconce' || q.role !== 'sconce');
        hit.effect = 'Sconce torn from mount';
      }
    } else if (kind === 'metal') {
      take((q) => q.kind !== 'ceramic' && q.role !== 'cord');
      hit.effect = 'Socket torn off';
    } else {
      all();
      hit.effect = 'Lamp base shattered';
    }
    hit.electric = live && batch.some((q) => (head(q) || q.role === 'cord') && out.has(q));
    return out;
  }
  // A tool working at a single fixing cannot propagate failure across a
  // whole bay. Attached hardware still follows its carrier in release().
  if (hit.deviceRelease) return new Set(hit.deviceRelease);
  if (hit.deviceHeld) return out;
  if (!p.weave && (hit.tool === 'pry' || hit.tool === 'drill' || hit.tool === 'saw')) {
    if (profile === 'architecture' && p.role !== 'fixture' && p.role !== 'window' && !p.partition) {
      hit.effect = hit.tool === 'pry' ? 'No loose edge' : 'Surface scored';
      return out;
    }
    out.add(p);
    hit.effect =
      hit.tool === 'pry'
        ? 'Joint pried free'
        : hit.tool === 'saw'
          ? 'Joint cut free'
          : 'Fastening drilled out';
    return out;
  }
  const local = botanyRelease(batch, p, hit) ?? washroomRelease(batch, p, hit);
  if (local) return local;
  if (p.weave) {
    hit.filling = p.weave === 'down' || p.weave === 'foam';
    if (hit.tool === 'saw') hit.effect = 'Weave slit';
    else if (hit.tool === 'drill') hit.effect = 'Weave punctured';
    else if (hit.tool === 'pry') hit.effect = 'Threads snagged';
    else if (p.weave === 'pile')
      hit.effect = ['Pile raised', 'Rug torn open', 'Yarn pulled', 'Backing split', 'Frayed edges'][
        Math.min(stage, 5) - 1
      ];
    else
      hit.effect = (
        hit.filling
          ? ['Fabric compressed', 'Cover split', 'Filling exposed', 'Stuffing torn out', 'Lining exposed']
          : ['Fabric bunched', 'Threads pulled', 'Knit torn', 'Fabric ripped open', 'Frayed edges']
      )[Math.min(stage, 5) - 1];
    hit.scatter = 0;
  } else if (profile === 'sofa' && kind === 'fabric' && p.size.lengthSq() > 0.35 ** 2) {
    // A broad scanned cover is not one of the small detachable seam sections.
    hit.filling = true;
    hit.effect = stage === 1 ? 'Seam ripped' : stage === 2 ? 'Padding exposed' : 'Stuffing torn out';
  } else if (profile === 'sofa' && p.apartment) {
    if (stage < 4) hit.effect = stage === 1 ? 'Wood chipped' : 'Frame cracked';
    else {
      out.add(p);
      hit.effect = p.role === 'leg' ? 'Leg snapped off' : 'Frame split';
    }
  } else if (p.apartment && p.role === 'showerScreen') {
    if (stage === 1) hit.effect = 'Pane cracked';
    else {
      out.add(p);
      hit.effect = 'Pane shattered';
    }
  } else if (p.apartment && batch.some((q) => q.role === 'showerScreen')) {
    if (stage < 3) hit.effect = 'Metal dented';
    else {
      out.add(p);
      hit.effect = 'Fitting torn off';
    }
  } else if (profile === 'architecture') {
    const pane = p.role === 'window',
      fixed = !p.partition && !pane && p.role !== 'fixture';
    const limit = hit.plaster ? 6 : pane ? 2 : p.partition ? 4 : 3;
    if (fixed || stage < limit) {
      hit.effect = pane
        ? 'Pane cracked'
        : kind === 'metal'
          ? 'Metal dented'
          : kind === 'wood'
            ? 'Wood chipped'
            : stage === 1
              ? 'Surface cracked'
              : 'Surface chipped';
      hit.scatter = pane ? 0 : Math.min(8, stage * 2);
      if (hit.plaster) {
        hit.effect =
          stage === 1
            ? 'Paint flaked off'
            : stage === 2
              ? 'Plaster crumbled'
              : stage >= 5
                ? 'Brick face broken'
                : 'Brickwork exposed';
        hit.scatter = Math.min(18, 4 + stage * 4);
      }
    } else {
      out.add(p);
      hit.effect = pane ? 'Pane shattered' : p.partition ? 'Partition broken' : 'Fitting knocked loose';
    }
  } else if (isAssembly(p)) splitAssembly(batch, p, hit, out);
  else if (p.apartment && openFitting(p, hit, out)) return out;
  else if (p.free && !p.footed) {
    all();
    hit.effect = profile === 'tv' || profile === 'monitor' ? 'Case broken' : 'Broken open';
  } else if (p.role === 'volume') {
    out.add(p);
    hit.effect = 'Knocked off the shelf';
    hit.scatter = 3;
  } else if (batch.some((q) => q.role === 'planter')) {
    if (p.role !== 'planter') {
      out.add(p);
      hit.effect = 'Plant uprooted';
    } else if (stage === 1) {
      hit.effect = 'Pot cracked';
      hit.scatter = 3;
    } else {
      all();
      hit.effect = 'Pot shattered';
    }
  } else if (p.keycaps) {
    hit.keycaps = true;
    hit.scatter = stage === 1 ? 5 : 8;
    if (stage === 1) hit.effect = 'Keys knocked loose';
    else {
      all();
      hit.effect = 'Keyboard split';
    }
  } else if (timber(hit) && stage < timberLimit(p)) {
    hit.effect = ['', 'Surface chipped', 'Wood cracked', 'Fibers split', 'Joint loosened'][stage];
  } else if (profile === 'bed') {
    splitBed(batch, p, hit, out);
  } else if (upholstery(hit)) {
    hit.filling = true;
    if (stage < 3) hit.effect = stage === 1 ? 'Cover torn open' : 'Padding exposed';
    else {
      out.add(p);
      hit.effect = 'Padding torn off';
    }
  } else if (profile === 'chair') {
    if (kind !== 'wood' && stage === 1) hit.effect = 'Joint loosened';
    else splitChair(batch, p, hit, out);
  } else if (profile === 'table' && stage < 3) {
    if (kind === 'fabric') {
      hit.effect = stage === 1 ? 'Felt torn' : 'Felt ripped open';
      hit.scatter = 0;
    } else hit.effect = stage === 1 ? 'Surface damaged' : 'Joint loosened';
  } else if (profile === 'table') {
    out.add(p);
    const top = p.role === 'desk';
    if (top && p.apartment) {
      // Long apron rails screw into the underside. Leave the short leg
      // brackets and the drawer pedestal in place when the span fails.
      const span = p.axis === 0 ? 'x' : 'z';
      take(
        (q) =>
          q.role === 'rail' &&
          q.size[span] > 0.4 * p.size[span] &&
          Math.abs(q.box.max.y - p.box.min.y) < 0.035 &&
          q.box.min[span] < hit.point[span] &&
          q.box.max[span] > hit.point[span],
      );
    }
    let legs = 0,
      tops = 0;
    for (const q of batch)
      if (!q.loose && q !== p) {
        if (q.role === 'leg' || q.role === 'support') legs++;
        if (q.role === 'desk') tops++;
      }
    if (!p.footed && (top ? tops === 0 : legs < 2)) {
      all();
      hit.effect = 'Table collapsed';
    } else hit.effect = top ? 'Top split' : p.role === 'leg' ? 'Leg snapped off' : 'Fitting knocked loose';
  } else if (profile === 'lamp') {
    if (p.role === 'hanger') {
      all();
      hit.electric = stage === 1 || batch.some((q) => head(q) && !q.loose);
      hit.effect = 'Suspension snapped';
    } else if (head(p)) {
      take((q) => head(q) && q.bay === p.bay);
      hit.electric = true;
      hit.effect = 'Light out';
    } else if (batch.some(head)) {
      hit.electric = batch.some((q) => head(q) && !q.loose);
      all();
      hit.effect = 'Socket knocked loose';
    } else if (stage === 1) {
      take((q) => q.role === 'shade');
      if (!out.size) out.add(p);
      hit.electric = true;
      hit.effect = 'Light out';
    } else {
      all();
      hit.effect = 'Socket knocked loose';
    }
  } else if (profile === 'tv' || profile === 'monitor') {
    const limit = profile === 'tv' ? 4 : 3;
    if (profile === 'tv' && (p.role === 'stand' || stage === 3)) {
      hit.dismount = true;
      hit.effect = p.role === 'stand' ? 'Base torn off' : 'Mount detached';
    } else if (p.role === 'stand' && stage > 1) {
      all();
      hit.effect = 'Base broken';
    } else if (stage >= limit) {
      all();
      hit.effect = 'Case broken';
    } else if (kind === 'screen') {
      hit.electric = stage === 2;
      hit.effect = stage === 1 ? 'Display color failure' : 'Short circuit';
    } else if (stage > 1) {
      all();
      hit.effect = 'Frame broken';
    } else hit.effect = 'Frame cracked';
  } else if (profile === 'printer') {
    if (stage === 1) {
      take((q) => q.role === 'lid' || q.role === 'feed' || q.role === 'tray');
      hit.paper = out.size > 0;
      hit.effect = hit.paper ? 'Feeder and tray knocked loose' : 'Case cracked';
    } else {
      all();
      hit.electric = true;
      hit.effect = 'Case split open';
    }
  } else if (p.role === 'pane') {
    if (stage === 1) hit.effect = 'Pane cracked';
    else {
      take((q) => q.role === 'pane' && (q.bay ?? 0) === (p.bay ?? 0));
      hit.effect = 'Pane shattered';
    }
  } else if (shelving(p)) splitShelf(p, hit, out);
  else if (profile === 'sofa') tear(p, hit, out);
  else if (profile === 'pillow') {
    hit.filling = true;
    if (stage === 1) hit.effect = 'Seam ripped';
    else {
      all();
      hit.effect = 'Stuffing spilled out';
    }
  } else if (hit.plumbing) {
    if (stage < 3) {
      hit.effect = stage === 1 ? 'Fitting dented' : 'Seal leaking';
      hit.scatter = 1;
    } else {
      out.add(p);
      hit.effect = 'Fitting torn off';
    }
  } else if (p.apartment && kind === 'metal' && stage < 3) {
    hit.effect = stage === 1 ? 'Metal dented' : 'Metal buckled';
    hit.scatter = 1;
  } else if (p.apartment && batch.length > 8) {
    out.add(p);
    hit.effect = 'Part detached';
  } else if (kind === 'ceramic') {
    if (stage === 1) {
      hit.effect = 'Glaze cracked';
      hit.scatter = 3;
    } else {
      all();
      hit.effect = 'Ceramic shattered';
    }
  } else if (kind === 'glass') {
    if (stage === 1) hit.effect = 'Glass cracked';
    else {
      all();
      hit.effect = 'Glass knocked loose';
    }
  } else {
    all();
    hit.effect = kind === 'paper' ? 'Pages scattered' : 'Knocked loose';
  }
  return out;
}

// Empty only a newly opened package. The original pieces carry the spent
// state through falls and undo; a second strike on debris cannot refill it.
function empty(batch, out, hit, samples) {
  for (const p of out) {
    if (p.loose) continue;
    const { role } = p;
    let kind,
      source = p;
    if (role === 'cardStock') kind = 'playingCard';
    else if (role === 'crispPacket') kind = 'crisp';
    else if (role === 'cerealBox') kind = 'cereal';
    else if (role === 'oatBowl') kind = 'oat';
    else if (role === 'budPot' || role === 'budHeads') {
      kind = 'swab';
      for (const q of batch)
        if (!q.loose) {
          out.add(q);
          if (q.role === 'budHeads') hit.consume = source = q;
        }
    } else if (role === 'remoteCase') kind = 'cell';
    else continue;
    const origin = source.center.clone();
    if (kind === 'cereal') origin.y += source.size.y * 0.21;
    else if (kind !== 'cell') origin.y = source.box.max.y;
    const models = samples[kind === 'cereal' || kind === 'oat' ? 'toastedLoop' : kind];
    if (models && !models.length) return;
    if (role === 'cardStock') hit.consume = p;
    hit.spill = { kind, origin, samples: models };
    hit.scatter = kind === 'oat' ? 4 : kind === 'cell' ? 2 : 0;
    return;
  }
}

export function createJoints(groups) {
  const lamps = [],
    samples = { playingCard: [], crisp: [], toastedLoop: [] };
  for (const batch of groups.values())
    for (const p of batch) {
      p.contents = [];
      if (p.apartment && Object.hasOwn(samples, p.role)) samples[p.role].push(p);
    }
  for (const batch of groups.values()) {
    const first = batch[0];
    if (first.profile === 'lamp') lamps.push(...lightSources(batch));
    if (shelving(first) || first.profile === 'sofa') connect(batch);
    if (first.apartment) {
      if (shelving(first) || first.profile === 'prop') fasten(batch);
      fastenWashroom(batch);
      fastenBotany(batch);
    }
    let parent = groups.get(first.parent);
    // Cloth is a sliding layer, not a rigid support for the saucer.
    if (first.apartment && parent?.[0].role === 'teaTowel') {
      for (const p of batch) p.parent = parent[0].parent;
      parent = groups.get(first.parent);
    }
    if (parent) support(parent, batch).contents.push(...batch);
  }
  return {
    release(p, hit) {
      const batch = groups.get(p.id),
        out = pickBreak(batch, p, hit);
      if (p.study && (hit.deviceRelease || hit.deviceHeld)) {
        if (hit.remoteCells) hit.spill = { kind: 'cell', origin: p.center.clone() };
        return out;
      }
      if (p.study) textileRelease(batch, p, hit, out);
      // Follow fixed members (door → pull, lid → finial), never other props:
      // mobility resolves loose loads against their current bearing surfaces.
      for (const q of out)
        for (const child of q.contents) if (child.id === q.id && !child.loose) out.add(child);
      if (p.apartment && p.profile === 'prop' && out.size) empty(batch, out, hit, samples);
      return out;
    },
    get lightLevel() {
      let lit = 0;
      for (const lamp of lamps) if (powered(lamp)) lit++;
      return lamps.length ? lit / lamps.length : 1;
    },
  };
}
