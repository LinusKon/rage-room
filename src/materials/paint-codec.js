// A raw-length buffer is always verbatim. Shorter buffers use 16-bit
// packets: two opcode bits and a pixel count (a page has 4225 pixels).
const LITERAL = 0;
const REPEAT = 0x4000;
const CLEAR = 0x8000;
const SKIP = 0xc000;

function view(bytes) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

// Measure first, then emit directly into an exact-sized allocation. DataView
// keeps RGBA comparisons word-sized even on unaligned views and packet bodies.
function packets(page, base, end, output) {
  let size = 0;
  let pos = 0;
  while (pos < end) {
    const start = pos;
    const color = page.getUint32(pos);
    pos += 4;
    let op;
    if (base && color === base.getUint32(start)) {
      op = SKIP;
      while (pos < end && page.getUint32(pos) === base.getUint32(pos)) pos += 4;
    } else if (!color || (pos < end && color === page.getUint32(pos))) {
      // A single fill also covers unchanged pixels of the same old color.
      // This keeps dense undo compact even when only alternate pixels changed.
      op = color ? REPEAT : CLEAR;
      while (pos < end && page.getUint32(pos) === color) pos += 4;
    } else {
      op = LITERAL;
      while (pos < end) {
        const next = page.getUint32(pos);
        if (!next || (base && next === base.getUint32(pos))) break;
        if (pos + 4 < end && next === page.getUint32(pos + 4)) break;
        pos += 4;
      }
    }
    if (output) output.setUint16(size, op | ((pos - start) / 4));
    size += 2;
    if (op === REPEAT) {
      if (output) output.setUint32(size, color);
      size += 4;
    } else if (op === LITERAL) {
      if (output) {
        for (let i = start; i < pos; i += 4) output.setUint32(size + i - start, page.getUint32(i));
      }
      size += pos - start;
    }
    if (size >= page.byteLength) break;
  }
  return size;
}

function encode(bytes, base) {
  const page = view(bytes);
  let end = page.byteLength;
  if (base) {
    while (end && page.getUint32(end - 4) === base.getUint32(end - 4)) end -= 4;
    if (!end) return null;
  }
  const size = packets(page, base, end);
  if (size >= bytes.byteLength) {
    return bytes.buffer.byteLength === bytes.byteLength ? bytes : new Uint8Array(bytes);
  }
  const result = new Uint8Array(size);
  packets(page, base, end, view(result));
  return result;
}

export function packPage(bytes) {
  return encode(bytes, null);
}

export function reverseDelta(before, after) {
  return encode(before, view(after));
}

export function unpackPage(packed, target) {
  if (packed.byteLength === target.byteLength) {
    target.set(packed);
    return;
  }
  const input = view(packed);
  const page = view(target);
  let pos = 0;
  let src = 0;
  while (src < input.byteLength) {
    const header = input.getUint16(src);
    src += 2;
    const op = header & 0xc000;
    const end = pos + (header & 0x3fff) * 4;
    if (op === SKIP) {
      pos = end;
    } else if (op === CLEAR) {
      target.fill(0, pos, end);
      pos = end;
    } else if (op === REPEAT) {
      const color = input.getUint32(src);
      src += 4;
      for (; pos < end; pos += 4) page.setUint32(pos, color);
    } else {
      for (; pos < end; pos += 4, src += 4) page.setUint32(pos, input.getUint32(src));
    }
  }
}

export function applyDelta(after, delta) {
  if (delta) unpackPage(delta, after);
}
