import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { readPackedGeometry, cutCache } from '../src/game/packed-geometry.js';
import { exposeCuts } from '../src/physics/porcelain.js';

function pack() {
  const source = [],
    files = new Map();
  function add(spec, values, triangles, vertices = values.length / 8) {
    const { file } = spec,
      prior = files.get(file) ?? new ArrayBuffer(0),
      offset = prior.byteLength;
    const data = new ArrayBuffer(offset + vertices * 32 + triangles.length * 4);
    new Uint8Array(data).set(new Uint8Array(prior));
    new Float32Array(data, offset, vertices * 8).set(values);
    new Uint32Array(data, offset + vertices * 32).set(triangles);
    files.set(file, data);
    const p = { ...spec, offset, vertices, indices: triangles.length };
    source.push(p);
    return p;
  }
  return { add, read: () => readPackedGeometry(source, (file) => files.get(file)) };
}

const triangle = new Float32Array([
  0, -0, 0, 0, 0, 1, 0, 0,
  1, 0, 0, 0, 0, 1, 1, 0,
  0, 1, 0, 0, 0, 1, 0.37, 1,
]);

test('packed indices exclude primitive restart, without retaining the original streams', async () => {
  const { add, read } = pack();
  const small = add({ file: 0 }, triangle, [65534, 1, 0], 65535);
  const large = add({ file: 0 }, triangle, [65536, 65535, 2], 65537);
  await read();
  const a = small.geometry,
    b = large.geometry;
  assert.deepEqual(a.index.array, new Uint16Array([65534, 1, 0]));
  assert.deepEqual(b.index.array, new Uint32Array([65536, 65535, 2]));
  assert.equal(a.attributes.position.array.buffer.byteLength, 65535 * 32);
  assert.equal(b.index.array.buffer.byteLength, 12);
  assert.deepEqual(b.attributes.position.array.subarray(0, triangle.length), triangle);
});

test('cold cuts retain manifest order, nested parents, seam masks and hull samples across files', async () => {
  const { add, read } = pack();
  const faces = [0, 1, 2, 0, 3, 1, 0, 2, 3, 1, 3, 2];
  const cell = (z) => [...triangle, 0, 0, z, 0, 0, 1, 0, 1];
  const spec = { file: 1, shard: true, part: 99 };
  add(spec, cell(1), faces, 65535);
  add({ file: 1 }, triangle, [0, 1, 2]);
  spec.file = 2;
  add(spec, cell(-1), faces);
  add({ ...spec, parentShard: 0 }, triangle, [2, 1, 0]);
  add({ ...spec, parentShard: 3 }, triangle, [2, 0, 1]);
  add({ ...spec, parentShard: 0 }, triangle, [1, 2, 0]);
  const group = (await read()).get(99),
    cache = cutCache(),
    part = { index: 311 };
  let exposed = false;
  group.finish = (cuts) => {
    exposed = true;
    exposeCuts({ boundingBox: new T.Box3(new T.Vector3(0, 0, -1)) }, cuts);
  };
  cache.pack(part.index, group);
  cache.bind(part);
  assert.equal(part.cutCount, 2);
  assert.equal(exposed, false);
  const [a, b] = part.cuts;
  assert.equal(a.attributes.position.getZ(3), 1);
  assert.equal(b.attributes.position.getZ(3), -1);
  assert.deepEqual(a.index.array.subarray(0, 3), new Uint32Array([65535, 65536, 65537]));
  assert.deepEqual(a.attributes.outside.array.slice(-3), new Uint8Array(3));
  assert.equal(a.attributes.outside.getX(3), 1);
  assert.deepEqual(a.userData.hullIndices, new Uint32Array([65534, 1, 2, 3]));
  const [one, two] = a.userData.children;
  assert.deepEqual(one.attributes.position.array, triangle);
  assert.equal(one.attributes.partId.getX(2), 311);
  assert.deepEqual(one.index.array, new Uint16Array([2, 1, 0]));
  assert.deepEqual(two.index.array, new Uint16Array([1, 2, 0]));
  assert.deepEqual(one.userData.children[0].index.array, new Uint16Array([2, 0, 1]));
});

test('reticle warming evicts dormant cuts but preserves live pane identity until rewind', async () => {
  const { add, read } = pack();
  for (let part = 1; part <= 12; part++) add({ file: 0, shard: true, part }, triangle, [2, 1, 0]);
  const cache = cutCache(),
    pane = { index: 1 },
    other = { index: 2 };
  for (const [index, group] of await read()) {
    cache.pack(index, group);
    cache.bind(index === 1 ? pane : index === 2 ? other : { index });
  }
  const eager = { index: 13 },
    generated = [new T.BoxGeometry()];
  cache.set(13, generated);
  cache.bind(eager);
  let warmed;
  cache.prepare = (part, cuts) => (warmed = cuts);
  cache.warm(1);
  const first = pane.cuts;
  assert.equal(first, warmed);
  cache.split(1, first);
  const old = other.cuts;
  for (let i = 3; i <= 12; i++) cache.warm(i);
  assert.notEqual(other.cuts, old);
  cache.clear();
  assert.equal(pane.cuts, first);
  assert.equal(eager.cuts, generated);
  cache.release(1);
  assert.notEqual(pane.cuts, first);
  assert.deepEqual(pane.cuts[0].attributes.position.array, triangle);
});
