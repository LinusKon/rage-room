import * as T from 'three';
import {catchLamps} from '../christmas/loose-light.js';
import { createRng } from '../util/rng.js';
import { boardCuts } from './timber.js';

// Show the ragged top edges of the upcoming transverse break. Grow the
// opening from the damaged fibres rather than drawing a straight saw line.
function score(season,part, hit, positions, colors, indices) {
  const box = part.mesh.geometry.boundingBox,
    along = part.axis;
  const scale = new T.Vector3().setFromMatrixScale(part.mesh.matrix);
  const cuts = boardCuts(part, hit, box, scale);
  const top = box.max.y + 0.00045,
    deep = hit.stage >= 3 || hit.timber.floor;
  const width = deep ? 0.0048 : 0.0023,
    reach = deep ? 0.58 : 0.128;
  const point = new T.Vector3();
  for (const cut of cuts) {
    const { axis, levels, origin, v } = cut;
    let prior = -1;
    for (let i = -1; i <= levels.length; i++) {
      const at =
        i < 0
          ? box.min.getComponent(axis) + 0.004
          : i === levels.length
            ? box.max.getComponent(axis) - 0.004
            : levels[i];
      const s = at - origin.getComponent(axis);
      if (Math.abs(s) > reach) continue;
      const h = cut.offset(s, v.y * (top - origin.y), true);
      const w = width * (1 - (0.8 * Math.abs(s)) / reach);
      const j = positions.length / 3;
      for (const edge of [-1, 0, 0.57, 1]) {
        point
          .copy(origin)
          .setComponent(axis, at)
          .setComponent(along, origin.getComponent(along) + h + w * edge);
        point.y = top + (edge === 1 ? 0.0017 : edge === -1 ? 0.0006 : 0);
        positions.push(point.x, point.y, point.z);
        if(edge===1)season?colors.push(.31,.185,.082):colors.push(.91,.55,.22);
        else if (edge === -1) colors.push(0.28, 0.105, 0.027);
        else colors.push(0.026, 0.009, 0.004);
      }
      if (prior >= 0)
        for (let k = 0; k < 3; k++)
          indices.push(prior + k, j + k, prior + k + 1, prior + k + 1, j + k, j + k + 1);
      prior = j;
    }
  }
}

// Leave the roots of torn strips in the wood. They move with the member until
// it splits; the loose chips are separate Rapier bodies in the debris pool.
export function createSplinters(season=false) {
  const pieces = [],
    material=catchLamps(new T.MeshStandardMaterial({
      vertexColors:true,side:T.DoubleSide,flatShading:true,roughness:.87,
    }),season);
  const along = new T.Vector3(),
    across = new T.Vector3(),
    base = new T.Vector3(),
    p = new T.Vector3();
  const color = new T.Color();
  function discard(mesh) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }
  function attach(parent, positions, colors, indices) {
    if (!indices.length) return;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    g.setIndex(indices);
    const mesh = new T.Mesh(g, material);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    pieces.push(mesh);
    if (pieces.length > 24) discard(pieces.shift());
  }
  // Projecting a mark onto the old, flat mesh would leave fibres floating
  // in the hole. Root each tapered strand in an actual curled cap vertex.
  function strands({ mesh, axis }, hit) {
    const {
      userData,
      attributes: { position, normal },
    } = mesh.geometry;
    if (userData.torn !== hit.timber) return;
    const positions = [],
      colors = [],
      indices = [],
      rng = createRng(hit.seed ^ 1361);
    for (const { a } of userData.rim) {
      base.fromBufferAttribute(position, a);
      if (base.y < 0.001 || rng() < 0.34) continue;
      const sign = Math.sign(normal.getComponent(a, axis)),
        length = sign * (0.012 + rng() * 0.048);
      const lift = 0.004 + 0.015 * rng(),
        width = 0.0008 + 0.0017 * rng(),
        i = positions.length / 3;
      color.set(rng() < 0.5 ? 0xcb8e4d : 0xefbd7e);
      for (const edge of [-1, 1, 0]) {
        p.copy(base);
        if (edge) p.setComponent(2 - axis, base.getComponent(2 - axis) + edge * width);
        else {
          p.setComponent(axis, base.getComponent(axis) + length);
          p.y += lift;
        }
        positions.push(p.x, p.y, p.z);
        colors.push(color.r, color.g, color.b);
      }
      indices.push(i, i + 1, i + 2);
    }
    attach(mesh, positions, colors, indices);
  }
  function mark(part,hit,bed){
    const { localPoint: point, localNormal: n, stage } = hit;
    if (hit.timber?.floor && part.shards) {
      if (stage === 2) for (const leaf of part.shards) strands(leaf, hit);
      return;
    }
    if (part.loose || (stage < 2 && !hit.timber) || hit.rehit || hit.cut) return;
    along.set(0, 0, 0).setComponent(part.axis, 1).projectOnPlane(n);
    if (along.lengthSq() < 0.1) return;
    along.normalize();
    across.crossVectors(along, n).normalize();
    const rng = createRng(hit.seed ^ 1361),
      level = hit.tool === 'mallet' ? 3 : Math.min(stage, 4),
      count = 6 + level * 3;
    const positions = [],
      colors = [],
      indices = [],
      box = part.mesh.geometry.boundingBox;
    if (hit.timber && n.y > 0.8 && stage > 1) score(season,part, hit, positions, colors, indices);
    const probe=!bed&&part.bored&&new T.Mesh(part.mesh.geometry,material);
    const cast = probe && new T.Raycaster(new T.Vector3(), n.clone().negate(), 0, 0.073),
      faces = [];
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1,
        sign = rng() < 0.5 ? -1 : 1;
      const length=(season?.015+.031*rng():.024+.048*rng())*(.68+.24*level),
        width=season?.0006+rng()*.0017:.0014+rng()*.0036;
      const lift = (0.002 + 0.006 * rng()) * level;
      base
        .copy(point)
        .addScaledVector(along, -sign * length * (0.35 + rng()))
        .addScaledVector(across, side * (0.002 + rng() * 0.009) * level);
      if (box.distanceToPoint(base) > 0.001) continue;
      if (probe) {
        // Root each splinter in the actual recess, including off-centre hits.
        cast.ray.origin.copy(base).addScaledVector(n, 0.035);
        faces.length = 0;
        const face = cast.intersectObject(probe, false, faces)[0];
        if (!face) continue;
        base.copy(face.point);
      }else if(bed)base.copy(bed(base).bed);
      const start = positions.length / 3;
      color.set(season?(i%3?0xb8955a:0xdcc08a):i%3?0xd29961:0xf0c28b).multiplyScalar(season?.63+rng()*.37:.65+rng()*.45);
      for (const t of [0, 0.62, 1]) {
        for (const edge of [-1, 1]) {
          p.copy(base)
            .addScaledVector(along, t * length * sign)
            .addScaledVector(across, edge * width * (1 - 0.96 * t) + side * lift * 0.26 * t)
            .addScaledVector(n, lift * t * t - 0.001 + edge * 0.0006);
          positions.push(p.x, p.y, p.z);
          colors.push(color.r, color.g, color.b);
        }
      }
      for (let j = start; j < start + 4; j += 2) indices.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
    }
    attach(part.mesh, positions, colors, indices);
  }
  function clear() {
    for (const mesh of pieces) discard(mesh);
    pieces.length = 0;
  }
  return { mark, clear };
}
