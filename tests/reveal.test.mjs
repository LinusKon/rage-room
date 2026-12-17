import test from 'node:test';
import assert from 'node:assert/strict';
import { edgeFill } from '../src/render/reveal.js';

// A red cup occludes both the blue wall and the sloping edge of a green tabletop.
function reveal(hidden, backdrop) {
  const w = 100,
    h = 82,
    photo = new Uint8Array(w * h * 4),
    dist = new Uint8Array(w * h);
  function owner(x, y) {
    if (x >= 34 && x < 65 && y >= 20 && y < 65) return 2;
    return y >= 39 + 0.25 * x && !(hidden && x >= 65) ? 1 : (backdrop?.id ?? 0);
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      dist[i] = Math.max(0, 34 - x, x - 64) + Math.max(0, 20 - y, y - 64);
      const label = owner(x, y);
      if (backdrop && label === backdrop.id) photo.set(backdrop.color(x, y), 4 * i);
      else photo[4 * i + 2 - label] = 255;
      photo[4 * i + 3] = 255;
    }
  return edgeFill(photo, dist, w, owner, 1, 34, 20, 65, 65);
}

test('a removed cup reveals the sloping table edge without pulling its colour up the wall', () => {
  const patch = reveal(false);
  const pixel = (x, y) => [...patch.subarray((y * 100 + x) * 4, (y * 100 + x + 1) * 4)];
  assert.deepEqual(pixel(41, 52), [0, 255, 0, 255]);
  assert.deepEqual(pixel(59, 52), [0, 0, 255, 255]);
  assert.equal(pixel(6, 50)[3], 0);
});

test('a patterned chair continues horizontally but vertical radiator bars survive behind a removed cup', () => {
  const chair = reveal(false, { id: 3, color: (x, y) => (y < 20 ? [(x % 2) * 160, 20, 12] : [138, 36, 21]) });
  const bars = reveal(false, { id: 0, color: (x) => [(x % 2) * 160, 20, 12] });
  for (let x = 36; x < 63; x++) {
    const k = 4 * (32 * 100 + x);
    assert.deepEqual([...chair.subarray(k, k + 4)], [138, 36, 21, 255]);
    assert.deepEqual([...bars.subarray(k, k + 4)], [(x % 2) * 160, 20, 12, 255]);
  }
});

test('cloth behind a glass retains crosswise grain from the visible strip', () => {
  const cloth = reveal(false, { id: 3, color: (x) => [(x % 2) * 160, 28, 13] });
  for (let x = 40; x < 61; x++) assert.equal(cloth[4 * (32 * 100 + x)], (x % 2) * 160);
});

test('one visible shoulder is not evidence of a continuous edge behind a prop', () => {
  assert.equal(reveal(true), undefined);
});
