import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { createStructure } from '../src/physics/structure.js';
import { debris } from '../src/physics/debris.js';

function apartment(t) {
  const scene = new T.Scene(),
    parts = [null],
    byId = new Map(),
    box = [-3, 3, -3, 3, 3];
  function add(id, study, role, kind, pos, dimensions, bay = 0, profile = 'cabinet', parent) {
    const center = new T.Vector3(...pos),
      size = new T.Vector3(...dimensions);
    const geometry = new T.BoxGeometry(...dimensions).translate(...pos);
    geometry.computeBoundingBox();
    const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial());
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    const p = {
      id,
      study,
      role,
      kind,
      bay,
      profile,
      parent,
      index: parts.length,
      center,
      size,
      mesh,
      box: geometry.boundingBox.clone(),
      apartment: true,
      fit: new T.Matrix4(),
      local: new T.Matrix4().makeTranslation(...pos.map((v) => -v)),
      toRoom: new T.Matrix4(),
      motion: { kick: 0.8, spread: 0.9, peak: 0.4, tail: 1.1, lift: 1 },
    };
    parts.push(p);
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(p);
    return p;
  }
  async function start() {
    const chips = await debris(scene, box);
    t.after(() => chips.world.free());
    const room = { parts, byId, box, fallen: [], refresh: () => scene.updateMatrixWorld(true) };
    const physics = createStructure(scene, room, chips);
    function hit(p, tool = 'mallet', point = p.center, stage = 1) {
      const h = {
        id: p.id,
        piece: p.index,
        study: p.study,
        role: p.role,
        profile: p.profile,
        kind: p.kind,
        bay: p.bay,
        motion: p.motion,
        tool,
        stage,
        point: point.clone(),
        seed: 352,
        nx: 0,
        nz: 1,
        inward: new T.Vector3(0, 0, -1),
      };
      physics.strike(h);
      return h;
    }
    function advance(n, player) {
      for (let i = 0; i < n; i++) physics.step(player);
      physics.draw();
    }
    return { physics, hit, advance, body: (p) => chips.world.getRigidBody(p.handle) };
  }
  return { add, start };
}
function same(a, b, epsilon = 1e-5) {
  assert.ok(a.distanceTo(b) < epsilon, `${a.toArray()} not near ${b.toArray()}`);
}

function fridge(t) {
  const { add, start } = apartment(t);
  function door(bay, y, h) {
    const part = (role, kind, x, dy, z, size) => add(1, 'fridge', role, kind, [x, y + dy, z], size, bay);
    const panel = part(bay === 1 ? 'fridgeDoor' : 'freezer', 'metal', 0, 0, 0, [0.61, h, 0.025]);
    const liner = part('doorLiner', 'plastic', 0, 0, -0.052, [0.6, h, 0.015]);
    const bin = part('doorRack', 'plastic', 0, -0.1, -0.11, [0.47, 0.08, 0.09]);
    const handle = part('pull', 'metal', 0.23, 0, 0.053, [0.024, 0.217, 0.034]);
    const sockets = [-0.096, 0.096].map((d) =>
      part('pullSocket', 'metal', 0.23, d, 0.019, [0.04, 0.04, 0.01]),
    );
    const hinges = [-0.4, 0.4].map((d) =>
      part('hinge', 'metal', -0.315, d * h, -0.06, [0.016, 0.075, 0.092]),
    );
    const seals = [-0.273, 0.273].map((x) => part('seal', 'plastic', x, 0, -0.072, [0.012, h - 0.06, 0.014]));
    for (const d of [-1, 1]) part('seal', 'plastic', 0, d * (h / 2 - 0.02), -0.072, [0.57, 0.012, 0.014]);
    const note = add(
      10 + bay,
      'magnet',
      'memo',
      'paper',
      [0.05, y, 0.016],
      [0.1, 0.1, 0.001],
      bay,
      'prop',
      1,
    );
    const magnet = add(
      10 + bay,
      'magnet',
      'magnet',
      'plastic',
      [0.05, y + 0.035, 0.022],
      [0.018, 0.018, 0.008],
      bay,
      'prop',
      1,
    );
    return { panel, liner, bin, handle, sockets, hinges, seals, note, magnet };
  }
  const cold = door(1, 0.66, 1.12),
    ice = door(2, 1.5, 0.49);
  const glass = add(1, 'fridge', 'glassShelf', 'glass', [0, 0.53, -0.35], [0.51, 0.012, 0.41]);
  const rail = add(1, 'fridge', 'shelfRail', 'plastic', [0.24, 0.517, -0.35], [0.03, 0.014, 0.41]);
  const adjacent = add(1, 'fridge', 'glassShelf', 'glass', [0, 0.83, -0.35], [0.51, 0.012, 0.41]);
  return { cold, ice, glass, rail, adjacent, start };
}

