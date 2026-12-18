import { BufferGeometry, Triangle, Vector3 } from 'three';
import { cutLaminate } from './device-laminate.js';
import { closest } from './device-mounts.js';

const families = new Set(['tv', 'laptop', 'router', 'remote', 'receiver', 'phone', 'fridge']);
const coldControls = new Set([
  'dial',
  'indicator',
  'status',
  'thermostat',
  'circuit',
  'chip',
  'connector',
  'compressor',
  'compressorMotor',
  'vent',
]);
const packages = new Set(['chip', 'contact', 'shield']);
const upperDeck = new Set(['keyboard', 'keyboardDeck', 'trackpad', 'hinge', 'lid', 'keyrow']);
const optic = (p) => p.role === 'lightGuide' || p.role === 'backlight';
const mounted = (p) => p && !p.loose && !p.free;
const rest = (p) => p.rest ?? p;
const heavy = (hit) => hit.tool === 'mallet';

export const nativeDevice = (p) => families.has(p.study);

// `stage` is shared by all the plastic parts of several older packs. A dent
// in one socket must not cost the one on the opposite side its first strike.
function wear(item, hit, key) {
  hit.deviceWear = key;
  return item.wear.get(key) ?? 0;
}
function hold(hit, effect, scatter = 1) {
  hit.effect = effect;
  hit.deviceHeld = true;
  hit.scatter = scatter;
}
function release(hit, parts, effect, scatter = 3) {
  const out = new Set();
  for (const p of parts) {
    if (!p) continue;
    if (p.shards) {
      for (const q of p.shards) if (!q.loose) out.add(q);
    } else if (!p.loose) out.add(p);
  }
  hit.deviceRelease = [...out];
  hit.effect = effect;
  hit.scatter = scatter;
}
function cuts(hit, p, chunks) {
  if (chunks?.length > 1) (hit.deviceCuts ??= new Map()).set(p, chunks);
}
function short(item, hit) {
  if (item.failed) return;
  hit.electric = true;
  hit.effect += ' · short circuit';
}
function board(item, hit) {
  release(
    hit,
    item.batch.filter((p) => p.role === 'circuit' || packages.has(p.role)),
    'Circuit board torn free',
  );
  short(item, hit);
}
function nearestLip(p, point) {
  let best,
    distance = Infinity;
  // The bounds of long, narrow sectors overlap. A release must follow the
  // actual punched sector on the next sheet, not the first overlapping box.
  const tri = new Triangle(),
    near = new Vector3();
  for (const q of p.shards) {
    if (q.loose) continue;
    const {
      attributes: { position },
      index,
      boundingBox,
    } = q.mesh.geometry;
    if (boundingBox.distanceToPoint(point) >= distance) continue;
    for (let i = 0; i < index.count; i += 3) {
      tri.setFromAttributeAndIndices(position, index.getX(i), index.getX(i + 1), index.getX(i + 2));
      const d = tri.closestPointToPoint(point, near).distanceTo(point);
      if (d < distance) {
        best = q;
        distance = d;
      }
    }
  }
  return best;
}

function laminate(item, p, hit) {
  const { source, panel, batch } = item,
    leaf = p.shards?.[hit.shard];
  panel.contact(hit, true);
  hit.film.physical = true;
  if (p === source && !leaf) {
    if (
      !heavy(hit) &&
      !hit.cut &&
      !item.pressure.some((point) => point.distanceToSquared(hit.localPoint) < 0.072 ** 2)
    ) {
      hit.displayPressure = true;
      return hold(hit, 'Display cracked · pixels bleeding', 0);
    }
    cuts(hit, p, cutLaminate(p, panel.frame, hit));
    release(hit, [p], 'Matrix punctured · diffuser exposed', 6);
    short(item, hit);
    return;
  }
  // Only a blow at the existing opening can reach the films underneath it.
  // A distant splinter may come out independently without taking the board.
  const through = p !== source || (item.hole && item.hole.distanceToSquared(hit.localPoint) < 0.078 ** 2);
  if (!through) return release(hit, [leaf], 'Glass edge detached', 3);
  const parts = [];
  for (const q of batch) {
    if (q === source) {
      if (leaf && p === source) parts.push(leaf);
      const center = new Vector3();
      if (q.shards)
        for (const s of q.shards) {
          if (s.loose) continue;
          s.mesh.geometry.boundingBox.getCenter(center);
          if (center.distanceToSquared(hit.localPoint) < (heavy(hit) ? 0.16 : 0.12) ** 2) parts.push(s);
        }
    } else if (optic(q)) {
      if (q.shards) {
        // Both optical sheets were cut with the same seed and sector order.
        if (q === p) parts.push(leaf);
        else if (optic(p) && leaf) parts.push(q.shards[hit.shard]);
        else parts.push(nearestLip(q, hit.localPoint));
      } else if (mounted(q)) {
        cuts(hit, q, cutLaminate(q, panel.frame, hit));
        parts.push(q);
      }
    }
  }
  hit.film.guide = true;
  release(hit, parts, 'Light guide and backlight torn open', 5);
}

