import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping, RGFormat, ShaderChunk, Texture } from 'three';
import { idleTimer, loadingStep } from './apartment-load.js';

// Share one cursor rather than retaining one pending decoded image per surface.
async function visit(entries, limit, work) {
  const pending = entries.values();
  async function run() {
    const scratch = {};
    for (const entry of pending) await work(entry, scratch);
  }
  await Promise.all(Array.from({ length: Math.min(limit, entries.length) }, run));
}

// RGB8 is backed by four bytes on Metal. Store the exact three bytes in two
// native planes. In particular, Z is authored, not sqrt(1 - X² - Y²).
const normalChunk = ShaderChunk.normal_fragment_maps.replaceAll(
  'texture2D( normalMap, vNormalMapUv ).xyz',
  'vec3(texture2D(normalMap,vNormalMapUv).rg,texture2D(normalZ,vNormalMapUv).r)',
);
function plane(format) {
  const map = new DataTexture(null, 1, 1, format);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.anisotropy = 4;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  return map;
}

function put(renderer, map, image) {
  try {
    map.image = image;
    map.needsUpdate = true;
    renderer.initTexture(map);
  } finally {
    map.image = null;
  }
}

export function apartmentImages(textures, url, normals = new Set()) {
  const entries = [], depth = new WeakMap();
  for (const [name, space] of textures) {
    // Without a native pixel-copy API, retain the original RGB upload.
    const split = normals.has(name) && typeof VideoFrame === 'function';
    const map = split ? plane(RGFormat) : new Texture();
    map.flipY = false;
    map.wrapS = map.wrapT = RepeatWrapping;
    map.colorSpace = space;
    map.anisotropy = 4;
    if (split) depth.set(map, plane(RedFormat));
    textures.set(name, map);
    entries.push({ map, href: url(name) });
  }
  function bindNormal(material) {
    const z = depth.get(material.normalMap);
    if (!z) return;
    material.defines.SPLIT_NORMAL = 1;
    const shade = material.onBeforeCompile;
    material.onBeforeCompile = (shader) => {
      shade(shader);
      shader.uniforms.normalZ = { value: z };
      shader.fragmentShader = `uniform sampler2D normalZ;
        ${shader.fragmentShader.replace('#include <normal_fragment_maps>', normalChunk)}`;
    };
  }
  // Keep the original compressed bytes. Context recovery must also work offline,
  // after the browser has evicted the response or the site has been updated.
  function load(download) {
    // Keep room for the mesh stream and avoid a burst of completed blobs
    // when a background tab returns or the cache is already warm.
    return visit(entries, 4, async (entry) => {
      entry.blob = await download(entry.href, (response) => response.blob());
    });
  }
  function upload(renderer, signal, progress, startup) {
    // Each decoder reuses its own staging planes. Packing can yield halfway
    // through an image without the other decoder overwriting those pixels.
    let count = 0;
    async function split(bitmap, map, blue, scratch) {
      const { width, height } = bitmap, n = width * height;
      if (!scratch.bytes || scratch.bytes.length < 4 * n) scratch.bytes = new Uint8Array(4 * n);
      const bytes = scratch.bytes;
      const frame = new VideoFrame(bitmap, { timestamp: 0 });
      const bgr = frame.format?.startsWith('BGR');
      try {
        const packed = bgr || frame.format?.startsWith('RGB');
        await frame.copyTo(bytes, packed ? {} : { format: 'RGBA' });
      } finally {
        frame.close();
      }
      if (startup) await startup.checkpoint(signal);
      signal.throwIfAborted();
      if (!scratch.z || scratch.z.length < n) {
        scratch.xy = new Uint8Array(2 * n);
        scratch.z = new Uint8Array(n);
      }
      const { xy, z } = scratch;
      const red = bgr ? 2 : 0, depth = 2 - red;
      for (let i = 0; i < n;) {
        const end = Math.min(n, i + 256 * 1024);
        for (; i < end; i++) {
          xy[2 * i] = bytes[4 * i + red];
          xy[2 * i + 1] = bytes[4 * i + 1];
          z[i] = bytes[4 * i + depth];
        }
        if (startup) await startup.checkpoint(signal);
      }
      put(renderer, map, { width, height, data: xy });
      if (startup) await startup.checkpoint(signal);
      put(renderer, blue, { width, height, data: z });
    }
    return visit(entries, 2, async ({ map, blob }, scratch) => {
      if (startup) await startup.checkpoint(signal);
      signal.throwIfAborted();
      // Same unpack flags as the original WebGL upload, including the data
      // channels in the relief maps. ImageBitmap ignores WebGL's pixelStorei.
      const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      try {
        if (startup) await startup.checkpoint(signal);
        signal.throwIfAborted();
        const blue = depth.get(map);
        if (blue) await split(bitmap, map, blue, scratch);
        else put(renderer, map, bitmap);
        progress();
        if (++count % 8 === 0) loadingStep(`Applying textures · ${count} / ${entries.length}`);
      } finally {
        bitmap.close();
      }
    });
  }
  function release() {
    for (const { map } of entries) {
      map.dispose();
      depth.get(map)?.dispose();
    }
  }
  return { fetch: load, upload, release, bindNormal };
}

