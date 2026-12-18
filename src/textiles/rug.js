import * as T from 'three';
import { createRng } from '../util/rng.js';
import { refine, refinedGeometry } from '../render/refine.js';

// The kilim has a four-centimetre grid, two registered skins and a bound
// perimeter. Split only the struck neighbourhood, always in its original
// plane: repeated blows must find exactly the same threads after a rebound.
function finer(g, stock, origin, budget, cos = 1, sin = 0) {
  const rest = {
    attributes: { ...g.attributes, position: g.attributes.fibreRest },
    index: stock,
    groups: [],
  };
  const change = refine(rest, 0.012, budget, (a, b) => {
    const x = a.x + b.x - 2 * origin.x,
      z = a.z + b.z - 2 * origin.z;
    return Math.abs(cos * x + sin * z) < 0.48 && Math.abs(cos * z - sin * x) < 0.26;
  });
  if (!change.parents.length && g.attributes.position !== g.attributes.fibreRest) return;
  const result = refinedGeometry(rest, change);
  result.attributes.position.setUsage(T.DynamicDrawUsage);
  return result;
}

// Both the dark cut binding and pale loops use real roots on the moving
// surface. Batch them together; neither intercepts a ray aimed at the oak.
function binding(g, stock, cut, tufts, floor, terry) {
  const { position, fibreRest: rest, normal } = g.attributes;
  const xyz = [],
    colors = [],
    indices = [],
    roots = [],
    offsets = [],
    curls = [],
    snaps = [];
  const color = new T.Color();
  function vertex(root, x, y, z) {
    roots.push(root);
    offsets.push(y);
    xyz.push(rest.getX(root) + x, 0, rest.getZ(root) + z);
    colors.push(color.r, color.g, color.b);
  }
  function strip(i) {
    indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  }
  let write = 0;
  for (let i = 0; i < stock.count; i += 3) {
    const a = stock.getX(i),
      b = stock.getX(i + 1),
      c = stock.getX(i + 2);
    const loss = cut[a] + cut[b] + cut[c];
    if (!loss) {
      g.index.array[write++] = a;
      g.index.array[write++] = b;
      g.index.array[write++] = c;
    } else if (loss === 1) {
      const u = cut[a] ? b : cut[b] ? c : a,
        v = cut[a] ? c : cut[b] ? a : b;
      if (normal.getY(u) <= 0 || normal.getY(v) <= 0) continue;
      color.setHex(terry ? 0xb39f87 : 0x674437);
      strip(roots.length);
      vertex(u, 0, 0, 0);
      vertex(u, 0, floor - rest.getY(u), 0);
      vertex(v, 0, 0, 0);
      vertex(v, 0, floor - rest.getY(v), 0);
    }
  }
  g.setDrawRange(0, write);
  g.index.needsUpdate = true;
  for (const { seed, open, samples, hem, patch } of tufts) {
    const rng = createRng(seed),
      stride = Math.max(1, Math.ceil(samples.length / (open ? 88 : 38)));
    if (hem?.length > 1) {
      // Separate short lengths of the cotton binding, each anchored to its
      // last surviving stitch. Roll over the actual edge, not across the field.
      for (const { i, axis, sign } of hem) {
        if (cut[i]) continue;
        color.setHex(0xe8d5b3).multiplyScalar(0.73 + 0.25 * rng());
        const start = roots.length,
          dir = rng() < 0.5 ? -1 : 1;
        curls.push({ start, axis, sign, dir, patch, delay: 0.04 + 0.22 * rng() });
        for (let n = 0; n <= 10; n++) {
          if (n < 10) strip(roots.length);
          vertex(i, 0, 0, 0);
          vertex(i, 0, 0, 0);
        }
      }
    }
    const { cos, sin } = patch,
      saw = patch.cut?.tool === 'saw';
    for (let j = 0; j < samples.length; j += stride) {
      const { i, side } = samples[j];
      if (cut[i]) continue;
      const width = 0.00055 + 0.00135 * rng(),
        length = (open ? 0.014 : 0.006) + rng() * (open ? 0.031 : 0.016);
      const curl = (rng() - 0.5) * 0.019,
        arc = 0.006 + 0.012 * rng(),
        tip = open ? (rng() - 0.5) * 0.015 : 0.002 * rng();
      if (saw) snaps.push({ start: roots.length, patch, phase: rng() * 6.28 });
      color.setHex(terry ? 0xf2e4ca : rng() < 0.31 ? 0xa56f44 : 0xe7d2ac).multiplyScalar(0.54 + 0.62 * rng());
      for (let k = 0; k <= 4; k++) {
        const t = k / 4,
          x = curl * t + 0.002 * Math.sin(t * 6),
          r = width * (1 - 0.75 * t);
        const y = arc * 4 * t * (1 - t) + tip * t,
          z = -side * length * t * (saw ? 0.57 : 1);
        if (k < 4) strip(roots.length);
        vertex(i, cos * (x - r) - sin * z, y, sin * (x - r) + cos * z);
        vertex(i, cos * (x + r) - sin * z, y + r * 0.42, sin * (x + r) + cos * z);
      }
    }
  }
  const geo = new T.BufferGeometry(),
    attr = new T.Float32BufferAttribute(xyz, 3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position', attr);
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  const mesh = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      flatShading: true,
      roughness: 0.97,
    }),
  );
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  function draw(now) {
    for (let i = 0; i < roots.length; i++)
      attr.setY(i, Math.max(floor, position.getY(roots[i]) + offsets[i]));
    for (const { start, patch, phase } of snaps) {
      const age = now - (patch.time ?? -Infinity);
      if (age > 0.65) continue;
      const kick = 0.042 * Math.exp(-8 * age) * Math.sin(61 * age + phase);
      for (let m = 2; m < 10; m++) {
        const i = start + m;
        attr.setY(i, Math.max(floor, attr.getY(i) + kick * (m >> 1) * 0.25));
      }
    }
    for (const { start, axis, sign, dir, patch, delay } of curls) {
      const age = now - (patch.time ?? -Infinity),
        curl = T.MathUtils.smoothstep(age - delay, 0, 0.32);
      const root = roots[start];
      for (let j = 0; j <= 10; j++) {
        const t = j / 10,
          a = t * 4.8;
        const along = dir * ((1 - curl) * t * 0.058 + curl * Math.sin(a) * 0.012);
        for (let k = 0; k < 2; k++) {
          const i = start + 2 * j + k;
          attr.setComponent(i, axis, position.getComponent(root, axis) + sign * (k - 0.6) * 0.009);
          attr.setComponent(i, 2 - axis, position.getComponent(root, 2 - axis) + along);
          attr.setY(i, position.getY(root) + 0.001 + k * 0.001 + curl * (1 - Math.cos(a)) * 0.013);
        }
      }
    }
    attr.needsUpdate = true;
  }
  return {
    mesh,
    draw,
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      mesh.material.dispose();
    },
  };
}

