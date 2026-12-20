import assert from 'node:assert/strict';
import test from 'node:test';
import { graphicsContext } from '../src/game/graphics.js';

// Exercise the browser decisions that vary across real driver blocklists.
// The packaged game also runs against Metal, SwiftShader and disabled WebGL.
function driver(renderer, accepts = () => true) {
  let lost = false;
  const gl = {
    RENDERER: 0x1f01,
    isContextLost: () => lost,
    getExtension(name) {
      if (name === 'WEBGL_debug_renderer_info' && renderer) return { UNMASKED_RENDERER_WEBGL: 0x9246 };
      if (name === 'WEBGL_lose_context') return { loseContext() { lost = true; } };
      return null;
    },
    getParameter: (key) => key === 0x9246 ? renderer : 'WebKit WebGL',
  };
  const canvas = {
    getContext(type, options) {
      return type === 'webgl2' && accepts(options) ? gl : null;
    },
  };
  return { canvas, gl };
}

const caveat = (options) => !options.failIfMajorPerformanceCaveat;

test('a driver caveat does not lock a real GPU out of the full-quality room or menu', () => {
  for (const renderer of ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)', 'Apple M3', 'Mali-G78']) {
    const room = driver(renderer, (o) => caveat(o) && o.antialias && o.alpha && o.powerPreference === 'high-performance');
    assert.equal(graphicsContext(room.canvas).gl, room.gl);
    const menu = driver(renderer, (o) => caveat(o) && o.antialias && o.depth === false);
    assert.equal(graphicsContext(menu.canvas, { depth: false }).gl, menu.gl);
  }
});

test('a browser that cannot select the high-performance adapter can use its default GPU', () => {
  const { canvas, gl } = driver('AMD Radeon Pro', (o) => o.powerPreference === 'default' && o.antialias && o.alpha);
  assert.equal(graphicsContext(canvas).gl, gl);
});

test('software renderers never reach the game, even when the browser accepts the strict request', () => {
  for (const renderer of ['ANGLE (Google, Vulkan SwiftShader Device (Subzero))', 'llvmpipe (LLVM 20)',
    'Microsoft Basic Render Driver', 'Apple Software Renderer', 'ANGLE (Microsoft, WARP)']) {
    for (const accepts of [undefined, caveat]) {
      const { canvas, gl } = driver(renderer, accepts);
      assert.deepEqual(graphicsContext(canvas), { error: 'software' });
      assert.ok(gl.isContextLost(), `should release ${renderer}`);
    }
  }
});

test('privacy redaction is allowed on the strict path but cannot override a performance caveat', () => {
  const strict = driver(null, (o) => o.failIfMajorPerformanceCaveat);
  assert.equal(graphicsContext(strict.canvas).gl, strict.gl);
  for (const renderer of [null, 'ANGLE', 'WebKit WebGL']) {
    const { canvas, gl } = driver(renderer, caveat);
    assert.deepEqual(graphicsContext(canvas), { error: 'unverified' });
    assert.ok(gl.isContextLost());
  }
});

test('a graphics reset is distinct from a browser without WebGL 2', () => {
  const unavailable = driver(null, () => false);
  assert.deepEqual(graphicsContext(unavailable.canvas), { error: 'webgl' });
  const reset = driver('NVIDIA GeForce');
  reset.gl.getExtension('WEBGL_lose_context').loseContext();
  assert.deepEqual(graphicsContext(reset.canvas), { error: 'reset' });
});
