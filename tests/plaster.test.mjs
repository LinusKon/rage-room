import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { createPlaster, plasterContact } from '../src/physics/plaster.js';
import { createJoints, stageKey } from '../src/physics/joints.js';
import { debris } from '../src/physics/debris.js';

function wall(index, x) {
  const mesh = new T.Mesh(new T.BoxGeometry(1, 2, 0.16).translate(x, 1, 0));
  return {
    mesh,
    box: new T.Box3().setFromObject(mesh),
    role: 'wall',
    kind: 'ceramic',
    apartment: true,
    index,
    id: index + 40,
  };
}
function strike(p, hits, x, z = 0.08) {
  const h = { piece: p.index, localPoint: new T.Vector3(x, 1.1, z) };
  h.plaster = plasterContact(p, h, hits);
  h.stage = 1 + hits.filter((other) => stageKey(other) === stageKey(h)).length;
  hits.push(h);
  return h;
}
function height(p, x, side = 1) {
  const ray = new T.Raycaster(new T.Vector3(x, 1.1, side), new T.Vector3(0, 0, -side));
  return ray.intersectObject(p.mesh)[0].point.z;
}

test('successive contacts erode physical layers only on the struck side and undo reproduces the exact crater', () => {
  const p = wall(301, 0),
    hits = [],
    marks = [],
    plaster = createPlaster([p], { add: (h) => marks.push(h) });
  const original = p.mesh.geometry,
    face = height(p, 0),
    other = height(p, 0, -1);
  plaster.mark(strike(p, hits, 0));
  plaster.flush();
  const first = height(p, 0);
  assert.ok(first < face - 0.01 && first > face - 0.019);
  const before = p.mesh.geometry.attributes.position.array.slice();
  for (let i = 0; i < 4; i++) plaster.mark(strike(p, hits, 0.012, height(p, 0.012)));
  plaster.flush();
  assert.ok(height(p, 0) < face - 0.05 && height(p, 0) > face - 0.065);
  assert.ok(
    height(p, 0.105) < face - 0.022 && height(p, 0.105) > face - 0.036,
    'the next brick is still seated',
  );
  assert.ok(Math.abs(height(p, 0.42) - face) < 1e-9);
  assert.ok(Math.abs(height(p, 0, -1) - other) < 1e-9);
  assert.equal(strike(p, hits, 0.35).stage, 1);
  assert.equal(strike(p, hits, 0, other).stage, 1);
  assert.equal(marks.at(-1).stage, 5);
  plaster.clear();
  assert.equal(p.mesh.geometry, original);
  assert.equal(height(p, 0), face);
  plaster.mark(hits[0]);
  plaster.flush();
  assert.deepEqual(p.mesh.geometry.attributes.position.array, before);
  assert.ok(p.mesh.geometry.attributes.uv.array.every(Number.isFinite));
  assert.equal(p.mesh.geometry.attributes.partId.getX(30), 301);
});

test('a crater spans a panel seam with no step, without scarring the other wall or a loose section', () => {
  const left = wall(1, -0.5),
    right = wall(2, 0.5),
    loose = wall(3, 0.5),
    parallel = wall(4, 0.5);
  parallel.box.translate(new T.Vector3(0, 0, -0.19));
  loose.loose = true;
  const seen = [],
    plaster = createPlaster([left, right, loose, parallel], { add: (h) => seen.push(h.piece) });
  const contact = strike(left, [], -0.014);
  plaster.mark(contact);
  plaster.flush();
  assert.deepEqual(seen, [1, 2]);
  assert.ok(height(right, 0.005) < 0.072);
  assert.ok(Math.abs(height(left, -0.000001) - height(right, 0.000001)) < 0.00001);
  assert.ok(height(right, 0.32) > 0.079);
  // Undoing something else after the right section falls must reapply
  // the mark to its fragments, but never to the already-loose section.
  plaster.clear();
  seen.length = 0;
  right.loose = true;
  plaster.mark(contact);
  plaster.flush();
  assert.deepEqual(seen, [1, 2]);
});

// Upper and lower centre panels on the apartment's back wall (P103/P109).
// Their true border cuts across a brick course, not along a bed joint.
function backPanel(index, y) {
  const g = new T.BoxGeometry(4.4 / 3, 1.37, 0.16).translate(0, y, -4.73);
  const stream = new T.InterleavedBuffer(new Float32Array(24 * 8), 8);
  for (const [name, size, start] of [
    ['position', 3, 0],
    ['normal', 3, 3],
    ['uv', 2, 6],
  ]) {
    const src = g.attributes[name];
    for (let i = 0; i < 24; i++)
      for (let d = 0; d < size; d++) stream.array[8 * i + start + d] = src.getComponent(i, d);
    g.setAttribute(name, new T.InterleavedBufferAttribute(stream, size, start));
  }
  const mesh = new T.Mesh(g);
  return {
    mesh,
    box: new T.Box3().setFromObject(mesh),
    role: 'wall',
    kind: 'ceramic',
    apartment: true,
    index,
    id: index,
  };
}

