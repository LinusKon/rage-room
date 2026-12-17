import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import * as T from 'three';
import { paneFragments, paneCracks, paneLimit } from '../src/physics/panes.js';

// The apartment packs a hard normal and UV per face into the position stream.
// Give adjacent faces different UVs even at coincident corners.
function pane(d) {
  const source = new T.BoxGeometry(...(d === 0 ? [0.006, 1.395, 0.82] : [0.82, 1.395, 0.006])).translate(
    -2.365,
    1.6875,
    -2.1,
  );
  const { position, normal } = source.attributes,
    geometry = new T.BufferGeometry();
  const buffer = new T.InterleavedBuffer(new Float32Array(24 * 8), 8);
  for (const [key, size, offset] of [
    ['position', 3, 0],
    ['normal', 3, 3],
    ['uv', 2, 6],
  ])
    geometry.setAttribute(key, new T.InterleavedBufferAttribute(buffer, size, offset));
  for (let j = 0; j < 24; j++) {
    const a = new T.Vector3().fromBufferAttribute(position, j),
      n = new T.Vector3().fromBufferAttribute(normal, j);
    buffer.array.set([...a, ...n, ...uv(a, n)], 8 * j);
  }
  geometry.setIndex(source.index);
  geometry.computeBoundingBox();
  geometry.setAttribute('outside', new T.BufferAttribute(new Uint8Array(24).fill(1), 1));
  const mesh = new T.Mesh(geometry);
  mesh.matrix.makeRotationY(0.7).setPosition(1, 0, -1);
  return { kind: 'glass', role: 'window', index: 9645, mesh };
}
function uv(a, n) {
  return [a.x + a.y + n.x - n.z, a.y + a.z + n.y + n.z];
}
function strike(p, d, side = 1) {
  const { min, max } = p.mesh.geometry.boundingBox;
  const localPoint = min
    .clone()
    .lerp(max, 0.31)
    .setComponent(d, (side > 0 ? max : min).getComponent(d));
  return {
    seed: 128,
    localPoint,
    localNormal: new T.Vector3().setComponent(d, side),
    point: localPoint.clone().applyMatrix4(p.mesh.matrix),
  };
}

function partition(p, chunks) {
  const { min, max } = p.mesh.geometry.boundingBox,
    size = max.clone().sub(min);
  const walls = new Map();
  let volume = 0;
  for (const g of chunks) {
    const { position, normal, uv: tex, partId, outside } = g.attributes;
    const corners = Array.from({ length: position.count }, (_, j) =>
      new T.Vector3().fromBufferAttribute(position, j),
    );
    const edges = new Set();
    let solid = 0;
    for (let i = 0; i < g.index.count; i += 3) {
      const ids = [g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2)];
      const [a, b, c] = ids.map((j) => corners[j]);
      const face = new T.Triangle(a, b, c),
        dir = face.getNormal(new T.Vector3());
      solid += a.dot(b.clone().cross(c)) / 6;
      const skin = [0, 1, 2].some((k) =>
        [min, max].some((pt) => [a, b, c].every((x) => x.getComponent(k) === pt.getComponent(k))),
      );
      for (let l = 0; l < 3; l++) {
        const j = ids[l],
          pt = corners[j],
          n = new T.Vector3().fromBufferAttribute(normal, j);
        assert.ok(p.mesh.geometry.boundingBox.containsPoint(pt));
        assert.equal(partId.getX(j), p.index);
        assert.equal(outside.getX(j), skin ? 1 : 0);
        assert.ok(n.dot(dir) > 0.99999, 'normal follows face winding');
        if (skin) {
          const [u, v] = uv(pt, n);
          assert.ok(Math.abs(tex.getX(j) - u) < 1e-6 && Math.abs(tex.getY(j) - v) < 1e-6);
        }
        const x = pt.toArray().join(),
          y = corners[ids[(l + 1) % 3]].toArray().join();
        assert.notEqual(x, y);
        if (!edges.delete(y + '>' + x)) {
          assert.ok(!edges.has(x + '>' + y));
          edges.add(x + '>' + y);
        }
      }
      if (!skin) {
        const key = [a, b, c]
          .map((pt) => pt.toArray().join())
          .sort()
          .join('/');
        if (!walls.has(key)) walls.set(key, dir);
        else {
          assert.ok(dir.dot(walls.get(key)) < -0.99999, 'opposing wall');
          walls.delete(key);
        }
      }
    }
    assert.equal(edges.size, 0, 'watertight shard');
    assert.ok(solid > 0);
    volume += solid;
  }
  assert.equal(walls.size, 0, 'every internal triangle has a matching opposite');
  assert.ok(Math.abs(volume - size.x * size.y * size.z) < 1e-9, 'volume preserved');
}

