import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, BufferGeometry, Float32BufferAttribute, PerspectiveCamera, Scene, Vector3 } from 'three';
import { createViewArm } from '../src/render/view-arm.js';
import { createSwing } from '../src/render/swing.js';

// Bind-space landmarks in the native artwork, in the same axes as web_flat.
function piece(role, bay, name, points) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  return { name, role, bay, geometry, color: [1, 1, 1], metallic: 0, roughness: 0.5, map: null };
}
const emblem = 'S_Gear2_Enamel',
  sleeve = 'S_Arm0_Sweatshirt',
  thumb = 'S_Arm1_Leather';
function artwork() {
  return [
    piece('gear', 2, emblem, [-0.032745, 0.2495, -0.157465]),
    piece('arm', 0, sleeve, [0, 0, 0.635, 0, 0, 0.295, 0, 0, 0]),
    piece('arm', 1, thumb, [-0.046, 0.041, -0.079]),
  ];
}
function rig(...landmarks) {
  const arm = createViewArm(artwork().concat(landmarks), 1.6, 0.156, 0.412);
  const walk = new PerspectiveCamera(62, 1.6, 0.05, 50);
  function pose(age, weight = 0, clock = 0) {
    const plume = arm.update(age, 1, { phase: 1, weight }, 0, walk, clock);
    arm.scene.updateMatrixWorld();
    return plume;
  }
  function point(name, i = 0) {
    const mesh = arm.scene.getObjectByName(name);
    return mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld);
  }
  function project(age, weight) {
    pose(age, weight);
    const p = point(emblem).project(arm.camera);
    return [0.5 + 0.5 * p.x, 0.5 - 0.5 * p.y];
  }
  return { ...arm, pose, point, project };
}

test('all four apartment arcs descend through the reticle at web contact and settle back on the right', () => {
  const { start, project } = rig();
  const [u, v] = project(Infinity);
  assert.ok(u > 0.63 && u < 0.75 && v > 0.28 && v < 0.4);
  for (let i = 0; i < 4; ++i) {
    start(0.5, 0.5, i);
    let previous = project(0.08)[1];
    assert.ok(previous < 0);
    for (let ms = 88; ms <= 200; ms += 8) {
      const [, y] = project(ms / 1000);
      assert.ok(y > previous);
      previous = y;
    }
    assert.ok(previous > 0.72);
    const [x, y] = project(0.156, 1);
    assert.ok(Math.abs(x - 0.5) < 0.015 && Math.abs(y - 0.5) < 0.03);
    const [endX, endY] = project(0.412);
    assert.ok(Math.hypot(endX - u, endY - v) < 1e-6);
  }
  start(0.18, 0.73, 0);
  const [x, y] = project(0.156);
  assert.ok(Math.hypot(x - 0.18, y - 0.73) < 0.025);
});

test('the skinned sleeve keeps both segment lengths and the thumb curls relative to the moving artwork without drift', () => {
  const { scene, start, pose, point } = rig();
  const localThumb = () => scene.getObjectByName(emblem).worldToLocal(point(thumb));
  start(0.5, 0.5, 1);
  pose(Infinity);
  const rest = localThumb();
  for (const age of [0, 0.08, 0.156, 0.21, 0.32, 0.412]) {
    pose(age);
    const shoulder = point(sleeve),
      elbow = point(sleeve, 1),
      wrist = point(sleeve, 2);
    assert.ok(Math.abs(shoulder.distanceTo(elbow) - 0.34) < 1e-6);
    assert.ok(Math.abs(wrist.distanceTo(elbow) - 0.295) < 1e-6);
    assert.ok(scene.getObjectByName(emblem).worldToLocal(wrist).length() < 1e-6);
    if (age === 0.156) assert.ok(rest.distanceTo(localThumb()) > 0.001);
  }
  assert.ok(rest.distanceTo(localThumb()) < 1e-6);
});

