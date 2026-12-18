import { Box3, Vector3, MathUtils } from 'three';

// All anchors use the authored pose. A moving handle can be nearer another
// drawer, and a tilted plank no longer intersects its original sockets.
function bind(p) {
  return { p, center: p.center.clone(), box: p.box.clone(), fit: p.fit.clone(), toRoom: p.toRoom?.clone() };
}
function loads(decks) {
  const objects = new Map();
  for (const deck of decks)
    for (const p of deck.contents) {
      if (p.id !== deck.id && !p.drape && !objects.has(p.id)) objects.set(p.id, p);
    }
  return [...objects.values()];
}
function bounds(parts) {
  const box = new Box3();
  for (const p of parts) box.union(p.box);
  return box;
}

// The dresser uses five real boards per drawer rather than a hollow tray.
// Its upper two drawers share a height and one already protrudes. Find the
// floor meeting this front and only the three walls seated on that floor.
function drawerBoards(batch, front, axis, sign) {
  const across = axis === 'x' ? 'z' : 'x';
  const floor = batch.find(
    (p) =>
      p.role === 'board' &&
      p.size.y < 0.025 &&
      Math.abs(p.center[across] - front.center[across]) < 0.01 &&
      p.center.y < front.center.y &&
      p.center.y > front.box.min.y &&
      Math.abs((p.center[axis] - front.center[axis]) * sign + 0.5 * p.size[axis]) < 0.025,
  );
  if (!floor) return [];
  const seat = floor.box.clone().expandByScalar(0.009);
  return [
    floor,
    ...batch.filter(
      (p) =>
        p.role === 'board' &&
        p !== floor &&
        p !== front &&
        p.size.y < front.size.y &&
        p.center.y > floor.center.y &&
        p.box.intersectsBox(seat),
    ),
  ];
}

export function leaf(batch, front) {
  const { role } = front,
    cold = role === 'fridgeDoor' || role === 'freezer',
    hatch = role === 'ovenDoor';
  const dresser = role === 'board' && front.study === 'dresser';
  const rail = role === 'drawer' || role === 'crisper' || dresser;
  if (!cold && !hatch && !rail && role !== 'door' && role !== 'cupboard') return;
  const grip = front.contents.find(
    (p) => p.front === front && ['pull', 'knob', 'drawerGrip', 'handle'].includes(p.role),
  );
  const tray = front.contents.find((p) => p.role === 'drawerBox');
  if (role === 'drawer' ? !tray : !grip) return;
  const axis = front.size.x < front.size.z ? 'x' : 'z',
    across = axis === 'x' ? 'z' : 'x';
  const sign = tray
    ? Math.sign(front.center[axis] - tray.center[axis])
    : Math.sign(grip.center[axis] - front.center[axis]);
  const face = new Vector3();
  face[axis] = sign;
  const pins = cold ? front.contents.filter((p) => p.role === 'hinge') : [];
  if (cold && !pins.length) return;
  const parts = cold
    ? batch.filter((p) => p.bay === front.bay && p.role !== 'hinge')
    : [front, ...front.contents.filter((p) => p.id === front.id && p.role !== 'gasket')];
  if (dresser) parts.push(...drawerBoards(batch, front, axis, sign));
  const m = {
    driver: front,
    members: parts.map(bind),
    axis,
    face,
    sign,
    rail,
    hatch,
    cold,
    grip,
    pins,
    loads: loads([tray ?? front]),
    bounds: bounds(parts),
  };
  if (rail) {
    const depth = tray?.size[axis] ?? (dresser ? m.bounds.getSize(new Vector3())[axis] : front.size[axis]);
    const back = dresser && batch.find((p) => p.role === 'back');
    const extension = back ? Math.max(0, Math.abs(back.center[axis] - front.center[axis]) - depth) : 0;
    m.limit = m.travel = 0.91 * depth - extension;
    if (dresser)
      m.runner = batch.find(
        (p) =>
          (p.role === 'rail' || p.role === 'base') &&
          p.size.y < 0.05 &&
          Math.abs(front.box.min.y - p.box.max.y) < 0.02 &&
          p.box.min[across] < front.center[across] &&
          p.box.max[across] > front.center[across],
      );
    return m;
  }
  m.pivot = front.center.clone();
  const radial = new Vector3();
  if (hatch) {
    m.pivot.y = front.box.min.y;
    radial.y = 1;
    m.width = front.size.y;
  } else {
    if (cold) m.pivot.copy(pins[0].center);
    else {
      const direction = Math.sign(grip.center[across] - front.center[across]) || 1;
      m.pivot[across] -= 0.5 * direction * front.size[across];
      // Only the stile at the hinge bears this door. An inner console
      // divider holds its shelf, never a leaf hinged to the outer case.
      m.stile = batch.find(
        (p) =>
          ['upright', 'side', 'gable', 'blank'].includes(p.role) && p.box.distanceToPoint(m.pivot) < 0.035,
      );
    }
    radial[across] = Math.sign(front.center[across] - m.pivot[across]);
    m.width = front.size[across];
  }
  m.radial = radial;
  m.spin = radial.clone().cross(face);
  if (cold) {
    m.seals = [];
    m.fullSeal = 0;
    m.sockets = [];
    for (const { p, center } of m.members) {
      if (p.role === 'seal') {
        const load = Math.max(p.size.x, p.size.y, p.size.z) * Math.abs(center[across] - m.pivot[across]);
        m.fullSeal += load;
        m.seals.push({ p, load });
      }
      if (p.role === 'pullSocket') {
        const pivot = center.clone().addScaledVector(face, p.size[axis] * 0.5);
        const above = center.y > grip.center.y;
        const bendAxis = new Vector3(0, above ? -1 : 1, 0).cross(
          radial.clone().multiplyScalar(-0.8660254).addScaledVector(face, 0.5),
        );
        m.sockets.push({ p, pivot, bendAxis, rest: above ? 0.21 : 0.33 });
      }
    }
  }
  return m;
}