test('packed X and Z panes break into nested fans at the bind-space impact and flare towards the exit', () => {
  for (const d of [0, 2])
    for (const side of [-1, 1]) {
      const p = pane(d),
        hit = strike(p, d, side),
        chunks = paneFragments(p, hit, paneLimit);
      partition(p, chunks);
      const seated = chunks.filter((g) => g.userData.seated);
      assert.ok(seated.length >= 3 && seated.length < chunks.length / 3);
      const vertices = paneCracks(p, hit).geometry.attributes.position;
      const projected = new Set();
      const key = (pt) =>
        pt
          .toArray()
          .filter((_, k) => k !== d)
          .join();
      for (let j = 0; j < vertices.count; j++)
        projected.add(key(new T.Vector3().fromBufferAttribute(vertices, j)));
      for (const g of chunks) {
        const { position } = g.attributes,
          n = position.count / 6;
        for (let j = 0; j < n; j++)
          assert.ok(
            projected.has(key(new T.Vector3().fromBufferAttribute(position, j + (side > 0 ? n : 0)))),
            'first crack reaches the actual break vertices',
          );
      }
      const radius = (point) =>
        Math.hypot(...point.toArray().map((x, k) => (k === d ? 0 : x - hit.localPoint.getComponent(k))));
      let tips = 0;
      for (const chunk of chunks) {
        const { position } = chunk.attributes;
        const a = new T.Vector3().fromBufferAttribute(position, 0);
        if (radius(a) > 1e-6) continue;
        tips++;
        const b = new T.Vector3().fromBufferAttribute(position, 1),
          c = new T.Vector3().fromBufferAttribute(position, 4);
        assert.ok(radius(b) < 0.15 && radius(c) < 0.15, 'fine central shards');
        assert.ok(side * (radius(b) - radius(c)) > 0, 'exit wider than entry');
      }
      assert.ok(tips >= 6 && tips < chunks.length / 2);
    }
});

test('limited fracture budgets retain corners and near-edge impacts produce closed shards', () => {
  const p = pane(0),
    hit = strike(p, 0);
  hit.localPoint.copy(p.mesh.geometry.boundingBox.max);
  for (const limit of [2, 3, 4, 8, 12, 23, 24, 40, paneLimit]) {
    const pieces = paneFragments(p, hit, limit);
    assert.ok(pieces.length >= 2 && pieces.length <= limit);
    partition(p, pieces);
  }
});

test('replays agree through a transformed mesh and the seed changes the crack paths', () => {
  const p = pane(2),
    hit = strike(p, 2);
  const coords = (h) => paneFragments(p, h, 24).map((g) => g.attributes.position.array);
  const result = coords(hit);
  assert.deepEqual(coords({ ...hit, localPoint: undefined }), result);
  assert.notDeepEqual(coords({ ...hit, seed: hit.seed + 1 }), result);
});

