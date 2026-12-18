import * as T from 'three';
import { unzlibSync } from 'three/addons/libs/fflate.module.js';

// Detach both streams from the pack. A single surviving vertex view would
// otherwise retain the old 32-bit indices and every other mesh in the file.
function geometry(data, offset, vertices, indices) {
  const g = new T.BufferGeometry();
  const stream = new T.InterleavedBuffer(new Float32Array(data, offset, vertices * 8).slice(), 8);
  g.setAttribute('position', new T.InterleavedBufferAttribute(stream, 3, 0));
  g.setAttribute('normal', new T.InterleavedBufferAttribute(stream, 3, 3));
  g.setAttribute('uv', new T.InterleavedBufferAttribute(stream, 2, 6));
  const src = new Uint32Array(data, offset + vertices * 32, indices);
  // WebGL2 reserves 65535 for primitive restart, even for triangles.
  const narrow = vertices <= 65535 || !src.some((i) => i >= 65535);
  g.setIndex(new T.BufferAttribute(narrow ? new Uint16Array(src) : src.slice(), 1));
  return g;
}

// Split the original gzip files into independently readable runs. A part can
// straddle two files, and the parent index addresses the *manifest*, not a run.
export async function readPackedGeometry(source, read) {
  const files = new Map(),
    groups = new Map();
  for (const p of source) {
    if (!files.has(p.file)) files.set(p.file, []);
    const file = files.get(p.file);
    if (!p.shard) {
      file.push(p);
      continue;
    }
    let group = groups.get(p.part);
    if (!group) {
      group = { rows: [], count: 0, bytes: 0 };
      groups.set(p.part, group);
    }
    let run = file.at(-1);
    if (!run?.length || run.part !== p.part || run.offset + run.length !== p.offset) {
      run = { part: p.part, offset: p.offset, length: 0 };
      file.push(run);
    }
    const { vertices, indices } = p;
    let parent;
    if (p.parentShard != null) {
      const row = source[p.parentShard];
      if (row?.ordinal == null || row.part !== p.part) throw Error('Invalid fragment parent: ' + p.name);
      parent = row.ordinal;
    } else group.count++;
    p.ordinal = group.rows.length;
    group.rows.push({ run, offset: run.length, vertices, indices, parent });
    run.length += vertices * 32 + indices * 4;
    group.bytes += vertices * 35 + indices * 4;
  }
  for (const [name, entries] of files) {
    const data = await read(name);
    for (const entry of entries) {
      if (!entry.length) {
        entry.geometry = geometry(data, entry.offset, entry.vertices, entry.indices);
        continue;
      }
      const bytes = new Uint8Array(data, entry.offset, entry.length);
      const stream = new Response(bytes).body.pipeThrough(new CompressionStream('deflate'));
      entry.compressed = new Uint8Array(await new Response(stream).arrayBuffer());
    }
  }
  return groups;
}

function expand(group, index) {
  const cuts = [],
    all = [];
  let current, data;
  for (const { run, offset, vertices, indices, parent } of group.rows) {
    if (run !== current) {
      data = unzlibSync(run.compressed, { out: new Uint8Array(run.length) }).buffer;
      current = run;
    }
    const g = geometry(data, offset, vertices, indices);
    g.setAttribute('partId', new T.BufferAttribute(new Uint16Array(vertices).fill(index), 1));
    g.setAttribute('outside', new T.BufferAttribute(new Uint8Array(vertices).fill(1), 1));
    all.push(g);
    // Secondary strips replace their parent on a later blow, never at first release.
    if (parent == null) cuts.push(g);
    else (all[parent].userData.children ??= []).push(g);
  }
  group.finish?.(cuts);
  return cuts;
}

// Reticle warming and uncommitted contacts share a small LRU. Once a part
// breaks the scene owns its leaves; only a pane still needs the original array
// identity for propagation through its surviving web. Retire GPU buffers in
// structure, never on cache eviction (a leaf may still be on screen).
export function cutCache() {
  const packed = new Map(),
    generated = new Map(),
    recent = new Map();
  let bytes = 0;
  function drop(index) {
    if (recent.delete(index)) bytes -= packed.get(index).bytes;
  }
  function get(index) {
    const group = packed.get(index);
    if (!group) return generated.get(index);
    if (group.open) return group.open;
    let cuts = recent.get(index);
    if (cuts) drop(index);
    else cuts = expand(group, index);
    while (recent.size && (recent.size >= 8 || bytes + group.bytes > 3 * 1024 * 1024))
      drop(recent.keys().next().value);
    recent.set(index, cuts);
    bytes += group.bytes;
    return cuts;
  }
  return {
    get,
    set: (index, cuts) => generated.set(index, cuts),
    pack: (index, group) => packed.set(index, group),
    bind(part) {
      const { index } = part,
        group = packed.get(index);
      if (!group) {
        part.cuts = generated.get(index);
        return;
      }
      group.part = part;
      part.cutCount = group.count;
      Object.defineProperty(part, 'cuts', { get: () => get(index) });
    },
    warm(index) {
      const group = packed.get(index);
      if (!group || group.part.shards || recent.has(index)) return;
      const cuts = get(index);
      this.prepare?.(group.part, cuts);
    },
    split(index, pane) {
      if (pane && recent.get(index) === pane) packed.get(index).open = pane;
      drop(index);
    },
    release(index) {
      const group = packed.get(index);
      if (group) group.open = null;
    },
    clear() {
      recent.clear();
      bytes = 0;
    },
  };
}
