import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { addOvenLining, brittleRelease, createBrittleDetails } from '../src/physics/brittle.js';
import { turnPorcelain, exposeCuts } from '../src/physics/porcelain.js';
import { finishBatches } from '../src/render/finish-batches.js';
import { createPaneWaves, paneCracks, paneFragments, paneLimit, releasePane } from '../src/physics/panes.js';

test('the rounded profile has continuous highlights across a split UV seam, with no chord halfway around each edge', () => {
  const tube = new T.CylinderGeometry(0.072, 0.072, 0.16, 16, 1, true).toNonIndexed();
  tube.computeVertexNormals();
  tube.computeBoundingBox();
  tube.setIndex(Array.from({ length: tube.attributes.position.count }, (_, i) => i));
  turnPorcelain(tube, true);
  const { position, normal, uv } = tube.attributes,
    seam = [];
  for (let i = 0; i < position.count; i++) {
    const p = new T.Vector3().fromBufferAttribute(position, i);
    p.y = 0;
    assert.ok(Math.abs(p.length() - 0.072) < 0.00008);
    assert.ok(p.normalize().dot(new T.Vector3().fromBufferAttribute(normal, i)) > 0.999);
    if (Math.abs(p.x) < 1e-5 && p.z > 0.99) seam.push(uv.getX(i));
  }
  assert.ok(seam.includes(0) && seam.includes(1));
});

test('a chipped rim keeps the intact highlight across the boundary of two remaining cells', () => {
  const ring = (start, angle, segments) => {
    const g = new T.CylinderGeometry(0.12, 0.12, 0.2, segments, 1, true, start, angle).toNonIndexed();
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
    g.setAttribute(
      'outside',
      new T.Uint8BufferAttribute(new Uint8Array(g.attributes.position.count).fill(1), 1),
    );
    return g;
  };
  const whole = ring(0, Math.PI * 2, 16),
    cells = [ring(0, Math.PI, 8), ring(Math.PI, Math.PI, 8)];
  turnPorcelain(whole, false);
  exposeCuts(whole, cells, true);
  for (const {
    attributes: { position, normal },
  } of cells)
    for (let i = 0; i < position.count; i++) {
      const radial = new T.Vector3().fromBufferAttribute(position, i).setY(0).normalize();
      assert.ok(radial.dot(new T.Vector3().fromBufferAttribute(normal, i)) > 0.9999);
    }
});
test('only the interior of the break loses its glaze, never the exposed wall of the cup', () => {
  const cut = (x) => {
    const g = box([0.1, 0.1, 0.1], [x, 0, 0]);
    g.setAttribute('outside', new T.Uint8BufferAttribute(new Uint8Array(24).fill(1), 1));
    return g;
  };
  const a = cut(-0.05),
    b = cut(0.05);
  exposeCuts(box([0.2, 0.1, 0.1]), [a, b]);
  for (const g of [a, b]) {
    const { position, normal, outside } = g.attributes;
    for (let i = 0; i < position.count; i++)
      assert.equal(
        outside.getX(i),
        Math.abs(normal.getX(i)) === 1 && Math.abs(position.getX(i)) < 1e-6 ? 0 : 1,
      );
  }
});

test('a welded crust keeps its paint separate from both sides of the broken loaf', () => {
  const cell = (side) => {
    const g = new T.BufferGeometry();
    const stream = new T.InterleavedBuffer(
      new Float32Array([0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, side, 0, 1, 1]),
      5,
    );
    g.setAttribute('position', new T.InterleavedBufferAttribute(stream, 3, 0));
    g.setAttribute('uv', new T.InterleavedBufferAttribute(stream, 2, 3));
    g.setAttribute('outside', new T.Uint8BufferAttribute([1, 1, 1, 1], 1));
    g.setAttribute('partId', new T.Uint16BufferAttribute([421, 421, 421, 421], 1));
    g.setIndex([0, side > 0 ? 1 : 2, side > 0 ? 2 : 1, 0, 1, 3, 1, 2, 3, 2, 0, 3]);
    g.computeVertexNormals();
    return g;
  };
  const halves = [cell(1), cell(-1)];
  exposeCuts(box([2, 2, 2]), halves);
  for (const [j, g] of halves.entries()) {
    const { outside, normal, partId, uv, position } = g.attributes;
    for (const [k, i] of g.index.array.entries()) {
      assert.equal(outside.getX(i), Number(k >= 3));
      assert.equal(partId.getX(i), 421);
      if (k < 3) {
        assert.equal(normal.getY(i), j ? 1 : -1);
        assert.equal(uv.getX(i), position.getX(i));
      }
    }
  }
});

