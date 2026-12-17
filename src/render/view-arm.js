import * as T from 'three';
import { handTools } from './hand-tools.js';
import { dress, tailor, palmPanel, sprayGlove } from './workwear.js';

const { clamp, smoothstep, degToRad, radToDeg } = T.MathUtils;
const UPPER = 0.34,
  LOWER = 0.295,
  TWIST = 0.13;
const HAND = 4,
  CONTACT = 0.416,
  HIGH = 0.22,
  LOW = 0.54;

// Wrist-local paths, including the unboned end markers.
// Geometry already uses Three's camera axes: right, up, back, in metres.
function paths() {
  return [
    [
      [1.6, 0.4, 2.1],
      [3.3, -1.3, 4.4],
      [4.7, -3.4, 5.4],
      [7.9, -4.6, 4.1],
    ],
    [
      [6.2, 3, 6],
      [10.4, 1.8, 6.5],
      [10.3, -2.9, 6.5],
      [5.6, -1.5, 6],
    ],
    [
      [6.2, 3, 3.8],
      [10.5, 1.8, 4.3],
      [10.4, -3, 4.3],
      [4.8, -1.6, 3.8],
    ],
    [
      [6.2, 3, 1.7],
      [10.3, 1.8, 2.2],
      [10.2, -2.8, 2.2],
      [4.9, -1.4, 1.7],
    ],
    [
      [6.2, 3, -0.2],
      [9.8, 1.8, 0.3],
      [9.7, -2.3, 0.3],
      [5.5, -0.9, -0.2],
    ],
  ].map((path) => path.map(([x, y, z]) => new T.Vector3(y, z, -x).multiplyScalar(0.01)));
}

function skeleton(scene, fingers, side = 'r') {
  const bones = [];
  function add(parent, name, x, z) {
    const bone = new T.Bone();
    bone.name = `${name}_${side}`;
    bone.position.set(x, 0, z);
    parent.add(bone);
    bones.push(bone);
    return bone;
  }
  const collar = add(scene, 'clavicle', -0.16, UPPER + LOWER);
  const upper = add(collar, 'upperarm', 0.16, 0);
  const elbow = add(upper, 'lowerarm', 0, -UPPER);
  const twist = add(elbow, 'lowerarm_twist_01', 0, TWIST - LOWER);
  const hand = add(twist, 'hand', 0, -TWIST);
  const names = ['thumb', 'index', 'middle', 'ring', 'pinky'];
  fingers.forEach((path, d) => {
    let parent = hand;
    for (let j = 0; j < 3; ++j) {
      parent = add(parent, `${names[d]}_0${j + 1}`, 0, 0);
      parent.position.copy(path[j]);
      if (j) parent.position.sub(path[j - 1]);
    }
  });
  collar.updateMatrixWorld();
  return new T.Skeleton(bones);
}

// Only two influences per vertex. Keep the original interleaved pack intact.
function bind({ geometry, bay }, fingers) {
  const pos = geometry.attributes.position;
  const indices = new Uint8Array(pos.count * 4),
    weights = new Uint8Array(pos.count * 4);
  function blend(i, a, b, t) {
    const w = Math.round(255 * smoothstep(t, 0, 1));
    indices[4 * i] = a;
    indices[4 * i + 1] = b;
    weights[4 * i] = 255 - w;
    weights[4 * i + 1] = w;
  }
  const path = fingers[bay - 1];
  const p = new T.Vector3(),
    segment = new T.Vector3(),
    delta = new T.Vector3();
  for (let i = 0; i < pos.count; ++i) {
    if (!bay) {
      const z = pos.getZ(i);
      if (z > 0.44) blend(i, 0, 1, (0.66 - z) / 0.07);
      else if (z > 0.2) blend(i, 1, 2, (LOWER + 0.07 - z) / 0.14);
      else if (z > 0.05) blend(i, 2, 3, (0.2 - z) / 0.14);
      else blend(i, 3, HAND, (0.04 - z) / 0.05);
      continue;
    }
    // A fingertip doubles back towards the palm. Follow the nearest segment
    // of this digit, including its stitching, rather than the nearest joint.
    p.fromBufferAttribute(pos, i);
    let best = Infinity,
      u = 0;
    for (let j = 0; j < 3; ++j) {
      segment.subVectors(path[j + 1], path[j]);
      delta.subVectors(p, path[j]);
      const t = clamp(delta.dot(segment) / segment.lengthSq(), 0, 1);
      const distance = delta.addScaledVector(segment, -t).lengthSq();
      if (distance < best) {
        best = distance;
        u = j + t;
      }
    }
    const k = Math.min(2, Math.round(u)),
      bone = HAND + 1 + 3 * (bay - 1) + k;
    blend(i, k ? bone - 1 : HAND, bone, k ? (u - k + 0.36) / 0.72 : u / 0.46);
  }
  geometry.setAttribute('skinIndex', new T.BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new T.BufferAttribute(weights, 4, true));
}

