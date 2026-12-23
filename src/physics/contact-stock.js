import * as T from 'three';
import R from '@dimforge/rapier3d-compat';

// Effective bulk densities for contact hulls, in kg/m³. The volumes include
// the air inside hollow fittings and upholstery, not just the visible skin.
const glass = { density: 2460, grip: 0.24, bounce: 0.17, drag: 0.12, spinDrag: 0.83 };
const materials={
  wax:{density:905,grip:.69,bounce:.032,drag:.38,spinDrag:2.13},
  fabric: { density: 74, grip: 0.86, bounce: 0.015, drag: 1.5, spinDrag: 4.7 },
  paper: { density: 240, grip: 0.5, bounce: 0.034, drag: 1.14, spinDrag: 2.7 },
  bread: { density: 180, grip: 0.73, bounce: 0.045, drag: 0.77, spinDrag: 3.2 },
  citrus: { density: 855, grip: 0.64, bounce: 0.075, drag: 0.43, spinDrag: 2.35 },
  metal: { density: 1650, grip: 0.29, bounce: 0.26, drag: 0.1, spinDrag: 0.74 },
  plastic: { density: 540, grip: 0.37, bounce: 0.32, drag: 0.26, spinDrag: 1.04 },
  glass,
  screen: glass,
  ceramic: { density: 2300, grip: 0.33, bounce: 0.19, drag: 0.13, spinDrag: 0.92 },
  stone: { density: 1810, grip: 0.71, bounce: 0.068, drag: 0.14, spinDrag: 1.78 },
  wood: { density: 640, grip: 0.48, bounce: 0.14, drag: 0.17, spinDrag: 1.22 },
};
export const stock = (p) => materials[p.stockKind ?? p.kind] ?? materials.wood;

const vessels = {
  mug: 0.34,
  vase: 0.72,
  bottle: 0.58,
  tumbler: 0.24,
  dish: 0.18,
  saucer: 0.18,
  sidePlate: 0.32,
  oatBowl: 0.32,
  plate: 0.48,
  fruitDish: 0.78,
};
const weights = {
  ...vessels,
  remoteCase: 0.13,
  routerCase: 0.39,
  cerealBox: 0.39,
  budPot: 0.074,
  teaspoon: 0.028,
  utensil: 0.028,
  baton: 0.245,
  playingCard: 0.002,
};

// Apply exceptions once, before any cuts. A safety margin on thin proxies
// (notably panes and paper) is for collision only, never extra material.
export function bodyWeight(p, kg) {
  if (Object.hasOwn(weights, p.role)) return weights[p.role];
  // The folded wire frame encloses mostly air, especially across the temples.
  if (p.study === 'glasses') return p.role === 'lens' ? 0.0065 : 0.0042;
  // The envelope of a whole orange (or a half) is an ellipsoid, not a box.
  if (p.stockKind === 'citrus' && p.role !== 'pulp')
    return (Math.PI / 6) * p.size.x * p.size.y * p.size.z * materials.citrus.density;
  if (p.role === 'housing' && p.profile === 'tv') return 6.7;
  if (p.role === 'base' && (p.profile === 'monitor' || p.profile === 'laptop')) return 1.46;
  const { x, y, z } = p.size,
    bounds = x * y * z;
  if (p.role === 'circuit') return T.MathUtils.clamp(bounds * 1600, 0.009, 0.28);
  return T.MathUtils.clamp(Math.min(kg, bounds * stock(p).density), 0.002, 260);
}

export function surface(shape, s) {
  shape.setFriction(s.grip);
  shape.setRestitution(s.bounce);
  shape.setRestitutionCombineRule(R.CoefficientCombineRule.Min);
}

export function weigh(body, kg) {
  const count = body.numColliders();
  let mass = 0;
  for (let i = 0; i < count; i++) mass += body.collider(i).mass();
  if (kg === mass) return;
  for (let i = 0; i < count; i++) {
    const c = body.collider(i);
    c.setMass(count === 1 ? kg : (kg * c.mass()) / mass);
  }
  // Rapier otherwise waits until the next world step, after the first impulse.
  body.recomputeMassPropertiesFromColliders();
}

// Raked chair backs, posts and an open laptop lid enclose mostly air in
// their axis-aligned boxes. Keep the extreme vertices in 26 directions,
// as in the native import, without sending thousands of UV duplicates.
const peaks = new Float64Array(26),
  points = new Float32Array(26 * 3),
  v = new T.Vector3();
export function obliqueHull(p, scale) {
  const { position } = p.mesh.geometry.attributes;
  peaks.fill(-Infinity);
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i).applyMatrix4(p.fit).sub(p.center);
    let k = 0;
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++) {
          if (!x && !y && !z) continue;
          const d = v.x * x + v.y * y + v.z * z;
          if (d > peaks[k]) {
            peaks[k] = d;
            v.toArray(points, k * 3);
          }
          k++;
        }
  }
  for (let i = 0; i < points.length; i++) points[i] *= scale;
  return R.ColliderDesc.convexHull(points.slice());
}

const center = new T.Vector3(),
  arm = new T.Vector3(),
  push = new T.Vector3();
export function limitMotion(body, maximum) {
  body.linvel(push);
  if (push.lengthSq() > maximum * maximum) body.setLinvel(push.setLength(maximum), true);
  body.angvel(push);
  if (push.lengthSq() > 22 * 22) body.setAngvel(push.setLength(22), true);
}

// Native middle-strength stroke in metres. The impulse is bounded for a
// playing card, and tends to a fixed momentum (not velocity) for a heavy case.
export function pointImpulse(body, p, hit, radius) {
  const mass = body.mass(),
    heavy = hit.tool === 'mallet',
    pry = hit.tool === 'pry';
  const speed = heavy
    ? Math.min(5.85, 8.4 / (0.76 + mass))
    : pry
      ? Math.min(2.35, 4.1 / (0.68 + mass))
      : hit.tool === 'drill'
        ? 0.24
        : hit.tool === 'saw'
          ? Math.min(6.1, 6.4 / (0.52 + mass))
          : Math.min(3.92, (2.08 * 0.72) / (0.38 + mass));
  body.worldCom(center);
  arm.subVectors(hit.point, center).clampLength(0, radius).add(center);
  if (pry) push.set(hit.nx, 1.45, hit.nz);
  else if (hit.tool === 'saw') push.set(hit.nx - 0.23 * hit.nz, 0.59, hit.nz + 0.23 * hit.nx);
  else if (heavy && hit.inward) push.copy(hit.inward);
  else push.set(-hit.nx, 0.21, -hit.nz);
  push.setLength(mass * speed * (p.kind === 'fabric' ? 0.38 : 1) * Math.sqrt(p.motion?.kick ?? 1));
  body.applyImpulseAtPoint(push, arm, true);
  limitMotion(body, 6.4);
}
