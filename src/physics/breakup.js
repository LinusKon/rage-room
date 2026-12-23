import * as T from 'three';
import {blankOf} from '../christmas/blank.js';
import {loftSections} from '../christmas/loft-fracture.js';
import { createRng } from '../util/rng.js';
import { bands, refinedGeometry } from '../render/refine.js';
import { timber, timberPanels, boardCuts, furnitureBoard } from './timber.js';
import { sectionPlane, borePlane, sleeve } from '../render/precision.js';

// Count work, not milliseconds: a replay must choose exactly the same solids on a slower device.
const maxFaces = 32768,
  maxWork = 45000,
  maxRim = 768;
const axes = ['x', 'y', 'z'];

function section(box, scale, point, kind, axis, rng, step) {
  const size = box.getSize(new T.Vector3()).multiply(scale);
  const [a, b, c] = axes.slice().sort((i, j) => size[j] - size[i]);
  const wood = kind === 'wood',
    soft = kind === 'fabric';
  const brittle = kind === 'screen' || kind === 'ceramic' || kind === 'glass';
  if (kind === 'citrus') {
    if (size[a] < 0.044 || size[b] < 0.021 || size[c] < 0.009) return;
  } else if (
    size[a] < (soft ? 0.19 : wood ? 0.16 : brittle ? 0.075 : 0.12) ||
    size[b] < (soft ? 0.064 : brittle ? 0.024 : 0.032) ||
    size[c] < 0.0004
  )
    return;
  if (wood) return timber(box, scale, point, axis, rng, step, false);
  const origin = box.getCenter(new T.Vector3());
  for (const k of axes) {
    const extent = size[k] / scale[k];
    origin[k] +=
      T.MathUtils.clamp((point[k] - origin[k]) * (brittle ? 0.79 : 0.58), -0.26 * extent, 0.26 * extent) +
      (rng() - 0.5) * 0.13 * extent;
  }
  const sign = rng() < 0.5 ? -1 : 1;
  const slope = 0.28 + 0.85 * rng();
  const n = new T.Vector3();
  n[a] = 1;
  n[b] = slope * sign;
  n[c] = (rng() - 0.5) * (soft ? 1.38 : 0.74);
  n.multiply(scale).normalize();
  const u = new T.Vector3();
  u[b] = 1;
  u.addScaledVector(n, -n[b]).normalize();
  const v = new T.Vector3().crossVectors(n, u);
  // A height field in the cut frame bends the actual shared edge, not the original skin.
  const warp = soft ? Math.min(0.035, 0.105 * size[a]) : 0;
  return { origin, n, u, v, warp: (warp * n[a]) / scale[a], rate: 36, phase: rng() * 6.28 };
}

function distances(position, { origin, n, u, v, warp, rate, phase, offset, bore }) {
  const d = new Float64Array(position.count);
  for (let i = 0; i < d.length; i++) {
    const x = position.getX(i) - origin.x,
      y = position.getY(i) - origin.y,
      z = position.getZ(i) - origin.z;
    let h = x * n.x + y * n.y + z * n.z;
    if (bore) {
      const { a, b, scale, radius } = bore;
      const s = (x * u.x + y * u.y + z * u.z) * scale[a],
        t = (x * v.x + y * v.y + z * v.z) * scale[b];
      h = Math.hypot(s, t) - radius;
    } else if (offset) h -= offset(x * u.x + y * u.y + z * u.z, x * v.x + y * v.y + z * v.z, warp);
    else if (warp) {
      const s = rate * (x * u.x + y * u.y + z * u.z),
        t = rate * (x * v.x + y * v.y + z * v.z);
      h += warp * (0.68 * Math.sin(s + 0.67 * t + phase) + 0.32 * Math.sin(2.38 * t - 1.91 * s));
    }
    if (!Number.isFinite(h) || h === 0) return;
    d[i] = h;
  }
  return d;
}

