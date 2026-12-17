import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { controls } from '../src/game/controls.js';

function send(target, type, props) {
  target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));
}
function key(code, down = true, props) {
  send(window, down ? 'keydown' : 'keyup', { code, ...props });
}
function pointer(target, type, id = 1, props) {
  send(target, type, {
    pointerId: id,
    pointerType: id === 1 ? 'mouse' : 'touch',
    isPrimary: id !== 3,
    button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
    clientX: 50,
    clientY: 50,
    movementX: 0,
    movementY: 0,
    ...props,
  });
}
function surface() {
  const captured = new Set();
  return Object.assign(new EventTarget(), {
    style: {},
    firstElementChild: { style: {} },
    focus() {},
    getRootNode: () => document,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    setPointerCapture: (id) => captured.add(id),
    releasePointerCapture: (id) => captured.delete(id),
    hasPointerCapture: (id) => captured.has(id),
  });
}
function scene(t, yaw = 0) {
  globalThis.document = new EventTarget();
  globalThis.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: true }) });
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  const canvas = surface(),
    pad = surface();
  canvas.closest = () => ({ querySelector: () => pad });
  const camera = new PerspectiveCamera(),
    size = new Vector3(1, 1.2, 0.5);
  const desk = { size, box: new Box3().setFromCenterAndSize(new Vector3(0, 0.6, -1.6), size) };
  const room = {
    bindPose: new Matrix4().makeRotationY(yaw).setPosition(0, 1.5, 0),
    parts: [desk],
    box: [-3, 3, -4, 2],
  };
  const state = { live: true, continuous: false, moves: 0, events: [] };
  const input = controls({
    canvas,
    room,
    camera,
    live: () => state.live,
    continuous: () => state.continuous,
    shoot: (x, y) => state.events.push([x, y]),
    release: () => state.events.push('up'),
    unlock() {},
    change() {},
    move() {
      state.moves++;
    },
    footstep() {},
  });
  input.reset();
  function tick(n = 1, hz = 60) {
    for (let i = 0; i < n; i++) input.step(1 / hz);
  }
  return { canvas, pad, camera, desk, state, input, feet: input.feet, tick };
}

for (const [yaw, hz] of [
  [0.016, 30],
  [-0.12, 60],
  [0.44, 120],
]) {
  test(`holding forward at yaw ${yaw} stops on the original ray, then backs out at ${hz} Hz`, (t) => {
    const { desk, feet, tick, state, input } = scene(t, yaw);
    key('KeyW');
    tick(hz, hz);
    const contact = feet.clone(),
      moves = state.moves;
    assert.ok(Math.abs(contact.x - contact.z * Math.tan(yaw)) < 1e-9);
    const clearance = desk.box.distanceToPoint(contact.clone().setY(0.6));
    assert.ok(clearance >= input.radius && clearance < input.radius + 1e-6);
    tick(hz * 4, hz);
    assert.deepEqual(feet, contact);
    assert.equal(state.moves, moves);
    key('KeyW', false);
    key('KeyS');
    tick(1, hz);
    assert.ok(feet.z > contact.z);
    key('KeyS', false);
    const released = feet.clone();
    tick(hz, hz);
    assert.deepEqual(feet, released);
  });
}

test('release in open space stops that frame; changing keys replaces the heading', (t) => {
  const { feet, tick } = scene(t);
  key('KeyW');
  tick(20);
  key('KeyW', false);
  const pos = feet.clone();
  tick(30);
  assert.deepEqual(feet, pos);
  key('KeyD');
  tick(12);
  key('KeyD', false);
  key('KeyS');
  const right = feet.clone();
  tick();
  assert.ok(right.x > pos.x && feet.x === right.x && feet.z > right.z);
  key('KeyW');
  const opposed = feet.clone();
  tick(10);
  assert.deepEqual(feet, opposed);
});

