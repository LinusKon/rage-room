import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as T from 'three';
import { readPackedGeometry } from '../src/game/packed-geometry.js';
import { createPicker, nearestSurface } from '../src/game/picking.js';
import { advanceContact } from '../src/physics/tool-contact.js';
import { createTextiles, seamAt, weaveOf } from '../src/textiles/textiles.js';

const flat = new URL('../content/apartment/flat.json', import.meta.url);
const packed = { skip: !existsSync(flat) && 'apartment not built' };

async function bed() {
  const { pieces, compression, studies } = JSON.parse(readFileSync(flat, 'utf8'));
  const parts = pieces.filter((p) => !p.shard && ['mattress', 'bedding', 'duvet'].includes(p.role));
  await readPackedGeometry(parts, (file) => {
    const bytes = readFileSync(new URL(file, flat));
    return (compression === 'gzip' ? gunzipSync(bytes) : bytes).buffer;
  });
  const regions = [];
  for (const p of parts) {
    const g = p.geometry;
    g.setAttribute('fibreRest', g.attributes.position);
    g.computeBoundingBox();
    const box = g.boundingBox.clone();
    Object.assign(p, {
      box, center: box.getCenter(new T.Vector3()), size: box.getSize(new T.Vector3()),
      id: p.object, index: p.part, parent: p.support, motion: studies[p.study], weave: weaveOf(p),
      mesh: new T.Mesh(g), authored: true, apartment: true, field: -1, fromModel: new T.Matrix4(),
    });
    p.mesh.userData.part = p;
    regions[p.id - 1] = { rect: [0, 0, 1600, 1000] };
  }
  const cloth = await createTextiles(parts),
    { drapes } = cloth,
    camera = new T.PerspectiveCamera(60, 1, 0.02, 10),
    picker = createPicker({ parts, selected: parts.map((p) => p.mesh), scenery: true,
      colors: ['unknown', 'fabric'], lens: 850, depthStep: 0.03 }, camera, regions),
    hits = [];
  camera.up.set(0, 0, -1);
  let frame = 0;
  function strike(x, z) {
    camera.position.set(x, 2, z);
    camera.lookAt(x, 0, z);
    camera.updateMatrixWorld();
    const h = picker.at(0.5, 0.5, 'walk');
    h.tool = 'mallet';
    h.seam = seamAt(h, hits);
    h.stage = 1 + hits.filter((other) => other.seam === h.seam).length;
    hits.push(h);
    cloth.hit(parts.find((p) => p.index === h.piece), h, frame / 60);
    return h;
  }
  function advance(n, hand) {
    for (let i = 0; i < n; i++) drapes.step(hand);
    frame += n;
    cloth.tick(frame / 60);
  }
  const mattress = parts.find((p) => p.role === 'mattress'),
    duvet = parts.find((p) => p.role === 'duvet'),
    bedding = parts.find((p) => p.role === 'bedding');
  // Only test surviving triangles on the deck. The skirt is supposed to
  // hang below it and the index buffer retains unused vertices after a rip.
  function checkDeck() {
    const { min, max } = mattress.box;
    for (const p of [duvet, bedding]) {
      const g = p.mesh.geometry, v = g.attributes.position;
      let lowest = Infinity;
      for (let i = 0, n = Math.min(g.drawRange.count, g.index.count); i < n; i++) {
        const k = g.index.array[i], x = v.getX(k), z = v.getZ(k);
        if (x > min.x && x < max.x && z > min.z && z < max.z) lowest = Math.min(lowest, v.getY(k));
      }
      assert.ok(lowest >= max.y && lowest < Infinity, `${p.role} at frame ${frame}: ${lowest} vs ${max.y}`);
      assert.ok(g.boundingBox.min.y < min.y, `${p.role} still hangs over the edge`);
    }
  }
  return { camera, picker, parts, mattress, duvet, bedding, cloth, drapes, strike, advance, checkDeck };
}

function surface(part, x, z, below = false) {
  const ray = new T.Raycaster(new T.Vector3(x, below ? 0 : 2, z), new T.Vector3(0, below ? 1 : -1, 0));
  return ray.intersectObject(part.mesh, false)[0]?.point.y;
}

