import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { fracturePiece } from '../src/physics/breakup.js';
import { pryBoard } from '../src/physics/floor.js';
import { keybed } from '../src/render/keyboard.js';
import { scanNormals } from '../src/render/scan-normals.js';

function part(geometry, kind = 'wood') {
  const mesh = new T.Mesh(geometry),
    box = new T.Box3().setFromBufferAttribute(geometry.attributes.position);
  const size = box.getSize(new T.Vector3());
  mesh.matrix.makeRotationY(0.73).setPosition(4, -1, 3);
  return { index: 213, axis: 0, size, mesh, kind };
}
function hit(p, x = 0, seed = 84) {
  const point = new T.Box3()
    .setFromBufferAttribute(p.mesh.geometry.attributes.position)
    .getCenter(new T.Vector3());
  point.x += x;
  return { point: point.applyMatrix4(p.mesh.matrix), seed, kind: p.kind };
}

// An actual packed scan has unrelated UV islands, hard normals and separate vertices where
// the original photo skin meets a previous joint. Give each face an identifiable affine UV map.
function packed() {
  const source = new T.BoxGeometry(0.92, 0.15, 0.46, 6, 2, 4).translate(1, 2, -3);
  const { position, normal } = source.attributes,
    n = position.count;
  const data = new T.InterleavedBuffer(new Float32Array(n * 12), 12),
    g = new T.BufferGeometry();
  for (const [name, size, offset] of [
    ['position', 3, 0],
    ['uv', 2, 3],
    ['outside', 1, 5],
    ['normal', 3, 6],
    ['compression', 3, 9],
  ])
    g.setAttribute(name, new T.InterleavedBufferAttribute(data, size, offset));
  for (let i = 0; i < n; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    const nx = normal.getX(i),
      ny = normal.getY(i),
      nz = normal.getZ(i);
    data.array.set(
      [
        x,
        y,
        z,
        20 + x + nx + y,
        20 + z + ny - nz,
        ny < 0 ? 0 : 1,
        nx,
        ny,
        nz,
        x * 0.01,
        -y * 0.02,
        z * 0.005,
      ],
      i * 12,
    );
  }
  g.setIndex(source.index);
  g.setAttribute('partId', new T.BufferAttribute(new Uint8Array(n).fill(213), 1));
  return g;
}

