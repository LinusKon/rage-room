import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Sculpt in millimetres around the centre of the closed glove. Positive Y is
// up the grip, -Z away from the palm. The common socket is in wrist space.
const socket = new T.Vector3(-0.006, 0.032, -0.081);
const graphite = 0x303238,
  rubber = 0x222327,
  iron = 0x737984,
  steel = 0xc6c8ca,
  chrome = 0xffffff;
const ivory = 0xf3e9ce,
  ochre = 0xffad32,
  teal = 0x168687,
  red = 0xff3925;
const halfPi = Math.PI / 2;

// One draw per native finish per rigid part, irrespective of the number of
// vents, fasteners, etc. Reuse the apartment's scratched metal and hide maps.
function batch(parent, finishes) {
  const parts = new Map();
  function add(kind, tint, g, x = 0, y = 0, z = 0) {
    const c = new T.Color(tint),
      n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; ++i) c.toArray(colors, i * 3);
    g.setAttribute('color', new T.BufferAttribute(colors, 3));
    if (!parts.has(kind)) parts.set(kind, []);
    parts.get(kind).push(g.translate(x, y, z));
  }
  function box(kind, tint, x, y, z, w, h, d, fillet = 0, tilt = 0) {
    const g = fillet ? new RoundedBoxGeometry(w, h, d, 1, fillet) : new T.BoxGeometry(w, h, d);
    if (tilt) g.rotateX(tilt);
    add(kind, tint, g, x, y, z);
  }
  function round(kind, tint, x, y, z, radius, height, axis = 'y', sides = 24, top = radius) {
    const g = new T.CylinderGeometry(top, radius, height, sides);
    if (axis === 'z') g.rotateX(-halfPi);
    if (axis === 'x') g.rotateZ(-halfPi);
    add(kind, tint, g, x, y, z);
  }
  function screw(x, y, z, r = 4) {
    round('Grip', rubber, x, y, z, r + 1, 2, 'x', 16);
    round('Alloy', steel, x - 1, y, z, r, 2, 'x', 12);
    round('Dull', graphite, x - 2, y, z, r * 0.56, 1, 'x', 6);
  }
  function flush() {
    for (const [kind, geos] of parts) {
      parent.add(
        new T.Mesh(
          geos.length === 1 ? geos[0] : mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g))),
          finishes(kind),
        ),
      );
    }
    parts.clear();
  }
  return { add, box, round, screw, flush };
}

function lathe(profile, sides = 32) {
  return new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    sides,
  );
}

function mallet({ add, round, box, screw }) {
  add(
    'Ash',
    chrome,
    lathe([
      [0, -117],
      [18, -117],
      [20, -113],
      [20, -106],
      [16, -94],
      [16, 72],
      [14, 123],
      [14, 218],
      [18, 250],
      [18, 319],
      [16, 322],
      [0, 322],
    ]).scale(1, 1, 1.24),
  );
  for (const [y, h] of [
    [-102, 10],
    [-58, 73],
    [202, 6],
    [233, 47],
  ])
    add('Oxide', chrome, new T.CylinderGeometry(18, 18, h, 24).scale(1, 1, 1.23), 0, y, 0);
  for (let i = 0; i < 7; ++i) round('Grip', graphite, 0, -93 + i * 11, 0, 19, 2);
  box('Grip', graphite, 0, 249, 0, 43, 36, 54, 6);
  for (let i = 0; i < 4; ++i) box('Dull', iron, 0, 237 + 7 * i, 0, 45, 4, 57, 2);
  // Forged waist with two flared, octagonal striking faces.
  box('Dull', iron, 0, 289, 0, 76, 69, 126, 10);
  for (const sign of [-1, 1]) {
    const face = (color, z, r1, r2, h) =>
      add(
        'Alloy',
        color,
        new T.CylinderGeometry(r2, r1, h, 8).rotateY(Math.PI / 8).rotateX(sign * halfPi),
        0,
        289,
        z * sign,
      );
    face(iron, 61, 34, 42, 24);
    face(steel, 81, 42, 42, 16);
    face(chrome, 92, 42, 37, 6);
  }
  box('Oxide', chrome, 0, 289, 0, 79, 72, 66, 9);
  box('Dull', iron, 0, 325, 0, 41, 6, 52, 3);
  box('Ash', chrome, 0, 328, 0, 32, 4, 43, 2);
  box('Alloy', steel, 0, 330, 0, 4, 2, 35);
  box('Grip', graphite, -39.5, 289, 0, 1, 31, 44);
  for (let i = -1; i <= 1; ++i) box('Grip', ivory, -40.2, 289, 10 * i, 1, 18, 5, 0, -0.29);
  screw(-38, 290, 46);
  screw(-38, 290, -46);
  return { point: [0, 289, -95] };
}