test('a deliberate second movement key lets the player step around a desk', (t) => {
  const { feet, tick } = scene(t);
  key('KeyW');
  tick(60);
  assert.equal(feet.x, 0);
  key('KeyA');
  tick(40);
  key('KeyA', false);
  assert.ok(feet.x < -0.7 && feet.z < -1.165);
  const x = feet.x;
  tick(30);
  assert.equal(feet.x, x);
  assert.ok(feet.z < -1.9);
});

test('a glancing pass cannot skip the rounded corner between two clear endpoints', (t) => {
  const { feet, desk, input } = scene(t, -Math.PI / 4);
  const gap = (input.radius - 0.0001) / Math.SQRT2;
  feet.set(0.5 + gap - 0.02, 1.5, -1.35 + gap + 0.02);
  const before = feet.clone();
  key('KeyW');
  input.step(0.1);
  assert.ok(feet.x > before.x && feet.x < 0.5 + gap);
  assert.ok(Math.abs(desk.box.distanceToPoint(feet.clone().setY(0.6)) - input.radius) < 1e-6);
});

test('one diagonal stick vector stops at contact and can immediately reverse', (t) => {
  const { feet, pad, tick, input } = scene(t);
  pointer(pad, 'pointerdown', 2, { clientX: 56, clientY: 20 });
  tick(60);
  const contact = feet.clone();
  assert.ok(Math.abs(contact.z + 1.35 - input.radius) < 1e-6);
  assert.ok(Math.abs(contact.x + contact.z * 0.2) < 1e-9);
  tick(120);
  assert.deepEqual(feet, contact);
  pointer(pad, 'pointermove', 2, { clientX: 44, clientY: 80 });
  tick();
  assert.ok(feet.x < contact.x && feet.z > contact.z);
  pointer(pad, 'pointermove', 2);
  const stopped = feet.clone();
  tick(30);
  assert.deepEqual(feet, stopped);
});

test('turning away from an oblique wall contact allows an immediate sidestep', (t) => {
  const { feet, input, tick } = scene(t, 0.08);
  key('KeyS');
  tick(120);
  const contact = feet.clone();
  assert.ok(Math.abs(contact.z - 2 + input.radius) < 1e-6);
  assert.ok(Math.abs(contact.x - contact.z * Math.tan(0.08)) < 1e-9);
  tick(120);
  assert.deepEqual(feet, contact);
  key('KeyS', false);
  key('KeyD');
  tick();
  assert.ok(feet.x > contact.x && feet.z < contact.z);
});

test('keyboard and analog movement cannot revive after halt or loss of focus/capture', (t) => {
  const { feet, tick, state, pad, input } = scene(t);
  for (const cancel of [
    () => send(window, 'blur'),
    () => key('MetaLeft', true, { metaKey: true }),
    () => {
      state.live = false;
      input.halt();
      state.live = true;
    },
    () => send(window, 'pagehide'),
  ]) {
    input.reset();
    key('KeyD');
    tick(5);
    cancel();
    const pos = feet.clone();
    key('KeyD', true, { repeat: true });
    tick(15);
    assert.deepEqual(feet, pos);
    key('KeyD', false);
  }
  for (const [target, type] of [
    [pad, 'lostpointercapture'],
    [pad, 'pointercancel'],
    [window, 'pointerup'],
    [pad, 'pointermove'],
  ]) {
    input.reset();
    pointer(pad, 'pointerdown', 2, { clientY: 20 });
    tick(15);
    assert.ok(feet.z < -0.2);
    const pos = feet.clone();
    pointer(target, type, 2, { buttons: 0, clientY: 20 });
    tick(30);
    assert.deepEqual(feet, pos);
    assert.equal(pad.firstElementChild.style.transform, '');
    assert.equal(pad.hasPointerCapture(2), false);
  }
});