// The overlay clears depth to avoid clipping, but its light still comes from
// the world. Project each visible point through the live room shadow map.
const armLights = T.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  `
  getDirectionalLightInfo( directionalLight, directLight );
  vec3 q=(sunFromEye*vec4(-vViewPosition,1.)).xyz;
  float beam=0.;
  if(all(greaterThan(q,vec3(0.)))&&all(lessThan(q,vec3(1.)))){
    vec2 texel=.72/vec2(textureSize(roomSun,0));
    for(int j=0;j<4;j++){
      vec2 stepUV=texel*vec2(j<2?-1.:1.,j==0||j==2?-1.:1.);
      beam+=.25*step(q.z-.0001,unpackRGBAToDepth(texture2D(roomSun,q.xy+stepUV)));
    }
  }
  directLight.color*=.05+.95*beam;`,
);

function shade(shader, light) {
  Object.assign(shader.uniforms, light);
  // Use the bind position for wear and stitching: the patterns must not
  // slide when the wrist turns or either hand closes around a tool.
  shader.vertexShader =
    `varying vec3 tailoring;
    ` +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      tailoring=position;`,
    );
  shader.fragmentShader =
    `varying vec3 tailoring;
    uniform sampler2D roomSun;
    uniform highp sampler3D dayField;
    uniform vec3 dayOrigin,daySize;
    uniform mat4 sunFromEye,eyeToRoom;
    ` +
    shader.fragmentShader
      .replace('#include <lights_fragment_begin>', armLights)
      .replace(
        '#include <opaque_fragment>',
        `
      // The distant cubemap cannot place the moving highlight of a nearby
      // window. Intersect the reflected view ray with the courtyard facade.
      vec3 ray=mat3(eyeToRoom)*reflect(-normalize(vViewPosition),normal);
      vec3 p=(eyeToRoom*vec4(-vViewPosition,1.)).xyz;
      vec3 access=texture(dayField,((p-dayOrigin)/daySize).zyx).rgb;
      vec3 toWindow=vec3(-2.11-p.x,1.8-p.y,(p.z<.16?-2.58:p.z<4.9?2.9:6.9)-p.z);
      float openBay=dot(access,vec3(1.,.45,.62)/(1.+.32*(p.z-vec3(-2.58,2.9,6.9))*(p.z-vec3(-2.58,2.9,6.9))));
      openBay*=1.-smoothstep(2.14,2.46,p.x);
      vec3 daylight=mat3(eyeToRoom)*normal;
      float facing=max(0.,dot(daylight,normalize(toWindow)));
      float grazing=1.-max(0.,dot(normal,normalize(vViewPosition)));
      outgoingLight+=diffuseColor.rgb*vec3(.34,.46,.61)*openBay*(.09+.91*facing)*(1.-metalnessFactor);
      #if defined(WORK_HIDE) || defined(WORK_KNIT)
        outgoingLight+=sqrt(max(vec3(0.),diffuseColor.rgb*totalDiffuse))*grazing*grazing*(.14+.35*openBay);
      #endif
      if(ray.x<-.05&&p.x<2.2){
        float run=(-2.32-p.x)/ray.x;
        vec2 opening=p.zy+run*ray.zy;
        vec3 separation=abs(opening.x-vec3(-2.58,2.9,6.9));
        float lateral=min(separation.x,min(separation.y,separation.z));
        float edge=max(lateral-.86,abs(opening.y-1.69)-.72);
        float blur=.04+roughnessFactor*roughnessFactor*run;
        float glint=(1.-smoothstep(-blur,blur,edge))/(1.+blur*blur);
        outgoingLight+=material.specularColor*vec3(2.1,2.85,3.4)*glint*min(1.,openBay*2.);
      }
      vec3 peak=max(outgoingLight-.5,vec3(0.));
      outgoingLight=min(outgoingLight,vec3(.5))+.5*peak/(.5+peak);
      #include <opaque_fragment>`,
      )
      .replace(
        '#include <map_fragment>',
        `
      #if !defined(WORK_HIDE) && !defined(WORK_KNIT)
        #include <map_fragment>
      #endif
      #ifdef CAN_COAT
        // Contact shade follows the thumb across the near side of the barrel.
        vec3 can=tailoring;
        float grip=can.y-15.-.41*min(24.,-can.x);
        float covered=(1.-smoothstep(10.,29.,abs(grip)))*smoothstep(-25.,-5.,can.x)*smoothstep(0.,20.,can.z);
        diffuseColor.rgb*=1.-.57*covered;
      #endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
    #include <normal_fragment_maps>
    #if defined(USE_MAP) && (defined(WORK_HIDE) || defined(WORK_KNIT))
      // R/G: photographic hide and jacket. B: baked pebble valleys, pores
      // and growth folds (GLSL Studies, Materials 15). No per-pixel cell search.
      vec3 tx=dFdx(tailoring),ty=dFdy(tailoring);
      vec3 w=abs(cross(tx,ty));w*=w;w/=max(1.e-24,w.x+w.y+w.z);
      vec3 cloth=tailoring*10.;
      vec3 textureGrain=texture2D(map,cloth.zy).rgb*w.x+texture2D(map,cloth.xz).rgb*w.y+texture2D(map,cloth.xy).rgb*w.z-.5;
      #ifdef WORK_HIDE
        float grain=.6*textureGrain.r+textureGrain.b;
        float relief=.00044;
        float burnish=smoothstep(-.12,.16,textureGrain.b+.27*textureGrain.r);
        roughnessFactor=clamp(roughnessFactor+.098-.19*burnish-.12*grain,.29,.78);
        diffuseColor.rgb*=1.12+.78*grain;
        #ifdef TRIGGER_GLOVE
          float panel=floor(vMapUv.y*.5);
          vec2 mm=vec2(vMapUv.x*64.,(vMapUv.y-2.*panel)*83.);
          // A folded seam with a raised lip and individually spaced stitches.
          float joinLine=mm.y-26.-1.7*sin(mm.x*.09);
          if(panel==2.)joinLine=mm.x-32.+6.*sin(mm.y*.076);
          if(panel==1.)joinLine=mm.y-30.+mm.x*.09;
          float pitch=panel==2.?mm.y:mm.x;
          float seam=abs(joinLine),edge=abs(seam-1.45);
          float aa=min(1.6,.5*fwidth(joinLine));
          float stitch=(1.-smoothstep(.12,.58+aa,abs(joinLine-2.6)))*
            (1.-smoothstep(.24,.47,abs(fract(pitch/3.65)-.5)));
          diffuseColor.rgb*=mix(.65,1.,smoothstep(-.4,.4,joinLine));
          diffuseColor.rgb*=1.-.63*(1.-smoothstep(.17,.9+aa,seam))+.32*(1.-smoothstep(.1,.84+aa,edge));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.22,.137,.089),.78*stitch);
          float compressed=1.-smoothstep(.1,1.14+aa,seam);
          grain=grain*(1.-.82*compressed)+.24*stitch-.52*compressed;
          roughnessFactor+=.1*stitch-.12*compressed;
        #endif
      #else
        float grain=textureGrain.g;
        float relief=.00026;
        float lap=abs(tailoring.z-.056-.003*sin(tailoring.x*118.));
        float piping=1.-smoothstep(.0004,.0019,lap);
        diffuseColor.rgb*=(1.+.96*grain)*(1.-.51*piping+.21*(1.-smoothstep(.001,.005,lap)));
        grain-=.45*piping;
      #endif
      vec3 px=-dFdx(vViewPosition),py=-dFdy(vViewPosition);
      vec3 across=cross(py,normal),along=cross(normal,px);
      float area=dot(px,across);
      vec3 fibres=(dFdx(grain)*across+dFdy(grain)*along)*(relief*sign(area)/max(abs(area),1.e-11));
      normal=normalize(normal-fibres*inversesqrt(1.+7.*dot(fibres,fibres)));
    #endif
    #ifdef PACKED_HEIGHT
      // As on the apartment surfaces, alpha is high-pass height, not opacity.
      float grain=diffuseColor.a-192./255.;
      diffuseColor.a=1.;
      vec3 sx=-dFdx(vViewPosition),sy=-dFdy(vViewPosition);
      vec3 rx=cross(sy,normal),ry=cross(normal,sx);
      float det=dot(sx,rx);
      float height=mix(.00042,.00125,smoothstep(.28,.7,roughnessFactor));
      vec3 slope=(dFdx(grain)*rx+dFdy(grain)*ry)*(height*sign(det)/max(abs(det),1.e-10));
      normal=normalize(normal-slope*inversesqrt(1.+10.*dot(slope,slope)));
      roughnessFactor=clamp(roughnessFactor-.54*grain,.13,1.);
      diffuseColor.rgb*=1.+.65*min(grain,0.);
    #endif
  `,
      );
}

