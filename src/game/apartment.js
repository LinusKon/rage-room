import * as T from 'three';
import { studioMaterial } from '../render/studio.js';
import { apartmentLight, vanityMirror } from '../render/daylight.js';
import { weaveOf } from '../textiles/textiles.js';
import { addOvenLining } from '../physics/brittle.js';
import { turnPorcelain, exposeCuts } from '../physics/porcelain.js';

// Load the mesh and texture URLs only after the player enters the apartment.
const urls = import.meta.glob('../../content/apartment/{flat.json,flat*.bin,T*.webp}', {
  eager: true,
  query: '?url',
  import: 'default',
});
const url = (name) => urls['../../content/apartment/' + name];
async function read(name, compression) {
  const response = await fetch(url(name));
  if (!response.ok) throw Error('Missing apartment asset: ' + name);
  if (name === 'flat.json') return response.json();
  if (!compression) return response.arrayBuffer();
  return new Response(response.body.pipeThrough(new DecompressionStream(compression))).arrayBuffer();
}
function geometry(p, data) {
  const g = new T.BufferGeometry();
  const stream = new T.InterleavedBuffer(new Float32Array(data, p.offset, p.vertices * 8), 8);
  g.setAttribute('position', new T.InterleavedBufferAttribute(stream, 3, 0));
  g.setAttribute('normal', new T.InterleavedBufferAttribute(stream, 3, 3));
  g.setAttribute('uv', new T.InterleavedBufferAttribute(stream, 2, 6));
  g.setIndex(new T.BufferAttribute(new Uint32Array(data, p.offset + p.vertices * 32, p.indices), 1));
  return g;
}
// Native exterior surfaces are unlit. Roll off the sky and sun without
// flattening contrast in the rooflines or double-lighting the painted walls.
const radiance = { sun: 620, sky: 74, lit: 48, courtyard: 16, city: 9 };
function exterior(role, map, color) {
  const mat = new T.MeshBasicMaterial({
    map,
    color: color.multiplyScalar(radiance[role] / 15),
    side: T.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 high=max(outgoingLight-.58,vec3(0.));
      outgoingLight=min(outgoingLight,vec3(.58))+.42*high/(.42+high);
      #include <opaque_fragment>`,
    );
  };
  return mat;
}
function profileOf(p) {
  if (p.profile === 'laptop') return 'monitor';
  if (p.profile === 'cloth' && p.role === 'cushion') return 'pillow';
  return p.profile;
}
function roleOf(p) {
  if (p.profile === 'table' && p.role === 'crown') return 'desk';
  if (p.profile === 'chair' && p.role === 'stool') return 'seat';
  if (p.profile === 'chair' && p.role === 'stile') return 'leg';
  if (p.role === 'screen' || (p.kind === 'screen' && p.profile === 'laptop')) return 'display';
  return p.role;
}
const labels = {
  desk: 'Tabletop',
  mug: 'Coffee mug',
  tile: 'Floor',
  roof: 'Ceiling',
  window: 'Window',
  wall: 'Plaster',
  fixture: 'Fitting',
  laptop: 'Laptop',
  tv: 'Television',
  shelf: 'Shelving',
  bed: 'Bed',
  sofa: 'Sofa',
  table: 'Table',
  pillow: 'Pillow',
  chair: 'Chair',
  lamp: 'Lamp',
  cabinet: 'Cabinet',
  cloth: 'Textile',
};
function title(p) {
  return (
    labels[p.role] ??
    labels[p.profile] ??
    p.role.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())
  );
}

