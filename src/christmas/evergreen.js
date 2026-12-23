import {
  Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial,
  Quaternion, RepeatWrapping, SRGBColorSpace, Vector3
} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createRng} from '../util/rng.js';
import {crown, pipe, Stock} from './needles.js';
import {swatch} from './craft.js';

const tau = Math.PI * 2, up = new Vector3(0, 1, 0), center = new Vector3(-1.43, 0, 4.635);
const brass = new Color(0xe2aa56), gold = new Color(0xffda83), shaded = new Color(0x9d6436);
const cord = new Color(0x263d31), green = new Color(0x215345), white = new Color(0xffffff);
const finish = (roughness, metalness, extra) => new MeshStandardMaterial({vertexColors: true, roughness, metalness, ...extra});
const above = (p, y) => p.clone().addScaledVector(up, y);

function standAndTrunk(add, random, metal) {
  const base = new Stock();
  const heights = [0, .009, .016, .022, .031, .042, .059, .094, .097, .109, .113];
  pipe(base, heights.map(y => above(center, y)), [.168, .174, .173, .165, .161, .098, .082, .077, .081, .081, .077], 36,
    [green, green, green, brass, green, green, green, green, shaded, brass, gold]);
  for (let i = 0; i < 4; i++) {
    const a = i * tau / 4 + .34, v = new Vector3(Math.cos(a), 0, Math.sin(a));
    const bolt = above(center, .08).addScaledVector(v, .073);
    pipe(base, [bolt, bolt.clone().addScaledVector(v, .038)], .005, 7, brass);
    pipe(base, [above(bolt, -.017), above(bolt, .017)].map(p => p.addScaledVector(v, .038)), .0057, 7, gold);
  }
  add({key: 'fir-stand', type: 'stand', parent: 585, kind: 'metal', label: 'Cast iron tree stand',
    mass: 4.6, material: metal, geometry: base.geometry()});

  const bark = finish(.94, 0), cut = [.113, .74, 1.49, 2.14];
  const brown = new Color(0x4e3327), tan = new Color(0xa97b54);
  const ridges = Array.from({length: 32}, () => random());
  for (let part = 0; part < 3; part++) {
    const s = new Stock(), rings = 16;
    for (let j = 0; j <= rings; j++) {
      const y = cut[part] + (cut[part + 1] - cut[part]) * j / rings;
      const r = .049 - .0176 * y + .009 * Math.exp(-9 * (y - cut[0]));
      for (let k = 0; k < ridges.length; k++) {
        const a = tau * k / ridges.length + .09 * Math.sin(5 * y + k / 6);
        const n = new Vector3(Math.cos(a), 0, Math.sin(a));
        const relief = ridges[k] + .14 * Math.sin(y * 22 + k * 3);
        const p = above(center, y).addScaledVector(n, r * (.93 + .15 * relief));
        const slope = ridges[(k + 31) % 32] - ridges[(k + 1) % 32];
        const c = brown.clone().lerp(tan, .73 * relief + .21 * random());
        const v = s.vertex(p, n.applyAxisAngle(up, -.46 * slope), c, k / 32, y);
        if (j) {
          const next = k === 31 ? v - 31 : v + 1;
          s.quad(v - 32, v, next, next - 32);
        }
      }
    }
    for (const top of [false, true]) {
      const y = cut[part + Number(top)], first = top ? rings * 32 : 0;
      const v = s.vertex(above(center, y), new Vector3(0, top ? 1 : -1, 0), tan);
      for (let k = 0; k < 32; k++) {
        const a = first + k, b = first + (k + 1) % 32;
        s.indices.push(v, top ? b : a, top ? a : b);
      }
    }
    add({key: `fir-bark${part}`, type: 'trunk', parent: part ? `fir-bark${part - 1}` : 'fir-stand',
      kind: 'wood', label: 'Fir trunk', mass: [2.1, 1.28, .54][part], material: bark, geometry: s.geometry()});
  }
}