function build(scene, view, light) {
  const fingers = paths(),
    arm = skeleton(scene, fingers),
    finishes = new Map();
  const axe = new T.Group(),
    gripMeshes = [];
  arm.bones[HAND].add(axe);
  // A static bound for the whole pose envelope avoids reskinning on the CPU.
  const bounds = new T.Sphere(new T.Vector3(0, 0, -0.32), 1);
  for (const p of view) {
    const finish = p.name.slice(p.name.lastIndexOf('_') + 1);
    if (!finishes.has(finish)) {
      const material = new T.MeshStandardMaterial({
        color: new T.Color(...p.color),
        map: p.map,
        roughness: p.roughness,
        metalness: p.metallic,
        normalMap: p.normalMap ?? null,
      });
      material.normalScale.set(0.86, -0.86);
      if (p.relief === true) material.defines.PACKED_HEIGHT = 1;
      material.onBeforeCompile = (shader) => shade(shader, light);
      if (p.role === 'arm') dress(material, finish);
      finishes.set(finish, material);
    }
    const material = finishes.get(finish);
    if (p.role === 'gear') {
      const mesh = new T.Mesh(p.geometry, material);
      mesh.name = p.name;
      axe.add(mesh);
    } else {
      tailor(p, finish);
      bind(p, fingers);
      const mesh = new T.SkinnedMesh(p.geometry, material);
      mesh.name = p.name;
      mesh.bind(arm, mesh.matrixWorld);
      mesh.boundingSphere = bounds;
      if (p.bay || finish === 'Suede' || finish === 'Welt' || finish === 'Thread') gripMeshes.push(mesh);
      scene.add(mesh);
    }
  }
  const panel = finishes.has('Suede') && palmPanel(finishes.get('Suede'));
  if (panel) {
    arm.bones[HAND].add(panel);
    gripMeshes.push(panel);
  }
  return {
    bones: arm.bones,
    axe,
    toolFor: handTools(finishes),
    fingers,
    panel,
    gripMeshes,
    leather: finishes.get('Leather'),
  };
}

