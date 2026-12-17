import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as T from 'three';
import { createJoints, stageKey } from '../src/physics/joints.js';
import { createStructure } from '../src/physics/structure.js';
import { debris } from '../src/physics/debris.js';

const flat = new URL('../content/apartment/flat.json', import.meta.url);
const packed = { skip: !existsSync(flat) && 'apartment not built' };
function garden() {
  const { pieces, compression, studies } = JSON.parse(readFileSync(flat, 'utf8'));
  const files = new Map(),
    parts = [null],
    ids = new Map(),
    originals = new Map();
  for (const spec of pieces) {
    if (spec.study !== 'plant' && spec.study !== 'diffuser') continue;
    if (!files.has(spec.file)) {
      const raw = readFileSync(new URL(spec.file, flat));
      files.set(spec.file, compression === 'gzip' ? gunzipSync(raw) : raw);
    }
    const bytes = files.get(spec.file),
      at = bytes.byteOffset + spec.offset,
      g = new T.BufferGeometry();
    const data = new T.InterleavedBuffer(new Float32Array(bytes.buffer, at, spec.vertices * 8), 8);
    for (const [name, n, k] of [
      ['position', 3, 0],
      ['normal', 3, 3],
      ['uv', 2, 6],
    ])
      g.setAttribute(name, new T.InterleavedBufferAttribute(data, n, k));
    g.setIndex(
      new T.BufferAttribute(new Uint32Array(bytes.buffer, at + spec.vertices * 32, spec.indices), 1),
    );
    const index = spec.shard ? originals.get(spec.part).index : parts.length;
    g.setAttribute('partId', new T.Uint16BufferAttribute(new Uint16Array(spec.vertices).fill(index), 1));
    g.setAttribute('outside', new T.Uint8BufferAttribute(new Uint8Array(spec.vertices).fill(1), 1));
    if (spec.shard) {
      (originals.get(spec.part).cuts ??= []).push(g);
      continue;
    }
    if (!ids.has(spec.object)) ids.set(spec.object, 821 - ids.size * 17);
    g.computeBoundingBox();
    const box = g.boundingBox.clone(),
      center = box.getCenter(new T.Vector3()),
      size = box.getSize(new T.Vector3());
    const mesh = new T.Mesh(g);
    mesh.matrixAutoUpdate = false;
    const p = {
      id: ids.get(spec.object),
      parent: ids.get(spec.support),
      profile: spec.profile,
      role: spec.role,
      kind: spec.kind === 'stone' ? 'ceramic' : spec.kind,
      stockKind: spec.kind,
      study: spec.study,
      motion: studies[spec.study],
      apartment: true,
      index,
      mesh,
      box,
      center,
      size,
      axis: size.y >= Math.max(size.x, size.z) ? 1 : size.z > size.x ? 2 : 0,
      fit: new T.Matrix4(),
      local: new T.Matrix4().makeTranslation(-center.x, -center.y, -center.z),
    };
    parts.push(p);
    originals.set(spec.part, p);
  }
  const byId = Map.groupBy(parts.slice(1), (p) => p.id);
  const tree = byId.get(parts.find((p) => p?.kind === 'fabric').id);
  const soil = parts.find((p) => p?.stockKind === 'stone'),
    pot = byId.get(soil.id).find((p) => p !== soil);
  const diffuser = parts.filter((p) => p?.study === 'diffuser');
  return { parts, byId, tree, soil, pot, diffuser, saucer: byId.get(pot.parent)[0] };
}

function stroke(p, stage = 1, tool = 'axe') {
  const { index: piece, id, kind, study, profile, role } = p;
  return {
    piece,
    id,
    kind,
    study,
    profile,
    role,
    stage,
    tool,
    point: p.center.clone(),
    localPoint: p.center.clone(),
    nx: 0,
    nz: 1,
    seed: 235,
  };
}