test('a struck screw pivots the pull at the surviving shoulder, then the whole cold bay follows its own hinge', async (t) => {
  const { cold, ice, glass, start } = fridge(t),
    { physics, advance, hit, body } = await start();
  const {
    panel,
    liner,
    bin,
    handle,
    sockets: [low, high],
    note,
    magnet,
  } = cold;
  const rest = physics.snapshot(),
    pin = high.center.clone();
  pin.z += 0.005;
  const binCenter = bin.center.clone(),
    noteCenter = note.center.clone();
  hit(handle, 'mallet', low.center);
  advance(11);
  assert.ok(low.loose && !high.loose && !handle.loose && !panel.loose);
  assert.ok(handle.center.z > 0.067 && panel.center.z < 0.005);
  same(pin.clone().applyMatrix4(handle.fit), pin.clone().applyMatrix4(high.fit));
  hit(panel, 'axe');
  advance(18);
  assert.ok(panel.center.z > 0.08 && !ice.panel.moved && !ice.note.moved && !glass.moved);
  same(pin.clone().applyMatrix4(handle.fit), pin.clone().applyMatrix4(high.fit));
  same(bin.center, binCenter.clone().applyMatrix4(panel.fit));
  same(note.center, noteCenter.clone().applyMatrix4(panel.fit));
  const swung = physics.snapshot(),
    here = handle.center.clone();
  advance(9);
  const resumed = handle.center.clone();
  physics.restore(swung);
  hit(handle);
  assert.ok(handle.loose && high.loose && !liner.loose && !panel.loose);
  assert.ok(
    new T.Vector3().copy(body(handle).linvel()).dot(new T.Vector3(0, 0, 1).transformDirection(panel.fit)) > 0,
  );
  physics.restore(swung);
  same(handle.center, here);
  advance(9);
  same(handle.center, resumed);
  hit(panel);
  assert.ok(panel.loose && liner.loose && bin.loose && handle.loose && note.free && magnet.free);
  assert.ok(!ice.panel.loose && !glass.loose && cold.hinges.every((p) => p.loose));
  physics.restore(rest);
  same(bin.center, binCenter);
  same(note.center, noteCenter);
  assert.ok(!low.loose && !note.free && !handle.moved);
});

test('seal torque is local; a broken rail drops only its own glass shelf, and a magnet cannot leave a floating note', async (t) => {
  const { cold, ice, glass, rail, adjacent, start } = fridge(t),
    { physics, hit, advance } = await start();
  const rest = physics.snapshot();
  hit(cold.panel, 'tap');
  advance(3);
  assert.ok(cold.panel.center.z > 0 && cold.panel.center.z < 0.01);
  advance(45);
  same(cold.panel.center, new T.Vector3(0, 0.66, 0));
  physics.restore(rest);
  hit(cold.seals[1]);
  advance(35);
  hit(cold.panel, 'tap');
  advance(35);
  assert.ok(cold.seals[1].loose && cold.panel.center.z > 0.08 && !ice.panel.moved);
  hit(cold.magnet);
  assert.ok(cold.magnet.loose && cold.note.loose && !ice.note.loose);
  hit(rail);
  assert.ok(rail.loose && glass.loose && !adjacent.loose && !cold.bin.loose);
  hit(cold.hinges[0], 'pry');
  assert.ok(!cold.panel.loose);
  hit(cold.hinges[1], 'pry');
  assert.ok(cold.panel.loose && !ice.panel.loose);
});

