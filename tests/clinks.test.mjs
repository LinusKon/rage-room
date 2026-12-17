import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import { createClinks, earPan } from '../src/physics/clinks.js';

const box = [-3, 3, -2, 2];
test('stereo follows the ear rather than the room X axis', () => {
  const camera = new T.PerspectiveCamera();
  camera.position.set(1, 1.65, 0);
  camera.lookAt(-2, 1.65, 0);
  camera.updateMatrixWorld();
  assert.ok(Math.abs(earPan({ x: -2, z: 0 }, camera, box)) < 1e-6);
  const point = { x: 1, z: -1 };
  assert.ok(earPan(point, camera, box) > 0.99);
  camera.lookAt(2, 1.65, 0);
  camera.updateMatrixWorld();
  assert.ok(earPan(point, camera, box) < -0.99);
});

test('real rebounds decay, expire, suppress the simultaneous break and rewind their remaining allowance', async (t) => {
  await R.init();
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  t.after(() => world.free());
  const floor = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0, -0.1, 0));
  world.createCollider(R.ColliderDesc.cuboid(3, 0.1, 2), floor);
  const b = world.createRigidBody(R.RigidBodyDesc.dynamic());
  world.createCollider(R.ColliderDesc.ball(0.1).setMass(0.45), b);
  const heard = [],
    kinds = new Map(),
    incoming = new WeakMap(),
    part = { id: 7, kind: 'glass', size: new T.Vector3(0.2, 0.2, 0.2) };
  const track = createClinks({ land: (...args) => heard.push(args) }, null, box);
  const frame = (breaking = new Map()) => {
    incoming.set(b, new T.Vector3().copy(b.linvel()));
    world.step();
    track.sample(world, incoming, kinds);
    track.finish(breaking);
  };
  function drop(breaking) {
    b.setTranslation({ x: -1, y: 0.36, z: 0 }, true);
    b.setLinvel({ x: 0, y: -3, z: 0 }, true);
    for (let i = 0; i < 20; i++) frame(breaking);
  }
  track.arm(b, part);
  drop(new Map([[7, true]]));
  assert.equal(heard.length, 0);
  drop();
  assert.equal(heard.length, 1);
  assert.equal(heard[0][0], 'glass');
  assert.ok(heard[0][2] < 0);
  const state = track.snapshot();
  drop();
  drop();
  drop();
  assert.equal(heard.length, 3);
  assert.ok(heard[0][1] > heard[1][1] && heard[1][1] > heard[2][1]);
  track.restore(state);
  drop();
  drop();
  drop();
  assert.equal(heard.length, 5);
  track.arm(b, part);
  for (let i = 0; i < 120; i++) frame();
  drop();
  assert.equal(heard.length, 5);
  kinds.set(floor.handle, 'fabric');
  track.arm(b, part);
  drop();
  assert.equal(heard[5][0], 'fabric');
  assert.ok(heard[5][1] < heard[0][1]);
});