test('a raised board leaves an actual gap in the combined draw, and undo restores its original tint and surface', () => {
  const actors = new T.Group(),
    parts = [-0.3, 0, 0.3].map((z, i) => {
      const base = new T.MeshStandardMaterial({
        map: new T.Texture(),
        color: new T.Color(0.3 + i * 0.1, 0.2, 0.1),
      });
      base.defines.PARQUET = 1;
      return {
        profile: 'architecture',
        apartment: true,
        role: 'tile',
        center: new T.Vector3(0, 0, z + 0.6),
        base,
        mesh: new T.Mesh(box([1, 0.02, 0.3], [0, 0, z]), base),
      };
    });
  for (const p of parts) p.base.map = parts[0].base.map;
  const refresh = finishBatches(parts, actors);
  function update() {
    for (const p of parts) p.mesh.visible = !p.shards;
    refresh();
    actors.updateMatrixWorld();
  }
  const ray = new T.Raycaster(new T.Vector3(0, 1, 0), new T.Vector3(0, -1, 0));
  update();
  const contact = () => ray.intersectObject(actors)[0];
  assert.ok(Math.abs(contact().object.geometry.attributes.color.getX(contact().face.a) - 0.4) < 1e-6);
  parts[1].shards = [];
  update();
  assert.equal(contact(), undefined);
  ray.ray.origin.z = 0.3;
  assert.ok(contact());
  parts[1].shards = null;
  update();
  ray.ray.origin.z = 0;
  assert.ok(contact());
  assert.ok(ray.intersectObject(parts[1].mesh).length);
});

test('a remeshed panel leaves the batch without shifting the next panel; undo and detachment keep one surface', () => {
  const actors = new T.Group(),
    base = new T.MeshStandardMaterial();
  const parts = [-0.5, 0, 0.5].map((x) => {
    const center = new T.Vector3(x, 0, 0),
      mesh = new T.Mesh(box([0.46, 1, 0.03], center.toArray()), base);
    actors.add(mesh);
    return { profile: 'architecture', apartment: true, role: 'tile', base, mesh, center };
  });
  const refresh = finishBatches(parts, actors);
  const probe = (x) => new T.Raycaster(new T.Vector3(x, 0.11, 1), new T.Vector3(0, 0, -1));
  const hits = (x) => actors.children.filter((m) => m.visible && probe(x).intersectObject(m).length);
  const middle = parts[1],
    stock = middle.mesh.geometry;
  refresh();
  actors.updateMatrixWorld();
  const batch = hits(0)[0];
  assert.notEqual(batch, middle.mesh);
  middle.mesh.geometry = new T.PlaneGeometry(0.08, 0.08);
  refresh();
  assert.deepEqual(hits(0), []);
  assert.deepEqual(hits(0.5), [batch]);
  middle.mesh.geometry = stock;
  refresh();
  assert.deepEqual(hits(0), [batch]);
  middle.free = true;
  middle.mesh.position.z = 0.2;
  refresh();
  actors.updateMatrixWorld(true);
  assert.deepEqual(hits(0), [middle.mesh]);
  assert.ok(Math.abs(probe(0).intersectObject(middle.mesh)[0].distance - 0.785) < 1e-6);
});
function box(size, at = [0, 0, 0]) {
  const g = new T.BoxGeometry(...size).translate(...at);
  g.computeBoundingBox();
  return g;
}
function part(index, study, role, kind, geometry, profile = 'prop') {
  const mesh = new T.Mesh(geometry),
    bounds = geometry.boundingBox;
  return {
    index,
    id: 1,
    study,
    role,
    kind,
    profile,
    mesh,
    contents: [],
    box: bounds,
    center: bounds.getCenter(new T.Vector3()),
    size: bounds.getSize(new T.Vector3()),
  };
}
function hit(p, at, normal = [0, 0, 1], stage = 1, tool = 'axe') {
  const localPoint = new T.Vector3(...at);
  return {
    piece: p.index,
    id: p.id,
    kind: p.kind,
    role: p.role,
    study: p.study,
    stage,
    tool,
    seed: 79,
    localPoint,
    point: localPoint.clone().applyMatrix4(p.mesh.matrix),
    localNormal: new T.Vector3(...normal),
  };
}

