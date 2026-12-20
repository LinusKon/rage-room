import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { nearestSurface } from '../src/game/picking.js';
import { apartmentSight } from '../src/render/sight.js';
import { finishBatches } from '../src/render/finish-batches.js';

function surface(geometry) {
  geometry.computeBoundingBox();
  return new T.Mesh(geometry);
}

test('a grazing ray through a hole keeps the inclusive reach and stable order of coincident faces', () => {
  const ring = surface(new T.RingGeometry(0.25, 0.75).translate(0.5, 0, -1));
  const first = surface(new T.PlaneGeometry().translate(0, 0, -2)),
    second = first.clone();
  const ray = new T.Raycaster(new T.Vector3(0.5, 0, 0), new T.Vector3(-0, 0, -1), 0, 2);
  const nearest = nearestSurface(ray);
  assert.equal(nearest([ring, first, second]).object, first);
  ray.ray.direction.x = 0;
  assert.equal(nearest([ring, second, first]).object, second);
  ray.far = 2 - Number.EPSILON;
  assert.equal(nearest([ring, first, second]), undefined);
  ray.far = 2;
  second.geometry = second.geometry.clone();
  second.geometry.boundingBox.expandByScalar(3);
  // A box containing the origin enters at zero, not at its far face.
  assert.equal(nearest([first, second]).object, second);
});

test('a moving shard can uncover and cover a target without an intervening render', () => {
  const shard = surface(new T.PlaneGeometry().translate(0, 0, -1));
  const wall = surface(new T.PlaneGeometry().translate(0, 0, -2));
  const pick = nearestSurface(new T.Raycaster(new T.Vector3(), new T.Vector3(0, 0, -1)));
  shard.matrixAutoUpdate = false;
  assert.equal(pick([wall, shard]).object, shard);
  shard.matrix.makeTranslation(1, 0, 0);
  shard.matrixWorldNeedsUpdate = true;
  assert.equal(pick([wall, shard]).object, wall);
  shard.matrix.makeTranslation(0, 0, -0.25);
  shard.matrixWorldNeedsUpdate = true;
  assert.equal(pick([wall, shard]).distance, 1.25);
});

test('oblique picks follow parent motion, changing geometry and undo without stale bounds', () => {
  const mesh = surface(new T.PlaneGeometry().translate(3, 0, -2)),
    parent = new T.Group();
  parent.add(mesh);
  const ray = new T.Raycaster(new T.Vector3(1, -1, 0), new T.Vector3(-1, 1, -2).normalize());
  const nearest = nearestSurface(ray),
    targets = [mesh];
  assert.equal(nearest(targets), undefined);
  parent.position.x = -3;
  parent.updateMatrixWorld();
  assert.equal(nearest(targets).distance, ray.intersectObject(mesh)[0].distance);
  mesh.geometry.translate(0, 2, 0);
  assert.equal(nearest(targets), undefined);
  mesh.geometry.translate(0, -2, 0);
  assert.equal(nearest(targets).object, mesh);
  parent.position.x = 0;
  parent.updateMatrixWorld();
  assert.equal(nearest(targets), undefined);
});

test('culling keeps the frustum edge, live shears and shadow casters without moving shared bounds', () => {
  const mesh = surface(new T.BoxGeometry(1, 1, 0.25).translate(1.5, 0, -2)),
    stock = mesh.geometry.boundingBox.clone();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 5),
    sight = apartmentSight([], new T.Group(), [mesh]);
  const frustum = new T.Frustum().setFromProjectionMatrix(camera.projectionMatrix);
  sight.prepare(camera);
  function check() {
    const expected = frustum.intersectsBox(stock.clone().applyMatrix4(mesh.matrix));
    sight.cullSurfaces(false);
    assert.equal(mesh.visible, expected);
    sight.restore();
    assert.ok(mesh.visible && stock.equals(mesh.geometry.boundingBox));
  }
  check();
  mesh.matrix.makeTranslation(0.25, 0, 0);
  check();
  mesh.castShadow = true;
  sight.cullSurfaces(true);
  assert.ok(mesh.visible);
  sight.restore();
  mesh.matrix.elements[4] = -1;
  check();
  mesh.matrix.makeScale(-1.5, 1, 1);
  check();
  mesh.matrix.elements[15] = 2;
  check();
  mesh.matrix.identity();
  check();
});

test('any non-rest matrix component detaches a finish, even before a motion flag; undo remounts it', () => {
  const actors = new T.Group(),
    base = new T.MeshStandardMaterial();
  const parts = [0, 1, 2].map((x) => ({
    apartment: true,
    profile: 'architecture',
    role: 'tile',
    base,
    center: new T.Vector3(x, 0, 0),
    mesh: new T.Mesh(new T.BoxGeometry().translate(x, 0, 0), base),
  }));
  const update = finishBatches(parts, actors),
    tile = parts[1].mesh;
  update();
  const batch = tile.userData.batch,
    indices = tile.geometry.index.count;
  for (let i = 0; i < 16; i++) {
    tile.matrix.elements[i] += Number.EPSILON;
    update();
    assert.ok(tile.visible);
    assert.equal(batch.geometry.drawRange.count, 2 * indices);
    tile.matrix.identity();
    update();
    assert.ok(!tile.visible);
    assert.equal(batch.geometry.drawRange.count, 3 * indices);
  }
});
