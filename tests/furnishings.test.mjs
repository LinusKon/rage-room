import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { chairContact, createFurnishings } from '../src/physics/furnishings.js';
import { createTextiles, seamAt, weaveOf } from '../src/textiles/textiles.js';
import { createPicker } from '../src/game/picking.js';
import { createStructure, stageKey } from '../src/physics/structure.js';
import { debris } from '../src/physics/debris.js';

function fixture() {
  const parts = [null],
    byId = new Map(),
    scene = new T.Scene();
  const room = {
    parts,
    byId,
    fallen: [],
    box: [-2, 2, -2, 2, 3],
    colors: ['wood', 'fabric', 'ceramic'],
    refresh: () => scene.updateMatrixWorld(true),
  };
  function add(id, profile, role, kind, g, parent = null) {
    const index = parts.length,
      n = g.attributes.position.count;
    g.setAttribute('outside', new T.Uint8BufferAttribute(new Uint8Array(n).fill(1), 1));
    g.setAttribute('partId', new T.Uint16BufferAttribute(new Uint16Array(n).fill(index), 1));
    g.computeBoundingBox();
    const box = g.boundingBox.clone(),
      center = box.getCenter(new T.Vector3()),
      size = box.getSize(new T.Vector3());
    const mesh = new T.Mesh(g),
      p = {
        id,
        profile,
        role,
        kind,
        parent,
        index,
        box,
        center,
        size,
        axis: 0,
        mesh,
        apartment: true,
        authored: true,
        fit: new T.Matrix4(),
        local: new T.Matrix4().makeTranslation(-center.x, -center.y, -center.z),
        field: -1,
        fromModel: new T.Matrix4().makeTranslation(0, 0, -2),
      };
    p.weave = weaveOf(p);
    if (p.weave) g.setAttribute('fibreRest', g.attributes.position);
    mesh.matrixAutoUpdate = false;
    mesh.userData.part = p;
    scene.add(mesh);
    parts.push(p);
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(p);
    return p;
  }
  async function physics(t) {
    const chips = await debris(scene, room.box);
    t.after(() => chips.world.free());
    const structure = createStructure(scene, room, chips);
    function advance(n) {
      for (let i = 0; i < n; i++) structure.step();
      structure.draw();
      room.refresh();
    }
    return { structure, advance };
  }
  return { room, add, physics };
}

async function kilim(role = 'rug', y = 0) {
  const { add, room } = fixture();
  const rug = add(
    1,
    'cloth',
    role,
    'fabric',
    new T.BoxGeometry(1.4, 0.012, 0.92, 35, 1, 23).translate(0, y + 0.006, 0),
  );
  const oak = add(
    2,
    'architecture',
    'tile',
    role === 'rug' ? 'wood' : 'ceramic',
    new T.BoxGeometry(1.5, 0.02, 1).translate(0, y - 0.01, 0),
  );
  const cloth = await createTextiles(room.parts),
    camera = new T.PerspectiveCamera(45, 1, 0.02, 5),
    history = [];
  camera.rotation.x = -Math.PI / 2;
  const picker = createPicker(
    { ...room, selected: [rug.mesh, oak.mesh], lens: 850, depthStep: 0.03 },
    camera,
    [{ rect: [0, 0, 100, 100] }, { rect: [0, 0, 100, 100] }],
  );
  function aim(x = 0, z = 0) {
    camera.position.set(x, 1, z);
    camera.updateMatrixWorld();
    return picker.at(0.5, 0.5, 'walk');
  }
  function strike(h, time) {
    assert.equal(h.role, role);
    h.seam = seamAt(h, history);
    h.stage = 1 + history.filter((a) => stageKey(a) === stageKey(h)).length;
    history.push(h);
    cloth.hit(rug, h, time);
    cloth.tick(time);
  }
  return { rug, cloth, aim, strike, history };
}

test('the terry mat gathers above the bathroom tile, then opens through both skins and rewinds', async () => {
  const { rug, cloth, aim, strike, history } = await kilim('bathMat', 0.014);
  const original = aim();
  strike(original, 0);
  cloth.tick(1.3);
  assert.equal(aim().role, 'bathMat');
  const ridge = aim(0, -0.036).point.y;
  assert.ok(ridge > original.point.y + 0.03);
  strike(aim(), 2);
  cloth.tick(3.2);
  assert.equal(aim().role, 'tile');
  assert.equal(aim().kind, 'ceramic');
  const fringe = rug.mesh.children[0].geometry;
  fringe.computeBoundingBox();
  assert.ok(fringe.boundingBox.min.y > 0.0139);
  cloth.clear();
  cloth.hit(rug, history[0]);
  cloth.tick(5);
  assert.equal(aim(0, -0.036).point.y, ridge);
  assert.equal(aim().role, 'bathMat');
  cloth.clear();
  assert.equal(aim().point.y, original.point.y);
});