function television(item, p, hit) {
  const { batch } = item;
  if (p.kind === 'screen' || optic(p)) return laminate(item, p, hit);
  if (p.role === 'bezel') {
    if (!wear(item, hit, p)) return hold(hit, 'Bezel clips unseated');
    const parts = [p];
    for (const q of batch)
      if (q.role === 'indicator' && closest(batch, 'bezel', q.center) === p) parts.push(q);
    return release(hit, parts, 'Bezel rail detached');
  }
  if (p.role === 'stand' || p.role === 'housing') {
    if (!heavy(hit) && !wear(item, hit, p))
      return hold(hit, p.role === 'stand' ? 'Stand bent' : 'Housing cracked');
    // A broken set has fixed leaf bodies in its rim; the remaining bonds
    // have to be released too, not left suspended at the old screen plane.
    if (batch.some((q) => q.loose)) return release(hit, batch, 'TV frame collapsed');
    hit.dismount = true;
    hit.deviceRelease = [];
    hit.effect = 'TV mount detached';
    return;
  }
  if (p.role === 'circuit') return board(item, hit);
  if (p.role === 'back') {
    cuts(hit, p, p.cuts);
    return release(
      hit,
      [p, closest(batch, 'backRim', hit.localPoint)],
      'Rear cover split · heat sink exposed',
    );
  }
  release(hit, [p], 'TV fitting detached');
  if (p.role === 'powerSupply') short(item, hit);
}

function laptop(item, p, hit) {
  const { batch, source, panel } = item,
    pan = batch.find((q) => q.role === 'base');
  // A key still has its own travel after the first hinge has yielded. Don't
  // spend the next structural stage until a blow actually reaches the deck.
  if (!heavy(hit) && p.kind === 'plastic' && (p.role === 'keyrow' || p.role === 'body')) {
    item.keys.contact(hit);
    if (hit.keyLoss) return;
  }
  if (p.role === 'port')
    return release(hit, [p, closest(batch, 'connector', rest(p).center)], 'Port torn out', 1);
  if (p.role === 'trackpad' && !heavy(hit)) {
    if (!wear(item, hit, p)) return hold(hit, 'Trackpad buckled');
    return release(hit, [p], 'Trackpad lifted', 2);
  }
  const step = wear(item, hit, pan);
  if (step === 0) {
    if (panel) {
      panel.contact(hit, true);
      hit.film.physical = true;
      hit.swingDevice = { driver: source, target: heavy(hit) ? 0.88 : 0.73 };
    }
    const cover = batch.filter((q) => q.role === 'lid' && q.kind !== 'plastic');
    for (const q of cover) cuts(hit, q, q.cuts);
    release(hit, cover, 'Lid split · hinge yielded', hit.scatter || 2);
    return;
  }
  if (step === 1) {
    const deck = batch.filter(
      (q) =>
        q === source || upperDeck.has(q.role) || (q.role === 'body' && rest(q).center.y > rest(pan).center.y),
    );
    for (const q of deck) if (q.kind !== 'plastic') cuts(hit, q, q.cuts);
    release(hit, deck, 'Hinge torn out · keyboard deck lifted', 8);
    short(item, hit);
    return;
  }
  if (p === pan) {
    cuts(hit, p, p.cuts);
    return release(hit, batch, 'Lower pan split');
  }
  if (p.role === 'circuit') return board(item, hit);
  release(hit, [p], p.role === 'battery' ? 'Battery separated' : 'Laptop component detached');
}