test('the two close handles pick opposite stiles; removing one side sheds only its own opened door', async (t) => {
  const { add, start } = apartment(t);
  const pair = [-1, 1].map((side) => ({
    stile: add(2, 'cupboard', 'gable', 'wood', [0.49 * side, 1.74, -0.16], [0.02, 0.72, 0.3]),
    door: add(2, 'cupboard', 'cupboard', 'wood', [0.25 * side, 1.74, 0], [0.495, 0.7, 0.022]),
    grip: add(2, 'cupboard', 'pull', 'metal', [0.028 * side, 1.57, 0.035], [0.018, 0.13, 0.04]),
  }));
  const [left, right] = pair,
    { physics, advance, hit } = await start(),
    rest = physics.snapshot();
  hit(left.grip);
  advance(26);
  const pivot = new T.Vector3(-0.4975, 1.74, 0);
  same(pivot.clone().applyMatrix4(left.door.fit), pivot);
  assert.ok(left.door.center.z > 0.14 && !right.door.moved && !right.grip.moved);
  hit(left.stile, 'pry');
  assert.ok(left.door.loose && left.grip.loose && !right.grip.loose);
  physics.restore(rest);
  hit(right.grip, 'pry');
  hit(right.door);
  advance(25);
  assert.ok(right.door.center.z > 0.1 && !left.door.moved && right.grip.loose);
});

test('the moving oven frame carries both panes, not the gasket; the filter and burner have opposite launch directions', async (t) => {
  const { add, start } = apartment(t);
  const frame = add(1, 'oven', 'ovenDoor', 'metal', [0, 0.5, 0], [0.59, 0.51, 0.04]);
  const panes = [0.01, -0.01].map((z) =>
    add(1, 'oven', 'ovenPane', 'glass', [0, 0.48, z], [0.47, 0.33, 0.008]),
  );
  panes[1].innerPane = true;
  const handle = add(1, 'oven', 'pull', 'metal', [0, 0.7, 0.05], [0.46, 0.025, 0.048]);
  const gasket = add(1, 'oven', 'gasket', 'plastic', [0, 0.5, -0.03], [0.56, 0.5, 0.01]);
  const hood = add(2, 'extractor', 'extractor', 'metal', [0, 1.56, -0.16], [0.6, 0.075, 0.5]);
  const filter = add(2, 'extractor', 'filter', 'metal', [0, 1.518, -0.16], [0.48, 0.008, 0.4]);
  const plate = add(1, 'hob', 'hotplate', 'metal', [0.15, 0.88, -0.15], [0.21, 0.012, 0.21]);
  const ring = add(1, 'hob', 'hobRing', 'metal', [0.15, 0.87, -0.15], [0.22, 0.006, 0.22]);
  const next = add(1, 'hob', 'hotplate', 'metal', [-0.15, 0.88, -0.15], [0.21, 0.012, 0.21]);
  const { hit, advance, body } = await start();
  hit(handle);
  advance(32);
  assert.ok(handle.center.z > 0.24 && handle.center.y < 0.55 && !gasket.moved);
  for (const pane of panes) assert.ok(pane.fit.equals(frame.fit) && !pane.loose);
  hit(panes[0], 'pry');
  assert.ok(panes[0].loose && !frame.loose && !panes[1].loose);
  hit(frame);
  assert.ok(frame.loose && panes[1].loose && handle.loose && !gasket.loose);
  hit(hood);
  assert.ok(filter.loose && !hood.loose && body(filter).linvel().y < 0);
  hit(plate);
  assert.ok(plate.loose && ring.loose && body(ring).linvel().y > 0 && !next.loose);
});

