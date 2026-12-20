// The newest world is always complete. Each older world stores runs copied from
// its immediate successor, so evicting the oldest never requires rebasing.
const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

function sameBlock(a, i, b, j) {
  return (
    a.getUint32(i) === b.getUint32(j) &&
    a.getUint32(i + 4) === b.getUint32(j + 4) &&
    a.getUint32(i + 8) === b.getUint32(j + 8) &&
    a.getUint32(i + 12) === b.getUint32(j + 12)
  );
}

function hash(data, i) {
  return Math.imul(data.getUint32(i) ^ data.getUint32(i + 12), 0x9e3779b1) >>> 16;
}

// Insertions in Rapier's body/collider sets can shift entire tables by an odd
// number of bytes. Sample the newer world sparsely, verifying every hit in full.
function anchors(data) {
  const index = new Uint32Array(65536);
  for (let i = 0; i + 16 <= data.byteLength; i += 64) index[hash(data, i)] = i + 1;
  return index;
}

function pack(bytes, base) {
  if (bytes.length < 16 || base.length < 16) return bytes;
  const a = view(bytes),
    b = view(base);
  let index,
    shift = 0,
    start = 0,
    write = 0,
    i = 0;
  while (i + 16 <= bytes.length) {
    let j = i + shift;
    if (j + 16 > base.length || !sameBlock(a, i, b, j)) {
      const gap = i - start;
      if (gap < 16) {
        i++;
        continue;
      }
      index ??= anchors(b);
      j = index[hash(a, i)] - 1;
      if (j < 0 || !sameBlock(a, i, b, j)) {
        // Thin out probes in noise; an odd stride still visits every alignment.
        i += gap < 512 ? 1 : 17;
        continue;
      }
    }
    shift = j - i;
    while (i > start && j > 0 && bytes[i - 1] === base[j - 1]) {
      i--;
      j--;
    }
    const limit = Math.min(bytes.length - i, base.length - j);
    let n = 16;
    while (n + 4 <= limit && a.getUint32(i + n) === b.getUint32(j + n)) n += 4;
    while (n < limit && bytes[i + n] === base[j + n]) n++;

    // Compact the private old snapshot in place: three words then the literal
    // gap preceding this match. A match consumes at least 16 bytes, so the
    // 12-byte header can never overwrite unread input.
    if (i > start) bytes.copyWithin(write + 12, start, i);
    a.setUint32(write, i - start);
    a.setUint32(write + 4, j);
    a.setUint32(write + 8, n);
    write += 12 + i - start;
    start = i = i + n;
  }
  if (!write) return bytes;
  bytes.copyWithin(write, start);
  return { length: bytes.length, end: write, patch: bytes.slice(0, write + bytes.length - start) };
}

function unpack({ length, end, patch }, base) {
  const data = view(patch),
    bytes = new Uint8Array(length);
  let read = 0,
    write = 0;
  while (read < end) {
    const gap = data.getUint32(read),
      j = data.getUint32(read + 4),
      n = data.getUint32(read + 8);
    read += 12;
    if (gap) bytes.set(patch.subarray(read, read + gap), write);
    read += gap;
    write += gap;
    bytes.set(base.subarray(j, j + n), write);
    write += n;
  }
  if (read < patch.length) bytes.set(patch.subarray(read), write);
  return bytes;
}

export function createUndo() {
  const states = [];
  return {
    push(state) {
      if (states.length === 16) states.shift();
      const previous = states.at(-1)?.physics.chips;
      if (previous) previous.physics = pack(previous.physics, state.physics.chips.physics);
      states.push(state);
    },
    pop() {
      const state = states.pop();
      const previous = states.at(-1)?.physics.chips;
      if (previous?.physics.patch) previous.physics = unpack(previous.physics, state.physics.chips.physics);
      return state;
    },
    clear() {
      states.length = 0;
    },
    get length() {
      return states.length;
    },
    get paintBytes() {
      let total = 0;
      for (const state of states) total += state.paint?.bytes ?? 0;
      return total;
    },
    get bytes() {
      let total = 0;
      for (const state of states) {
        const bytes = state.physics.chips.physics;
        total += (bytes.patch ?? bytes).byteLength;
      }
      return total;
    },
  };
}
