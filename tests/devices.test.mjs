import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createDevices } from '../src/devices/devices.js';
import { createJoints } from '../src/physics/joints.js';
import { createStructure } from '../src/physics/structure.js';
import { debris } from '../src/physics/debris.js';

function device(profile, study) {
  const parts = [null],
    id = 24;
  function add(kind, role, geometry) {
    geometry.computeBoundingBox();
    const box = geometry.boundingBox,
      base = new T.MeshStandardMaterial(),
      mesh = new T.Mesh(geometry, base);
    mesh.matrixAutoUpdate = false;
    const p = {
      kind,
      role,
      profile,
      study,
      mesh,
      base,
      id,
      index: parts.length,
      box: box.clone(),
      center: box.getCenter(new T.Vector3()),
      size: box.getSize(new T.Vector3()),
      apartment: true,
      fit: new T.Matrix4(),
    };
    p.local = new T.Matrix4().makeTranslation(-p.center.x, -p.center.y, -p.center.z);
    for (const [name, value] of [
      ['partId', p.index],
      ['outside', 1],
    ])
      geometry.setAttribute(
        name,
        new T.Uint8BufferAttribute(new Uint8Array(geometry.attributes.position.count).fill(value), 1),
      );
    parts.push(p);
    return p;
  }
  function start() {
    const fx = createDevices(parts),
      joints = createJoints(new Map([[id, parts.slice(1)]]));
    function strike(p, stage, point = p.center, tool) {
      const hit = {
        id,
        kind: p.kind,
        profile,
        study,
        tool,
        piece: p.index,
        role: p.role,
        stage,
        seed: 831 + stage,
        electric: false,
        localPoint: point,
        point: point.clone().applyMatrix4(p.mesh.matrix),
      };
      fx.contact(hit);
      const released = joints.release(p, hit);
      fx.mark(hit, stage);
      fx.tick(stage);
      return { hit, released };
    }
    return { fx, strike };
  }
  async function physical(t) {
    const scene = new T.Scene(),
      box = [-3, 3, -3, 3, 3],
      chips = await debris(scene, box);
    t.after(() => chips.world.free());
    const fx = createDevices(parts),
      room = {
        box,
        parts,
        devices: fx,
        fallen: [],
        byId: new Map([[id, parts.slice(1)]]),
        refresh: () => scene.updateMatrixWorld(true),
      };
    for (const p of parts.slice(1)) scene.add(p.mesh);
    const structure = createStructure(scene, room, chips);
    const history = [];
    function strike(p, localPoint = p.center, tool = 'mallet', shard, contact) {
      const stage = history.length + 1,
        mesh = p.shards?.[shard]?.mesh ?? p.mesh;
      const hit = {
        id,
        profile,
        study,
        tool,
        stage,
        piece: p.index,
        kind: p.kind,
        role: p.role,
        localPoint: localPoint.clone(),
        shard,
        point: localPoint.clone().applyMatrix4(mesh.matrix),
        seed: 839 + stage,
        nx: 0,
        nz: 1,
        electric: false,
        ...contact,
      };
      fx.contact(hit);
      structure.strike(hit);
      fx.mark(hit, stage);
      fx.tick(stage);
      history.push(hit);
      return hit;
    }
    function save() {
      return { state: structure.snapshot(), count: history.length };
    }
    function restore({ state, count }) {
      structure.restore(state);
      fx.clear();
      history.length = count;
      for (const hit of history) fx.mark(hit);
      fx.tick(10);
    }
    return { strike, save, restore, fx, structure, chips };
  }
  return { add, start, physical };
}

function tv() {
  const { add, start } = device('tv');
  const screen = add(
    'screen',
    'display',
    new T.BoxGeometry(0.005, 0.618, 1.098).translate(-1.9325, 0.925, 3.06),
  );
  add('plastic', 'housing', new T.BoxGeometry(0.036, 0.646, 1.119).translate(-1.953, 0.92, 3.06));
  const indicator = add('plastic', 'indicator', new T.BoxGeometry(0.002, 0.002, 0.004));
  const { fx, strike } = start();
  const shader = { uniforms: {}, fragmentShader: T.ShaderLib.standard.fragmentShader };
  screen.base.onBeforeCompile(shader);
  return {
    fx,
    screen,
    indicator,
    film: shader.uniforms,
    strike: (stage, z) => strike(screen, stage, new T.Vector3(-1.93, 0.88, z)),
    mask: () => shader.uniforms.filmMask.value.image.data,
  };
}

test('a cracked TV retains its film; only the peeled spot gives access to the diffuser', () => {
  const { fx, screen, strike, mask, indicator } = tv();
  const first = strike(1, 3.28);
  assert.equal(first.released.size, 0);
  assert.equal(first.hit.electric, false);
  assert.ok(mask().some((c, i) => i % 4 === 0 && c > 0));
  assert.ok(!mask().some((c, i) => i % 4 >= 2 && c > 0));
  const cracked = mask().slice(),
    lit = indicator.base.color.clone();
  const second = strike(2, 3.28);
  assert.equal(second.released.size, 0);
  assert.equal(second.hit.electric, true);
  assert.ok(indicator.base.color.r < lit.r);
  const flaked = mask().slice();
  assert.ok(screen.mesh.children.some((m) => m.geometry.attributes.position.getX(0) > -1.93));
  // Aim in original coordinates even when the screen has changed pose.
  screen.mesh.matrix.makeRotationY(0.73).setPosition(1, 0, -0.5);
  const third = strike(3, 3.28);
  assert.ok(third.hit.film.guide);
  assert.equal(third.hit.electric, false);
  assert.ok(mask().some((c, i) => i % 4 === 3 && c > 0));
  assert.ok(!mask().some((c, i) => i % 4 === 3 && c > 0 && !mask()[i - 1]));
  fx.clear();
  fx.mark(first.hit);
  fx.mark(second.hit);
  fx.tick(20);
  assert.deepEqual(mask(), flaked);
  const fresh = strike(3, 2.77);
  assert.equal(fresh.hit.film.guide, false);
  assert.equal(fresh.hit.electric, false);
  assert.ok(!mask().some((c, i) => i % 4 === 3 && c > 0));
  const last = strike(4, 2.77);
  assert.ok(last.hit.dismount);
  assert.equal(last.released.size, 0);
  assert.equal(strike(5, 2.77).released.size, 3);
  fx.clear();
  fx.mark(first.hit);
  assert.deepEqual(mask(), cracked);
  assert.ok(indicator.base.color.equals(lit));
  assert.equal(screen.mesh.children.length, 0);
  assert.ok(strike(2, 3.28).hit.electric);
});