// A slatted rack has several planks on one transverse rail and several
// tiers on the same end. Test the rail against the underside of THIS tier.
export function tiers(batch) {
  const groups = [],
    result = [];
  for (const p of batch) {
    if (!['board', 'linenShelf', 'breakfast', 'caddy', 'slat'].includes(p.role)) continue;
    const tier = groups.find((group) => Math.abs(group[0].box.min.y - p.box.min.y) < 0.01);
    if (tier) tier.push(p);
    else groups.push([p]);
  }
  for (const boards of groups) {
    const board = boards[0],
      native = !!board.study,
      axis = board.size.x > board.size.z ? 'x' : 'z';
    const surface = bounds(boards),
      center = surface.getCenter(new Vector3()),
      span = surface.max[axis] - surface.min[axis];
    const seat = surface.clone().expandByScalar(0.03),
      brackets = [[], []];
    for (const p of batch) {
      if (!['rail', 'bracket', 'flange', 'fixture', 'upright'].includes(p.role)) continue;
      if (
        native &&
        (p.role === 'fixture' ||
          p.size[axis] > 0.25 * span ||
          Math.abs(p.center[axis] - center[axis]) < 0.25 * span)
      )
        continue;
      if (
        native &&
        !p.box.intersectsBox(seat) &&
        board.study !== 'wall-shelf' &&
        board.study !== 'breakfast-bar'
      )
        continue;
      brackets[Number(p.center[axis] > center[axis])].push(p);
    }
    if (brackets.some((side) => !side.length)) continue;
    const pivots = brackets.map((side) => {
      const pivot = surface.getCenter(new Vector3());
      pivot[axis] = MathUtils.clamp(
        bounds(side).getCenter(new Vector3())[axis],
        surface.min[axis],
        surface.max[axis],
      );
      pivot.y = surface.min.y;
      return pivot;
    });
    const frame = board.study === 'shoe-rack' || board.study === 'console' || board.study === 'vanity';
    const limit = !native
      ? 0.61
      : frame
        ? Math.PI / 2
        : (board.role === 'breakfast' ? 0.72 : 0.52) * (board.motion?.spread ?? 1);
    const parts =
      board.role === 'caddy' ? [...boards, ...board.contents.filter((p) => p.role === 'guard')] : boards;
    result.push({
      driver: board,
      members: parts.map(bind),
      boards,
      loads: loads(boards),
      surface,
      axis,
      brackets,
      pivots,
      limit,
    });
  }
  return result;
}

