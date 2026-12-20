import { DataArrayTexture, LinearFilter } from 'three';
import { unpackPage } from './paint-codec.js';

export const cell = 64, pitch = cell + 1, pageBytes = pitch * pitch * 4;
// A working-set target, not a limit on what can be painted or drawn. Protect
// every page of the current pass before recycling even one physical address.
const warm = 256;

export function paintCache(send, publish, copy) {
  const slots = [], dirty = new Set(), missing = [];
  let columns = 4, capacity = 16, cursor = 0, epoch = 0, used = 0, beforeProbe = 0;
  let retired, uploaded = false, scratch, transfers = 0, copies = 0, evictions = 0, required = 0;
  const ink = { value: texture() };

  function texture() {
    const side = columns * pitch;
    const map = new DataArrayTexture(null, side, side, capacity / (columns * columns));
    map.magFilter = map.minFilter = LinearFilter;
    map.source.dataReady = false;
    map.onUpdate = upload;
    map.needsUpdate = true;
    return map;
  }
  function queue(page) {
    if (page.slot < 0) return;
    if (!dirty.size) ink.value.needsUpdate = true;
    dirty.add(page);
  }
  function upload() {
    // Three has just bound the destination array. Copy an older, smaller
    // allocation on the device, then overwrite changed/reassigned slots.
    if (retired) {
      const moved = copy?.(retired, ink.value);
      if (moved) copies += moved;
      else for (const page of slots) if (page) dirty.add(page);
      retired.dispose();
      retired = undefined;
    }
    for (const page of dirty) {
      const row = Math.floor(page.slot / columns);
      let pixels = page.bytes;
      if (pixels.length !== pageBytes) {
        scratch ??= new Uint8Array(pageBytes);
        unpackPage(pixels, scratch);
        pixels = scratch;
      }
      send((page.slot % columns) * pitch, (row % columns) * pitch, Math.floor(row / columns), pitch, pixels);
      transfers++;
    }
    dirty.clear();
    uploaded = true;
  }
  function resize(count) {
    if (uploaded) retired = ink.value;
    else ink.value.dispose();
    uploaded = false;
    while (capacity < count) {
      const layer = columns * columns;
      // Double small arrays. Above the warm set, leave at most 512 spare
      // tiles (~8 MiB), even when a single visible surface fills the array.
      const growth = capacity < warm ? capacity : Math.min(512, capacity / 2);
      capacity = Math.ceil((capacity + growth) / layer) * layer;
      if (capacity > 256 * layer) {
        columns *= 2;
        capacity = Math.ceil(capacity / (4 * layer)) * 4 * layer;
      }
    }
    ink.value = texture();
  }
  function remove(page) {
    if (page.slot < 0) return;
    slots[page.slot] = undefined;
    dirty.delete(page);
    page.slot = -1;
    publish(page);
    used--;
  }
  function prepare(pages, visible, probe) {
    if (!pages.length) return;
    if (probe) beforeProbe ||= capacity;
    else {
      // A recovery cube can see much more than the player. Don't retain a
      // temporary peak, or an oversized array after a large undo. Rebuild
      // the current pass from the exact logical pages before its first draw.
      if ((beforeProbe && capacity > beforeProbe) || (capacity > warm && pages.length * 2 <= capacity)) {
        for (const page of slots) if (page) remove(page);
        clear();
      }
      beforeProbe = 0;
    }
    if (pages.length === used) {
      required = used;
      return;
    }
    epoch++;
    required = 0;
    const all = !visible || pages.length <= warm;
    for (const page of pages) {
      // A diagonal pass often just grazes a chart's bounding rectangle.
      // A single CLEAR header (no payload) is a wholly transparent page.
      // Keep its place in the strike list, not a slot on the GPU.
      if (!all && page.chart && (page.bytes.length === 2 || !visible(page.chart))) continue;
      page.epoch = epoch;
      required++;
      if (page.slot < 0) missing.push(page);
    }
    if (!missing.length) return;
    const count = Math.max(required, Math.min(pages.length, warm));
    if (capacity < count) resize(count);
    for (const page of missing) {
      let at = slots.length;
      if (at === capacity || used < slots.length) {
        // CLOCK over unprotected pages. Prefer holes from a rewind to a
        // perfectly good cold mapping. Never evict a later page in this pass.
        const holes = used < slots.length;
        do {
          at = cursor;
          cursor = (cursor + 1) % capacity;
        } while (holes ? slots[at] : slots[at]?.epoch === epoch);
        if (slots[at]) {
          remove(slots[at]);
          evictions++;
        }
      }
      slots[at] = page;
      used++;
      page.slot = at;
      publish(page);
      queue(page);
    }
    missing.length = 0;
  }
  function restore() {
    retired?.dispose();
    retired = undefined;
    uploaded = false;
    for (const page of slots) if (page) dirty.add(page);
    ink.value.needsUpdate = true;
  }
  function clear() {
    slots.length = missing.length = cursor = used = required = beforeProbe = 0;
    dirty.clear();
    retired?.dispose();
    retired = scratch = undefined;
    uploaded = false;
    columns = 4;
    capacity = 16;
    ink.value.dispose();
    ink.value = texture();
  }
  function stats() {
    return { capacity, resident: used, required, uploads: transfers, copiedBytes: copies, evictions };
  }
  return { ink, prepare, remove, queue, restore, clear, stats,
    get layers() { return Math.ceil(slots.length / (columns * columns)); } };
}

// r170 exposes the old WebGL texture through renderer.properties. The public
// copyTextureToTexture path for DataArrayTexture reads image.data on the CPU,
// which is deliberately null here. Leave Three's draw framebuffer untouched.
export function copyAtlas(renderer, old, target) {
  const gl = renderer.getContext(), handle = renderer.properties.get(old).__webglTexture;
  if (!handle || gl.isContextLost()) return 0;
  const { width, depth } = old.image, side = target.image.width;
  const prior = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
  const read = gl.createFramebuffer();
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read);
  try {
    for (let layer = 0; layer < depth; layer++) {
      gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, handle, 0, layer);
      if (width === side) {
        gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, 0, 0, side, side);
      } else {
        // Widen only at WebGL2's guaranteed layer limit. Preserve the linear
        // order of the old slots as multiple rows fit across the new layer.
        const across = side / width;
        for (let y = 0; y < width; y += pitch) {
          const row = layer * (width / pitch) + y / pitch;
          const dest = Math.floor(row / across) * pitch;
          gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, (row % across) * width, dest % side, Math.floor(dest / side), 0, y, width, pitch);
        }
      }
    }
  } finally {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prior);
    gl.deleteFramebuffer(read);
  }
  return width * width * depth * 4;
}