test('the driver pulse dies before the crack; the dead matrix cannot relight on a later hit', () => {
  const { fx, strike, film } = tv();
  const { hit } = strike(1, 3.13),
    state = film.filmState.value;
  const { data, width } = film.filmMask.value.image,
    density = film.filmSize.value.z;
  let crushed = 0,
    hairlines = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i]) continue;
    const radius =
      Math.hypot(((i / 4) % width) - hit.film.x, Math.floor(i / 4 / width) - hit.film.y) / density;
    if (radius < 0.012 && data[i + 1] > 90) crushed++;
    if (radius > 0.046) hairlines++;
    assert.ok(radius < 0.22);
  }
  assert.ok(crushed > 50 && hairlines > 20);
  assert.ok(state.z > 0);
  fx.tick(1.45);
  assert.equal(state.z, 0);
  assert.equal(state.y, 1);
  strike(2, 3.13);
  fx.tick(2.4);
  assert.equal(state.y, 0);
  assert.equal(state.z, 0);
  strike(3, 3.13);
  assert.equal(state.y, 0);
  assert.equal(state.z, 0);
  fx.clear();
  fx.mark(hit);
  fx.tick(12);
  assert.equal(state.y, 1);
  assert.equal(state.z, 0);
});

test('near a bezel the scales stay on the active side and inside the glass', () => {
  const { screen, strike } = tv();
  strike(1, 3.608);
  strike(2, 3.608);
  for (const mesh of screen.mesh.children) {
    const a = mesh.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) {
      assert.ok(a.getX(i) >= -1.930001);
      assert.ok(a.getZ(i) >= 2.511 && a.getZ(i) <= 3.609);
    }
  }
  assert.ok(strike(3, 3.608).hit.film.guide);
});

test('a tilted laptop loses only the struck keys; key holes and the common electrical fault rewind', () => {
  const { add, start } = device('monitor');
  const lid = (z) =>
    new T.BoxGeometry(0.32, 0.2, 0.002).translate(0, 0, z).rotateX(0.4).translate(0, 0.87, -0.11);
  const panel = add('screen', 'display', lid(0));
  add('metal', 'body', lid(-0.004));
  const base = add('metal', 'base', new T.BoxGeometry(0.34, 0.012, 0.24).translate(0, 0.76, 0));
  const row = add(
    'plastic',
    'body',
    mergeGeometries(
      Array.from({ length: 11 }, (_, i) =>
        new T.BoxGeometry(0.015, 0.002, 0.013).translate((i - 5) * 0.019, 0.768, 0),
      ),
    ),
  );
  const { fx, strike } = start();
  const seesKey = (x) =>
    new T.Raycaster(new T.Vector3(x, 1, 0), new T.Vector3(0, -1, 0)).intersectObject(row.mesh).length > 0;
  const first = strike(row, 1, new T.Vector3(0.057, 0.769, 0));
  assert.ok(first.hit.keycaps);
  assert.equal(first.released.size, 0);
  assert.equal(seesKey(0.057), false);
  assert.ok(seesKey(-0.057));
  const screenHit = (n) =>
    strike(
      panel,
      n,
      new T.Vector3(0, 0.87, -0.11).add(
        new T.Vector3(0, 0, 0.001).applyAxisAngle(new T.Vector3(1, 0, 0), 0.4),
      ),
    );
  assert.ok(screenHit(1).hit.film);
  assert.ok(screenHit(2).hit.electric);
  assert.equal(strike(base, 2, new T.Vector3(0.1, 0.766, 0.08)).hit.electric, false);
  fx.clear();
  assert.ok(seesKey(0.057));
  fx.mark(first.hit);
  assert.equal(seesKey(0.057), false);
  assert.ok(seesKey(-0.057));
  assert.ok(strike(base, 2, new T.Vector3(0.1, 0.766, 0.08)).hit.electric);
});

test('a remote releases nearby buttons before the powered shell breaks', () => {
  const { add, start } = device('prop');
  const body = add('plastic', 'remoteCase', new T.BoxGeometry(0.18, 0.016, 0.05));
  const keys = [-0.06, -0.043, 0.052, 0.068].map((x) =>
    add('plastic', 'key', new T.BoxGeometry(0.007, 0.003, 0.009).translate(x, 0.01, 0)),
  );
  const { strike } = start();
  const first = strike(keys[0], 1, keys[0].center);
  assert.deepEqual([...first.released], keys.slice(0, 2));
  assert.equal(first.hit.electric, false);
  for (const q of first.released) q.loose = true;
  const next = strike(body, 2, body.center);
  assert.ok(next.hit.electric);
  assert.deepEqual([...next.released], [body, ...keys.slice(2)]);
});

const box = (x, y, z, w, h, d) => new T.BoxGeometry(w, h, d).translate(x, y, z);