// Fraction of the local hemisphere hidden by neighbouring folds. Measure
// signed edge slopes once on the unstrained garment. Only the inward slopes
// contribute, so a flat sheet or rounded piping doesn't acquire black seams.
function shadeFolds(g) {
  const { position, normal } = g.attributes,
    idx = g.index.array;
  const slope = new Float32Array(position.count),
    count = new Uint16Array(position.count);
  for (let i = 0; i < idx.length; i++) {
    const a = idx[i],
      b = idx[i % 3 === 2 ? i - 2 : i + 1];
    const x = position.getX(b) - position.getX(a),
      y = position.getY(b) - position.getY(a),
      z = position.getZ(b) - position.getZ(a);
    const rise = x * normal.getX(a) + y * normal.getY(a) + z * normal.getZ(a);
    if (rise > 0) slope[a] += rise / Math.sqrt(x * x + y * y + z * z);
    count[a]++;
  }
  const shade = new Uint8Array(position.count);
  for (let i = 0; i < shade.length; i++)
    shade[i] = Math.round(255 * Math.min(0.56, (2.9 * slope[i]) / Math.max(1, count[i])));
  g.setAttribute('foldShade', new T.BufferAttribute(shade, 1, true));
}

// Keep both skins of each blade together. Curl the margins and let older
// leaves droop; the petiole, the root used for picking and the UVs stay put.
function shapeBlade(g, part) {
  const { position, uv } = g.attributes;
  const phase = part * 2.39996;
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i) * 2 - 1,
      v = uv.getY(i);
    const flare = Math.sin(Math.PI * v),
      wave = Math.sin(15 * v + phase + u);
    const cup = 0.011 * u * u + 0.0055 * u * wave + 0.004 * Math.exp(-35 * u * u);
    const fall = (0.019 + 0.026 * Math.sin(phase)) * v * v;
    position.setY(i, position.getY(i) + flare * cup - fall);
  }
  g.computeVertexNormals();
}

