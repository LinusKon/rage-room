import * as T from 'three';
import { expand, refine, refinedGeometry } from '../render/refine.js';

import {dish} from './contact-door-dent.js';
import {strikeProfile} from './contact-strike-profile.js';
import {sheetContact,pressSheet} from '../christmas/metal-set.js';
function press(geometry, wear, { origin, dir }, radius, stage) {
  const { position, normal } = geometry.attributes;
  const depth = radius * (0.18 + 0.035 * Math.min(4, stage)),
    r2 = radius * radius;
  const point = new T.Vector3(),
    offset = new T.Vector3(),
    n = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    const q = offset.subVectors(point, origin).lengthSq() / r2;
    if (q >= 1 || wear[i] >= 1) continue;
    // Compact bowl with an outward crease, joining the untouched panel at
    // zero slope. Work hardening bounds repeated blows at the same spot.
    const strength = depth * (1 - wear[i]),
      height = strength * (1 - 3 * q) * (1 - q) ** 2;
    wear[i] += 0.45 * (1 - q);
    point.addScaledVector(dir, height);
    position.setXYZ(i, point.x, point.y, point.z);
    // Transform the authored normal by the cofactor of I + dir ⊗ grad(height).
    // Re-averaging face normals here would light the two UV islands differently.
    const gradient = offset.multiplyScalar((2 * strength * (1 - q) * (9 * q - 5)) / r2);
    n.fromBufferAttribute(normal, i);
    const facing = n.dot(dir);
    n.multiplyScalar(1 + dir.dot(gradient))
      .addScaledVector(gradient, -facing)
      .normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  position.needsUpdate = normal.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

export function createDents() {
  const changed = new Map();
  function hit({ mesh, fit }, strike) {
    if (!strike.dent) {
      // Replay may run after the piece has moved or fallen.
      const inverse = fit.clone().invert();
      strike.dent = {
        origin: strike.point.clone().applyMatrix4(inverse),
        dir: strike.inward.clone().transformDirection(inverse),
      };
    }
    if(strike.drive&&strike.dent.sheet===undefined)
      strike.dent.sheet=sheetContact(mesh,strike,strikeProfile(strike.tool==='mallet'?'hammer':'bat','metal'));
    const sheet=strike.dent.sheet;
    const previous = mesh.geometry,
      { position } = previous.attributes;
    let state = changed.get(mesh);
    if (!state) {
      const bounds = previous.boundingBox ?? new T.Box3().setFromBufferAttribute(position);
      const size = bounds.getSize(new T.Vector3());
      const radius = Math.min(0.076, 0.4 * Math.max(size.x, size.y, size.z));
      state = { original: previous, radius, wear: null };
      changed.set(mesh, state);
    }
    const added = position.count - state.original.attributes.position.count;
    const budget = Math.min(4096, 16384 - added);
    const mid = new T.Vector3();
    // Test the edge's bounding ball so even a strike inside a long triangle is found.
    const patch =
      budget > 0 &&
      refine(
        previous,
        sheet?.pitch??state.radius/6,
        budget,
        (v, w, squared) =>
          mid.lerpVectors(v, w, 0.5).distanceToSquared(strike.dent.origin) <
          ((sheet?.reach??state.radius)+Math.sqrt(squared)*.5)**2,
      );
    if (!state.wear || (patch && patch.parents.length)) {
      const geometry = refinedGeometry(previous, patch);
      state.wear = state.wear
        ? expand(state.wear, patch.parents)
        : new T.BufferAttribute(new Float32Array(geometry.attributes.position.count), 1);
      mesh.geometry = geometry;
      if (previous !== state.original) previous.dispose();
    }
    if(sheet)pressSheet(mesh.geometry,state.wear.array,sheet,dish);
    else press(mesh.geometry,state.wear.array,strike.dent,state.radius,strike.stage??1);
  }
  function clear() {
    for (const [mesh, { original }] of changed) {
      mesh.geometry.dispose();
      mesh.geometry = original;
    }
    changed.clear();
  }
  return { hit, clear };
}