test('a real aperture through the TV first reaches the light guide, then the populated board; rims and undo survive', async (t) => {
  const { add, physical } = device('tv', 'tv');
  const screen = add('screen', 'display', box(0, 1, 0.0205, 1.098, 0.618, 0.005));
  const standby = (screen.base.map = new T.Texture());
  const guide = add('plastic', 'lightGuide', box(0, 1, 0.0145, 1.098, 0.618, 0.006));
  const back = add('plastic', 'backlight', box(0, 1, 0.008, 1.098, 0.618, 0.006));
  const pcb = add('plastic', 'circuit', box(-0.094, 0.895, -0.011, 0.346, 0.192, 0.004));
  const chip = add('plastic', 'chip', box(-0.094, 0.895, -0.006, 0.04, 0.03, 0.006));
  const shell = add('plastic', 'housing', box(0, 1, -0.0155, 1.119, 0.646, 0.005));
  const foot = add('metal', 'stand', box(0.37, 0.64, 0, 0.03, 0.072, 0.031));
  const { strike, save, restore, chips } = await physical(t);
  function trace(dx = 0) {
    const ray = new T.Raycaster(new T.Vector3(pcb.center.x + dx, pcb.center.y, 0.2), new T.Vector3(0, 0, -1));
    const targets = [screen, guide, back, pcb, chip].flatMap((q) => q.shards ?? [q]).filter((q) => !q.loose);
    return ray.intersectObjects(
      targets.map((q) => q.mesh),
      false,
    )[0].object;
  }
  const at = pcb.center.clone();
  at.z = 0.023;
  const start = save();
  assert.ok(strike(screen, at, 'axe').deviceHeld);
  assert.equal(trace(), screen.mesh);
  const away = at.clone();
  away.x += 0.13;
  assert.ok(strike(screen, away, 'axe').deviceHeld);
  assert.equal(trace(0.13), screen.mesh);
  const puncture = strike(screen, at);
  assert.ok(puncture.electric);
  assert.equal(trace(), guide.mesh);
  assert.equal(puncture.faultScale, 0.19);
  for (const dx of [-0.052, 0.052]) assert.equal(trace(dx).userData.part, screen);
  for (const q of screen.shards)
    if (q.loose) {
      const pos = q.mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++)
        assert.ok(Math.hypot(pos.getX(i) - at.x, pos.getY(i) - at.y) < 0.05);
    }
  assert.equal(chips.world.getRigidBody(screen.handle).isEnabled(), false);
  assert.equal(screen.shards.length, 48);
  assert.equal(screen.shards.filter((p) => p.loose).length, 16);
  for (const q of screen.shards) assert.equal(q.mesh.material.map, q.loose ? null : standby);
  assert.ok(
    screen.shards.filter((p) => p.loose).every((p) => chips.world.getRigidBody(p.handle).linvel().z > 0),
  );
  const partial = save(),
    edge = trace(0.32);
  assert.ok(edge.userData.part === screen);
  const lip = screen.shards[edge.userData.shard];
  const second = at.clone();
  second.x += 0.32;
  assert.equal(strike(screen, second, 'mallet', edge.userData.shard).electric, false);
  assert.ok(lip.loose && !guide.loose);
  restore(partial);
  assert.ok(!lip.loose);
  assert.equal(trace(), guide.mesh);
  assert.equal(lip.mesh.material.map, standby);
  at.z = 0.0175;
  assert.equal(strike(guide, at).electric, false);
  assert.equal(trace(), chip.mesh);
  assert.equal(trace(0.08), pcb.mesh);
  assert.equal(trace(-0.08), pcb.mesh);
  assert.equal(trace(0.32).userData.part, screen);
  for (const layer of [screen, guide, back])
    assert.ok(layer.shards.some((q) => q.loose) && layer.shards.some((q) => !q.loose));
  assert.ok(!shell.loose && !foot.loose && !pcb.loose);
  assert.equal(strike(pcb).electric, false);
  assert.ok(chip.loose && !shell.loose && !foot.loose);
  restore(partial);
  assert.equal(trace(), guide.mesh);
  assert.ok(!guide.shards && !back.shards);
  restore(start);
  assert.equal(trace(), screen.mesh);
  assert.ok(!screen.shards && !screen.loose);
  assert.ok(strike(screen, at).electric);
});

const saw = {
  pressure: 6,
  localKerf: new T.Vector3(0, 1, 0),
  localNormal: new T.Vector3(0, 0, 1),
  cut: { angle: 0, radius: 0.18 },
};

test('the chain opens the entire TV stack; the bit punches only a spot in the glass', async (t) => {
  const { add, physical } = device('tv', 'tv');
  const screen = add('screen', 'display', box(0, 1, 0, 1.098, 0.618, 0.005));
  const guide = add('plastic', 'lightGuide', box(0, 1, -0.006, 1.098, 0.618, 0.006));
  const back = add('plastic', 'backlight', box(0, 1, -0.013, 1.098, 0.618, 0.006));
  const board = add('plastic', 'circuit', box(0, 1, -0.02, 0.35, 0.25, 0.004));
  const { strike, save, restore } = await physical(t),
    rest = save();
  const at = new T.Vector3(0, 1, 0.0025);
  function trace(x, y) {
    const ray = new T.Raycaster(new T.Vector3(x, y, 0.1), new T.Vector3(0, 0, -1));
    const meshes = [screen, guide, back, board]
      .flatMap((p) => p.shards ?? [p])
      .filter((p) => !p.loose)
      .map((p) => p.mesh);
    return ray.intersectObjects(meshes, false)[0]?.object;
  }
  for (const tool of ['axe', 'mallet', 'pry', 'saw', 'drill']) {
    const contact = { pressure: 6 };
    if (tool === 'saw' || tool === 'drill') contact.cut = { angle: 0, radius: 0.1 };
    if (tool === 'saw') contact.localKerf = new T.Vector3(0, 1, 0);
    let event = strike(screen, at, tool, undefined, contact);
    if (event.deviceHeld && tool !== 'saw') event = strike(screen, at, tool, undefined, contact);
    assert.ok(event.electric && event.broken, tool);
    if (tool === 'saw') {
      for (const y of [0.9, 1, 1.093]) assert.equal(trace(0, y), board.mesh);
      assert.equal(trace(0.035, 1).userData.part, screen);
      for (const p of [screen, guide, back])
        assert.ok(p.shards.some((q) => q.loose) && p.shards.some((q) => !q.loose));
    } else {
      assert.equal(trace(0, 1), guide.mesh, tool);
      assert.ok(!guide.loose && screen.shards.some((q) => !q.loose), tool);
    }
    if (tool === 'drill') assert.notEqual(trace(0, 1.03), guide.mesh);
    restore(rest);
    assert.equal(trace(0, 1), screen.mesh);
    assert.ok(!screen.shards && !guide.shards && !back.shards);
  }
});