test('a diagonal rim chip keeps the load; a centre strike or impact in free flight breaks the plate', () => {
  const p = part(1, 'plates', 'plate', 'ceramic', box([0.24, 0.028, 0.24])),
    upper = { id: 2 };
  p.contents.push(upper);
  const h = hit(p, [0.08, 0.014, 0.08], [0, 1, 0], 1, 'mallet');
  assert.equal(brittleRelease(p, h, [p]).size, 0);
  const details = createBrittleDetails([null, p]);
  details.mark(h, 1);
  details.tick(1.6);
  const relief = () => p.mesh.children.map((q) => q.geometry.attributes.position.array);
  const chipped = relief();
  assert.ok(chipped.length >= 2);
  details.clear();
  assert.equal(p.mesh.children.length, 0);
  details.mark(h);
  assert.deepEqual(relief(), chipped);
  assert.deepEqual([...brittleRelease(p, hit(p, [0, 0.014, 0], [0, 1, 0], 2), [p])], [p]);
  assert.ok(brittleRelease(p, hit(p, [0, 0.014, 0]), [p]).has(p));
  p.free = true;
  assert.ok(brittleRelease(p, h, [p]).has(p));
  const basin = part(2, 'basin', 'basin', 'ceramic', box([0.44, 0.16, 0.32]));
  assert.equal(brittleRelease(basin, hit(basin, [0.18, 0.078, 0.03]), [basin]).size, 0);
  assert.ok(brittleRelease(basin, hit(basin, [0, 0, 0.16]), [basin]).has(basin));
});

test('the handle detaches from the live cup, leaves its upper root exposed and never re-releases', () => {
  const cup = part(1, 'coffee', 'mug', 'ceramic', box([0.1, 0.095, 0.1]));
  const handle = part(2, 'coffee', 'mugHandle', 'ceramic', box([0.03, 0.068, 0.013], [0.065, 0, 0]));
  const h = hit(handle, [0.08, 0, 0], [1, 0, 0]),
    batch = [cup, handle];
  assert.deepEqual([...brittleRelease(handle, h, batch)], [handle]);
  assert.equal(h.vessel, cup);
  const details = createBrittleDetails([null, ...batch]);
  handle.loose = true;
  details.mark(h);
  assert.ok(cup.mesh.children.length >= 2);
  assert.equal(handle.mesh.children.length, 0);
  assert.equal(brittleRelease(handle, h, batch), undefined);
  assert.deepEqual([...brittleRelease(cup, hit(cup, [0.05, 0, 0]), batch)], [cup]);
  cup.shards = [];
  details.tick(1);
  assert.equal(cup.mesh.children.length, 0);
  handle.loose = false;
  cup.shards = null;
  assert.deepEqual([...brittleRelease(cup, hit(cup, [0.05, 0, 0]), batch)], [cup, handle]);
});

test('a strike from below cracks the flared side, never across the foot', () => {
  const g = new T.CylinderGeometry(0.04, 0.035, 0.09, 36).translate(0, 0.045, 0);
  g.computeBoundingBox();
  const p = part(1, 'tumbler', 'tumbler', 'glass', g),
    h = hit(p, [0, 0, 0], [0, -1, 0]);
  assert.equal(brittleRelease(p, h, [p]).size, 0);
  const details = createBrittleDetails([null, p]);
  details.mark(h);
  const pos = p.mesh.children[0].geometry.attributes.position;
  let top = 0;
  for (let i = 0; i < pos.count; i++) {
    assert.ok(pos.getY(i) > 0.007 && Math.hypot(pos.getX(i), pos.getZ(i)) > 0.034);
    top = Math.max(top, pos.getY(i));
  }
  assert.ok(top > 0.035);
});

test('mirror film pivots on the silver surface, the next blow frees glass but not brass', () => {
  const p = part(1, 'mirror', 'mirror', 'glass', box([0.57, 0.89, 0.012])),
    frame = { role: 'mirrorFrame' };
  const h = hit(p, [0.13, 0.12, 0.006]),
    details = createBrittleDetails([null, p]);
  assert.equal(brittleRelease(p, h, [p, frame]).size, 0);
  details.mark(h, 1);
  const silver = p.mesh.children.find((m) => m.material === p.mesh.material);
  const start = silver.matrix.clone();
  details.tick(1.4);
  assert.ok(!silver.matrix.equals(start));
  const settled = silver.matrix.clone();
  details.clear();
  details.mark(h);
  assert.ok(p.mesh.children.some((m) => m.matrix.equals(settled)));
  assert.deepEqual([...brittleRelease(p, { ...h, stage: 2 }, [p, frame])], [p]);
});

