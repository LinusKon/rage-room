import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Vector3 } from 'three';
import { createSpray, spraySample } from '../src/materials/spray.js';
import { pageBytes } from '../src/materials/paint-cache.js';

// Decode the sampler like the game, including a changed address and directory
// after a pass switch. No access to the implementation's logical page list.
function surface() {
  const gpu = new Map(), refs = [], log = [];
  let texture, version = -1;
  const paint = createSpray((ref) => {
    log.push(ref.piece);
    refs.push(ref);
  }, (x, y, layer, pitch, pixels) => {
    const n = texture.image.width / pitch;
    const id = (layer * n + y / pitch) * n + x / pitch;
    assert.ok(id >= 0 && id < n * n * texture.image.depth);
    gpu.set(id, pixels.slice());
  });
  function flush(visible, probe) {
    paint.prepare(visible && ((chart) => chart.refs.some(({ piece }) => visible(piece))), probe);
    if (texture !== paint.ink.value) {
      texture = paint.ink.value;
      version = -1;
      gpu.clear();
    }
    if (version !== texture.version) {
      texture.onUpdate();
      version = texture.version;
    }
  }
  function pixel(ref, x = 32, y = 32) {
    let slot = ref.index;
    if (ref.axis === 4) {
      const directory = gpu.get(slot >> 8);
      const j = (slot & 255) * 16 + 4 * (y >> 6) + (x >> 6);
      slot = new DataView(directory.buffer).getUint32(j * 4, true) - 1;
      if (slot < 0) return [0, 0, 0, 0];
    }
    const offset = ((y & 63) * 65 + (x & 63)) * 4;
    return Array.from(gpu.get(slot).subarray(offset, offset + 4));
  }
  return { paint, flush, pixel, refs, log, gpu };
}

const stamp = (piece, color, x = 0.203125, wall = false, cap = 0) => spraySample({
  role: wall ? 'wall' : 'desk', id: piece, piece, localNormal: new Vector3(0, 0, 1),
  localPoint: new Vector3(wall ? x : -x, wall ? 0.203125 : 0.196875, 0),
}, 0.6, null, 1, { cap, color });
const wall = [{ index: 1, id: 1, box: new Box3(new Vector3(0, 0, -0.1), new Vector3(1.6, 1.6, 0)) }];

test('sixteen mixed rewinds restore every byte of old, newly painted and overlapping pages; branch after rewind', () => {
  const { paint, flush, gpu } = surface(), history = [];
  for (let i = 0; i < 24; i++) {
    flush();
    const bytes = new Map(gpu);
    const saved = paint.begin();
    paint.raster(stamp(1, i % 20, 0.403125, true, 3), wall);
    paint.raster(stamp(1, (i + 3) % 20, 0.403125, true, 1), wall);
    for (let j = 0; j < 42; j++) paint.raster(stamp(2 + j, (i + j) % 20), []);
    paint.raster(stamp(100 + i, 6), []);
    paint.finish();
    history.push({ saved, bytes });
    if (history.length > 16) history.shift();
  }
  flush();
  assert.ok(paint.bytes < pageBytes * 4);
  while (history.length) {
    const { saved, bytes } = history.pop();
    paint.undo(saved);
    flush();
    assert.equal(paint.stats().pages, bytes.size);
    for (const [id, data] of bytes) assert.deepEqual(gpu.get(id), data);
    for (const id of gpu.keys()) if (!bytes.has(id)) gpu.delete(id);
  }
  const branch = paint.begin();
  paint.raster(stamp(108, 14), []);
  paint.finish();
  flush();
  assert.deepEqual([...gpu.get(paint.stats().pages - 1).slice(8448, 8452)], [255, 255, 0, 255]);
  paint.undo(branch);
  flush();
  assert.equal(paint.stats().hot, 0);
});

