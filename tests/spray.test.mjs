import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { handTools } from '../src/render/hand-tools.js';
import { createSpray, spraySample, deposit } from '../src/materials/spray.js';
import { caps, colors, createCan, shakeDuration } from '../src/materials/spray-kit.js';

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

// Read the actual queued uploads, including directory bytes, at their GPU coordinates.
function surface(attach = () => {}) {
  const pages = [];
  let map, version;
  const paint = createSpray(attach, (x, y, layer, size, data) => {
    const { width, height, depth } = map.image;
    assert.ok(x + size <= width && y + size <= height && layer < depth);
    pages[((layer * height + y) * width) / (size * size) + x / size] = data.slice();
  });
  function flush() {
    paint.prepare();
    if (map !== paint.ink.value) {
      map = paint.ink.value;
      pages.length = 0;
      version = 0;
    }
    if (map.version !== version) {
      map.onUpdate();
      version = map.version;
    }
    return pages;
  }
  function inkAt(x, y, key = 0, col = x >> 6, row = y >> 6) {
    const table = flush()[key >> 8];
    const at = 4 * ((key & 255) * 16 + row * 4 + col);
    const index = new DataView(table.buffer).getUint32(at, true);
    if (!index) return new Uint8Array(4);
    const offset = ((y - row * 64) * 65 + x - col * 64) * 4;
    return pages[index - 1].slice(offset, offset + 4);
  }
  return { paint, flush, inkAt };
}

test('point-blank spray lands at the actual hit without moving off the nozzle or rebounding on a miss', () => {
  const can = handTools(new Map())('spray');
  can.root.position.set(0.15, -0.13, -0.52);
  const hand = new PerspectiveCamera(49, 1.6),
    walk = new PerspectiveCamera(72, 1.6);
  can.drive(0.2, 1, 0.24);
  const plume = can.plume(hand, walk),
    jet = plume.material.uniforms;
  const outlet = can.root.getObjectByName('spray-outlet').getWorldPosition(new Vector3()).project(hand);
  const origin = jet.source.value.clone().project(walk);
  assert.ok(Math.hypot(origin.x - outlet.x, origin.y - outlet.y) < 1e-6);
  assert.equal(jet.range.value, 0.24);
  assert.ok(-jet.source.value.z < 0.24);
  const striking = plume.geometry.instanceCount;
  can.drive(0.25, 1, 0);
  assert.ok(plume.geometry.instanceCount > 0 && plume.geometry.instanceCount < striking);
});

test('a fast pass crosses adjacent panels without marking the opposite face or skipping a tile boundary', () => {
  const refs = [],
    { paint, flush, inkAt } = surface((s) => refs.push(s));
  const panels = [panel(1, -1, 0, 0), panel(2, 0, 1, 0), panel(3, -1, 1, 0.08)];
  const start = spraySample(front(-0.19, 0.75), 1),
    end = spraySample(front(0.19, 0.75), 1, start);
  paint.raster(start, panels);
  flush();
  paint.raster(end, panels);
  assert.deepEqual(
    refs.map((r) => r.piece),
    [1, 2],
  );
  for (let x = -30; x < 30; x++) assert.ok(inkAt(x & 255, 120, refs[Number(x >= 0)].index)[3] > 0);
  const initial = flush().map((page) => page.slice());
  paint.raster(spraySample(front(0.19, 0.75), 1), panels);
  assert.notDeepEqual(flush(), initial);
  paint.clear();
  assert.equal(flush().length, 0);
  paint.raster(start, panels);
  paint.raster(end, panels);
  assert.deepEqual(flush(), initial);
});

