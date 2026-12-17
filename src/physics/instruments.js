import { Matrix4, Vector3 } from 'three';
import { createRng } from '../util/rng.js';

const inverse = new Matrix4(),
  contact = new Vector3();
const natural = [0, 2, 4, 5, 7, 9, 11];
const openStrings = [40, 45, 50, 55, 59, 64];

// Use the physical cuts, not a label: the bench, amp, stand and computer keyboards
// must stay ordinary props. Key rendering and sound share the same bind-space frame.
export function bindInstrument(batch) {
  const piano = batch[0].base?.userData.piano;
  if (piano) {
    const keyboard = { ...piano, blocks: batch.filter((p) => p.role === 'keys') };
    for (const p of batch) p.instrument = keyboard;
    return;
  }
  if (!batch.some((p) => p.role === 'neck')) return;
  let heel = Infinity,
    tip = -Infinity;
  for (const p of batch)
    if (p.role === 'neck') {
      const box = p.mesh.geometry.boundingBox;
      heel = Math.min(heel, box.min.y);
      tip = Math.max(tip, box.max.y);
    }
  const guitar = { batch, heel, height: tip - heel };
  for (const p of batch) p.instrument = guitar;
}

// An 88-key bed starts at A0. The shorter beds use the renderer's C-first pattern.
function whiteKey(i, count) {
  if (count === 52) i += 5;
  const base = count === 52 ? 12 : count === 45 ? 24 : count === 22 ? 48 : 36;
  return base + 12 * Math.floor(i / 7) + natural[i % 7];
}

function pianoHit({ span, depth, blocks }, role, { x, z }, keyJoint) {
  const count = depth.z;
  const u = Math.max(0, Math.min(count, (x * span.x + z * span.y - span.z) * span.w));
  if (role !== 'keys') return { type: 'piano', zone: 'case', midi: 36 + Math.round((12 * u) / count) };
  // The 3D picker knows which raised instance was struck. Only a photo
  // needs to infer a black key from its projected position on the deck.
  if (keyJoint) {
    const midi = whiteKey(keyJoint - 1, count) + 1;
    return { type: 'piano', zone: 'keys', midi, neighbor: midi + (u < keyJoint ? -1 : 1) };
  }
  const v = (z * span.x - x * span.y - depth.x) * depth.y;
  const i = Math.min(count - 1, Math.floor(u)),
    joint = Math.round(u);
  const other = joint === i ? i - 1 : i + 1;
  let midi = whiteKey(i, count),
    neighbor;
  if (other >= 0 && other < count && !blocks[Math.floor(((other + 0.5) * blocks.length) / count)].loose) {
    neighbor = whiteKey(other, count);
    // Only the rear part of a whole-tone joint carries a raised black key.
    if (
      keyJoint === undefined &&
      v < 0.645 &&
      Math.abs(u - joint) < 0.26 &&
      Math.abs(midi - neighbor) === 2
    ) {
      neighbor = midi;
      midi += Math.sign(other - i);
    }
  }
  return { type: 'piano', zone: 'keys', midi, neighbor };
}

export function instrumentHit(p, hit) {
  const instrument = p.instrument;
  if (!instrument || p.loose) return;
  const point = hit.localPoint ?? contact.copy(hit.point).applyMatrix4(inverse.copy(p.mesh.matrix).invert());
  if (instrument.span) {
    hit.instrument = pianoHit(instrument, p.role, point, hit.keyJoint);
    return;
  }
  // After the neck snaps there is no string tension. Read live joint state so
  // restoring a snapshot also restores the strings, without an audio-side history.
  if (instrument.batch.some((part) => part.loose)) return;
  if (p.role === 'neck') {
    // The nut sits just below the headstock; frets get closer together at the heel.
    const along = (point.y - instrument.heel) / instrument.height;
    const length = Math.max(0.31, Math.min(1, 0.31 + 0.87 * along));
    const fret = Math.round(-12 * Math.log2(length));
    hit.instrument = { type: 'guitar', zone: 'neck', midi: openStrings[2] + fret };
  } else {
    hit.instrument = { type: 'guitar', zone: 'body', midi: openStrings[p.bay ? 5 : 0] };
  }
}

// Render one mono voice per blow, including all strings. The highest modes die
// first; the recurrence avoids a trig function and an envelope per sample.
export const RESONANCE_RATE = 24000;
export function resonanceFrames({ instrument, broken, role }) {
  if (!instrument) return Math.round(RESONANCE_RATE * (broken ? 0.47 : role === 'tile' ? 0.22 : 0.34));
  const { zone, midi } = instrument;
  const seconds =
    zone === 'case'
      ? 0.62
      : zone === 'body'
        ? 1.65
        : zone === 'neck'
          ? 1.2
          : Math.max(0.7, 2.26 - (midi - 21) * 0.018);
  return Math.round(RESONANCE_RATE * seconds * (broken ? 0.42 : 1));
}

