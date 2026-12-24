import * as T from 'three';
import { isCloth } from './joints.js';

// World-space contacts live on the physics clock, not on the music clock.
// A camera facing a side wall hears a drop at its feet in the centre.
export function earPan(at, camera, box) {
  if (!camera) return T.MathUtils.clamp((2 * (at.x - box[0])) / (box[1] - box[0]) - 1, -1, 1);
  const x = at.x - camera.position.x,
    z = at.z - camera.position.z,
    right = camera.matrixWorld.elements;
  return (x * right[0] + z * right[2]) / Math.max(0.45, Math.hypot(x, z));
}

export function createClinks(audio, camera, box) {
  const tails = new Map(),
    normal = new T.Vector3(),
    change = new T.Vector3(),
    at=new T.Vector3(),candidate=audio?.floors?new T.Vector3():at;
  let tick = 0,
    next = 0,
    best,
    level = 0,
    soft = false;
  function arm(body, p, size = p.size) {
    if (!audio) return;
    tails.set(body.handle, {
      id: p.id,
      study: p.study,
      kind: p.role === 'wall' ? 'plaster' : p.stockKind === 'citrus' ? 'citrus' : p.kind,
      cloth: isCloth(p),
      radius: size.length() * 0.5,
      played: 0,
      until: tick + 111,
      next: tick + 3,
    });
  }
  // Each Rapier substep can observe the same collision. Keep only the
  // strongest audible change along a real contact normal, never a slide.
  function sample(world, incoming, kinds) {
    if (tick < next) return;
    for (const [handle, tail] of tails) {
      if (tick < tail.next) continue;
      const body = world.getRigidBody(handle);
      if (!body || tick >= tail.until) {
        tails.delete(handle);
        continue;
      }
      const before = incoming.get(body);
      if (!before || body.isSleeping()) continue;
      body.linvel(change);
      change.sub(before);
      const threshold = 0.66 + 0.21 * tail.played;
      if (change.lengthSq() < threshold * threshold) continue;
      for (let i = 0; i < body.numColliders(); i++) {
        const shape = body.collider(i);
        world.contactPairsWith(shape, (other) => {
          const target = other.parent(),
            material = target && kinds.get(target.handle);
          const padded = material === 'fabric' || material === 'paper';
          world.contactPair(shape, other, (m, flipped) => {
            if (!m.numSolverContacts()) return;
            m.normal(normal);
            const speed = change.dot(normal) * (flipped ? 1 : -1);
            if (speed < threshold) return;
            const strength =
              (Math.min(1, speed * 0.22 * Math.min(1.35, 0.32 + Math.sqrt(body.mass()))) *
                (padded ? 0.31 : 1)) /
              (1 + 0.8 * tail.played);
            if (strength <= level) return;
            m.solverContactPoint(0,candidate);
            if(audio.floors){
              if(!audio.floors.at(candidate.y).level)return;
              at.copy(candidate);
            }
            best = handle;
            level = strength;
            soft = padded;
          });
        });
      }
    }
  }
  function finish(breaking) {
    const tail = tails.get(best);
    if (tail && !breaking.has(tail.id)) {
      const distance = camera ? camera.position.distanceTo(at) : 0;
      audio.land(
        soft ? 'fabric' : tail.kind,
        level / (1 + 0.23 * Math.max(0, distance - 1)),
        earPan(at, camera, box),
        tail.cloth,
        tail.radius,
        soft||tail.played?undefined:tail.study,at.y,
      );
      next = tick + 6;
      tail.next = tick + Math.ceil(60 * (0.14 + 0.07 * tail.played));
      if (++tail.played === 3) tails.delete(best);
    }
    best = undefined;
    level = 0;
    tick++;
  }
  function snapshot() {
    return { tick, next, tails: Array.from(tails, ([handle, tail]) => [handle, { ...tail }]) };
  }
  function restore(state) {
    tick = state.tick;
    next = state.next;
    tails.clear();
    for (const [handle, tail] of state.tails) tails.set(handle, { ...tail });
  }
  return {
    arm,
    sample,
    finish,
    snapshot,
    restore,
    get listening() {
      return tails.size > 0 && tick >= next;
    },
  };
}