// Folded brass: convex ridges on the five rays, recessed valley folds, and
// a rolled ferrule over the leader. Facets have independent flat normals.
function topper(add, metal) {
  const s = new Stock(), at = above(center, 2.249);
  const forward = new Vector3(.79, 0, -.613).normalize();
  const right = new Vector3().crossVectors(up, forward);
  function facet(a, b, c, tint) {
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const v = s.vertex(a, n, tint, 0, 0);
    s.vertex(b, n, tint, 1, 0); s.vertex(c, n, tint, .5, 1);
    s.indices.push(v, v + 1, v + 2);
  }
  const rim = Array.from({length: 10}, (_, i) => {
    const a = tau * i / 10, r = i % 2 ? .061 : .14;
    return above(at, Math.cos(a) * r).addScaledVector(right, -Math.sin(a) * r);
  });
  for (const sign of [-1, 1]) {
    const peak = at.clone().addScaledVector(forward, .047 * sign);
    const fold = rim.map((p, i) => p.clone().lerp(at, i % 2 ? .08 : .12).addScaledVector(forward, sign * (i % 2 ? .006 : .014)));
    for (let i = 0; i < 10; i++) {
      const j = (i + sign + 10) % 10;
      facet(peak, fold[i], fold[j], i % 2 ? gold : brass);
      facet(fold[i], rim[i], rim[j], i % 2 ? brass : shaded);
      facet(fold[i], rim[j], fold[j], i % 2 ? brass : shaded);
    }
  }
  pipe(s, [2.107, 2.119, 2.125, 2.174, 2.186, 2.211].map(y => above(center, y)),
    [.017, .019, .015, .012, .023, .014], 14, [shaded, gold, brass, brass, gold, brass]);
  add({key: 'fir-star', type: 'star', parent: 'fir-bark2', kind: 'metal', label: 'Folded brass star',
    material: metal, geometry: s.geometry(), mass: .092});
}

function enamelMap(pixels, w, h) {
  const map = new DataTexture(pixels, w, h);
  map.wrapS = RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

// Mica suspended in the lacquer breaks up the reflection, not the shadow.
// A flake is a tiny polished facet (height R, roughness G, metalness B).
function mica() {
  const random = createRng(951), w = 512, h = 256, pixels = new Uint8Array(w * h * 4);
  for (let k = 0; k < pixels.length; k += 4) {
    const flake = random() < .092;
    pixels[k] = flake ? random() * 255 : 110 + random() * 36;
    pixels[k + 1] = flake ? 67 : 193 + random() * 62;
    pixels[k + 2] = flake ? 255 : 175 + random() * 43;
    pixels[k + 3] = 255;
  }
  const map = enamelMap(pixels, w, h);
  return {bumpMap: map, bumpScale: .0011, roughnessMap: map, metalnessMap: map};
}

// Hand-gilt stars interleaved with beaded scallops. Cylindrical height
// keeps the fillets level, including across the seams of the cut glass.
function gildedGlass(glitter) {
  const w = 768, h = 384, pixels = new Uint8Array(w * h * 4), random = createRng(478);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const u = i / w * 8, x = Math.abs(u - Math.round(u)), y = Math.abs(j / h - .5);
    const point = Math.sqrt(x / .3) + Math.sqrt(y / .119) < 1;
    const bead = ((x - .5) / .044) ** 2 + (y / .018) ** 2 < 1;
    const scallop = Math.abs(y - .168 - .045 * Math.cos(tau * x)) < .0038;
    const dots = ((x - .25) / .023) ** 2 + ((y - .1) / .009) ** 2 < 1;
    const gilt = point || bead || scallop || dots || Math.abs(y - .233) < .006 || Math.abs(y - .25) < .0028;
    const k = (j * w + i) * 4, gain = gilt ? .73 + .27 * random() : .97 + .03 * random();
    pixels[k] = gain * (gilt ? 255 : 178); pixels[k + 1] = gain * (gilt ? 214 : 17);
    pixels[k + 2] = gain * (gilt ? 131 : 42); pixels[k + 3] = 255;
  }
  const map = enamelMap(pixels, w, h);
  map.colorSpace = SRGBColorSpace;
  return finish(.21, .49, {map, ...glitter});
}

// Silk-frosted glass. Repeat one hand-painted six-armed flake with
// gold lozenges and two hairlines around the waist of the ornament.
function frostGlass(glitter){
  const map=swatch(192,384,(u,v)=>{
    const x=Math.abs(u-.5),y=Math.abs(v-.5)*2;
    const radius=Math.hypot(x,y),angle=Math.atan2(x,y);
    const sector=angle-Math.round(angle*6/tau)*tau/6;
    const arm=radius*Math.cos(sector),branch=radius*Math.abs(Math.sin(sector));
    const stem=arm<.356&&branch<.014;
    const fork=branch<.079&&(Math.abs(arm-branch-.222)<.016||Math.abs(arm-branch-.135)<.014);
    const gold=Math.abs(y-.444)<.011||Math.abs(y-.48)<.006||
      .5-x+Math.abs(y-.23)<.047||x+y<.045||x+Math.abs(y-.4)<.016;
    return [gold?0xe4a83b:stem||fork||Math.abs(y-.506)<.013?0xa41b36:0xfff5e6,1];
  });
  map.repeat.x=6;
  return finish(.376,.26,{map,...glitter});
}