// Mirror the same bind-space leather and sleeve, not the animated right arm.
// Bind at identity first: the reflection then applies once to the entire rig.
function supportArm(scene, fingers, panel) {
  const group = new T.Group(),
    arm = skeleton(group, fingers, 'l');
  if (panel) arm.bones[HAND].add(panel.clone());
  for (const source of scene.children)
    if (source.isSkinnedMesh) {
      const mesh = new T.SkinnedMesh(source.geometry, source.material);
      mesh.name = source.name + '_left';
      mesh.bind(arm, mesh.matrixWorld);
      mesh.boundingSphere = source.boundingSphere;
      group.add(mesh);
    }
  group.scale.x = -1;
  scene.add(group);
  return { group, bones: arm.bones };
}

function angles(x, y, z) {
  return new T.Quaternion().setFromEuler(new T.Euler(degToRad(x), degToRad(y), degToRad(z), 'YXZ'));
}

// Unlike the axe, each implement has a different working point in the fist.
// The paired poses are wrist positions in view space and rotations in hand space.
const holds = {
  mallet: {
    at: new T.Vector3(0.223, -0.193, -0.438),
    rest: angles(-11, 30, -6),
    wind: angles(20, 26, -17),
    work: angles(-47, 12, 6),
  },
  pry: {
    at: new T.Vector3(0.207, -0.171, -0.415),
    rest: angles(-10, 33, 8),
    wind: angles(-17, 30, -13),
    work: angles(-46, 18, 11),
  },
  saw: {
    at: new T.Vector3(0.218, -0.222, -0.409),
    rest: angles(28, 15, -9),
    work: angles(18, 23, -10),
    grip: new T.Vector3(-78, 52, -112),
    palm: angles(-6, -51, -8),
  },
  drill: {
    at: new T.Vector3(0.183, -0.163, -0.394),
    rest: angles(22, 32, -5),
    work: angles(10, 28, -5),
    grip: new T.Vector3(-18, 71, -48),
    palm: angles(90, 0, 0).multiply(angles(0, -41, 0)),
  },
  // Turn the back of the glove towards the player. The cap faces downrange
  // independently of the fingers wrapping around the cylinder.
  spray: { at: new T.Vector3(0.194, -0.156, -0.366), rest: angles(-16, -24, 12), work: angles(-8, -29, 19) },
};