export async function loadApartment(colors) {
  const { pieces: source, lower, upper, eye, look, fov, studies, compression } = await read('flat.json');
  const buffers = new Map(),
    textures = new Map(),
    loader = new T.TextureLoader(),
    scenery = [];
  const workwear = new URL('../../content/apartment/workwear.webp', import.meta.url).href;
  const patina = new URL('../../content/apartment/patina.webp', import.meta.url).href;
  const relief = new URL('../../content/apartment/contact-relief.webp', import.meta.url).href;
  textures.set(patina, T.NoColorSpace);
  textures.set(relief, T.NoColorSpace);
  for (const p of source) {
    buffers.set(p.file, null);
    if (p.shard) continue;
    if (p.role === 'arm' && /_(Leather|Suede|Sweatshirt|Rib)$/.test(p.name)) {
      p.texture = workwear;
      p.relief = null;
      textures.set(workwear, T.NoColorSpace);
      continue;
    }
    if (p.texture) textures.set(p.texture, T.SRGBColorSpace);
    if (typeof p.relief === 'string' && p.relief) textures.set(p.relief, T.NoColorSpace);
  }
  await Promise.all([
    ...Array.from(buffers.keys(), async (file) => buffers.set(file, await read(file, compression))),
    ...Array.from(textures, async ([name, space]) => {
      const map = await loader.loadAsync(
        name === workwear || name === patina || name === relief ? name : url(name),
      );
      map.flipY = false;
      map.wrapS = map.wrapT = T.RepeatWrapping;
      map.colorSpace = space;
      map.anisotropy = 4;
      textures.set(name, map);
    }),
  ]);
  const model = new T.Group(),
    pieces = new Map(),
    fragments = new Map(),
    finishes = new Map();
  const objects = new Map(),
    slots = new Map(),
    regions = [],
    parts = [],
    view = [];
  let mirror;
  for (const p of source)
    if (!p.shard && p.profile !== 'exterior' && p.profile !== 'instrument' && !objects.has(p.object))
      objects.set(p.object, objects.size + 1);
  const key = (id) => 'src-' + String(id).padStart(2, '0');
  const layout = {
    box: [lower[1] / 100, upper[1] / 100, -upper[0] / 100, -lower[0] / 100, upper[2] / 100],
    camera: [eye[1] / 100, eye[2] / 100, -eye[0] / 100],
    focal: 800 / Math.tan(T.MathUtils.degToRad(fov * 0.5)),
    rotation: new T.Quaternion()
      .setFromEuler(new T.Euler(T.MathUtils.degToRad(look[0]), -T.MathUtils.degToRad(look[1]), 0, 'YXZ'))
      .toArray(),
    placed: {},
  };
  for (const p of source) {
    if (p.shard) continue;
    const g = geometry(p, buffers.get(p.file)),
      map = textures.get(p.texture) ?? null,
      color = new T.Color(...p.color);
    const normalMap = textures.get(p.relief) ?? null;
    if (p.profile === 'exterior') {
      if (Object.hasOwn(radiance, p.role)) {
        const city = new T.Mesh(g, exterior(p.role, map, color));
        // Opaque interior finishes write depth first. Only shade the courtyard
        // through real openings; transparent panes still draw after both.
        city.renderOrder = 2;
        city.name = p.role;
        model.add(city);
        continue;
      }
      // Native "exterior" also contains the solid stair, door jamb and
      // concrete behind the brick. These are lit, occluding, static surfaces.
      const mat = new T.MeshStandardMaterial({
        color,
        map,
        normalMap,
        metalness: p.metallic,
        roughness: p.roughness,
      });
      mat.normalScale.set(0.8, -0.8);
      if (p.role === 'bulb') mat.emissive.setRGB(2, 1.35, 0.68);
      const mesh = new T.Mesh(g, mat);
      g.computeBoundingBox();
      mesh.name = p.name;
      mesh.userData.role = p.role;
      mesh.userData.bay = p.bay;
      // The concrete backing is normally hidden by plaster, brick or parquet.
      if (p.role === 'masonryCore' || p.role === 'slabCore') mesh.renderOrder = 1;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      scenery.push(mesh);
      model.add(mesh);
      continue;
    }
    if (p.profile === 'instrument') {
      view.push({ ...p, geometry: g, map, normalMap });
      continue;
    }
    const id = objects.get(p.object),
      profile = profileOf(p),
      role = roleOf(p);
    // The glass channels attach to masonry, not to the removable tray below.
    const wallMounted = role === 'showerScreen' || role === 'channel' || role === 'jamb';
    const parent = wallMounted ? undefined : objects.get(p.support);
    const kind = p.kind === 'stone' ? 'ceramic' : p.kind === 'bread' ? 'paper' : p.kind;
    if (!regions[id - 1]) {
      regions[id - 1] = { label: title(p), profile, rect: [0, 0, 1600, 1000] };
      layout.placed[key(id)] = {
        idx: id,
        parent: parent ? key(parent) : wallMounted || profile === 'architecture' ? 'wall' : 'floor',
      };
    }
    const pane = kind === 'glass' && role !== 'bulb' && role !== 'mirror';
    // Never share emissive materials between independently switched lamps.
    const luminous =
      profile === 'lamp' &&
      (role === 'bulb' || role === 'pendant' || (role === 'shade' && kind === 'fabric'));
    const weave = weaveOf({ profile, kind, role, study: p.study }),
      parquet = role === 'tile' && kind === 'wood';
    const plant = p.study === 'plant' ? p.kind : '';
    if (plant === 'fabric') shapeBlade(g, p.part);
    g.computeBoundingBox();
    if (plant === 'wood' && g.boundingBox.max.y - g.boundingBox.min.y < 0.1 && p.color[0] > p.color[1]) {
      // Closed, copper-red stipules protect the unfurling tips of a rubber plant.
      color.setHex(0x9e4629);
    }
    if (parquet) {
      // Each board has its own staggered ends. Bind the edge distance to
      // its geometry, not a world grid that slides underneath a raised board.
      const { min, max } = g.boundingBox,
        pos = g.attributes.position;
      const uv = new T.BufferAttribute(new Uint16Array(pos.count * 2), 2, true);
      for (let i = 0; i < pos.count; i++)
        uv.setXY(i, (pos.getX(i) - min.x) / (max.x - min.x), (pos.getZ(i) - min.z) / (max.z - min.z));
      g.setAttribute('boardUV', uv);
    }
    if (weave) {
      g.setAttribute('fibreRest', g.attributes.position);
      shadeFolds(g);
    }
    const coat = !!p.study && role === 'wall';
    const porcelain = p.kind === 'ceramic' && profile === 'prop' && p.roughness < 0.4;
    const banded = role === 'vase' || role === 'mug' || role === 'mugHandle';
    const quilt = role === 'duvet' || role === 'bedding' || role === 'throw';
    if (kind === 'metal' && (role === 'pull' || role === 'pullSocket')) turnPorcelain(g, false);
    // The axis of a turned ring and the grip zone belong to the original
    // part. Share a program, but not its centre, between adjacent burners.
    const turnedMetal =
      role === 'hobRing' || role === 'hotplate' || (role === 'pull' && p.study === 'fridge');
    const wet = (p.study === 'sink' && role === 'basin') || (p.study === 'tap' && kind === 'metal');
    const detail =
      kind === 'screen'
        ? 'TOUCH_GLASS'
        : p.kind === 'bread'
          ? 'OPEN_CRUMB'
          : role === 'circuit' && map
            ? 'SOLDER_MASK'
            : role === 'cerealBox' || (role === 'cover' && p.study === 'magazine')
              ? 'OFFSET_INK'
              : role === 'bathTowel' || role === 'foldedTowel' || role === 'faceCloth' || role === 'bathMat'
                ? 'LOOP_PILE'
                : '';
    const finish = [
      p.texture,
      p.relief,
      ...p.color,
      p.metallic,
      p.roughness,
      pane,
      role === 'window',
      luminous ? id : 0,
      role === 'mirror',
      weave,
      quilt,
      parquet,
      coat,
      porcelain,
      banded,
      plant,
      turnedMetal ? p.part : 0,
      wet,
      detail,
    ].join('/');
    if (!finishes.has(finish)) {
      const mat = new T.MeshStandardMaterial({
        color,
        map,
        normalMap,
        metalness: p.metallic,
        roughness: p.roughness,
      });
      mat.normalScale.set(0.8, -0.8);
      mat.defines.APARTMENT = 1;
      if (detail) mat.defines[detail] = 1;
      if (plant === 'fabric') mat.defines.WAX_LEAF = 1;
      if (plant === 'wood') mat.defines.BARK = 1;
      if (plant === 'stone') mat.defines.POTTING_SOIL = 1;
      if (plant === 'ceramic') mat.defines.PLANTER = 1;
      if (porcelain) {
        mat.defines.FIRED_GLAZE = 1;
        mat.normalScale.set(0.28, -0.28);
        if (banded) mat.defines.PAINTED_BAND = 1;
      }
      if (coat) mat.defines.LIME_COAT = 1;
      if (p.texture === 'TGalleyCeladon.webp' || p.texture === 'TBathFaience.webp') mat.defines.CELADON = 1;
      if (p.texture === 'TBathTerrazzo.webp') mat.defines.TERRAZZO = 1;
      if (wet) mat.defines.WATER_SCALE = 1;
      if (turnedMetal) {
        mat.userData.centre = g.boundingBox.getCenter(new T.Vector3());
        mat.defines[role === 'pull' ? 'RUBBED_PULL' : role === 'hotplate' ? 'CAST_IRON' : 'TURNED_RING'] = 1;
      }
      if (role === 'mirror') mat.defines.WALL_MIRROR = 1;
      if (parquet) mat.defines.PARQUET = 1;
      if (weave) mat.defines.SOFT_WEAVE = 1;
      if (quilt) mat.defines.QUILT_GRID = 1;
      if (weave === 'down') mat.defines.DOWN_FILL = 1;
      if (weave === 'sheet') mat.defines.THIN_WEAVE = 1;
      if (weave === 'pile') mat.defines.RUG_PILE = 1;
      if (p.relief === true) mat.defines.PACKED_HEIGHT = 1;
      if (pane) {
        mat.defines.CLEAR_GLASS = 1;
        // Both interfaces of the six-millimetre window contribute to opacity.
        Object.assign(mat, {
          transparent: true,
          opacity: role === 'window' ? 0.032 : 0.16,
          depthWrite: false,
          side: T.DoubleSide,
          forceSinglePass: true,
          roughness: role === 'window' ? p.roughness : 0.11,
        });
      }
      if (luminous) {
        mat.emissive.setRGB(1, 0.55, 0.19);
        if (role === 'shade') mat.emissive.multiplyScalar(0.78);
      }
      finishes.set(finish, mat);
    }
    const b = g.boundingBox;
    const partition =
      !p.study &&
      role === 'wall' &&
      b.min.z > layout.box[2] - 0.001 &&
      b.max.z < layout.box[3] + 0.001 &&
      b.min.x >= layout.box[0] - 0.001 &&
      b.max.x <= layout.box[1] + 0.001;
    const slot = parts.push({
      id,
      role,
      kind,
      stockKind: p.kind,
      profile,
      bay: p.bay,
      partition,
      apartment: true,
      weave,
      nativePart: p.part,
      nativeObject: p.object,
      study: p.study,
      motion: studies?.[p.study],
    });
    slots.set(p.part, slot);
    pieces.set(slot, { geometry: g, material: finishes.get(finish) });
    if (role === 'mirror') mirror = vanityMirror(slot, b);
  }
  for (const p of source)
    if (p.shard) {
      const slot = slots.get(p.part);
      const g = geometry(p, buffers.get(p.file));
      g.setAttribute('partId', new T.BufferAttribute(new Uint16Array(p.vertices).fill(slot), 1));
      g.setAttribute('outside', new T.BufferAttribute(new Uint8Array(p.vertices).fill(1), 1));
      // A secondary strip replaces its parent on a later blow. Adding both
      // to the first release would double the oak mass and overlap colliders.
      if (p.parentShard != null) {
        const parent = source[p.parentShard];
        if (!parent?.fragment || parent.part !== p.part) throw Error('Invalid fragment parent: ' + p.name);
        (parent.fragment.userData.children ??= []).push(g);
      } else {
        if (!fragments.has(slot)) fragments.set(slot, []);
        fragments.get(slot).push(g);
      }
      p.fragment = g;
    }
  const turned = new Set([
    'vase',
    'dish',
    'plate',
    'saucer',
    'basin',
    'toilet',
    'crock',
    'tumbler',
    'fruitDish',
    'oatBowl',
  ]);
  for (const [index, { material, geometry }] of pieces) {
    if (!material.defines.FIRED_GLAZE && !material.defines.PLANTER && !material.defines.OPEN_CRUMB) continue;
    const { role } = parts[index - 1],
      smooth = turned.has(role) || !!material.defines.PLANTER;
    if (smooth) turnPorcelain(geometry, role === 'vase');
    const cuts = fragments.get(index);
    if (cuts) exposeCuts(geometry, cuts, smooth);
  }
  addOvenLining(parts, pieces, fragments);
  const light = apartmentLight(model, layout.box);
  for (const { material } of scenery) material.onBeforeCompile = light.shade;
  function material(source, shared, helpers) {
    const mat = studioMaterial(source, shared, helpers),
      base = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader) => {
      base(shader);
      light.shade(shader);
      if (source.userData.centre) shader.uniforms.finishCentre = { value: source.userData.centre };
      if (mat.defines.CELADON || mat.defines.TERRAZZO || mat.defines.WATER_SCALE)
        shader.uniforms.patinaMap = { value: textures.get(patina) };
      if (mat.defines.LOOP_PILE || mat.defines.OPEN_CRUMB || mat.defines.TOUCH_GLASS)
        shader.uniforms.contactRelief = { value: textures.get(relief) };
      if (mat.defines.WALL_MIRROR) mirror.shade(shader);
    };
    return mat;
  }
  const studio = {
    model,
    pieces,
    fragments,
    material,
    view,
    scenery,
    continuous: true,
    prepare: light.prepare,
    updateLight: light.update,
    reflect: light.reflect(mirror),
  };
  return {
    world: { title: 'Rage Room', layout, recipe: { colors, parts }, regions },
    media: { model, studio, empty: textures.get('TDuskVault.webp') },
  };
}