test('bathroom mount chains run downwards only; cabinet glass, finishes, devices and precise tools stay separate', () => {
  const tank = part(1, 'toilet', 'cistern', 'ceramic', box([0.35, 0.3, 0.15]));
  const lid = { id: 1, role: 'tankLid' },
    flush = { id: 1, role: 'flush' },
    bowl = { id: 1, role: 'toilet' };
  tank.contents = [lid];
  lid.contents = [flush];
  const h = hit(tank, [0, 0.1, 0.075]);
  assert.deepEqual([...brittleRelease(tank, h, [tank, bowl, lid, flush])], [tank, lid, flush]);
  for (const [study, role, profile, kind] of [
    ['fridge', 'glassShelf', 'cabinet', 'glass'],
    ['vanity', 'counter', 'cabinet', 'ceramic'],
    ['caddy', 'caddy', 'shelf', 'glass'],
    ['wall-tile', 'tile', 'architecture', 'ceramic'],
    ['tv', 'display', 'tv', 'glass'],
    ['sink', 'basin', 'prop', 'metal'],
    ['', 'plate', 'prop', 'ceramic'],
  ]) {
    assert.equal(brittleRelease({ ...tank, study, role, profile, kind }, h, []), undefined);
  }
  for (const tool of ['saw', 'pry', 'spray', 'drill'])
    assert.equal(brittleRelease(tank, { ...h, tool }, [tank]), undefined);
});

function screen(shower) {
  const p = part(
    1,
    shower ? 'shower' : 'window',
    shower ? 'showerScreen' : 'window',
    'glass',
    box([1, 1.8, 0.006]),
    shower ? 'prop' : 'architecture',
  );
  p.cuts = [];
  for (let y = -4; y <= 4; y++)
    for (let x = -2; x <= 2; x++) p.cuts.push(box([0.2, 0.2, 0.006], [x * 0.2, y * 0.2, 0]));
  const h = hit(p, [0, 0, 0.003]);
  const cuts = paneFragments(p, h, paneLimit);
  assert.equal(cuts, p.cuts);
  p.shards = cuts.map((g, i) => ({ mesh: new T.Mesh(g), loose: !g.userData.seated, i }));
  assert.ok(p.shards[22].loose && !p.shards[0].loose);
  return { p, h };
}

test('a second window strike propagates through the web without re-kicking the plug or opposite sash', () => {
  const { p, h } = screen(false),
    released = [];
  const mark = paneCracks(p, h);
  mark.geometry.computeBoundingBox();
  assert.ok(mark.geometry.boundingBox.max.x < 0.14);
  const follow = { ...hit(p, [0.4, 0.8, 0.003]), shard: 44 };
  const count = releasePane(p, follow, (q) => {
    assert.ok(!q.loose);
    q.loose = true;
    released.push(q.i);
  });
  assert.ok(count > 1 && released.includes(44) && !released.includes(22) && !p.shards[0].loose);
});

test('tempered glass sheds core, web and finally the two rails; rewind resumes the same wave', () => {
  const { p, h } = screen(true),
    order = [];
  const waves = createPaneWaves((q, drop) => {
    assert.ok(drop.paneDrop && !q.loose);
    q.loose = true;
    order.push(q.i);
  });
  waves.schedule(p, h);
  for (let i = 0; i < 4; i++) waves.step();
  assert.ok(p.shards[21].loose && !p.shards[5].loose && !p.shards[0].loose);
  const snapshot = waves.snapshot(),
    loose = p.shards.map((q) => q.loose);
  order.length = 0;
  for (let i = 0; i < 8; i++) waves.step();
  assert.ok(p.shards[5].loose && !p.shards[0].loose && !p.shards[44].loose);
  for (let i = 0; i < 14; i++) waves.step();
  assert.ok(!waves.awake && p.shards.every((q) => q.loose));
  const released = order.slice();
  order.length = 0;
  p.shards.forEach((q, i) => (q.loose = loose[i]));
  waves.restore(snapshot);
  for (let i = 0; i < 22; i++) waves.step();
  assert.deepEqual(order, released);
});