// Swept octagonal stock. Each station supplies the centre, half-width and
// the signed side vector: the hook thins and flares as it turns back on itself.
function forging(rows) {
  const g = new T.BufferGeometry(),
    pos = [],
    uv = [],
    indices = [];
  for (const [i, [x, y, z, w, dy, dz]] of rows.entries()) {
    for (let j = 0; j <= 8; ++j) {
      const angle = ((j + 0.5) * Math.PI) / 4,
        v = Math.sin(angle);
      pos.push(x + w * Math.cos(angle), y + dy * v, z + dz * v);
      uv.push(j / 8, i * 0.22);
      const k = 9 * i + j;
      if (i && j) indices.push(k - 10, k - 1, k, k - 10, k, k - 9);
    }
  }
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

function pry({ add, round }) {
  add(
    'Oxide',
    chrome,
    forging([
      [0, -145, 8, 12, 2, 10],
      [0, -112, 0, 12, 0, 12],
      [0, 214, 0, 12, 0, 12],
      [0, 232, -3, 12, 5, 11],
      [0, 250, -16, 12, 10, 7],
      [0, 259, -34, 12, 12, 2],
      [0, 259, -51, 13, 11, -2],
      [0, 251, -68, 14, 9, -6],
      [0, 236, -82, 16, 6, -6],
    ]),
  );
  for (const s of [-1, 1])
    add(
      'Alloy',
      steel,
      forging([
        [s * 7, 238, -80, 9, 7, -6],
        [s * 9, 223, -92, 8, 4, -5],
        [s * 11, 201, -105, 7, 1, -1],
        [s * 11, 200, -106, 7, 0, 0],
      ]),
    );
  add(
    'Alloy',
    steel,
    forging([
      [0, -201, 34, 19, 0, 0],
      [0, -200, 33, 19, 1, 1],
      [0, -165, 14, 15, 4, 7],
      [0, -144, 8, 12, 2, 10],
    ]),
  );
  round('Grip', rubber, 0, 0, 0, 16, 175, 'y', 12);
  for (const y of [-85, -78, 76, 85]) round('Grip', ochre, 0, y, 0, 17, 4);
  for (let i = -6; i <= 6; ++i) round('Grip', graphite, 0, 11 * i, 0, 16.6, 6, 'y', 12);
  return { point: [0, 200, -106] };
}

function powerGrip({ box }, color) {
  box('Grip', color, 0, -3, 0, 34, 130, 42, 10, 0.09);
  box('Grip', graphite, 0, -1, 6, 36, 106, 36, 9, 0.09);
  box('Grip', rubber, 0, 33, -23, 22, 23, 14, 4);
  box('Grip', color, 0, -57, -10, 62, 21, 84, 6);
  box('Grip', rubber, 0, -82, -17, 69, 42, 103, 6);
  box('Grip', graphite, 0, -97, -17, 71, 18, 106, 5);
  box('Grip', color, 0, -74, -69, 41, 13, 8, 2);
  for (let i = 0; i < 5; ++i) box('Grip', iron, -34.6, -77, -8 + 6 * i, 2, 14, 3, 0, -0.29);
  for (let i = 0; i < 3; ++i) box('Grip', ivory, -35.6, -97, -52 + 5 * i, 1, 7, 3);
}

function drill(kit, root, finishes) {
  const { round, box, screw } = kit;
  powerGrip(kit, teal);
  box('Grip', teal, 0, 78, -12, 70, 70, 119, 16);
  box('Grip', graphite, 0, 79, 42, 71, 68, 28, 12);
  round('Grip', rubber, 0, 80, 55, 26, 6, 'z');
  round('Grip', teal, 0, 80, 58, 19, 3, 'z');
  for (let i = -2; i <= 2; ++i) {
    box('Grip', graphite, 0, 80 + i * 5, 60, 23, 2, 2);
    box('Grip', rubber, -35, 80, 16 + i * 6, 2, 29, 3, 0, 0.26);
  }
  box('Grip', graphite, -35, 79, -43, 2, 28, 39);
  for (let i = 0; i < 3; ++i) box('Grip', ivory, -36, 78, -51 + 7 * i, 1, 14, 4, 0, -0.34);
  box('Grip', rubber, 0, 114, -32, 23, 6, 32, 3);
  box('Grip', ochre, 0, 117, -27, 19, 7, 17, 3);
  screw(-33, 58, 23);
  screw(-34, 96, -60);
  round('Dull', steel, 0, 80, -73, 34, 14, 'z', 32, 31);
  round('Grip', rubber, 0, 80, -95, 32, 32, 'z');
  round('Grip', ochre, 0, 80, -86, 32.6, 5, 'z');
  for (let i = 0; i < 24; ++i) {
    const a = (i * Math.PI) / 12;
    round('Grip', iron, 32 * Math.cos(a), 80 + 32 * Math.sin(a), -99, 1.4, i % 3 ? 11 : 19, 'z', 6);
  }
  const rotor = new T.Group();
  rotor.position.set(0, 80, 0);
  root.add(rotor);
  const chuck = batch(rotor, finishes);
  chuck.round('Alloy', steel, 0, 0, -117, 28, 13, 'z', 32, 26);
  chuck.round('Grip', graphite, 0, 0, -140, 26, 38, 'z', 24, 20);
  for (let i = 0; i < 18; ++i) {
    const a = (i * Math.PI) / 9;
    chuck.round('Grip', iron, 24 * Math.cos(a), 24 * Math.sin(a), -135, 1.6, 21, 'z', 6);
  }
  chuck.round('Alloy', chrome, 0, 0, -163, 21, 11, 'z', 32, 15);
  chuck.round('Dull', iron, 0, 0, -172, 13, 10, 'z', 6, 9);
  // Helical lands over a dark recessed core. The chuck turns with the flutes.
  chuck.round('Dull', iron, 0, 0, -232, 4.7, 113, 'z', 12);
  for (const sign of [-1, 1]) {
    const land = new T.BoxGeometry(7, 3, 100, 1, 1, 64),
      p = land.attributes.position;
    for (let i = 0; i < p.count; ++i) {
      const x = p.getX(i),
        y = p.getY(i) + 4.3,
        a = p.getZ(i) * 0.143;
      p.setXY(i, sign * (x * Math.cos(a) - y * Math.sin(a)), sign * (x * Math.sin(a) + y * Math.cos(a)));
    }
    land.computeVertexNormals();
    chuck.add('Alloy', chrome, land, 0, 0, -238);
  }
  chuck.round('Alloy', steel, 0, 0, -291, 6, 6, 'z', 8, 0);
  chuck.flush();
  return {
    point: [0, 80, -294],
    drive(time) {
      rotor.rotation.z = -time * 36;
    },
  };
}

function chain(root, finishes) {
  // A single instanced set of drive links circulates round two semicircles.
  const r = 32,
    span = 254,
    arc = Math.PI * r,
    length = 2 * (span + arc),
    count = 54;
  const link = new RoundedBoxGeometry(15, 10, 9, 1, 2);
  link.setAttribute(
    'color',
    new T.BufferAttribute(new Float32Array(link.attributes.position.count * 3).fill(1), 3),
  );
  const teeth = new T.InstancedMesh(link, finishes('Alloy'), count);
  const pose = new T.Object3D(),
    color = new T.Color();
  for (let i = 0; i < count; ++i) teeth.setColorAt(i, color.set(i % 2 ? graphite : steel));
  root.add(teeth);
  function drive(time) {
    for (let i = 0; i < count; ++i) {
      let d = (((i + time * 38) % count) * length) / count;
      const side = d < span + arc ? 1 : -1;
      if (side < 0) d -= span + arc;
      const a = Math.max(0, (d - span) / r);
      const z = -289 + side * (span / 2 - Math.min(d, span) - r * Math.sin(a));
      pose.position.set(-29, 43 + side * r * Math.cos(a), z);
      pose.rotation.set((side < 0 ? Math.PI : 0) - a, halfPi, 0, 'XYZ');
      pose.scale.y = i % 2 ? 0.74 : 1.46;
      pose.updateMatrix();
      teeth.setMatrixAt(i, pose.matrix);
    }
    teeth.instanceMatrix.needsUpdate = true;
  }
  drive(0);
  return drive;
}

function saw(kit, root, finishes) {
  const { box, round, screw, add } = kit;
  powerGrip(kit, 0xe96323);
  box('Grip', graphite, 0, 61, -44, 45, 35, 116, 9);
  box('Oxide', chrome, 0, 75, -44, 45, 15, 125, 7);
  box('Grip', graphite, 0, 28, -120, 101, 108, 118, 14);
  box('Grip', 0xed601b, 0, 48, -125, 107, 95, 114, 14);
  box('Grip', rubber, 0, 93, -126, 86, 15, 86, 7);
  for (let i = -3; i <= 3; ++i) box('Grip', rubber, -53, 56, -117 + 8 * i, 4, 40, 4, 0, -0.22);
  // Wrap-around bail, brake paddle and sprocket housing.
  const rail = new T.CatmullRomCurve3(
    [
      [-40, -11, -82],
      [-70, -8, -93],
      [-79, 91, -125],
      [-68, 119, -130],
      [54, 119, -130],
      [71, 108, -129],
      [54, 58, -122],
    ].map((v) => new T.Vector3(...v)),
  );
  add('Grip', graphite, new T.TubeGeometry(rail, 30, 11, 12));
  for (const x of [-42, 42]) box('Grip', rubber, x, 91, -188, 12, 96, 15, 3, -0.25);
  box('Grip', graphite, 0, 134, -199, 115, 25, 14, 6, -0.25);
  box('Grip', graphite, 0, 114, -194, 102, 7, 12, 2, -0.25);
  box('Grip', ivory, -54, 21, -151, 23, 76, 117, 11);
  round('Grip', rubber, -65, 21, -136, 26, 9, 'x');
  round('Oxide', chrome, -71, 21, -136, 19, 8, 'x', 10);
  box('Grip', graphite, -76, 21, -136, 5, 6, 32, 2, 0.38);
  screw(-66, 24, -189, 7);
  screw(-66, 4, -167, 7);
  // Guide bar: pale inset, dark track, polished sprocket and rivets.
  for (const [kind, color, r, width] of [
    ['Dull', graphite, 32, 7],
    ['Guide', 0x88949e, 27, 9],
  ]) {
    box(kind, color, -29, 43, -289, width, 2 * r, 254);
    round(kind, color, -29, 43, -416, r, width, 'x', 32);
  }
  for (let i = 0; i < 6; ++i)
    round(
      'Dull',
      iron,
      -34,
      43 + 15 * Math.cos((i * Math.PI) / 3),
      -416 + 15 * Math.sin((i * Math.PI) / 3),
      2,
      2,
      'x',
      8,
    );
  round('Dull', graphite, -34, 43, -416, 5, 2, 'x');
  for (let i = 0; i < 3; ++i) box('Oxide', chrome, -34, 43, -370 + 15 * i, 1.5, 26, 9, 0, -0.36);
  box('Dull', iron, -34, 43, -279, 1.5, 8, 98, 2);
  return { point: [-29, 43, -454], drive: chain(root, finishes) };
}

// A narrow jet breaks into a turbulent plume. The lifetime of each droplet
// ends at the wall, not on a fixed billboard in front of the camera.
function aerosol() {
  const geometry = new T.BufferGeometry(),
    seeds = new Float32Array(840 * 3);
  for (let i = 0; i < seeds.length; i += 3) {
    seeds[i] = (i * 0.754877666) % 1;
    seeds[i + 1] = (i * 0.56984029) % 1;
    seeds[i + 2] = (i * 0.414213562) % 1;
  }
  geometry.setAttribute('position', new T.BufferAttribute(seeds, 3));
  const material = new T.ShaderMaterial({
    uniforms: {
      source: { value: new T.Vector3() },
      time: { value: 0 },
      flow: { value: 0 },
      range: { value: 1 },
      tint: { value: new T.Color(0xec4831) },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float time,flow,range;
      uniform vec3 source;
      varying float opacity;
      void main(){
        float flight=max(.16,range+source.z);
        float t=fract(position.x+time*(5.2+position.z*3.)/flight);
        float angle=6.283185*position.y+.34*sin(time*17.+t*8.);
        vec2 radial=vec2(cos(angle),sin(angle));
        float spread=(.0011+(.018+.063*flight)*t)*sqrt(position.z);
        vec3 p=mix(source,vec3(0.,0.,-range),t);
        p.xy+=radial*spread*vec2(.82,1.);
        p.xy+=t*(1.-t)*vec2(.018*sin(9.*t-time*15.),.024*cos(11.*t-time*17.));
        bool vapour=position.z<.73;
        gl_PointSize=clamp((vapour?3.5+22.*t:1.35)/(-p.z),1.,42.);
        opacity=flow*(vapour?.092:.34)*(1.-.68*t)*smoothstep(0.,.025,t);
        gl_Position=projectionMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying float opacity;
      uniform vec3 tint;
      void main(){
        vec2 d=gl_PointCoord*2.-1.;
        gl_FragColor=vec4(tint,opacity*pow(max(0.,1.-dot(d,d)),2.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mist = new T.Points(geometry, material);
  mist.frustumCulled = false;
  mist.visible = false;
  return mist;
}

function spray({ add, round }, root, finishes) {
  root.position.set(-0.06, 0.04, -0.028);
  root.scale.set(0.0011, 0.001, 0.0011);
  // Rolled seams catch a much narrower reflection than the painted steel.
  add(
    'Lacquer',
    0x902839,
    lathe(
      [
        [0, -102],
        [24, -102],
        [25.8, -99],
        [26, -96],
        [26, 44],
        [25, 47],
        [0, 47],
      ],
      64,
    ),
  );
  for (const y of [-101, 46]) {
    add(
      'Alloy',
      chrome,
      lathe(
        [
          [24, -1.5],
          [26, -1.5],
          [27, -0.8],
          [27, 0.6],
          [26, 1.6],
          [24, 1.6],
        ],
        64,
      ),
      0,
      y,
      0,
    );
  }
  add(
    'Alloy',
    chrome,
    lathe(
      [
        [26, 47],
        [25, 50],
        [22, 55],
        [18, 58],
        [13, 60],
        [13, 65],
        [0, 65],
      ],
      64,
    ),
  );
  round('Grip', rubber, 0, 62, 0, 14, 1.6);
  round('Alloy', steel, 0, 65, 0, 15, 3, 'y', 48);
  round('Alloy', steel, 0, 68, 0, 11, 4);
  const cap = new T.Group();
  root.add(cap);
  const nozzle = batch(cap, finishes);
  nozzle.round('Enamel', ivory, 0, 71, 0, 5, 10);
  nozzle.round('Enamel', ivory, 0, 78, 0, 11, 13, 'y', 48, 9.7);
  // The insert points uphill relative to the tilted barrel. Seat the two
  // concentric cylinders and the particle emitter on the same bore axis.
  const pitch = 0.36,
    dy = Math.sin(pitch),
    dz = -Math.cos(pitch);
  function bore(kind, tint, radius, length, distance) {
    nozzle.add(
      kind,
      tint,
      new T.CylinderGeometry(radius, radius, length, 24).rotateX(pitch - halfPi),
      0,
      78 + distance * dy,
      -9 + distance * dz,
    );
  }
  bore('Enamel', red, 4, 4, 2);
  bore('Grip', rubber, 1.5, 2, 4);
  nozzle.flush();
  cap.rotation.y = 0.76;
  const mist = aerosol(),
    outlet = new T.Object3D();
  outlet.name = 'spray-outlet';
  outlet.rotation.x = pitch;
  outlet.position.set(0, 78 + 5 * dy, -9 + 5 * dz);
  cap.add(outlet);
  return {
    point: outlet.position.clone().applyQuaternion(cap.quaternion).toArray(),
    plume(view, walk) {
      if (!mist.visible) return;
      // Only the outlet is in glove space. Match its screen position across
      // the two fields of view, then use metric room depth along the jet.
      const source = outlet.getWorldPosition(mist.material.uniforms.source.value);
      const a = view.projectionMatrix.elements,
        b = walk.projectionMatrix.elements;
      source.x *= a[0] / b[0];
      source.y *= a[5] / b[5];
      return mist;
    },
    drive(time, pressure, range) {
      cap.position.y = -3.2 * pressure;
      mist.visible = pressure > 0.16;
      mist.material.uniforms.time.value = time;
      mist.material.uniforms.range.value = range ? Math.max(0.58, range) : 2.4;
      mist.material.uniforms.flow.value = T.MathUtils.smoothstep(pressure, 0.16, 0.85);
    },
  };
}

export function handTools(native) {
  const catalog = { mallet, pry, drill, saw, spray },
    models = new Map(),
    palette = new Map();
  function finishes(kind) {
    if (!palette.has(kind)) {
      const source = native.get(kind === 'Guide' ? 'Alloy' : kind === 'Lacquer' ? 'Enamel' : kind);
      const mat = source ? source.clone() : new T.MeshStandardMaterial();
      if (source) {
        mat.onBeforeCompile = source.onBeforeCompile;
        mat.defines = { ...source.defines };
      }
      // Satin guide stock; leave the moving drive links polished.
      if (kind === 'Guide') {
        mat.roughness = 0.57;
        mat.metalness = 0.56;
      }
      if (kind === 'Lacquer') {
        mat.roughness = 0.235;
        mat.metalness = 0.16;
        mat.defines.CAN_COAT = 1;
      }
      mat.color.set(0xffffff);
      mat.vertexColors = true;
      palette.set(kind, mat);
    }
    return palette.get(kind);
  }
  return (id) => {
    if (!Object.hasOwn(catalog, id)) return null;
    if (!models.has(id)) {
      const root = new T.Group();
      root.name = id;
      root.position.copy(socket);
      root.scale.setScalar(0.001);
      const kit = batch(root, finishes);
      const { point, drive, plume } = catalog[id](kit, root, finishes);
      kit.flush();
      const tip = new T.Vector3(...point).multiply(root.scale).add(root.position);
      models.set(id, { root, tip, drive, plume });
    }
    return models.get(id);
  };
}
