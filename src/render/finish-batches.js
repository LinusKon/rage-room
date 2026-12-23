import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isIdentity } from './surface-bounds.js';

// Keep the original meshes for picking and Rapier. The render copy batches
// only rigid, fixed finishes; a raised board or a cut leaves it immediately.
export function finishBatches(parts,actors,winter=false) {
  const smallStock=new Set(['cap','bauble','chain','wire','anchor','drawer','ribbon',
      'tag','pendantCord','prepLeg','board','trunk','hook','star','fitting','panel','paper','bow','vessel','produce']);
    const sections=new Map(),
    updates = [];
  const fixedRoles = new Set(['tile', 'screed', 'roof', 'wall', 'fixture']);
  const rigidRoles = new Set(['body', 'rail', 'leg', 'base', 'board', 'splashback', 'entryTrim', 'volume']);
  for (const p of parts) {
    if (
      !p?.apartment ||
      p.weave ||
      p.base.transparent ||
      p.mesh.children.length ||
      !isIdentity(p.mesh.matrix)
    )
      continue;
    const building = p.profile === 'architecture';
    const w=p.winter;
    const small=p.mesh.geometry.attributes.position.count<=1280&&!p.base.hasOwnProperty('onBeforeRender');
    const cabinet=winter&&p.profile==='cabinet'&&small;
    if(w){
      if(!small||!smallStock.has(w.type)||w.lights||w.key.startsWith('clock-')||w.key.startsWith('party-'))continue;
    }else if(!cabinet&&!(building?fixedRoles:rigidRoles).has(p.role))continue;
    const m = p.base,
      oak = m.defines.PARQUET;
    const material = oak ? [m.map.id, m.normalMap?.id, m.roughness, m.metalness].join(':') : m.id;
    // Window frames, rails and leaves share their original material and
    // part IDs. Never bridge movable objects, or opposite sides of a room.
    const zone = building
      ? `${Math.floor(p.center.z / 1.8)}:${p.role === 'wall' || p.role === 'fixture' ? Math.sign(p.center.x) : 0}`
      : p.id;
    const key=w?['winter',material,p.mesh.geometry.attributes.outside.array.BYTES_PER_ELEMENT,
      Math.floor((p.center.x+2.32)/3),Math.floor((p.center.z+6.2)/3)].join('/'):
      [building,cabinet?'case':p.role,material,zone].join('/');
    if (!sections.has(key)) sections.set(key, []);
    sections.get(key).push(p);
  }
  for (const group of sections.values()) {
    if (group.length < 3) continue;
    const stock = group.map((p) => p.mesh.geometry);
    const original = group[0].base,
      geometry = mergeGeometries(stock);
    let material = original;
    if (original.defines.PARQUET) {
      // Preserve each board's linear tint without a separate uniform change.
      const rgb = new Float32Array(geometry.attributes.position.count * 3);
      let k = 0;
      for (const { mesh, base } of group) {
        for (let i = 0; i < mesh.geometry.attributes.position.count; i++, k += 3) base.color.toArray(rgb, k);
      }
      geometry.setAttribute('color', new T.BufferAttribute(rgb, 3));
      material = original.clone();
      material.color.setScalar(1);
      material.vertexColors = true;
      material.defines = { ...original.defines };
      material.onBeforeCompile = original.onBeforeCompile;
      material.customProgramCacheKey = original.customProgramCacheKey;
    }
    geometry.computeBoundingBox();
    const mesh = new T.Mesh(geometry, material);
    mesh.renderOrder = group[0].profile === 'architecture' ? 0 : -1;
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = mesh.receiveShadow = true;
    actors.add(mesh);
    const mounted = new Uint8Array(group.length).fill(1);
    updates.push(() => {
      let dirty = false;
      for (let i = 0; i < group.length; i++) {
        const p = group[i],
          part = p.mesh,
          g = stock[i];
        const present=!p.ash&&!p.shards&&(part.visible||!!part.userData.batch);
        const fixed = Number(
          present &&
            !p.loose &&
            !p.free&&!p.winter?.springing&&
            !p.moved &&
            part.geometry === g &&
            !part.children.length &&
            !g.attributes.compression &&
            isIdentity(part.matrix),
        );
        part.userData.batch = fixed ? mesh : null;
        part.visible = present && !fixed;
        if (fixed !== mounted[i]) {
          mounted[i] = fixed;
          dirty = true;
        }
      }
      if (!dirty) return;
      // Page in the original triangles on undo, not a new copy of every
      // static vertex channel. Index revisions also invalidate cached shadows.
      let start = 0,
        end = 0;
      const dst = geometry.index.array;
      for (let i = 0; i < stock.length; i++) {
        // A remeshed wall can have a completely different vertex count.
        // Offsets always refer to the immutable, merged rest geometry.
        const g = stock[i],
          indices = g.index.array;
        if (mounted[i]) for (let j = 0; j < indices.length; j++) dst[end++] = start + indices[j];
        start += g.attributes.position.count;
      }
      geometry.setDrawRange(0, end);
      geometry.index.needsUpdate = true;
      mesh.visible = end > 0;
    });
  }
  return () => {
    for (const update of updates) update();
  };
}