test('a native runner carries just its own loose load once, respects the player and preserves an interrupted slide', async (t) => {
  const { add, start } = apartment(t);
  const drawers = [1, 2].map((bay) => {
    const y = 0.25 * bay;
    const addPart = (role, kind, pos, dims, slot = 0) =>
      add(1, 'kitchen-drawer', role, kind, pos, dims, slot);
    const front = addPart('drawer', 'wood', [0, y, 0], [0.022, 0.24, 0.99]);
    const tray = addPart('drawerBox', 'wood', [-0.266, y, 0], [0.51, 0.19, 0.91], bay);
    const pull = addPart('pull', 'metal', [0.033, y + 0.086, 0], [0.043, 0.015, 0.16]);
    const spoon = add(
      10 + bay,
      'kitchen-drawer',
      'utensil',
      'metal',
      [-0.267, y - 0.07, 0.12],
      [0.18, 0.016, 0.04],
      bay,
      'prop',
      1,
    );
    return { front, tray, pull, spoon };
  });
  const [low, high] = drawers,
    { physics, advance, hit } = await start(),
    rest = physics.snapshot();
  hit(high.pull);
  advance(11);
  const halfway = physics.snapshot();
  advance(32);
  const distance = high.front.center.x;
  assert.ok(distance > 0.26 && distance < 0.5 && !low.front.moved && !high.spoon.free);
  assert.ok(Math.abs(high.spoon.center.x + 0.267 - distance) < 1e-5);
  hit(high.front);
  assert.ok(high.spoon.free && high.tray.loose && !low.spoon.free);
  physics.restore(halfway);
  advance(32);
  assert.ok(Math.abs(high.front.center.x - distance) < 1e-6 && !high.spoon.free);
  physics.restore(rest);
  hit(low.front);
  advance(48, { feet: new T.Vector3(0.39, 1.5, 0), radius: 0.19 });
  assert.ok(low.front.center.x > 0.09 && low.pull.box.max.x <= 0.2 && !high.spoon.moved);
});

test('only the slats on the failed transverse rail tip and catch on the lower tier', async (t) => {
  const { add, start } = apartment(t);
  const shelf = (role, x, y, z, dims) => add(1, 'shoe-rack', role, 'wood', [x, y, z], dims, 0, 'shelf');
  const [low, high] = [0.1, 0.33].map((y) => ({
    boards: [-0.1, 0, 0.1].map((z) => shelf('board', 0, y, z, [0.75, 0.02, 0.08])),
    ends: [-0.35, 0.35].map((x) => shelf('rail', x, y - 0.03, 0, [0.04, 0.04, 0.32])),
  }));
  const { hit, advance, physics } = await start();
  hit(high.ends[0]);
  advance(50);
  assert.ok(high.boards.every((p) => p.moved && !p.loose && p.box.min.y >= 0.109 && p.box.min.y < 0.12));
  assert.ok(low.boards.every((p) => !p.moved && !p.loose));
  const held = physics.snapshot();
  hit(high.ends[1], 'pry');
  assert.ok(high.boards.every((p) => p.loose));
  physics.restore(held);
  assert.ok(high.boards.every((p) => !p.loose && p.box.min.y >= 0.109));
});