test('on a strike the middle pad takes up slack before the thumb locks, then both release', () => {
  const middle = 'S_Arm3_Leather';
  const arm = rig(piece('arm', 3, middle, [-0.029, 0.0407, -0.0798]));
  const hand = arm.scene.getObjectByName('hand_r');
  const local = (name) => hand.worldToLocal(arm.point(name));
  for (const name of ['axe', 'mallet', 'pry']) {
    arm.setTool(name);
    arm.pose(Infinity);
    const rest = local(middle),
      opposed = local(thumb);
    arm.start(0.5, 0.5, 0);
    arm.pose(0.018);
    assert.ok(local(middle).x > rest.x + 0.00015, name);
    assert.ok(local(thumb).distanceTo(opposed) < 1e-6, name);
    arm.pose(0.156);
    const press = local(middle).x - rest.x;
    assert.ok(press > 0.0006 && press < 0.003, name);
    assert.ok(local(thumb).distanceTo(opposed) > 0.001, name);
    arm.pose(0.412);
    assert.ok(local(middle).distanceTo(rest) < 1e-6, name);
    assert.ok(local(thumb).distanceTo(opposed) < 1e-6, name);
  }
});

test('the power index follows the moving trigger face and the bracing glove squeezes without slipping', () => {
  const index = 'S_Arm2_Leather',
    middle = 'S_Arm3_Leather';
  const arm = rig(
    piece('arm', 2, index, [-0.0069, 0.066, -0.1012]),
    piece('arm', 3, middle, [-0.029, 0.0407, -0.0798]),
  );
  for (const name of ['saw', 'drill']) {
    arm.setTool(name);
    arm.pose(Infinity);
    const root = arm.scene.getObjectByName(name),
      button = root.getObjectByName('power-trigger');
    const indexPad = () => button.worldToLocal(arm.point(index));
    const supportPad = () => root.worldToLocal(arm.point(middle + '_left'));
    const rest = indexPad(),
      open = supportPad();
    assert.ok(Math.abs(rest.z + 30.5) < 2 && Math.abs(rest.y - 32) < 4, name);
    arm.setActive(true);
    for (const clock of [0.025, 0.07, 0.14, 0.2]) {
      if (clock === 0.14) arm.contact(1, false);
      arm.pose(Infinity, 0.3, clock);
      assert.ok(indexPad().distanceTo(rest) < 0.01, name);
    }
    assert.ok(button.position.z > 3, name);
    const movement = supportPad().distanceTo(open);
    assert.ok(movement > 0.5 && movement < 4, name);
    arm.setActive(false);
    arm.pose(Infinity, 0, 0.3);
    arm.pose(Infinity, 0, 0.4);
    assert.equal(button.position.z, 0);
    assert.ok(indexPad().distanceTo(rest) < 0.01, name);
    assert.ok(supportPad().distanceTo(open) < 0.1, name);
  }
});

// Measure actual geometry in the overlay camera, not the motion solver's goal.
function closest(arm, tool, u, v) {
  const p = new Vector3();
  let distance = Infinity;
  arm.scene.getObjectByName(tool).traverseVisible((mesh) => {
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.material.transparent) return;
    const vertices = mesh.geometry.attributes.position;
    for (let i = 0; i < vertices.count; ++i) {
      p.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld).project(arm.camera);
      distance = Math.min(distance, Math.hypot(0.5 + 0.5 * p.x - u, 0.5 - 0.5 * p.y - v));
    }
  });
  return distance;
}

test('sledge and pry meet a targeted pixel on contact, clear the reticle at rest and swap back to the axe', () => {
  const arm = rig();
  for (const name of ['mallet', 'pry']) {
    arm.setTool(name);
    for (const [u, v] of [
      [0.5, 0.5],
      [0.28, 0.61],
      [0.72, 0.29],
    ]) {
      arm.start(u, v, 1);
      arm.pose(0.156, 1);
      assert.ok(closest(arm, name, u, v) < 0.023, name);
      arm.pose(0.412);
      assert.ok(closest(arm, name, 0.5, 0.5) > 0.04, name);
    }
  }
  arm.setTool('axe');
  arm.pose(Infinity);
  const meshes = [];
  arm.scene.traverseVisible((o) => {
    if (o.isMesh) meshes.push(o.name);
  });
  assert.deepEqual(meshes.sort(), [sleeve, thumb, emblem].sort());
});