test('a grazing diagonal saw pass reaches the PCB, can widen beside the slot and cannot propagate from debris', async (t) => {
  const { add, physical } = device('tv', 'tv');
  const screen = add('screen', 'screen', box(0, 1, 0, 1.098, 0.618, 0.005));
  const guide = add('plastic', 'lightGuide', box(0, 1, -0.006, 1.098, 0.618, 0.006));
  const back = add('plastic', 'backlight', box(0, 1, -0.013, 1.098, 0.618, 0.006));
  const pcb = add('plastic', 'circuit', box(0, 1, -0.021, 0.56, 0.33, 0.004));
  const rear = add('plastic', 'housing', box(0, 1, -0.027, 1.119, 0.646, 0.005));
  const { strike, save, restore, fx, structure } = await physical(t),
    rest = save();
  const at = new T.Vector3(-0.09, 1, 0.0025),
    inward = new T.Vector3(1.7, -0.4, -1).normalize();
  const localKerf = new T.Vector3(0.6, 0.8, 0),
    contact = { ...saw, inward, localKerf };
  function trace(point) {
    const ray = new T.Raycaster(point.clone().addScaledVector(inward, -0.2), inward);
    const surfaces = [screen, guide, back, pcb, rear].flatMap((p) => p.shards ?? [p]).filter((p) => !p.loose);
    return ray.intersectObjects(
      surfaces.map((p) => p.mesh),
      false,
    )[0].object;
  }
  const partial = {
    ...contact,
    scoring: true,
    id: screen.id,
    piece: screen.index,
    tool: 'saw',
    localPoint: at,
  };
  fx.contact(partial);
  assert.ok(!partial.deviceRelease && !partial.electric && !partial.film);
  const front = strike(screen, at, 'saw', undefined, contact);
  assert.ok(front.electric && front.film.guide && !pcb.loose && !rear.loose);
  for (const d of [-0.12, 0, 0.12]) assert.equal(trace(at.clone().addScaledVector(localKerf, d)), pcb.mesh);
  const first = save(),
    extra = structure.metrics().extra;
  const debris = { ...partial, scoring: false, shard: screen.shards.findIndex((q) => q.loose) };
  fx.contact(debris);
  assert.ok(!debris.deviceRelease && !debris.film);
  const next = at.clone().add(new T.Vector3(0.078, -0.0585, 0)),
    edge = trace(next);
  assert.equal(edge.userData.part, screen);
  const more = strike(screen, next, 'saw', edge.userData.shard, contact);
  assert.ok(more.broken && !more.electric);
  assert.equal(trace(next), pcb.mesh);
  assert.equal(structure.metrics().extra, extra);
  restore(first);
  assert.equal(trace(next), edge);
  assert.equal(trace(at), pcb.mesh);
  restore(rest);
  assert.equal(trace(at), screen.mesh);
  const cover = strike(rear, rear.center, 'saw', undefined, saw);
  assert.ok(!cover.electric && !cover.film && !screen.loose && !guide.loose);
});

test('a saw through a falling TV leaves no fixed glass in mid-air; undo restores the moving assembly', async (t) => {
  const { add, physical } = device('tv', 'tv');
  const screen = add('screen', 'screen', box(0, 1, 0, 1.098, 0.618, 0.005));
  const guide = add('plastic', 'lightGuide', box(0, 1, -0.006, 1.098, 0.618, 0.006));
  const rear = add('plastic', 'housing', box(0, 1, -0.016, 1.119, 0.646, 0.005));
  const foot = add('metal', 'stand', box(0.37, 0.64, 0, 0.03, 0.072, 0.031));
  const { strike, save, restore, structure } = await physical(t);
  strike(foot);
  for (let i = 0; i < 4; i++) structure.step();
  structure.draw();
  const before = save(),
    pose = screen.mesh.matrix.clone();
  assert.ok(screen.free && !pose.equals(new T.Matrix4()));
  const cut = strike(screen, new T.Vector3(0, 1, 0.0025), 'saw', undefined, saw);
  assert.ok(cut.electric && screen.loose && guide.loose && rear.free && !rear.loose);
  for (const p of [screen, guide]) assert.ok((p.shards ?? [p]).every((q) => q.loose));
  restore(before);
  assert.ok(screen.free && guide.free && !screen.shards && !guide.shards && screen.mesh.matrix.equals(pose));
});

test('a corner puncture clips its cells to the bezel without dropping the rest of the glass', async (t) => {
  const { add, physical } = device('tv', 'tv');
  const screen = add('screen', 'display', box(0, 1, 0, 1.098, 0.618, 0.005));
  const guide = add('plastic', 'lightGuide', box(0, 1, -0.006, 1.098, 0.618, 0.006));
  const { strike } = await physical(t);
  const edge = new T.Vector3(0.5488, 1.3088, 0.0025);
  strike(screen, edge);
  let area = 0;
  const tri = new T.Triangle();
  for (const q of screen.shards) {
    const {
      index,
      attributes: { position, normal },
    } = q.mesh.geometry;
    for (let i = 0; i < index.count; i += 3) {
      if (normal.getZ(index.getX(i)) < 0.99) continue;
      tri.setFromAttributeAndIndices(position, index.getX(i), index.getX(i + 1), index.getX(i + 2));
      assert.ok(tri.getArea() > 0);
      area += tri.getArea();
      if (q.loose) for (const pt of [tri.a, tri.b, tri.c]) assert.ok(pt.distanceTo(edge) < 0.056);
    }
    q.mesh.updateMatrixWorld();
  }
  assert.ok(Math.abs(area - 1.098 * 0.618) < 1e-6);
  const surfaces = screen.shards.filter((q) => !q.loose).map((q) => q.mesh);
  const ray = new T.Raycaster(edge.clone().setZ(0.1), new T.Vector3(0, 0, -1));
  assert.equal(ray.intersectObjects([...surfaces, guide.mesh], false)[0].object, guide.mesh);
  ray.ray.origin.y -= 0.09;
  assert.equal(ray.intersectObjects(surfaces, false)[0].object.userData.part, screen);
});

