import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { createDents } from '../src/physics/metal.js';

// Two separately UV-mapped triangles in apartment coordinates. The diagonal
// has duplicated endpoints, as it does on hard-edged, packed metal panels.
function door() {
  const g = new T.BufferGeometry();
  const v = new T.InterleavedBuffer(
    new Float32Array([
      1, 1, -4, 0, 0, 1, 0, 0, 2, 1, -4, 0, 0, 1, 1, 0, 2, 2, -4, 0, 0, 1, 1, 1, 1, 1, -4, 0, 0, 1, 1, 0, 2,
      2, -4, 0, 0, 1, 0, 1, 1, 2, -4, 0, 0, 1, 1, 1,
    ]),
    8,
  );
  for (const [key, size, start] of [
    ['position', 3, 0],
    ['normal', 3, 3],
    ['uv', 2, 6],
  ]) {
    g.setAttribute(key, new T.InterleavedBufferAttribute(v, size, start));
  }
  g.setAttribute('outside', new T.BufferAttribute(new Uint8Array(6).fill(1), 1));
  g.setAttribute('partId', new T.BufferAttribute(new Uint16Array(6).fill(491), 1));
  g.setIndex([0, 1, 2, 3, 4, 5]);
  g.addGroup(0, 3, 0);
  g.addGroup(3, 3, 1);
  const mesh = new T.Mesh(g);
  mesh.matrixAutoUpdate = false;
  return { mesh, fit: new T.Matrix4() };
}

function blow({ fit }, x, y, stage = 1) {
  return {
    point: new T.Vector3(x, y, -4).applyMatrix4(fit),
    inward: new T.Vector3(0, 0, -1).transformDirection(fit),
    stage,
  };
}

// Query the actual displaced triangles, not a secondary hit record or a shader.
function depth(part, x, y) {
  const { mesh, fit } = part;
  mesh.matrix.copy(fit);
  mesh.updateMatrixWorld(true);
  const { point, inward } = blow(part, x, y);
  const ray = new T.Raycaster(point.addScaledVector(inward, -1), inward);
  const [contact] = ray.intersectObject(mesh);
  assert.ok(contact, 'surface must remain closed under the ray');
  return contact.distance - 1;
}

test('a sparse panel gains a local depression, raised lip and smooth lighting across the UV split', () => {
  const part = door(),
    dents = createDents();
  dents.hit(part, blow(part, 1.5, 1.5));
  assert.ok(depth(part, 1.5, 1.5) > 0.012);
  assert.ok(depth(part, 1.557, 1.5) < -0.001);
  assert.ok(Math.abs(depth(part, 1.61, 1.5)) < 1e-6);
  const {
    index,
    groups,
    attributes: { position, normal, uv, partId, outside },
    boundingBox,
  } = part.mesh.geometry;
  assert.ok(boundingBox.min.z < -4.012 && boundingBox.max.z > -3.999);
  assert.ok(position.count < 1500, 'one blow should not tile the whole door');
  assert.equal(groups[1].start, groups[0].count);
  assert.equal(groups[1].start + groups[1].count, index.count);
  const seams = [new Map(), new Map()],
    n = new T.Vector3();
  for (const { start, count, materialIndex } of groups) {
    for (let k = start; k < start + count; k++) {
      const i = index.getX(k),
        x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i);
      assert.equal(outside.getX(i), 1);
      assert.equal(partId.getX(i), 491);
      assert.ok(Math.abs(uv.getX(i) - (materialIndex ? 2 - x : x - 1)) < 1e-6);
      assert.ok(Math.abs(uv.getY(i) - (y - 1)) < 1e-6);
      n.fromBufferAttribute(normal, i);
      assert.ok(Math.abs(n.length() - 1) < 1e-5 && n.z > 0);
      if (x === y) seams[materialIndex].set(x, [z, n.x, n.y, n.z]);
    }
  }
  assert.deepEqual(seams[0], seams[1]);
  assert.ok(
    [...seams[0]].some(([x, [, nx, ny]]) => x > 1.5 && nx < -0.15 && ny < -0.15),
    'slope faces into the bowl',
  );
});

test('separate blows survive motion and exact history replay without touching shared source buffers', () => {
  const part = door(),
    dents = createDents(),
    other = new T.Mesh(part.mesh.geometry);
  const original = other.geometry;
  let sourceDisposed = false;
  original.addEventListener('dispose', () => {
    sourceDisposed = true;
  });
  part.fit.makeRotationY(0.63).setPosition(1, 0.2, -0.3);
  const a = blow(part, 1.74, 1.27),
    b = blow(part, 1.21, 1.73, 2);
  dents.hit(part, a);
  const first = part.mesh.geometry;
  let disposed = 0;
  first.addEventListener('dispose', () => disposed++);
  dents.hit(part, b);
  assert.equal(disposed, 1);
  const second = part.mesh.geometry;
  second.addEventListener('dispose', () => disposed++);
  assert.ok(depth(part, 1.74, 1.27) > 0.012);
  part.fit.makeRotationX(-0.35).setPosition(-0.4, 1, 0.7);
  assert.ok(depth(part, 1.74, 1.27) > 0.012 && depth(part, 1.21, 1.73) > 0.015);
  assert.equal(other.geometry.attributes.position.count, 6);
  assert.equal(other.geometry.attributes.position.getZ(0), -4);
  dents.clear();
  dents.clear();
  assert.equal(disposed, 2);
  assert.equal(sourceDisposed, false);
  assert.equal(part.mesh.geometry, original);
  assert.ok(Math.abs(depth(part, 1.74, 1.27)) < 1e-6);
  dents.hit(part, a);
  dents.hit(part, b);
  assert.deepEqual(part.mesh.geometry.attributes.position.array, second.attributes.position.array);
  assert.deepEqual(part.mesh.geometry.attributes.normal.array, second.attributes.normal.array);
});

test('repeated contact deepens then limits the dent without pulling in the opposite wall', () => {
  const part = {
    mesh: new T.Mesh(new T.BoxGeometry(1, 1, 0.3).translate(1.5, 1.5, -4.15)),
    fit: new T.Matrix4(),
  };
  const dents = createDents();
  dents.hit(part, blow(part, 1.5, 1.5));
  const initial = depth(part, 1.5, 1.5);
  for (let stage = 2; stage <= 12; stage++) {
    const hit = blow(part, 1.5, 1.5, stage);
    hit.point.z -= depth(part, 1.5, 1.5);
    dents.hit(part, hit);
  }
  const final = depth(part, 1.5, 1.5);
  assert.ok(final > initial + 0.003 && final < 0.05);
  assert.ok(part.mesh.geometry.attributes.position.count < 2000);
  const ray = new T.Raycaster(new T.Vector3(1.5, 1.5, -5), new T.Vector3(0, 0, 1));
  assert.ok(Math.abs(ray.intersectObject(part.mesh)[0].distance - 0.7) < 1e-6);
});
