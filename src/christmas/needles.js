import {
  BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute,
  LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, SRGBColorSpace, Vector3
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

// Vary the reach of individual forks before growing their needles, rather
// than shearing the whole skirt to a flat floor or a cylindrical silhouette.
function roomForTip(tip, center, clearance) {
  const z = tip.z - center.z, x = tip.x - center.x;
  const max = (z > 0 && x < -.06 ? .605 : .651) - clearance;
  const radius = Math.hypot(x, z);
  if (radius > max) {
    tip.x = center.x + x * max / radius;
    tip.z = center.z + z * max / radius;
  }
  tip.y = Math.max(tip.y, .334 + clearance);
}

function dress(stock, limb, spheres, random) {
  const {base, end, angle, level} = limb, length = base.distanceTo(end);
  const sideways = new Vector3(-Math.sin(angle), 0, Math.cos(angle));
  const bend = length * (random() - .5) * .21;
  const bow = length * (.062 + random() * .105), size = .004 + length * .011;
  const path = [base];
  for (let i = 1; i < 7; i++) {
    const t = i / 7, p = base.clone().lerp(end, t).addScaledVector(sideways, Math.sin(t * Math.PI) * bend);
    p.y += bow * (.52 * Math.sin(t * tau) - .41 * Math.sin(t * Math.PI));
    // A leader carrying an ornament must reach its hook. Route it around
    // the shoulder of any glass hanging below the next higher branch.
    for (const {at, radius} of spheres) {
      const gap = radius + .021;
      if (p.distanceToSquared(at) < gap * gap) p.sub(at).setLength(gap).add(at);
    }
    path.push(p);
  }
  path.push(end);
  pipe(stock, path, [size, size * .92, size * .83, size * .69, size * .55, .0039, .0029, .002], 6,
    [heart, heart, heart, twig, twig, twig, twig, bud]);
  const tint = new Color().setRGB(.76 + .36 * random(), .88 + .21 * random(), .87 + .46 * random());
  function shoot(root, bearing, span, fall, exposure) {
    const tip = root.clone();
    tip.x += Math.cos(bearing) * span;
    tip.z += Math.sin(bearing) * span;
    tip.y += fall;
    const breadth = .018 + .009 * random();
    roomForTip(tip, base, breadth);
    if (root.distanceToSquared(tip) < .0016 || obstructed(root, tip, spheres, breadth + .011)) return;
    spray(stock, random, root, tip, breadth, tint, exposure);
  }
  // Mature branches have a bare section near the trunk, then a fan of
  // alternating drooping sub-branches. A year's new shoots turn up at the
  // end of each fan; a few short upright leaders emerge between the tiers.
  const forks = 2 + Math.round(length * 17), age = 1 - level;
  const drape = .08 + .47 * age + .28 * random();
  for (let i = 0; i < forks; i++) {
    const t = .18 + .68 * (i + random() * .69) / forks;
    const sign = i % 2 ? -1 : 1, upright = i % 6 === 4;
    const a = angle + sign * (.63 + .61 * random());
    const span = Math.min(length * (.92 - .67 * t), .112 + .106 * random()) * (upright ? .48 : 1);
    const start = along(path, t), tip = start.clone();
    tip.x += Math.cos(a) * span;
    tip.z += Math.sin(a) * span;
    tip.y += upright ? .06 + .034 * random() : span * (.27 * level - drape * random());
    roomForTip(tip, base, .034);
    const joint = start.clone().lerp(tip, .5);
    joint.y -= span * (.045 + .092 * random());
    if (obstructed(start, joint, spheres, .006) || obstructed(joint, tip, spheres, .004)) continue;
    const fork = [start, joint, tip];
    pipe(stock, fork, [.0022 + span * .008, .0019, .00095], 4, [heart, twig, twig], false);
    const count = span > .135 ? 4 : span > .085 ? 3 : 2;
    for (let j = 0; j < count; j++) {
      const k = .19 + .68 * (j + .44 * random()) / count;
      const bearing = a + (j % 2 ? sign : -sign) * (.42 + random() * .54);
      const reach = .045 + .064 * random();
      const fall = upright ? .034 + .04 * random() : reach * (.44 * level - drape * (.32 + .84 * random()));
      shoot(along(fork, k), bearing, reach, fall, .43 + .58 * t + .19 * random());
    }
    shoot(joint, a, span * .61, tip.y - joint.y + .012 + .017 * random(), .65 + .54 * t);
  }
  const leaders = 2 + Math.floor(3 * random());
  for (let i = 0; i < leaders; i++) {
    const t = .29 + .62 * (i + .55 * random()) / leaders;
    shoot(along(path, t), angle + (random() - .5) * 1.48, .043 + .06 * random(),
      .037 + .051 * level + .036 * random(), .48 + .74 * t);
  }
  // The cap loops and flex sit on the woody end, just behind the last bud.
  shoot(end, angle, .034 + .049 * random(), .019 + .05 * level + .028 * random(), 1.22);
}

export function crown(add, center, random) {
  const foliage = new MeshStandardMaterial({map: needleAtlas(), alphaTest: .37,
    vertexColors: true, side: DoubleSide, roughness: .68});
  const rows = [], ornaments = [], sectors = new Map(), growth = createRng(231219);
  // Keep the hanging points independent of the needle and twig seeds. The
  // decorated whorls support the flex; in between, some limbs are stunted,
  // others reach toward the window or pull down under the weight of glass.
  const layout = [
    [10, .55, -.18, [0, 2, 5, 8]], [10, .56, .41, [0, 2, 8]],
    [9, .536, -.05, [0, 1, 3, 6]], [9, .514, .29, [1, 5, 7]],
    [9, .47, -.32, [0, 1, 3, 7]], [8, .452, .04, [0, 2, 7]],
    [8, .412, -.28, [0, 2, 4, 6]], [8, .363, .48, [0, 2, 6]],
    [7, .34, .02, [0, 1, 5]], [7, .304, .63, [1, 5]],
    [6, .254, -.45, [0, 1, 3]], [5, .211, .2, [1, 4]],
    [5, .16, .08, [0]], [4, .112, .62, []]
  ];
  for (const [row, [n, reach, phase, hooks]] of layout.entries()) {
    const level = row / (layout.length - 1), limbs = [];
    for (let i = 0; i < n; i++) {
      const angle = phase + (i + .26 * (random() - .5)) * tau / n;
      const ball = hooks.includes(i);
      const length = Math.min(.59, reach * (.81 + .19 * random()) + (ball ? .049 : 0));
      const base = center.clone();
      base.y = .557 + .111 * row + .037 * (random() - .5);
      const end = base.clone().addScaledVector(new Vector3(Math.cos(angle), 0, Math.sin(angle)), length);
      end.y += -.068 + .154 * level + .068 * (random() - .5);
      const key = `fir-${row}-${Math.floor(i / 3)}`;
      if (!sectors.has(key)) sectors.set(key, []);
      const section = sectors.get(key);
      const limb = {base: section[0]?.base ?? base, end, angle, level, key};
      section.push(limb);
      limbs.push(limb);
      if (ball) {
        const radius = (.042 + .014 * random()) * (1 - .27 * level);
        const at = end.clone();
        at.y = Math.max(.329 + radius, end.y - radius - .035 - .041 * random());
        ornaments.push({at, radius, limb});
      } else if (row % 2) {
        end.lerp(base, .04 + .36 * growth());
        end.y += .092 * (growth() - .52);
      }
    }
    rows.push(limbs);
  }
  for (const [key, section] of sectors) {
    const s = new Stock(), height = section[0].base.y;
    const nearby = ornaments.filter(o => Math.abs(o.at.y - height) < .39);
    for (const limb of section) {
      if (!nearby.some(o => o.limb === limb)) {
        while (obstructed(limb.base, limb.end, nearby, .015)) limb.end.lerp(limb.base, .09);
      }
      dress(s, limb, nearby, growth);
    }
    add({key, type: 'bough', kind: 'wood', parent: height < .74 ? 'fir-bark0' : height < 1.49 ? 'fir-bark1' : 'fir-bark2',
      label: 'Fir bough', geometry: s.geometry(), material: foliage, mass: .17 * section.length * (1.3 - section[0].level)});
  }
  return {rows, ornaments};
}