test('key sockets stay on the tilted laptop’s stationary bed; a deck strike still reaches the next stage', async (t) => {
  const { add, physical } = device('monitor', 'laptop');
  const pan = add('metal', 'base', box(0, 0.81, 0, 0.34, 0.005, 0.23));
  const bed = add('metal', 'keyboard', box(0, 0.82, 0, 0.29, 0.001, 0.11));
  const row = add(
    'plastic',
    'keyrow',
    mergeGeometries(
      Array.from({ length: 11 }, (_, i) => box((i - 5) * 0.019, 0.822, 0, 0.015, 0.002, 0.013)),
    ),
  );
  add('metal', 'hinge', box(0, 0.824, -0.109, 0.277, 0.01, 0.01));
  const lid = add('metal', 'lid', box(0, 0.93, -0.112, 0.338, 0.224, 0.005));
  const panel = add('screen', 'display', box(0, 0.93, -0.106, 0.32, 0.2, 0.0015));
  const { strike, save, restore, fx } = await physical(t);
  const before = save();
  strike(lid);
  fx.tick(2);
  const tilt = panel.mesh.matrix.clone();
  const left = strike(row, new T.Vector3(-0.057, 0.823, 0), 'axe');
  assert.ok(left.keycaps && !left.electric && !bed.loose && panel.mesh.matrix.equals(tilt));
  const [sockets] = bed.mesh.children,
    matrix = new T.Matrix4();
  assert.equal(sockets.count, left.keyLoss.length);
  sockets.getMatrixAt(0, matrix);
  assert.ok(Math.abs(matrix.elements[12] + 0.057) < 1e-5);
  const partial = save();
  const right = strike(row, new T.Vector3(0.057, 0.823, 0), 'axe');
  assert.ok(right.keycaps && !right.electric);
  assert.equal(sockets.count, left.keyLoss.length + right.keyLoss.length);
  const open = strike(bed);
  assert.ok(open.electric && panel.loose && bed.loose && !pan.loose);
  assert.equal(open.faultScale, 0.78);
  restore(partial);
  assert.equal(sockets.count, left.keyLoss.length);
  assert.ok(!bed.loose && panel.mesh.matrix.equals(tilt));
  restore(before);
  assert.equal(sockets.count, 0);
  assert.ok(!lid.loose);
});

test('laptop liner and cracked screen share a pin; next keyboard strike exposes the battery and circuit', async (t) => {
  const { add, physical } = device('monitor', 'laptop');
  const pan = add('metal', 'base', box(0, 0.81, 0, 0.34, 0.005, 0.23));
  const board = add('plastic', 'circuit', box(0, 0.815, 0.05, 0.29, 0.002, 0.11));
  const battery = add('plastic', 'battery', box(0, 0.815, -0.06, 0.3, 0.006, 0.09));
  const keyboard = add('metal', 'keyboardDeck', box(0, 0.82, 0, 0.34, 0.002, 0.228));
  const row = add('plastic', 'body', box(0, 0.823, 0.05, 0.29, 0.002, 0.014));
  const foot = add('plastic', 'body', box(0.1, 0.806, 0.08, 0.02, 0.002, 0.01));
  const pin = add('metal', 'hinge', box(0, 0.824, -0.109, 0.277, 0.01, 0.01));
  const lid = add('metal', 'lid', box(0, 0.93, -0.112, 0.338, 0.224, 0.005));
  const liner = add('plastic', 'lid', box(0, 0.93, -0.108, 0.334, 0.219, 0.0015));
  const screen = add('screen', 'display', box(0, 0.93, -0.106, 0.32, 0.2, 0.0015));
  const { strike, save, restore, fx, chips } = await physical(t);
  const before = save(),
    first = strike(lid);
  assert.ok(first.film && !first.electric && lid.loose && !pan.loose && !keyboard.loose);
  fx.tick(1.14);
  assert.ok(screen.center.z < -0.15);
  assert.ok(screen.mesh.matrix.equals(liner.mesh.matrix));
  assert.ok(screen.center.distanceTo(chips.world.getRigidBody(screen.handle).translation()) < 1e-5);
  assert.ok(pin.center.distanceTo(pin.center.clone().applyMatrix4(screen.mesh.matrix)) < 1e-6);
  const bent = save(),
    tilt = screen.mesh.matrix.clone();
  const next = strike(row);
  assert.ok(next.electric && row.loose && keyboard.loose && liner.loose && screen.loose && pin.loose);
  assert.ok(!pan.loose && !battery.loose && !foot.loose && !board.loose);
  assert.equal(strike(board).electric, false);
  restore(bent);
  assert.ok(!screen.loose && screen.mesh.matrix.equals(tilt));
  restore(before);
  assert.ok(!lid.loose && screen.mesh.matrix.equals(new T.Matrix4()));
});

test('sawing the keyboard opens the pan without a phantom screen hit; a tilted display takes its pin instead', async (t) => {
  const { add, physical } = device('monitor', 'laptop');
  const pan = add('metal', 'base', box(0, 0.81, 0, 0.34, 0.005, 0.23));
  const board = add('plastic', 'circuit', box(0, 0.815, 0.05, 0.29, 0.002, 0.11));
  const deck = add('metal', 'keyboardDeck', box(0, 0.82, 0, 0.34, 0.002, 0.228));
  const bed = add('metal', 'keyboard', box(0, 0.822, 0.05, 0.29, 0.001, 0.11));
  const keys = add(
    'plastic',
    'body',
    mergeGeometries(
      Array.from({ length: 11 }, (_, i) => box((i - 5) * 0.019, 0.824, 0.05, 0.015, 0.002, 0.013)),
    ),
  );
  const pin = add('metal', 'hinge', box(0, 0.824, -0.109, 0.277, 0.01, 0.01));
  const lid = add('metal', 'lid', box(0, 0.93, -0.112, 0.338, 0.224, 0.005));
  const liner = add('plastic', 'lid', box(0, 0.93, -0.108, 0.334, 0.219, 0.0015));
  const screen = add('screen', 'screen', box(0, 0.93, -0.106, 0.32, 0.2, 0.0015));
  const { strike, save, restore, fx } = await physical(t),
    rest = save();
  const at = new T.Vector3(0.057, 0.825, 0.05);
  const hit = strike(keys, at, 'saw', undefined, {
    ...saw,
    localKerf: new T.Vector3(0, 0, 1),
    localNormal: new T.Vector3(0, 1, 0),
  });
  assert.ok(hit.electric && !hit.film && !hit.deviceHeld && keys.loose && deck.shards && bed.shards);
  assert.ok(!board.loose && !pan.loose && !pin.loose && !screen.loose && !lid.loose);
  restore(rest);
  assert.ok(!keys.loose && !deck.shards && !bed.shards);
  strike(lid);
  fx.tick(1.15);
  const bent = save(),
    pose = screen.mesh.matrix.clone();
  const tear = strike(screen, new T.Vector3(0, 0.93, -0.10525), 'saw', undefined, saw);
  assert.ok(
    tear.electric && tear.film && screen.loose && liner.loose && pin.loose && !deck.loose && !pan.loose,
  );
  restore(bent);
  assert.ok(!screen.loose && !pin.loose && screen.mesh.matrix.equals(pose));
});