function remote(item, p, hit) {
  const { batch } = item,
    body = batch.find((q) => q.role === 'remoteCase');
  const worn = wear(item, hit, body);
  if (p.role === 'contactPad' && !heavy(hit)) {
    if (!worn) return hold(hit, 'Key mat bowed');
    return release(
      hit,
      batch.filter((q) => ['contactPad', 'key', 'dial'].includes(q.role)),
      'Membrane torn · board exposed',
    );
  }
  if (
    !heavy(hit) &&
    (p.role === 'key' || p.role === 'dial' || (!worn && p.role !== 'batteryCover' && p.role !== 'circuit'))
  ) {
    // Work in bind space, even if the remote slid between strikes. Intact
    // caps at the other end are still pullable after a local group is gone.
    const distance = (q) => rest(q).center.distanceToSquared(hit.localPoint);
    const buttons = batch.filter(
      (q) => mounted(q) && (q.role === 'key' || q.role === 'dial') && (q === p || distance(q) < 0.029 ** 2),
    );
    buttons.sort((a, b) => (a === p ? -1 : b === p ? 1 : distance(a) - distance(b)));
    if (buttons.length) return release(hit, buttons.slice(0, 4), 'Remote buttons pulled through the mat', 1);
    return hold(hit, 'Battery clip whitened');
  }
  if (mounted(body)) {
    cuts(hit, body, body.cuts);
    hit.remoteCells = true;
  }
  release(hit, batch, 'Remote shell split · keypad separated', 4);
  short(item, hit);
}

function router(item, p, hit) {
  const { batch } = item;
  if (p.role === 'aerial' || p.role === 'pivot') {
    const aerial = p.role === 'aerial' ? p : closest(batch, 'aerial', rest(p).center);
    if (!wear(item, hit, p)) {
      if (mounted(aerial)) hit.swingDevice = { driver: aerial, target: p === aerial ? 1.32 : 0.46 };
      return hold(hit, p === aerial ? 'Aerial bent' : 'Pivot pin slipped');
    }
    return release(hit, [p, aerial], p === aerial ? 'Aerial snapped' : 'Bearing detached');
  }
  if (p.role === 'routerCover') {
    if (p.shards) return release(hit, [p.shards[hit.shard]], 'Last cover clip snapped');
    let rib = p,
      lip,
      nearest = Infinity,
      farthest = -1;
    for (const g of p.cuts ?? []) {
      if (!g.boundingBox) g.computeBoundingBox();
      const d = g.boundingBox.distanceToPoint(hit.localPoint);
      if (d < nearest) {
        nearest = d;
        rib = g;
      }
      if (d > farthest) {
        farthest = d;
        lip = g;
      }
    }
    if (!heavy(hit) && !wear(item, hit, rib)) return hold(hit, 'Vent rib buckled');
    if (p.cuts?.length > 2) {
      // Prepared geometry stays immutable for undo and a strike from the other side.
      const retained = new BufferGeometry();
      for (const [name, attribute] of Object.entries(lip.attributes)) retained.setAttribute(name, attribute);
      retained.setIndex(lip.index);
      retained.boundingBox = lip.boundingBox;
      retained.userData.seated = true;
      cuts(
        hit,
        p,
        p.cuts.map((g) => (g === lip ? retained : g)),
      );
    }
    const driver = closest(batch, 'aerial', hit.localPoint);
    if (mounted(driver)) hit.swingDevice = { driver, target: 1.32 };
    const rim = closest(batch, 'routerRim', hit.localPoint);
    const parts = [p, rim];
    if (batch.some((q) => q.role === 'ledStrip' && closest(batch, 'routerRim', q.center) === rim))
      parts.push(...batch.filter((q) => q.role === 'indicator' || q.role === 'ledStrip'));
    release(hit, parts, 'Vent combs snapped · board exposed');
    return;
  }
  if (p.role === 'routerCase' || p.role === 'circuit') {
    const body = batch.find((q) => q.role === 'routerCase');
    if (mounted(body)) cuts(hit, body, body.cuts);
    release(hit, batch, 'Router case and board separated');
    short(item, hit);
    return;
  }
  const parts = [p];
  if (p.role === 'jackBank') parts.push(...batch.filter((q) => q.role === 'jackInset'));
  if (p.role === 'ledStrip') parts.push(...batch.filter((q) => q.role === 'indicator'));
  release(hit, parts, 'Router fitting detached');
}