test('the supporting palm stays on the same front grip under load, walking, breakthrough and tool changes', () => {
  const arm = rig(),
    scene = arm.scene;
  for (const name of ['saw', 'drill']) {
    arm.setTool(name);
    const root = scene.getObjectByName(name),
      left = scene.getObjectByName('hand_l');
    const grip = name === 'saw' ? new Vector3(-78, 52, -112) : new Vector3(-18, 71, -48);
    let loaded;
    for (const time of [0, 0.08, 0.18, 0.28, 0.34, 0.45, 0.67]) {
      arm.setActive(time > 0 && time < 0.45);
      if (time === 0.08) arm.contact(1, false);
      if (time === 0.28) arm.contact(0, true);
      arm.update(Infinity, 1, { phase: 1, weight: 0.7, lean: 0.6, turn: 0.047 }, 0, null, time);
      scene.updateMatrixWorld();
      const palm = left.localToWorld(new Vector3(-0.006, 0.032, -0.081));
      assert.ok(palm.distanceTo(root.localToWorld(grip.clone())) < 1e-6);
      const elbow = arm.point(sleeve + '_left', 1),
        wrist = arm.point(sleeve + '_left', 2);
      assert.ok(Math.abs(elbow.distanceTo(wrist) - 0.295) < 1e-6);
      if (time === 0.18) loaded = wrist;
      if (time === 0.34) assert.ok(wrist.z < loaded.z - 0.025);
    }
    arm.setTool('spray');
    let visible = false;
    scene.traverseVisible((o) => {
      if (o.name === sleeve + '_left') visible = true;
    });
    assert.ok(!visible);
  }
});

test('the chain fights both wrists sideways and into the cut much more under load than at free speed', () => {
  const arm = rig();
  arm.setTool('saw');
  arm.setActive(true);
  function excursion(start, pressure) {
    arm.contact(pressure, false);
    const right = new Box3(),
      left = new Box3();
    for (let i = 1; i <= 60; i++) {
      arm.pose(Infinity, 0, start + i / 60);
      if (i <= 24) continue; // Do not count raising the bar or leaning into it.
      right.expandByPoint(arm.point(sleeve, 2));
      left.expandByPoint(arm.point(sleeve + '_left', 2));
    }
    return [right.getSize(new Vector3()), left.getSize(new Vector3())];
  }
  const free = excursion(0, 0),
    loaded = excursion(1, 1);
  for (let i = 0; i < 2; i++) {
    assert.ok(loaded[i].x > Math.max(0.012, free[i].x * 2));
    assert.ok(loaded[i].z > Math.max(0.022, free[i].z * 2));
  }
});

test('saw vibration keeps the centre ray fixed and never survives release, reset or switching to the can', () => {
  const swing = createSwing(artwork(), new Scene());
  const camera = new PerspectiveCamera(62, 1.6, 0.05, 50),
    gait = { phase: 0, weight: 0 };
  camera.position.set(1, 1.7, -2);
  camera.rotation.set(-0.63, 1.23, 0.02, 'YXZ');
  camera.updateMatrixWorld();
  const base = camera.matrixWorld.clone(),
    aim = camera.quaternion.clone();
  const direction = camera.getWorldDirection(new Vector3());
  function vibration() {
    let angle;
    swing.withVibration(camera, () => {
      assert.ok(camera.getWorldDirection(new Vector3()).distanceTo(direction) < 1e-12);
      angle = camera.quaternion.angleTo(aim);
    });
    assert.ok(camera.quaternion.equals(aim) && camera.matrixWorld.equals(base));
    return angle;
  }
  const pose = (t, reduced = false) => swing.pose(Infinity, 1, gait, camera, t, reduced);
  swing.setTool('saw');
  swing.setActive(true);
  pose(0.1);
  pose(0.2);
  assert.ok(vibration() < 1e-7);
  swing.contactLoad(1);
  let peak = 0;
  for (let i = 1; i <= 30; i++) {
    pose(0.2 + i / 60);
    peak = Math.max(peak, vibration());
  }
  assert.ok(peak > 0.001 && peak < 0.008);
  pose(0.72, true);
  assert.ok(vibration() < 1e-7);
  swing.contactLoad(1, true);
  pose(0.77);
  swing.setActive(false);
  assert.ok(vibration() < 1e-7);
  swing.setActive(true);
  pose(0.8);
  assert.ok(vibration() < 1e-7);
  swing.contactLoad(1);
  pose(0.9);
  swing.reset();
  assert.ok(vibration() < 1e-7);
  swing.setActive(true);
  swing.contactLoad(1);
  pose(1);
  swing.setTool('spray');
  swing.setActive(true);
  swing.contactLoad(1.3);
  pose(1.1);
  assert.ok(vibration() < 1e-7);
});

