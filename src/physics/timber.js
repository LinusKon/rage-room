import * as T from 'three';
import { createRng } from '../util/rng.js';
import { refine, refinedGeometry } from '../render/refine.js';

const axes = ['x', 'y', 'z'];

export function furnitureBoard(p) {
  return (
    p.apartment &&
    p.kind === 'wood' &&
    ((p.profile === 'chair' && (p.role === 'back' || p.role === 'seat')) ||
      ((p.role === 'desk' || p.role === 'worktop') && Math.min(p.size.x, p.size.z) > 0.35))
  );
}

// Crush only the struck skin. The opposite face, UV seams and the supporting
// frame stay put. Keep the cut small enough to re-split the board later.
export function gouge(p, hit) {
  const source = p.mesh.geometry,
    { localPoint: at, localNormal: n } = hit;
  if (!at || !n || source.userData.rim || source.attributes.position.count > 5200) return;
  const chair = p.profile === 'chair',
    heavy = hit.tool === 'mallet';
  const along = new T.Vector3().setComponent(p.axis, 1).projectOnPlane(n);
  if (along.lengthSq() < 0.4) return;
  along.normalize();
  const across = new T.Vector3().crossVectors(n, along);
  const span = (chair ? 0.071 : 0.096) * (heavy ? 1.08 : 1 + 0.16 * (hit.stage - 1));
  const width = heavy ? 0.059 : 0.022 + 0.005 * hit.stage;
  const depth = Math.min(
    chair ? (heavy ? 0.009 : 0.0045) : heavy ? 0.014 : 0.0068,
    Math.min(p.size.x, p.size.y, p.size.z) * (heavy ? 0.44 : 0.195),
  );
  const delta = new T.Vector3();
  const patch = refine(source, 0.009, 1450, (a, b, squared) => {
    delta.addVectors(a, b).multiplyScalar(0.5).sub(at);
    const reach = 0.81 * Math.sqrt(squared);
    return (
      Math.abs(delta.dot(n)) < reach + 0.012 &&
      Math.abs(delta.dot(along)) < span + reach &&
      Math.abs(delta.dot(across)) < width + reach
    );
  });
  const g = refinedGeometry(source, patch);
  const pos = g.attributes.position,
    phase = hit.seed % 97;
  let changed = false;
  for (let i = 0; i < pos.count; i++) {
    delta.fromBufferAttribute(pos, i).sub(at);
    const h = delta.dot(n);
    if (h < -0.011 || h > 0.012) continue;
    const u = delta.dot(along) / span,
      v = delta.dot(across) / width;
    const fibre = 0.13 * Math.sin(phase + v * 17 + u * 1.8) + 0.08 * Math.sin(v * 32 - 2 * u);
    const crush = 1 - Math.abs(u) * (1 + fibre) - Math.abs(v + 0.067 * Math.sin(u * 5)) ** 1.45;
    if (crush <= 0) continue;
    const dent = depth * crush * (0.91 + fibre) * T.MathUtils.smoothstep(h, -0.011, -0.002);
    delta.fromBufferAttribute(pos, i).addScaledVector(n, -dent);
    pos.setXYZ(i, delta.x, delta.y, delta.z);
    changed = true;
  }
  if (!changed) return;
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

// A weakened cross-section follows the board, not the camera. Two distant
// blows on the same long span must not advance one another's damage.
export function timberContact(p, hit, history) {
  if (!p.apartment || p.loose || p.kind !== 'wood' || p.axis === 1) return;
  const floor = p.role === 'tile';
  // A raised tip can project past the original strike's wear radius.
  const lever = p.shards?.[hit.shard]?.mesh.geometry.userData.lever;
  if (lever) return lever;
  if (!floor && !((p.role === 'desk' || p.role === 'worktop') && Math.min(p.size.x, p.size.z) > 0.35)) return;
  const along = axes[p.axis],
    distance = Math.min(0.16, p.size[along] * 0.23);
  let best = distance,
    zone;
  for (const h of history) {
    if (h.piece !== p.index || !h.timber) continue;
    const d = floor
      ? Math.abs(h.timber.origin[along] - hit.localPoint[along])
      : h.timber.origin.distanceTo(hit.localPoint);
    if (d < best) {
      best = d;
      zone = h.timber;
    }
  }
  return zone ?? { origin: hit.localPoint.clone(), seed: hit.seed, index: hit.ordinal ?? history.length, floor };
}

export function boardCuts(p, hit, box, scale, point) {
  const mark = hit.timber;
  const rng = createRng((mark?.seed ?? hit.seed) + Math.imul(p.index, 7919));
  return timber(box, scale, mark?.origin ?? point, p.axis, rng, 0, mark?.floor ? 'floor' : 'top');
}

// Across the grain, bundles pull out to different lengths. Along it, a split
// follows a much longer, shallower runout. Both lips use the same break surface.
export function timber(box, scale, point, axis, rng, step, panel) {
  const floor = panel === 'floor';
  const span = box.getSize(new T.Vector3()),
    size = span.clone().multiply(scale);
  let [a, b, c] = axes.slice().sort((i, j) => size[j] - size[i]);
  // A freed strip can be longer across the grain than along it. Keep the
  // parent board's grain even after the strip has turned or broken again.
  if (b === axes[axis]) [a, b] = [b, a];
  const peel = !panel && size[b] > 0.063 && size[b] > 1.45 * size[c] && step % 3 === 0;
  if (peel) [a, b] = [b, a];
  const origin = point.clone().clamp(box.min, box.max);
  const margin = floor ? Math.min(span[a] * 0.21, 0.123 / scale[a]) : span[a] * (panel ? 0.13 : 0.105);
  origin[a] = T.MathUtils.clamp(point[a], box.min[a] + margin, box.max[a] - margin);
  origin[c] = (box.min[c] + box.max[c]) * 0.5;
  const n = new T.Vector3(),
    u = new T.Vector3();
  n[a] = 1;
  u[b] = 1;
  const v = new T.Vector3().crossVectors(n, u);
  const count = T.MathUtils.clamp(Math.ceil(size[b] / (peel ? 0.048 : 0.015)), 8, panel ? 50 : 24);
  const levels = new Float32Array(count - 1);
  for (let i = 1; i < count; i++) levels[i - 1] = box.min[b] + (span[b] * (i + 0.78 * (rng() - 0.5))) / count;
  const gap = floor ? Math.min(0.113, 0.089 * size[a]) : panel ? Math.min(0.057, 0.078 * size[a]) : 0;
  const fractureDepth = peel
    ? Math.min(0.012, 0.062 * size[a])
    : Math.min(0.075, 0.126 * size[a], 0.92 * size[b]);
  const drift =
    (rng() < 0.5 ? -1 : 1) *
    (panel
      ? Math.min(0.021, 0.033 * size[a])
      : peel
        ? 0.21 * Math.min(size[a], size[b])
        : Math.min(0.16 * size[a], 0.48 * size[b]));
  function cut(side) {
    // At a board end shorten just that lip. Don't move the whole break
    // a quarter of a plank away from a strike on the last few centimetres.
    const edge = side < 0 ? origin[a] - box.min[a] : box.max[a] - origin[a];
    const width = floor ? Math.min(gap, edge * scale[a] * 0.34) : gap;
    const depth = panel ? width * 0.88 : fractureDepth;
    const center = origin.clone();
    center[a] += (side * width) / scale[a];
    const shear = (rng() < 0.5 ? -1 : 1) * Math.min(0.42 * size[c], panel ? 0.014 : 0.13 * size[a]);
    const tips = new Float64Array(count + 1);
    let next = Math.floor(rng() * 3),
      sign = rng() < 0.5 ? -1 : 1;
    for (let i = 0; i <= count; i++) {
      const t = (i === 0 ? box.min[b] : i === count ? box.max[b] : levels[i - 1]) - origin[b];
      const near = 1 / (1 + Math.abs(t) * scale[b] * 5);
      let pull = (rng() - 0.5) * 0.44;
      if (i === next) {
        pull = sign * (0.62 + 0.38 * rng());
        sign = -sign;
        next += 1 + Math.floor(rng() * 3);
      }
      // The crushed zone opens near contact; long fibres bridge it farther out.
      tips[i] = panel
        ? side *
          (width * (0.37 * near - 0.22) + depth * (0.76 + 0.24 * near) * (pull < 0 ? 0.52 * pull : pull))
        : depth * (0.64 + 0.36 * near) * pull;
    }
    function offset(s, t, warped) {
      const through = t / span[c],
        x = s + origin[b];
      let h = (drift * s) / span[b] + shear * through;
      if (warped) {
        // Stations jitter by less than half a cell, so the nearest regular
        // interval is at most one slot away from the real one.
        let i = T.MathUtils.clamp(Math.floor(((x - box.min[b]) * count) / span[b]), 0, count - 1);
        if (i > 0 && x < levels[i - 1]) i--;
        else if (i < count - 1 && x > levels[i]) i++;
        const lo = i ? levels[i - 1] : box.min[b],
          hi = i < count - 1 ? levels[i] : box.max[b];
        h += T.MathUtils.lerp(tips[i], tips[i + 1], (x - lo) / (hi - lo)) * (1 + 0.34 * through);
      }
      return h / scale[a];
    }
    return { origin: center, n, u, v, warp: 1, offset, levels, axis: axes.indexOf(b) };
  }
  if (!panel) return cut(0);
  // Release the short end first so the other cut still lands in the larger piece.
  const side = origin[a] < (box.min[a] + box.max[a]) * 0.5 ? -1 : 1;
  return [cut(side), cut(-side)];
}

// Keep the two sides of each bundle connected through the thickness. A single
// ear clip over the entire rim could flatten all the ridges between top and bottom.
export function timberPanels(loop, stations, out) {
  let lo = Infinity,
    hi = -Infinity;
  for (const p of loop) {
    lo = Math.min(lo, p.x);
    hi = Math.max(hi, p.x);
  }
  const middle = (lo + hi) * 0.5;
  let x = lo;
  for (const p of loop) if (Math.abs(p.x - middle) < Math.abs(x - middle) && stations.has(p.x)) x = p.x;
  if (x > lo && x < hi) {
    let a = -1,
      b = -1;
    for (let i = 0; i < loop.length; i++) {
      const p = loop[i],
        q = loop[(i + 1) % loop.length];
      if ((p.x - x) * (q.x - x) < 0) break;
      if (p.x === x) {
        if (a < 0) a = i;
        else if (b < 0) b = i;
        else break;
      }
      if (i === loop.length - 1 && b > a + 1 && b - a < loop.length - 1) {
        timberPanels(loop.slice(a, b + 1), stations, out);
        timberPanels(loop.slice(b).concat(loop.slice(0, a + 1)), stations, out);
        return;
      }
    }
  }
  out.push({ loop, holes: [] });
}
