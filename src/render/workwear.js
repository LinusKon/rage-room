import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { smoothstep } = T.MathUtils;
const ridge = (x) => Math.exp(-x * x);
const height = [0, 0, 0.063, 0.041, 0.02, 0.001];

export function dress(material, finish) {
  material.vertexColors = true;
  material.metalness = 0;
  if (finish === 'Leather' || finish === 'Suede') {
    material.defines.WORK_HIDE = 1;
    material.color.setHex(finish === 'Leather' ? 0x523a32 : 0x46332d);
    material.roughness = finish === 'Leather' ? 0.475 : 0.59;
  } else if (finish === 'Welt' || finish === 'Thread') {
    material.color.setHex(finish === 'Welt' ? 0x341e19 : 0x90644d);
  } else if (finish === 'Sweatshirt' || finish === 'Rib') {
    material.defines.WORK_KNIT = 1;
    material.color.setHex(finish === 'Rib' ? 0x393839 : 0x4a4d50);
  }
}

// All tailoring is in bind space and done once. Keep the UVs and the scanned
// grain. The two sleeves share the baked cloth, not the pose or the skinning.
export function tailor({ geometry: g, bay }, finish) {
  const { position: p, uv } = g.attributes,
    colors = new Float32Array(3 * p.count);
  const finger = bay && finish === 'Leather',
    sleeve = finish === 'Sweatshirt' || finish === 'Rib';
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      v = 1,
      r = 1,
      b = 1;
    if (finger && uv) {
      // U is distance along the curved glove finger; V goes around it.
      const u = uv.getX(i),
        a = uv.getY(i) * 2 * Math.PI;
      const axis = u + 0.009 * Math.cos(a * 2 + bay) + 0.004 * Math.sin(5 * a + bay);
      const valley =
        ridge((axis - 0.315) / 0.013) + ridge((axis - 0.596) / 0.012) + 0.6 * ridge((axis - 0.648) / 0.009);
      const raised = ridge((axis - 0.344) / 0.024) + ridge((axis - 0.565) / 0.022);
      const tip = smoothstep(axis, 0.69, 0.733),
        side = Math.abs(Math.sin(a));
      // Reinforced wrap at the end, soft edge wear, compression in the webs.
      v = (1.13 + 0.18 * raised - 0.4 * valley - 0.23 * tip) * (1 - 0.37 * side ** 6);
      v *= 0.49 + 0.51 * smoothstep(u, 0.04, 0.31);
      // The middle fingers shade one another along the two flattened sides.
      if (bay > 1) {
        const underside = smoothstep(Math.abs(y - height[bay]), 0.005, 0.012);
        if (y < height[bay] ? bay < 5 : bay > 2) v *= 1 - 0.48 * underside;
      }
      v += 0.27 * ridge((axis - 0.718) / 0.009) + 0.12 * ridge((axis - 0.89) / 0.08);
      r += 0.11 * tip;
      b -= 0.11 * tip;
      if (bay > 1) {
        const center = height[bay];
        y = center + (y - center) * (1 - 0.06 * valley - 0.043 * tip + 0.052 * raised);
      }
    } else if (sleeve) {
      const a = Math.atan2(y, x);
      if (z > 0.043 && x * x + y * y > 0.03 ** 2) {
        // Oblique gathers on the compressed side, fading towards the outer
        // elbow. Light catches the lip while the bottom of the fold stays dark.
        const t = z + 0.014 * Math.sin(2 * a + z * 8) + 0.006 * Math.cos(3 * a - z * 25);
        const ease = smoothstep(z, 0.043, 0.076) * (1 - smoothstep(z, 0.24, 0.34));
        const folds =
          ridge((t - 0.079) / 0.009) + 0.75 * ridge((t - 0.131) / 0.011) + 0.81 * ridge((t - 0.208) / 0.012);
        const lips =
          ridge((t - 0.094) / 0.014) + 0.7 * ridge((t - 0.15) / 0.018) + ridge((t - 0.225) / 0.023);
        const d = ease * (0.0038 * lips - 0.0044 * folds + 0.002 * Math.sin(a * 4 + z * 39));
        x += d * Math.cos(a);
        y += d * Math.sin(a);
        v = (0.69 + 0.31 * smoothstep(z, 0.043, 0.078)) * (1 + ease * (0.17 * lips - 0.39 * folds));
      } else if (finish === 'Rib') {
        v = (0.87 + 0.18 * Math.cos(48 * a)) * (0.52 + 0.48 * smoothstep(z, 0.004, 0.023));
      }
    } else if (finish === 'Suede') {
      const web = smoothstep(-z, 0.038, 0.068) * (1 - smoothstep(x, 0.012, 0.039));
      const seam = y - 0.015 + 0.42 * z + 0.21 * x;
      v = (0.49 + 0.51 * smoothstep(-z, 0.004, 0.04)) * (1 - 0.57 * web);
      v *= 1 - 0.29 * ridge(seam / 0.003) + 0.19 * ridge((seam - 0.004) / 0.004);
    } else if (finish === 'Ink' && z > 0.006 && z < 0.012) {
      // Narrow binding where the glove meets the ribbed cuff.
      r = 0.88;
      v = 0.51;
      b = 0.77;
    }
    if (sleeve || finger) p.setXYZ(i, x, y, z);
    colors[i * 3] = v * r;
    colors[i * 3 + 1] = v;
    colors[i * 3 + 2] = v * b;
  }
  g.setAttribute('color', new T.BufferAttribute(colors, 3));
  if ((sleeve || finger) && g.index) g.computeVertexNormals();
}

