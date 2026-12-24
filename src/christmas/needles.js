import {
  BufferGeometry, Color, DataTexture, Float32BufferAttribute,
  LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Vector3
} from 'three';
import {createRng} from '../util/rng.js';

const up = new Vector3(0, 1, 0), tau = 2 * Math.PI;

// Build each breakable section in its own world-space buffers. The rightmost
// patch of the foliage atlas is solid white for woody stems and free needles.
export class Stock {
  xyz = []; normals = []; colors = []; uv = []; indices = [];
  constructor(shell = false) { if (shell) this.outside = []; }
  vertex(p, n, c, u = .938, v = .5, outside = 1) {
    this.xyz.push(p.x, p.y, p.z);
    this.normals.push(n.x, n.y, n.z);
    this.colors.push(c.r, c.g, c.b);
    this.uv.push(u, v);
    this.outside?.push(outside);
    return this.xyz.length / 3 - 1;
  }
  quad(a, b, c, d) { this.indices.push(a, b, d, b, c, d); }
  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.xyz, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    if (this.outside) g.setAttribute('outside', new Float32BufferAttribute(this.outside, 1));
    g.setIndex(this.indices);
    return g;
  }
}

// Parallel transport keeps the seam on the same side of a crooked twig,
// loop of wire or turned fitting. Optional colour and radius per station.
export function pipe(stock, path, radius, sides, color, closed = true) {
  const tangent = new Vector3(), x = new Vector3(), z = new Vector3();
  const normal = new Vector3(), p = new Vector3();
  const last = path.length - 1;
  for (let j = 0; j <= last; j++) {
    tangent.subVectors(path[Math.min(j + 1, last)], path[Math.max(j - 1, 0)]).normalize();
    if (!j) {
      if (Math.abs(tangent.y) > .9) x.set(1, 0, 0);
      else x.copy(up);
    }
    z.crossVectors(tangent, x).normalize();
    x.crossVectors(z, tangent);
    const start = stock.xyz.length / 3, r = radius[j] ?? radius, tint = color[j] ?? color;
    const bevel = Array.isArray(radius) ? (radius[Math.max(0, j - 1)] - radius[Math.min(j + 1, last)]) /
      path[Math.max(0, j - 1)].distanceTo(path[Math.min(j + 1, last)]) : 0;
    for (let k = 0; k < sides; k++) {
      const angle = tau * k / sides;
      normal.copy(x).multiplyScalar(Math.cos(angle)).addScaledVector(z, Math.sin(angle));
      p.copy(path[j]).addScaledVector(normal, r);
      stock.vertex(p, normal.addScaledVector(tangent, bevel).normalize(), tint, .874 + .118 * k / sides, .1 + .8 * j / last);
      const a = start + k, b = start + (k + 1) % sides;
      if (j) stock.quad(a - sides, b - sides, b, a);
    }
  }
  if (closed) {
    const first = stock.xyz.length / 3 - sides * path.length;
    for (const j of [0, last]) {
      tangent.subVectors(path[j], path[j ? last - 1 : 1]).normalize();
      const cap = stock.xyz.length / 3;
      for (let k = 0; k < sides; k++) {
        p.fromArray(stock.xyz, 3 * (first + j * sides + k));
        stock.vertex(p, tangent, color[j] ?? color, .934 + .05 * Math.cos(tau * k / sides), .5 + .4 * Math.sin(tau * k / sides));
      }
      for (let k = 1; k < sides - 1; k++) {
        stock.indices.push(cap, cap + k + (j ? 0 : 1), cap + k + (j ? 1 : 0));
      }
    }
  }
}