function contains(loop, p) {
  let inside = false;
  for (let a = loop.at(-1), i = 0; i < loop.length; i++) {
    const b = loop[i];
    if (a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y)) inside = !inside;
    a = b;
  }
  return inside;
}

// Ear clipping can bridge a long fold with almost collinear ears. Flip interior diagonals
// only inside convex quads, only when the two real 3D triangles become less stretched.
function relax(ring, tri) {
  const u = new T.Vector3(),
    v = new T.Vector3();
  function area(i, j, k) {
    u.subVectors(ring[j], ring[i]);
    v.subVectors(ring[k], ring[i]);
    u.cross(v);
    return u.z > 0 ? u.length() : Infinity;
  }
  const pairs = new Map(),
    changed = new Uint8Array(tri.length),
    n = ring.length;
  for (let pass = 1; pass <= 4; pass++) {
    let swaps = 0;
    pairs.clear();
    for (let i = 0; i < tri.length; i++) {
      const face = tri[i];
      for (let j = 0; j < 3; j++) {
        const a = face[j],
          b = face[(j + 1) % 3],
          c = face[(j + 2) % 3];
        const match = pairs.get(b * n + a);
        if (match === undefined) {
          pairs.set(a * n + b, 3 * i + j);
          continue;
        }
        const other = Math.floor(match / 3);
        if (changed[other] === pass) continue;
        const d = tri[other][(match + 2) % 3];
        if (area(c, a, d) + area(c, d, b) >= 0.999 * (area(a, b, c) + area(b, a, d))) continue;
        face[0] = c;
        face[1] = a;
        face[2] = d;
        tri[other][0] = c;
        tri[other][1] = d;
        tri[other][2] = b;
        changed[i] = changed[other] = pass;
        swaps++;
        break;
      }
    }
    if (!swaps) break;
  }
}

// Wrapped UVs sometimes end at sin(2π) on one side and zero on the other. Only join open
// ends: two already paired corners can be arbitrarily close on the thin tips of a scan.
function joinSeams(nodes) {
  const key = ({ x, y, z }) => `${Math.round(x * 1e9)},${Math.round(y * 1e9)},${Math.round(z * 1e9)}`;
  let starts;
  for (const p of nodes.values())
    if (!p.prev) {
      starts ??= new Map();
      const k = key(p.xyz);
      if (starts.has(k)) return false;
      starts.set(k, p);
    }
  if (!starts) return true;
  for (const [id, p] of nodes)
    if (!p.next) {
      const k = key(p.xyz),
        start = starts.get(k);
      if (!start || start === p.prev) return false;
      p.xyz.copy(start.xyz);
      p.prev.next = start;
      nodes.delete(id);
      starts.delete(k);
    }
  return !starts.size;
}

// Directed edges run CCW on the negative half. Resolve holes before triangulating, otherwise
// a slice across a cabinet or a hollow shell would fill in the empty space as solid material.
function caps(nodes, plane) {
  const { warp, levels } = plane;
  const shells = [],
    holes = [];
  for (const start of nodes.values()) {
    if (start.seen) continue;
    let p = start;
    const loop = [];
    do {
      if (p.seen) return;
      p.xy.next = p.next.xy.corner;
      loop.push(p.xy);
      p.seen = true;
      p = p.next;
    } while (p !== start);
    const area = T.ShapeUtils.area(loop);
    if (!area) return;
    if (area < 0) holes.push(loop);
    else shells.push({ loop, area, holes: [] });
  }
  if (plane.bore) return sleeve(shells, holes, plane);
  for (const hole of holes) {
    let parent;
    for (const s of shells) if ((!parent || s.area < parent.area) && contains(s.loop, hole[0])) parent = s;
    if (!parent) return;
    parent.holes.push(hole);
  }
  if (levels && warp && shells.length === 1 && !holes.length) {
    const shell = shells.pop();
    timberPanels(shell.loop, new Set(levels), shells);
  }
  const faces = [];
  for (const s of shells) {
    const ring = s.loop.concat(...s.holes),
      tri = T.ShapeUtils.triangulateShape(s.loop, s.holes);
    // Never publish an open rim if a folded projection made the triangulator omit vertices.
    if (tri.length !== ring.length + 2 * s.holes.length - 2) return;
    if (warp) relax(ring, tri);
    for (const [i, j, k] of tri) {
      const a = ring[i],
        b = ring[j],
        c = ring[k];
      if ((b.x - a.x) * (c.y - a.y) <= (b.y - a.y) * (c.x - a.x)) return;
      faces.push(a, b, c);
    }
  }
  return faces;
}

