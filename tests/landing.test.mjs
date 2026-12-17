import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import { createLanding } from '../src/game/landing.js';
import { controls } from '../src/game/controls.js';

await R.init();
const close = (a, b, tolerance = 0.00001) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);
function key(code, down = true, repeat = false) {
  window.dispatchEvent(
    Object.assign(new Event(down ? 'keydown' : 'keyup', { cancelable: true }), { code, repeat }),
  );
}

// The entrance at full scale, with only the relevant
// backing, treads, frame and door furniture. No pack files or renderer needed.
function entry(t) {
  globalThis.document = new EventTarget();
  globalThis.window = Object.assign(new EventTarget(), {
    performance,
    matchMedia: () => ({ matches: true }),
  });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera();
  const canvas = Object.assign(new EventTarget(), {
    style: {},
    getRootNode: () => document,
    focus() {},
    closest() {
      return null;
    },
  });
  const chips = { world: new R.World({ x: 0, y: -9.81, z: 0 }) };
  chips.world.timestep = 1 / 120;
  t.after(() => {
    chips.world.free();
    delete globalThis.document;
    delete globalThis.window;
  });
  const room = {
    parts: [],
    scenery: [],
    selected: [],
    box: [-2.2, 8.12, -4.65, 8.85, 4.9],
    bindPose: new T.Matrix4().makeRotationY(-Math.PI / 2).setPosition(0.9, 1.51, 4.68),
    refresh() {
      scene.updateMatrixWorld();
    },
  };
  function mesh(x, y, z, w, h, d) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d));
    m.matrixAutoUpdate = false;
    m.matrix.makeTranslation(x, y, z);
    m.matrixWorldNeedsUpdate = true;
    scene.add(m);
    return m;
  }
  function solid(x, y, z, w, h, d, role = 'masonryCore', bay = 0) {
    const m = mesh(x, y, z, w, h, d);
    m.userData = { role, bay };
    room.scenery.push(m);
    return m;
  }
  function part(role, kind, x, y, z, w, h, d) {
    const m = mesh(x, y, z, w, h, d),
      center = new T.Vector3(x, y, z),
      size = new T.Vector3(w, h, d);
    const b = chips.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y, z));
    chips.world.createCollider(R.ColliderDesc.cuboid(w * 0.45, h * 0.45, d * 0.45), b);
    const p = {
      mesh: m,
      center,
      size,
      box: new T.Box3().setFromCenterAndSize(center, size),
      kind,
      role,
      profile: 'entry',
      motion: { kick: 0.7718, tail: 1.3 },
      fit: m.matrix.clone(),
      handle: b.handle,
    };
    m.userData.part = p;
    room.parts.push(p);
    room.selected.push(m);
    return p;
  }
  const pin = part('entryHinge', 'metal', 2.384, 1.034, 4.207, 0.022, 1.756, 0.022);
  const door = part('entryDoor', 'wood', 2.336, 1.035, 4.68, 0.052, 2.054, 0.932);
  const panel = part('entryTrim', 'wood', 2.3065, 1.522, 4.68, 0.007, 0.782, 0.655);
  const handle = part('entryTrim', 'metal', 2.246, 1.067, 5.013, 0.024, 0.024, 0.131);
  const casing = solid(2.369, 1.034, 4.148, 0.018, 2.068, 0.076);
  solid(2.28, 1.034, 4.185, 0.16, 2.068, 0.05);
  solid(2.28, 1.034, 5.175, 0.16, 2.068, 0.05);
  solid(2.28, 2.1, 4.68, 0.16, 0.064, 1.04);
  solid(2.35, 1.37, -0.245, 0.02, 2.74, 8.81);
  solid(2.35, 1.37, 7.025, 0.02, 2.74, 3.65);
  solid(2.522, 1.37, 5.65, 0.005, 0.985, 0.543);
  solid(5.24, 2.45, 3.07, 5.76, 4.9, 0.14);
  solid(5.24, 2.45, 6.27, 5.76, 4.9, 0.14);
  solid(3.45, -0.09, 4.67, 2.18, 0.18, 3.06, 'slabCore');
  solid(7.51, 0.72, 4.67, 1.22, 1.44, 3.06, 'slabCore');
  solid(4.46, 3.89, 4.67, 0.16, 2.02, 3.06);
  solid(4.524, 0.922, 5.59, 0.032, 1.844, 1.17);
  for (let bay = 1; bay <= 2; bay++)
    for (let i = 0; i < 8; i++) {
      const sign = bay === 1 ? 1 : -1,
        x = bay === 1 ? 4.54 + i * 0.295 : 6.9 - i * 0.295;
      const y = 0.18 * (i + 1 + 8 * (bay - 1)),
        z = bay === 1 ? 4.06 : 5.59,
        d = bay === 1 ? 1.84 : 1.22;
      solid(x + 0.1475 * sign, (y - 0.043) / 2, z, 0.295, y - 0.043, d, 'masonryCore', bay);
      solid(x + 0.136 * sign, y - 0.0215, z, 0.318, 0.043, d, 'slabCore', bay);
    }
  solid(5.72, 1.24, 4.845, 2.36, 2.12, 0.036);
  solid(5.72, 2.75, 5.055, 2.36, 2.26, 0.036);
  solid(6.97, 2.5, 4.95, 0.14, 0.045, 0.28);
  scene.updateMatrixWorld();
  const landing = (room.landing = createLanding(room, chips));
  const actions = [];
  landing.beforeUse = () => {
    actions.push({ leaf: landing.snapshot(), physics: chips.world.takeSnapshot() });
  };
  function undo() {
    const { physics, leaf } = actions.pop();
    chips.world.free();
    chips.world = R.World.restoreSnapshot(physics);
    landing.restore(leaf);
    scene.updateMatrixWorld();
    input.unstick();
  }
  let grabs = 0;
  const input = controls({
    canvas,
    room,
    camera,
    unlock() {},
    change() {},
    footstep() {},
    move() {},
    grab() {
      grabs++;
    },
  });
  input.reset();
  function tick(n = 105, player = input) {
    for (let i = 0; i < n; i++) {
      landing.step(player);
      chips.world.step();
      chips.world.step();
    }
    scene.updateMatrixWorld();
  }
  function use(target) {
    if (target) camera.lookAt(target);
    camera.updateMatrixWorld();
    key('KeyE');
    key('KeyE', false);
  }
  function walk(code, to, hz = 60) {
    const axis = code === 'KeyW' || code === 'KeyS' ? 'x' : 'z',
      sign = code === 'KeyW' || code === 'KeyD' ? 1 : -1;
    key(code);
    for (let i = 0; i < hz * 4 && sign * (to - input.feet[axis]) > 0; i++) input.step(1 / hz);
    key(code, false);
    input.step(1 / hz);
    close(input.feet[axis], to, 1.81 / hz);
  }
  return {
    input,
    feet: input.feet,
    actions,
    undo,
    walk,
    tick,
    use,
    landing,
    door,
    pin,
    panel,
    handle,
    casing,
    chips,
    camera,
    get grabs() {
      return grabs;
    },
  };
}