// One side of a spray per swatch, from its twig at u=0 to the free ends.
// Leave clear channels right through the comb; the picker reads the same
// alpha as the close-up material. A gutter stops the opaque wood swatch
// from bleeding into the distant mip levels of the last row of needles.
const slots = 5, tile = 128, width = (slots + 1) * tile, height = 512;
export function needleAtlas() {
  const random = createRng(9812), data = new Uint8Array(width * height * 4);
  for (let j = 0; j < height; j++) {
    const whiteStart = slots * tile + 16;
    for (let i = 0; i < whiteStart; i++) {
      const k = 4 * (j * width + i);
      data[k] = 55; data[k + 1] = 109; data[k + 2] = 79;
    }
    data.fill(255, 4 * (j * width + whiteStart), 4 * (j + 1) * width);
  }
  // New needles sweep toward the bud. Older ones bend under their own
  // weight. Draw along the length so each blade has a spine and a round end.
  for (let slot = 0; slot < slots; slot++) {
    const count = 46 + slot * 2;
    for (let i = 0; i < count; i++) {
      const t = (i + .88 * random()) / count, silver = random() < .21;
      const base = 6 + t * 411, length = (76 + 47 * random()) * (1 - .79 * t ** 5);
      const rise = 31 + 38 * random() + t * 27, curve = 7 + 20 * random();
      const size = 3 + 1.6 * random(), tone = .69 + .45 * random() + .1 * t;
      const r = silver ? 111 : 57 + 5 * slot, g = silver ? 151 : 126, b = silver ? 127 : 95 - 5 * slot;
      for (let x = 1; x <= length; x++) {
        const s = x / length, y = base + s * (rise - curve * (1 - s));
        const slope = (rise + curve * (2 * s - 1)) / length;
        const half = size * Math.sqrt(1 + slope * slope) * (.68 + .49 * s - 1.15 * s ** 8);
        for (let j = Math.ceil(y - half); j <= y + half; j++) {
          const h = (j - y) / half;
          const gain = tone * (.51 + .59 * s + .21 * (1 - Math.abs(h)) - .12 * h +
            (silver ? .23 * Math.cos(6 * h) : 0));
          const k = 4 * (j * width + slot * tile + x);
          data[k] = r * gain; data[k + 1] = Math.min(255, g * gain); data[k + 2] = b * gain; data[k + 3] = 255;
        }
      }
    }
  }
  const map = new DataTexture(data, width, height);
  map.colorSpace = SRGBColorSpace;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

const jade = new Color(0x36684b), frost = new Color(0x87aa83);
const heart = new Color(0x432f25), twig = new Color(0x775239), bud = new Color(0xa67a48);

// A narrow V of two drooping rows and a shorter upright crest, twisted
// independently around an actual woody stem. The outer blades have folded
// cross sections and stick out of the rows even when seen edge on.
export function spray(stock, random, root, tip, breadth, tint, exposure) {
  const axis = tip.clone().sub(root).normalize();
  const side = new Vector3().crossVectors(up, axis).normalize().applyAxisAngle(axis, (random() - .5) * 1.2);
  const middle = root.clone().lerp(tip, .52);
  middle.y -= .003 + .006 * random();
  const stem = [root, middle, tip];
  pipe(stock, stem, [.00155, .0011, .00075], 3, [heart, twig, bud], false);
  const normal = new Vector3(), p = new Vector3(), c = new Color();
  const spoke = new Vector3(), twist = (random() - .5) * .8;
  for (let i = 0; i < 3; i++) {
    const u = Math.floor(random() * slots) * tile / width;
    const roll = i === 0 ? -.14 : i === 1 ? Math.PI + .14 : Math.PI / 2;
    spoke.copy(side).applyAxisAngle(axis, roll + .43 * (random() - .5));
    const reach = breadth * (i === 2 ? .63 : 1);
    for (let j = 0; j < 3; j++) {
      if (j) spoke.applyAxisAngle(axis, twist * .5 + .19 * (random() - .5));
      normal.crossVectors(axis, spoke);
      const v = j === 1 ? .52 : j / 2;
      c.copy(tint).multiplyScalar(exposure * (.48 + .55 * v));
      const a = stock.vertex(stem[j], normal, c, u, v);
      p.copy(stem[j]).addScaledVector(spoke, reach * (j === 1 ? 1 : .91));
      stock.vertex(p, normal.addScaledVector(spoke, .32).normalize(), c.multiplyScalar(1.38), u + tile / width, v);
      if (j) stock.quad(a - 2, a, a + 1, a - 1);
    }
  }
  const base = new Vector3(), end = new Vector3(), ridge = new Vector3();
  // Concentrate the free-standing blades at the ends and along the
  // silhouette. The shaded interior is mainly the woody branching structure.
  const count = Math.round(3.5 * exposure * exposure);
  const edge = new Vector3();
  spoke.copy(side);
  for (let i = 0; i < count; i++) {
    const t = .12 + .77 * (i + random()) / count;
    if (t < .52) base.copy(root).lerp(middle, t / .52);
    else base.copy(middle).lerp(tip, (t - .52) / .48);
    spoke.applyAxisAngle(axis, 2.4 + .29 * random());
    normal.crossVectors(axis, spoke);
    end.copy(base).addScaledVector(spoke, breadth * (.74 + .38 * random()) * (1 - t ** 5))
      .addScaledVector(axis, breadth * (.31 + .48 * random()));
    ridge.subVectors(end, base).cross(normal).normalize();
    c.copy(jade).lerp(frost, random() * .77).multiply(tint).multiplyScalar(.65 * exposure);
    const v = stock.vertex(base, ridge, c);
    base.lerp(end, .53);
    c.multiplyScalar(1.72);
    edge.copy(ridge).addScaledVector(normal, -.59).normalize();
    stock.vertex(p.copy(base).addScaledVector(normal, -.00088), edge, c);
    stock.vertex(p.copy(base).addScaledVector(ridge, .00052), ridge, c.multiplyScalar(1.27));
    edge.copy(ridge).addScaledVector(normal, .59).normalize();
    stock.vertex(p.copy(base).addScaledVector(normal, .00088), edge, c.multiplyScalar(.57));
    stock.vertex(end, ridge, c.multiplyScalar(1.51));
    stock.indices.push(v, v + 1, v + 2, v, v + 2, v + 3, v + 1, v + 4, v + 2, v + 2, v + 4, v + 3);
  }
}

// Interpolate on the actual piecewise-linear wood, not an idealised curve:
// even very fine shoots meet their parent when the whole bough comes away.
export function along(path, t) {
  const f = t * (path.length - 1), i = Math.min(path.length - 2, Math.floor(f));
  return path[i].clone().lerp(path[i + 1], f - i);
}

export function obstructed(a, b, spheres, clearance) {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z;
  const lengthSq = x * x + y * y + z * z;
  for (const {at, radius} of spheres) {
    const u = at.x - a.x, v = at.y - a.y, w = at.z - a.z;
    const t = Math.min(1, Math.max(0, (u * x + v * y + w * z) / lengthSq));
    if ((u - t * x) ** 2 + (v - t * y) ** 2 + (w - t * z) ** 2 < (radius + clearance) ** 2) return true;
  }
  return false;
}
