import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import R from '@dimforge/rapier3d-compat';
import { createUndo } from '../src/physics/undo.js';

function noise(length, seed) {
  return Uint8Array.from({ length }, () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24);
}

function snapshot(count, physics) {
  return {
    physics: { chips: { physics, bodies: [{ born: count }] }, cuts: new Set([count]) },
    cloth: new Float32Array([count, -count]),
    count,
  };
}

test('sixteen exact checkpoints survive shifted tables, eviction and a new branch', () => {
  const undo = createUndo(),
    table = noise(32773, 1);
  function shifted(i) {
    const gap = (i * 13) % 79;
    const bytes = new Uint8Array(3 + gap + table.length).subarray(3);
    bytes.set(table.subarray(0, 1711));
    bytes.set(table.subarray(1711), 1711 + gap);
    bytes[i * 71] ^= i;
    bytes[bytes.length - 1] = i;
    return snapshot(i, bytes);
  }
  function rewind(i) {
    const state = undo.pop();
    assert.deepEqual(state, shifted(i));
    state.physics.chips.physics.fill(0); // The caller no longer owns any history base.
  }
  for (let i = 0; i < 23; i++) undo.push(shifted(i));
  assert.equal(undo.length, 16);
  assert.ok(undo.bytes < 2 * table.length);
  for (let i = 22; i >= 19; i--) rewind(i);
  undo.push(shifted(30));
  undo.push(shifted(31));
  rewind(31);
  rewind(30);
  for (let i = 18; i >= 7; i--) rewind(i);
  assert.equal(undo.pop(), undefined);
  assert.equal(undo.bytes, 0);
});

test('empty, short, identical and unrelated worlds round-trip without storage growth; clear releases the base', () => {
  const undo = createUndo();
  const originals = [0, 1, 15, 16, 16, 17, 4096, 4097, 0, 8193, 8193].map((n) => noise(n, n));
  for (const [i, bytes] of originals.entries()) undo.push(snapshot(i, bytes.slice()));
  assert.ok(undo.bytes <= originals.reduce((sum, bytes) => sum + bytes.length, 0));
  for (let i = originals.length - 1; i >= 0; i--) assert.deepEqual(undo.pop(), snapshot(i, originals[i]));
  undo.push(snapshot(1, noise(4096, 9)));
  undo.push(snapshot(2, noise(4096, 9)));
  undo.clear();
  assert.equal(undo.length, 0);
  assert.equal(undo.bytes, 0);
  assert.equal(undo.pop(), undefined);
  undo.push(snapshot(3, noise(5, 1)));
  assert.deepEqual(undo.pop(), snapshot(3, noise(5, 1)));
});

test('Rapier restores every byte, handle and contact world across body addition and removal', async (t) => {
  await R.init();
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  t.after(() => world.free());
  const undo = createUndo(),
    moving = [],
    expected = [],
    pushes = [],
    pops = [];
  const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
  // A room-scale static broad phase plus a changing set of loose pieces.
  for (let z = 0; z < 48; z++) {
    const row = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0, -0.1, z));
    for (let x = 0; x < 64; x++) world.createCollider(R.ColliderDesc.cuboid(0.49, 0.1, 0.49).setTranslation(x, 0, 0), row);
  }
  function add(i) {
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(i % 32, 0.1, Math.floor(i / 32)));
    world.createCollider(R.ColliderDesc.ball(0.1), body);
    moving.push(body);
  }
  for (let i = 0; i < 96; i++) add(i);
  let raw = 0;
  for (let i = 0; i < 16; i++) {
    if (i % 3 === 1) world.removeRigidBody(moving.shift());
    else add(96 + i);
    world.step();
    const bytes = world.takeSnapshot(),
      last = moving.at(-1);
    raw += bytes.length;
    expected.push({ digest: digest(bytes), count: world.colliders.len(), handle: last.handle, position: last.translation() });
    const state = snapshot(i, bytes);
    const start = performance.now();
    undo.push(state);
    if (i) pushes.push(performance.now() - start);
  }
  const stored = undo.bytes;
  assert.ok(stored < raw / 2);
  while (expected.length) {
    const saved = expected.pop();
    const start = performance.now();
    const bytes = undo.pop().physics.chips.physics;
    if (expected.length) pops.push(performance.now() - start);
    assert.equal(digest(bytes), saved.digest);
    const restored = R.World.restoreSnapshot(bytes);
    try {
      assert.equal(restored.colliders.len(), saved.count);
      assert.deepEqual(restored.getRigidBody(saved.handle).translation(), saved.position);
      restored.step();
    } finally {
      restored.free();
    }
  }
  const median = (times) => times.sort((a, b) => a - b)[7].toFixed(2);
  t.diagnostic(`${raw} raw, ${stored} stored bytes; median push ${median(pushes)} ms, pop ${median(pops)} ms`);
});