test('re-hits on opposite sides of a recessed joint deepen one patch; mortar and alternating headers have real relief', () => {
  const lower = backPanel(103, 0.685),
    upper = backPanel(109, 2.055),
    panels = [lower, upper];
  const plaster = createPlaster(panels, { add() {} }),
    hits = [];
  const pick = (p, x, y) =>
    new T.Raycaster(new T.Vector3(x, y, -3.8), new T.Vector3(0, 0, -1)).intersectObject(p.mesh)[0];
  for (const [i, p] of [lower, upper, lower, upper].entries()) {
    const contact = pick(p, 0.02, p === lower ? 1.368 : 1.372);
    const h = {
      piece: p.index,
      localPoint: contact.point,
      wallFace: p.mesh.geometry.attributes.wallFace?.getX(contact.face.a),
    };
    h.plaster = plasterContact(p, h, hits);
    h.stage = 1 + hits.filter((other) => stageKey(other) === stageKey(h)).length;
    assert.equal(h.stage, i + 1);
    hits.push(h);
    plaster.mark(h);
    plaster.flush();
  }
  const depth = (x, y) => -4.65 - pick(y < 1.37 ? lower : upper, x, y).point.z;
  assert.ok(depth(-0.04, 1.32) > depth(0.08, 1.32) + 0.004);
  assert.ok(depth(0.08, 1.4) > depth(-0.04, 1.4) + 0.004);
  assert.ok(depth(0.02, 1.36) > depth(0.02, 1.32) + 0.004);
  assert.ok(Math.abs(depth(0.02, 1.369999) - depth(0.02, 1.370001)) < 0.00001);
  const across = new T.Raycaster(new T.Vector3(0.02, 1.368, -4.656), new T.Vector3(0, 1, 0), 0, 0.004);
  assert.equal(across.intersectObject(upper.mesh).length, 0, 'no side face sticking out through the crater');
  const before = panels.map((p) => p.mesh.geometry.attributes.position.array);
  plaster.clear();
  for (const h of hits) plaster.mark(h);
  plaster.flush();
  for (const [i, p] of panels.entries())
    assert.deepEqual(p.mesh.geometry.attributes.position.array, before[i]);
});

test('the first exposed brick stays in its partition; clay rubble falls out of the wall and rewinds', async (t) => {
  const p = Object.assign(wall(1, 0), { profile: 'architecture', partition: true });
  const hits = [],
    joints = createJoints(new Map([[p.id, [p]]])),
    plaster = createPlaster([p], { add() {} });
  const scene = new T.Scene(),
    chips = await debris(scene, [-2.2, 2.2, -4.65, 8.85, 2.74]);
  t.after(() => chips.world.free());
  const saved = chips.snapshot();
  for (let i = 1; i <= 6; i++) {
    const h = strike(p, hits, 0, height(p, 0));
    Object.assign(h, { id: p.id, kind: p.kind, point: h.localPoint, seed: 192 + i, nx: 1, nz: 0 });
    const released = joints.release(p, h);
    assert.equal(released.has(p), i === 6);
    if (released.size) break;
    plaster.mark(h);
    plaster.flush();
    if (i === 3) {
      chips.emit(h, 0);
      const { bodies } = chips.snapshot();
      assert.ok(bodies.some((b) => b.color.r > b.color.g * 2 && b.size.z > 0.01));
      assert.ok(bodies.some((b) => b.color.r < b.color.g * 2 && b.size.x > 0.03));
      for (const b of bodies) assert.ok(chips.world.getRigidBody(b.handle).translation().z > p.box.max.z);
      assert.ok(chips.active(0.35) > 0);
      for (let j = 0; j < 45; j++) chips.step();
      assert.ok(chips.lowest < 0.09);
      chips.restore(saved);
      assert.equal(chips.size, 0);
      assert.equal(chips.active(0.35), 0);
    }
  }
  // Over a doorway the return faces down. Chips mustn't start inside the
  // lintel or spray up into it just because the camera looks upwards.
  const mesh = new T.Mesh(new T.BoxGeometry(1, 0.605, 0.16).translate(0.16, 2.4375, 0.93));
  const lintel = { ...p, mesh, box: new T.Box3().setFromObject(mesh) };
  const point = new T.Vector3(0.16, lintel.box.min.y, 0.93);
  const hit = {
    point,
    localPoint: point,
    piece: lintel.index,
    stage: 2,
    seed: 19,
    kind: 'ceramic',
    nx: 0,
    nz: -1,
  };
  hit.plaster = plasterContact(lintel, hit, []);
  createPlaster([lintel], { add() {} }).mark(hit);
  chips.emit(hit, 0);
  for (const b of chips.snapshot().bodies) {
    const body = chips.world.getRigidBody(b.handle);
    assert.ok(body.translation().y < point.y && body.linvel().y < 0);
  }
});
