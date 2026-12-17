const picture = (p) => p.study === 'photo' || p.study === 'print';
const center = (p) => p.rest?.center ?? p.center;

// The wall photograph has a full-height backboard. The two standing photos
// have a short folding foot under the same role, hinged to the card instead.
export function mountedPicture(parts) {
  if (!picture(parts[0])) return false;
  const back = parts.find((q) => q.role === 'back');
  return !back || !parts.some((q) => q.kind === 'paper' && q.size.y * 0.8 > back.size.y);
}

// Each driver is a metal rim carrying a fabric cone and a plastic dust cap.
// Match the original concentric parts, including missing ones: taking out a
// bare woofer rim must never retrieve the tweeter's still-attached cone.
function driver(batch, kind, point, world = false) {
  let nearest,
    distance = Infinity;
  for (const q of batch)
    if (q.role === 'driver' && q.kind === kind) {
      const d = (world ? q.center : center(q)).distanceToSquared(point);
      if (d < distance) {
        nearest = q;
        distance = d;
      }
    }
  return nearest;
}

function speaker(batch, p, hit, load, out) {
  const { kind, role } = p;
  if (role === 'driver') {
    const rim = kind === 'metal',
      cone = kind === 'fabric';
    if (load < (rim ? 3 : 2)) {
      hit.effect = rim
        ? load === 1
          ? 'Driver rim dented'
          : 'Driver mount loosened'
        : cone
          ? 'Cone punctured'
          : 'Dust cap dented';
      hit.scatter = cone ? 2 : 0;
      return;
    }
    out.add(p);
    hit.effect = rim ? 'Driver knocked out' : cone ? 'Cone torn out' : 'Dust cap popped off';
    hit.scatter = rim ? 2 : 4;
  } else if (load < 5) {
    const baffle = role === 'baffle';
    hit.scatter = 2;
    hit.effect = baffle ? 'Grille cracked' : load < 3 ? 'Veneer chipped' : 'Speaker case split';
    if (!baffle || load < 2) return;
    // A blow beside an aperture can pop that mounting before the entire
    // front plate snaps. Aim at the rims in their current pose.
    p = driver(batch, 'metal', hit.point ?? p.center, true);
    if (p.loose) {
      hit.effect = 'Baffle split';
      return;
    }
    out.add(p);
    hit.effect = 'Driver knocked out';
  } else {
    for (const q of batch) if (!q.loose && (role === 'housing' || q.role !== 'housing')) out.add(q);
    hit.effect = role === 'housing' ? 'Speaker case shattered' : 'Baffle torn off';
    hit.scatter = 6;
    return;
  }
  if (p.kind === 'metal') {
    const cone = driver(batch, 'fabric', center(p));
    if (!cone.loose) out.add(cone);
  }
  if (p.kind !== 'plastic') {
    const cap = driver(batch, 'plastic', center(p));
    if (!cap.loose) out.add(cap);
  }
}

function frame(batch, p, hit, load, out) {
  const paper = p.kind === 'paper';
  if (load < (paper ? 2 : 3)) {
    hit.effect = paper ? 'Paper creased' : load === 1 ? 'Wood chipped' : 'Frame joint cracked';
    hit.scatter = paper ? 0 : 2;
    return;
  }
  // Some packs label every sheet 'body' and all four rails 'board'. Read
  // their spans in the original frame, not their order or current pose.
  let top, bottom, back, largest, smallest;
  for (const q of batch) {
    if (q.kind === 'paper') {
      if (!largest || q.size.y > largest.size.y) largest = q;
      if (!smallest || q.size.y < smallest.size.y) smallest = q;
    } else if (q.role === 'back') back = q;
    else {
      if (!top || center(q).y > center(top).y) top = q;
      if (!bottom || center(q).y < center(bottom).y) bottom = q;
    }
  }
  const mat = largest !== smallest ? largest : undefined;
  const tape = top ? undefined : smallest;
  const wall = mountedPicture(batch);
  out.add(p);
  hit.scatter = paper ? 3 : 5;
  hit.effect = paper
    ? p === tape
      ? 'Tape peeled off'
      : p === mat
        ? 'Mat torn out'
        : 'Print torn free'
    : p === back
      ? 'Backing split'
      : 'Frame rail snapped';
  // A hanging frame is carried by its top rail, a standing one by the
  // foot and lower edge. One surviving upright can still hold a corner.
  const collapse = !top
    ? p === tape || p === mat
    : (wall ? p === top : p === back || p === bottom || p === mat) ||
      !batch.some((q) => q.kind === 'wood' && q !== back && q !== top && q !== bottom && q !== p && !q.loose);
  if (collapse && top) hit.effect = wall ? 'Frame pulled off the wall' : 'Photo stand collapsed';
  const slip = p === bottom || p === back || p === mat;
  for (const q of batch)
    if (!q.loose && (collapse || (slip && (q.kind === 'paper' || (q === back && p === bottom))))) {
      out.add(q);
      if (!paper && q.kind === 'paper') hit.paper = true;
    }
}

export function fittingsRelease(batch, p, hit) {
  if (p.loose || p.profile !== 'prop' || (p.study !== 'speaker' && !picture(p))) return;
  // Motor tools reach the solver only once the actual cut is complete.
  const precise = hit.tool === 'pry' || hit.tool === 'saw' || hit.tool === 'drill';
  const load = precise
    ? Infinity
    : (hit.power ?? (hit.tool === 'mallet' ? 4 : hit.tool === 'axe' ? 2 : 1)) * hit.stage;
  const out = new Set();
  if (p.study === 'speaker') speaker(batch, p, hit, load, out);
  else frame(batch, p, hit, load, out);
  return out;
}
