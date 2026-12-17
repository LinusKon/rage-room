import { Matrix4, Quaternion, Vector3 } from 'three';

const up = new Vector3(0, 1, 0);
const rest = (p) => p.rest ?? p;

// Pair a pin with its original leaf, never the next surviving one. The far
// aerial must stay upright after a second strike on an empty socket.
export function closest(batch, role, point) {
  let best,
    distance = Infinity;
  for (const p of batch)
    if (p.role === role) {
      const d = rest(p).center.distanceToSquared(point);
      if (d < distance) {
        distance = d;
        best = p;
      }
    }
  return best;
}

export function deviceMounts() {
  const moving = new Map(),
    joints = new Map();
  const pose = new Matrix4(),
    offset = new Vector3(),
    rot = new Quaternion();
  let chips;
  function register(driver, pin, base, members) {
    const pivot = pin.center.clone(),
      lid = driver.kind === 'screen';
    if (!lid) pivot.y = driver.box.min.y;
    const radial = base.center.clone().sub(pivot);
    radial.y = 0;
    const axis = radial.cross(up).normalize();
    const bindings = members.map((p) => {
      p.rest ??= {
        center: p.center.clone(),
        box: p.box.clone(),
        fit: (p.fit ?? p.mesh.matrix).clone(),
        toRoom: p.toRoom?.clone(),
      };
      return { p, rest: p.rest };
    });
    joints.set(driver, { driver, pivot, axis, base, bindings, lid });
  }
  function attach({ batch, study, source }) {
    const base = batch.find((q) => q.role === (study === 'laptop' ? 'base' : 'routerCase'));
    if (!base) return;
    if (study === 'laptop') {
      const pin = batch.find((q) => q.role === 'hinge');
      if (pin && source)
        register(
          source,
          pin,
          base,
          batch.filter((q) => q === source || (q.role === 'lid' && q.kind === 'plastic')),
        );
    } else if (study === 'router')
      for (const p of batch)
        if (p.role === 'aerial') {
          const pin = closest(batch, 'pivot', p.center);
          if (pin) register(p, pin, base, [p]);
        }
  }
  function place({ base, bindings, pivot, axis }, angle) {
    pose.makeRotationAxis(axis, angle);
    pose.setPosition(offset.copy(pivot).applyMatrix4(pose).negate().add(pivot));
    pose.premultiply(base.mesh.matrix);
    rot.setFromRotationMatrix(pose);
    for (const { p, rest: r } of bindings) {
      if (p.loose || p.free) continue;
      p.box.copy(r.box).applyMatrix4(pose);
      p.center.copy(r.center).applyMatrix4(pose);
      p.moved = angle !== 0 || !!base.moved;
      p.mesh.matrix.multiplyMatrices(pose, r.fit);
      p.mesh.matrixWorldNeedsUpdate = true;
      p.fit?.copy(p.mesh.matrix);
      if (r.toRoom) p.toRoom.multiplyMatrices(pose, r.toRoom);
      if (!chips) continue;
      const body = chips.world.getRigidBody(p.handle);
      body.setTranslation(p.center, true);
      body.setRotation(rot, true);
    }
  }
  function mark(hit, now) {
    if (!hit.swingDevice || (chips && now === undefined)) return;
    const { driver } = hit.swingDevice,
      joint = joints.get(driver);
    if (!joint || driver.loose || driver.free) return;
    const previous = moving.get(joint),
      from = previous?.angle ?? 0;
    const target = Math.max(previous?.target ?? 0, hit.swingDevice.target);
    const angle = now === undefined ? target : from;
    moving.set(joint, { from, angle, target, elapsed: now === undefined ? 1 : 0, last: now });
    place(joint, angle);
  }
  function tick(now) {
    for (const [joint, state] of moving) {
      const { driver, base, lid } = joint;
      if (driver.loose || driver.free || base.free || base.loose) {
        moving.delete(joint);
        continue;
      }
      if (state.elapsed >= 1 && !base.moved) continue;
      state.elapsed = Math.min(1, state.elapsed + Math.max(0, now - (state.last ?? now)));
      const t = state.elapsed / (driver.motion?.tail ?? 1);
      // A heavily damped return toward the yielded stop, not an elastic door.
      const ease = state.elapsed === 1 ? 1 : 1 - Math.exp(-t * 11) * Math.cos(t * (lid ? 10 : 12));
      state.angle = state.from + (state.target - state.from) * ease;
      state.last = now;
      place(joint, state.angle);
    }
  }
  function snapshot() {
    return Array.from(moving, ([joint, state]) => [joint, { ...state, last: undefined }]);
  }
  function restore(saved) {
    for (const joint of joints.values()) if (!joint.base.loose && !joint.base.free) place(joint, 0);
    moving.clear();
    for (const [joint, state] of saved) {
      moving.set(joint, { ...state });
      place(joint, state.angle);
    }
  }
  return {
    attach,
    mark,
    tick,
    snapshot,
    restore,
    bind(value) {
      chips = value;
    },
    clear() {
      if (!chips) restore([]);
    },
  };
}