function close(a, b, tol = 1e-5) {
  assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`);
}
function corner(g, i) {
  return new T.Vector3().fromBufferAttribute(g.attributes.position, i);
}
function triangles(g, fn) {
  const ids = g.index?.array,
    n = ids?.length ?? g.attributes.position.count;
  for (let i = 0; i < n; i += 3) fn(ids ? ids[i] : i, ids ? ids[i + 1] : i + 1, ids ? ids[i + 2] : i + 2);
}
function volume(g) {
  let v = 0;
  triangles(g, (a, b, c) => {
    v += corner(g, a).dot(corner(g, b).cross(corner(g, c))) / 6;
  });
  return v;
}
function closed(g, tolerance = 0) {
  const edges = new Set();
  const key = (i) =>
    corner(g, i)
      .toArray()
      .map((x) => (Math.abs(x) < tolerance ? 0 : x))
      .join();
  function add(a, b) {
    const key = a + '>' + b;
    assert.notEqual(a, b, 'collapsed edge');
    if (!edges.delete(b + '>' + a)) {
      assert.ok(!edges.has(key), 'duplicated edge');
      edges.add(key);
    }
  }
  triangles(g, (a, b, c) => {
    const x = key(a),
      y = key(b),
      z = key(c);
    add(x, y);
    add(y, z);
    add(z, x);
  });
  assert.equal(edges.size, 0, 'open section');
  assert.ok(volume(g) > 0);
}

test('an off-centre desk split leaves two full-depth ends and frees the strip under the hit', () => {
  for (const x of [-0.43, 0.35]) {
    const p = Object.assign(part(new T.BoxGeometry(1.68, 0.039, 0.78)), {
      index: 771,
      role: 'desk',
      apartment: true,
    });
    const pieces = fracturePiece(p, hit(p, x), 3);
    assert.equal(pieces.length, 3);
    for (const g of pieces) {
      closed(g);
      assert.equal(g.attributes.partId.getX(0), 771);
      assert.ok(g.boundingBox.max.z - g.boundingBox.min.z > 0.77);
    }
    const strip = pieces.find((g) => g.boundingBox.min.x < x && g.boundingBox.max.x > x);
    assert.ok(strip && strip.boundingBox.max.x - strip.boundingBox.min.x < 0.32);
    // On the unsegmented top face both torn edges must have actual tooth depth,
    // including between the original corners. Measure residual from a straight line.
    const rim = strip.userData.rim.map((e) => corner(strip, e.a));
    for (const side of [-1, 1]) {
      const top = rim.filter((q) => q.y > 0.019 && (q.x - x) * side > 0).sort((a, b) => a.z - b.z);
      const a = top[0],
        b = top.at(-1);
      assert.ok(
        top.some(
          (q) =>
            Math.abs(q.z) < 0.28 && Math.abs(q.x - a.x - ((q.z - a.z) * (b.x - a.x)) / (b.z - a.z)) > 0.008,
        ),
      );
    }
    close(
      pieces.reduce((v, g) => v + volume(g), 0),
      volume(p.mesh.geometry),
    );
  }
});

test('a bevelled worktop pulls out complementary bundles through its thickness at the strike', () => {
  const outline = new T.Shape();
  outline.moveTo(-0.837, -0.387);
  outline.lineTo(0.837, -0.387);
  outline.lineTo(0.837, 0.387);
  outline.lineTo(-0.837, 0.387);
  outline.closePath();
  const desk = new T.ExtrudeGeometry(outline, {
    depth: 0.033,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 1,
  })
    .rotateX(-Math.PI / 2)
    .translate(1.22, 0.719, -2.19);
  const p = Object.assign(part(desk), { index: 771, role: 'desk', apartment: true });
  function strike(z) {
    const h = hit(p);
    h.point.set(0.79, 0.755, z).applyMatrix4(p.mesh.matrix);
    const pieces = fracturePiece(p, h, 3);
    assert.equal(pieces.length, 3);
    const strip = pieces[1];
    for (const g of pieces) closed(g);
    close(
      pieces.reduce((sum, g) => sum + volume(g), 0),
      volume(desk),
      1e-6,
    );
    const caps = new Set();
    for (const g of pieces)
      triangles(g, (a, b, c) => {
        if (g.attributes.outside.getX(a)) return;
        const key = [a, b, c]
          .map((i) => corner(g, i).toArray().join())
          .sort()
          .join(';');
        if (!caps.delete(key)) caps.add(key);
      });
    assert.equal(caps.size, 0, 'each facet has a mate on the other lip');
    const rim = strip.userData.rim.map((e) => corner(strip, e.a));
    for (const side of [-1, 1]) {
      const lip = rim.filter((q) => (q.x - 0.79) * side > 0);
      const bottom = new Map(lip.filter((q) => q.y < 0.717).map((q) => [q.z, q.x]));
      const top = lip.filter((q) => q.y > 0.754 && bottom.has(q.z)).sort((a, b) => a.z - b.z);
      // Several distinct, deep pull-outs should line up on the underside,
      // but not vertically: the break also shears through the section.
      const teeth = top.filter(
        (q, i) =>
          i &&
          i + 1 < top.length &&
          Math.abs(q.x - 0.5 * (top[i - 1].x + top[i + 1].x)) > 0.022 &&
          Math.abs(q.x - bottom.get(q.z)) > 0.004,
      );
      assert.ok(teeth.length >= 6);
    }
    return pieces;
  }
  const near = strike(-1.91),
    far = strike(-2.47);
  assert.notDeepEqual(near[1].attributes.position.array, far[1].attributes.position.array);
  const end = part(near[2]),
    old = structuredClone(end.mesh.geometry.userData.rim);
  const next = fracturePiece(end, hit(end), 2);
  assert.equal(next.length, 2);
  for (const g of next) closed(g);
  assert.deepEqual(end.mesh.geometry.userData.rim, old);
  close(volume(next[0]) + volume(next[1]), volume(near[2]), 1e-6);
  // The freed strip is now longer along Z. A blow still peels along X,
  // its original fibre direction, rather than using the new longest axis.
  const strip = part(near[1]),
    peeled = fracturePiece(strip, hit(strip), 2);
  assert.equal(peeled.length, 2);
  for (const g of peeled) {
    closed(g);
    assert.ok(g.boundingBox.max.z - g.boundingBox.min.z < 0.55);
  }
  close(volume(peeled[0]) + volume(peeled[1]), volume(near[1]), 1e-6);
});

test('the crushed centre breaks along the grain; only the floor ends stay seated', () => {
  for (const floor of [false, true])
    for (const axis of [0, 2]) {
      const dims = floor ? [1.4, 0.022, 0.188] : [1.68, 0.039, 0.78];
      if (axis === 2) dims.reverse();
      const p = Object.assign(part(new T.BoxGeometry(...dims)), {
        apartment: true,
        axis,
        role: floor ? 'tile' : 'desk',
      });
      const origin = new T.Vector3(0, dims[1] / 2, 0)
        .setComponent(axis, 0.24)
        .setComponent(2 - axis, dims[2 - axis] * 0.21);
      const h = { ...hit(p), piece: p.index, timber: { origin, seed: 91, floor } };
      const broken = fracturePiece(p, h, 4);
      assert.equal(broken.length, 4);
      for (const g of broken) closed(g);
      close(
        broken.reduce((s, g) => s + volume(g), 0),
        volume(p.mesh.geometry),
        1e-6,
      );
      const [left, a, b, right] = broken;
      assert.equal(broken.filter((g) => g.userData.seated).length, floor ? 2 : 0);
      assert.ok(!a.userData.seated && !b.userData.seated);
      assert.ok(
        left.boundingBox.max.getComponent(axis) < 0.25 && right.boundingBox.min.getComponent(axis) > 0.23,
      );
      assert.ok(a.boundingBox.max.getComponent(2 - axis) < dims[2 - axis] * 0.27);
      assert.ok(b.boundingBox.min.getComponent(2 - axis) > dims[2 - axis] * 0.14);
      // A later strike near the same crack uses the weakened section.
      const again = fracturePiece(p, { ...h, ...hit(p, 0.13, 422) }, 4);
      assert.deepEqual(again[0].attributes.position.array, left.attributes.position.array);
    }
});

test('a bevelled thin plank still opens at the grain when the warped inner cap folds', () => {
  const shape = new T.Shape();
  shape.moveTo(-0.73, -0.093);
  shape.lineTo(0.73, -0.093);
  shape.lineTo(0.73, 0.093);
  shape.lineTo(-0.73, 0.093);
  shape.closePath();
  const g = new T.ExtrudeGeometry(shape, {
    depth: 0.02056,
    bevelSegments: 1,
    bevelThickness: 0.00072,
    bevelSize: 0.00072,
  })
    .rotateX(-Math.PI / 2)
    .translate(-0.293, -0.02128, -0.43125);
  const p = Object.assign(part(g), { role: 'tile', apartment: true });
  const origin = new T.Vector3(0.019, 0, -0.437);
  for (const seed of [2, 15, 31, 59]) {
    const h = {
      point: origin.clone().applyMatrix4(p.mesh.matrix),
      piece: p.index,
      seed: seed + 2198,
      timber: { origin, seed, floor: true },
    };
    const parts = fracturePiece(p, h, 4);
    assert.equal(parts.length, 4);
    for (const q of parts) closed(q);
    close(
      parts.reduce((sum, q) => sum + volume(q), 0),
      volume(g),
      1e-6,
    );
  }
});
test('levering up the last centimetre leaves a curled, rooted lip and a local strip on either grain axis', () => {
  for (const axis of [0, 2])
    for (const side of [-1, 1]) {
      const dims = axis === 0 ? [1.45, 0.022, 0.188] : [0.188, 0.022, 1.45];
      const p = Object.assign(part(new T.BoxGeometry(...dims).translate(0, -0.011, 0)), {
        axis,
        role: 'tile',
        apartment: true,
      });
      const origin = new T.Vector3().setComponent(axis, 0.721 * side);
      const timber = { origin, seed: 91, floor: true };
      const pieces = fracturePiece(
        p,
        { ...hit(p), piece: p.index, timber, point: origin.clone().applyMatrix4(p.mesh.matrix) },
        4,
      );
      assert.ok(pieces.length >= 3);
      pryBoard(pieces, axis, timber);
      const far = side > 0 ? pieces[0] : pieces.at(-1);
      const root = side > 0 ? far.boundingBox.min : far.boundingBox.max;
      close(root.getComponent(axis), -0.725 * side);
      assert.ok(far.boundingBox.max.y > 0.025);
      const plug = pieces[1];
      assert.ok(plug.boundingBox.max.y > 0.05 && plug.boundingBox.distanceToPoint(origin) < 0.15);
      for (const g of pieces) closed(g);
    }
});

test('a plain upright snaps near the blow with serrated end grain, repeatably', () => {
  const p = Object.assign(part(new T.BoxGeometry(0.058, 0.94, 0.046)), { axis: 1 });
  function snap(y) {
    const h = hit(p);
    h.point.set(0.02, y, 0.023).applyMatrix4(p.mesh.matrix);
    const pieces = fracturePiece(p, h, 2);
    assert.equal(pieces.length, 2);
    for (const g of pieces) {
      closed(g);
      const rim = g.userData.rim.map((e) => corner(g, e.a));
      const edge = rim.filter((q) => q.z > 0.022).sort((a, b) => a.x - b.x);
      const a = edge[0],
        b = edge.at(-1);
      assert.ok(edge.some((q) => Math.abs(q.y - a.y - ((q.x - a.x) * (b.y - a.y)) / (b.x - a.x)) > 0.018));
      assert.ok(rim.every((q) => Math.abs(q.y - y) < 0.105));
    }
    return pieces[0].attributes.position.array;
  }
  assert.deepEqual(snap(0.26), snap(0.26));
  assert.notDeepEqual(snap(0.26), snap(-0.27));
});

test('timber refinement preserves packed affine UVs, split normals and inherited compression', () => {
  const source = packed(),
    p = part(source),
    pieces = fracturePiece(p, hit(p, 0.16), 3);
  assert.equal(pieces.length, 3);
  for (const g of pieces) {
    closed(g);
    const { position, normal, uv, compression } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      const { x, y, z } = corner(g, i);
      close(compression.getX(i), x * 0.01);
      close(compression.getY(i), -y * 0.02);
      close(compression.getZ(i), z * 0.005);
      if (uv.getX(i) < 10) continue;
      close(uv.getX(i), 20 + x + y + normal.getX(i));
      close(uv.getY(i), 20 + z + normal.getY(i) - normal.getZ(i));
    }
  }
  close(
    pieces.reduce((sum, g) => sum + volume(g), 0),
    volume(source),
    1e-6,
  );
});

test('a curved UV seam shades continuously without welding its UVs, a sharp edge or a new cut', () => {
  const g = new T.BufferGeometry();
  // Two faces of a curved shoulder, a perpendicular end and the inner cut through the same seam.
  const positions = [
    0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, -1, 0, 0.5, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0,
    1, 0,
  ];
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute(
    'uv',
    new T.Float32BufferAttribute(
      [0, 0, 0.1, 0, 0, 1, 1, 0, 1, 1, 0.9, 0, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 1],
      2,
    ),
  );
  g.setAttribute('outside', new T.Uint8BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0], 1));
  g.setIndex(Array.from({ length: 12 }, (_, i) => i));
  scanNormals(g);
  const n = (i) => new T.Vector3().fromBufferAttribute(g.attributes.normal, i);
  close(n(0).dot(n(3)), 1);
  close(n(2).dot(n(4)), 1);
  assert.ok(n(0).x > 0.1 && n(0).x < 0.4);
  close(n(6).x, 1);
  close(n(9).z, 1);
  assert.equal(g.attributes.uv.getX(0), 0);
  assert.equal(g.attributes.uv.getX(3), 1);
  assert.deepEqual(Array.from(g.attributes.position.array), positions);
});

test('packed scan: closure, volume, UV seams, old caps and permanent compression survive multiple cuts', () => {
  const original = packed(),
    p = part(original, 'fabric'),
    h = hit(p, 0.08),
    source = original.attributes.position.data.array.slice();
  const point = h.point.clone(),
    matrix = p.mesh.matrix.clone(),
    solids = fracturePiece(p, h, 4);
  assert.equal(solids.length, 4);
  assert.deepEqual(original.attributes.position.data.array, source);
  assert.equal(original.boundingBox, null);
  assert.deepEqual(p.mesh.matrix, matrix);
  assert.deepEqual(h.point, point);
  let old = 0,
    fresh = 0,
    exterior = 0;
  for (const g of solids) {
    closed(g);
    const { position, uv, normal, outside, partId, compression } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      const { x, y, z } = corner(g, i);
      assert.equal(partId.getX(i), 213);
      close(compression.getX(i), x * 0.01);
      close(compression.getY(i), -y * 0.02);
      close(compression.getZ(i), z * 0.005);
      if (uv.getX(i) < 10) {
        assert.equal(outside.getX(i), 0);
        fresh++;
        continue;
      }
      const nx = normal.getX(i),
        ny = normal.getY(i),
        nz = normal.getZ(i);
      close(Math.hypot(nx, ny, nz), 1);
      close(uv.getX(i), 20 + x + nx + y);
      close(uv.getY(i), 20 + z + ny - nz);
      assert.equal(outside.getX(i), ny < 0 ? 0 : 1);
      if (ny < 0) {
        old++;
        close(y, 1.925);
      } else exterior++;
    }
    assert.ok(g.userData.rim.length >= 3);
    for (const { a, b } of g.userData.rim) {
      assert.notDeepEqual(corner(g, a), corner(g, b));
      for (const i of [a, b]) {
        assert.equal(outside.getX(i), 0);
        assert.ok(uv.getX(i) < 10);
      }
    }
  }
  assert.ok(old && fresh && exterior);
  close(
    solids.reduce((sum, g) => sum + volume(g), 0),
    volume(original),
    1e-7,
  );
});

test('non-indexed screen: opposed cut faces, model space, contact bias and reproducible seed', () => {
  const p = part(new T.BoxGeometry(0.8, 0.4, 0.012).toNonIndexed(), 'screen');
  const left = fracturePiece(p, hit(p, -0.32), 2),
    right = fracturePiece(p, hit(p, 0.32), 2);
  assert.equal(left.length, 2);
  assert.equal(right.length, 2);
  for (const g of [...left, ...right]) {
    closed(g);
    assert.ok(g.boundingBox.max.x < 0.401 && g.boundingBox.min.x > -0.401);
    triangles(g, (a, b, c) => {
      if (g.attributes.outside.getX(a)) return;
      const geometric = corner(g, b)
        .sub(corner(g, a))
        .cross(corner(g, c).sub(corner(g, a)))
        .normalize();
      for (const i of [a, b, c])
        close(new T.Vector3().fromBufferAttribute(g.attributes.normal, i).dot(geometric), 1);
    });
  }
  assert.ok(volume(left[0]) < volume(right[0]) * 0.6);
  close(volume(left[0]) + volume(left[1]), volume(p.mesh.geometry), 1e-8);
  const replay = fracturePiece(p, hit(p, -0.32), 2);
  for (const [i, g] of left.entries()) {
    assert.deepEqual(g.index.array, replay[i].index.array);
    for (const name in g.attributes)
      assert.deepEqual(g.attributes[name].array, replay[i].attributes[name].array);
  }
  assert.notDeepEqual(
    left[0].attributes.position.array,
    fracturePiece(p, hit(p, -0.32, 85), 2)[0].attributes.position.array,
  );
});

test('grain tears along a board and has a non-planar matching rim', () => {
  const p = part(new T.BoxGeometry(1, 0.06, 0.4, 14, 2, 6));
  const halves = fracturePiece(p, hit(p), 2);
  assert.equal(halves.length, 2);
  const rim = (g) => g.userData.rim.map((e) => corner(g, e.a));
  for (const g of halves) {
    closed(g);
    const points = rim(g),
      bounds = new T.Box3().setFromPoints(points).getSize(new T.Vector3());
    assert.ok(bounds.x > 0.9 && bounds.z < 0.38);
    const plane = new T.Plane().setFromCoplanarPoints(...points.slice(0, 3));
    assert.ok(points.some((v) => Math.abs(plane.distanceToPoint(v)) > 0.001));
  }
  const keys = (g) =>
    rim(g)
      .map((p) => p.toArray().join())
      .sort();
  assert.deepEqual(keys(halves[0]), keys(halves[1]));
});

test('hollow geometry stays open through the bore, not filled by two overlapping caps', () => {
  const shape = new T.Shape();
  shape.absarc(0, 0, 0.4, 0, 2 * Math.PI, false);
  const hole = new T.Path();
  hole.absarc(0, 0, 0.26, 0, 2 * Math.PI, true);
  shape.holes.push(hole);
  const tube = new T.ExtrudeGeometry(shape, { depth: 1.6, bevelEnabled: false, curveSegments: 18 });
  const p = part(tube, 'plastic'),
    halves = fracturePiece(p, hit(p), 2);
  assert.equal(halves.length, 2);
  for (const g of halves) {
    closed(g);
    triangles(g, (a, b, c) => {
      if (g.attributes.outside.getX(a)) return;
      const point = corner(g, a)
        .add(corner(g, b))
        .add(corner(g, c))
        .multiplyScalar(1 / 3);
      assert.ok(Math.hypot(point.x, point.y) > 0.25);
    });
  }
  close(volume(halves[0]) + volume(halves[1]), volume(tube), 1e-6);
});

test('wrapped UV seams close on a curved shell and its moving halves can break again', () => {
  const source = new T.CylinderGeometry(0.16, 0.16, 0.82, 24),
    p = part(source, 'plastic');
  const halves = fracturePiece(p, hit(p), 2);
  assert.equal(halves.length, 2);
  const q = part(halves[0], 'plastic'),
    previous = structuredClone(halves[0].userData.rim);
  q.mesh.matrix.makeRotationX(1.3).setPosition(-1, 1, 2);
  const shards = fracturePiece(q, hit(q, 0.02, 752), 2);
  assert.equal(shards.length, 2);
  assert.deepEqual(halves[0].userData.rim, previous);
  close(volume(shards[0]) + volume(shards[1]) + volume(halves[1]), volume(source), 1e-7);
  for (const g of [...shards, halves[1]]) {
    for (const { a, b } of g.userData.rim) {
      assert.equal(g.attributes.outside.getX(a), 0);
      assert.equal(g.attributes.outside.getX(b), 0);
      assert.ok(corner(g, a).distanceTo(corner(g, b)) > 0);
    }
    // The source cylinder itself stores sin(2π) rather than zero on one side of its seam.
    closed(g, 1e-12);
  }
});

test('a flat keyboard contour gains real keys, keeps its desk orientation and can be cut through the keys', () => {
  const turn = 0.83;
  const outline = new T.BoxGeometry(0.44, 0.009, 0.162).rotateY(turn).translate(0.5, 0.73, -1.1);
  const desk = new T.BoxGeometry(1, 0.04, 0.6)
    .translate(0, -0.02, -0.26)
    .rotateY(turn)
    .translate(0.5, 0.726, -1.1);
  const { geometry: g } = keybed(outline, new T.Matrix4(), desk);
  const aligned = g.clone().translate(-0.5, -0.726, 1.1).rotateY(-turn);
  aligned.computeBoundingBox();
  const size = aligned.boundingBox.getSize(new T.Vector3());
  close(size.x, 0.44);
  close(size.z, 0.162);
  close(aligned.boundingBox.min.y, 0.0005);
  assert.ok(aligned.boundingBox.max.z < 0.04);
  const ray = new T.Raycaster(),
    mesh = new T.Mesh(aligned);
  const top = (x) => {
    const z = aligned.boundingBox.getCenter(new T.Vector3()).z;
    ray.set(new T.Vector3(x, 1, z - (0.162 * 1.5) / 7), new T.Vector3(0, -1, 0));
    return ray.intersectObject(mesh)[0].point.y;
  };
  assert.ok(top((-0.44 * 2.5) / 21) - top((-0.44 * 2) / 21) > 0.006);
  const p = part(g, 'plastic'),
    pieces = fracturePiece(p, hit(p), 4);
  assert.ok(pieces.length >= 2);
  close(
    pieces.reduce((sum, q) => sum + volume(q), 0),
    volume(g),
    1e-6,
  );
  for (const piece of pieces) closed(piece);
});

test('a thin textured case with no exported normals still splits into closed moving pieces', () => {
  const g = new T.BoxGeometry(0.48, 0.021, 0.15).deleteAttribute('normal');
  const p = part(g, 'plastic'),
    pieces = fracturePiece(p, hit(p, 0.03), 4);
  assert.ok(pieces.length > 1);
  for (const chunk of pieces) {
    closed(chunk);
    assert.ok(chunk.attributes.normal.array.every(Number.isFinite));
  }
  close(
    pieces.reduce((sum, chunk) => sum + volume(chunk), 0),
    volume(g),
    1e-7,
  );
});

test('untextured glass cells can split again without losing volume', () => {
  const glass = new T.BoxGeometry(0.21, 0.16, 0.28).deleteAttribute('uv');
  const cell = part(glass, 'glass'),
    pieces = fracturePiece(cell, hit(cell), 3);
  assert.equal(pieces.length, 3);
  for (const g of pieces) closed(g);
  close(
    pieces.reduce((sum, g) => sum + volume(g), 0),
    volume(glass),
    1e-7,
  );
});

test('rejects open cuts, degenerate or excessive inputs, small pieces, metal and exhausted budgets', () => {
  const block = new T.BoxGeometry(0.52, 0.2, 0.42);
  for (const p of [
    part(new T.BoxGeometry(0.02, 0.01, 0.04)),
    part(block, 'metal'),
    part(new T.BoxGeometry(0.5, 0, 0.5)),
    part(new T.BoxGeometry(1, 1, 1, 56, 56, 56)),
    part(new T.PlaneGeometry(0.8, 0.5, 6, 6).rotateY(0.62)),
    part(new T.CylinderGeometry(0.1, 0.1, 0.95, 520), 'plastic'),
  ])
    assert.deepEqual(fracturePiece(p, hit(p), 3), []);
  const p = part(block);
  assert.deepEqual(fracturePiece(p, hit(p), 1), []);
  const parts = fracturePiece(p, hit(p), 100);
  assert.ok(parts.length >= 2 && parts.length <= 5);
  for (const g of parts) closed(g);
  close(
    parts.reduce((sum, g) => sum + volume(g), 0),
    volume(block),
    1e-7,
  );
});