// Fit the knuckles around the cross section rather than shrinking the hand.
// Scale only the curl plane, retaining the widths of the padded fingers.
const grips = {
  axe: [0.81, 0.87, -0.007, -0.082],
  mallet: [0.82, 0.92, -0.006, -0.081],
  pry: [0.79, 0.79, -0.006, -0.081],
  saw: [0.86, 0.98, -0.006, -0.08],
  drill: [0.86, 0.98, -0.006, -0.08],
  rail: [0.705, 0.74, -0.006, -0.081],
  housing: [1.14, 1.2, -0.006, -0.081],
};
function fitGrip(bones, paths, id) {
  const [width, depth, x, z] = grips[id],
    power = id === 'saw' || id === 'drill';
  for (let d = 1; d < 5; d++) {
    const base = bones[HAND + 1 + 3 * d],
      rest = paths[d][0];
    const w = width + (d === 4 ? 0.055 : 0),
      h = depth + (power && d === 1 ? 0.16 : 0);
    base.scale.set(w, 1, h);
    const y = rest.y + (power && d === 1 ? 0.003 : 0);
    base.position.set(x + (rest.x + 0.006) * w, 0.032 + (y - 0.032) * 0.945, z + (rest.z + 0.081) * h);
    if (id === 'axe') base.position.z -= 0.29 * (rest.y - 0.032);
  }
  const base = bones[HAND + 1];
  base.position.copy(paths[0][0]);
  base.position.x += 0.003;
  base.position.y += 0.003;
  base.scale.set(0.94, 1, 0.98);
}

