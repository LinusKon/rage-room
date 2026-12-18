import * as T from 'three';

import { colors, caps, standardSpray } from './spray-kit.js';

// The material reads one premultiplied RGBA layer per square, not a shader
// loop over the entire pointer path. Adjacent panels share the same lattice.
const size = 256,
  span = 1.6,
  scale = size / span,
  area = size * size;
// Share a layer between sixteen smaller charts. Even a keyboard-sized
// component should not cost as much texture space as a wall panel.
const cell = size / 4,
  patch = cell / scale;
const vertical = new T.Vector3(0, 1, 0),
  across = new T.Vector3(1, 0, 0);
function texture(layers) {
  const image = new T.DataArrayTexture(new Uint8Array(4 * layers * area), size, size, layers);
  image.format = T.RGBAFormat;
  image.magFilter = image.minFilter = T.LinearFilter;
  image.needsUpdate = true;
  return image;
}
function stipple(x, y) {
  let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// The free jet and the footprint share one cone, including at arm's length.
export function sprayRadius(distance, cap = standardSpray.cap) {
  const { start, slope } = caps[cap];
  return start + slope * Math.max(0, distance - 0.42);
}

// Integrate a fixed flow along the stroke. Never connect through foreground
// objects or across a room corner, even when the pointer travels quickly.
export function spraySample(hit, distance, previous, seconds = 1 / 60, { color, cap } = standardSpray) {
  const n = hit.paintNormal ?? hit.localNormal,
    p = hit.localPoint;
  if (!n || !p || !n.lengthSq()) return;
  const r = sprayRadius(distance, cap);
  const wall = hit.role === 'wall' && Math.max(Math.abs(n.x), Math.abs(n.z)) > 0.9999 && !hit.cutFace;
  let x, y, plane, axis, u, sign, chart;
  if (wall) {
    axis = Math.abs(n.x) > 0.97 ? 'x' : 'z';
    u = axis === 'x' ? 'z' : 'x';
    sign = Math.sign(n[axis]);
    x = p[u];
    y = p.y;
    plane = p[axis];
  } else {
    if (!hit.piece) return;
    // Project in the unbroken material, not in screen space. A displaced
    // textile supplies the original triangle normal as well as the yarn.
    const last = previous?.chart;
    if (
      last &&
      last.piece === hit.piece &&
      last.inside === !!hit.cutFace &&
      last.n.dot(n) > 0.82 &&
      Math.abs(p.dot(last.n) - last.plane) < 0.012
    )
      chart = last;
    else {
      const right = new T.Vector3().crossVectors(n, Math.abs(n.y) > 0.91 ? across : vertical).normalize();
      chart = {
        piece: hit.piece,
        id: hit.id,
        inside: !!hit.cutFace,
        absorbent: hit.kind === 'fabric',
        n,
        right,
        up: new T.Vector3().crossVectors(n, right),
        plane: p.dot(n),
      };
    }
    x = p.dot(chart.right);
    y = p.dot(chart.up);
    plane = chart.plane;
  }
  const same =
    previous &&
    previous.color === color &&
    previous.cap === cap &&
    previous.chart === chart &&
    previous.axis === axis &&
    previous.sign === sign &&
    Math.abs(plane - previous.plane) < 0.002 &&
    Math.hypot(x - previous.x, y - previous.y) < 0.48;
  const x0 = same ? previous.x : x,
    y0 = same ? previous.y : y;
  // Smaller orifices lay down a line even when the wrist moves several
  // radii per frame. A high-output cap trades coverage for more paint.
  const dose = seconds * 26 * caps[cap].flow * Math.min(6, (0.072 / r) ** 1.21);
  return { axis, u, sign, plane, x, y, r, x0, y0, dose, chart, color, cap };
}

export function deposit(s, prev, held, dt) {
  const path = held.stroke.paint;
  // A slow hand still feeds the wet spot. Start a new pool only once the
  // nozzle has moved out of the core; jitter must not reset the dwell timer.
  if (
    !prev ||
    prev.color !== s.color ||
    prev.cap !== s.cap ||
    prev.chart !== s.chart ||
    prev.axis !== s.axis ||
    prev.sign !== s.sign ||
    Math.abs(prev.plane - s.plane) > 0.002 ||
    Math.hypot(s.x - held.poolX, s.y - held.poolY) > s.r * 0.21
  ) {
    held.poolX = s.x;
    held.poolY = s.y;
    held.dwell = held.bead = 0;
  }
  held.dwell += dt;
  if (held.dwell < 0.54 || s.x !== s.x0 || s.y !== s.y0) path.push(s);
  if (held.dwell < 0.38 || held.bead >= 1 || (s.chart && (Math.abs(s.chart.n.y) > 0.65 || s.chart.absorbent)))
    return;
  const t = Math.min(1, (held.dwell - 0.38) / 1.34);
  if (t - held.bead < 0.034 && t < 1) return;
  const hash = stipple(Math.floor(held.poolX * scale), Math.floor(held.poolY * scale));
  for (let k = 0; k < 3; k++) {
    const offset = k === 0 ? 0 : k === 1 ? -0.145 : 0.19,
      start = k === 0 ? 0 : k === 1 ? 0.16 : 0.4;
    if (t <= start) continue;
    const length =
      (k === 0 ? 0.153 : k === 1 ? 0.094 : 0.064) * (0.82 + 0.37 * hash) * Math.sqrt(caps[s.cap].flow);
    const running = (u) => Math.max(0, (u - start) / (1 - start)) ** 1.38;
    const x = held.poolX + (offset + (hash - 0.45) * 0.15) * s.r;
    const y = held.poolY - 0.16 * s.r;
    const sway = (u) => x + 0.0016 * Math.sin(13 * u + hash * 7 + k);
    path.push({
      ...s,
      x0: sway(held.bead),
      y0: y - length * running(held.bead),
      x: sway(t),
      y: y - length * running(t),
      r: k === 0 ? 0.0057 : 0.0041,
      dose: 2.6,
      run: true,
    });
  }
  held.bead = t;
}

export function createSpray(attach) {
  const ink = { value: texture(1) },
    tiles = new Map();
  let layers = 0,
    small = 0;
  function allocate() {
    const layer = layers++;
    if (layer === ink.value.image.depth) {
      const old = ink.value;
      ink.value = texture(layer * 2);
      ink.value.image.data.set(old.image.data);
      old.dispose();
      // Three only uploads dirty layers, including on a new GPU allocation.
      for (let k = 0; k < layer; k++) ink.value.addLayerUpdate(k);
    }
    return layer;
  }
  function layerFor(sample, i, j, walls) {
    const { axis, u, plane, sign, chart } = sample;
    if (chart) {
      const { piece, id, n, right, up, inside } = chart;
      const key = `${piece}:${inside}:${n.x}:${n.y}:${n.z}:${Math.round(plane * 1000)}:${i}:${j}`;
      if (tiles.has(key)) return tiles.get(key);
      if (small % 16 === 0) small = allocate() * 16;
      const slot = small++;
      tiles.set(key, slot);
      const center = n
        .clone()
        .multiplyScalar(plane)
        .addScaledVector(right, (i + 0.5) * patch)
        .addScaledVector(up, (j + 0.5) * patch);
      attach({
        piece,
        id,
        localPoint: center,
        localNormal: n,
        index: slot,
        axis: inside ? 8 : 7,
        reach: patch,
      });
      return slot;
    }
    const key = `${axis}:${sign}:${Math.round(plane * 1000)}:${i}:${j}`;
    if (tiles.has(key)) return tiles.get(key);
    const layer = allocate();
    tiles.set(key, layer);
    const center = new T.Vector3(),
      normal = new T.Vector3();
    normal[axis] = sign;
    center[axis] = plane;
    center[u] = (i + 0.5) * span;
    center.y = (j + 0.5) * span;
    for (const p of walls) {
      const { min, max } = p.box;
      if (
        Math.abs((sign > 0 ? max : min)[axis] - plane) > 0.002 ||
        min[u] >= (i + 1) * span ||
        max[u] <= i * span ||
        min.y >= (j + 1) * span ||
        max.y <= j * span
      )
        continue;
      attach({
        piece: p.index,
        id: p.id,
        localPoint: center,
        localNormal: normal,
        index: layer,
        axis: 4,
        reach: span,
      });
    }
    return layer;
  }
  function raster(s, walls) {
    const { x0, y0, x, y, r, dose, run } = s,
      dx = x - x0,
      dy = y - y0,
      len = dx * dx + dy * dy;
    const { r: red, g: green, b: blue } = colors[s.color],
      { falloff } = caps[s.cap];
    const travel = Math.sqrt(len) / r;
    const flow = run ? dose : dose / Math.sqrt(1 + 2.6 * travel * travel);
    const left = Math.floor((Math.min(x, x0) - r) * scale),
      right = Math.ceil((Math.max(x, x0) + r) * scale);
    const ry = run ? r : r / Math.sqrt(0.79);
    const lo = Math.floor((Math.min(y, y0) - ry) * scale),
      hi = Math.ceil((Math.max(y, y0) + ry) * scale);
    const stride = s.chart ? cell : size;
    for (let j = Math.floor(lo / stride); j <= Math.floor(hi / stride); j++)
      for (let i = Math.floor(left / stride); i <= Math.floor(right / stride); i++) {
        const slot = layerFor(s, i, j, walls),
          map = ink.value,
          data = map.image.data;
        const layer = s.chart ? slot >> 4 : slot;
        const base = layer * area + (s.chart ? ((slot & 3) + ((slot >> 2) & 3) * size) * cell : 0);
        for (let b = Math.max(lo, j * stride); b <= Math.min(hi, (j + 1) * stride - 1); b++) {
          const v = (b + 0.5) / scale - y0;
          for (let a = Math.max(left, i * stride); a <= Math.min(right, (i + 1) * stride - 1); a++) {
            const u = (a + 0.5) / scale - x0,
              t = len ? T.MathUtils.clamp((u * dx + v * dy) / len, 0, 1) : 0;
            const h = (u - dx * t) / r,
              w = (v - dy * t) / r;
            const d = h * h + w * w * (run ? 1 : 0.79);
            if (d >= 1) continue;
            const k = base + (b - j * stride) * size + a - i * stride;
            // Store optical depth, not individual flecks at the atlas's 6 mm
            // pitch. A skewed fan splits into two faint lobes outside the core.
            // Leave headroom for pooling as the hand slows down.
            const density = run
              ? 1.5 * (1 - d)
              : (0.46 + 0.14 * w * w) *
                (1 - d) *
                Math.exp(-falloff * d - 1.52 * h * w + 1.06 * w * (w * w - 2 * h * h)) *
                (1 + (0.15 + 1.27 * d) * (stipple(a, b) - 0.5));
            // Source over in the palette’s encoded space. Store premultiplied
            // channels so bilinear filtering against empty texels keeps the hue.
            const opacity = -Math.expm1(-flow * density),
              keep = 1 - opacity,
              at = k * 4;
            data[at] = Math.round(red * opacity + data[at] * keep);
            data[at + 1] = Math.round(green * opacity + data[at + 1] * keep);
            data[at + 2] = Math.round(blue * opacity + data[at + 2] * keep);
            data[at + 3] = Math.round(255 * opacity + data[at + 3] * keep);
          }
        }
        map.addLayerUpdate(layer);
        map.needsUpdate = true;
      }
  }
  function clear() {
    if (!tiles.size) return;
    ink.value.image.data.fill(0, 0, 4 * layers * area);
    tiles.clear();
    ink.value.clearLayerUpdates();
    layers = small = 0;
  }
  return { ink, raster, clear };
}
