import * as T from 'three';

// Split longest eligible edges first. Eligibility depends only on the two positions,
// so hard normals and UV seams stay closed even when their indices are unrelated.
export function refine(geometry, pitch, budget, near) {
  const { position } = geometry.attributes,
    count = position.count,
    source = geometry.index;
  const edges = new Map(),
    parents = [],
    points = [],
    indices = [],
    groups = [];
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    mid = new T.Vector3();
  let startFace;
  function read(i, v) {
    if (i < count) v.fromBufferAttribute(position, i);
    else v.fromArray(points, (i - count) * 3);
  }
  function length(v, w) {
    const squared = v.distanceToSquared(w);
    return squared > pitch * pitch && near(v, w, squared) ? squared : 0;
  }
  function face(i, j, k) {
    read(i, a);
    read(j, b);
    read(k, c);
    const ab = length(a, b),
      bc = length(b, c),
      ca = length(c, a);
    if (!ab && !bc && !ca) {
      if (edges.size) indices.push(i, j, k);
      return true;
    }
    if (bc > ab && bc >= ca) {
      mid.addVectors(b, c);
      const t = i;
      i = j;
      j = k;
      k = t;
    } else if (ca > ab && ca > bc) {
      mid.addVectors(c, a);
      const t = k;
      k = j;
      j = i;
      i = t;
    } else mid.addVectors(a, b);
    const key = Math.min(i, j) * (count + budget) + Math.max(i, j);
    let m = edges.get(key);
    if (m === undefined) {
      if (edges.size === budget) return false;
      if (!edges.size) for (let p = 0; p < startFace; p++) indices.push(source ? source.getX(p) : p);
      m = count + edges.size;
      edges.set(key, m);
      parents.push(i, j);
      points.push(Math.fround(mid.x * 0.5), Math.fround(mid.y * 0.5), Math.fround(mid.z * 0.5));
    }
    return face(i, m, k) && face(m, j, k);
  }
  // Never stop halfway across a panel. Reduce detail for the whole cut if needed.
  for (; ; pitch *= 2) {
    let group = 0,
      start = 0,
      complete = true;
    const n = source ? source.count : count;
    for (startFace = 0; startFace < n; startFace += 3) {
      const i = startFace;
      if (!(source ? face(source.getX(i), source.getX(i + 1), source.getX(i + 2)) : face(i, i + 1, i + 2))) {
        complete = false;
        break;
      }
      const g = geometry.groups[group];
      if (g && i + 3 === g.start + g.count) {
        const end = edges.size ? indices.length : i + 3;
        groups.push({ start, count: end - start, materialIndex: g.materialIndex });
        start = end;
        group++;
      }
    }
    if (complete) return { indices, parents, groups };
    edges.clear();
    parents.length = points.length = indices.length = groups.length = 0;
  }
}

// Sample a timber profile at its actual changes of slope. Walk each triangle from
// low to high along the transverse axis, stitching the two flanks into strips.
// Only original edges acquire vertices, so even long, thin bevels stay cheap.
export function bands(geometry, axis, levels, budget) {
  const { position } = geometry.attributes,
    n = position.count,
    source = geometry.index?.array;
  const heights = new Float32Array(n),
    starts = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const h = (heights[i] = position.getComponent(i, axis));
    let lo = 0,
      hi = levels.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (levels[m] <= h) lo = m + 1;
      else hi = m;
    }
    starts[i] = lo;
  }
  const cuts = new Map(),
    indices = [],
    parents = [],
    weights = [];
  const key = (i, j, s) => (i * n + j) * levels.length + s;
  function cut(i, j, s) {
    const k = key(i, j, s),
      old = cuts.get(k);
    if (old !== undefined) return old;
    const id = n + weights.length;
    parents.push(i, j);
    weights.push((levels[s] - heights[i]) / (heights[j] - heights[i]));
    cuts.set(k, id);
    return id;
  }
  let reverse;
  function triangle(a, b, c) {
    if (a === b || a === c || b === c) return;
    if (reverse) indices.push(b, a, c);
    else indices.push(a, b, c);
  }
  for (let t = 0; t < (source?.length ?? n); t += 3) {
    let i = source ? source[t] : t,
      j = source ? source[t + 1] : t + 1,
      k = source ? source[t + 2] : t + 2;
    if (heights[j] < heights[i] && heights[j] <= heights[k]) [i, j, k] = [j, k, i];
    else if (heights[k] < heights[i]) [i, j, k] = [k, i, j];
    if (starts[i] === levels.length || levels[starts[i]] >= Math.max(heights[j], heights[k])) {
      indices.push(i, j, k);
      continue;
    }
    reverse = heights[j] > heights[k];
    if (reverse) [j, k] = [k, j];
    let a = i,
      b = i,
      passed = false;
    for (let s = starts[i]; s < levels.length && levels[s] < heights[k]; s++) {
      if (!passed && levels[s] >= heights[j]) {
        triangle(a, j, b);
        a = j;
        passed = true;
      }
      const u = levels[s] === heights[j] ? j : passed ? cut(j, k, s) : cut(i, j, s),
        v = cut(i, k, s);
      if (weights.length > budget) return;
      triangle(a, u, b);
      triangle(u, v, b);
      a = u;
      b = v;
    }
    if (!passed) {
      triangle(a, j, b);
      a = j;
    }
    triangle(a, k, b);
  }
  const rim = [];
  for (let { a, b } of geometry.userData.rim ?? []) {
    const flip = heights[a] > heights[b];
    if (flip) [a, b] = [b, a];
    let last = a;
    for (let s = starts[a]; s < levels.length && levels[s] < heights[b]; s++) {
      const mid = cuts.get(key(a, b, s));
      rim.push(flip ? { a: mid, b: last } : { a: last, b: mid });
      last = mid;
    }
    rim.push(flip ? { a: b, b: last } : { a: last, b });
  }
  return { indices, parents, weights, rim, groups: [] };
}

// Parents precede their children, including on interleaved meshes.
export function expand(attr, parents, weights) {
  const size = attr.itemSize,
    n = attr.count;
  const result = new T.BufferAttribute(
    new attr.array.constructor((n + parents.length / 2) * size),
    size,
    attr.normalized,
  );
  if (attr.isInterleavedBufferAttribute) {
    for (let i = 0; i < n; i++)
      for (let j = 0; j < size; j++) result.setComponent(i, j, attr.getComponent(i, j));
  } else result.array.set(attr.array);
  for (let k = 0; k < parents.length; k += 2)
    for (let j = 0; j < size; j++) {
      const t = weights ? weights[k / 2] : 0.5;
      result.setComponent(
        n + k / 2,
        j,
        (1 - t) * result.getComponent(parents[k], j) + t * result.getComponent(parents[k + 1], j),
      );
    }
  return result;
}

export function refinedGeometry(previous, { parents, indices, groups, weights, rim }) {
  const geometry = new T.BufferGeometry();
  if (rim) geometry.userData.rim = rim;
  for (const [name, attr] of Object.entries(previous.attributes))
    geometry.setAttribute(name, expand(attr, parents, weights));
  geometry.setIndex(parents.length ? indices : (previous.index?.clone() ?? null));
  geometry.groups = groups;
  const normal = geometry.attributes.normal;
  if (!normal) geometry.computeVertexNormals();
  else {
    const n = new T.Vector3();
    for (let i = previous.attributes.position.count; i < normal.count; i++) {
      n.fromBufferAttribute(normal, i).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
  }
  return geometry;
}