test('a slow sweep covers more than a flick; only sustained flow runs below the spray fan', () => {
  function sweep(dt) {
    const { paint, inkAt } = surface(),
      s = spraySample(front(0.4, 0.75), 1);
    paint.raster(spraySample(front(0.74, 0.75), 1, s, dt), []);
    return inkAt(90, 120)[3];
  }
  assert.ok(sweep(0.1) > 3 * sweep(0.02));
  const held = { stroke: { paint: [] } },
    s = spraySample(front(0.52, 0.75), 1);
  for (let i = 0; i < 12; i++) deposit(s, i ? s : null, held, 1 / 60);
  const { paint, inkAt } = surface();
  function below(limit, threshold) {
    for (let y = 0; y < limit; y++)
      for (let x = 0; x < 256; x++) if (inkAt(x, y)[3] > threshold) return true;
    return false;
  }
  for (const stamp of held.stroke.paint) paint.raster(stamp, []);
  assert.ok(!below(107, 0));
  for (let i = 0; i < 120; i++) deposit(s, s, held, 1 / 60);
  for (const stamp of held.stroke.paint) if (stamp.run) paint.raster(stamp, []);
  assert.ok(below(103, 80));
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
    { paint, flush } = surface((r) => refs.push(r));
  const hit = { ...front(0.19, 0.62), role: 'desk', id: 7, piece: 11 };
  const first = spraySample(hit, 1);
  paint.raster(first, []);
  const initial = flush()[0].slice();
  assert.ok(initial.some(Boolean));
  paint.raster(spraySample({ ...hit, shard: 2 }, 1), []);
  assert.equal(refs.length, 1);
  assert.ok(flush()[0].some((v, i) => v > initial[i]));
  paint.raster(spraySample({ ...hit, shard: 2, cutFace: true }, 1), []);
  paint.raster(spraySample({ ...hit, piece: 12 }, 1), []);
  flush();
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
  assert.deepEqual(flush(), [initial]);
});

const setting = (color, cap = 'Classic') => ({
  color: colors.findIndex((c) => c.name === color),
  cap: caps.findIndex((c) => c.name === cap),
});

test('sparse wall directories survive growth, overlapping edge blends, context loss and restart', () => {
  const refs = [],
    { paint, flush, inkAt } = surface((hit) => refs.push(hit.index));
  const wall = [panel(1, 0, 1, 0)],
    corner = front(0.403125, 0.403125);
  const first = spraySample(corner, 1, null, 0.08, setting('Royal Blue'));
  paint.raster(first, wall);
  const blue = inkAt(64, 64);
  assert.ok(blue[2] > 0);
  for (let z = 1; z <= 256; z++) {
    const hit = spraySample(front(0.603125, 0.603125, z), 1, null, 1, setting('White', 'Needle'));
    paint.raster(hit, [panel(z + 1, 0, 1, z)]);
  }
  assert.equal(refs.length, 257);
  assert.ok(paint.bytes < 5 * 1024 * 1024);
  assert.deepEqual(inkAt(64, 64), blue);
  assert.deepEqual([...inkAt(96, 96, refs[256])], [255, 255, 255, 255]);
  paint.raster(spraySample(corner, 1, null, 0.05, setting('Red')), wall);
  flush().length = 0;
  paint.restore();
  const blend = inkAt(64, 64);
  assert.ok(blend[0] > blue[0] && blend[2] < blue[2]);
  for (const [x, y] of [[0, 0], [0, 1], [1, 0]]) assert.deepEqual(inkAt(64, 64, refs[0], x, y), blend);
  assert.deepEqual([...inkAt(96, 96, refs[256])], [255, 255, 255, 255]);
  const high = paint.ink.value;
  let released = false;
  high.addEventListener('dispose', () => {
    released = true;
  });
  paint.clear();
  assert.ok(released);
  assert.equal(paint.bytes, 0);
  assert.equal(paint.layers, 0);
  assert.equal(paint.ink.value.image.depth, 1);
  paint.raster(first, wall);
  assert.deepEqual(inkAt(64, 64), blue);
  assert.deepEqual([...inkAt(96, 96)], [0, 0, 0, 0]);
});

test('more than 256 packed layers keep their first and last small charts addressable', () => {
  const { paint, flush } = surface();
  const color = setting('White', 'Needle');
  for (let piece = 1; piece <= 4097; piece++) {
    const hit = { ...front(0.196875, 0.196875), role: 'desk', piece, id: 1 };
    paint.raster(spraySample(hit, 1, null, 1, color), []);
  }
  const pages = flush(),
    offset = (32 * 65 + 32) * 4;
  assert.ok(paint.ink.value.image.depth <= 256);
  for (const index of [0, 4095, 4096])
    assert.deepEqual([...pages[index].slice(offset, offset + 4)], [255, 255, 255, 255]);
  paint.clear();
  assert.equal(paint.ink.value.image.width, 260);
  assert.equal(paint.ink.value.image.depth, 1);
});

