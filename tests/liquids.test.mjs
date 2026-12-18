import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { createLiquids } from '../src/physics/liquids.js';
import { makePool } from '../src/materials/wet.js';
import { createJoints } from '../src/physics/joints.js';

const box = [-2, 2, -2, 2, 3];
function part(index, role, x, y, z, w, h, d, id = index) {
  const size = new T.Vector3(w, h, d),
    center = new T.Vector3(x, y, z);
  const mesh = new T.Mesh(new T.BoxGeometry(w, h, d).translate(x, y, z));
  return {
    index,
    id,
    role,
    center,
    size,
    mesh,
    fit: new T.Matrix4(),
    apartment: true,
    kind: 'metal',
    profile: 'prop',
    box: new T.Box3().setFromCenterAndSize(center, size),
  };
}
function tick(sim, n) {
  for (let i = 0; i < n; i++) sim.step();
  sim.draw();
  return sim.metrics();
}
function close(a, b) {
  assert.ok(Math.abs(a - b) < 1e-7, `${a} vs ${b}`);
}
function mass(m) {
  return m.air + m.drained + m.sources.reduce((a, p) => a + p[1], 0) + m.wet.reduce((a, p) => a + p[1], 0);
}

test('coffee leaves the lip, spreads, drips off an edge and falls with the broken support; rewind restores the in-flight spill', () => {
  const cup = part(3, 'mug', 0, 0.85, 0.22, 0.09, 0.1, 0.09),
    desk = part(1, 'desk', 0, 0.78, 0, 1, 0.04, 0.68);
  const room = { byId: Map.groupBy([cup, desk], (p) => p.id), box };
  const sim = createLiquids(new T.Scene(), room),
    full = mass(sim.metrics()),
    before = sim.snapshot();
  sim.hit(cup, { nx: 0, nz: 1 });
  const airborne = tick(sim, 6);
  close(mass(airborne), full);
  assert.ok(airborne.air > 0 && airborne.air < full);
  const flight = sim.snapshot(),
    wet = tick(sim, 120);
  close(mass(wet), full);
  assert.ok(wet.wet.some(([i, m]) => i === 1 && m > 3) && wet.wet.some(([i, m]) => i === 0 && m > 3));
  sim.restore(flight);
  assert.deepEqual(tick(sim, 120), wet);
  desk.loose = true;
  cup.loose = true;
  const end = tick(sim, 350);
  close(mass(end), full);
  assert.equal(end.sources[0][1], 0);
  assert.deepEqual(
    end.wet.map((p) => p[0]),
    [0],
  );
  assert.equal(sim.awake, false);
  sim.hit(cup, { nx: 0, nz: 1 });
  assert.equal(sim.metrics().air, 0);
  desk.loose = cup.loose = false;
  sim.restore(before);
  assert.deepEqual(tick(sim, 5).wet, []);
  close(mass(sim.metrics()), full);
});

test('rind and pulp share one finite spill; viscous cream and juice keep separate films after rewind', () => {
  const rind = part(1, 'orange', 0, 0.8, 0, 0.1, 0.04, 0.1),
    pulp = part(2, 'pulp', 0, 0.83, 0, 0.1, 0.01, 0.1, 1);
  const jar = part(3, 'cosmetics', 0.3, 0.8, 0, 0.06, 0.06, 0.06);
  rind.study = pulp.study = 'citrus';
  jar.study = 'cosmetics';
  const scene = new T.Scene(),
    sim = createLiquids(scene, { byId: Map.groupBy([rind, pulp, jar], (p) => p.id), box });
  const h = { nx: 0, nz: 1 },
    capacity = sim.metrics().packets.reduce((a, v) => a + v[1], 0);
  sim.hit(rind, h);
  assert.equal(sim.metrics().air, 0);
  pulp.loose = true;
  sim.hit(pulp, h);
  const partial = sim.snapshot();
  const mist = partial.drops.filter((d) => d.vy > 0.5),
    runoff = partial.drops.filter((d) => d.vy < 0);
  assert.ok(mist.length && runoff.length, 'a spray above the cut and a stream onto the board');
  assert.ok(Math.max(...mist.map((d) => d.ml)) < Math.min(...runoff.map((d) => d.ml)));
  assert.ok(
    mist.some((d) => d.vx > 0) && mist.some((d) => d.vx < 0),
    'spray crosses both faces of the blade',
  );
  function empty() {
    rind.loose = jar.loose = true;
    sim.hit(rind, h);
    sim.hit(jar, h);
    sim.hit(pulp, h);
    close(sim.metrics().air, capacity);
    const end = tick(sim, 120);
    close(mass(end), capacity);
    assert.equal(end.air, 0);
    const films = scene.children.filter((o) => o.visible && o.material.uniforms?.film);
    assert.equal(new Set(films.map((o) => o.material.uniforms.tint.value.getHex())).size, 2);
    return end;
  }
  const end = empty();
  sim.restore(partial);
  assert.deepEqual(empty(), end);
});

test('rain head and spray plate share one descending jet and rewind its pressure', () => {
  const head = part(1, 'rainHead', 0, 2, 0, 0.26, 0.03, 0.26),
    plate = part(2, 'nozzles', 0, 1.98, 0, 0.22, 0.01, 0.22, 1);
  head.study = plate.study = 'shower-rail';
  const sim = createLiquids(new T.Scene(), { byId: new Map([[1, [head, plate]]]), box });
  sim.hit(plate, { plumbing: plate.plumbing, stage: 2 });
  tick(sim, 4);
  const state = sim.snapshot();
  assert.ok(state.drops.length > 0 && state.drops.every((d) => d.y < head.box.min.y && d.vy < 0));
  const end = tick(sim, 170);
  assert.ok(end.wet.length && end.jets[0] === 0);
  sim.hit(head, { plumbing: head.plumbing, stage: 2 });
  assert.equal(tick(sim, 2).air, 0);
  sim.restore(state);
  assert.deepEqual(tick(sim, 170), end);
});