test('switching from the valve to a narrow grip restores the curl, settles and still reaches an immediate contact', () => {
  const arm = rig(),
    index = arm.scene.getObjectByName('index_03_r');
  const tip = () => index.localToWorld(new Vector3(0.014, 0, 0.047));
  arm.setTool('pry');
  arm.pose(Infinity);
  const original = tip();
  arm.setTool('spray');
  arm.pose(Infinity);
  const pad = arm.scene.getObjectByName('valve-pad');
  assert.ok(pad.visible);
  assert.ok(!arm.scene.getObjectByName(thumb).visible);
  function gap() {
    const can = arm.scene.getObjectByName('spray'),
      v = new Vector3();
    let min = Infinity;
    for (let i = 0; i < pad.geometry.attributes.position.count; i++) {
      can.worldToLocal(pad.localToWorld(pad.getVertexPosition(i, v)));
      if (Math.hypot(v.x, v.z) < 9) min = Math.min(min, v.y);
    }
    return min;
  }
  const idle = gap();
  assert.ok(Math.abs(idle - 84.5) < 0.65);
  arm.setActive(true);
  arm.pose(Infinity, 0, 0.1);
  arm.pose(Infinity, 0, 0.2);
  assert.ok(Math.abs(gap() - idle + 3.2) < 0.1);
  arm.setTool('pry', 0);
  arm.pose(Infinity);
  assert.ok(!pad.visible);
  assert.ok(arm.scene.getObjectByName(thumb).visible);
  assert.ok(tip().y < original.y - 0.16);
  arm.start(0.5, 0.5, 0);
  arm.pose(0.156, 0, 0.156);
  assert.ok(closest(arm, 'pry', 0.5, 0.5) < 0.023);
  arm.pose(Infinity, 0, 0.45);
  assert.ok(tip().distanceTo(original) < 0.005);
  arm.setTool('axe', 0.5);
  arm.reset();
  arm.pose(Infinity, 0, 0.5);
  assert.ok(arm.point(emblem).y > 0);
});

test('the spray grip seats opposing leather patches on the barrel and keeps the jet clear', () => {
  const arm = rig();
  arm.setTool('spray');
  const can = arm.scene.getObjectByName('spray'),
    pad = arm.scene.getObjectByName('valve-pad');
  const outlet = can.getObjectByName('spray-outlet'),
    v = new Vector3();
  arm.setActive(true);
  for (const clock of [0, 0.055, 0.15, 0.21]) {
    arm.pose(Infinity, 0, clock);
    let thumb = 0,
      fingers = 0,
      clearance = Infinity;
    for (let i = 0; i < pad.geometry.attributes.position.count; i++) {
      pad.localToWorld(pad.getVertexPosition(i, v));
      can.worldToLocal(v);
      if (v.y > 0 && v.y < 44 && Math.abs(Math.hypot(v.x, v.z) - 26) < 0.7) {
        if (v.z > 22 && v.x < 0) thumb++;
        if (v.x < -22 && v.z < 0) fingers++;
      }
      if (v.y > 65) {
        outlet.worldToLocal(can.localToWorld(v));
        if (v.z < 0) clearance = Math.min(clearance, Math.hypot(v.x, v.y));
      }
    }
    assert.ok(thumb > 10 && fingers > 10, `thumb ${thumb}, fingers ${fingers}`);
    assert.ok(clearance > 2, `bore clearance ${clearance}`);
  }
});