// Each face of a warped, subdivided octahedron is one shard. Neighbouring
// faces evaluate identical directions along their common edge. The two thin
// skins meet at cut walls only; nothing solid spans the hollow sphere.
function glass(at, radius, random, tint, lampAxis) {
  const n = lampAxis ? 3 : 10, whole = new Stock(true), cuts = [];
  const spin = new Quaternion().setFromAxisAngle(new Vector3(.4, .83, .63).normalize(), random() * tau);
  const phase = random() * tau, depth = radius - .0014;
  const silver = tint.clone().lerp(new Color(0xf5e4b8), .42);
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const shard = new Stock(true), rows = [], edge = [[], [], []];
    for (let j = 0; j <= n; j++) {
      const row = [];
      for (let k = 0; k <= n - j; k++) {
        const d = new Vector3(x * j, y * k, z * (n - j - k)).normalize();
        const a = d.x, b = d.y, c = d.z;
        d.x += .058 * Math.sin(12 * b + 8 * c + phase);
        d.y += .052 * Math.sin(10 * c - 9 * a + phase);
        d.z += .048 * Math.cos(13 * a + 12 * b - phase);
        d.normalize().applyQuaternion(spin);
        const outer = at.clone().addScaledVector(d, radius), inner = at.clone().addScaledVector(d, depth);
        // Stretch the miniature window lamps along the socket, applying the
        // inverse transpose to their normals. Keep both skins concentric.
        if (lampAxis) {
          const stretch = .38 * d.dot(lampAxis);
          outer.addScaledVector(lampAxis, radius * stretch);
          inner.addScaledVector(lampAxis, depth * stretch);
          d.addScaledVector(lampAxis, -stretch / 1.38).normalize();
        }
        const p = {d, outer, inner, u: .5 + Math.atan2(d.z, d.x) / tau, v: .5 + d.y / 2};
        row.push(p);
        if (!j) edge[0].push(p);
        if (!k) edge[1].push(p);
        if (j + k === n) edge[2].push(p);
      }
      rows.push(row);
    }
    function triangle(a, b, c) {
      if (x * y * z < 0) [b, c] = [c, b];
      const seam = Math.max(a.u, b.u, c.u) - Math.min(a.u, b.u, c.u) > .5;
      for (const p of [a, b, c]) {
        const shift = seam && p.u < .5 ? 1 : 0;
        if (!p[shift]) {
          p[shift] = [whole.vertex(p.outer, p.d, tint, p.u + shift, p.v),
            shard.vertex(p.outer, p.d, tint, p.u + shift, p.v),
            shard.vertex(p.inner, p.d.clone().negate(), silver, p.u + shift, p.v, 0)];
        }
        const [w, outside] = p[shift];
        whole.indices.push(w); shard.indices.push(outside);
      }
      for (const p of [c, b, a]) shard.indices.push(p[seam && p.u < .5 ? 1 : 0][2]);
    }
    for (let j = 0; j < n; j++) for (let k = 0; k < n - j; k++) {
      triangle(rows[j][k], rows[j + 1][k], rows[j][k + 1]);
      if (j + k < n - 1) triangle(rows[j + 1][k], rows[j + 1][k + 1], rows[j][k + 1]);
    }
    for (const [i, side] of edge.entries()) {
      if ((i !== 1) === (x * y * z > 0)) side.reverse();
      for (let k = 0; k < n; k++) {
        const a = side[k], b = side[k + 1];
        const normal = a.inner.clone().sub(a.outer).cross(b.outer.clone().sub(a.outer)).normalize();
        const v = shard.vertex(a.outer, normal, silver, 0, 0, 0);
        shard.vertex(a.inner, normal, silver, 0, .01, 0);
        shard.vertex(b.inner, normal, silver, 1, .01, 0);
        shard.vertex(b.outer, normal, silver, 1, 0, 0);
        shard.quad(v, v + 1, v + 2, v + 3);
      }
    }
    cuts.push(shard.geometry());
  }
  return {geometry: whole.geometry(), cuts};
}