// A power grip on an axe puts the thumb opposite the can's trigger grip.
// Loft both sides of the glove in the can's frame, in mm. Only the index
// moves relative to the cylinder; its pad and the valve share the same travel.
export function sprayGlove(leather) {
  const positions = [],
    pressed = [],
    tint = [],
    uv = [],
    indices = [];
  const axis = new T.Vector3(),
    side = new T.Vector3(),
    up = new T.Vector3(),
    p = new T.Vector3();
  const front = new T.Vector3(0, 0, 1),
    vertical = new T.Vector3(0, 1, 0);
  function panel(rings, guide, folds, dye, section = 0) {
    const index = section === 3;
    const path = new T.CatmullRomCurve3(rings.map(([x, y, z]) => new T.Vector3(x, y, z)));
    const steps = (rings.length - 1) * 8,
      sides = 36,
      length = path.getLength();
    for (let i = 0; i <= steps; i++) {
      const u = i / steps,
        t = u * (rings.length - 1),
        k = Math.min(rings.length - 2, Math.floor(t));
      const center = path.getPoint(u),
        a = rings[k],
        b = rings[k + 1];
      path.getTangent(u, axis);
      side.crossVectors(guide, axis).normalize();
      up.crossVectors(axis, side);
      const width = T.MathUtils.lerp(a[3], b[3], t - k),
        depth = T.MathUtils.lerp(a[4] ?? a[3], b[4] ?? b[3], t - k);
      for (let j = 0; j <= sides; j++) {
        const angle = (2 * Math.PI * j) / sides,
          c = Math.cos(angle),
          s = Math.sin(angle);
        const bend = t + 0.12 * c + 0.052 * Math.sin(3 * angle + 4 * t);
        let tuck = 0;
        for (const joint of folds)
          tuck += ridge((bend - joint) / 0.085) + 0.45 * ridge((bend - joint + 0.23) / 0.08);
        const seam = ridge((s - 0.58) / 0.115),
          lip = ridge((s - 0.73) / 0.11);
        const ease = smoothstep(width, 1, 9);
        const d = (0.52 * lip - 0.64 * seam - 1.08 * tuck) * ease;
        p.copy(center)
          .addScaledVector(side, c * (width + d))
          .addScaledVector(up, s * (depth + d));
        if (index && t > 4.4) p.y = Math.max(p.y, 84.5);
        const travel = index ? 3.2 * smoothstep(t, 0.7, 4.35) : 0;
        positions.push(p.x * 0.001, p.y * 0.001, p.z * 0.001);
        pressed.push(p.x * 0.001, (p.y - travel) * 0.001, p.z * 0.001);
        // Keep the panel number outside the unit interval so the shader
        // can run a seam around the thumb saddle, not around every digit.
        uv.push((length * u) / 64, 2 * section + j / sides);
        const occlusion =
          1 - 0.55 * (1 - smoothstep(Math.hypot(p.x, p.z), 27, 37)) * (1 - smoothstep(p.y, 46, 68));
        const v = dye * occlusion * (1 + ease * (0.12 * lip - 0.34 * tuck - 0.32 * seam));
        tint.push(v, v, v);
        if (i && j) {
          const end = positions.length / 3 - 1,
            start = end - sides - 1;
          indices.push(start - 1, start, end, end, end - 1, start - 1);
        }
      }
    }
  }
  // Heel, palm and thumb saddle. The heel disappears under the ribbed cuff.
  panel(
    [
      [62, -42, 35, 22, 16],
      [58, -30, 25, 30, 26],
      [53, -10, 13, 27, 34],
      [49, 12, 6, 22, 38],
      [46, 33, 4, 19, 35],
      [44, 46, 5, 17, 29],
      [43, 58, 8, 14, 22],
      [43, 69, 12, 1],
    ],
    front,
    [1.27, 1.65, 4.9],
    0.86,
    1,
  );
  panel(
    [
      [60, -29, 21, 13],
      [49, -17, 29, 23, 22],
      [36, -3, 34, 24, 20],
      [21, 9, 37, 19, 16],
      [6, 14, 39, 14, 14],
      [-7, 19, 38, 13, 12],
      [-16, 21, 34, 10],
      [-21, 21, 31, 0.7],
    ],
    front,
    [2.1, 3.45, 4.82, 5.2],
    1,
    2,
  );
  for (let i = 0; i < 3; i++) {
    const y = 31 - 23 * i,
      r = 11.65 - i * 0.95;
    panel(
      [
        [47, y - 4, -8, r + 4],
        [36, y, -26, r + 1],
        [15, y + 2, -38, r],
        [-9, y + 1, -39, r],
        [-29, y - 2, -26, r],
        [-36 + i * 2, y - 4, -10, r],
        [-35 + i * 2, y - 5, 0, r * 0.78],
        [-32 + i * 2, y - 5, 6, 0.5],
      ],
      vertical,
      [2.42, 4.1],
      0.78,
    );
  }
  // The knuckle sits behind the actuator. Extend the middle and distal
  // phalanges across it instead of hooking the fingertip over the far edge.
  panel(
    [
      [45, 42, 5, 17, 19],
      [45, 56, 12, 16, 17],
      [42, 67, 18, 14, 15],
      [34, 78, 19, 12.5, 13],
      [24, 87, 15, 12.6],
      [12, 93, 8, 11.5],
      [1, 95, 1, 11.3],
      [-7, 95, -5, 10.5],
      [-12, 95, -9, 8],
      [-16, 95, -11, 0.5],
    ],
    front,
    [1.85, 2.21, 4.02, 4.31, 5.5],
    1.03,
    3,
  );
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(tint, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.morphAttributes.position = [new T.Float32BufferAttribute(pressed, 3)];
  const hide = leather.clone();
  hide.defines = { ...leather.defines, TRIGGER_GLOVE: 1 };
  hide.onBeforeCompile = leather.onBeforeCompile;
  const mesh = new T.Mesh(g, hide);
  mesh.name = 'valve-pad';
  return mesh;
}

// A padded thenar panel joins the thumb to the heel of the palm. The narrow
// folded cuff overlaps both the glove and the articulated sleeve at full bend.
export function palmPanel(hide) {
  const parts = [];
  function pad(g, color, x, y, z, rx, ry, rz) {
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const p = g.attributes.position,
      c = new T.Color(color),
      tint = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) c.toArray(tint, 3 * i);
    g.setAttribute('color', new T.BufferAttribute(tint, 3));
    parts.push(g);
  }
  // Taper the thumb reinforcement into the palm instead of intersecting
  // the closed fingers with a uniformly coloured sphere.
  const palm = new T.SphereGeometry(1, 56, 36).scale(0.016, 0.029, 0.034);
  pad(palm, 0x563529, -0.009, 0.021, -0.025, 0.69, -0.22, 0.31);
  const { position: skin, color: dye } = palm.attributes;
  for (let i = 0; i < skin.count; i++) {
    const x = skin.getX(i),
      y = skin.getY(i),
      z = skin.getZ(i);
    const line = y - 0.016 + 0.59 * z + 0.005 * Math.sin(76 * z);
    const tuck = ridge(line / 0.002) + 0.53 * ridge((line - 0.005) / 0.0014);
    const curl = 0.0024 * tuck + 0.006 * smoothstep(-z, 0.032, 0.055);
    skin.setX(i, x + curl);
    const shade =
      (1 - 0.43 * tuck) *
      (0.52 + 0.48 * smoothstep(-z, 0.003, 0.019)) *
      (1 - 0.52 * smoothstep(-z, 0.029, 0.05));
    dye.setXYZ(i, dye.getX(i) * shade, dye.getY(i) * shade, dye.getZ(i) * shade);
  }
  palm.computeVertexNormals();
  pad(new T.SphereGeometry(1, 24, 16).scale(0.032, 0.032, 0.021), 0x493729, 0.002, 0.003, -0.002, 0, 0, 0);
  const cuff = (r, h) => new T.CylinderGeometry(r, r + 0.001, h, 48).rotateX(-Math.PI / 2).scale(1, 0.94, 1);
  pad(cuff(0.035, 0.019), 0x383c3e, 0.001, 0.002, 0, 0, 0, 0);
  for (const z of [-0.008, 0.008]) pad(cuff(0.0357, 0.0016), 0x222627, 0.001, 0.002, z, 0, 0, 0);
  // Stitched canvas pull loop and two short woven bars, not printed text.
  pad(new T.BoxGeometry(0.004, 0.019, 0.027), 0x272a2a, -0.033, 0.008, 0.002, 0, 0.15, -0.21);
  for (const z of [-0.004, 0.001])
    pad(new T.BoxGeometry(0.001, 0.012, 0.002), 0xcc883c, -0.0355, 0.008, z, 0, 0.15, -0.21);
  const geometry = mergeGeometries(parts);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    uv.setXY(i, (x + 0.14 * y + 0.61 * z) / 0.067, (0.08 * x - y + 0.85 * z) / 0.067);
  }
  const material = new T.MeshStandardMaterial({
    map: hide.map,
    normalMap: hide.normalMap,
    roughness: 0.74,
    vertexColors: true,
  });
  material.defines.WORK_HIDE = 1;
  material.normalScale.copy(hide.normalScale);
  material.onBeforeCompile = hide.onBeforeCompile;
  return new T.Mesh(geometry, material);
}