// Re-index just the used corners. A cut edge has a property vertex on each UV/normal seam,
// and a separate flat-shaded corner on the cap. Only positions are welded for loop finding.
function half(source, ids, edges, faces, reverse, owner, cuts) {
  const { position, normal, uv, outside, compression, boardUV } = source.attributes,
    n = position.count;
  const remap = new Uint32Array(n + edges.length);
  let used = 0;
  for (const i of ids) if (!remap[i]) remap[i] = ++used;
  const count = used + faces.length,
    g = new T.BufferGeometry();
  function attribute(name, size, ArrayType = Float32Array) {
    const attr = new T.BufferAttribute(new ArrayType(count * size), size);
    g.setAttribute(name, attr);
    return attr;
  }
  const pos = attribute('position', 3),
    norm = attribute('normal', 3),
    tex = uv && attribute('uv', 2);
  // Surface flags run from -2 to 1 regardless of the interleaved vertex format.
  const skin=attribute('outside',1,Int8Array),
    shift = compression && attribute('compression', 3);
  const board=boardUV&&attribute('boardUV',2);
  // A new cut exposes an old butt joint; the white bisque still stays white.
  const exposed=i=>{const side=outside?outside.getX(i):1;return side===-2?0:side};
  const tint=source.attributes.color,color=tint&&attribute('color',3);
  attribute('partId', 1, owner > 255 ? Uint16Array : Uint8Array).array.fill(owner);
  const index =
    count > 65535 ? new Uint32Array(ids.length + faces.length) : new Uint16Array(ids.length + faces.length);
  g.setIndex(new T.BufferAttribute(index, 1));
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  for (let i = 0; i < remap.length; i++) {
    const j = remap[i] - 1;
    if (j < 0) continue;
    if (i < n) {
      // BufferAttribute.copyAt does not understand the interleaved stride of packed scans.
      pos.setXYZ(j, position.getX(i), position.getY(i), position.getZ(i));
      norm.setXYZ(j, normal.getX(i), normal.getY(i), normal.getZ(i));
      tex?.setXY(j, uv.getX(i), uv.getY(i));
      board?.setXY(j, boardUV.getX(i), boardUV.getY(i));
      skin.setX(j,exposed(i));
      if(color)color.copyAt(j,tint,i);
      if (shift) shift.setXYZ(j, compression.getX(i), compression.getY(i), compression.getZ(i));
    } else {
      const { from, to, t, xyz } = edges[i - n];
      pos.setXYZ(j, xyz.x, xyz.y, xyz.z);
      a.fromBufferAttribute(normal, from).lerp(b.fromBufferAttribute(normal, to), t).normalize();
      norm.setXYZ(j, a.x, a.y, a.z);
      tex?.setXY(
        j,
        T.MathUtils.lerp(uv.getX(from), uv.getX(to), t),
        T.MathUtils.lerp(uv.getY(from), uv.getY(to), t),
      );
      board?.setXY(
        j,
        T.MathUtils.lerp(boardUV.getX(from), boardUV.getX(to), t),
        T.MathUtils.lerp(boardUV.getY(from), boardUV.getY(to), t),
      );
      skin.setX(j,exposed(from));
      if(color){
        a.fromBufferAttribute(tint,from).lerp(b.fromBufferAttribute(tint,to),t);
        color.setXYZ(j,a.x,a.y,a.z);
      }
      if (shift) {
        a.fromBufferAttribute(compression, from).lerp(b.fromBufferAttribute(compression, to), t);
        shift.setXYZ(j, a.x, a.y, a.z);
      }
    }
  }
  for (let i = 0; i < ids.length; i++) index[i] = remap[ids[i]] - 1;
  const rim = (g.userData.rim = []);
  // Another split can shorten a previous lip. Keep the surviving portion on its new owner.
  for (const { a, b } of source.userData.rim ?? []) {
    if (!remap[a] && !remap[b]) continue;
    const edge = cuts.get(a * n + b) ?? cuts.get(b * n + a);
    rim.push({ a: (remap[a] || remap[edge.corner]) - 1, b: (remap[b] || remap[edge.corner]) - 1 });
  }
  for (let i = 0; i < faces.length; i += 3) {
    const j = used + i;
    for (let k = 0; k < 3; k++) {
      const h = (k + 1) % 3;
      const xy = faces[i + (reverse ? 2 - k : k)],
        other = faces[i + (reverse ? 2 - h : h)],
        src = remap[xy.corner] - 1;
      if (xy.next === other.corner || other.next === xy.corner) rim.push({ a: j + k, b: j + h });
      pos.copyAt(j + k, pos, src);
      tex?.setXY(j + k, xy.x, xy.y);
      if (shift) shift.copyAt(j + k, shift, src);
      if(board)board.copyAt(j+k,board,src);
      if(color)color.setXYZ(j+k,1,1,1);
      index[ids.length + i + k] = j + k;
    }
    a.fromBufferAttribute(pos, j);
    b.fromBufferAttribute(pos, j + 1).sub(a);
    c.fromBufferAttribute(pos, j + 2).sub(a);
    b.cross(c).normalize();
    for (let k = j; k < j + 3; k++) norm.setXYZ(k, b.x, b.y, b.z);
  }
  g.computeBoundingBox();
  const center = g.boundingBox.getCenter(new T.Vector3());
  let volume = 0;
  for (let i = 0; i < index.length; i += 3) {
    a.fromBufferAttribute(pos, index[i]).sub(center);
    b.fromBufferAttribute(pos, index[i + 1]).sub(center);
    c.fromBufferAttribute(pos, index[i + 2]).sub(center);
    volume += a.dot(b.cross(c));
  }
  return { g, volume: volume / 6 };
}

