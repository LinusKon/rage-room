import * as T from 'three';
import { makePool } from '../materials/wet.js';

const dt = 1 / 60;
const ledges = new Set(['desk', 'worktop', 'counter', 'breakfast', 'shelf']);
const plumbing = new Set(['mixer', 'spout', 'aerator', 'valve', 'tap', 'lever']);
const up = new T.Vector3(0, 1, 0);
const wetColor = new T.Color(0.51, 0.63, 0.65),
  coffeeColor = new T.Color(0.095, 0.021, 0.003);
const shower = new Set([
  'thermostat',
  'riser',
  'rainHead',
  'nozzles',
  'coupling',
  'hose',
  'handShower',
  'sprayer',
]);
const juice = { color: new T.Color(0xf68d11), ml: 41, flow: 0.74 };
const gel = { color: new T.Color(0xa6d6cc), ml: 73, flow: 0.28 };
const cream = { color: new T.Color(0xffebca), ml: 22, flow: 0.08 };
const oil = { color: new T.Color(0xc69538), ml: 49, flow: 0.6 };
const refills = {
  citrus: juice,
  orange: juice,
  dispenser: gel,
  toiletry: gel,
  cosmetics: cream,
  pasteTube: cream,
};
function vessel(p, batch, byId) {
  const coffee =
    p.role === 'mug' || (p.role === 'tumbler' && byId.get(p.parent)?.some((q) => q.role === 'saucer'));
  const sealed = p.role === 'bottle' && batch.some((q) => q.role === 'cap');
  if (!coffee && !sealed && p.role !== 'vase' && p.study !== 'tumbler') return;
  // Find the lip, not the centre of a bounding box that includes the handle.
  const a = p.mesh.geometry.attributes.position,
    rim = new T.Box3(),
    v = new T.Vector3();
  for (let i = 0; i < a.count; i++)
    if (a.getY(i) > p.box.max.y - 0.002) rim.expandByPoint(v.fromBufferAttribute(a, i));
  const mouth = rim.getCenter(v),
    radius = 0.451 * Math.min(rim.max.x - rim.min.x, rim.max.z - rim.min.z);
  const capacity = sealed
    ? 435
    : p.role === 'vase'
      ? 355
      : Math.round(Math.PI * radius * radius * p.size.y * 700000);
  let fill;
  if (!sealed) {
    fill = new T.Mesh(
      new T.CircleGeometry(radius, 36).rotateX(-Math.PI / 2),
      new T.MeshStandardMaterial({
        color: coffee ? 0x49220c : 0x618996,
        roughness: 0.135,
        metalness: 0.22,
        transparent: !coffee,
        opacity: coffee ? 1 : 0.62,
      }),
    );
    fill.position.copy(mouth);
    p.mesh.add(fill);
  }
  return { p, coffee, sealed, mouth, capacity, fill, ml: capacity };
}

