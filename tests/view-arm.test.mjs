import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferGeometry, Float32BufferAttribute, PerspectiveCamera, Vector3 } from 'three';
import { createViewArm } from '../src/render/view-arm.js';

// Bind-space landmarks in the native artwork, in the same axes as web_flat.
function piece(role, bay, name, points) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  return { name, role, bay, geometry, color: [1, 1, 1], metallic: 0, roughness: 0.5, map: null };
}
const emblem = 'S_Gear2_Enamel',
  sleeve = 'S_Arm0_Sweatshirt',
  thumb = 'S_Arm1_Leather';
function rig() {
  const arm = createViewArm(
    [
      piece('gear', 2, emblem, [-0.032745, 0.2495, -0.157465]),
      piece('arm', 0, sleeve, [0, 0, 0.635, 0, 0, 0.295, 0, 0, 0]),
      piece('arm', 1, thumb, [-0.046, 0.041, -0.079]),
    ],
    1.6,
    0.156,
    0.412,
  );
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