// Pressed foil crown with a scalloped skirt, narrow ribs and a curled lip.
// Both ends of the hanging wire disappear into the centre of the fitting.
function fitting(top, limb) {
  const cap = new Stock(), sides = 24;
  const profile = [[-.0028, .0122], [.001, .0117], [.0057, .0111], [.007, .0116], [.008, .0109], [.0091, .004]];
  const n = new Vector3(), p = new Vector3(), colors = [brass, brass, shaded, gold, brass, gold];
  for (let j = 0; j < profile.length; j++) {
    const [y, r] = profile[j];
    for (let k = 0; k < sides; k++) {
      const a = k * tau / sides, rib = k % 2 === 0 && j < 3;
      n.set(Math.cos(a), 0, Math.sin(a));
      p.copy(top).addScaledVector(n, r + (rib ? .0008 : 0));
      p.y += y - (rib && !j ? .0018 : 0);
      n.y = j > 3 ? (j === 4 ? 1 : 9) : .12;
      const v = cap.vertex(p, n.normalize(), rib ? gold : colors[j]);
      const next = k === sides - 1 ? v + 1 - sides : v + 1;
      if (j) cap.quad(v - sides, v, next, next - sides);
    }
  }
  const v = cap.vertex(above(top, .0096), up, brass);
  for (let k = 0; k < sides; k++) cap.indices.push(v, v - sides + (k + 1) % sides, v - sides + k);
  const loop = [], side = new Vector3(-Math.sin(limb.angle), 0, Math.cos(limb.angle));
  const height = limb.end.y - top.y;
  for (let j = 0; j <= 20; j++) {
    const a = tau * j / 20, t = .5 - .5 * Math.cos(a);
    loop.push(above(top, .008 + (height - .0057) * t).addScaledVector(side, (.0048 + .0027 * t) * Math.sin(a)));
  }
  pipe(cap, loop, .00085, 5, gold, false);
  return cap.geometry();
}

function baubles(add, ornaments, random, metal) {
  const glitter = mica();
  const ruby = finish(.086, .77), gilt = gildedGlass(glitter);
  const pearl = frostGlass(glitter), champagne = finish(.154, .92, glitter);
  const colors = [0xc61930, 0xf0bc6d, 0x9e1024, 0xffffff, 0xf6ead9, 0xe9b560, 0xb01020, 0xffffff];
  const finishes = [ruby, champagne, ruby, gilt, pearl, champagne, ruby, gilt];
  ornaments.forEach(({at, radius, limb}, i) => {
    const key = `fir-cap${i}`;
    add({key, type: 'cap', parent: limb.key, label: 'Gilt cap and loop', kind: 'metal',
      geometry: fitting(above(at, radius), limb), material: metal, mass: .005});
    const style = i % colors.length, material = finishes[style];
    const label = material === pearl ? 'Frosted bauble' : material === champagne ? 'Champagne bauble' :
      material === gilt ? 'Gilt star bauble' : 'Ruby bauble';
    add({key: `fir-ball${i}`, type: 'bauble', parent: key, label, kind: 'glass', material, mass: .022,
      ...glass(at, radius, random, new Color(colors[style]))});
  });
}