export function createRug(p) {
  const source = p.mesh.geometry,
    patches = new Map();
  const terry = p.role === 'bathMat',
    floor = source.boundingBox.min.y;
  let stock = source.index,
    trim,
    dirty = false,
    settled,
    pinch;
  const waves = [];
  let lastTime = 0,
    rewind;
  const { kick = 1, lift = 1, spread = 1, tail = 1 } = p.motion ?? {};
  function apply(patch, time) {
    const { index, origin, stage, feed } = patch;
    const span = feed ? Math.hypot(feed.x, feed.z) : 0;
    patch.cos = span > 0.1 ? feed.x / span : 1;
    patch.sin = span > 0.1 ? feed.z / span : 0;
    if (!patches.has(index)) {
      const g = p.mesh.geometry,
        budget = 24000 + source.attributes.position.count - g.attributes.position.count;
      const fine = budget > 0 && finer(g, stock, origin, budget, patch.cos, patch.sin);
      if (fine) {
        if (g !== source) g.dispose();
        p.mesh.geometry = fine;
        stock = fine.index.clone();
      }
    }
    patch.time = time;
    patches.set(index, patch);
    dirty = true;
    if (time !== undefined)
      waves.push({
        origin,
        time,
        stage,
        index,
        strength: patch.cut?.kick ?? 1,
        saw: patch.cut?.tool === 'saw',
      });
  }
  function shape() {
    const g = p.mesh.geometry,
      { fibreRest: rest, normal } = g.attributes;
    const cut = new Uint8Array(rest.count),
      tufts = [];
    settled = new Float32Array(rest.count);
    for (const [index, patch] of patches) {
      const { origin, stage, cut: tear, cos, sin } = patch,
        open = !!tear || stage >= 2,
        samples = [],
        hem = [];
      const { min, max } = source.boundingBox;
      const length = tear?.length ?? 0.08 + 0.035 * (stage - 1),
        width = tear?.width ?? 0.032 + 0.022 * (stage - 1);
      for (let i = 0; i < rest.count; i++) {
        const dx = rest.getX(i) - origin.x,
          dz = rest.getZ(i) - origin.z;
        const x = dx * cos + dz * sin,
          z = dz * cos - dx * sin;
        if (Math.abs(x) > length * 2 || Math.abs(z) > width * 2 + (tear?.tool === 'pry' ? 0.07 : 0.01))
          continue;
        const slit = tear
          ? z - tear.axis(x)
          : z - 0.0072 * Math.sin(48 * x) - 0.0029 * Math.sin(170 * x + 30 * z);
        const r = Math.sqrt(tear ? tear.distanceSq(z, x) : (x / length) ** 2 + (slit / width) ** 2);
        const edge = tear ? r : r + 0.068 * Math.sin(228 * x + 370 * z);
        if (open && edge < 0.93) {
          cut[i] = 1;
          continue;
        }
        const ridge = Math.exp(-(((r - 1.04) / (open ? 0.39 : 0.5)) ** 2));
        const rib = Math.sin(124 * x + 49 * z) + 0.52 * Math.sin(63 * x - 117 * z);
        // Cotton gathers in a longer, softer fold than the bound kilim.
        const crease =
          terry && !tear
            ? 0.028 * Math.exp(-((slit + 0.036 + 0.012 * Math.sin(24 * x)) ** 2 / 0.00055 + 22 * x * x))
            : 0;
        const lift = tear
          ? ridge * (tear.tool === 'pry' && slit > 0 ? 0.068 : (0.031 + 0.006 * rib) * tear.kick)
          : terry && !open
            ? crease + ridge * (0.009 + 0.002 * rib)
            : ridge * ((open ? 0.036 : 0.024) + 0.0072 * rib) + crease;
        settled[i] = Math.max(settled[i], terry && p.study ? Math.min(0.034, lift) : lift);
        if (!terry && open && normal.getY(i) > 0.35 && edge < 1.53) {
          for (const axis of [0, 2]) {
            const a = rest.getComponent(i, axis);
            const sign = a < min.getComponent(axis) + 0.011 ? -1 : a > max.getComponent(axis) - 0.011 ? 1 : 0;
            if (
              sign &&
              !hem.some(
                (q) =>
                  q.axis === axis &&
                  Math.abs(rest.getComponent(q.i, 2 - axis) - rest.getComponent(i, 2 - axis)) < 0.041,
              )
            )
              hem.push({ i, axis, sign });
          }
        }
        if (normal.getY(i) > 0 && edge < (open ? 1.22 : 0.97))
          samples.push({ i, side: Math.sign(slit) || 1 });
      }
      tufts.push({ seed: p.index * 911 + index * 89 + stage, open, samples, hem, patch });
    }
    trim?.dispose();
    trim = binding(g, stock, cut, tufts, floor, terry);
    p.mesh.add(trim.mesh);
    dirty = false;
  }
  function draw(now) {
    if (rewind) {
      for (const wave of rewind) {
        const time = now - wave.age;
        waves.push({ ...wave, time });
        patches.get(wave.index).time = time;
      }
      rewind = null;
    }
    lastTime = now;
    if (dirty) shape();
    const g = p.mesh.geometry,
      { position, fibreRest: rest } = g.attributes;
    for (let i = 0; i < rest.count; i++) position.setY(i, rest.getY(i) + (settled?.[i] ?? 0));
    for (let w = waves.length - 1; w >= 0; w--) {
      const { time, origin, stage, strength, saw } = waves[w],
        age = now - time;
      if (age >= tail) {
        waves.splice(w, 1);
        continue;
      }
      for (let i = 0; i < rest.count; i++) {
        const d2 = (rest.getX(i) - origin.x) ** 2 + (rest.getZ(i) - origin.z) ** 2;
        if (d2 > (0.31 * spread) ** 2) continue;
        const t = age + (saw ? 0.023 : 0.052) - Math.sqrt(d2) / (saw ? 2.7 : 1.51);
        if (t < 0) continue;
        const wave =
          ((saw ? 0.047 : 0.021) + 0.003 * stage) *
          strength *
          kick *
          lift *
          (1 - d2 / (0.31 * spread) ** 2) ** 2 *
          Math.exp((-(saw ? 9 : 6) * t) / tail) *
          Math.sin((saw ? 57 : 26) * t);
        const y = Math.max(rest.getY(i), position.getY(i) + wave);
        position.setY(
          i,
          terry && p.study ? Math.min(y, floor + 0.054) : saw ? Math.min(y, rest.getY(i) + 0.104) : y,
        );
      }
    }
    if (pinch) {
      const { origin, lift } = pinch;
      for (let i = 0; i < rest.count; i++) {
        const d2 = (rest.getX(i) - origin.x) ** 2 + (rest.getZ(i) - origin.z) ** 2;
        if (d2 < 0.34 ** 2) position.setY(i, position.getY(i) + lift * (1 - d2 / 0.34 ** 2) ** 3);
      }
    }
    position.needsUpdate = true;
    g.computeBoundingBox();
    g.boundingBox.getBoundingSphere((g.boundingSphere ??= new T.Sphere()));
    trim?.draw(now);
    return waves.length > 0;
  }
  function gather(grip) {
    // A pinch without a prior strike still needs an independent position buffer.
    if (p.mesh.geometry === source) {
      const g = finer(source, stock, grip.origin, 24000);
      p.mesh.geometry = g;
      stock = g.index.clone();
    }
    pinch = grip;
  }
  function clear() {
    patches.clear();
    waves.length = 0;
    dirty = false;
    rewind = settled = pinch = undefined;
    trim?.dispose();
    trim = undefined;
    if (p.mesh.geometry !== source) p.mesh.geometry.dispose();
    p.mesh.geometry = source;
    stock = source.index;
  }
  return {
    apply,
    draw,
    clear,
    gather,
    snapshot() {
      if (waves.length) return waves.map((w) => ({ ...w, age: lastTime - w.time }));
    },
    restore(saved) {
      rewind = saved;
    },
  };
}