test('the vanity top carries the basin and mixer, not the slatted shelf or the hinged doors', async (t) => {
  const { add, start } = apartment(t);
  const counter = add(1, 'vanity', 'counter', 'ceramic', [0, 0.73, 0], [0.9, 0.04, 0.44]);
  const basin = add(2, 'basin', 'basin', 'ceramic', [-0.1, 0.82, 0], [0.34, 0.14, 0.31], 0, 'prop', 1);
  const tap = add(3, 'tap', 'mixer', 'metal', [0.24, 0.81, 0], [0.06, 0.12, 0.06], 0, 'prop', 1);
  const slat = add(1, 'vanity', 'slat', 'wood', [0, 0.15, 0], [0.8, 0.02, 0.09]);
  const roll = add(4, 'paper-roll', 'paperRoll', 'paper', [0, 0.21, 0], [0.1, 0.1, 0.1], 0, 'prop', 1);
  const left = add(1, 'vanity', 'rail', 'wood', [-0.39, 0.15, 0], [0.03, 0.04, 0.39]);
  add(1, 'vanity', 'rail', 'wood', [0.39, 0.15, 0], [0.03, 0.04, 0.39]);
  const door = add(1, 'vanity', 'door', 'wood', [0.2, 0.51, 0.21], [0.39, 0.39, 0.02]);
  const knob = add(1, 'vanity', 'knob', 'metal', [0.04, 0.62, 0.235], [0.03, 0.03, 0.03]);
  const { hit, advance, physics } = await start(),
    rest = physics.snapshot();
  hit(knob);
  advance(30);
  assert.ok(door.center.z > 0.3 && !basin.free && !tap.free && !roll.free);
  hit(counter, 'pry');
  assert.ok(basin.free && tap.free && !roll.free && !door.loose);
  physics.restore(rest);
  hit(left);
  advance(15);
  assert.ok(slat.center.y < 0.15 && roll.free && !basin.free && !tap.free && !door.moved);
});

test('the dresser floor and its two handles stay with one drawer, not the next row or the top', async (t) => {
  const { add, start } = apartment(t);
  function board(x, y, z, w, h, d, role = 'board') {
    return add(1, 'dresser', role, role === 'handle' ? 'metal' : 'wood', [x, y, z], [w, h, d]);
  }
  const top = board(0, 0.98, 0, 1.4, 0.032, 0.49);
  const rail = board(0, 0.373, 0, 1.31, 0.015, 0.44, 'rail');
  function drawer(y) {
    const front = board(0, y, 0.226, 1.306, 0.189, 0.022),
      floor = board(0, y - 0.064, 0.005, 1.293, 0.012, 0.42);
    const back = board(0, y + 0.002, -0.198, 1.293, 0.12, 0.014);
    const handles = [-0.3325, 0.3325].map((x) => board(x, y, 0.252, 0.038, 0.038, 0.03, 'handle'));
    return { front, floor, back, handles };
  }
  const bottom = drawer(0.274),
    middle = drawer(0.472);
  const { hit, advance } = await start();
  hit(middle.handles[0]);
  advance(32);
  assert.ok(middle.front.center.z > 0.45 && !bottom.front.moved && !top.moved);
  for (const p of [middle.floor, middle.back, ...middle.handles]) assert.ok(p.fit.equals(middle.front.fit));
  hit(rail, 'pry');
  assert.ok(
    middle.front.loose && middle.floor.loose && middle.handles.every((p) => p.loose) && !bottom.front.loose,
  );
});

test('the crisper runs along the grip axis independently of the glass above it', async (t) => {
  const { add, start } = apartment(t);
  const drawer = add(1, 'fridge', 'crisper', 'plastic', [0, 0.21, 0], [0.416, 0.175, 0.512]);
  const handle = add(1, 'fridge', 'drawerGrip', 'plastic', [0.217, 0.28, 0], [0.018, 0.023, 0.264]);
  const glass = add(1, 'fridge', 'glassShelf', 'glass', [0, 0.32, 0], [0.41, 0.01, 0.51]);
  const { advance, hit } = await start();
  hit(handle);
  advance(38);
  assert.ok(drawer.center.x > 0.2 && handle.fit.equals(drawer.fit) && !glass.moved);
  hit(drawer);
  assert.ok(drawer.loose && handle.loose && !glass.loose);
});
