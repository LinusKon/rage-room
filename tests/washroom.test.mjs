import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Scene, Vector3 } from 'three';
import { createJoints, stageKey } from '../src/physics/joints.js';
import { createLiquids } from '../src/physics/liquids.js';
import { fastenWashroom, washroomRelease } from '../src/physics/washroom.js';

function fixtures() {
  const byId = new Map();
  let index = 0;
  function part(id, study, role, y, kind = 'plastic', parent) {
    const center = new Vector3(0, y, 0),
      size = new Vector3(0.02, 0.01, 0.02);
    const p = {
      id,
      index: ++index,
      study,
      role,
      kind,
      parent,
      center,
      size,
      box: new Box3().setFromCenterAndSize(center, size),
      profile: 'prop',
      apartment: true,
    };
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(p);
    return p;
  }
  function start() {
    const joints = createJoints(byId);
    return (p, stage = 1, tool = 'hammer') => {
      const hit = { stage, tool, kind: p.kind, nx: 1, nz: 0, plumbing: p.plumbing };
      const out = joints.release(p, hit);
      for (const q of out) q.loose = true;
      hit.broken = out.size;
      return { out, hit };
    };
  }
  return { byId, part, start };
}
const key = (p) => stageKey({ ...p, piece: p.index });

test('a direct mallet blow bursts the bottle but a loose nozzle cannot strike the bottle a second time', () => {
  const { part, byId } = fixtures();
  const body = part(9, 'dispenser', 'dispenser', 0.075),
    nozzle = part(9, 'dispenser', 'pump', 0.196);
  const stem = part(9, 'dispenser', 'pump', 0.17),
    batch = byId.get(9);
  for (const p of batch) p.contents = [];
  fastenWashroom(batch);
  const hit = { stage: 1, tool: 'hammer' };
  assert.equal(washroomRelease(batch, stem, hit).size, 0);
  assert.deepEqual(washroomRelease(batch, nozzle, hit), new Set([nozzle]));
  nozzle.loose = true;
  assert.equal(washroomRelease(batch, nozzle, hit), undefined);
  const hard = { stage: 1, tool: 'mallet' };
  assert.deepEqual(washroomRelease(batch, body, hard), new Set([body]));
  assert.equal(hard.scatter, 0);
  assert.equal(hard.spill, undefined);
});

test('a stripped tuft is gone when the head snaps; the second brush and the cup stay seated', () => {
  const { part, start } = fixtures();
  const cup = part(4, 'toothbrush', 'tumbler', 0.8, 'ceramic');
  const brush = (role, y, id = 91) => part(id, 'toothbrush', role, y, 'plastic', cup.id);
  const head = brush('toothbrush', 0.927),
    tuft = brush('bristles', 0.92),
    other = brush('bristles', 0.928);
  const shaft = brush('toothbrush', 0.833),
    tip = brush('bristles', 0.936),
    second = brush('toothbrush', 0.833, 15);
  const strike = start();
  assert.notEqual(key(head), key(shaft));
  assert.deepEqual(strike(tuft).out, new Set([tuft]));
  assert.deepEqual(strike(head).out, new Set([head, other, tip]));
  assert.equal(strike(shaft).out.size, 0);
  assert.deepEqual(strike(shaft, 2).out, new Set([shaft]));
  assert.ok(!second.loose && !cup.loose);
});

test('the brush shaft carries the grip and scrubber, not its pot or a previously pried lid', () => {
  const { part, start } = fixtures();
  const pot = part(22, 'brush', 'brushPot', 0.076, 'ceramic');
  const brush = (role, y, kind) => part(23, 'brush', role, y, kind, pot.id);
  const grip = brush('grip', 0.491),
    lid = brush('brushLid', 0.155, 'metal');
  const shaft = brush('brushHandle', 0.277, 'metal'),
    pad = brush('scrubber', 0.066);
  const strike = start();
  const pressed = strike(pad);
  assert.equal(pressed.out.size, 0);
  assert.equal(pressed.hit.scatter, 0);
  assert.deepEqual(strike(lid, 1, 'pry').out, new Set([lid]));
  assert.equal(strike(shaft, 1, 'axe').out.size, 0);
  assert.deepEqual(strike(shaft, 2, 'axe').out, new Set([shaft, grip, pad]));
  assert.ok(!pot.loose);
});

test('the pressed stem carries the nozzle, never the other way round, even when tipped', () => {
  const { part, start } = fixtures();
  const top = part(7, 'dispenser', 'pump', 1.061),
    body = part(7, 'dispenser', 'dispenser', 0.94);
  const stem = part(7, 'dispenser', 'pump', 1.035);
  const head = part(11, 'shampoo', 'pump', 1.01),
    collar = part(11, 'shampoo', 'cap', 0.988);
  const neck = part(11, 'shampoo', 'pump', 1.003, 'metal'),
    bottle = part(11, 'shampoo', 'toiletry', 0.9);
  const strike = start();
  assert.equal(strike(stem).out.size, 0);
  assert.deepEqual(strike(stem, 2).out, new Set([stem, top]));
  assert.ok(!body.loose);
  head.free = neck.free = collar.free = bottle.free = true;
  head.center.y = 0.8;
  assert.deepEqual(strike(head).out, new Set([head]));
  assert.deepEqual(strike(collar).out, new Set([collar, neck]));
  assert.ok(!bottle.loose);
});