test('a coarse double-sided rug springs up, frays, opens to the parquet and widens from the lip', async () => {
  const { rug, cloth, aim, strike, history } = await kilim();
  const source = rug.mesh.geometry,
    far = aim(0.4).point.y,
    initial = aim();
  strike(initial, 0);
  assert.ok(aim().point.y > initial.point.y + 0.004);
  assert.ok(rug.mesh.children[0].geometry.index.count > 0);
  cloth.tick(1.2);
  assert.ok(aim().point.y < initial.point.y + 0.004);
  assert.equal(aim(0.4).point.y, far);
  assert.ok(rug.mesh.geometry.boundingBox.max.y > 0.032);
  strike(aim(), 2);
  cloth.tick(3.2);
  assert.equal(aim().role, 'tile');
  const reverse = new T.Raycaster(new T.Vector3(0, -0.1, 0), new T.Vector3(0, 1, 0));
  assert.equal(reverse.intersectObject(rug.mesh, false).length, 0);
  const lip = [0.054, 0.058, 0.062, 0.066, 0.07].map((z) => aim(0, z)).find((h) => h.role === 'rug');
  assert.ok(lip.point.y > 0.018);
  strike(lip, 4);
  cloth.tick(5.2);
  assert.equal(aim(0, lip.point.z).role, 'tile');
  const yarn = rug.mesh.children[0].geometry;
  yarn.computeBoundingBox();
  assert.ok(yarn.boundingBox.min.y >= 0);
  cloth.clear();
  for (const h of history.slice(0, 2)) cloth.hit(rug, h);
  cloth.tick(7);
  assert.equal(aim().role, 'tile');
  assert.ok(aim(0, lip.point.z).point.distanceTo(lip.point) < 1e-6);
  cloth.clear();
  assert.equal(rug.mesh.geometry, source);
  assert.equal(rug.mesh.children.length, 0);
  assert.equal(aim().point.y, initial.point.y);
});

test('a pinch gathers only nearby pile; release, replay and a separate bound-edge tear preserve the first opening', async () => {
  const { rug, cloth, aim, strike } = await kilim();
  strike(aim(), 0);
  cloth.tick(1.2);
  strike(aim(), 2);
  cloth.tick(3.2);
  const clear = aim(0.47),
    target = new T.Vector3(0.47, 1, 0);
  assert.ok(cloth.drapes.grab(rug, clear));
  for (let i = 0; i < 12; i++) cloth.drapes.step(target);
  cloth.tick(4);
  const peak = aim(0.47).point.y,
    state = cloth.drapes.snapshot();
  assert.ok(peak > 0.09 && peak < 0.18);
  assert.equal(aim().role, 'tile');
  cloth.drapes.release();
  for (let i = 0; i < 60; i++) cloth.drapes.step(target);
  cloth.tick(5);
  assert.ok(aim(0.47).point.distanceTo(clear.point) < 1e-6);
  cloth.drapes.restore(state);
  cloth.tick(6);
  assert.equal(aim(0.47).point.y, peak);
  for (let i = 0; i < 60; i++) cloth.drapes.step(target);
  cloth.tick(7);
  strike(aim(0.69), 8);
  cloth.tick(9.2);
  assert.equal(aim(0.69).role, 'rug');
  strike(aim(0.69), 10);
  cloth.tick(11.2);
  assert.equal(aim(0.69).role, 'tile');
  assert.equal(aim().role, 'tile');
  assert.equal(aim(0.35).role, 'rug');
});

