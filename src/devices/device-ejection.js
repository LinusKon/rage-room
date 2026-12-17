import { Vector3 } from 'three';
import { createRng } from '../util/rng.js';

// The joint solver has already made exactly these bodies dynamic. Replace the
// generic impact only on newly separated parts, never on debris or replay.
export function ejectDevice(world, item, hit) {
  const { study, batch, source } = item;
  if (!hit.deviceRelease?.length || !['laptop', 'remote', 'router', 'tv'].includes(study)) return;
  if (study === 'tv' && !hit.film) return;
  const rng = createRng(hit.seed),
    at = new Vector3(),
    velocity = new Vector3(),
    spin = new Vector3();
  const carrier = batch.find(
    (q) => q.role === (study === 'laptop' ? 'base' : study === 'router' ? 'routerCase' : 'remoteCase'),
  );
  const { kick = 1, lift = 1, spread = 1 } = hit.motion ?? source.motion ?? {};
  const axis = study === 'tv' ? item.panel.frame.n.clone().transformDirection(source.mesh.matrix) : null;
  function eject(q) {
    if (!q.loose) return;
    const b = world.getRigidBody(q.handle);
    b.translation(at);
    if (axis) {
      const glass = q.kind === 'screen',
        guide = q.role === 'lightGuide';
      if (!glass && !guide && q.role !== 'backlight') return;
      const mobility = glass ? Math.max(0.55, Math.min(1.5, 0.14 / q.size.length())) : 0.35;
      const peel = glass ? (0.69 + 0.27 * rng()) * Math.max(0.9, mobility) : guide ? 0.52 : 0.39;
      velocity.subVectors(at, hit.point).projectOnPlane(axis).normalize();
      spin.crossVectors(velocity, axis).multiplyScalar((3 + 7 * rng()) * mobility);
      velocity.multiplyScalar((0.12 + 0.25 * rng()) * mobility * spread).addScaledVector(axis, peel * kick);
      velocity.y -= glass ? 0.24 + 0.33 * rng() : 0.2;
      // Nested tabs otherwise start inside the collision skins of both
      // neighbours and can permanently jam the exposed circuit board.
      b.setTranslation(at.addScaledVector(axis, glass ? 0.046 : guide ? 0.032 : 0.021), true);
    } else if (study === 'laptop') {
      const cover = q.role === 'lid' || q.role === 'hinge' || q.kind === 'screen';
      const keys = q.role === 'keyrow' || (q.role === 'body' && at.y > carrier.center.y);
      velocity.subVectors(at, carrier.center);
      if (cover) {
        const pin = batch.find((p) => p.role === 'hinge');
        if (pin) velocity.addScaledVector(spin.subVectors(pin.center, carrier.center), 2);
      }
      velocity.x += (rng() - 0.5) * (keys ? 0.12 : 0.04);
      velocity.z += (rng() - 0.5) * (keys ? 0.12 : 0.04);
      velocity.y = 0;
      velocity.setLength((keys ? 1.16 : cover ? 1.59 : q.role === 'keyboardDeck' ? 1.12 : 0.92) * spread);
      spin.set(velocity.z, 0, -velocity.x).setLength(keys ? 11 : 4);
      velocity.y = (keys ? 1.45 : cover ? 1.06 : q.role === 'keyboardDeck' ? 0.87 : 1.01) * lift;
    } else {
      const cap = q.role === 'key' || q.role === 'dial' || q.role === 'indicator';
      const pcb = q.role === 'circuit' || q.role === 'chip' || q.role === 'shield';
      const pad = q.role === 'contactPad',
        shell = q.role === 'remoteCase' || q.role === 'batteryCover';
      const d = Math.max(0, at.distanceTo(hit.point) - q.size.length() * 0.35);
      const reach = 1 / (1 + (d * d) / (study === 'router' ? 0.003 : 0.0018));
      const factor = (0.44 + 0.68 * reach) * (0.87 + 0.25 * rng());
      velocity.subVectors(at, cap ? hit.point : carrier.center);
      velocity.y = 0;
      velocity.normalize();
      velocity.x += (rng() - 0.5) * (cap ? 1.04 : 0.36);
      velocity.z += (rng() - 0.5) * (cap ? 1.04 : 0.36);
      velocity.setLength((cap ? 0.77 : pcb ? 0.19 : pad ? 0.31 : shell ? 0.62 : 0.47) * spread);
      spin.set(velocity.z, rng() - 0.5, -velocity.x).setLength((cap ? 31 : pcb ? 3 : pad ? 6 : 13) * factor);
      velocity.y = (cap ? 1.51 : pcb ? 0.33 : pad ? 0.77 : shell ? 0.42 : 0.83) * lift;
      velocity.multiplyScalar(factor * kick);
    }
    b.setLinvel(velocity, true);
    b.setAngvel(spin, true);
  }
  for (const p of hit.deviceRelease) {
    if (p.shards) {
      for (const q of p.shards) eject(q);
    } else eject(p);
  }
}
