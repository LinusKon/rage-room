import * as T from 'three';

const { clamp } = T.MathUtils;
const movement = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const radius = 0.185;

// Sweep in the obstacle's frame: the moving door uses its pin frame rather
// than the empty triangular corners of a rotated world-space bounding box.
function clipBox(x, z, dx, dz, { min, max }, t) {
  if (
    Math.max(x, x + dx) <= min.x - radius ||
    Math.min(x, x + dx) >= max.x + radius ||
    Math.max(z, z + dz) <= min.z - radius ||
    Math.min(z, z + dz) >= max.z + radius
  )
    return t;
  const entry = Math.max(
    0,
    dx ? ((dx > 0 ? min.x - radius : max.x + radius) - x) / dx : 0,
    dz ? ((dz > 0 ? min.z - radius : max.z + radius) - z) / dz : 0,
  );
  if (entry >= t) return t;
  const u = x + entry * dx,
    v = z + entry * dz;
  const ox = u - clamp(u, min.x, max.x),
    oz = v - clamp(v, min.z, max.z);
  const approach = -ox * dx - oz * dz;
  if (approach <= 0) return t;
  if (!ox || !oz) return entry;
  // In a corner square the footprint first touches a circle, not its tangent.
  const lengthSq = dx * dx + dz * dz,
    disc = approach * approach - lengthSq * (ox * ox + oz * oz - radius * radius);
  return disc > 0 ? Math.min(t, entry + (approach - Math.sqrt(disc)) / lengthSq) : t;
}