export function createLiquids(scene, room, audio) {
  const {
    byId,
    box: [left, right, back, front],
  } = room;
  const vessels = new Map(),
    taps = new Map(),
    surfaces = [],
    basins = [];
  const contents = new Map(),
    supply = new Map(),
    squeezed = new Set();
  const power = room.optics?.power ?? { value: 1 };
  for (const batch of byId.values()) {
    const mixer = batch.find((p) => p.role === 'mixer'),
      end = batch.find((p) => p.role === 'aerator');
    if (mixer && end) {
      for (const p of batch) if (plumbing.has(p.role)) p.plumbing = true;
      const axis = end.center.clone().sub(mixer.center).setY(0).normalize();
      const origin = mixer.center.clone().setY(mixer.box.max.y);
      taps.set(mixer.id, { mixer, origin, axis, remaining: 0, pressure: 0 });
    }
    const head = batch.find((p) => p.study === 'shower-rail' && p.role === 'rainHead');
    if (head) {
      const pipe = {
        mixer: head,
        origin: head.center.clone().setY(head.box.min.y - 0.01),
        axis: new T.Vector3(),
        downward: true,
        pressure: 0,
        remaining: 0,
      };
      taps.set(head.id, pipe);
      for (const p of batch) if (shower.has(p.role)) p.plumbing = true;
    }
    for (const p of batch) {
      const recipe = p.study === 'diffuser' && p.stockKind === 'ceramic' ? oil : refills[p.role];
      if (recipe && p.study) {
        const v = { p, recipe, ml: recipe.ml };
        contents.set(p.index, v);
        supply.set(p.id, v);
      }
      const v = p.apartment && vessel(p, batch, byId);
      if (v) vessels.set(p.index, v);
      if (ledges.has(p.role) && Math.min(p.size.x, p.size.z) > 0.09 && p.size.y < 0.15)
        surfaces.push({ part: p, box: p.box, size: p.size });
      if (p.role === 'basin') basins.push(p);
    }
  }
  const floor = {
    box: new T.Box3(new T.Vector3(left, 0, back), new T.Vector3(right, 0, front)),
    size: new T.Vector3(right - left, 0, front - back),
  };
  surfaces.push(floor);
  const pools = new Map(),
    drops = [];
  const position = new T.Vector3(),
    direction = new T.Vector3(),
    dummy = new T.Object3D(),
    color = new T.Color();
  const links = new Map();
  let seed = 83151,
    quiet = 0,
    drained = 0;
  // The first splash often coincides with the first fracture. Let the room
  // pass prepare the instanced colour shader before either event occurs.
  const liquid = new T.MeshStandardMaterial({
    roughness: 0.11,
    metalness: 0.24,
    transparent: true,
    depthWrite: false,
  });
  liquid.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.);
      // Strong amber absorption: wet fruit scatters warm light rather
      // than reflecting the sky all the way around like a water bubble.
      float amber=smoothstep(.32,.61,diffuseColor.r-diffuseColor.g);
      float clear=smoothstep(.03,.28,diffuseColor.g)*(1.-amber);
      diffuseColor.a=mix(.92,.26+.7*rim,clear);
      diffuseColor.a-=amber*(.36-.16*rim);
      outgoingLight+=vec3(.46,.57,.61)*rim*clear+vec3(.24,.063,.004)*amber;
      #include <opaque_fragment>`,
    );
  };
  const spray = new T.InstancedMesh(new T.SphereGeometry(1, 7, 5), liquid, 768);
  const stream = new T.InstancedMesh(new T.CylinderGeometry(1, 1, 1, 8, 1, true), liquid, 384);
  for (const mesh of [spray, stream]) {
    mesh.setColorAt(0, color);
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    scene.add(mesh);
  }
  // A snapshot includes the stream cursor, including a burst interrupted in mid-air.
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function sound(x, strength) {
    if (quiet) return;
    audio?.splash?.(strength, T.MathUtils.clamp((2 * (x - left)) / (right - left) - 1, -1, 1));
    quiet = 8;
  }
  function send(x, y, z, vx, vy, vz, ml, brown, jet = false, secondary = false, link = 0, recipe) {
    drops.push({ x, y, z, vx, vy, vz, ml, brown, jet, secondary, link, recipe });
  }
  function burstFruit(p, h, ml) {
    // Ten rupture sites along the actual cut. Split each site's share
    // between a fast fine tip, a bead and the heavy runoff onto the board.
    const o = h.point ?? p.center,
      k = h.kerf;
    const angle = Math.atan2(k?.z ?? h.nz, k?.x ?? h.nx),
      ux = Math.cos(angle),
      uz = Math.sin(angle);
    const reach = Math.min(p.size.x, p.size.z) * 0.34,
      kick = p.motion?.kick ?? 1;
    for (let i = 0; i < 10; i++) {
      const along = ((i + random()) * 0.2 - 1) * reach;
      const x = o.x + along * ux,
        z = o.z + along * uz,
        y = Math.max(0.015, o.y);
      const a = angle + (i % 2 ? 1 : -1) * (1.1 + 0.9 * random()),
        dx = Math.cos(a) * kick,
        dz = Math.sin(a) * kick;
      const tip = 0.01 + 0.04 * random(),
        bead = 0.13 + 0.22 * random(),
        speed = 0.58 + random();
      send(x, y, z, dx * speed, 0.51 + random(), dz * speed, ml * 0.1 * tip, 0, false, false, 0, juice);
      send(
        x,
        y,
        z,
        dx * 0.46 * speed,
        0.22 + 0.48 * random(),
        dz * 0.46 * speed,
        ml * 0.1 * bead,
        0,
        false,
        false,
        0,
        juice,
      );
      send(
        x,
        y,
        z,
        dx * 0.17,
        -0.23 - random() * 0.54,
        dz * 0.17,
        ml * 0.1 * (1 - tip - bead),
        0,
        false,
        false,
        0,
        juice,
      );
    }
    sound(o.x, 0.45);
  }
  function leak(p, h, recipe, ml) {
    if (recipe === juice) return burstFruit(p, h, ml);
    const o = h.point ?? p.center,
      n = recipe === cream ? 14 : 24;
    const speed = (p.motion?.kick ?? 1) * Math.sqrt(recipe?.flow ?? 1);
    for (let i = 0; i < n; i++) {
      const a = random() * Math.PI * 2,
        r = (0.15 + random() ** 2 * 1.11) * speed;
      send(
        o.x,
        Math.max(0.015, o.y),
        o.z,
        Math.sin(a) * r + h.nx * 0.28 * speed,
        (0.18 + random() * 0.85) * speed,
        Math.cos(a) * r + h.nz * 0.28 * speed,
        ml / n,
        0,
        false,
        false,
        0,
        recipe,
      );
    }
    sound(o.x, recipe === cream ? 0.28 : 0.57);
  }
  function squeeze(p, h) {
    if (squeezed.has(p.index)) return;
    squeezed.add(p.index);
    leak(p, h, null, 8);
  }
  function pour(v, fraction, nx, nz, broken) {
    const { p, mouth, coffee } = v;
    position.copy(mouth).applyMatrix4(p.fit);
    const amount = v.ml * fraction,
      n = broken ? 90 : 50;
    v.ml -= amount;
    sound(position.x, broken ? 0.95 : 0.62);
    const y = Math.max(0.012, position.y - (broken ? p.size.y * 0.39 : 0));
    for (let i = 0; i < n; i++) {
      // The heavy sheet lags behind the accelerating cup. Only its thin
      // leading edge atomises into a wider fan of lighter droplets.
      const sheet = i < n * 0.6;
      const u = i / (n * 0.6 - 1) - 0.5,
        arc = sheet ? Math.atan2(nz, nx) + u * 2.95 : random() * Math.PI * 2;
      const speed = sheet
        ? 0.18 + 0.045 * Math.sin(arc * 4) + 0.025 * random()
        : 0.34 + random() ** 2 * (broken ? 1.84 : 1.2);
      const push = sheet ? (broken ? 0.12 : 0.22) : -0.26;
      const vx = speed * Math.cos(arc) + nx * push,
        vz = speed * Math.sin(arc) + nz * push;
      const ml = (amount / n) * (sheet ? 1.4 : 0.4);
      const vy = sheet
        ? (broken ? 0.27 : 0.94) + 0.18 * Math.sin(u * 9) + 0.085 * random()
        : 0.45 + random() * 1.33;
      const link = sheet ? p.index * 1024 + (broken ? 128 : 0) + i : 0;
      send(
        position.x + 0.027 * Math.cos(arc),
        y,
        position.z + 0.027 * Math.sin(arc),
        vx,
        vy,
        vz,
        ml,
        coffee ? ml : 0,
        false,
        false,
        link,
      );
    }
  }
  function hit(p, h) {
    const packet = supply.get(p.id);
    if (packet?.ml && (packet.p.loose || (p.role === 'pulp' && p.loose))) {
      leak(packet.p, h, packet.recipe, packet.ml);
      packet.ml = 0;
    }
    const tap = taps.get(p.id);
    if (tap && h.plumbing && (h.stage >= 2 || h.broken)) {
      const pressure = h.broken ? 2 : 1;
      if (pressure > tap.pressure) {
        tap.pressure = pressure;
        tap.remaining = pressure === 2 ? 172 : 68;
      }
    }
    const v = vessels.get(p.index);
    if (!v?.ml || (v.sealed && !p.loose)) return;
    pour(v, p.loose ? 1 : 0.46, h.nx, h.nz, p.loose);
  }
  function jet(t) {
    const { origin: o, axis: n, pressure } = t,
      burst = pressure === 2;
    const speed = Math.min(1, t.remaining / 36);
    const across = 0.045 * Math.sin(t.remaining * 0.17) + 0.012 * (random() - 0.5),
      forward = (burst ? 1.25 : 0.77) * speed;
    const ml = (burst ? 4.5 : 1.45) * speed,
      y = o.y + (t.mixer.loose ? -t.mixer.size.y : 0);
    const lift = (burst ? 2.52 : 0.84) * speed + 0.033 * Math.sin(t.remaining * 0.42);
    if (t.downward) {
      const a = t.remaining * 2.4,
        r = 0.02 + 0.06 * random(),
        x = Math.cos(a),
        z = Math.sin(a);
      send(o.x + r * x, o.y, o.z + r * z, x * speed * 0.45, -speed * 2.8, z * speed * 0.45, ml, 0, true);
      if (t.remaining % 11 === 0) sound(o.x, 0.44 * speed);
      t.remaining--;
      return;
    }
    const link = t.mixer.index * 1024 + pressure * 256 + t.remaining;
    send(
      o.x,
      y,
      o.z,
      n.x * forward + n.z * across,
      lift,
      n.z * forward - n.x * across,
      ml * 0.89,
      0,
      true,
      false,
      link,
    );
    const scatter = (random() - 0.5) * 0.75;
    send(
      o.x,
      y,
      o.z,
      n.x * forward + n.z * scatter,
      lift * (0.71 + random() * 0.22),
      n.z * forward - n.x * scatter,
      ml * 0.11,
      0,
    );
    if (t.remaining % 11 === 0) sound(o.x, 0.39 * speed);
    t.remaining--;
  }
  function land(d, s) {
    const y = s.box.max.y;
    if (d.vy < -1.3 && !d.secondary && d.ml > 0.28 && (d.recipe?.flow ?? 1) > 0.5) {
      // The crown falls back once. It borrows mass from this very drop.
      const share = d.jet ? 0.32 : 0.14,
        a = random() * Math.PI * 2,
        speed = 0.28 + 0.88 * random();
      send(
        d.x,
        y + 0.002,
        d.z,
        speed * Math.cos(a),
        0.29 + random() * Math.min(1.03, -d.vy * 0.42),
        speed * Math.sin(a),
        d.ml * share,
        d.brown * share,
        false,
        true,
        0,
        d.recipe,
      );
      d.ml *= 1 - share;
      d.brown *= 1 - share;
      sound(d.x, Math.min(0.6, 0.13 * -d.vy));
    }
    if (s.part)
      for (const b of basins) {
        if (b.free || b.loose || b.box.max.y < y - 0.015 || b.box.min.y > y + 0.02) continue;
        const x = (d.x - b.center.x) / b.size.x,
          z = (d.z - b.center.z) / b.size.z;
        if (x * x + z * z < 0.19) {
          drained += d.ml;
          return;
        }
      }
    // A viscous bead must not recolour the whole floor, or turn into water
    // when its supporting board falls. Allocate films only on contact.
    if (d.recipe) {
      const layers = (s.layers ??= new Map());
      if (!layers.has(d.recipe))
        layers.set(d.recipe, { box: s.box, size: s.size, part: s.part, recipe: d.recipe });
      s = layers.get(d.recipe);
    }
    let pool = pools.get(s);
    if (!pool) {
      pool = makePool(scene, s, power);
      pool.drip = (x, y, z, vx, vz, ml, brown) =>
        send(x, y - 0.002, z, vx, -0.16, vz, ml, brown, false, true, 0, s.recipe);
      pools.set(s, pool);
    }
    pool.deposit(d.x, d.z, d.ml, d.brown);
  }
  function step() {
    if (quiet) quiet--;
    for (const t of taps.values()) if (t.remaining) jet(t);
    for (const v of vessels.values())
      if (v.ml) {
        const p = v.p;
        if (p.loose || (!v.sealed && p.free && p.fit.elements[5] < 0.67)) pour(v, 1, 0, 0, true);
      }
    for (const pool of pools.values()) if (pool.wet) pool.step(pool.drip);
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i],
        old = d.y;
      d.vy -= 9.81 * dt;
      d.y += d.vy * dt;
      d.x = T.MathUtils.clamp(d.x + d.vx * dt, left, right);
      d.z = T.MathUtils.clamp(d.z + d.vz * dt, back, front);
      if (d.vy >= 0) continue;
      let support;
      for (const s of surfaces) {
        const { min, max } = s.box;
        if (s.part && (s.part.loose || s.part.free || old < max.y)) continue;
        if (d.y > max.y || d.x < min.x || d.x > max.x || d.z < min.z || d.z > max.z) continue;
        if (!support || max.y > support.box.max.y) support = s;
      }
      if (support) {
        const tail = drops.pop();
        if (i < drops.length) drops[i] = tail;
        land(d, support);
      }
    }
  }
  function draw() {
    for (const v of vessels.values())
      if (v.fill) {
        v.fill.visible = v.ml > 0;
        v.fill.position.y = v.mouth.y - v.p.size.y * (0.14 + 0.64 * (1 - v.ml / v.capacity));
      }
    for (const p of pools.values()) p.draw();
    // A stream stretches continuously between neighbouring parcels until
    // surface tension loses to the separation. Never bridge a missing drop.
    links.clear();
    stream.count = 0;
    for (const d of drops) if (d.link) links.set(d.link, d);
    for (const t of taps.values())
      if (t.remaining) {
        const o = t.origin;
        links.set(t.mixer.index * 1024 + t.pressure * 256 + t.remaining, {
          x: o.x,
          y: o.y - (t.mixer.loose ? t.mixer.size.y : 0),
          z: o.z,
        });
      }
    spray.count = Math.min(spray.instanceMatrix.count, drops.length);
    for (let i = 0; i < spray.count; i++) {
      const d = drops[i],
        fruit = d.recipe === juice,
        r = (d.jet ? 0.0046 : d.link ? 0.0042 : fruit ? 0.00265 : 0.0038) * Math.cbrt(d.ml);
      if (d.recipe) color.copy(d.recipe.color);
      else color.copy(wetColor).lerp(coffeeColor, d.brown / d.ml);
      dummy.position.copy(d);
      direction.set(d.vx, d.vy, d.vz);
      const length = direction.length();
      dummy.quaternion.setFromUnitVectors(up, direction.normalize());
      dummy.scale.set(
        r,
        d.link ? r : fruit ? r * (1 + 0.71 * Math.min(2, length)) : Math.max(r, length * 0.0031),
        r,
      );
      dummy.updateMatrix();
      spray.setMatrixAt(i, dummy.matrix);
      spray.setColorAt(i, color);
      const next = d.link && links.get(d.link - 1);
      if (!next || stream.count === stream.instanceMatrix.count) continue;
      direction.subVectors(next, d);
      const span = direction.length();
      if (span < 0.0001 || span > (d.jet ? 0.105 : 0.037)) continue;
      dummy.position.addScaledVector(direction, 0.5);
      dummy.quaternion.setFromUnitVectors(up, direction.normalize());
      const width = r * Math.min(1, 0.9 * Math.sqrt((d.jet ? 0.046 : 0.014) / span));
      dummy.scale.set(width, span, width);
      dummy.updateMatrix();
      stream.setMatrixAt(stream.count, dummy.matrix);
      stream.setColorAt(stream.count++, color);
    }
    for (const mesh of [spray, stream]) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }
  function snapshot() {
    return {
      seed,
      quiet,
      drained,
      drops: drops.map((d) => ({ ...d })),
      pools: new Map(Array.from(pools, ([s, p]) => [s, p.snapshot()])),
      volumes: Array.from(vessels.values(), (v) => [v, v.ml]),
      packets: Array.from(contents.values(), (v) => [v, v.ml]),
      squeezed: new Set(squeezed),
      taps: Array.from(taps.values(), (t) => [t, t.remaining, t.pressure]),
    };
  }
  function restore(state) {
    ({ seed, quiet, drained } = state);
    drops.length = 0;
    for (const d of state.drops) drops.push({ ...d });
    for (const [v, ml] of state.volumes) v.ml = ml;
    for (const [v, ml] of state.packets) v.ml = ml;
    squeezed.clear();
    for (const slot of state.squeezed) squeezed.add(slot);
    for (const [t, remaining, pressure] of state.taps) {
      t.remaining = remaining;
      t.pressure = pressure;
    }
    for (const [s, p] of pools) p.restore(state.pools.get(s));
  }
  function metrics() {
    const wet = [];
    for (const [s, p] of pools) if (p.wet) wet.push([s.part?.index ?? 0, p.volume()]);
    return {
      wet,
      drained,
      drops: drops.length,
      air: drops.reduce((a, d) => a + d.ml, 0),
      sources: Array.from(vessels.values(), (v) => [v.p.index, v.ml]),
      packets: Array.from(contents.values(), (v) => [v.p.index, v.ml]),
      jets: Array.from(taps.values(), (t) => t.remaining),
    };
  }
  return {
    hit,
    squeeze,
    step,
    draw,
    snapshot,
    restore,
    metrics,
    get awake() {
      if (drops.length) return true;
      for (const t of taps.values()) if (t.remaining) return true;
      for (const p of pools.values()) if (p.awake) return true;
      return false;
    },
  };
}
