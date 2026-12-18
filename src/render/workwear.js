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
    if (finish === 'Leather') material.defines.FINGER_HIDE = 1;
    material.color.setHex(finish === 'Leather' ? 0x694c3d : 0x564136);
    material.roughness = finish === 'Leather' ? 0.55 : 0.67;
  } else if (finish === 'Welt' || finish === 'Thread') {
    material.color.setHex(finish === 'Welt' ? 0x40281e : 0xb48860);
  } else if (finish === 'Sweatshirt' || finish === 'Rib') {
    material.defines.WORK_KNIT = 1;
    material.color.setHex(finish === 'Rib' ? 0x474747 : 0x52565a);
  }
}

// All tailoring is in bind space and done once. Keep the UVs and the scanned
// grain. The two sleeves share the baked cloth, not the pose or the skinning.
export function tailor({ geometry: g, bay }, finish) {
  const { position: p, uv, normal } = g.attributes,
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
      const axis = u + 0.014 * Math.cos(a * 2 + bay) + 0.005 * Math.sin(5 * a + bay) + 0.004 * (bay - 3);
      const valley =
        ridge((axis - 0.315) / 0.013) + ridge((axis - 0.596) / 0.012) + 0.6 * ridge((axis - 0.648) / 0.009);
      const raised = ridge((axis - 0.344) / 0.026) + ridge((axis - 0.565) / 0.028);
      const tip = smoothstep(axis, 0.69, 0.733),
        side = Math.abs(Math.sin(a));
      // Box the knuckles and round the padded end into a flatter contact
      // face. The inside of a flexion fold gathers more than the outside.
      const inside = 0.5 + (bay === 1 ? 0.5 : -0.5) * Math.cos(a);
      const pad = ridge((u - 0.805) / 0.092),
        ease = smoothstep(u, 0.08, 0.22);
      const relief =
        ease *
        (0.0013 * raised -
          (0.00072 + 0.00064 * inside) * valley +
          0.00084 * Math.sin(2 * a) ** 2 +
          0.0017 * pad * (1 - inside) -
          0.00075 * inside ** 5);
      x += normal.getX(i) * relief;
      y += normal.getY(i) * relief;
      z += normal.getZ(i) * relief;
      v = (1.07 + 0.16 * raised - 0.42 * valley - 0.1 * tip) * (1 - 0.29 * side ** 6);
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
        y = center + (y - center) * (1 + 0.047 * pad - 0.064 * valley + 0.043 * raised);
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
        const hem = z + 0.0018 * Math.sin(3 * a) - 0.032;
        const roll = ridge(hem / 0.0046),
          crease = ridge((hem + 0.005) / 0.0026);
        const fullness = 1 + 0.068 * roll - 0.045 * crease + 0.014 * Math.sin(7 * a + 90 * z);
        x *= fullness;
        y *= fullness;
        v = (0.96 + 0.16 * roll - 0.42 * crease) * (0.52 + 0.48 * smoothstep(z, 0.004, 0.023));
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
// Loft the glove in physical mm. The valve moves vertically under the index;
// the three lower pads and opposing thumb roll onto the cylindrical wall.
export function sprayGlove(leather) {
  const positions = [],
    pressed = [],
    loose = [],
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
        const d = (0.57 * lip - 0.62 * seam - 1.14 * tuck + 1.15 * (2 * c * s) ** 2) * ease;
        p.copy(center)
          .addScaledVector(side, c * (width + d))
          .addScaledVector(up, s * (depth + d));
        const radius = Math.hypot(p.x, p.z);
        let dx = 0,
          dy = 0,
          dz = 0,
          open = 0;
        if (index) {
          // Only flatten the underside that bears on the 19.4 mm button.
          // Ease out into the fingertip, leaving the forward orifice clear.
          const contact = 1 - smoothstep(radius, 9.7, 17);
          p.y += Math.max(0, 84.5 - p.y) * contact;
          const bend = smoothstep(t, 0.55, 4.65);
          dy = -3.2 * bend - 0.85 * bend * smoothstep(p.y, 86, 99);
          dx = 0.5 * bend * (1 - contact) * c;
        } else {
          // Shape a shallow cylindrical contact patch instead of burying
          // the inner half of each pad in the steel. The shoulder tapers.
          const wall = 28.6 - 10 * smoothstep(p.y, 46, 60) - 6 * smoothstep(p.y, 60, 68);
          const bear = smoothstep(u, 0.06, 0.48);
          const fit = Math.max(1, (wall - 0.2) / radius);
          p.x *= fit;
          p.z *= fit;
          const press = bear * (0.008 + 0.026 * smoothstep(radius, wall, wall + 11));
          dx = -press * p.x;
          dz = -press * p.z;
          dy = bear * (section === 2 ? -1.7 : section === 1 ? 0 : 0.72 * s);
          open = bear * (section === 1 ? 0.025 : section === 2 ? 0.2 : 0.16);
        }
        positions.push(p.x * 0.001, p.y * 0.001, p.z * 0.001);
        pressed.push(dx * 0.001, dy * 0.001, dz * 0.001);
        loose.push(open * p.x * 0.001, 0, open * p.z * 0.001);
        // Keep the panel number outside the unit interval so the shader
        // can run a seam around the thumb saddle, not around every digit.
        uv.push((length * u) / 64, 2 * section + j / sides);
        const occlusion = 1 - 0.57 * (1 - smoothstep(radius, 28, 39)) * (1 - smoothstep(p.y, 46, 68));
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
      [61, -43, 29, 22, 20],
      [57, -29, 24, 30, 28],
      [51, -10, 11, 27, 35],
      [48, 13, 4, 24, 39],
      [44, 33, 2, 21, 38],
      [41, 47, 3, 20, 33],
      [38, 57, 6, 17, 25],
      [35, 65, 10, 14, 17],
      [32, 71, 13, 1],
    ],
    front,
    [1.27, 1.65, 4.9, 5.2],
    0.89,
    1,
  );
  panel(
    [
      [57, -25, 22, 14],
      [48, -10, 28, 23, 22],
      [36, 6, 32, 23, 20],
      [23, 18, 36, 18, 16],
      [9, 26, 39, 14.5, 14],
      [-5, 30, 39, 13, 13],
      [-16, 31, 35, 11, 12],
      [-22, 30, 31, 8],
      [-26, 29, 28, 0.7],
    ],
    front,
    [2.1, 3.45, 4.86, 5.2],
    1,
    2,
  );
  for (let i = 0; i < 3; i++) {
    const y = 38 - i * 21.5,
      r = 11.7 - i * 0.94;
    // The middle finger reaches farthest around; the pinky ends on the
    // flank. Splay them at the knuckles but converge towards the thumb.
    panel(
      [
        [47, y - 6, -8, r + 4],
        [35, y, -26, r + 1],
        [15, y + 2, -38, r],
        [-9, y + 1, -39, r],
        [-30, y - 3, -27, r],
        [-39 + i, y - 5, -8, r],
        [-38 + i, y - 5 + 2 * i, 6 - 5 * i, r * 0.99],
        [-33 - i, y - 6 + 2 * i, 17 - 6 * i, r * 0.82],
        [-28 - 2 * i, y - 7 + 2 * i, 23 - 6 * i, 0.6],
      ],
      vertical,
      [2.2 + 0.12 * i, 4.3, 5.91],
      0.94,
    );
  }
  // Broad MCP at the shoulder, a short oblique rise, then the distal
  // phalanx lying across the actuator. Keep the nail-side crown low.
  panel(
    [
      [44, 39, 2, 16, 19],
      [40, 53, 10, 18, 19],
      [32, 65, 18, 16, 16],
      [25, 76, 21, 14, 14],
      [18, 85, 18, 13, 13],
      [12, 90, 12, 11.8, 12.5],
      [5, 93, 5, 11.3, 11.9],
      [-2, 94, 0, 10.8, 11.4],
      [-7, 94, -4, 8.8, 9.4],
      [-10, 93, -6, 5],
      [-11, 92, -7, 0.5],
    ],
    front,
    [1.78, 2.16, 3.82, 4.14, 6.19],
    1.06,
    3,
  );
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(tint, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.morphTargetsRelative = true;
  g.morphAttributes.position = [
    new T.Float32BufferAttribute(pressed, 3),
    new T.Float32BufferAttribute(loose, 3),
  ];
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
  // A curved leather binding rolls over the gathered knit, with a short
  // webbing pull on the inside of the wrist. Bake both into the palm draw.
  const profile = [
    [33, -11],
    [37, -10],
    [38, -8],
    [38, -6],
    [37.6, -5],
    [38.5, 6],
    [39.7, 7],
    [40, 9],
    [39, 11],
    [37, 12],
    [34, 10],
    [33, -11],
  ];
  const cuff = new T.LatheGeometry(
    profile.map(([r, z]) => new T.Vector2(r * 0.001, z * 0.001)),
    56,
  );
  cuff.rotateX(Math.PI / 2).scale(1, 0.94, 1);
  pad(cuff, 0x544439, 0.001, 0.002, 0, 0, -0.09, 0);
  for (const z of [-0.006, 0.0075]) {
    const rim = new T.TorusGeometry(z < 0 ? 0.038 : 0.0395, 0.00087, 6, 56).scale(1, 0.94, 1);
    pad(rim, 0x2b211b, 0.001 - 0.09 * z, 0.002, z, 0, -0.09, 0);
  }
  pad(new T.BoxGeometry(0.005, 0.02, 0.03), 0x333537, -0.037, 0.008, 0.002, 0, 0.12, -0.21);
  for (const z of [-0.005, 0.001])
    pad(new T.BoxGeometry(0.001, 0.013, 0.0025), 0xd89a4a, -0.04, 0.008, z, 0, 0.12, -0.21);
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