function lights(add, rows, ornaments, random, metal) {
  const flex = finish(.56, .19);
  const filament = finish(.22, .09, {emissive: 0xffc377, emissiveIntensity: 2.53});
  function string(key, parent, path, positions, window) {
    const wire = new Stock(), lamps = [], glow = [];
    pipe(wire, path, window ? .0025 : .0019, 5, cord);
    for (const {p, direction} of positions) {
      const scale = window ? 1.18 : .93 + .19 * random();
      const along = d => p.clone().addScaledVector(direction, d * scale);
      pipe(wire, [p, along(.004), along(.012), along(.014), along(.016)],
        [.0037, .0054, .0059, .0067, .0062], 7, [cord, cord, cord, shaded, brass]);
      const at = along(.027);
      glow.push({at: at.toArray(), color: 0xffbc63, size: .127 * scale});
      if (window) lamps.push(glass(at, .0097 * scale, random, white, direction));
      else {
        const lamp = new Stock();
        pipe(lamp, [.015, .019, .025, .031, .036, .038].map(along),
          [.0046, .0063, .0072, .0064, .004, .0012].map(r => r * scale), 12, white);
        lamps.push(lamp.geometry());
      }
    }
    add({key, type: 'wire', parent, label: window ? 'Window light cord' : 'Tree light cord',
      material: flex, geometry: wire.geometry(), kind: 'plastic', mass: .046});
    if (window) {
      lamps.forEach((lamp, i) => add({key: `${key}-lamp${i}`, type: 'bulb', parent: key, label: 'Window fairy light',
        kind: 'glass', material: filament, ...lamp, lights: [glow[i]], mass: .007}));
    } else {
      // A tug releases the tree lamps individually from their sockets. Divide
      // long strings evenly to avoid a lone lamp at the end of a batch.
      const size = Math.ceil(lamps.length / Math.ceil(lamps.length / 9));
      for (let i = 0; i < lamps.length; i += size) {
        const cuts = lamps.slice(i, i + size);
        add({key: `${key}-lamps${i}`, type: 'bulb', parent: key, label: 'Fir fairy lights', kind: 'glass',
          material: filament, geometry: mergeGeometries(cuts), cuts, lights: glow.slice(i, i + size), mass: .007 * cuts.length});
      }
    }
  }

  // Each drape rests on the leader at both ends. Subdivide the clear span
  // by length so the lights get closer together towards the narrow crown.
  let length = 0;
  for (const row of [0, 2, 4, 6, 8, 10, 12]) {
    const limbs = rows[row];
    for (let first = 0; first < limbs.length; first += 4) {
      const path = [], positions = [];
      for (let j = first; j < Math.min(first + 4, limbs.length); j++) {
        const a = limbs[j], b = limbs[(j + 1) % limbs.length];
        const n = Math.max(2, Math.ceil(a.end.distanceTo(b.end) / .074));
        const fall = .019 + .072 * random(), swing = .011 + .029 * random();
        // Subdivide between the sockets too. Let the flex sag smoothly
        // between actual anchors instead of bending only at each light.
        for (let i = 0; i < 2 * n; i++) {
          const t = i / (2 * n), p = a.end.clone().lerp(b.end, t);
          const direction = p.clone().sub(center).setY(0).normalize();
          p.addScaledVector(direction, swing * Math.sin(Math.PI * t));
          p.y -= fall * 4 * t * (1 - t);
          // Lift the wire over nearby glass. The very ends remain seated on
          // the real branch tips; leave the occasional tight socket empty.
          if (i) for (const {at, radius} of ornaments) {
            const gap = radius + .014;
            if (at.distanceToSquared(p) < gap * gap) p.sub(at).setLength(gap).add(at);
          }
          path.push(p);
          if (i % 4 === 2 || (n === 3 && i === 4)) {
            direction.y = -.72 + random() * 1.48;
            const bulb = p.clone().addScaledVector(direction.normalize(), .026);
            if (ornaments.every(o => o.at.distanceToSquared(bulb) > (o.radius + .022) ** 2)) positions.push({p, direction});
          }
        }
      }
      path.push((limbs[first + 4] ?? limbs[0]).end);
      string(`fir-flex${length++}`, limbs[first].key, path, positions, false);
    }
  }

  // The central hook reaches up onto the header, the two ends into the
  // adjacent wall. Split at the low points so either side can fall away.
  const pins = [1.72, 2.876, 4.12].map((z, i) => {
    const plate = new Stock(), hook = new Vector3(-2.119, 2.458, z);
    const foot = new Vector3(-2.202, i === 1 ? 2.536 : hook.y, z);
    const step = foot.clone().setX(-2.137);
    pipe(plate, [foot, foot.clone().setX(-2.19)], .016, 10, brass);
    const bend = [foot, step];
    if (i === 1) bend.push(step.clone().setY(hook.y + .018));
    bend.push(hook, above(hook.clone().setX(-2.109), .014));
    pipe(plate, bend, .0039, 7, gold);
    add({key: `garland-pin${i}`, type: 'anchor', kind: 'metal', parent: [9503, 9523, 9511][i],
      label: 'Brass window hook', material: metal, geometry: plate.geometry(), mass: .029});
    return hook;
  });
  for (let i = 0; i < 4; i++) {
    const start = Math.floor(i / 2), path = [], positions = [];
    for (let j = 0; j <= 14; j++) {
      const t = (j + (i % 2) * 14) / 28;
      const p = pins[start].clone().lerp(pins[start + 1], t);
      p.y -= 4 * t * (1 - t) * (start ? .326 : .343);
      p.x += .013 * Math.sin(Math.PI * t);
      path.push(p);
      if (j % 2) positions.push({p, direction: new Vector3(.24 + .57 * random(), -1, random() - .5).normalize()});
    }
    string(`garland${i}`, `garland-pin${start + i % 2}`, path, positions, true);
  }
}

export function evergreen(add) {
  let state = 141219;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  const metal = finish(.29, .68);
  standAndTrunk(add, random, metal);
  // Keep the original hanging points, independent of detail on the bark,
  // sprays and glass. The flex has its own drape and socket sequence.
  state = 1720257611;
  const {rows, ornaments} = crown(add, center, random);
  baubles(add, ornaments, createRng(1959), metal);
  topper(add, metal);
  lights(add, rows, ornaments, createRng(62141), metal);
}