function split(g, plane, owner, scale) {
  const pos = g.attributes.position,
    n = pos.count,
    index = g.index?.array,
    count = index?.length ?? n;
  const d = distances(pos, plane);
  if (!d) return;
  const cuts = new Map(),
    nodes = new Map(),
    edges = [],
    low = [],
    high = [],
    end = new T.Vector3();
  function cross(from, to) {
    // Always interpolate positive -> negative, even for an edge duplicated at a texture seam.
    if (d[from] < 0) [from, to] = [to, from];
    const key = from * n + to,
      cut = cuts.get(key);
    if (cut) return cut;
    const t = d[from] / (d[from] - d[to]);
    const xyz = new T.Vector3().fromBufferAttribute(pos, from).lerp(end.fromBufferAttribute(pos, to), t);
    xyz.set(Math.fround(xyz.x), Math.fround(xyz.y), Math.fround(xyz.z));
    const hash = `${xyz.x},${xyz.y},${xyz.z}`,
      corner = n + edges.length;
    let node = nodes.get(hash);
    if (!node) {
      const xy = new T.Vector3(xyz.dot(plane.u), xyz.dot(plane.v), xyz.dot(plane.n));
      xy.corner = corner;
      node = { xy, xyz, next: null, prev: null, seen: false };
      nodes.set(hash, node);
    }
    const edge = { from, to, t, xyz: node.xyz, corner, node };
    edges.push(edge);
    cuts.set(key, edge);
    return edge;
  }
  for (let i = 0; i < count; i += 3) {
    let a = index ? index[i] : i,
      b = index ? index[i + 1] : i + 1,
      c = index ? index[i + 2] : i + 2;
    if (a >= n || b >= n || c >= n) return;
    const x = d[a] > 0,
      y = d[b] > 0,
      z = d[c] > 0;
    if (x === y && x === z) {
      (x ? high : low).push(a, b, c);
      continue;
    }
    // Rotate until a is the lone corner. The two polygons inherit the original winding.
    if (x === y) [a, b, c] = [c, a, b];
    else if (x === z) [a, b, c] = [b, c, a];
    const plus = d[a] > 0,
      u = cross(a, b),
      v = cross(a, c);
    const first = plus ? u.node : v.node,
      last = plus ? v.node : u.node;
    if (first.next || last.prev || first === last || nodes.size > maxRim) return;
    first.next = last;
    last.prev = first;
    (plus ? high : low).push(a, u.corner, v.corner);
    (plus ? low : high).push(u.corner, b, c, u.corner, c, v.corner);
  }
  if (!nodes.size || !joinSeams(nodes)) return;
  const faces = caps(nodes, plane);
  if (!faces?.length) return;
  const left = half(g, low, edges, faces, false, owner, cuts),
    right = half(g, high, edges, faces, true, owner, cuts);
  const smaller = Math.min(left.volume, right.volume);
  if (smaller * scale < 0.000002 || (!plane.bore && smaller < 0.035 * (left.volume + right.volume))) return;
  return [left, right];
}

