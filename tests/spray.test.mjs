import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Vector3 } from 'three';
import { createSpray, spraySample, deposit } from '../src/materials/spray.js';

const front = (x, y, z = 0) => ({
  role: 'wall',
  localNormal: new Vector3(0, 0, 1),
  localPoint: new Vector3(x, y, z),
});
const panel = (index, x0, x1, z) => ({
  index,
  id: index,
  box: new Box3(new Vector3(x0, 0, z - 0.1), new Vector3(x1, 3, z)),
});

test('a fast pass crosses adjacent panels without marking the opposite face or skipping a tile boundary', () => {
  const refs = [],
    paint = createSpray((s) => refs.push(s));
  const panels = [panel(1, -1, 0, 0), panel(2, 0, 1, 0), panel(3, -1, 1, 0.08)];
  const start = spraySample(front(-0.19, 0.75), 1),
    end = spraySample(front(0.19, 0.75), 1, start);
  paint.raster(start, panels);
  paint.ink.value.clearLayerUpdates();
  paint.raster(end, panels);
  assert.deepEqual([...paint.ink.value.layerUpdates], [0, 1]);
  assert.deepEqual(
    refs.map((r) => r.piece),
    [1, 2],
  );
  const coverage = paint.ink.value.image.data;
  for (let x = -30; x < 30; x++) assert.ok(coverage[120 * 256 + 256 + x + (x < 0 ? 0 : 256 * 255)] > 0);
  const initial = coverage.slice();
  paint.raster(spraySample(front(0.19, 0.75), 1), panels);
  assert.notDeepEqual(coverage, initial);
  paint.clear();
  assert.ok(coverage.every((v) => !v));
  paint.raster(start, panels);
  paint.raster(end, panels);
  assert.deepEqual(coverage, initial);
});

test('a slow sweep covers more than a flick; only sustained flow runs below the spray fan', () => {
  function sweep(dt) {
    const paint = createSpray(() => {}),
      s = spraySample(front(0.4, 0.75), 1);
    paint.raster(spraySample(front(0.74, 0.75), 1, s, dt), []);
    return paint.ink.value.image.data[120 * 256 + 90];
  }
  assert.ok(sweep(0.1) > 3 * sweep(0.02));
  const held = { stroke: { paint: [] } },
    s = spraySample(front(0.52, 0.75), 1);
  for (let i = 0; i < 12; i++) deposit(s, i ? s : null, held, 1 / 60);
  const paint = createSpray(() => {}),
    data = paint.ink.value.image.data;
  for (const stamp of held.stroke.paint) paint.raster(stamp, []);
  assert.ok(!data.subarray(0, 107 * 256).some(Boolean));
  for (let i = 0; i < 120; i++) deposit(s, s, held, 1 / 60);
  for (const stamp of held.stroke.paint) if (stamp.run) paint.raster(stamp, []);
  assert.ok(data.subarray(0, 103 * 256).some((v) => v > 80));
  const end = held.stroke.paint.length;
  for (let i = 0; i < 60; i++) deposit(s, s, held, 1 / 60);
  assert.equal(held.stroke.paint.length, end);
});

test('paint follows the visible face, never an intervening prop, a corner or a jump across a doorway', () => {
  const first = spraySample(front(0.13, 0.6), 1);
  const drawer = spraySample({ ...front(0.16, 0.6), role: 'drawer', piece: 2, id: 1 }, 1, first);
  assert.equal(drawer.x, drawer.x0);
  assert.equal(drawer.chart.piece, 2);
  for (const hit of [
    front(0.15, 0.62, 0.2),
    front(0.75, 0.6),
    { ...front(0.13, 0.63), localNormal: new Vector3(1, 0, 0) },
  ]) {
    const sample = spraySample(hit, 1, first);
    assert.equal(sample.x0, sample.x);
    assert.equal(sample.y0, sample.y);
  }
  assert.ok(spraySample(front(0.13, 0.6), 1.9).r > first.r);
});

test('cloth follows its original yarn; changing material in one pass does not drag paint or drips across', () => {
  const held = { stroke: { paint: [], kind: 'wood' } },
    normal = new Vector3(0, 0, 1);
  const hit = {
    ...front(0.17, 0.61),
    role: 'garment',
    piece: 8,
    id: 5,
    kind: 'fabric',
    localNormal: new Vector3(0, 1, 0),
    paintNormal: normal,
    point: new Vector3(2, 3, 4),
  };
  const cloth = spraySample(hit, 1),
    after = spraySample({ ...hit, point: new Vector3(-1, -2, -3) }, 1, cloth);
  assert.equal(after.chart, cloth.chart);
  assert.equal(after.x, cloth.x);
  assert.equal(after.y, cloth.y);
  for (let i = 0; i < 60; i++) deposit(cloth, i ? cloth : null, held, 1 / 60);
  assert.ok(!held.stroke.paint.some((p) => p.run));
  const wood = spraySample({ ...front(0.24, 0.62), role: 'leg', piece: 9, id: 5, kind: 'wood' }, 1, cloth);
  assert.equal(wood.x, wood.x0);
  for (let i = 0; i < 60; i++) deposit(wood, i ? wood : cloth, held, 1 / 60);
  assert.ok(held.stroke.paint.some((p) => p.run && p.chart === wood.chart));
});

test('a painted face survives a split and rewind without copying the coat to the raw cut or another part', () => {
  const refs = [],
    paint = createSpray((r) => refs.push(r));
  const hit = { ...front(0.19, 0.62), role: 'desk', id: 7, piece: 11 };
  const first = spraySample(hit, 1);
  paint.raster(first, []);
  const initial = paint.ink.value.image.data.slice();
  assert.ok(initial.some(Boolean));
  paint.raster(spraySample({ ...hit, shard: 2 }, 1), []);
  assert.equal(refs.length, 1);
  assert.ok(paint.ink.value.image.data.some((v, i) => v > initial[i]));
  paint.raster(spraySample({ ...hit, shard: 2, cutFace: true }, 1), []);
  paint.raster(spraySample({ ...hit, piece: 12 }, 1), []);
  assert.deepEqual(
    refs.map((r) => [r.piece, r.axis, r.index]),
    [
      [11, 7, 0],
      [11, 8, 1],
      [12, 7, 2],
    ],
  );
  paint.clear();
  paint.raster(first, []);
  assert.deepEqual(paint.ink.value.image.data, initial);
});
