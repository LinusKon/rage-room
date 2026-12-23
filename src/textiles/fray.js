import * as T from 'three';
import {catchLamps} from '../christmas/loose-light.js';
import { createRng } from '../util/rng.js';
import { isAssembly, isCloth, isDown } from '../physics/joints.js';

// Clip caps have their own vertex indices. Cancel interior triangle edges, then match the
// two copies of each perimeter segment in the original scan, before either part moves.
function sharedRims(batch) {
  const pending = new Map(),
    rims = new Map();
  for (const p of batch) {
    if (!p.buffer || (p.kind !== 'wood' && p.kind !== 'fabric')) continue;
    const {
      attributes: { position: v, outside },
      index: { array: index },
    } = p.mesh.geometry;
    const edges = new Set(),
      n = v.count;
    for (let i = 0; i < index.length; i += 3) {
      if (outside.getX(index[i])) continue;
      for (let j = 0; j < 3; j++) {
        const a = index[i + j],
          b = index[i + ((j + 1) % 3)];
        const edge = a < b ? a * n + b : b * n + a;
        if (!edges.delete(edge)) edges.add(edge);
      }
    }
    const list = [];
    rims.set(p, list);
    for (const edge of edges) {
      const a = Math.floor(edge / n),
        b = edge % n;
      // Half-millimetre bins tolerate rounding in the two independently clipped halves.
      const x = Math.round((v.getX(a) + v.getX(b)) * 1000),
        y = Math.round((v.getY(a) + v.getY(b)) * 1000);
      const z = Math.round((v.getZ(a) + v.getZ(b)) * 1000),
        key = (x * 262144 + y) * 262144 + z;
      const mate = pending.get(key);
      if (!mate) {
        pending.set(key, { p, a, b });
        continue;
      }
      if (mate.p === p) continue;
      list.push({ a, b, other: mate.p });
      rims.get(mate.p).push({ a: mate.a, b: mate.b, other: p });
      pending.delete(key);
    }
  }
  return rims;
}