function mode(data, hz, level, decay, delay = 0) {
  if (hz > RESONANCE_RATE * 0.42) return;
  const start = Math.round(delay * RESONANCE_RATE);
  const end = Math.round(start + (data.length - start) * decay);
  const w = (2 * Math.PI * hz) / RESONANCE_RATE,
    r = Math.exp(-7 / (end - start));
  const a = 2 * r * Math.cos(w),
    b = r * r;
  let prev = 0,
    now = level * Math.sin(w);
  for (let i = start + 1; i < end; i++) {
    data[i] += now;
    const next = a * now - b * prev;
    prev = now;
    now = next;
  }
}

const frequency = (midi) => 440 * 2 ** ((midi - 69) / 12);

function hammer(data, midi, level, delay) {
  const f = frequency(midi);
  const stiffness = 0.00017 + 0.00062 * ((midi - 49) / 48) ** 2;
  for (let n = 1; n <= 12; n++) {
    // Stiff strings run progressively sharp above the fundamental. A second
    // unison, tuned a little high, adds a slow beat to the ringing middle register.
    const hz = f * n * Math.sqrt(1 + stiffness * (n * n - 1));
    const partial = (level * Math.sin((n * Math.PI) / 8)) / n;
    mode(data, hz, partial, 1 / (1 + 0.33 * (n - 1)), delay);
    if (n <= 3 && midi >= 40) mode(data, hz * 1.0018, partial * 0.51, 0.83 / n, delay);
  }
}

function pluck(data, midi, level, delay) {
  const f = frequency(midi);
  for (let n = 1; n <= 16; n++) {
    const partial = (level * Math.sin(n * Math.PI * 0.19)) / n;
    mode(data, n * f, partial, 1 / (1 + 0.17 * (n - 1)), delay);
    // Sharp initial pick transient as the steel string relaxes to pitch.
    if (n <= 5) mode(data, n * f * 1.026, partial * 0.55, 0.11, delay);
  }
}

// The first bending modes of a board are inharmonic. A long thin span
// sounds lower; the backing damps floorboards. Each bundle that lets go
// excites a short, higher resonance rather than replaying the main hit.
function board(data, { woodSpan, woodDepth, role, seed, stage, broken, rehit }) {
  const rng = createRng(seed ^ 0x7240);
  const floor = role === 'tile';
  const span = Math.max(0.12, woodSpan);
  const f =
    Math.min(570, Math.max(73, 64 + (1590 * Math.min(0.085, woodDepth)) / (span * span))) *
    (0.97 + 0.06 * rng()) *
    (floor ? 1.37 : 1) *
    (broken ? 0.85 : 1);
  const damping = (floor ? 0.58 : 0.98) / (broken ? 2.6 : 1 + 0.15 * (stage - 1));
  mode(data, f, 0.31, damping);
  mode(data, 2.74 * f, 0.21, damping * 0.68);
  mode(data, 5.39 * f, 0.12, damping * 0.41);
  mode(data, 8.91 * f, 0.083, damping * 0.26);
  if (!broken && (rehit || stage < 2)) return;
  const count = broken ? 36 : stage === 2 ? 6 : 15;
  const end = broken ? 0.32 : stage === 2 ? 0.073 : 0.15;
  for (let j = 0; j < count; j++) {
    const t = (j + rng()) / count;
    const onset = 0.007 + end * t * t;
    const level = (0.085 + 0.22 * rng()) * (1 - 0.71 * t);
    const hz = 690 + 3750 * rng() ** 2;
    mode(data, hz, level, 0.025 + 0.094 * rng(), onset);
    mode(data, hz * 0.41, level * 0.62, 0.08, onset + 0.0008);
    const start = Math.floor(onset * RESONANCE_RATE);
    for (let i = 0; i < 90; i++) data[start + i] += level * (rng() - 0.5) * (1 - i / 90) ** 3;
  }
}

export function resonate(data, hit) {
  if (!hit.instrument) return board(data, hit);
  const {
    instrument: { zone, midi, neighbor },
    broken,
  } = hit;
  if (zone === 'keys') {
    hammer(data, midi, 0.42, 0);
    if (neighbor !== undefined) hammer(data, neighbor, broken ? 0.26 : 0.135, 0.012);
    mode(data, 128, 0.087, 0.15);
    const attack = 0.003 * RESONANCE_RATE;
    for (let i = 0; i < attack; i++) data[i] *= i / attack;
  } else if (zone === 'case') {
    // Short, hollow board modes with only a muted sympathetic note underneath.
    mode(data, 91, 0.23, 0.65);
    mode(data, 173, 0.15, 0.41);
    mode(data, 314, 0.09, 0.22);
    hammer(data, midi, 0.13, 0.009);
  } else if (zone === 'neck') {
    pluck(data, midi, 0.34, 0);
    pluck(data, midi + 5, 0.12, 0.007);
  } else {
    const up = midi === openStrings[0];
    for (let i = 0; i < openStrings.length; i++) {
      pluck(data, openStrings[up ? i : 5 - i], 0.195 - 0.02 * i, 0.011 * i);
    }
  }
}