test('tile corner impacts keep a bonded outside ring and all four corners, even at minimum budget', () => {
  const p = { ...pane(2), kind: 'ceramic', role: 'tile' },
    hit = strike(p, 2);
  hit.localPoint.copy(p.mesh.geometry.boundingBox.max);
  assert.deepEqual(paneFragments(p, hit, 11), []);
  for (const limit of [12, 16]) {
    const chunks = paneFragments(p, hit, limit);
    partition(p, chunks);
    for (const g of chunks) {
      const rim = g.boundingBox,
        box = p.mesh.geometry.boundingBox;
      const touches =
        rim.min.x === box.min.x ||
        rim.min.y === box.min.y ||
        rim.max.x === box.max.x ||
        rim.max.y === box.max.y;
      assert.equal(!!g.userData.seated, touches);
    }
  }
});

const flat = new URL('../content/apartment/flat.json', import.meta.url);
test(
  'the packed chamfered shower screen and both bathroom finishes retain their mapped skin',
  { skip: !existsSync(flat) && 'apartment not built' },
  async () => {
    const { pieces, compression } = JSON.parse(await readFile(flat, 'utf8'));
    for (const texture of ['TBathReeded.webp', 'TBathTerrazzo.webp', 'TBathFaience.webp']) {
      const spec = pieces.find(
        (p) => !p.shard && p.texture === texture && (p.role === 'tile' || p.role === 'showerScreen'),
      );
      const file = await readFile(new URL(spec.file, flat));
      const mesh = compression === 'gzip' ? gunzipSync(file) : file;
      const start = mesh.byteOffset + spec.offset;
      const data = mesh.buffer.slice(start, start + spec.vertices * 32 + spec.indices * 4);
      const stream = new T.InterleavedBuffer(new Float32Array(data, 0, spec.vertices * 8), 8),
        g = new T.BufferGeometry();
      for (const [name, n, k] of [
        ['position', 3, 0],
        ['normal', 3, 3],
        ['uv', 2, 6],
      ])
        g.setAttribute(name, new T.InterleavedBufferAttribute(stream, n, k));
      g.setIndex(new T.BufferAttribute(new Uint32Array(data, spec.vertices * 32), 1));
      g.computeBoundingBox();
      const p = { ...spec, index: spec.part, mesh: new T.Mesh(g) },
        size = g.boundingBox.getSize(new T.Vector3());
      const d = size.toArray().indexOf(Math.min(...size.toArray())),
        h = strike(p, d);
      const fragments = paneFragments(p, h, spec.role === 'tile' ? 16 : paneLimit);
      assert.ok(fragments.some((q) => q.userData.seated) && fragments.some((q) => !q.userData.seated));
      if (spec.role === 'showerScreen') assert.ok(paneCracks(p, h));
      // Interpolate the unbroken face independently at the strike.
      const ray = new T.Raycaster(h.localPoint.clone().add(h.localNormal), h.localNormal.clone().negate());
      const original = ray.intersectObject(p.mesh)[0].uv;
      const uv = new T.Vector2().fromBufferAttribute(fragments[0].attributes.uv, 3);
      assert.ok(uv.distanceTo(original) < 1e-5);
    }
  },
);

test('non-panes, missing triangles, distorted corners, prior breaks and exhausted budgets fall back intact', () => {
  const p = pane(0),
    hit = strike(p, 0);
  assert.deepEqual(paneFragments(p, hit, 1), []);
  assert.deepEqual(paneFragments({ ...p, role: 'bottle' }, hit, 24), []);
  for (const g of [
    new T.BoxGeometry(),
    new T.BoxGeometry(1, 0.006, 1),
    new T.PlaneGeometry(),
    new T.CylinderGeometry(),
  ])
    assert.deepEqual(paneFragments({ ...p, mesh: new T.Mesh(g) }, hit, 24), []);
  for (const edit of [
    (g) => g.index.setX(0, g.index.getX(1)),
    (g) => g.attributes.position.setY(3, 1.55),
    (g) => g.attributes.outside.setX(1, 0),
  ]) {
    const q = pane(0);
    edit(q.mesh.geometry);
    assert.deepEqual(paneFragments(q, hit, 24), []);
  }
});
