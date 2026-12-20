import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { prepareApartment } from '../scripts/prepare.mjs';
import { gunzipSync, inflateSync } from 'node:zlib';
import * as T from 'three';
import { packRigidSurfaces, readPackedGeometry } from '../src/game/packed-geometry.js';
import { fracturePiece } from '../src/physics/breakup.js';

async function loadPair() {
  const box = new T.BoxGeometry(1.68, 0.039, 0.78, 3, 1, 2),
    { position, normal, uv } = box.attributes,
    vertices = position.count,
    indices = box.index.count;
  const buffer = new ArrayBuffer(vertices * 32 + indices * 4);
  const data = new Float32Array(buffer, 0, 8 * vertices);
  for (let i = 0; i < vertices; i++) {
    data.set([position.getX(i), position.getY(i), position.getZ(i), normal.getX(i), normal.getY(i),
      normal.getZ(i), uv.getX(i), uv.getY(i)], 8 * i);
  }
  new Uint32Array(buffer, vertices * 32).set(box.index.array);
  const part = { file: 'stock', offset: 0, vertices, indices },
    sky = { ...part };
  await readPackedGeometry([part, sky], () => buffer, (p) => p === sky);
  return [part.geometry, sky.geometry];
}

test('the unlit street retains full precision UVs, silhouette and triangle order', async () => {
  const [lit, street] = await loadPair();
  assert.deepEqual(street.index.array, lit.index.array);
  for (const name of ['position', 'uv']) {
    const a = lit.attributes[name], b = street.attributes[name];
    for (let i = 0; i < a.count; i++)
      for (let k = 0; k < a.itemSize; k++) assert.equal(b.getComponent(i, k), a.getComponent(i, k));
  }
});

const archive = new URL('../content/apartment/flat.json', import.meta.url);
const packed = { skip: !existsSync(archive) && 'apartment not installed' };
let dir, prepared;
test.before(() => {
  if (packed.skip) return;
  dir = mkdtempSync(join(tmpdir(), 'rage-room-'));
  prepareApartment(fileURLToPath(new URL('.', archive)), dir);
  prepared = pathToFileURL(join(dir, 'flat.json'));
});
test.after(() => {
  if (dir) rmSync(dir, { recursive: true });
});
function buffer(file, sealed) {
  const data = readFileSync(new URL(file, prepared));
  const bytes = sealed ? data : gunzipSync(data);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

test('a first ray through plaster hits the original textured brick and the opened mesh is writable', packed, async () => {
  const { pieces } = JSON.parse(readFileSync(prepared));
  const raw = JSON.parse(readFileSync(archive)).pieces;
  const i = pieces.findIndex((p) => !p.shard && p.role === 'brick');
  const brick = pieces[i], original = raw[i];
  await readPackedGeometry([brick], buffer);
  await readPackedGeometry([original], (file) => gunzipSync(readFileSync(new URL(file, archive))).buffer);
  const g = brick.geometry, source = original.geometry;
  source.computeBoundingBox();
  assert.deepEqual(g.boundingBox, source.boundingBox);
  const centre = g.boundingBox.getCenter(new T.Vector3());
  const ray = new T.Raycaster(centre.clone().addScalar(1), new T.Vector3(-1, -1, -1).normalize());
  const expected = ray.intersectObject(new T.Mesh(source), false)[0];
  const hit = ray.intersectObject(new T.Mesh(g), false)[0];
  assert.deepEqual(hit.point, expected.point);
  assert.deepEqual(hit.normal, expected.normal);
  assert.deepEqual(hit.uv, expected.uv);
  assert.deepEqual(g.index.array, source.index.array);
  const { position } = g.attributes;
  assert.deepEqual(position.array, source.attributes.position.array);
  position.setZ(hit.face.a, 0.16);
  assert.equal(position.getZ(hit.face.a), Math.fround(0.16));
});

test('the prepared room keeps every triangle, shard parent and UV byte across archive boundaries', packed, async () => {
  const { pieces } = JSON.parse(readFileSync(prepared));
  const raw = JSON.parse(readFileSync(archive)).pieces;
  const groups = await readPackedGeometry(pieces, buffer);
  const next = new Map();
  for (const p of raw) {
    if (!p.shard) continue;
    p.ordinal = next.get(p.part) ?? 0;
    next.set(p.part, p.ordinal + 1);
  }
  for (const [file, entries] of Map.groupBy(raw.entries(), ([, p]) => p.file)) {
    const data = gunzipSync(readFileSync(new URL(file, archive)));
    let lastRun, cuts;
    for (const [i, p] of entries) {
      const end = p.offset + 32 * p.vertices + 4 * p.indices;
      if (p.shard) {
        const row = groups.get(p.part).rows[p.ordinal];
        assert.equal(row.parent, raw[p.parentShard]?.ordinal);
        if (lastRun !== row.run) {
          lastRun = row.run;
          cuts = inflateSync(lastRun.compressed);
        }
        assert.ok(cuts.subarray(row.offset, row.offset + 32 * row.vertices + 4 * row.indices)
          .equals(data.subarray(p.offset, end)), p.name);
      } else {
        const g = pieces[i].geometry;
        const xyz = g.attributes.position.array;
        const faces = g.index.array;
        assert.ok(data.subarray(p.offset, p.offset + 32 * p.vertices)
          .equals(Buffer.from(xyz.buffer, xyz.byteOffset, xyz.byteLength)), p.name);
        assert.equal(faces.length, p.indices);
        for (let j = 0; j < p.indices; j++)
          if (faces[j] !== data.readUInt32LE(end - 4 * (p.indices - j))) assert.fail(`Mismatched index on ${p.name}`);
      }
    }
  }
});

test('subdividing compact stock preserves the high paint ID, UVs and bare cut faces', async () => {
  const [stock] = await loadPair();
  const n = stock.attributes.position.count;
  stock.setAttribute('outside', new T.BufferAttribute(new Uint8Array(n).fill(1), 1));
  stock.setAttribute('partId', new T.BufferAttribute(new Uint16Array(n).fill(771), 1));
  const part = { index: 771, kind: 'wood', role: 'desk', apartment: true, axis: 0,
    mesh: new T.Mesh(stock), size: new T.Vector3(1.68, 0.039, 0.78) };
  const cut = () => fracturePiece(part, { point: new T.Vector3(0.23, 0, 0), seed: 84, kind: 'wood' }, 3);
  const before = cut();
  packRigidSurfaces([null, part]);
  const after = cut();
  assert.equal(after.length, 3);
  for (const [i, g] of after.entries()) {
    assert.deepEqual(g.index.array, before[i].index.array);
    for (const name of ['position', 'uv', 'normal', 'partId', 'outside'])
      assert.deepEqual(g.attributes[name].array, before[i].attributes[name].array);
    assert.ok(g.attributes.outside.array.includes(0) && g.attributes.outside.array.includes(1));
    assert.ok(g.attributes.partId.array.every((id) => id === part.index));
  }
});