test('every petiole carries only its own blade, and each leader carries its spiral and tip', packed, () => {
  const { byId, tree } = garden();
  // The generator emits each leader followed by its stalk/blade pairs and
  // bud. Use that as ground truth, but permute the runtime batch by height.
  byId.set(
    tree[0].id,
    tree.toSorted((a, b) => a.center.y - b.center.y),
  );
  const joints = createJoints(byId);
  const release = (p, stage, tool) => joints.release(p, stroke(p, stage, tool));
  let start = 0;
  for (const count of [15, 12, 13, 8]) {
    const branch = tree.slice(start, start + 2 * count + 2),
      leader = branch[0],
      bud = branch.at(-1);
    start += branch.length;
    assert.equal(release(leader).size, 0);
    assert.deepEqual([...release(bud)], [bud]);
    for (let i = 1; i < branch.length - 1; i += 2) {
      const stalk = branch[i],
        leaf = branch[i + 1];
      assert.deepEqual([...release(leaf)], [leaf]);
      assert.deepEqual([...release(stalk)], [stalk, leaf]);
      assert.deepEqual([...release(stalk, 1, 'saw')], [stalk, leaf]);
    }
    const leaf = branch[2];
    leaf.loose = true;
    assert.deepEqual([...release(branch[1])], [branch[1]]);
    const snapped = release(leader, 2);
    assert.deepEqual(
      [...snapped].map((p) => p.index).sort(),
      branch
        .filter((p) => p !== leaf)
        .map((p) => p.index)
        .sort(),
    );
    leaf.loose = false;
    assert.equal(release(leader, 1, 'mallet').size, branch.length);
  }
});

async function game(t) {
  const { parts, byId, ...plants } = garden();
  const scene = new T.Scene(),
    box = [-5, 5, -5, 5, 3],
    chips = await debris(scene, box);
  t.after(() => chips.world.free());
  const structure = createStructure(
    scene,
    { parts, byId, box, fallen: [], refresh: () => scene.updateMatrixWorld(true) },
    chips,
  );
  function strike(p, stage, tool) {
    const h = stroke(p, stage, tool);
    structure.strike(h);
    return h;
  }
  return { ...plants, structure, strike, intact: structure.snapshot() };
}

test(
  'the pot and the soil can fail separately; a thinned canopy falls once and rewinds',
  packed,
  async (t) => {
    const { tree, soil, pot, saucer, structure, strike, intact } = await game(t);
    const leaf = tree[2];
    assert.notEqual(stageKey(stroke(tree[0])), stageKey(stroke(tree[32])));
    assert.notEqual(stageKey(stroke(soil)), stageKey(stroke(pot)));
    strike(leaf);
    assert.ok(leaf.loose && tree.every((p) => p === leaf || (!p.loose && !p.free)));
    const trimmed = structure.snapshot();
    assert.equal(strike(soil).broken, 0);
    assert.equal(strike(soil, 2).spill.kind, 'soil');
    assert.ok(!pot.loose && !saucer.loose && soil.loose && !soil.mesh.visible);
    assert.ok(tree.every((p) => (p === leaf ? p.loose : p.free && !p.loose)));
    assert.equal(strike(pot, 1, 'axe').spill, undefined);
    structure.restore(trimmed);
    assert.ok(leaf.loose && !tree[0].free && soil.mesh.visible && !soil.loose);
    const smashed = strike(pot, 1, 'axe');
    assert.equal(smashed.spill.kind, 'soil');
    assert.ok(pot.shards.length > 1 && !saucer.loose && !soil.mesh.visible && tree[0].free);
    structure.restore(intact);
    assert.ok(!leaf.loose && !tree[0].free && !soil.loose && soil.mesh.visible);
    strike(saucer);
    assert.ok(pot.free && soil.free && tree[0].free && !pot.loose && !soil.loose);
    strike(leaf);
    assert.ok(leaf.loose && tree[0].free && !tree[0].loose);
  },
);

test('a reed and the collar come away independently; only the flask spills oil', packed, async (t) => {
  const { diffuser, structure, strike, intact } = await game(t);
  const reed = diffuser.find((p) => p.kind === 'wood'),
    collar = diffuser.find((p) => p.kind === 'metal');
  const flask = diffuser.find((p) => p.kind === 'ceramic');
  assert.notEqual(stageKey(stroke(reed)), stageKey(stroke(collar)));
  strike(reed);
  assert.ok(diffuser.every((p) => p.loose === (p === reed)));
  assert.equal(strike(collar).broken, 0);
  strike(collar, 2);
  assert.ok(diffuser.every((p) => p.loose === (p === reed || p === collar)));
  assert.equal(structure.metrics().liquids.air, 0);
  strike(flask);
  assert.ok(diffuser.every((p) => p.loose) && structure.metrics().liquids.air > 0);
  structure.restore(intact);
  assert.equal(structure.metrics().liquids.air, 0);
  strike(flask, 1, 'pry');
  assert.ok(diffuser.every((p) => p.loose));
});