test('packed bed: a mallet compresses the sleeping down, rebounds, tears both layers and rewinds', packed, async () => {
  const { parts, mattress, duvet, bedding, cloth, drapes, strike, advance, checkDeck } = await bed();
  // A thin baffle under the foot throw. Trace the real reticle through the hole.
  const x = mattress.center.x - 0.18, z = bedding.box.min.z + 0.186;
  const first = strike(x, z);
  assert.equal(first.role, 'bedding');
  advance(0);
  checkDeck();
  assert.equal(surface(bedding, x, z), undefined);
  const initial = surface(duvet, x, z);
  advance(6);
  checkDeck();
  const pressed = surface(duvet, x, z);
  assert.ok(pressed < initial - 0.02 && pressed > surface(duvet, x, z, true));
  advance(9);
  checkDeck();
  assert.ok(surface(duvet, x, z) > pressed + 0.03);
  // The rebound can lift the ticking above its original collision box.
  const foam = mattress.mesh.geometry.attributes.position;
  let crest = 0;
  for (let i = 1; i < foam.count; i++) if (foam.getY(i) > foam.getY(crest)) crest = i;
  assert.ok(foam.getY(crest) > mattress.box.max.y);
  assert.ok(surface(duvet, foam.getX(crest), foam.getZ(crest), true) > foam.getY(crest));
  const state = drapes.snapshot(),
    pose = parts.map((p) => p.mesh.geometry.attributes.position.array.slice());
  advance(9);
  assert.equal(strike(x, z).role, 'duvet');
  advance(8);
  checkDeck();
  advance(16);
  strike(x, z);
  advance(6);
  checkDeck();
  advance(160);
  checkDeck();
  cloth.clear();
  cloth.hit(bedding, first);
  drapes.restore(state);
  cloth.tick(8);
  for (const [i, p] of parts.entries()) assert.deepEqual(p.mesh.geometry.attributes.position.array, pose[i]);
  assert.equal(surface(bedding, x, z), undefined);
  cloth.clear();
  assert.ok(surface(bedding, x, z) > surface(duvet, x, z));
});

test('packed bed: after a pull and a saw cut the rebounding quilt still presents its outer face', packed, async () => {
  const { camera, picker, parts, bedding, duvet, cloth, drapes } = await bed();
  camera.position.set(-1.55, 1.51, -1.98);
  camera.lookAt(-1.22, 0.66, -2.41);
  camera.updateMatrixWorld();
  const pick = () => picker.at(0.5, 0.5, 'walk');
  const grip = pick();
  assert.equal(grip.role, 'bedding');
  assert.ok(drapes.grab(bedding, grip));
  const hand = camera.getWorldDirection(new T.Vector3()).multiplyScalar(0.91).add(camera.position);
  for (let i = 0; i < 32; i++) {
    if (i === 2) drapes.release();
    drapes.step(i < 2 ? hand : undefined);
    cloth.tick(i / 60);
  }
  const motor = {}, cuts = [];
  // Carry the fractional tick between the saw's 90 ms contacts.
  let elapsed = 0;
  for (let i = 0; i <= 30; i++) {
    if (i) {
      drapes.step();
      elapsed += 1 / 60;
    }
    const now = (32 + i) / 60;
    if (elapsed >= 0 && cuts.at(-1)?.role !== 'mattress') {
      elapsed -= 0.09;
      const h = pick();
      h.tool = 'saw';
      advanceContact(motor, h, h.tool);
      if (!h.scoring) {
        h.inward = h.point.clone().sub(camera.position).normalize();
        h.seam = seamAt(h, cuts);
        h.stage = 1;
        cuts.push(h);
        cloth.hit(parts.find((p) => p.index === h.piece), h, now);
      }
    }
    cloth.tick(now);
  }
  assert.deepEqual(cuts.map((h) => h.role), ['bedding', 'duvet', 'mattress']);
  // Aim just beside the opening at the foot of the bed, through all layers.
  const direction = new T.Vector3(-1.04395, 0.60699, -2.31289).sub(camera.position).normalize();
  const hit = nearestSurface(new T.Raycaster(camera.position, direction))(parts.map((p) => p.mesh));
  assert.equal(hit.object.userData.part.role, 'duvet');
  assert.ok(hit.face.a < drapes.layer(duvet), 'the lining pokes through the quilt');
});

test('packed bed: a direct duvet hit opens onto foam, and neither blanket sticks to a lost support', packed, async () => {
  const { mattress, duvet, bedding, drapes, strike, advance, checkDeck } = await bed();
  const { x, z } = mattress.center;
  assert.equal(strike(x, z).role, 'duvet');
  advance(6);
  checkDeck();
  advance(18);
  assert.equal(strike(x, z).role, 'mattress');
  advance(16);
  checkDeck();
  advance(150);
  checkDeck();
  const hand = bedding.center.clone();
  assert.ok(drapes.grab(bedding, { localPoint: hand.clone() }));
  hand.set(mattress.box.min.x - 1.1, 1.1, hand.z);
  advance(55, hand);
  drapes.release();
  advance(55);
  assert.ok(bedding.mesh.geometry.boundingBox.max.x < mattress.box.min.x);
  assert.ok(bedding.mesh.geometry.boundingBox.max.y < mattress.box.min.y);
  assert.ok(duvet.mesh.geometry.boundingBox.max.y > mattress.box.max.y);
  mattress.loose = true;
  drapes.lostSupport(new Set([mattress]));
  advance(55);
  assert.ok(duvet.mesh.geometry.boundingBox.max.y < mattress.box.min.y);
});