export function createViewArm(view, aspect, hit, end) {
  const scene = new T.Scene(),
    halfWidth = Math.tan(degToRad(38));
  const camera = new T.PerspectiveCamera(radToDeg(2 * Math.atan(halfWidth / aspect)), aspect, 0.02, 1.4);
  const sky = new T.HemisphereLight(0xd4eaff, 0xb79675);
  const key = new T.DirectionalLight(new T.Color(1, 0.727, 0.482));
  scene.add(sky, key);
  const light = {
    roomSun: { value: null },
    sunFromEye: { value: new T.Matrix4() },
    eyeToRoom: { value: null },
    dayField: { value: null },
    dayOrigin: { value: null },
    daySize: { value: null },
  };
  const { bones, axe, toolFor, fingers, panel, gripMeshes, leather } = build(scene, view, light),
    hand = bones[HAND];
  let pad;
  function receiveSun(sun, eye) {
    light.roomSun.value = sun.shadow.map.texture;
    const field = sun.userData.daylight;
    light.dayField.value = field.dayField.value;
    light.dayOrigin.value = field.dayOrigin.value;
    light.daySize.value = field.daySize.value;
    light.eyeToRoom.value = eye.matrixWorld;
    light.sunFromEye.value.multiplyMatrices(sun.shadow.matrix, eye.matrixWorld);
  }
  fitGrip(bones, fingers, 'axe');
  let tool = null,
    support,
    active = false,
    trigger = 0,
    driveTime = 0,
    lastClock = 0;
  let pressure = 0,
    load = 0,
    breakTime = -Infinity,
    equipTime = -Infinity;
  function reset() {
    active = false;
    driveTime = trigger = pressure = load = 0;
    breakTime = equipTime = -Infinity;
    tool?.drive?.(0, 0);
  }
  function setTool(id, clock = -Infinity) {
    const next = toolFor(id);
    if (tool === next) return;
    reset();
    if (tool) hand.remove(tool.root);
    tool = next;
    if (tool) hand.add(tool.root);
    axe.visible = !tool;
    equipTime = clock;
    if (id === 'spray') {
      if (!pad) {
        pad = sprayGlove(leather);
        hand.add(pad);
      }
      pad.position.copy(tool.root.position);
    } else fitGrip(bones, fingers, id);
    if (holds[id]?.grip) {
      support ??= supportArm(scene, fingers, panel);
      fitGrip(support.bones, fingers, id === 'saw' ? 'rail' : 'housing');
    }
    if (support) support.group.visible = !!holds[id]?.grip;
    if (pad) pad.visible = id === 'spray';
    for (const mesh of gripMeshes) mesh.visible = id !== 'spray';
  }
  function setActive(value) {
    active = !!value;
    if (!active && tool?.root.name !== 'spray') pressure = 0;
  }
  function contact(value, through) {
    pressure = through ? 0 : value;
    if (through) breakTime = lastClock;
  }
  const forward = new T.Vector3(0, 0, -1),
    axis = new T.Vector3(),
    pole = new T.Vector3();
  const shoulder = new T.Vector3(),
    offset = new T.Vector3(),
    joint = new T.Vector3();
  const a = new T.Quaternion(),
    b = new T.Quaternion(),
    relative = new T.Quaternion();
  const thumb = new T.Vector3(-0.7, 0.6, 0.35).normalize(),
    curl = new T.Vector3(0, 1, 0);
  const amounts = [0.7, 1, 0.54];

  function reach(rig, wrist, rotation, breath, wave, lift) {
    const [collar, upper, elbow, twist, hand] = rig;
    collar.rotation.set(0, degToRad(9 * lift), degToRad(1.2 * breath - 3 * lift), 'YXZ');
    offset.copy(upper.position).applyQuaternion(collar.quaternion);
    shoulder.set(0.017, -0.17 + 0.006 * breath + 0.03 * lift, -0.04 - 0.012 * wave).add(offset);
    axis.subVectors(wrist, shoulder);
    const distance = Math.min(axis.length(), UPPER + LOWER - 0.008);
    axis.normalize();
    shoulder.copy(wrist).addScaledVector(axis, -distance);
    pole
      .set(rig === bones ? 0.57 + 0.12 * lift : 1.25, -1, 0.12)
      .projectOnPlane(axis)
      .normalize();
    const along = (UPPER * UPPER - LOWER * LOWER + distance * distance) / (2 * distance);
    joint
      .copy(shoulder)
      .addScaledVector(axis, along)
      .addScaledVector(pole, Math.sqrt(UPPER * UPPER - along * along));
    a.setFromUnitVectors(forward, axis.subVectors(joint, shoulder).normalize());
    b.setFromUnitVectors(forward, axis.subVectors(wrist, joint).normalize());
    collar.position.subVectors(shoulder, offset);
    upper.quaternion.copy(collar.quaternion).invert().multiply(a);
    elbow.quaternion.copy(a).invert().multiply(b);
    // Share the wrist's axial rotation with the sleeve, not its bend.
    relative.copy(b).invert().multiply(rotation);
    a.set(0, 0, relative.z, relative.w).normalize();
    twist.quaternion.identity().slerp(a, 0.62);
    hand.quaternion.copy(twist.quaternion).invert().multiply(relative);
  }

  const left = new T.Vector3(),
    gripRotation = new T.Quaternion();
  function braceTool(hold, breath, wave, lift) {
    // Solve in the reflected shoulder frame. Both hands are constrained to
    // the same rigid tool throughout the stroke, even while it is vibrating.
    left
      .copy(hold.grip)
      .multiply(tool.root.scale)
      .add(tool.root.position)
      .applyQuaternion(rotation)
      .add(wrist);
    left.x = -left.x;
    gripRotation.multiplyQuaternions(rotation, hold.palm);
    gripRotation.y *= -1;
    gripRotation.z *= -1;
    offset.copy(tool.root.position).applyQuaternion(gripRotation);
    left.sub(offset);
    reach(support.bones, left, gripRotation, breath, -wave, lift);
    const squeeze = hold === holds.saw ? 0.024 + 0.062 * load : -0.09 + 0.062 * load;
    support.bones[HAND + 1].rotation.z = -0.13 - 0.035 * load;
    for (let d = 1; d < 5; d++) {
      const finger = HAND + 1 + d * 3;
      for (let j = 0; j < 3; j++) support.bones[finger + j].rotation.y = amounts[j] * squeeze;
    }
  }

  function articulate(clock, phase, wave, recoil, raising) {
    const motor = tool?.root.name === 'drill' || tool?.root.name === 'saw';
    for (let d = 0; d < 5; ++d) {
      const t = phase - 0.016 * d;
      const flex = smoothstep(t, 0.04, 0.31) * (1 - smoothstep(t, 0.46, 0.87));
      const ease = 0.58 * Math.sin(clock * 2.3 - 0.49 * d) + 0.25 * wave;
      const grip = 3.4 * flex + 1.6 * recoil + load * 2.7;
      const finger = motor && d === 1 ? trigger * 6 - 3 : 0;
      const angle = degToRad(ease + grip + finger - raising * (d === 4 ? 8 : 3.1)) * (d ? 1 : 0.76);
      const base = HAND + 1 + 3 * d;
      for (let j = 0; j < 3; j++)
        bones[base + j].quaternion.setFromAxisAngle(d ? curl : thumb, amounts[j] * angle);
      if (!d) {
        // The thumb crosses the index diagonally and braces at the web.
        bones[base].rotateZ(-0.14 + 0.064 * raising - 0.022 * load);
        bones[base + 1].rotateY(-0.11);
      } else {
        const slope = (2.6 - d) * 0.019;
        bones[base].rotateZ(slope);
        bones[base + 1].rotateX(-slope * 0.52);
        if (motor && d === 1) bones[base + 1].rotateY(-0.08 + 0.145 * trigger);
      }
    }
  }

  // The narrower Web canvas foreshortens the artwork. Show its side in
  // the idle pose, keeping the native raised and contact poses unchanged.
  const rest = angles(2, 8, 4),
    axeRest = new T.Vector3(0.21, -0.165, -0.42);
  const high = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), degToRad(22));
  const low = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), degToRad(-70));
  const raised = new T.Vector3(0.042, 0.02, -0.32),
    bottom = new T.Vector3(0.0135, -0.148, -0.53);
  const idle = new T.Vector3(),
    wrist = new T.Vector3(),
    rotation = new T.Quaternion();
  const aim = new T.Quaternion(),
    steer = new T.Quaternion();
  const heights = [0.02, 0.07, 0.01, 0.06];
  // Warp the native clock smoothly through both web timing landmarks.
  const at = hit / end,
    warp = (CONTACT - at) / (at * (1 - at));
  function start(u, v, index) {
    raised.set(0.042, heights[index], -0.32 - 0.0065 * index);
    // Walk uses the native centreline. Orbit and photo can target any pixel.
    aim.setFromUnitVectors(
      forward,
      axis.set((2 * u - 1) * halfWidth, ((1 - 2 * v) * halfWidth) / aspect, -1).normalize(),
    );
  }

  function axePose(phase, recoil) {
    idle.add(axeRest);
    if (phase < HIGH) {
      const t = smoothstep(phase, 0, HIGH);
      wrist.lerpVectors(idle, raised, t);
      rotation.slerpQuaternions(rest, high, t);
    } else if (phase < LOW) {
      const t = smoothstep(phase, HIGH, LOW);
      wrist.lerpVectors(raised, bottom, t);
      rotation.slerpQuaternions(high, low, t);
    } else {
      const t = smoothstep(phase, LOW, 1),
        settle = Math.sin(Math.PI * t);
      wrist.lerpVectors(bottom, idle, t);
      wrist.x += 0.038 * settle;
      wrist.y -= 0.054 * settle;
      rotation.slerpQuaternions(low, rest, t);
    }
    wrist.y += 0.042 * recoil;
    wrist.z += 0.054 * recoil;
    rotation.multiply(a.setFromAxisAngle(axis.set(1, 0, 0), 0.29 * recoil));
  }

  const brace = new T.Vector3(),
    pull = new T.Vector3(),
    lever = angles(-20, 21, 19),
    drop = angles(-64, 8, 13);
  function strikePose(hold, phase, recoil) {
    const heavy = hold === holds.mallet;
    const wind = heavy ? 0.23 : 0.15,
      follow = heavy ? 0.53 : 0.64;
    const draw = smoothstep(phase, 0, wind),
      strike = smoothstep(phase, wind, CONTACT);
    const torque = smoothstep(phase, CONTACT, follow),
      release = smoothstep(phase, follow, 1);
    brace.set(heavy ? 0.161 : 0.235, heavy ? 0.01 + raised.y : -0.066, heavy ? -0.348 : -0.297);
    wrist.lerpVectors(idle, brace, draw);
    rotation.slerpQuaternions(hold.rest, hold.wind, draw);
    // Pry about the fork after contact. The heavier head carries on past
    // contact and rebounds instead of pivoting around a fixed point.
    b.slerpQuaternions(hold.work, heavy ? drop : lever, torque);
    pull.copy(tool.tip).applyQuaternion(b).negate();
    pull.z -= heavy ? 0.826 : 0.77;
    pull.y += torque * (heavy ? -0.184 : 0.094) + (heavy ? 0.094 : 0.026) * recoil;
    pull.z += torque * (heavy ? 0.03 : 0.064) + (heavy ? 0.053 : 0.023) * recoil;
    wrist.lerp(pull, strike).lerp(idle, release);
    wrist.y -= (heavy ? 0.062 : 0.027) * Math.sin(Math.PI * release);
    rotation.slerp(b, strike).slerp(hold.rest, release);
  }

  function heldPose(hold, clock) {
    const dt = clamp(clock - lastClock, 0, 0.1);
    load += (pressure - load) * (1 - Math.exp(-dt * (pressure > load ? 14 : 25)));
    if (active || trigger) {
      trigger = clamp(trigger + dt * (active ? 8 : -6), 0, 1);
      driveTime += dt * trigger * (hold === holds.spray ? 1 : 1 - 0.19 * load);
      tool.drive(driveTime, trigger, pressure);
    }
    const t = smoothstep(trigger, 0, 1);
    rotation.slerpQuaternions(hold.rest, hold.work, t);
    wrist.copy(idle);
    if (!t) return;
    if (hold === holds.spray) {
      brace.set(0.174 + 0.002 * Math.sin(clock * 7), -0.137, -0.438);
    } else {
      const sawing = hold === holds.saw;
      const pulse = (0.35 + 0.85 * load) * Math.sin(driveTime * (sawing ? 124 : 96));
      const feed = Math.sin(driveTime * (sawing ? 10 : 22)) * (0.32 + 0.68 * load);
      const since = clock - breakTime;
      const give = since >= 0 && since < 0.23 ? Math.sin((Math.PI * since) / 0.23) * (1 - since / 0.23) : 0;
      a.setFromAxisAngle(forward, (sawing ? 0.016 : 0.008) * pulse * t);
      rotation.premultiply(a);
      brace.copy(tool.tip).applyQuaternion(rotation).negate();
      brace.x += sawing ? 0.012 + 0.002 * pulse : 0.009;
      brace.y -= sawing ? 0.014 + 0.005 * feed + 0.036 * give - 0.018 * load : 0.006 + 0.001 * pulse;
      brace.z -= (sawing ? 0.924 : 0.772) + (sawing ? 0.014 : 0.006) * feed + 0.061 * give - 0.036 * load;
    }
    wrist.lerp(brace, t);
  }

  function update(age, brightness, gait, resistance, walk, clock = 0) {
    const time = clamp(age / end, 0, 1),
      phase = time + warp * time * (1 - time);
    const wave = Math.sin(gait.phase) * gait.weight,
      bob = Math.sin(2 * gait.phase) * gait.weight;
    const breath = Math.sin(clock * 2.3);
    const recoil = resistance * Math.sin(Math.PI * smoothstep(phase, CONTACT, 0.64));
    idle.set(0.0075 * 1.15 * wave, 0.0078 * (0.82 * bob + 0.36 * breath), 0);
    if (!tool) axePose(phase, recoil);
    else {
      const hold = holds[tool.root.name];
      idle.add(hold.at);
      if (tool.drive) heldPose(hold, clock);
      else strikePose(hold, phase, recoil);
    }
    lastClock = clock;
    if (aim.w < 1 && phase < 1) {
      steer.identity().slerp(aim, smoothstep(phase, 0, CONTACT) * (1 - smoothstep(phase, CONTACT, 1)));
      wrist.applyQuaternion(steer);
      rotation.premultiply(steer);
    }
    const lift = smoothstep(phase, 0, 0.21) * (1 - smoothstep(phase, 0.36, 0.76));
    // Carry inertia belongs to the arms, never the camera or walking capsule.
    // Fade it out at the reticle and while a tool is planted.
    const carry = (1 - trigger) * (1 - smoothstep(phase, 0, HIGH) + smoothstep(phase, LOW, 1));
    const weight =
      tool?.root.name === 'saw' || tool?.root.name === 'mallet'
        ? 1.35
        : tool?.root.name === 'spray'
          ? 0.56
          : 1;
    const drag = carry * weight * ((gait.turn ?? 0) * 0.52 + 0.026 * (gait.lean ?? 0));
    wrist.x -= drag * 0.48;
    wrist.z += carry * weight * 0.009 * Math.cos(gait.phase - 0.52) * gait.weight;
    wrist.y -= weight * 0.012 * Math.abs(drag);
    rotation.premultiply(a.setFromAxisAngle(forward, drag + 0.017 * wave * carry * weight));
    // A new grip rises from below frame. The hand rolls ahead of the tool
    // and then settles. Starting a stroke takes precedence over the handoff.
    const elapsed = clock - equipTime;
    const raising = (1 - smoothstep(elapsed, 0, 0.245)) * carry;
    if (raising) {
      wrist.y -= 0.39 * raising;
      wrist.z += 0.072 * raising;
      wrist.x += 0.055 * raising;
      rotation.premultiply(a.setFromAxisAngle(forward, 0.36 * raising));
    }
    reach(bones, wrist, rotation, breath, wave, lift);
    if (support?.group.visible) braceTool(holds[tool.root.name], breath, wave, lift);
    if (pad?.visible) pad.morphTargetInfluences[0] = trigger;
    else articulate(clock, phase, wave, recoil, raising);

    // Same sun vector as apartmentLight, transformed into the overlay camera.
    sky.position.set(-0.75, 1, 0);
    key.position.set(-1, 0.31, -0.32);
    if (walk) {
      sky.position.transformDirection(walk.matrixWorldInverse);
      key.position.transformDirection(walk.matrixWorldInverse);
    }
    const nearWindow = 1 - smoothstep(walk?.position.x ?? 0, -2.2, 1.1);
    const bath = smoothstep(walk?.position.z ?? 0, 6.25, 7.3) * smoothstep(walk?.position.x ?? 0, 0, 0.45);
    sky.intensity = (0.48 + 0.53 * nearWindow + 1.38 * bath) * brightness;
    key.intensity = 5.65 * brightness;
    if (walk) return tool?.plume?.(camera, walk);
  }
  return { scene, camera, start, update, setTool, setActive, contact, reset, receiveSun };
}