test('E operates the trim before grab, opens outwards at the surveyed pin, and supports the full return walk', (t) => {
  const f = entry(t),
    { feet, walk, tick, landing, door, pin, handle, input } = f;
  key('KeyW');
  input.step(1);
  key('KeyW', false);
  close(feet.x, 2.303 - input.radius);
  f.use();
  key('KeyE', true, true);
  tick();
  assert.equal(f.grabs, 0);
  assert.equal(f.actions.length, 1);
  close(landing.metrics().angle, Math.PI / 2);
  close(door.center.x, 2.857);
  close(door.center.z, 4.255);
  close(handle.center.x, 3.19);
  close(handle.center.z, 4.345);
  close(pin.center.x, 2.384);
  close(f.chips.world.getRigidBody(handle.handle).translation().z, handle.center.z);
  walk('KeyW', 3.79);
  walk('KeyA', 4.05);
  close(feet.y, 1.51);
  walk('KeyW', 5.55);
  close(feet.y, 1.51 + ((feet.x - 4.222) * 0.18) / 0.295);
  walk('KeyW', 7.54);
  close(feet.y, 2.95);
  walk('KeyD', 5.57);
  close(feet.y, 2.95);
  walk('KeyS', 4.78);
  close(feet.y, 4.39);
  key('KeyS');
  input.step(0.1);
  key('KeyS', false);
  close(feet.x, 4.54 + input.radius);
  walk('KeyW', 7.54, 30);
  close(feet.y, 2.95);
  walk('KeyA', 4.05, 30);
  walk('KeyS', 3.79, 30);
  close(feet.y, 1.51);
  walk('KeyD', 4.68, 30);
  walk('KeyS', 1.25, 30);
  f.use(new T.Vector3(-2, 1.51, 4.68));
  assert.equal(f.grabs, 1);
});