test('overpainting mixes pigments locally; black covers, white restores contrast and replay recovers the first color', () => {
  const { paint, inkAt } = surface(),
    hit = front(0.503125, 0.753125);
  const blue = spraySample(hit, 1, null, 0.6, setting('Royal Blue'));
  paint.raster(blue, []);
  const initial = inkAt(80, 120);
  assert.ok(initial[2] > 230 && initial[0] < 20 && initial[3] > 245);
  const red = spraySample(hit, 1, null, 0.05, setting('Red'));
  paint.raster(red, []);
  const blend = inkAt(80, 120);
  assert.ok(blend[0] > 60 && blend[2] > 80 && blend[2] < initial[2] && blend[3] >= initial[3]);
  paint.raster(spraySample(hit, 1, null, 1, setting('Black')), []);
  assert.deepEqual([...inkAt(80, 120)], [0, 0, 0, 255]);
  paint.raster(spraySample(hit, 1, null, 1, setting('White')), []);
  assert.deepEqual([...inkAt(80, 120)], [255, 255, 255, 255]);
  paint.clear();
  paint.raster(blue, []);
  assert.deepEqual(inkAt(80, 120), initial);
});

test('a needle line stays continuous; cap widths increase through Fat Boy on the surface and at the nozzle', () => {
  const can = handTools(new Map())('spray'),
    eye = new PerspectiveCamera(66, 1.6);
  let prior = 0;
  for (const [cap, profile] of caps.entries()) {
    const selection = { ...setting('Chartreuse'), cap };
    const { paint, inkAt } = surface(),
      from = spraySample(front(0.4, 0.75), 1, null, 1 / 60, selection);
    const to = spraySample(front(0.72, 0.75), 1, from, 0.19, selection);
    paint.raster(to, []);
    for (let x = 64; x < 115; x++) assert.ok(inkAt(x, 120)[3] > 10, profile.name);
    let width = 0;
    for (let y = 0; y < 256; y++) if (inkAt(90, y)[3] > 9) width++;
    assert.ok(width > prior, `${profile.name} ${width} after ${prior}`);
    if (profile.name === 'Needle') assert.ok(width <= 6);
    if (profile.name === 'Fat Boy') assert.ok(width > 30);
    prior = width;
    can.configure(selection);
    can.drive(0.12, 1, 1);
    const jet = can.plume(eye, eye).material.uniforms;
    assert.equal(jet.radius.value, to.r);
    assert.equal(jet.tint.value.getHexString(), 'adff00');
    const next = spraySample(front(0.78, 0.75), 1, to, 1 / 60, setting('Red'));
    assert.equal(next.x0, next.x);
  }
});

test('the mixing ball waits for release, gives way to a fresh line and never rattles solely for a cap change', () => {
  const events = [];
  const can = createCan(
    { shake: (time) => events.push(time), setSpray() {} },
    { rattle: (play) => events.push(play) },
  );
  can.select(setting('Red', 'Fat Boy'), 0);
  can.step(0.2, 0.2, false);
  for (let i = 1; i <= 51; i++) can.step(i / 10, 0.1, true);
  can.release(5.1);
  can.step(5.29, 0.1, false);
  assert.deepEqual(events, []);
  can.step(5.37, 0.08, false);
  assert.deepEqual(events, [5.37, true]);
  assert.ok(can.shaking);
  can.interrupt();
  can.step(5.4, 0.03, true);
  assert.deepEqual(events, [5.37, true, -Infinity, false]);
  assert.ok(!can.shaking);
  can.release(5.4);
  can.select(setting('Royal Blue'), 6);
  can.step(6, 0.01, false);
  assert.deepEqual(events.slice(4), [6, true]);
  can.step(6 + shakeDuration + 0.001, 0.02, false);
  assert.ok(!can.shaking);
  can.select(setting('Pink'), 8);
  can.reset();
  can.step(8, 0.01, false);
  assert.equal(events.length, 6);
});
