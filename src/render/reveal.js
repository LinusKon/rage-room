// A tall prop may obscure two different surfaces. Recover the table edge in the
// two visible shoulders, then continue the background and the tabletop separately.
// All coordinates are local to the padded crop. The original pixels stay immutable.
export function edgeFill(pixels, distance, w, at, desk, left, top, right, bottom) {
  if (top < 8 || bottom - top < 26 || right - left > 2 * (bottom - top)) return;
  const h = distance.length / w;
  function shoulder(start, step) {
    const points = [];
    for (let x = start; x >= 0 && x < w && points.length < 7 && Math.abs(x - start) < 24; x += step) {
      for (let y = top - 5; y < Math.min(bottom + 5, h - 2); y++) {
        if (at(x, y) !== desk || at(x, y + 1) !== desk || at(x, y + 2) !== desk) continue;
        if (distance[y * w + x] >= 5 && at(x, y - 1) !== desk) points.push([x, y]);
        break;
      }
    }
    if (points.length < 4) return;
    points.sort((a, b) => a[1] - b[1]);
    return points[points.length >> 1];
  }
  const l = shoulder(left - 5, -1),
    r = shoulder(right + 4, 1);
  if (!l || !r || Math.min(l[1], r[1]) < top + 5 || Math.abs(l[1] - r[1]) > 0.42 * (r[0] - l[0])) return;
  const slope = (r[1] - l[1]) / (r[0] - l[0]);
  const line = (x) => l[1] + (x - l[0]) * slope;
  const out = new Uint8Array(pixels.length);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function donor([x, y], offset) {
    // A notebook or a second glass can cover part of a shoulder.
    for (let d = offset; d >= 0; d--) {
      const row = y + d;
      if (row < h && at(x, row) === desk && distance[row * w + x] >= 5) return (row * w + x) * 4;
    }
    return (y * w + x) * 4;
  }
  // Estimate direction over a strip, not per pixel or channel: texture above
  // a glass must not turn into alternating bands of red, green and blue.
  let across = 0,
    down = 0;
  for (let y = top - 8; y < top - 5; y++)
    for (let x = left; x < right - 1; x++) {
      const k = (y * w + x) * 4;
      for (let c = k; c < k + 3; c++) {
        across += Math.abs(pixels[c + 4] - pixels[c]);
        down += Math.abs(pixels[c + 4 * w] - pixels[c]);
      }
    }
  const vertical = across > 2.5 * down;
  // Reflect a strip of the same surface, stopping before the next object.
  // Stretching a single column would turn fabric grain into horizontal lines.
  function strip(start, y, step, label) {
    let x = start;
    while (x >= 0 && x < w && Math.abs(x - start) < 18) {
      if (at(x, y) === label && distance[y * w + x] >= 4) break;
      x += step;
    }
    if (x < 0 || x >= w || Math.abs(x - start) >= 18) return;
    let end = x;
    while (
      end + step >= 0 &&
      end + step < w &&
      at(end + step, y) === label &&
      distance[y * w + end + step] >= 4
    )
      end += step;
    return { x, span: Math.abs(end - x) };
  }
  for (let y = top - 5; y < Math.min(h, bottom + 10); y++) {
    let previous = -1,
      u,
      v;
    for (let x = Math.max(0, left - 7); x < Math.min(w, right + 7); x++) {
      const i = y * w + x,
        d = distance[i],
        rise = y - line(x);
      if (d >= (rise < 0 ? 5 : 10)) continue;
      const t = clamp((x - l[0]) / (r[0] - l[0]), 0, 1);
      const offset = Math.max(0, Math.round(rise));
      const a = donor(l, offset),
        b = donor(r, offset);
      const edge = clamp(rise + 0.55, 0, 1);
      const label = at(x, top - 5),
        row = y * w;
      if (label !== previous) {
        const follow = !(vertical && label === 0);
        u = follow && strip(left - 4, y, -1, label);
        v = follow && strip(right + 3, y, 1, label);
        previous = label;
      }
      const side = u || v ? clamp((y - top + 4) * 0.15, 0, 1) : 0;
      const dx = u ? Math.max(0, x - u.x) : 0,
        dx2 = v ? Math.max(0, v.x - x) : 0;
      const a0 = u ? 4 * (row + u.x - Math.min(dx, u.span)) : 0;
      const b0 = v ? 4 * (row + v.x + Math.min(dx2, v.span)) : 0;
      // A narrow sliver can supply colour at its own edge, not the whole patch.
      const lw = u ? (u.span + 1) / (dx + 1) : 0,
        rw = v ? (v.span + 1) / (dx2 + 1) : 0;
      const mix = side ? rw / (lw + rw) : 0;
      const up = 4 * ((top - 6) * w + x);
      for (let c = 0; c < 3; c++) {
        const wood = (1 - t) * pixels[a + c] + t * pixels[b + c];
        if (edge === 1) {
          out[4 * i + c] = Math.round(wood);
          continue;
        }
        const column = (pixels[up + c] + pixels[up - 4 * w + c] + pixels[up - 8 * w + c]) / 3;
        const background = (1 - mix) * pixels[a0 + c] + mix * pixels[b0 + c];
        out[i * 4 + c] = Math.round(edge * wood + (1 - edge) * (column + (background - column) * side));
      }
      out[i * 4 + 3] = Math.round(255 * clamp(1 - (d - 1) / (rise < 0 ? 4 : 9), 0, 1));
    }
  }
  return out;
}