// A single instanced draw for both sides of broken joints. No extra physics bodies. Cache the
// topology only after a break; on undo the current loose flags alone determine the visible rims.
export function createFray(scene, groups) {
  const winter=scene.userData.christmas;
  const limit=3072,
    cache = new WeakMap(),
    moving = [];
  const up = new T.Vector3(0, 1, 0),
    start = new T.Vector3(),
    end = new T.Vector3(),
    point = new T.Vector3();
  const normal = new T.Vector3(),
    dir = new T.Vector3(),
    size = new T.Vector3(),
    rotation = new T.Quaternion();
  const grain = new T.Vector3();
  const local = new T.Matrix4(),
    world = new T.Matrix4(),
    color = new T.Color();
  let mesh,
    poses,
    dirty = false;
  function allocate() {
    const material=catchLamps(new T.MeshStandardMaterial({roughness:.94,flatShading:true}),winter);
    mesh = new T.InstancedMesh(new T.ConeGeometry(0.5, 1, 5), material, limit);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    poses = new Float32Array(limit * 16);
    scene.add(mesh);
  }
  if(winter){allocate();mesh.setColorAt(0,color)}
  function attach(p,rim){
    const { position, normal: normals, compression } = p.mesh.geometry.attributes;
    const soft = p.kind === 'fabric',
      cloth = isCloth(p),
      down = isDown(p),
      mobile = p.loose || isAssembly(p),
      first = mesh.count;
    for (const { a, b, other } of rim) {
      if(winter&&!p.loose&&p.mesh.geometry.attributes.outside?.getX(a)===-2)continue;
      if (!p.loose && other && (!other.loose || (isAssembly(p) && other.kind !== p.kind))) continue;
      start.fromBufferAttribute(position, a);
      end.fromBufferAttribute(position, b);
      if (compression) {
        start.add(point.fromBufferAttribute(compression, a));
        end.add(point.fromBufferAttribute(compression, b));
      }
      const rng = createRng(p.index * 13477 + a * 7919 + b);
      const count = Math.floor(start.distanceTo(end) * (soft?89:winter?118:98) + rng());
      if (!count) continue;
      normal.fromBufferAttribute(normals, a).add(dir.fromBufferAttribute(normals, b)).normalize();
      // A snapped board leaves bundles along the grain, not needles radiating
      // uniformly from every cut. A rip parallel to the grain leaves shorter fuzz.
      const across = !soft && p.axis != null ? normal.getComponent(p.axis) : 0;
      grain.set(0, 0, 0);
      if (across) grain.setComponent(p.axis, Math.sign(across));
      for (let i = 0; i < count && mesh.count < limit; i++) {
        const tuft = soft && !cloth && rng() < (down ? 0.16 : 0.33);
        const width = tuft ? 0.008 + 0.012 * rng() : soft ? 0.0011 + 0.0016 * rng() : winter ? .0007+.0021*rng()**2 : .0015+.006*rng();
        const along = Math.abs(across);
        const length = soft
          ? tuft
            ? 0.009 + 0.016 * rng()
            : 0.009 + 0.04 * rng() ** 2
          : winter ? .004+(.006+.021*along)*rng()**2.2 : .006+(.018+.056*along)*rng()**2;
        dir
          .set(rng() - 0.5, rng() - (soft ? 0.82 : 0.5), rng() - 0.5)
          .multiplyScalar(soft ? 1.5 : 0.61)
          .add(normal)
          .addScaledVector(grain, 2.3 * along)
          .normalize();
        point.lerpVectors(start, end, (i + rng()) / count).addScaledVector(dir, length * 0.27);
        rotation.setFromUnitVectors(up, dir);
        size.set(width, length, width * (soft ? 0.85 : 0.48));
        local.compose(point, rotation, size);
        if (mobile) local.toArray(poses, mesh.count * 16);
        else mesh.setMatrixAt(mesh.count, world.multiplyMatrices(p.fit, local));
        color
          .setHex(cloth ? 0x887f79 : down ? 0xe7e1d7 : soft ? 0xf3deb0 : rng()<.25 ? (winter?0xa9713c:0x935226) : winter?0xe9c591:0xe7ae69)
          .multiplyScalar(0.61 + 0.53 * rng());
        mesh.setColorAt(mesh.count++, color);
      }
      if (mesh.count >= limit) break;
    }
    if (mobile && first < mesh.count)
      moving.push({ p, first, end: mesh.count, pose: new T.Matrix4().multiplyScalar(0) });
  }
  function rebuild() {
    moving.length = 0;
    if (mesh) mesh.count = 0;
    for (const batch of groups.values()) {
      if (!batch.some((p) => p.loose && (p.buffer || p.shards) && (p.kind === 'wood' || p.kind === 'fabric')))
        continue;
      if (!cache.has(batch)) cache.set(batch, sharedRims(batch));
      for (const p of batch) {
        if (!p.shards || (p.kind !== 'wood' && p.kind !== 'fabric')) continue;
        if (!mesh) allocate();
        for (const child of p.shards) {
          const rim = child.mesh.geometry.userData.rim;
          if (rim) attach(child, rim);
          if (mesh.count === limit) return;
        }
      }
      for (const [p, rim] of cache.get(batch)) {
        if (p.shards || !rim.length) continue;
        if (!mesh) allocate();
        attach(p, rim);
        if (mesh.count === limit) return;
      }
    }
  }
  function draw(visible) {
    if (!visible) {
      if (mesh) mesh.visible = false;
      return;
    }
    if (dirty) {
      rebuild();
      dirty = false;
      if (mesh?.count) {
        mesh.instanceColor.needsUpdate = true;
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    if (!mesh) return;
    mesh.visible = mesh.count > 0;
    for (const { p, first, end, pose } of moving) {
      if (pose.equals(p.mesh.matrix)) continue;
      pose.copy(p.mesh.matrix);
      for (let i = first; i < end; i++)
        mesh.setMatrixAt(i, world.multiplyMatrices(pose, local.fromArray(poses, i * 16)));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return {
    draw,
    invalidate() {
      dirty = true;
    },
  };
}