test('router vents free the combs but retain one real clip; a circuit hit takes the clip and cuts power', async (t) => {
  const { add, physical } = device('prop', 'router');
  add('plastic', 'routerCase', box(0, 0.82, 0, 0.21, 0.005, 0.127));
  const pcb = add('plastic', 'circuit', box(0, 0.83, 0, 0.17, 0.003, 0.106));
  const cover = add('plastic', 'routerCover', box(0, 0.85, 0, 0.21, 0.005, 0.127));
  cover.cuts = Array.from({ length: 6 }, (_, i) => {
    const g = box((i - 2.5) * 0.035, 0.85, 0, 0.035, 0.005, 0.127);
    g.setAttribute('outside', cover.mesh.geometry.attributes.outside);
    g.setAttribute('partId', cover.mesh.geometry.attributes.partId);
    return g;
  });
  add('plastic', 'routerRim', box(-0.104, 0.83, 0, 0.002, 0.025, 0.127));
  const antennas = [-0.073, 0.073].map((x) => {
    add('plastic', 'pivot', box(x, 0.83, -0.074, 0.014, 0.012, 0.016));
    return add('plastic', 'aerial', box(x, 0.906, -0.074, 0.008, 0.136, 0.008));
  });
  const { strike, fx, save, restore } = await physical(t);
  const at = new T.Vector3(-0.068, 0.8525, 0),
    rest = save();
  strike(cover, at, 'saw', undefined, saw);
  assert.ok(cover.shards.every((q) => q.loose) && !pcb.loose && !antennas[1].loose);
  restore(rest);
  assert.ok(!cover.shards && !cover.loose);
  const first = strike(cover, at);
  fx.tick(1.23);
  assert.ok(!first.electric && !pcb.loose);
  assert.ok(antennas[0].center.y < 0.89 && antennas[1].center.y > 0.9);
  const lip = cover.shards.find((q) => !q.loose);
  assert.equal(cover.shards.filter((q) => q.loose).length, 5);
  assert.ok(lip.mesh.geometry.boundingBox.min.x > 0);
  const after = save();
  strike(cover, new T.Vector3(0.09, 0.8525, 0), 'mallet', cover.shards.indexOf(lip));
  assert.ok(lip.loose && !pcb.loose);
  restore(after);
  assert.ok(!lip.loose);
  assert.ok(strike(pcb).electric && lip.loose);
});

test('opposite vent combs bend locally and independently; undo restores only the unstruck rib', () => {
  const { add, start } = device('prop', 'router');
  add('plastic', 'routerCase', box(0, 0.82, 0, 0.21, 0.005, 0.127));
  const cover = add('plastic', 'routerCover', box(0, 0.85, 0, 0.21, 0.005, 0.127));
  cover.cuts = Array.from({ length: 6 }, (_, i) => box((i - 2.5) * 0.035, 0.85, 0, 0.035, 0.005, 0.127));
  const { strike, fx } = start(),
    left = new T.Vector3(-0.104, 0.8525, 0.063),
    right = left.clone().setX(0.104);
  const first = strike(cover, 1, left).hit;
  assert.ok(first.deviceHeld && strike(cover, 2, right).hit.deviceHeld);
  fx.tick(3);
  const scars = cover.mesh.children;
  assert.equal(scars.length, 2);
  for (const scar of scars) {
    scar.geometry.computeBoundingBox();
    const { min, max } = scar.geometry.boundingBox;
    assert.ok(min.x >= cover.box.min.x && max.x <= cover.box.max.x && max.z <= cover.box.max.z);
  }
  fx.clear();
  cover.cuts = cover.cuts.map((g) => g.clone()); // Undo discarded the decoded vent geometry.
  fx.mark(first);
  assert.ok(strike(cover, 2, right).hit.deviceHeld);
  const open = strike(cover, 3, left);
  assert.ok(open.released.has(cover) && !open.hit.electric);
});

test('two router pivots or TV rails do not share wear, even after the nearest aerial is gone', () => {
  const router = device('prop', 'router');
  router.add('plastic', 'routerCase', box(0, 0.8, 0, 0.2, 0.01, 0.15));
  const [left, right] = [-0.073, 0.073].map((x) => ({
    pin: router.add('plastic', 'pivot', box(x, 0.81, -0.074, 0.01, 0.012, 0.016)),
    antenna: router.add('plastic', 'aerial', box(x, 0.884, -0.074, 0.008, 0.136, 0.008)),
  }));
  const { strike } = router.start();
  assert.ok(strike(left.antenna, 1).hit.deviceHeld);
  assert.deepEqual([...strike(left.antenna, 2).released], [left.antenna]);
  left.antenna.loose = true;
  assert.ok(strike(left.pin, 3).hit.deviceHeld);
  assert.deepEqual([...strike(left.pin, 4).released], [left.pin]);
  assert.ok(strike(right.pin, 5).hit.deviceHeld);
  const set = device('tv', 'tv');
  const rails = [-0.5, 0.5].map((x) => set.add('plastic', 'bezel', box(x, 1, 0, 0.01, 0.6, 0.036)));
  set.add('plastic', 'housing', box(0, 1, -0.02, 1, 0.6, 0.005));
  const tv = set.start();
  assert.ok(tv.strike(rails[0], 1).hit.deviceHeld && tv.strike(rails[1], 2).hit.deviceHeld);
  assert.deepEqual([...tv.strike(rails[0], 3).released], [rails[0]]);
});