function phone(item, p, hit) {
  const { source, batch, panel } = item;
  if (p === source) {
    const prior = wear(item, hit, p);
    panel.contact(hit, true);
    hit.film.physical = true;
    if (!prior) return hold(hit, 'Phone glass cracked', 0);
    const parts = batch.filter((q) => q === source || q.center.y > source.center.y);
    cuts(hit, p, p.cuts);
    release(hit, parts, 'Phone glass separated', 4);
    short(item, hit);
    return;
  }
  if (p.kind === 'metal' || p.size.lengthSq() < 0.04 ** 2) return release(hit, [p], 'Phone fitting detached');
  if (mounted(source) && !wear(item, hit, p)) return hold(hit, 'Phone frame bent');
  release(hit, batch, 'Phone split open');
  short(item, hit);
}

function receiver(item, p, hit) {
  const { batch } = item;
  if (p.role === 'dial' || p.role === 'index') {
    const dial = p.role === 'dial' ? p : closest(batch, 'dial', p.center);
    return release(
      hit,
      batch.filter((q) => q === dial || (q.role === 'index' && closest(batch, 'dial', q.center) === dial)),
      'Tuning knob detached',
    );
  }
  if (p.role === 'tuner' || p.role === 'scale') {
    const tuner = batch.find((q) => q.role === 'tuner');
    if (!wear(item, hit, tuner)) return hold(hit, 'Tuner cracked', 2);
    release(
      hit,
      batch.filter((q) => q.role === 'scale' || q === tuner),
      'Tuning scale shattered',
    );
    short(item, hit);
    return;
  }
  if (!heavy(hit) && !wear(item, hit, p)) return hold(hit, 'Receiver casing dented');
  release(
    hit,
    batch.filter((q) => p.role === 'case' || q.role !== 'case'),
    'Receiver fascia torn away',
  );
  short(item, hit);
}

function fridge(item, p, hit) {
  if (!coldControls.has(p.role)) return;
  const { batch } = item;
  if (p.role === 'compressor' || p.role === 'compressorMotor') {
    const prior = wear(item, hit, p);
    if (prior < (heavy(hit) ? 1 : 2)) return hold(hit, 'Compressor mount buckled');
    release(
      hit,
      batch.filter((q) => q === p || (p.role === 'compressor' && q.role === 'vent')),
      'Compressor mount torn',
    );
    short(item, hit);
    return;
  }
  if (p.role === 'circuit' || p.role === 'thermostat') {
    const housing = p.role === 'thermostat';
    release(
      hit,
      batch.filter(
        (q) =>
          ['circuit', 'status', 'chip', 'connector'].includes(q.role) ||
          (housing && ['thermostat', 'dial', 'indicator'].includes(q.role)),
      ),
      'Temperature controller detached',
    );
    short(item, hit);
    return;
  }
  release(
    hit,
    batch.filter((q) => q === p || (p.role === 'dial' && q.role === 'indicator')),
    'Fridge fitting detached',
  );
}

const reactions = { tv: television, laptop, remote, router, receiver, phone, fridge };
export function deviceContact(item, p, hit) {
  if (p.loose && (!p.shards || p.shards[hit.shard]?.loose !== false)) return;
  if (p.free) {
    if (item.study === 'fridge') return;
    if (item.study === 'remote' && item.batch.some((q) => q.role === 'remoteCase' && !q.loose))
      hit.remoteCells = true;
    release(hit, item.batch, 'Case split on impact');
    short(item, hit);
    return;
  }
  reactions[item.study](item, p, hit);
}