// live: false while a pause menu covers the game. Then no look, step, swing or key reaches the room.
export function controls({
  canvas,
  room,
  camera,
  unlock,
  shoot,
  grab,
  change,
  move,
  footstep,
  live = () => true,
  continuous = () => false,
  release = () => {},
}) {
  const [left, right, back, near] = room.box;
  const rear = room.rear;
  const start = new T.Vector3().setFromMatrixPosition(room.bindPose);
  const heading = new T.Euler().setFromRotationMatrix(room.bindPose, 'YXZ');
  const keys = new Set(),
    look = new T.Euler(0, 0, 0, 'YXZ');
  // The floor position is authoritative. Neither head motion nor a falling piece moves it.
  const feet = start.clone(),
    head = look.clone(),
    velocity = new T.Vector2();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gait = { phase: 0, weight: 0, lean: 0, turn: 0, steps: 0 };
  const rugs = room.parts.filter(
    (p) => p?.kind === 'fabric' && (p.profile === 'prop' || p.weave === 'pile') && p.box.max.y < 0.14,
  );
  let recoil = 0,
    tilt = 0;
  // A lock can already exist at load, or change before pointerlockchange is delivered.
  const locked = () => document.pointerLockElement === canvas;
  let press, trigger, cancelLock;
  const pad = canvas.closest('#game')?.querySelector('#move-pad');
  let stick = null;
  // Only the input that started a held action can release it. In particular a
  // second finger lifting from the movement pad must not end a stroke.
  function fire(source, hold = continuous()) {
    if (trigger) return;
    if (hold) trigger = source;
    shoot(0.5, 0.5);
  }
  function stop(source) {
    if (!trigger || source !== trigger) return;
    trigger = null;
    release();
  }
  function releasePress() {
    if (!press) return;
    const prev = press;
    press = null;
    if (canvas.hasPointerCapture(prev.id)) canvas.releasePointerCapture(prev.id);
    stop(prev);
  }
  function releaseStick() {
    if (!stick) return;
    const { id } = stick;
    stick = null;
    if (pad.hasPointerCapture(id)) pad.releasePointerCapture(id);
    pad.firstElementChild.style.transform = '';
  }
  function cancelPointer(e) {
    if (e.pointerId === stick?.id) releaseStick();
    if (e.pointerId === press?.id) releasePress();
  }
  function steer(e) {
    if (e.pointerId !== stick?.id) return;
    if (!live() || !(e.buttons & 1)) {
      releaseStick();
      return;
    }
    const x = e.clientX - stick.x,
      y = e.clientY - stick.y;
    const scale = Math.max(Math.hypot(x, y), stick.limit);
    stick.side = Math.abs(x) > 4 ? x / scale : 0;
    stick.forward = Math.abs(y) > 4 ? -y / scale : 0;
    pad.firstElementChild.style.transform = `translate(${stick.side * stick.limit}px,${-stick.forward * stick.limit}px)`;
  }
  if (pad) {
    pad.addEventListener('pointerdown', (e) => {
      if (!live() || stick || e.button !== 0) return;
      const rect = pad.getBoundingClientRect();
      stick = {
        id: e.pointerId,
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        limit: rect.width * 0.3,
      };
      pad.setPointerCapture(e.pointerId);
      steer(e);
      unlock();
    });
    pad.addEventListener('pointermove', steer);
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
      pad.addEventListener(event, cancelPointer);
  }
  const { landing } = room;
  const obstacles = room.parts.filter(
    (p) => p && !p.drape && p.size.length() > 0.185 && !landing?.carries(p),
  );
  if (landing) obstacles.push(...landing.barriers);
  const floor = (x, z) => (landing ? landing.floor(x, z) : 0);
  function overlaps(x, z, min, max) {
    const dx = x - clamp(x, min.x, max.x),
      dz = z - clamp(z, min.z, max.z);
    return dx * dx + dz * dz < radius * radius;
  }
  function solid(p, level) {
    return !p.loose && !p.free && p.box.max.y >= level + 0.14 && p.box.min.y <= level + start.y + 0.095;
  }
  function obstacle(x, z) {
    const level = floor(x, z);
    if (!Number.isFinite(level) || landing?.overlap(x, z, radius)) return true;
    for (const p of obstacles) if (solid(p, level) && overlaps(x, z, p.box.min, p.box.max)) return p;
  }
  function outside(x, z) {
    return (
      x < left + radius ||
      x > right - radius ||
      z < back + radius ||
      z > near - radius ||
      (rear && (x - rear.x) * rear.normalX + (z - rear.z) * rear.normalZ < radius + 0.02)
    );
  }
  function blocked(x, z) {
    return outside(x, z) || obstacle(x, z);
  }
  // Sweep the round footprint to first contact. Both coordinates take the same
  // fraction of the requested step, even at a grazing angle or a sloping wall.
  function advance(dx, dz) {
    const { x, z } = feet;
    let t = 1;
    if (dx) t = Math.min(t, ((dx > 0 ? right - radius : left + radius) - x) / dx);
    if (dz) t = Math.min(t, ((dz > 0 ? near - radius : back + radius) - z) / dz);
    if (rear) {
      const closing = -dx * rear.normalX - dz * rear.normalZ;
      if (closing > 0)
        t = Math.min(
          t,
          ((x - rear.x) * rear.normalX + (z - rear.z) * rear.normalZ - radius - 0.02) / closing,
        );
    }
    const level = feet.y - start.y;
    for (const p of obstacles) if (solid(p, level)) t = clipBox(x, z, dx, dz, p.box, t);
    if (landing) t = landing.clip(x, z, dx, dz, t, clipBox);
    if (t < 1) {
      // Stay just outside so a parallel step is clear. Never inch forward
      // by another rounding error while holding into the same contact.
      const length = Math.hypot(dx, dz);
      if (t * length < 1e-7) return 1;
      t -= 1e-8 / length;
    }
    const nextX = x + dx * t,
      nextZ = z + dz * t,
      nextLevel = floor(nextX, nextZ);
    if (!Number.isFinite(nextLevel)) return 1;
    feet.set(nextX, start.y + nextLevel, nextZ);
    return 1 - t;
  }
  function pose() {
    camera.position.copy(feet);
    head.copy(look);
    if (!reduced) {
      const { phase, weight, lean, turn } = gait;
      const sway = 0.014 * Math.cos(phase) * weight + 0.009 * lean;
      camera.position.x += Math.cos(look.y) * sway;
      camera.position.z -= Math.sin(look.y) * sway;
      camera.position.y += weight * (0.016 * Math.sin(2 * phase - 0.98) - 0.003 * Math.cos(4 * phase));
      const jolt = Math.sin(recoil * 4.4) * recoil * recoil;
      head.x += 0.0038 * weight * Math.sin(2 * phase - 0.38) + jolt * 0.014;
      head.z += -0.005 * weight * Math.cos(phase) - 0.016 * lean - 0.09 * turn + tilt * jolt;
    }
    camera.quaternion.setFromEuler(head);
    camera.updateMatrixWorld();
    change();
  }
  function halt() {
    keys.clear();
    cancelLock?.();
    releasePress();
    releaseStick();
    stop(trigger);
    velocity.set(0, 0);
    room.textiles?.drapes.release();
    gait.phase = 0.57 * Math.PI;
    gait.weight = gait.lean = gait.turn = recoil = 0;
    pose();
  }
  function unstick() {
    const pos = feet;
    if (!blocked(pos.x, pos.z)) return;
    function place(x, z) {
      if (blocked(x, z)) return false;
      pos.set(x, start.y + floor(x, z), z);
      halt();
      return true;
    }
    // Undo may restore a cabinet around the player. Keep the nearest valid point and the viewing direction.
    for (let i = 1; i <= 60; i++)
      for (let j = 0; j < 32; j++) {
        const angle = (j * Math.PI) / 16;
        const x = clamp(pos.x + Math.sin(angle) * i * 0.045, left + radius, right - radius);
        const z = clamp(pos.z + Math.cos(angle) * i * 0.045, back + radius, near - radius);
        if (place(x, z)) return;
      }
    // A broad tabletop can cover the entire local search. The original spawn may itself be obstructed.
    if (place(start.x, start.z)) return;
    for (let z = near - radius; z >= back + radius; z -= radius / 2)
      for (let x = left + radius; x <= right - radius; x += radius / 2) if (place(x, z)) return;
  }
  function reset() {
    feet.copy(start);
    camera.position.copy(start);
    camera.quaternion.setFromRotationMatrix(room.bindPose);
    look.copy(heading);
    look.z = 0;
    gait.steps = 0;
    halt();
    unstick();
    camera.updateMatrixWorld();
    change();
  }
  function turn(dx, dy) {
    look.y -= dx;
    look.x = clamp(look.x - dy, -1.44, 1.48);
    gait.turn = clamp(gait.turn + dx, -0.095, 0.095);
  }
  function mouseLook(e) {
    const dx = e.movementX * 0.003,
      dy = e.movementY * 0.003;
    // A cursor warp under pointer lock can report a screen-sized delta. Split a fast
    // flick into real device samples, rejecting jumps over one radian per sample.
    if (dx * dx + dy * dy > 1) return false;
    turn(dx, dy);
    return true;
  }
  function impact(variant) {
    if (reduced) return;
    recoil = 1;
    tilt = [0.013, -0.012, 0.004, -0.018][variant];
  }
  function step(dt) {
    if (!dt || !live()) return;
    if (!stick && !keys.size && !velocity.lengthSq() && !gait.weight && !gait.turn && !gait.lean && !recoil)
      return;
    const yaw = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
    const pitch = Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp'));
    if (yaw || pitch) turn(yaw * dt * 1.68, pitch * dt * 1.38);
    const forward = Number(keys.has('KeyW')) - Number(keys.has('KeyS')) + (stick?.forward ?? 0);
    const side = Number(keys.has('KeyD')) - Number(keys.has('KeyA')) + (stick?.side ?? 0);
    const sin = Math.sin(look.y),
      cos = Math.cos(look.y);
    const speed = (forward < 0 ? 1.43 : 1.8) / Math.max(1, Math.hypot(forward, side));
    const x0 = feet.x,
      z0 = feet.z;
    if (forward || side) {
      // Smooth acceleration only. The current controls own the direction;
      // release, opposing keys and a centred stick all stop immediately.
      const ax = (side * cos - forward * sin) * speed,
        az = (-forward * cos - side * sin) * speed;
      const keep = Math.max(0, (ax * velocity.x + az * velocity.y) / (ax * ax + az * az));
      const w = 1 - Math.exp(-17 * dt),
        stride = dt + ((keep - 1) * w) / 17;
      velocity.set(ax, az).multiplyScalar(keep + (1 - keep) * w);
      const rest = advance(ax * stride, az * stride);
      // Two independent key commands can deliberately sidestep a desk.
      // A single key or stick vector never falls through to a world axis.
      if (rest && forward && side && !stick) {
        const distance = rest * stride * speed;
        if (advance(side * cos * distance, -side * sin * distance) === 1)
          advance(-forward * sin * distance, -forward * cos * distance);
      }
    }
    const mx = feet.x - x0,
      mz = feet.z - z0,
      walked = Math.hypot(mx, mz);
    if (walked < 1e-7 || velocity.lengthSq() < 0.0001) velocity.set(0, 0);
    if (!walked && !yaw && !pitch && !gait.weight && !gait.turn && !gait.lean && !recoil) return;
    const weight = Math.min(1, walked / (dt * 1.8));
    const ease = 1 - Math.exp(-dt * 15);
    gait.weight += (weight - gait.weight) * ease;
    gait.lean += (clamp((mx * cos - mz * sin) / (dt * 1.8), -1, 1) - gait.lean) * ease;
    gait.turn *= 1 - ease;
    recoil = Math.max(0, recoil - dt * 5.8);
    if (gait.weight < 0.001) gait.weight = 0;
    if (Math.abs(gait.lean) < 0.001) gait.lean = 0;
    if (Math.abs(gait.turn) < 0.0002) gait.turn = 0;
    if (walked > 1e-6) {
      move(feet, mx, mz, radius);
      const before = Math.floor(gait.phase / Math.PI);
      gait.phase += (walked * Math.PI) / 0.73;
      if (Math.floor(gait.phase / Math.PI) !== before) {
        const soft = rugs.some((p) => !p.loose && overlaps(feet.x, feet.z, p.box.min, p.box.max));
        footstep(gait.steps++, weight, soft);
      }
    }
    pose();
  }
  // The click that captures the mouse does not swing. If the browser refuses the lock (sandboxed
  // embed, policy, old browser), the same click is a normal hit and drag or arrow keys still look around.
  function lockMouse() {
    if (cancelLock) return;
    function clear() {
      document.removeEventListener('pointerlockchange', settle);
      document.removeEventListener('pointerlockerror', settle);
      cancelLock = null;
    }
    function settle() {
      if (cancelLock !== clear) return;
      clear();
      // A denied lock is reported after mouse-up: a tap, never a latched tool.
      if (!locked() && live()) {
        fire('tap');
        stop('tap');
      }
    }
    cancelLock = clear;
    if (!canvas.requestPointerLock) {
      settle();
      return;
    }
    document.addEventListener('pointerlockchange', settle);
    document.addEventListener('pointerlockerror', settle);
    try {
      canvas.requestPointerLock()?.catch?.(settle);
    } catch {
      settle();
    }
  }
  canvas.addEventListener('pointerdown', (e) => {
    // When the first thumb holds the stick, the second pointer controls the view.
    if (press || (!e.isPrimary && e.pointerType !== 'touch') || e.button !== 0 || !live()) return;
    canvas.focus({ preventScroll: true });
    unlock();
    const acquire = e.pointerType === 'mouse' && !locked();
    const held = !acquire && continuous();
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, dragged: false, acquire, held };
    if (!locked()) canvas.setPointerCapture(e.pointerId);
    if (held) fire(press, true);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId === press?.id && !(e.buttons & 1)) releasePress();
    if (!live() || (e.pointerType === 'touch' ? e.pointerId !== press?.id : !e.isPrimary)) return;
    if (locked() && e.pointerType === 'mouse') {
      if (!mouseLook(e)) {
        const samples = e.getCoalescedEvents?.();
        if (!samples?.length) return;
        for (const sample of samples) mouseLook(sample);
      }
      pose();
      return;
    }
    if (press?.id === e.pointerId) {
      const dx = e.clientX - press.x,
        dy = e.clientY - press.y;
      if (Math.hypot(dx, dy) > 5) press.dragged = true;
      if (press.dragged) {
        press.x = e.clientX;
        press.y = e.clientY;
        turn(dx * 0.003, dy * 0.003);
        pose();
      }
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (e.pointerId !== press?.id) return;
    const { dragged, held, acquire } = press;
    releasePress();
    if (e.button !== 0 || held || dragged || !live()) return;
    if (acquire) {
      if (!locked()) lockMouse();
    } else shoot(0.5, 0.5);
  });
  for (const event of ['pointercancel', 'lostpointercapture']) canvas.addEventListener(event, cancelPointer);
  // Also catch releases outside the canvas if capture was displaced or a
  // browser delivered the final pointer event to a different element.
  window.addEventListener('pointerup', cancelPointer);
  window.addEventListener('pointercancel', cancelPointer);
  document.addEventListener('pointerlockchange', () => {
    if (!locked()) halt();
  });
  window.addEventListener('keydown', (e) => {
    if (!live()) return;
    // Some systems swallow keyup for keys released during a shortcut (notably ⌘).
    if (e.metaKey || e.ctrlKey || e.altKey) {
      halt();
      return;
    }
    if (e.code === 'KeyE' && (landing || grab)) {
      e.preventDefault();
      if (!e.repeat) {
        unlock();
        if (!landing?.use(camera, player)) grab?.();
      }
    } else if (e.code === 'Space') {
      if (e.target.tagName === 'BUTTON' && e.target.matches(':focus-visible')) return;
      e.preventDefault();
      if (!e.repeat) {
        unlock();
        fire('Space');
      }
    } else if (movement.has(e.code)) {
      e.preventDefault();
      if (e.repeat) return; // A held key cannot restart motion after blur, pause or a shortcut.
      unlock();
      keys.add(e.code);
      canvas.focus({ preventScroll: true });
    } else if (e.code === 'Escape') halt();
  });
  window.addEventListener(
    'keyup',
    (e) => {
      keys.delete(e.code);
      if (e.code === 'Space') stop('Space');
      if (e.code === 'KeyE') room.textiles?.drapes.release();
    },
    true,
  );
  window.addEventListener('blur', halt);
  window.addEventListener('pagehide', halt);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) halt();
  });
  const player = { step, reset, unstick, halt, impact, gait, feet, radius };
  return player;
}