export function fracturePiece(p, hit, limit) {
  const {matrix}=p.mesh,geometry=blankOf(p.mesh.geometry),
    position = geometry.attributes.position;
  const count = geometry.index?.count ?? position?.count;
  if (
    !(limit >= 2) ||
    !position ||
    count < 12 ||
    count % 3 ||
    count > 3 * maxFaces ||
    position.count > 3 * maxFaces
  )
    return [];
  if(hit.buckle||hit.notch)return loftSections(p,hit,split);
    const kind=p.kind==='unknown'?hit.kind:p.kind;
  const precise = hit.tool === 'saw' || hit.tool === 'drill';
  if (
    ((kind === 'metal' || kind === 'paper') && !precise) ||
    (hit.tool === 'pry' && !hit.timber?.floor) ||
    hit.tool === 'spray'
  )
    return [];
  const volumeScale = Math.abs(matrix.determinant());
  if (!volumeScale) return [];
  const inverse = matrix.clone().invert(),
    point = hit.point.clone().applyMatrix4(inverse);
  const scale = new T.Vector3().setFromMatrixScale(matrix);
  const rng = createRng(hit.seed + Math.imul(p.index, 7919));
  const pieces = [
    { g: geometry, volume: 1, box: geometry.boundingBox ?? new T.Box3().setFromBufferAttribute(position) },
  ];
  const heavy = hit.tool === 'mallet';
  const cuts =
    !precise &&
    p.apartment &&
    kind === 'wood' &&
    (!heavy || hit.timber?.floor) &&
    ((hit.timber && hit.piece === p.index) ||
      (p.role === 'desk' && p.axis !== 1 && Math.min(p.size.x, p.size.z) > 0.35))
      ? boardCuts(p, hit, pieces[0].box, scale, point)
      : null;
  let work = maxWork,
    budget = 3072;
  function cutSolid(g, plane, cost) {
    work -= cost;
    const halves = split(g, plane, p.index, volumeScale);
    if (halves || !plane.warp || work < cost) return halves;
    // A folded projection can invert a cap, especially at the bevel of a
    // thin plank. Preserve the section and strike point without the fold.
    work -= cost;
    plane.warp = 0;
    return split(g, plane, p.index, volumeScale);
  }
  if (precise) {
    const { box } = pieces[0],
      cost = count / 3;
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    const bore = hit.tool === 'drill' && borePlane(box, scale, point);
    if (bore) {
      // A wide face can consist of only two triangles. Sample the bore's
      // neighbourhood on both faces, reserving work for an edge breakout.
      let g = geometry;
      for (const { axis, levels } of bore.slices) {
        const faces = (g.index?.count ?? position.count) / 3;
        if (work < faces + cost) {
          g = null;
          break;
        }
        work -= faces;
        const patch = bands(g, axis, levels, budget);
        if (!patch || patch.indices.length / 3 > work - cost) {
          g = null;
          break;
        }
        budget -= patch.weights.length;
        if (patch.parents.length) g = refinedGeometry(g, patch);
      }
      if (g) {
        const halves = cutSolid(g, bore, (g.index?.count ?? position.count) / 3);
        if (halves) {
          const [plug, stock] = halves;
          plug.g.userData.plug = bore.lift;
          return [stock.g, plug.g];
        }
      }
    }
    // At an exposed edge there is no closed bore. Break the remaining
    // ligament at the same contact rather than shattering the whole panel.
    for (let attempt = 0; attempt < 3 && work >= cost; attempt++) {
      const plane = sectionPlane(box, scale, point, inverse, hit, attempt);
      if (!plane) break;
      const halves = cutSolid(geometry, plane, cost);
      if (halves) return halves.map((item) => item.g);
    }
    return [];
  }
  // The raked, perforated chair back is thin in its own frame, not in
  // its world bounding box. Start with one horizontal tear across the oak.
  if (p.profile === 'chair' && p.role === 'back' && kind === 'wood' && p.apartment && !hit.rehit) {
    const box = pieces[0].box,
      origin = box.getCenter(new T.Vector3());
    const h = box.max.y - box.min.y;
    origin.y = T.MathUtils.clamp(point.y, box.min.y + 0.18 * h, box.max.y - 0.18 * h);
    const n = new T.Vector3(0.053, 1, 0.017).normalize();
    const u = new T.Vector3(1, 0, 0).projectOnPlane(n).normalize();
    const plane = {
      origin,
      n,
      u,
      v: new T.Vector3().crossVectors(n, u),
      warp: 0.009,
      rate: 77,
      phase: rng() * 6.28,
    };
    const halves = cutSolid(geometry, plane, count / 3);
    if (halves) pieces.splice(0, 1, ...halves);
  }
  const fruit = p.stockKind === 'citrus';
  const target = Math.min(fruit ? (heavy ? 3 : 2) : cuts ? 3 : heavy ? 7 : 5, Math.floor(limit));
  const reach = heavy ? 0.055 * p.size.lengthSq() : 0;
  while (pieces.length < target) {
    let best = -1,
      score = 0;
    for (const [i, item] of pieces.entries()) {
      if (item.done) continue;
      const box = item.g.boundingBox ?? item.box;
      const distance = box.distanceToPoint(point);
      const weight = item.volume / (heavy ? reach + distance * distance : 0.15 + distance);
      if (weight > score) {
        best = i;
        score = weight;
      }
    }
    if (best < 0) break;
    // The short end was removed first. The next lip belongs to the
    // opposite side even when the hit itself was over the very edge.
    if (cuts && pieces.length === 2)
      best = cuts[0].origin.getComponent(p.axis) < cuts[1].origin.getComponent(p.axis) ? 1 : 0;
    const item = pieces[best];
    let g = item.g;
    const box = g.boundingBox ?? item.box;
    const rough = cuts
      ? cuts[pieces.length - 1]
      : section(box, scale, point, fruit ? 'citrus' : kind, p.axis, rng, pieces.length - 1);
    const plane =
      rough ?? (heavy && kind === 'wood' ? sectionPlane(box, scale, point, inverse, hit, 2) : null);
    item.done = true;
    let cost = (g.index?.count ?? position.count) / 3;
    if (!plane || cost > work) continue;
    // Both worktop lips use the same transverse stations. Further hits on
    // tumbling pieces get their own profile without touching the undo mesh.
    if (plane.levels && (!cuts || pieces.length === 1) && budget && work >= 2 * cost) {
      work -= cost;
      const patch = bands(g, plane.axis, plane.levels, budget);
      if (patch?.parents.length && patch.indices.length <= 3 * work) {
        budget -= patch.weights.length;
        g = refinedGeometry(g, patch);
        cost = patch.indices.length / 3;
      }
    }
    // Uncut GLBs often carry only positions and UVs. Derive the missing normals
    // once, and only for a solid large enough for a real cut.
    if (!g.attributes.normal) g.computeVertexNormals();
    const halves = cutSolid(g, plane, cost);
    if (halves) pieces.splice(best, 1, ...halves);
    else if (cuts) break;
    else if (heavy && rough && work > 0) {
      // Slivers from a previous cut may no longer span the projected grain.
      // Cross-check the surviving long axis instead of retiring the whole hit.
      const fallback = sectionPlane(box, scale, point, inverse, hit, 2);
      const faces = (item.g.index?.count ?? position.count) / 3;
      if (fallback && faces <= work) {
        if (!item.g.attributes.normal) item.g.computeVertexNormals();
        const ends = cutSolid(item.g, fallback, faces);
        if (ends) pieces.splice(best, 1, ...ends);
      }
    }
  }
  if (cuts && pieces.length === 3) {
    if (hit.timber?.floor) pieces[0].g.userData.seated = pieces[2].g.userData.seated = true;
    // The crushed strip snaps along the grain under the blow. The two ends
    // keep their matching transverse teeth, even on a bevelled desktop.
    const bridge = pieces[1].g,
      axis = cuts[0].axis;
    const cost = bridge.index.count / 3;
    if (limit >= 4 && cost <= work) {
      const { min, max } = bridge.boundingBox,
        span = max.getComponent(axis) - min.getComponent(axis);
      const origin = bridge.boundingBox.getCenter(new T.Vector3());
      const x = (hit.timber?.origin ?? point).getComponent(axis);
      origin.setComponent(
        axis,
        T.MathUtils.clamp(x, min.getComponent(axis) + span * 0.22, max.getComponent(axis) - span * 0.22),
      );
      const n = cuts[0].u.clone(),
        u = cuts[0].n.clone(),
        v = new T.Vector3().crossVectors(n, u);
      const plane = { origin, n, u, v, warp: Math.min(0.006, span * 0.025), rate: 48, phase: rng() * 6.28 };
      const halves = cutSolid(bridge, plane, cost);
      if (halves) pieces.splice(1, 1, ...halves);
    }
  }
  // After the local ligament fails, peel the large remaining spans along
  // their grain. Don't spend the extra cuts on the already crushed centre.
  if (pieces.length > 1 && pieces.length < limit && furnitureBoard(p) && !hit.rehit) {
    const failed = new Set();
    while (pieces.length < limit && work > 0) {
      let best = -1,
        volume = 0;
      for (const [i, item] of pieces.entries()) {
        if (!failed.has(item) && item.volume > volume) {
          best = i;
          volume = item.volume;
        }
      }
      if (best < 0) break;
      const item = pieces[best],
        g = item.g,
        box = g.boundingBox,
        cost = g.index.count / 3;
      failed.add(item);
      if (cost > work || volume * volumeScale < 0.00032) continue;
      const center = box.getCenter(new T.Vector3()),
        extent = box.getSize(new T.Vector3());
      center.addScaledVector(extent, (rng() - 0.5) * 0.24);
      const cross = extent.getComponent(p.axis) > 1.85 * extent.getComponent(2 - p.axis);
      const plane = section(box, scale, center, 'wood', p.axis, rng, cross ? 1 : 0);
      let halves = plane && cutSolid(g, plane, cost);
      if (!halves && cost <= work) {
        const flat = sectionPlane(box, scale, center, inverse, hit, 2);
        if (flat) halves = cutSolid(g, flat, cost);
      }
      if (halves) pieces.splice(best, 1, ...halves);
    }
  }
  return pieces.length > 1 ? pieces.map((item) => item.g) : [];
}
