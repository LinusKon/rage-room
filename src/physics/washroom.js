// Repeated roles in these upright stacks name both the foot and the top.
// Resolve them in the packed pose, before a bottle tips or its head comes off.
function stack(batch, role, base) {
  let lower, upper;
  for (const p of batch)
    if (p.role === role) {
      if (!lower || p.center.y < lower.center.y) {
        upper = lower;
        lower = p;
      } else upper = p;
    }
  if (!lower) return;
  if (base) base.contents.push(lower);
  if (upper) lower.contents.push(upper);
  return upper ?? lower;
}

export function fastenWashroom(batch) {
  switch (batch[0].study) {
    case 'toothbrush': {
      const head = stack(batch, 'toothbrush');
      if (head) for (const p of batch) if (p.role === 'bristles') head.contents.push(p);
      break;
    }
    case 'brush': {
      const shaft = batch.find((p) => p.role === 'brushHandle');
      if (shaft)
        for (const p of batch)
          if (p.role === 'scrubber' || p.role === 'brushLid' || p.role === 'grip') shaft.contents.push(p);
      break;
    }
    case 'shower-tray': {
      const insert = stack(
        batch,
        'drain',
        batch.find((p) => p.role === 'showerPan'),
      );
      const grate = batch.find((p) => p.role === 'grate');
      if (insert && grate) insert.contents.push(grate);
      break;
    }
    case 'tap': // Kitchen mixer shares the object, not the rolled steel rim.
    case 'sink': {
      const waste = batch.find((p) => p.study === 'sink' && p.role === 'waste');
      if (!waste) break;
      for (const p of batch) {
        if (p.role === 'basin') p.contents.push(waste);
        if (p.role === 'strainer' || p.role === 'drain') waste.contents.push(p);
      }
      break;
    }
    case 'shampoo':
    case 'dispenser':
    case undefined:
      // The ordinary cap mount already connects the collar to the bottle.
      stack(
        batch,
        'pump',
        batch.find((p) => p.role === 'cap' || p.role === 'dispenser'),
      );
  }
}

function detach(p, hit, effect, scatter = 0) {
  hit.effect = effect;
  hit.scatter = scatter;
  const out = new Set();
  out.add(p);
  return out;
}

function yields(p, hit, strength) {
  const power = hit.power ?? (hit.tool === 'mallet' ? 4 : hit.tool === 'axe' ? 2 : 1);
  return p.free || hit.landing || power * hit.stage >= strength;
}

function strain(p, hit, strength, held, broken, scatter = 0) {
  if (yields(p, hit, strength)) return detach(p, hit, broken, scatter);
  hit.effect = held;
  hit.scatter = scatter;
  return new Set();
}

// Only the root of a failure is selected here. The joint cascade follows
// surviving mounts; the ceramic holders and their passengers stay separate.
export function washroomRelease(batch, p, hit) {
  if (p.loose || hit.plumbing) return;
  const { role } = p;
  switch (p.study) {
    case 'toothbrush':
      if (role === 'bristles') return detach(p, hit, 'Bristles stripped');
      if (role === 'toothbrush') {
        if (p.contents.some((q) => q.role === 'bristles')) return detach(p, hit, 'Brush head snapped off', 1);
        return strain(p, hit, 2, 'Handle flexed', 'Toothbrush knocked loose');
      }
      break;
    case 'brush':
      if (role === 'grip') return detach(p, hit, 'Grip pulled free');
      if (role === 'scrubber') return strain(p, hit, 2, 'Brush compressed', 'Scrubber torn off');
      if (role === 'brushLid') return strain(p, hit, 2, 'Lid dented', 'Lid knocked loose', 1);
      if (role === 'brushHandle') return strain(p, hit, 3, 'Shaft bent', 'Brush shaft torn free', 1);
      break;
    case 'shampoo':
    case 'dispenser':
      if (role === 'pump') {
        if (p.contents.some((q) => q.role === 'pump'))
          return strain(p, hit, 2, 'Pump jammed', 'Pump stem snapped', 1);
        return detach(p, hit, 'Pump nozzle snapped off');
      }
      if (role === 'cap') return detach(p, hit, 'Cap knocked off');
      if (role === 'toiletry' || role === 'dispenser')
        return strain(p, hit, 2, 'Bottle squeezed', 'Bottle split open');
      break;
    case 'cosmetics':
      if (role === 'cap') return detach(p, hit, 'Lid knocked off');
      if (role === 'cosmetics') {
        // A glancing blow pops the wide push-fit lid before cracking the
        // pot. Only the loose body spends the liquid solver's cream supply.
        const lid = batch.find((q) => q.role === 'cap' && !q.loose);
        if (lid && !yields(p, hit, 2)) return detach(lid, hit, 'Cream lid popped off');
        return detach(p, hit, 'Cream pot split open', 1);
      }
      break;
    case 'toothpaste':
      // The cap already lies on the counter as an independent prop.
      if (role === 'tubeCap') return detach(p, hit, 'Cap knocked away');
      if (role === 'pasteTube') return strain(p, hit, 2, 'Tube flattened', 'Tube burst');
      break;
    case 'sink':
      if (role === 'strainer') return detach(p, hit, 'Strainer popped out');
      if (role === 'drain') return strain(p, hit, 2, 'Seal compressed', 'Seal torn out');
      if (role === 'waste') return strain(p, hit, 2, 'Drain flange loosened', 'Drain pulled free', 1);
      if (role === 'basin')
        return strain(p, hit, 3, hit.stage === 1 ? 'Steel dented' : 'Rim buckled', 'Sink torn out', 1);
      break;
    case 'shower-tray':
      if (role === 'grate') return detach(p, hit, 'Grate knocked loose');
      if (role === 'drain')
        return p.contents.some((q) => q.role === 'drain')
          ? strain(p, hit, 3, 'Drain flange bent', 'Drain pulled free', 1)
          : strain(p, hit, 2, 'Insert loosened', 'Drain insert dislodged', 1);
  }
}