test('remote caps, mat and shell open separately; only the shell releases cells and shorts the board', () => {
  const { add, start } = device('prop', 'remote');
  const shell = add('plastic', 'remoteCase', box(0, 0.8, 0, 0.04, 0.003, 0.16));
  const hatch = add('plastic', 'batteryCover', box(0, 0.8, 0.04, 0.036, 0.002, 0.074));
  const circuit = add('plastic', 'circuit', box(0, 0.813, 0, 0.037, 0.0016, 0.152));
  const pad = add('plastic', 'contactPad', box(0, 0.818, 0, 0.04, 0.002, 0.16));
  const keys = [-0.063, -0.048, 0.048].map((z) =>
    add('plastic', 'key', box(0, 0.821, z, 0.01, 0.003, 0.009)),
  );
  const { strike, fx } = start();
  const one = strike(keys[0], 1);
  assert.deepEqual([...one.released], keys.slice(0, 2));
  assert.ok(!one.hit.remoteCells && !one.hit.electric);
  for (const p of one.released) p.loose = true;
  const two = strike(pad, 2);
  assert.deepEqual([...two.released], [pad, keys[2]]);
  assert.ok(!two.hit.remoteCells && !two.hit.electric);
  for (const p of two.released) p.loose = true;
  const three = strike(circuit, 3);
  assert.ok(
    three.hit.remoteCells && three.hit.electric && three.released.has(shell) && three.released.has(hatch),
  );
  assert.equal(three.hit.spill.kind, 'cell');
  fx.clear();
  fx.mark(one.hit);
  fx.mark(two.hit);
  assert.ok(strike(hatch, 3).hit.electric);
});

test('separate groups of remote buttons can come off before the membrane and battery hatch', () => {
  const { add, start } = device('prop', 'remote');
  const shell = add('plastic', 'remoteCase', box(0, 0.8, 0, 0.04, 0.003, 0.16));
  const pad = add('plastic', 'contactPad', box(0, 0.818, 0, 0.04, 0.002, 0.16));
  const hatch = add('plastic', 'batteryCover', box(0, 0.8, 0.04, 0.036, 0.002, 0.074));
  const keys = [-0.068, -0.051, 0.051, 0.068].map((z) =>
    add('plastic', 'key', box(0, 0.821, z, 0.01, 0.003, 0.009)),
  );
  const { strike, fx } = start();
  const near = strike(keys[0], 1);
  for (const p of near.released) p.loose = true;
  const far = strike(keys[3], 2);
  assert.deepEqual([...far.released], [keys[3], keys[2]]);
  assert.ok(!far.hit.electric && !far.hit.remoteCells);
  for (const p of far.released) p.loose = true;
  assert.equal(pad.mesh.children.length, 2);
  assert.deepEqual([...strike(pad, 3).released], [pad]);
  pad.loose = true;
  const last = strike(hatch, 4);
  assert.ok(last.released.has(shell) && last.hit.electric && last.hit.remoteCells);
  assert.equal(last.hit.faultScale, 0.26);
  fx.clear();
  fx.mark(near.hit);
  assert.equal(pad.mesh.children.length, 1);
});

test('phone glass opens before the frame; receiver dial takes only its own index', () => {
  const phone = device('prop', 'phone');
  const body = phone.add('plastic', 'body', box(0, 0.8, 0, 0.079, 0.011, 0.157));
  const liner = phone.add('plastic', 'body', box(0, 0.806, 0, 0.074, 0.001, 0.15));
  const screen = phone.add('screen', 'body', box(0, 0.807, 0, 0.071, 0.0009, 0.147));
  const { strike } = phone.start();
  assert.ok(strike(screen, 1).hit.film);
  const second = strike(screen, 2);
  assert.ok(second.hit.electric && second.released.has(screen));
  assert.ok(!second.released.has(body) && !second.released.has(liner));
  screen.loose = true;
  const last = strike(liner, 3);
  assert.ok(last.released.has(body) && !last.hit.electric);
  const receiver = device('prop', 'receiver');
  receiver.add('metal', 'case', box(0, 0.8, 0, 0.45, 0.1, 0.3));
  const tuner = receiver.add('plastic', 'tuner', box(0, 0.81, 0.16, 0.205, 0.031, 0.003));
  const scale = receiver.add('plastic', 'scale', box(0, 0.81, 0.163, 0.002, 0.012, 0.001));
  const pair = [-0.17, 0.17].map((x) => [
    receiver.add('metal', 'dial', box(x, 0.8, 0.17, 0.03, 0.03, 0.024)),
    receiver.add('plastic', 'index', box(x, 0.81, 0.184, 0.002, 0.01, 0.001)),
  ]);
  const amp = receiver.start();
  assert.deepEqual([...amp.strike(pair[0][1], 1).released], pair[0]);
  assert.ok(amp.strike(scale, 2).hit.deviceHeld);
  const failed = amp.strike(tuner, 3);
  assert.ok(failed.hit.electric);
  assert.deepEqual([...failed.released], [tuner, scale]);
});