test('a cold wall and later pages return on the very first pass; context loss, offscreen undo and directory holes', () => {
  const { paint, flush, gpu, refs, pixel } = surface();
  paint.begin();
  paint.raster(stamp(1, 14, 0.203125, true), wall);
  for (let i = 2; i <= 640; i++) paint.raster(stamp(i, i % 2 ? 0 : 14), []);
  paint.finish();
  flush((i) => i < 200);
  const initial = pixel(refs[0]);
  assert.deepEqual(initial, [255, 255, 0, 255]);
  const state = paint.begin();
  paint.raster(stamp(1, 6, 0.203125, true), wall);
  paint.raster(stamp(1, 6, 0.603125, true), wall);
  paint.finish();
  flush((i) => i < 200);
  assert.ok(pixel(refs[0])[2] > 220 && pixel(refs[0], 96)[2] > 220);
  flush((i) => i >= 400);
  assert.ok(paint.stats().evictions > 0);
  assert.equal(paint.stats().capacity, 256);
  for (let i = 400; i <= 640; i += 2) assert.deepEqual(pixel(refs[i - 1]), initial);
  paint.undo(state);
  gpu.clear();
  paint.restore();
  flush((i) => i < 200);
  assert.deepEqual(pixel(refs[0]), initial);
  assert.deepEqual(pixel(refs[0], 96), [0, 0, 0, 0]);
  for (let i = 2; i < 200; i += 2) assert.deepEqual(pixel(refs[i - 1]), initial);
  flush(() => true);
  assert.ok(paint.stats().capacity >= 641);
  for (let i = 2; i <= 640; i += 2) assert.deepEqual(pixel(refs[i - 1]), initial);
  const count = paint.stats().uploads;
  flush();
  assert.equal(paint.stats().uploads, count);
});

test('a recovery cube and a large rewind give back excess GPU storage without losing the next view', () => {
  const { paint, flush, pixel, refs } = surface();
  paint.begin();
  paint.raster(stamp(1, 14, 0.203125, true), wall);
  for (let i = 2; i <= 320; i++) paint.raster(stamp(i, 14), []);
  paint.finish();
  const near = (i) => i <= 20, far = (i) => i > 300;
  flush(near);
  const yellow = [255, 255, 0, 255], original = paint.stats().capacity;
  paint.restore();
  flush(() => true, true);
  assert.ok(paint.stats().capacity > original);
  assert.deepEqual(pixel(refs[319]), yellow);
  flush(far, true);
  flush(near);
  assert.equal(paint.stats().capacity, original);
  assert.deepEqual(pixel(refs[0]), yellow);
  assert.deepEqual(pixel(refs[1]), yellow);
  const state = paint.begin();
  for (let i = 321; i <= 1100; i++) paint.raster(stamp(i, 6), []);
  paint.finish();
  flush();
  assert.ok(paint.stats().capacity >= 1101);
  paint.undo(state);
  flush(far);
  assert.equal(paint.stats().capacity, original);
  assert.deepEqual(pixel(refs[319]), yellow);
  flush(near);
  assert.deepEqual(pixel(refs[0]), yellow);
});

test('an empty corner takes no GPU slot but accepts paint later and rewinds to transparent', () => {
  const { paint, flush, refs, pixel } = surface();
  const dot = (x) => spraySample({ role: 'desk', id: 1, piece: 1,
    localNormal: new Vector3(0, 0, 1), localPoint: new Vector3(-x, x, 0) },
    0.6, null, 1, { color: 14, cap: 0 });
  paint.begin();
  // The tip reaches both edges of a tile but misses their common corner.
  paint.raster(dot(0.39), []);
  for (let i = 2; i < 300; i++) paint.raster(stamp(i, 6), []);
  paint.finish();
  flush(() => true);
  const corner = refs.find((r) => r.piece === 1 && r.localPoint.x < -0.4 && r.localPoint.y > 0.4);
  assert.equal(corner.index, -1);
  const state = paint.begin();
  paint.raster(dot(0.603125), []);
  paint.finish();
  flush(() => true);
  assert.deepEqual(pixel(corner), [255, 255, 0, 255]);
  paint.undo(state);
  flush(() => true);
  if (corner.index >= 0) assert.deepEqual(pixel(corner), [0, 0, 0, 0]);
  paint.begin();
  paint.raster(dot(0.603125), []);
  paint.finish();
  flush(() => true);
  assert.deepEqual(pixel(corner), [255, 255, 0, 255]);
});

test('recolouring never reorders a chart above a cut; a rewound chart cannot shadow a new branch', () => {
  const { paint, log } = surface();
  paint.begin();
  paint.raster(stamp(1, 0), [], 0);
  paint.finish();
  const second = paint.begin();
  paint.raster(stamp(2, 6), [], 1);
  paint.raster(stamp(1, 6), [], 1);
  paint.finish();
  log.length = 0;
  paint.replay(['cut', 'chip'], (h) => log.push(h));
  assert.deepEqual(log, [1, 'cut', 2, 'chip']);
  paint.undo(second);
  paint.begin();
  paint.raster(stamp(3, 14), [], 2);
  paint.finish();
  log.length = 0;
  paint.replay(['cut', 'chip'], (h) => log.push(h));
  assert.deepEqual(log, [1, 'cut', 'chip', 3]);
});