test('landing walls, cupboard and the central rail stop a continuous sweep at the correct height', (t) => {
  const { feet, input, use, tick, walk } = entry(t);
  function press(code) {
    key(code);
    input.step(1);
    key(code, false);
    input.step(1 / 60);
  }
  use();
  tick();
  walk('KeyW', 3.77);
  walk('KeyD', 5.45);
  press('KeyW');
  close(feet.x, 4.508 - input.radius);
  close(feet.y, 1.51);
  walk('KeyS', 3.8);
  press('KeyD');
  close(feet.z, 6.2 - input.radius);
  walk('KeyA', 4.05);
  walk('KeyW', 5.42);
  const height = feet.y;
  press('KeyD');
  close(feet.z, 4.827 - input.radius);
  close(feet.y, height);
  press('KeyA');
  close(feet.z, 3.14 + input.radius);
  close(feet.y, height);
});

test('reversing a moving door then undoing resumes the saved swing rather than resetting it', (t) => {
  const { use, tick, undo, door, landing } = entry(t);
  use();
  tick(9);
  const moving = landing.metrics();
  assert.ok(moving.angle > 0 && moving.angle < 1.5 && moving.speed > 0);
  use(door.center);
  tick();
  close(landing.metrics().angle, 0);
  undo();
  assert.deepEqual(landing.metrics(), moving);
  tick();
  close(landing.metrics().angle, Math.PI / 2);
});

test('the leaf stops short of a person, retries on E, and undo recovers the interrupted and open poses', (t) => {
  const { feet, walk, tick, use, undo, door, landing, input } = entry(t);
  use();
  tick();
  walk('KeyW', 2.7);
  const before = feet.clone();
  use(door.center);
  tick();
  assert.deepEqual(feet, before);
  const blocked = landing.metrics();
  assert.ok(blocked.blocked && blocked.angle > 0.1 && blocked.angle < 1.5);
  assert.ok(!landing.overlap(feet.x, feet.z, input.radius));
  walk('KeyS', 1.25);
  use(door.center);
  tick();
  close(landing.metrics().angle, 0);
  undo();
  assert.deepEqual(landing.metrics(), blocked);
  undo();
  close(landing.metrics().angle, Math.PI / 2);
  walk('KeyW', 3.79);
});

test('a projecting lever stops the swing before the slab, without an axis-aligned ghost collision', (t) => {
  const { tick, use, door, landing, handle } = entry(t);
  use();
  tick();
  use(door.center);
  const player = { radius: 0.185, feet: new T.Vector3(3.19, 1.51, 4.55) };
  tick(105, player);
  assert.ok(landing.metrics().blocked && landing.metrics().angle > 1.49);
  assert.ok(handle.box.distanceToPoint(player.feet.clone().setY(handle.center.y)) < 0.205);
  assert.ok(door.box.distanceToPoint(player.feet) > 0.21);
  assert.ok(!landing.overlap(player.feet.x, player.feet.z, player.radius));
});

test('latch yields to a blow and reseats; wear, casing fibres and separated fittings rewind independently', (t) => {
  const { landing, door, handle, pin, casing, tick, use, undo, panel } = entry(t);
  const hit = (p) => ({ point: p.center.clone(), tool: 'axe' }),
    closed = landing.snapshot();
  assert.equal(landing.strike(door, hit(door)).size, 0);
  tick(5);
  assert.ok(landing.metrics().angle > 0.008 && landing.metrics().angle < 0.25);
  assert.ok(casing.children[0].visible);
  assert.equal(pin.mesh.children.length, 0);
  tick();
  close(door.center.x, 2.336);
  assert.equal(landing.metrics().wear, 2);
  landing.restore(closed);
  assert.equal(landing.metrics().wear, 0);
  assert.equal(casing.children[0].visible, false);
  use();
  tick();
  const pull = landing.strike(handle, { ...hit(handle), tool: 'mallet' });
  landing.detach(pull);
  assert.deepEqual([...pull], [handle]);
  handle.loose = true;
  const before = handle.center.clone();
  tick(6);
  assert.deepEqual(handle.center, before);
  const released = landing.strike(pin, { ...hit(pin), tool: 'mallet' });
  landing.detach(released);
  assert.deepEqual(released, new Set([pin, door, panel]));
  assert.ok(door.center.x > 2.7);
  handle.loose = false;
  undo();
  close(handle.center.x, 2.246);
  close(panel.center.x, 2.3065);
});

test('dropped bodies land on separate treads, not the player guide or a single ground plane', (t) => {
  const { chips, tick } = entry(t),
    world = chips.world;
  const drops = [
    [4.7, 4.08, 0.18],
    [6.18, 4.08, 1.08],
    [5.27, 5.57, 2.52],
    [7.54, 5.57, 1.44],
  ].map(([x, z, y]) => {
    const b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y + 0.36, z));
    world.createCollider(R.ColliderDesc.ball(0.03).setCollisionGroups(0x00020003), b);
    return [b, y];
  });
  tick(60);
  for (const [b, y] of drops) close(b.translation().y, y + 0.03, 0.004);
});
