import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Vector3, Vector4 } from 'three';
import { createPicker } from '../src/game/picking.js';
import {
  bindInstrument,
  instrumentHit,
  RESONANCE_RATE,
  resonanceFrames,
  resonate,
} from '../src/physics/instruments.js';

function piece(role, bay = 0) {
  const mesh = new Mesh(new BoxGeometry(0.1, 0.4, 0.1));
  mesh.geometry.computeBoundingBox();
  mesh.matrix.makeRotationY(0.47).setPosition(-1, 0.4, 2);
  return { role, bay, mesh };
}

function strike(p, local) {
  const hit = { point: local.applyMatrix4(p.mesh.matrix) };
  instrumentHit(p, hit);
  return hit.instrument;
}

function piano(count = 52) {
  const left = piece('keys'),
    right = piece('keys', 1),
    housing = piece('housing');
  const span = new Vector4(0.6, 0.8, -0.37, 1 / 0.0235),
    depth = new Vector4(-0.2, 4, count, 0);
  left.base = { userData: { piano: { span, depth } } };
  bindInstrument([left, right, housing]);
  function play(u, v = 0.85, part = u < count / 2 ? left : right) {
    const x = span.z + u / span.w,
      z = depth.x + v / depth.y;
    return strike(part, new Vector3(span.x * x - span.y * z, 0, span.y * x + span.x * z));
  }
  return { left, right, housing, play };
}

test('a rotated and moved keyboard follows its white keys and only the raised part of a black key', () => {
  const { left, play } = piano();
  assert.equal(play(0.4).midi, 21); // A0
  assert.equal(play(51.6).midi, 108); // C8
  assert.equal(play(23.9, 0.35).midi, 61); // C#4
  assert.equal(play(23.9).midi, 60);
  assert.equal(play(24.1).midi, 62);
  assert.equal(play(22.9, 0.35).midi, 59); // no B# between B and C
  left.mesh.matrix.makeRotationX(0.93).setPosition(2, -1, 0.6);
  assert.equal(play(23.9, 0.35).midi, 61);
  const short = piano(36);
  assert.equal(short.play(0.4).midi, 36); // C2
  assert.equal(short.play(0.95, 0.35).midi, 37);
});

test('an oblique ray strikes the visible black key before the case, and cannot hit a missing key', () => {
  const { left, housing } = piano();
  const camera = new PerspectiveCamera(60, 1, 0.01, 20);
  const key = new InstancedMesh(new BoxGeometry(0.013, 0.023, 0.12), undefined, 1);
  const rest = new Matrix4().makeTranslation(0.12, 0.77, -1.52);
  key.setMatrixAt(0, rest);
  const face = new Mesh(new BoxGeometry(0.8, 0.4, 0.1).translate(0.12, 0.74, -1.72));
  face.geometry.setAttribute('outside', face.geometry.attributes.position);
  for (const [i, p] of [left, housing].entries()) {
    Object.assign(p, {
      id: 1,
      index: i + 1,
      profile: 'composite',
      kind: i ? 'wood' : 'plastic',
      authored: true,
      fromModel: new Matrix4(),
      field: -1,
    });
    p.mesh = i ? face : key;
  }
  face.userData.part = housing;
  const row = { mesh: key, instances: [{ part: left, rest, joint: 31 }] };
  const picker = createPicker(
    {
      parts: [null, left, housing],
      selected: [face],
      keyRows: [row],
      colors: ['wood', 'plastic'],
      lens: 900,
      depthStep: 0.03,
    },
    camera,
    [{ rect: [0, 0, 800, 400] }],
  );
  camera.position.set(0.02, 1.08, -0.34);
  camera.lookAt(0.12, 0.781, -1.52);
  camera.updateMatrixWorld();
  const hit = picker.at(0.5, 0.5, 'walk');
  assert.equal(hit.piece, left.index);
  instrumentHit(left, hit);
  assert.equal(hit.instrument.midi, 73);
  key.count = 0;
  assert.equal(picker.at(0.5, 0.5, 'walk').piece, housing.index);
});

test('an adjacent key stops ringing when its block comes off, and rings again on undo', () => {
  const { play, right, housing } = piano();
  const cluster = play(25.8);
  assert.equal(cluster.neighbor, 65);
  right.loose = true;
  assert.equal(play(25.8).neighbor, undefined);
  assert.equal(play(26.5), undefined);
  assert.equal(play(26.5, 0.5, housing).zone, 'case');
  right.loose = false;
  assert.deepEqual(play(25.8), cluster);
});

