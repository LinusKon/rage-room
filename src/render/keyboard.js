import * as T from 'three';

// Only for a keyboard represented by an extruded image contour, never for an actual scan.
// Recover the long axis from the outline in the desk plane. The short sides of a nearly
// edge-on keyboard are particularly unreliable, so constrain the inferred aspect ratio.
function footprint(position, view) {
  let best,
    area = Infinity;
  for (let i = 0; i < position.count; i++) {
    const j = (i + 1) % position.count,
      dx = position.getX(j) - position.getX(i),
      dz = position.getZ(j) - position.getZ(i);
    const length = Math.hypot(dx, dz);
    if (length < 0.025) continue;
    let c = dx / length,
      s = dz / length;
    let x0 = Infinity,
      x1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity;
    for (let k = 0; k < position.count; k++) {
      const x = position.getX(k) * c + position.getZ(k) * s,
        z = position.getZ(k) * c - position.getX(k) * s;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    const w = x1 - x0,
      d = z1 - z0;
    if (w * d >= area) continue;
    area = w * d;
    const x = ((x0 + x1) * c - (z0 + z1) * s) * 0.5,
      z = ((x0 + x1) * s + (z0 + z1) * c) * 0.5;
    if (w < d) [c, s] = [-s, c];
    if (view.elements[0] * c + view.elements[8] * s < 0) {
      c = -c;
      s = -s;
    }
    best = { x, z, angle: -Math.atan2(s, c), width: Math.max(w, d), depth: Math.min(w, d) };
  }
  return best;
}

const rows = [
  'esc F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 del end ins + - vol off',
  '` 1 2 3 4 5 6 7 8 9 0 - = back . home num / * -',
  'tab Q W E R T Y U I O P [ ] / | pg 7 8 9 +',
  'caps A S D F G H J K L ; : enter . . end 4 5 6 +',
  'shift . Z X C V B N M , . / shift . up del 1 2 3 ent',
  'ctrl win alt . . . . . . . alt fn ctrl left down right 0 . , ent',
].map((row) => row.split(' '));
function span(row, col) {
  if (row === 5 && col === 3) return 7;
  if (row === 3 && col === 12) return 3;
  if ((row === 1 && col === 13) || (row === 4 && (col === 0 || col === 12)) || (row === 5 && col === 16))
    return 2;
  return 1;
}

// A single watertight height field, including the valleys between caps. This keeps the
// ordinary hit cutter, shadows and picking, without a body or draw call per key.
export function keybed(source, view, support) {
  const position = source.attributes.position;
  const fit = footprint(position, view);
  if (!fit || fit.width < 0.19 || fit.width > 0.78 || fit.depth > 0.38) return;
  const w = Math.min(0.51, fit.width),
    d = T.MathUtils.clamp(fit.depth, w * 0.31, w * 0.39);
  const cols = w > 0.413 ? 20 : 16,
    nx = cols * 4 + 2,
    nz = rows.length * 4 + 2;
  const g = new T.BoxGeometry(w, 0.014, d, nx, 1, nz);
  const { position: p, normal, uv } = g.attributes;
  let y = new T.Box3().setFromBufferAttribute(position).getCenter(new T.Vector3()).y + 0.005;
  // The relief can straddle the front lip or hover above it. Only use desk vertices
  // near the inferred contact height, and only correct a small overhang.
  if (support) {
    const v = support.attributes.position,
      s = Math.sin(fit.angle),
      c = Math.cos(fit.angle);
    let low = Infinity,
      high = -Infinity,
      top = -Infinity;
    for (let i = 0; i < v.count; i++) {
      const level = v.getY(i);
      if (level < y - 0.049 || level > y + 0.012) continue;
      const offset = s * (v.getX(i) - fit.x) + c * (v.getZ(i) - fit.z);
      low = Math.min(low, offset);
      high = Math.max(high, offset);
      top = Math.max(top, level);
    }
    const margin = d / 2 + 0.015;
    if (high - low >= 2 * margin) {
      const dz = T.MathUtils.clamp(0, low + margin, high - margin);
      if (Math.abs(dz) < 0.1) {
        fit.x += s * dz;
        fit.z += c * dz;
        y = top + 0.0075;
      }
    }
  }
  const boundaries = rows.map((row, r) => {
    const cuts = new Set();
    for (let c = 0; c < cols; c += span(r, c)) cuts.add(c);
    return cuts;
  });
  const bevel = [0, 0.107, 0.5, 0.893];
  function coord(j, n) {
    if (j === 0 || j === n) return j / n;
    const i = j - 1;
    return (0.5 + Math.floor(i / 4) + bevel[i % 4]) / ((n - 2) / 4 + 1);
  }
  for (let i = 0; i < p.count; i++) {
    const ix = Math.round((p.getX(i) / w + 0.5) * nx),
      iz = Math.round((p.getZ(i) / d + 0.5) * nz);
    const u = coord(ix, nx),
      v = coord(iz, nz),
      top = normal.getY(i) > 0.5;
    const col = (ix - 1) / 4,
      row = (iz - 1) / 4;
    const cap =
      top &&
      col > 0 &&
      col < cols &&
      row > 0 &&
      row < rows.length &&
      !Number.isInteger(row) &&
      !boundaries[Math.floor(row)].has(col);
    p.setXYZ(i, (u - 0.5) * w, p.getY(i) + (cap ? 0.0078 : 0), (v - 0.5) * d);
    uv.setXY(i, top ? u : 0, top ? 1 - v : 0);
  }
  g.computeVertexNormals();
  g.rotateY(fit.angle);
  g.translate(fit.x, y, fit.z);
  return {
    geometry: g,
    cols,
    foot: { size: new T.Vector3(w, 0.022, d), angle: fit.angle, level: y - 0.007 },
  };
}

export function keyTexture(cols, image) {
  const c = document.createElement('canvas');
  c.width = (cols + 1) * 48;
  c.height = (rows.length + 1) * 48;
  const ctx = c.getContext('2d');
  ctx.drawImage(image, 0, 0, 1, 1);
  const tone = T.MathUtils.clamp(ctx.getImageData(0, 0, 1, 1).data[1], 36, 216);
  ctx.fillStyle = `rgb(${tone * 0.45},${tone * 0.45},${tone * 0.48})`;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.font = 'bold 13px Helvetica, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  for (const [r, row] of rows.entries())
    for (let j = 0; j < cols; j += span(r, j)) {
      const x = (j + 0.5) * 48,
        y = (r + 0.5) * 48,
        w = span(r, j) * 48;
      ctx.fillStyle = `rgb(${tone},${tone + 2},${tone + 5})`;
      ctx.fillRect(x + 3, y + 3, w - 6, 42);
      ctx.fillStyle = tone < 125 ? '#e1e3e5' : '#29282a';
      if (r !== 5 || j !== 3) ctx.fillText(row[j], x + w * 0.5, y + 22, w - 14);
    }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