test('only refrigerator controls share a fault, not the door, shelf, or another appliance', () => {
  const { add, start } = device('cabinet', 'fridge');
  const body = add('metal', 'cooler', box(0, 1, 0, 0.6, 1.8, 0.02));
  const door = add('metal', 'fridgeDoor', box(0, 0.7, 0.6, 0.6, 1, 0.1));
  const shelf = add('glass', 'glassShelf', box(0, 0.5, 0.3, 0.55, 0.008, 0.5));
  const control = add('plastic', 'thermostat', box(0, 1.14, 0.54, 0.456, 0.108, 0.076));
  const board = add('plastic', 'circuit', box(0, 1.14, 0.58, 0.26, 0.072, 0.008));
  const chip = add('plastic', 'chip', box(0, 1.14, 0.59, 0.032, 0.04, 0.008));
  const status = add('plastic', 'status', box(-0.07, 1.14, 0.59, 0.05, 0.034, 0.006));
  const motor = add('metal', 'compressorMotor', box(0, 0.08, 0.25, 0.23, 0.09, 0.3));
  const { strike, fx } = start(),
    lit = status.base.color.clone();
  for (const q of [body, door, shelf]) {
    const hit = { id: q.id, piece: q.index, stage: 1 };
    fx.contact(hit);
    assert.ok(!hit.deviceHeld && !hit.deviceRelease && !hit.electric);
  }
  const first = strike(board, 1);
  assert.deepEqual([...first.released], [board, chip, status]);
  assert.ok(first.hit.electric);
  assert.ok(status.base.color.r < lit.r);
  assert.ok(strike(motor, 2, motor.center, 'mallet').hit.deviceHeld);
  const second = strike(motor, 3, motor.center, 'mallet');
  assert.deepEqual([...second.released], [motor]);
  assert.equal(second.hit.electric, false);
  fx.clear();
  assert.ok(status.base.color.equals(lit));
  assert.ok(strike(control, 1).hit.electric);
});

test('the chain follows local fittings and separates the powered subassembly in one pass', () => {
  const router = device('prop', 'router');
  router.add('plastic', 'routerCase', box(0, 0.8, 0, 0.2, 0.01, 0.15));
  const pins = [-0.073, 0.073].map((x) =>
    router.add('plastic', 'pivot', box(x, 0.81, -0.074, 0.01, 0.012, 0.016)),
  );
  const masts = pins.map((q) =>
    router.add('plastic', 'aerial', box(q.center.x, 0.884, -0.074, 0.008, 0.136, 0.008)),
  );
  const cut = router.start().strike(masts[0], 1, masts[0].center, 'saw');
  assert.deepEqual(cut.released, new Set([pins[0], masts[0]]));
  assert.ok(!cut.hit.electric);
  const receiver = device('prop', 'receiver');
  const chassis = receiver.add('metal', 'case', box(0, 0.8, 0, 0.45, 0.1, 0.3));
  const tuner = receiver.add('plastic', 'tuner', box(0, 0.81, 0.16, 0.205, 0.031, 0.003));
  const scale = receiver.add('plastic', 'scale', box(0.04, 0.81, 0.163, 0.002, 0.012, 0.001));
  const front = receiver.add('metal', 'faceplate', box(0, 0.8, 0.155, 0.45, 0.1, 0.009));
  const knob = receiver.add('metal', 'dial', box(0.17, 0.81, 0.17, 0.03, 0.03, 0.024));
  const amp = receiver.start(),
    fault = amp.strike(scale, 1, scale.center, 'saw');
  assert.ok(
    fault.hit.electric &&
      fault.released.has(tuner) &&
      fault.released.has(scale) &&
      !fault.released.has(chassis),
  );
  amp.fx.clear();
  assert.deepEqual(amp.strike(chassis, 1, chassis.center, 'saw').released, new Set([chassis, tuner, scale]));
  amp.fx.clear();
  assert.deepEqual(amp.strike(front, 1, front.center, 'saw').released, new Set([front, tuner, scale, knob]));
  const fridge = device('cabinet', 'fridge');
  const control = fridge.add('plastic', 'thermostat', box(0, 1.14, 0.54, 0.456, 0.108, 0.076));
  const board = fridge.add('plastic', 'circuit', box(0, 1.14, 0.58, 0.26, 0.072, 0.008));
  const chip = fridge.add('plastic', 'chip', box(0, 1.14, 0.59, 0.032, 0.04, 0.008));
  const grille = fridge.add('metal', 'compressor', box(0, 0.047, 0.571, 0.57, 0.074, 0.014));
  const motor = fridge.add('metal', 'compressorMotor', box(0, 0.045, 0.317, 0.2, 0.07, 0.2));
  fridge.add('metal', 'fridgeDoor', box(0, 0.7, 0.6, 0.6, 1, 0.1));
  const cold = fridge.start();
  const first = cold.strike(chip, 1, chip.center, 'saw');
  assert.ok(first.hit.electric);
  assert.deepEqual(first.released, new Set([control, board, chip]));
  const lower = cold.strike(grille, 2, grille.center, 'saw');
  assert.ok(!lower.hit.electric);
  assert.deepEqual(lower.released, new Set([grille, motor]));
});

test('sawing remote keys frees the cells and exposes the board; a phone loses glass and liner but retains its frame', () => {
  const remote = device('prop', 'remote');
  const shell = remote.add('plastic', 'remoteCase', box(0, 0.8, 0, 0.04, 0.003, 0.16));
  const hatch = remote.add('plastic', 'batteryCover', box(0, 0.8, 0.04, 0.036, 0.002, 0.074));
  const pcb = remote.add('plastic', 'circuit', box(0, 0.813, 0, 0.037, 0.0016, 0.152));
  const pad = remote.add('plastic', 'contactPad', box(0, 0.818, 0, 0.04, 0.002, 0.16));
  const key = remote.add('plastic', 'key', box(0, 0.821, 0.043, 0.01, 0.003, 0.009));
  const cut = remote.start().strike(key, 1, key.center, 'saw');
  assert.deepEqual(cut.released, new Set([shell, hatch, pad, key]));
  assert.ok(cut.hit.electric && cut.hit.spill.kind === 'cell' && !cut.released.has(pcb));
  const phone = device('prop', 'phone');
  phone.add('plastic', 'body', box(0, 0.8, 0, 0.079, 0.011, 0.157));
  const liner = phone.add('plastic', 'body', box(0, 0.806, 0, 0.074, 0.001, 0.15));
  const glass = phone.add('screen', 'screen', box(0, 0.807, 0, 0.071, 0.0009, 0.147));
  const hit = phone.start().strike(glass, 1, glass.center, 'saw');
  assert.deepEqual(hit.released, new Set([liner, glass]));
  assert.ok(hit.hit.electric && hit.hit.film && !hit.hit.deviceHeld);
});