test('the can tips away from the eye and the nozzle faces downrange throughout a spray stroke', () => {
  const arm = rig();
  arm.setTool('spray');
  const can = arm.scene.getObjectByName('spray'),
    outlet = can.getObjectByName('spray-outlet');
  arm.setActive(true);
  for (const clock of [0, 0.06, 0.12, 0.2, 0.3, 0.4, 0.5]) {
    if (clock === 0.3) arm.setActive(false);
    arm.pose(Infinity, 0.5, clock);
    const top = can.localToWorld(new Vector3(0, 78, 0));
    const bottom = can.localToWorld(new Vector3(0, -100, 0));
    const jet = new Vector3(0, 0, -1).transformDirection(outlet.matrixWorld);
    assert.ok(top.z < bottom.z - 0.02);
    assert.ok(jet.z < -0.9 && jet.x < 0);
  }
});

test('held tools advance from idle with an infinite swing age; reset releases the motor or valve without unequipping', () => {
  const arm = rig(),
    hand = arm.scene.getObjectByName('hand_r');
  for (const name of ['saw', 'drill', 'spray']) {
    arm.setTool(name);
    arm.pose(Infinity);
    const root = arm.scene.getObjectByName(name);
    const idle = hand.getWorldPosition(new Vector3());
    assert.ok(closest(arm, name, 0.5, 0.5) > 0.05, name);
    arm.setActive(true);
    arm.pose(Infinity, 0, 0.1);
    const plume = arm.pose(Infinity, 0, 0.2);
    if (name === 'spray') {
      assert.ok(plume?.material.depthTest && !plume.material.depthWrite);
      assert.ok(!arm.scene.getObjectById(plume.id));
    }
    assert.ok(idle.distanceTo(hand.getWorldPosition(new Vector3())) > 0.04, name);
    if (name !== 'spray') assert.ok(closest(arm, name, 0.5, 0.5) < 0.045, name);
    const animated = () => {
      const values = [];
      root.traverseVisible((o) => {
        if (o.isInstancedMesh) values.push(...o.instanceMatrix.array);
        else if (o.isGroup && o !== root) values.push(...o.matrix.elements);
      });
      if (plume?.visible) values.push(plume.material.uniforms.time.value);
      return values;
    };
    const running = animated();
    arm.pose(Infinity, 0, 0.24);
    assert.notDeepEqual(animated(), running, name);
    arm.setActive(false);
    arm.pose(Infinity, 0, 0.34);
    assert.equal(arm.pose(Infinity, 0, 0.44), undefined);
    const released = animated();
    arm.pose(Infinity, 0, 0.54);
    assert.deepEqual(animated(), released, name);
    arm.setActive(true);
    arm.pose(Infinity, 0, 0.64);
    arm.reset();
    arm.pose(Infinity);
    assert.equal(arm.scene.getObjectByName(name), root);
    assert.ok(idle.distanceTo(hand.getWorldPosition(new Vector3())) < 1e-6, name);
  }
});

test('the mixing stroke reverses the wrist with the ball, keeps the valve closed and settles back to idle', () => {
  const arm = rig();
  arm.setTool('spray');
  const outlet = arm.scene.getObjectByName('spray-outlet');
  const sample = (t) => {
    assert.equal(arm.pose(Infinity, 0, t), undefined);
    return outlet.getWorldPosition(new Vector3());
  };
  const idle = sample(0);
  arm.shake(0);
  const top = sample(0.081),
    bottom = sample(0.181),
    up = sample(0.316);
  assert.ok(top.y - bottom.y > 0.045 && up.y - bottom.y > 0.045);
  assert.ok(sample(1.2).distanceTo(idle) < 0.006);
  arm.shake(1.3);
  sample(1.48);
  arm.shake(-Infinity);
  assert.ok(sample(1.49).distanceTo(idle) < 0.006);
});