function poll(signal, startup) {
  return startup ? startup.checkpoint(signal, 8) : new Promise((resolve) => setTimeout(resolve, 8));
}

// Don't synchronously query every uniform while the driver is still linking.
// Yield between batches even on drivers without parallel shader compilation.
export async function linkPrograms(renderer, signal, progress, startup, first = 0) {
  const { programs } = renderer.info;
  let start = performance.now();
  for (let i = first; i < programs.length; i++) {
    if (startup) await startup.checkpoint(signal);
    const program = programs[i];
    while (!program.isReady() || (!startup && performance.now() - start > 16)) {
      await poll(signal, startup);
      signal.throwIfAborted();
      start = performance.now();
    }
    program.getUniforms();
    progress();
  }
}

// The warm-up pixel is never displayed. A fence is enough; no CPU readback
// or outstanding pixel buffer is needed across a context loss.
export async function finishDraw(renderer, signal, startup) {
  if (startup) await startup.checkpoint(signal);
  const gl = renderer.getContext();
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) throw new Error('Could not sync graphics');
  try {
    gl.flush();
    for (;;) {
      const status = gl.clientWaitSync(fence, 0, 0);
      if (status === gl.WAIT_FAILED) throw new Error('Graphics sync failed');
      if (status !== gl.TIMEOUT_EXPIRED) return;
      await poll(signal, startup);
      signal.throwIfAborted();
    }
  } finally {
    if (!signal.aborted && !gl.isContextLost()) gl.deleteSync(fence);
  }
}

// A second loss can interrupt the first recovery. Only the current context
// may publish a frame or unlock the pause menu. Exit remains available.
export function watchGraphics(renderer, pause, draw, release, startup) {
  const canvas = renderer.domElement;
  let controller, deadline, ready = false;
  return new Promise((resolve, reject) => {
    function exit() {
      fail(startup.signal.reason);
    }
    function fail(error) {
      startup?.signal.removeEventListener('abort', exit);
      deadline?.stop();
      controller?.abort();
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', rebuild);
      if (!ready) reject(error);
      else if (!startup?.signal.aborted) pause?.fail('Could not restore the graphics. Exit to reload the room.');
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
      deadline = idleTimer(30_000, () => fail(new Error('Graphics did not recover')), startup);
    }
    async function rebuild() {
      deadline?.stop();
      controller?.abort();
      deadline = idleTimer(120_000, () => fail(new Error('Graphics setup timed out')), startup);
      controller = new AbortController();
      const { signal } = controller;
      try {
        // Only completed work counts. Polling a stuck shader or fence must
        // still time out. Each draw keeps its own context's timer.
        if (startup) await startup.checkpoint(signal);
        if (signal.aborted) return;
        await draw(signal, ready, deadline.touch);
        if (startup) await startup.checkpoint(signal);
        if (signal.aborted || renderer.getContext().isContextLost()) return;
        deadline.stop();
        ready = true;
        pause?.recover(false);
        resolve();
      } catch (error) {
        if (!signal.aborted && !renderer.getContext().isContextLost()) fail(error);
      }
    }
    if (startup?.signal.aborted) return exit();
    startup?.signal.addEventListener('abort', exit);
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', rebuild);
    // WebGL was created before the asynchronous physics initialisation.
    if (renderer.getContext().isContextLost()) lost();
    else rebuild();
  });
}