test('opening closures is dry; each split package spends its own supply exactly once and rewinds', () => {
  const { part, start, byId } = fixtures();
  const lid = part(16, 'cosmetics', 'cap', 0.8, 'metal'),
    pot = part(16, 'cosmetics', 'cosmetics', 0.77);
  const tube = part(21, 'toothpaste', 'pasteTube', 0.76),
    cap = part(63, 'toothpaste', 'tubeCap', 0.76);
  const gel = part(17, 'shampoo', 'toiletry', 0.9),
    plug = part(17, 'shampoo', 'cap', 0.99);
  const strike = start(),
    water = createLiquids(new Scene(), { byId, box: [-2, 2, -2, 2, 3] });
  const amounts = new Map(water.metrics().packets);
  const blow = (p, stage, tool) => {
    const { hit, out } = strike(p, stage, tool);
    water.hit(p, hit);
    return out;
  };
  assert.deepEqual(blow(pot), new Set([lid]));
  assert.deepEqual(blow(cap), new Set([cap]));
  assert.equal(blow(tube).size, 0);
  assert.equal(blow(gel).size, 0);
  assert.equal(water.metrics().air, 0);
  const before = water.snapshot();
  function open() {
    assert.deepEqual(blow(gel, 2), new Set([gel, plug]));
    water.hit(plug, { nx: 1, nz: 0 });
    assert.ok(Math.abs(water.metrics().air - amounts.get(gel.index)) < 1e-6);
    assert.deepEqual(blow(pot, 2), new Set([pot]));
    assert.deepEqual(blow(tube, 2), new Set([tube]));
    assert.ok(Math.abs(water.metrics().air - [...amounts.values()].reduce((a, b) => a + b)) < 1e-6);
    assert.ok(water.metrics().packets.every(([, ml]) => ml === 0));
    return water.metrics();
  }
  const end = open();
  water.restore(before);
  for (const p of [gel, plug, pot, tube]) p.loose = false;
  assert.deepEqual(open(), end);
});

test('sink waste and strainer have independent wear from the bowl and the pressurized mixer', () => {
  const { part, start, byId } = fixtures();
  const tap = part(73, 'tap', 'mixer', 0.93, 'metal'),
    spout = part(73, 'tap', 'spout', 1.08, 'metal');
  const tip = part(73, 'tap', 'aerator', 1.05, 'metal'),
    sink = part(73, 'sink', 'basin', 0.77, 'metal');
  const seal = part(73, 'sink', 'drain', 0.671),
    waste = part(73, 'sink', 'waste', 0.68, 'metal');
  const plug = part(73, 'sink', 'strainer', 0.685, 'metal');
  const strike = start(),
    water = createLiquids(new Scene(), { byId, box: [-2, 2, -2, 2, 3] });
  assert.notEqual(key(sink), key(waste));
  assert.deepEqual(strike(plug).out, new Set([plug]));
  assert.equal(strike(sink, 2).out.size, 0);
  const torn = strike(waste, 2);
  water.hit(waste, torn.hit);
  assert.deepEqual(torn.out, new Set([waste, seal]));
  assert.deepEqual(water.metrics().jets, [0]);
  assert.deepEqual(strike(sink, 3).out, new Set([sink]));
  assert.ok(!tap.loose && !tip.loose && !spout.loose);
  const leak = strike(spout, 2);
  water.hit(spout, leak.hit);
  assert.ok(water.metrics().jets[0] > 0);
});

test('a precision cut drops only the fittings downstream of the severed mount', () => {
  const { part, start } = fixtures();
  const bowl = part(5, 'basin', 'basin', 0.84, 'ceramic'),
    waste = part(5, 'basin', 'waste', 0.73, 'metal');
  const plug = part(5, 'basin', 'stopper', 0.75, 'metal');
  const sink = part(9, 'sink', 'basin', 0.81, 'metal'),
    mixer = part(9, 'tap', 'mixer', 0.91, 'metal');
  const tube = part(9, 'tap', 'spout', 1.04, 'metal'),
    tip = part(9, 'tap', 'aerator', 1.02, 'metal');
  const valve = part(9, 'tap', 'valve', 0.94, 'metal'),
    knob = part(9, 'tap', 'tap', 0.96, 'metal');
  const strike = start();
  assert.deepEqual(strike(bowl, 1, 'saw').out, new Set([bowl, waste, plug]));
  assert.deepEqual(strike(tube, 1, 'drill').out, new Set([tube, tip]));
  assert.deepEqual(strike(mixer, 1, 'pry').out, new Set([mixer, valve, knob]));
  assert.ok(!sink.loose);
});

test('a cut through the shower insert lifts the grate, not the lower flange or the ceramic tray', () => {
  const { part, start, byId } = fixtures();
  const grate = part(3, 'shower-tray', 'grate', 0.0315, 'metal'),
    insert = part(3, 'shower-tray', 'drain', 0.029, 'metal');
  const pan = part(3, 'shower-tray', 'showerPan', 0.032, 'ceramic'),
    flange = part(3, 'shower-tray', 'drain', 0.0265, 'metal');
  const strike = start();
  assert.equal(washroomRelease(byId.get(3), pan, { stage: 1 }), undefined);
  assert.notEqual(key(insert), key(flange));
  assert.deepEqual(strike(insert, 1, 'drill').out, new Set([insert, grate]));
  assert.equal(strike(flange, 2).out.size, 0);
  assert.deepEqual(strike(flange, 3).out, new Set([flange]));
  assert.ok(!pan.loose);
});