test('a capped bottle keeps its contents until it breaks; tipping an open vase spills even without a direct hit', () => {
  const bottle = part(1, 'bottle', 0, 0.8, 0, 0.08, 0.27, 0.08),
    cap = part(2, 'cap', 0, 0.95, 0, 0.03, 0.03, 0.03, 1);
  const vase = part(3, 'vase', 0.8, 0.6, 0, 0.1, 0.2, 0.1);
  const sim = createLiquids(new T.Scene(), { byId: Map.groupBy([bottle, cap, vase], (p) => p.id), box });
  const full = mass(sim.metrics());
  sim.hit(bottle, { nx: 1, nz: 0 });
  assert.equal(sim.metrics().air, 0);
  vase.free = true;
  vase.fit.makeRotationZ(Math.PI / 3);
  const tipped = tick(sim, 1);
  assert.ok(tipped.air > 0);
  assert.equal(tipped.sources[1][1], 0);
  bottle.loose = true;
  sim.hit(bottle, { nx: 1, nz: 0 });
  assert.equal(sim.metrics().sources[0][1], 0);
  close(mass(tick(sim, 240)), full);
});

test('the mixer leaks before release; its jet loses pressure, the basin drains and the supply does not refill on rehit', () => {
  const m = part(2, 'mixer', 0, 0.86, 0, 0.06, 0.12, 0.06),
    s = part(3, 'spout', 0, 1, 0.12, 0.02, 0.14, 0.23, 2);
  const a = part(4, 'aerator', 0, 0.97, 0.23, 0.02, 0.02, 0.02, 2),
    b = part(5, 'basin', 0, 0.75, 0.19, 0.4, 0.18, 0.34, 2);
  const table = part(1, 'worktop', 0, 0.78, 0.2, 1, 0.04, 0.68);
  const byId = Map.groupBy([m, s, a, b, table], (p) => p.id),
    joints = createJoints(byId);
  const sim = createLiquids(new T.Scene(), { byId, box });
  function hit(stage) {
    const h = { stage, kind: 'metal', plumbing: s.plumbing };
    const released = joints.release(s, h);
    h.broken = released.size;
    for (const p of released) p.loose = true;
    sim.hit(s, h);
    return released;
  }
  hit(1);
  assert.equal(tick(sim, 6).air, 0);
  hit(2);
  const leak = tick(sim, 28);
  assert.ok(leak.air > 0 && leak.drained > 0);
  const released = hit(3);
  assert.ok(released.has(s) && released.has(a) && !released.has(b) && !released.has(m));
  const state = sim.snapshot(),
    spray = tick(sim, 45);
  assert.ok(spray.air > leak.air);
  sim.restore(state);
  assert.deepEqual(tick(sim, 45), spray);
  const end = tick(sim, 400);
  assert.equal(end.air, 0);
  assert.equal(sim.awake, false);
  assert.ok(end.wet.some(([i, ml]) => i === 0 && ml > 30));
  hit(4);
  assert.equal(tick(sim, 15).air, 0);
});

test('a pinned drop ripples in place, settles and rewinds to the moving front', () => {
  const scene = new T.Scene(),
    p = part(1, 'desk', 0, 0.7, 0, 0.38, 0.04, 0.4);
  const pool = makePool(scene, { part: p, box: p.box, size: p.size }, { value: 1 });
  pool.deposit(0.02, 0.03, 0.081, 0);
  pool.step();
  pool.draw();
  const state = pool.snapshot(),
    wave = scene.children[0].material.uniforms.impacts.value;
  const crest = wave.slice();
  assert.ok(crest[2] > 0 && crest[3] > 0 && pool.awake);
  for (let i = 0; i < 40; i++) pool.step();
  assert.equal(wave[3], 0);
  assert.equal(pool.awake, false);
  pool.restore(state);
  pool.draw();
  assert.deepEqual(wave, crest);
  pool.step();
  assert.ok(wave[2] > crest[2]);
  const film = scene.children[0].material.uniforms.film.value;
  let released = false;
  film.addEventListener('dispose', () => (released = true));
  pool.restore();
  assert.equal(pool.awake, false);
  assert.ok(released && !scene.children.length);
  pool.restore(state);
  pool.draw();
  assert.deepEqual(scene.children[0].material.uniforms.impacts.value, crest);
});

test('a puddle follows its supporting surface and a wet edge conserves both water and pigment on release', () => {
  const scene = new T.Scene(),
    p = part(6, 'desk', 0, 0.7, 0, 0.38, 0.04, 0.4),
    out = [];
  const pool = makePool(scene, { part: p, box: p.box, size: p.size }, { value: 1 });
  const drop = (...args) => out.push(args);
  pool.deposit(0.188, 0, 14, 6);
  pool.step(drop);
  pool.draw();
  assert.ok(out.length > 0 && out.every((d) => d[0] > p.box.max.x));
  const x = scene.children[0].position.x;
  p.box.translate(new T.Vector3(0.13, 0, 0));
  pool.draw();
  close(scene.children[0].position.x - x, 0.13);
  p.free = true;
  pool.step(drop);
  pool.draw();
  assert.equal(scene.children[0].visible, false);
  close(
    out.reduce((a, d) => a + d[5], 0),
    14,
  );
  close(
    out.reduce((a, d) => a + d[6], 0),
    6,
  );
});