test('guitar frets, opposite strum directions, broken strings and non-musical accessories', () => {
  const bass = piece('housing'),
    treble = piece('housing', 1),
    neck = piece('neck');
  bindInstrument([bass, treble, neck]);
  assert.equal(strike(bass, new Vector3()).midi, 40);
  assert.equal(strike(treble, new Vector3()).midi, 64);
  const fret = strike(neck, new Vector3(0, -0.13, 0));
  assert.equal(fret.zone, 'neck');
  assert.ok(fret.midi > strike(neck, new Vector3(0, 0.18, 0)).midi);
  neck.loose = true;
  assert.equal(strike(bass, new Vector3()), undefined);
  neck.loose = false;
  assert.equal(strike(bass, new Vector3()).zone, 'body');
  for (const label of ['Guitar amp', 'Guitar stand', 'Piano bench', 'Keyboard']) {
    const p = { ...piece('prop'), label };
    bindInstrument([p]);
    assert.equal(strike(p, new Vector3()), undefined);
  }
});

function render(instrument, broken = 0) {
  const hit = { instrument, broken };
  const data = new Float32Array(resonanceFrames(hit));
  resonate(data, hit);
  return data;
}

// Measure the generated pressure wave, not the note metadata sent to the mixer.
function amplitude(samples, hz, start = 0, length = 0.2) {
  let real = 0,
    imaginary = 0;
  const n = Math.round(length * RESONANCE_RATE);
  for (let i = 0; i < n; i++) {
    const phase = (2 * Math.PI * hz * i) / RESONANCE_RATE;
    const sample = samples[Math.round(start * RESONANCE_RATE) + i];
    real += sample * Math.cos(phase);
    imaginary += sample * Math.sin(phase);
  }
  return (2 * Math.hypot(real, imaginary)) / n;
}

test('A4 rings at concert pitch with a decaying octave, an adjacent B and a shorter broken tail', () => {
  const { play, housing } = piano();
  const a = play(28.8),
    samples = render(a);
  assert.ok(amplitude(samples, 440) > 0.1);
  assert.ok(amplitude(samples, 880) > 0.04);
  assert.ok(amplitude(samples, 494) > 3 * amplitude(samples, 520));
  assert.ok(amplitude(samples, 440, 0.4) < amplitude(samples, 440) / 3);
  assert.ok(render(a, 1).length < samples.length / 2);
  const wood = render(play(28.8, 0.5, housing));
  assert.ok(amplitude(wood, 91) > 4 * amplitude(wood, 440));
});

test('a short board rings higher, the floor damps it and the broken fibres continue after the first snap', () => {
  const wave = (overrides) => {
    const hit = {
      woodSpan: 1.5,
      woodDepth: 0.032,
      role: 'desk',
      stage: 1,
      seed: 218,
      broken: 0,
      ...overrides,
    };
    const data = new Float32Array(resonanceFrames(hit));
    resonate(data, hit);
    assert.ok(data.every(Number.isFinite));
    return data;
  };
  const long = wave({}),
    short = wave({ woodSpan: 0.34 }),
    floor = wave({ role: 'tile' }),
    broken = wave({ stage: 4, broken: 4 });
  const energy = (data, from, to) =>
    data
      .subarray(Math.round(from * RESONANCE_RATE), Math.round(to * RESONANCE_RATE))
      .reduce((sum, x) => sum + x * x, 0);
  assert.ok(amplitude(long, 87) > 5 * amplitude(short, 87));
  assert.ok(energy(floor, 0.08, 0.18) < energy(long, 0.08, 0.18) * 0.1);
  assert.ok(energy(broken, 0.18, 0.32) > energy(long, 0.18, 0.32) * 10);
  assert.deepEqual(broken, wave({ stage: 4, broken: 4 }));
  assert.notDeepEqual(broken, wave({ stage: 4, broken: 4, seed: 219 }));
});
test('sweeping the guitar body excites multiple distinct open strings', () => {
  const p = piece('housing');
  bindInstrument([p, piece('neck')]);
  const samples = render(strike(p, new Vector3()));
  for (const hz of [82.41, 110, 146.83, 196]) {
    assert.ok(amplitude(samples, hz) > 3 * amplitude(samples, 125), `${hz} Hz`);
  }
});
