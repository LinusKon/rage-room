import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Box3, Vector3, InterleavedBuffer, InterleavedBufferAttribute } from 'three';
import { fittingsRelease, mountedPicture } from '../src/physics/fittings.js';

function strike(batch, p, stage, expected, extra) {
  const hit = { stage, kind: p.kind, point: p.center, ...extra };
  const out = fittingsRelease(batch, p, hit);
  assert.equal(out.size, expected.length, hit.effect);
  for (const q of expected) assert.ok(out.has(q), `${hit.effect}: missing ${q.role} ${q.kind}`);
  return hit;
}

test('a moving speaker sheds only the cap, cone and mount that were actually struck', () => {
  const part = (role, kind, y) => ({
    id: 972,
    study: 'speaker',
    profile: 'prop',
    role,
    kind,
    free: true,
    rest: { center: new Vector3(0, y, 0) },
    center: new Vector3(3 - y, 1, 0),
  });
  const rim = part('driver', 'metal', 0.1),
    cone = part('driver', 'fabric', 0.1),
    cap = part('driver', 'plastic', 0.1);
  const upper = ['metal', 'plastic', 'fabric'].map((kind) => part('driver', kind, 0.24));
  const front = part('baffle', 'plastic', 0.15),
    box = part('housing', 'wood', 0.15);
  const parts = [upper[0], box, cone, upper[1], front, rim, upper[2], cap];
  assert.equal(mountedPicture(parts), false);
  strike(parts, cone, 1, []);
  strike(parts, cap, 2, [cap]);
  cap.loose = true;
  strike(parts, cone, 2, [cone]);
  cone.loose = true;
  strike(parts, rim, 2, []);
  strike(parts, rim, 3, [rim]);
  rim.loose = true;
  strike(parts, front, 2, [], { point: rim.center });
  strike(parts, front, 3, upper, { point: upper[0].center });
  strike(parts, front, 1, [front, ...upper], { tool: 'pry' });
  strike(parts, box, 1, [], { tool: 'mallet' });
  strike(parts, box, 2, [box, front, ...upper], { tool: 'mallet' });
  // Restoring only the ordinary joint state must put the whole stack back.
  cap.loose = cone.loose = rim.loose = false;
  strike(parts, cone, 1, [cone, cap], { tool: 'axe' });
  assert.equal(fittingsRelease(parts, { ...front, study: 'receiver' }, {}), undefined);
});

test('a wall frame can hang by one corner but never by an orphaned picture or lower rail', () => {
  const part = (role, kind, y, height) => ({
    id: 36,
    study: 'print',
    profile: 'prop',
    role,
    kind,
    center: new Vector3(0, y, 0),
    size: new Vector3(0.3, height, 0.01),
  });
  const rail = (y) => part('rail', 'wood', y, y === 1 ? 0.8 : 0.02);
  const top = rail(1.41),
    left = rail(1),
    bottom = rail(0.59),
    right = rail(1);
  const back = part('back', 'wood', 1, 0.8),
    mat = part('mat', 'paper', 1, 0.8),
    print = part('print', 'paper', 1, 0.6);
  const parts = [mat, bottom, left, print, back, top, right];
  strike(parts, print, 1, []);
  strike(parts, print, 2, [print]);
  strike(parts, mat, 2, [mat, print]);
  strike(parts, back, 3, [back, mat, print]);
  strike(parts, bottom, 1, [bottom, back, mat, print], { tool: 'saw' });
  strike(parts, left, 3, [left]);
  left.loose = true;
  const rest = parts.filter((q) => q !== left);
  assert.equal(strike(parts, right, 3, rest).paper, true);
  print.loose = true;
  strike(parts, top, 1, [top, right, bottom, back, mat], { tool: 'drill' });
});

const flat = new URL('../content/apartment/flat.json', import.meta.url);
test(
  'packed speaker pairs, wall art, easels and taped snapshot retain their real mount topology',
  { skip: !existsSync(flat) && 'apartment not built' },
  () => {
    const { pieces, compression } = JSON.parse(readFileSync(flat, 'utf8')),
      files = new Map(),
      groups = new Map();
    const stands = new Set(
      pieces
        .filter((p) => !p.shard && (p.study === 'dresser' || p.study === 'wall-shelf'))
        .map((p) => p.object),
    );
    for (const p of pieces) {
      if (p.shard || !['speaker', 'photo', 'print'].includes(p.study)) continue;
      if (!files.has(p.file)) {
        const bytes = readFileSync(new URL(p.file, flat));
        files.set(p.file, compression === 'gzip' ? gunzipSync(bytes) : bytes);
      }
      const b = files.get(p.file),
        data = new Float32Array(b.buffer, b.byteOffset + p.offset, p.vertices * 8);
      const box = new Box3().setFromBufferAttribute(
        new InterleavedBufferAttribute(new InterleavedBuffer(data, 8), 3, 0),
      );
      if (!groups.has(p.object)) groups.set(p.object, []);
      const batch = groups.get(p.object);
      batch.unshift({
        id: groups.size,
        profile: p.profile,
        study: p.study,
        kind: p.kind,
        role: p.role,
        parent: p.support,
        center: box.getCenter(new Vector3()),
        size: box.getSize(new Vector3()),
        art: p.kind === 'paper' && !!p.texture,
      });
    }
    const types = [];
    for (const batch of groups.values()) {
      const front = batch.find((q) => q.role === 'baffle');
      if (front) {
        types.push('speaker');
        for (const rim of batch.filter((q) => q.kind === 'metal')) {
          const stack = batch.filter(
            (q) => q.role === 'driver' && Math.abs(q.center.y - rim.center.y) < 0.001,
          );
          strike(batch, rim, 3, stack);
          strike(batch, front, 2, stack, { point: rim.center });
        }
        strike(
          batch,
          front,
          5,
          batch.filter((q) => q.role !== 'housing'),
        );
        continue;
      }
      const image = batch.find((q) => q.art),
        back = batch.find((q) => q.role === 'back');
      strike(batch, image, 2, [image]);
      const rails = batch
        .filter((q) => q.kind === 'wood' && q !== back)
        .sort((a, b) => b.center.y - a.center.y);
      if (!rails.length) {
        types.push('tape');
        assert.ok(mountedPicture(batch));
        const tape = batch.find((q) => q.center.y > image.center.y + 0.04);
        strike(batch, tape, 2, batch);
      } else if (stands.has(image.parent)) {
        types.push('stand');
        assert.ok(!mountedPicture(batch));
        strike(batch, rails[0], 3, [rails[0]]);
        strike(batch, back, 3, batch);
        strike(batch, rails.at(-1), 3, batch);
      } else {
        types.push('wall');
        assert.ok(mountedPicture(batch));
        strike(batch, rails[0], 3, batch);
        strike(batch, rails[1], 3, [rails[1]]);
        if (back)
          strike(
            batch,
            back,
            3,
            batch.filter((q) => !rails.includes(q)),
          );
      }
    }
    assert.deepEqual(new Set(types), new Set(['speaker', 'stand', 'tape', 'wall']));
  },
);
