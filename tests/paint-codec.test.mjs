import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDelta, packPage, reverseDelta, unpackPage } from '../src/materials/paint-codec.js';

const pixels = 65 * 65;
const length = pixels * 4;

function noise(seed) {
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    bytes[i] = seed >>> 24;
  }
  return bytes;
}

function paint(bytes, first, end, rgba) {
  for (let i = first; i < end; i++) bytes.set(rgba, i * 4);
  return bytes;
}

function guarded(bytes, offset) {
  const storage = new Uint8Array(offset + bytes.length + 7).fill(0xab);
  storage.set(bytes, offset);
  return storage.subarray(offset, offset + bytes.length);
}

function checkStorage(bytes) {
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes.buffer.byteLength, bytes.byteLength);
  assert.ok(bytes.byteLength <= length);
}

function roundTrip(page) {
  const packed = packPage(guarded(page, 1));
  checkStorage(packed);
  const input = guarded(packed, 3);
  const output = guarded(new Uint8Array(length).fill(0xff), 5);
  unpackPage(input, output);
  assert.deepEqual(input, packed);
  assert.deepEqual(new Uint8Array(output.buffer), new Uint8Array(guarded(page, 5).buffer));
  return packed.byteLength;
}

test('raw full-range noise round-trips from a larger backing store', () => {
  assert.equal(roundTrip(noise(42)), length);
});

test('a uniform page fits in one short packet, including transparent black', () => {
  for (const color of [[0, 0, 0, 0], [0, 0, 0, 255], [255, 0, 129, 255]]) {
    assert.ok(roundTrip(paint(new Uint8Array(length), 0, pixels, color)) <= 8);
  }
});

test('mixed literals, two-pixel repeats, row boundaries and a final singleton', () => {
  const page = noise(123);
  paint(page, 0, 2, [12, 0, 0, 12]);
  paint(page, 64, 66, [0, 0, 0, 0]);
  paint(page, 66, 68, [0, 0, 0, 1]);
  paint(page, 68, 950, [10, 20, 30, 40]);
  paint(page, 1001, pixels - 1, [255, 255, 255, 255]);
  assert.ok(roundTrip(page) < 600);
});

test('scattered spray on transparent paint stays sparse', () => {
  const page = new Uint8Array(length);
  for (let i = 0; i < pixels; i += 47) page.set([i % 64, 0, 127, 128], i * 4);
  assert.ok(roundTrip(page) < length / 16);
});

test('identical content needs no history entry regardless of offset', () => {
  const before = noise(5);
  assert.equal(reverseDelta(guarded(before, 1), guarded(before, 2)), null);
});

function undo(before, after) {
  const current = guarded(after, 3);
  const delta = reverseDelta(guarded(before, 1), current);
  checkStorage(delta);
  assert.deepEqual(current, after);
  assert.notEqual(delta.buffer, current.buffer);
  const data = guarded(delta, 5);
  applyDelta(current, data);
  assert.deepEqual(new Uint8Array(current.buffer), new Uint8Array(guarded(before, 3).buffer));
  assert.deepEqual(data, delta);
  return delta.byteLength;
}

test('single-channel, adjacent and distant edits fit in a few bytes on any background', () => {
  for (const before of [noise(77), new Uint8Array(length), new Uint8Array(length).fill(127)]) {
    const after = before.slice();
    for (const index of [0, 1, 64, 65, 2100, pixels - 1]) after[index * 4 + index % 4] ^= 255;
    assert.ok(undo(before, after) < 60);
  }
});

test('dense undo compresses repeated old colors even across alternating edits', () => {
  const before = paint(new Uint8Array(length), 0, pixels, [41, 19, 50, 123]);
  const after = before.slice();
  for (let i = 1; i < pixels; i += 2) after.fill(0, i * 4, i * 4 + 4);
  assert.ok(undo(before, after) < 16);
  assert.ok(undo(new Uint8Array(length), before) < 16);
});

test('unrelated noisy pages do not expand undo storage', () => {
  assert.ok(undo(noise(19), noise(83)) <= length);
});

test('overlapping sprays and erasures rewind in sequence on a reused live page', () => {
  const live = new Uint8Array(length);
  const history = [];
  for (const [start, end, color] of [
    [60, 260, [1, 2, 3, 255]],
    [150, 270, [30, 40, 20, 77]],
    [100, 200, [0, 0, 0, 0]],
    [199, 201, [66, 55, 44, 88]],
    [0, pixels, [0, 0, 0, 0]],
  ]) {
    const previous = live.slice();
    paint(live, start, end, color);
    const delta = reverseDelta(previous.slice(), live);
    checkStorage(delta);
    history.push({ previous, delta });
  }
  for (const { previous, delta } of history.reverse()) {
    applyDelta(live, delta);
    assert.deepEqual(live, previous);
  }
});
