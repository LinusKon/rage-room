import { RepeatWrapping, Texture } from 'three';
import { idleTimer, loadingStep } from './apartment-load.js';

// Share one cursor rather than retaining one pending decoded image per surface.
async function visit(entries, limit, work) {
  const pending = entries.values();
  async function run() {
    for (const entry of pending) await work(entry);
  }
  await Promise.all(Array.from({ length: Math.min(limit, entries.length) }, run));
}

export function apartmentImages(textures, url) {
  const entries = [];
  for (const [name, space] of textures) {
    const map = new Texture();
    map.flipY = false;
    map.wrapS = map.wrapT = RepeatWrapping;
    map.colorSpace = space;
    map.anisotropy = 4;
    textures.set(name, map);
    entries.push({ map, href: url(name) });
  }
  // Keep the original compressed bytes. Context recovery must also work offline,
  // after the browser has evicted the response or the site has been updated.
  function load(download) {
    return visit(entries, 12, async (entry) => {
      entry.blob = await download(entry.href, (response) => response.blob());
    });
  }
  function upload(renderer, signal, progress) {
    let count = 0;
    return visit(entries, 3, async ({ map, blob }) => {
      signal.throwIfAborted();
      // Same unpack flags as the original WebGL upload, including the data
      // channels in the relief maps. ImageBitmap ignores WebGL's pixelStorei.
      const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      try {
        signal.throwIfAborted();
        map.image = bitmap;
        map.needsUpdate = true;
        renderer.initTexture(map);
        progress();
        if (++count % 8 === 0) loadingStep(`Applying textures · ${count} / ${entries.length}`);
      } finally {
        map.image = null;
        bitmap.close();
      }
    });
  }
  function release() {
    for (const { map } of entries) map.dispose();
  }
  return { fetch: load, upload, release };
}

// Don't synchronously query every uniform while the driver is still linking.
// Yield between batches even on drivers without parallel shader compilation.
export async function linkPrograms(renderer, signal, progress) {
  let start = performance.now();
  for (const program of renderer.info.programs) {
    while (!program.isReady() || performance.now() - start > 16) {
      await new Promise((resolve) => setTimeout(resolve, 8));
      signal.throwIfAborted();
      start = performance.now();
    }
    program.getUniforms();
    progress();
  }
}

// The warm-up pixel is never displayed. A fence is enough; no CPU readback
// or outstanding pixel buffer is needed across a context loss.
export async function finishDraw(renderer, signal) {
  const gl = renderer.getContext();
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) throw new Error('Could not sync graphics');
  try {
    gl.flush();
    for (;;) {
      const status = gl.clientWaitSync(fence, 0, 0);
      if (status === gl.WAIT_FAILED) throw new Error('Graphics sync failed');
      if (status !== gl.TIMEOUT_EXPIRED) return;
      await new Promise((resolve) => setTimeout(resolve, 8));
      signal.throwIfAborted();
    }
  } finally {
    if (!signal.aborted && !gl.isContextLost()) gl.deleteSync(fence);
  }
}

// A second loss can interrupt the first recovery. Only the current context
// may publish a frame or unlock the pause menu. Exit remains available.
export function watchGraphics(renderer, pause, draw, release) {
  const canvas = renderer.domElement;
  let controller, deadline, ready = false;
  return new Promise((resolve, reject) => {
    function fail(error) {
      deadline?.stop();
      controller?.abort();
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', rebuild);
      if (!ready) reject(error);
      else pause?.fail('Could not restore the graphics. Exit to reload the room.');
    }
    function lost(event) {
      event?.preventDefault();
      deadline?.stop();
      controller?.abort();
      pause?.recover(true);
      // Three r170 replaces its caches on restore, but the old dispose
      // listeners stay on live objects. Detach buffers while GL is lost and
      // forget texture handles before a subsequent Undo can delete them.
      release();
      renderer.properties.dispose();
      // Browsers can decline to restore a lost context altogether.
      deadline = idleTimer(30_000, () => fail(new Error('Graphics did not recover')));
    }
    async function rebuild() {
      deadline?.stop();
      deadline = idleTimer(120_000, () => fail(new Error('Graphics setup timed out')));
      controller = new AbortController();
      const { signal } = controller;
      try {
        // Only completed work counts. Polling a stuck shader or fence must
        // still time out. Each draw keeps its own context's timer.
        await draw(signal, ready, deadline.touch);
        if (signal.aborted || renderer.getContext().isContextLost()) return;
        deadline.stop();
        ready = true;
        pause?.recover(false);
        resolve();
      } catch (error) {
        if (!signal.aborted && !renderer.getContext().isContextLost()) fail(error);
      }
    }
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', rebuild);
    // WebGL was created before the asynchronous physics initialisation.
    if (renderer.getContext().isContextLost()) lost();
    else rebuild();
  });
}