test('lock acquisition is not a hit; a locked hold can aim and releases exactly once', (t) => {
  const { canvas, state, camera } = scene(t);
  state.continuous = true;
  canvas.requestPointerLock = () => {
    document.pointerLockElement = canvas;
    send(document, 'pointerlockchange');
  };
  pointer(canvas, 'pointerdown');
  pointer(canvas, 'pointerup');
  assert.deepEqual(state.events, []);
  pointer(canvas, 'pointerdown');
  assert.deepEqual(state.events, [[0.5, 0.5]]);
  pointer(canvas, 'pointermove', 1, { movementX: 30 });
  assert.ok(camera.rotation.y < -0.05);
  key('Space', false);
  assert.deepEqual(state.events, [[0.5, 0.5]]);
  pointer(canvas, 'pointerup');
  assert.deepEqual(state.events, [[0.5, 0.5], 'up']);
  pointer(canvas, 'pointerdown');
  document.pointerLockElement = null;
  send(document, 'pointerlockchange');
  pointer(canvas, 'pointerup');
  assert.deepEqual(state.events, [[0.5, 0.5], 'up', [0.5, 0.5], 'up']);
});

test('touch holds aim independently of the movement pad and end on capture loss', (t) => {
  const { pad, canvas, state, camera } = scene(t);
  state.continuous = true;
  pointer(pad, 'pointerdown', 2, { clientY: 20 });
  pointer(canvas, 'pointerdown', 3);
  pointer(canvas, 'pointermove', 3, { clientX: 80 });
  assert.ok(camera.rotation.y < -0.05);
  pointer(pad, 'pointerup', 2);
  assert.deepEqual(state.events, [[0.5, 0.5]]);
  pointer(canvas, 'lostpointercapture', 3);
  pointer(canvas, 'pointerup', 3);
  assert.deepEqual(state.events, [[0.5, 0.5], 'up']);
  pointer(canvas, 'pointerdown', 2);
  pointer(canvas, 'pointercancel', 2);
  assert.deepEqual(state.events, [[0.5, 0.5], 'up', [0.5, 0.5], 'up']);
});

test('Space ignores auto-repeat, stops on interruption and cannot fire through the menu', (t) => {
  const { input, state, canvas } = scene(t);
  state.continuous = true;
  for (const cancel of [() => key('Space', false), () => send(window, 'blur'), input.halt]) {
    state.events.length = 0;
    key('Space');
    key('Space', true, { repeat: true });
    assert.deepEqual(state.events, [[0.5, 0.5]]);
    cancel();
    key('Space', false);
    assert.deepEqual(state.events, [[0.5, 0.5], 'up']);
  }
  state.live = false;
  key('Space');
  pointer(canvas, 'pointerdown', 2);
  pointer(canvas, 'pointerup', 2);
  assert.deepEqual(state.events, [[0.5, 0.5], 'up']);
});

test('single actions stay on tap or Space; dragging never counts as a tap', (t) => {
  const { canvas, state } = scene(t);
  pointer(canvas, 'pointerdown', 2);
  pointer(canvas, 'pointermove', 2, { clientX: 30 });
  pointer(canvas, 'pointerup', 2);
  pointer(canvas, 'pointerdown', 2);
  assert.deepEqual(state.events, []);
  pointer(canvas, 'pointerup', 2);
  key('Space');
  key('Space', true, { repeat: true });
  key('Space', false);
  assert.deepEqual(state.events, [
    [0.5, 0.5],
    [0.5, 0.5],
  ]);
});

test('a denied lock gives one fallback tap, unless input was halted in the meantime', (t) => {
  const { canvas, state, input } = scene(t);
  state.continuous = true;
  canvas.requestPointerLock = () => {};
  pointer(canvas, 'pointerdown');
  pointer(canvas, 'pointerup');
  input.halt();
  send(document, 'pointerlockerror');
  assert.deepEqual(state.events, []);
  pointer(canvas, 'pointerdown');
  pointer(canvas, 'pointerup');
  send(document, 'pointerlockerror');
  assert.deepEqual(state.events, [[0.5, 0.5], 'up']);
});