test('shower grains collect within the short bottom rail at an end strike and replay at rest', () => {
  const { p } = screen(true),
    low = part(2, 'shower', 'channel', 'metal', box([0.3, 0.022, 0.023], [0, -0.911, 0]));
  const high = part(3, 'shower', 'channel', 'metal', box([0.3, 0.022, 0.023], [0, 0.911, 0]));
  const h = hit(p, [0.15, -0.84, 0.003]);
  h.brittle = true;
  const details = createBrittleDetails([null, p, low, high]);
  details.mark(h, 0);
  details.tick(0.22);
  const g = low.mesh.children[0].geometry;
  assert.ok(g.drawRange.count > 0 && !high.mesh.children.length);
  g.computeBoundingBox();
  assert.ok(g.boundingBox.max.y > low.box.max.y + 0.02);
  details.tick(0.6);
  g.computeBoundingBox();
  assert.ok(g.boundingBox.min.x >= low.box.min.x && g.boundingBox.max.x <= low.box.max.x);
  assert.ok(
    Math.abs(g.boundingBox.min.y - low.box.max.y) < 1e-6 && g.boundingBox.max.y < low.box.max.y + 0.008,
  );
  details.clear();
  details.mark(h);
  assert.deepEqual(low.mesh.children[0].geometry.attributes.position.array, g.attributes.position.array);
});

test('oven has two independently pickable skins with their own cuts; late release follows the moving door exactly once', () => {
  const frame = part(1, 'oven', 'ovenDoor', 'metal', box([0.59, 0.51, 0.039]), 'cabinet');
  const outer = part(2, 'oven', 'ovenPane', 'glass', box([0.47, 0.33, 0.012], [0, 0, 0.0115]), 'cabinet');
  const specs = [frame, outer],
    pieces = new Map([
      [1, frame.mesh],
      [2, outer.mesh],
    ]);
  const original = [-0.1175, 0.1175].map((x) => box([0.235, 0.33, 0.012], [x, 0, 0.0115]));
  const fragments = new Map([[2, original]]);
  addOvenLining(specs, pieces, fragments);
  const inner = { ...specs[2], index: 3, mesh: new T.Mesh(pieces.get(3).geometry) };
  assert.ok(
    inner.innerPane &&
      fragments
        .get(3)
        .every(
          (g, i) =>
            g.attributes.partId.getX(0) === 3 && g.boundingBox.max.z < outer.box.min.z && g !== original[i],
        ),
  );
  const ray = new T.Raycaster(new T.Vector3(0.05, 0, 1), new T.Vector3(0, 0, -1));
  assert.equal(ray.intersectObjects([inner.mesh, outer.mesh])[0].object, outer.mesh);
  assert.equal(ray.intersectObject(inner.mesh)[0].object, inner.mesh);
  const h = hit(outer, [0.05, 0, 0.0175]),
    batch = [frame, outer, inner];
  assert.equal(brittleRelease(outer, h, batch).size, 0);
  assert.ok(h.ovenDelay);
  const details = createBrittleDetails([null, ...batch]);
  details.mark(h, 0);
  assert.ok(outer.mesh.children.length && inner.mesh.children.length === 0);
  let calls = 0;
  const waves = createPaneWaves(null, (drop) => {
    assert.ok(
      drop.ovenDrop && drop.point.distanceTo(h.localPoint.clone().applyMatrix4(outer.mesh.matrix)) < 1e-8,
    );
    assert.deepEqual([...brittleRelease(outer, drop, batch)], [outer]);
    calls++;
    outer.loose = true;
    outer.shards = [];
  });
  waves.schedule(outer, h);
  const saved = waves.snapshot();
  outer.mesh.matrix.makeRotationX(0.22);
  for (let i = 0; i < 9; i++) waves.step();
  assert.equal(calls, 1);
  details.tick(0.15);
  details.tick(0.8);
  assert.ok(frame.mesh.children.length && !outer.mesh.children.length && !inner.mesh.children.length);
  waves.restore(saved);
  for (let i = 0; i < 9; i++) waves.step();
  assert.equal(calls, 1);
  assert.deepEqual([...brittleRelease(inner, hit(inner, [0, 0, -0.001], [0, 0, 1], 2), batch)], [inner]);
});