// Follow positive fixings, never a generic count of missing parts. Furniture
// on a ledge is deliberately left to mobility's current contact test.
export function unsupported(batch, p, out) {
  const { role, study } = p;
  const held = (q) => !q.loose && !out.has(q);
  const drop = (q) => {
    if (q && held(q) && !q.drape) out.add(q);
  };
  if (study === 'fridge') {
    if (role === 'cooler')
      for (const q of batch) if (q.role !== 'compressor' && q.role !== 'compressorMotor') drop(q);
    if (role === 'shelfRail')
      for (const q of batch) if (q.role === 'glassShelf' && Math.abs(q.center.y - p.center.y) < 0.02) drop(q);
    if (role === 'hinge' && !batch.some((q) => q.role === 'hinge' && q.bay === p.bay && held(q)))
      drop(p.front);
    if (role === 'pullSocket' && !batch.some((q) => q.role === 'pullSocket' && q.bay === p.bay && held(q)))
      drop(batch.find((q) => q.role === 'pull' && q.bay === p.bay));
  } else if (study === 'magnet') {
    for (const q of batch) drop(q);
  } else if (study === 'towel-rail' && role === 'standoff') {
    if (!batch.some((q) => q.role === 'standoff' && held(q))) drop(batch.find((q) => q.role === 'towelRail'));
  } else if (study === 'shower-rail' && role === 'stem') {
    const stems = batch.filter((q) => q.role === 'stem' && held(q));
    if (!stems.length) drop(batch.find((q) => q.role === 'riser'));
    if (!stems.some((q) => Math.abs(q.center.y - p.center.y) < 0.04))
      drop(batch.find((q) => q.role === 'thermostat' && Math.abs(q.center.y - p.center.y) < 0.04));
  } else if (role === 'gable' || (role === 'side' && study === 'vanity')) {
    if (!batch.some((q) => q.role === role && held(q)))
      for (const q of batch)
        if (
          q.role !== 'plinth' &&
          q.role !== 'liner' &&
          q.role !== 'back' &&
          q.role !== 'leg' &&
          q.role !== 'ferrule' &&
          q.role !== 'rail' &&
          q.role !== 'slat'
        )
          drop(q);
  } else if (role === 'rail' && study === 'shoe-rack') {
    // Screws pass through the post into the end grain of the cross rail.
    // Side stringers run right up to the posts, unlike the ends of the rack.
    if (p.size.z > p.size.x) return;
    const seat = p.box.clone();
    seat.min.x -= 0.04;
    seat.max.x += 0.04;
    for (const q of batch) if (q.role === 'fixture' && seat.intersectsBox(q.box)) drop(q);
  } else if (role === 'leg' && ['shoe-rack', 'vanity', 'dresser'].includes(study)) {
    const legs = batch.filter((q) => q.role === 'leg' && held(q));
    const near = p.box.clone().expandByScalar(0.012),
      seat = new Box3();
    for (const q of batch) {
      if (q.role === 'fixture' && near.intersectsBox(q.box)) drop(q);
      if (
        q.role === 'rail' &&
        seat.copy(q.box).expandByScalar(0.03).intersectsBox(p.box) &&
        !legs.some((leg) => seat.intersectsBox(leg.box))
      )
        drop(q);
      if (legs.length < 2 && q.role !== 'leg' && q.role !== 'ferrule') drop(q);
    }
  }
}