test('pressure through laundry reaches only the nearby raked oak; relief follows its grain and moving support until separation', async (t) => {
  const { room, add, physics } = fixture();
  const angle = 0.38,
    normal = new T.Vector3(0, 0, 1).applyAxisAngle(new T.Vector3(0, 1, 0), angle);
  const board = add(
    1,
    'chair',
    'back',
    'wood',
    new T.BoxGeometry(0.44, 0.32, 0.024).rotateY(angle).translate(0, 0.86, 0),
  );
  const seat = add(1, 'chair', 'seat', 'wood', new T.BoxGeometry(0.45, 0.035, 0.41).translate(0, 0.42, 0.16));
  for (const x of [-0.18, 0.18])
    for (const z of [0, 0.32])
      add(1, 'chair', 'leg', 'metal', new T.BoxGeometry(0.024, 0.4, 0.024).translate(x, 0.2, z));
  const shirt = add(
    2,
    'cloth',
    'garment',
    'fabric',
    new T.BoxGeometry(0.32, 0.28, 0.01).rotateY(angle).translate(0, 0.86, 0.04),
    1,
  );
  const { structure, advance } = await physics(t),
    relief = createFurnishings(room.parts);
  const start = structure.snapshot(),
    origin = board.center.clone();
  function through(depth = 0.04) {
    const point = board.center.clone().addScaledVector(normal, depth);
    return chairContact(
      room,
      {
        piece: shirt.index,
        role: shirt.role,
        weave: shirt.weave,
        point,
        seed: 42,
        variant: 1,
        nx: normal.x,
        nz: normal.z,
      },
      board.center.clone().add(normal),
    );
  }
  function hit(stage) {
    const h = through();
    h.stage = stage;
    structure.strike(h);
    relief.mark(h);
    return h;
  }
  function span() {
    const g = board.mesh.children[0].geometry.clone().rotateY(-angle);
    g.computeBoundingBox();
    return g.boundingBox.getSize(new T.Vector3());
  }
  assert.equal(through(0.24), undefined);
  const first = hit(1),
    shallow = span();
  assert.ok(shallow.x > 0.14 && shallow.y < 0.08 && shallow.z > 0.005);
  advance(18);
  assert.ok(board.center.distanceTo(origin) > 0.045 && !board.loose && !seat.free);
  assert.ok(board.mesh.children[0].matrixWorld.equals(board.mesh.matrixWorld));
  const second = hit(2),
    deep = span();
  assert.ok(second.localPoint.distanceTo(first.localPoint) < 0.0001);
  assert.ok(deep.x > shallow.x + 0.06 && deep.y > shallow.y && deep.z > shallow.z);
  const saved = structure.snapshot();
  hit(3);
  assert.ok(board.shards.length >= 2 && !seat.free);
  assert.equal(board.mesh.children.length, 0);
  structure.restore(saved);
  relief.clear();
  relief.mark(first);
  relief.mark(second);
  assert.ok(span().distanceTo(deep) < 1e-6 && !board.loose);
  structure.restore(start);
  relief.clear();
  assert.ok(board.center.equals(origin));
  assert.equal(board.mesh.children.length, 0);
});

test('a light nightstand carries the lamp but the cup has independent inertia, including during undo', async (t) => {
  const { add, physics } = fixture();
  const desk = add(1, 'table', 'desk', 'wood', new T.BoxGeometry(0.38, 0.02, 0.4).translate(0, 0.55, 0));
  for (const x of [-0.14, 0.14])
    for (const z of [-0.16, 0.16])
      add(1, 'table', 'leg', 'wood', new T.BoxGeometry(0.04, 0.54, 0.04).translate(x, 0.27, z));
  const lamp = add(
    2,
    'lamp',
    'shade',
    'fabric',
    new T.BoxGeometry(0.13, 0.21, 0.12).translate(-0.085, 0.665, 0),
    1,
  );
  const cup = add(
    3,
    'prop',
    'body',
    'ceramic',
    new T.BoxGeometry(0.07, 0.1, 0.07).translate(0.09, 0.61, 0),
    1,
  );
  const { structure, advance } = await physics(t),
    initial = structure.snapshot();
  structure.strike({
    piece: desk.index,
    id: desk.id,
    kind: 'wood',
    profile: desk.profile,
    role: desk.role,
    stage: 1,
    point: desk.center.clone(),
    seed: 31,
    nx: 0,
    nz: 1,
  });
  advance(5);
  assert.ok(desk.center.z < -0.02);
  assert.equal(lamp.center.z, desk.center.z);
  assert.ok(cup.free && !cup.loose && Math.abs(cup.center.z - desk.center.z) > 0.005);
  const saved = structure.snapshot();
  advance(12);
  const end = desk.center.clone();
  structure.restore(saved);
  advance(12);
  assert.ok(cup.free && desk.center.distanceTo(end) < 1e-6);
  structure.restore(initial);
  assert.ok(!cup.free && !desk.moved && !lamp.moved);
});
