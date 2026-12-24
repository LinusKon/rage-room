import * as T from 'three';
import {sweepSurface} from '../christmas/walk-surface.js';
import {heatGuard,retreatReach} from '../christmas/walk-heat.js';

const { clamp } = T.MathUtils;
const movement = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ShiftLeft',
  'ShiftRight',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);
const radius = 0.185, stepHeight = 0.20;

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
  nextTrack,
  live: active = () => true,
  continuous = () => false,
  release = () => {},
}) {
  const [left,right,back,near]=room.loft?.bounds??room.box;
  const live=()=>active()&&!room.duel?.lost;
  const rear = room.rear;
  const entry=room.duel&&room.parts.find(p=>p?.role==='entryDoor')?.center.clone();
  let guard,heat,walkSince=-Infinity,strafeSince=-Infinity,yawSince=-Infinity,pitchSince=-Infinity;
  // rAF and input edges share a clock. A new axis must neither inherit
  // the preceding stride nor cancel an axis the player is still holding.
  function direction(e){
    switch(e.code){
      case 'KeyW': case 'KeyS': walkSince=e.timeStamp;break;
      case 'KeyA': case 'KeyD': strafeSince=e.timeStamp;break;
      case 'ArrowRight': case 'ArrowLeft': yawSince=e.timeStamp;break;
      case 'ArrowUp': case 'ArrowDown': pitchSince=e.timeStamp;break;
    }
  }
  const start = new T.Vector3().setFromMatrixPosition(room.bindPose);
  const heading = new T.Euler().setFromRotationMatrix(room.bindPose, 'YXZ');
  const keys = new Set(),
    look = new T.Euler(0, 0, 0, 'YXZ');
  // The floor position is authoritative. Neither head motion nor a falling piece moves it.
  const feet = start.clone(),
    head = look.clone(),
    velocity = new T.Vector2();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gait = {
    phase: 0,
    weight: 0,
    lean: 0,
    turn: 0,
    run: 0,
    airborne: false, heat: 0,
    travel: new T.Vector3(),
    steps: 0,
  };
  const rugs = room.parts.filter(
    (p) =>
      p?.kind === 'fabric' &&
      (p.profile === 'prop' || p.weave === 'pile' || p.role === 'bathMat') &&
      p.box.max.y < 0.14,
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
    // Suppress thumb wobble about the forward axis, including travel
    // outside the pad under pointer capture. Preserve a deliberate diagonal.
    const side=Math.abs(x)>Math.max(4,Math.abs(y)*.18)?x/scale:0;
    if(side&&side*stick.side<=0)strafeSince=e.timeStamp;
    stick.side=side;
    const forward=Math.abs(y)>Math.max(4,Math.abs(x)*.18)?-y/scale:0;
    if(forward&&forward*stick.forward<=0)walkSince=e.timeStamp;
    stick.forward=forward;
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
        limit: rect.width * 0.3, side:0, forward:0,
      };
      keys.delete('KeyW');keys.delete('KeyA');keys.delete('KeyS');keys.delete('KeyD');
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
  if(landing)obstacles.push(...landing.barriers);
  let loftRug;
  function attach(rows,enclosure){
    loftRug=rows.find(p=>p.winter.type==='rug');
    const first=obstacles.length;
    obstacles.push(...enclosure);
    for(const p of rows)if(p.size.lengthSq()>.185**2)obstacles.push(p);
    return ()=>{loftRug=null;obstacles.length=first;close.length=0};
  }
  const floor = (x, z) => (landing?landing.floor(x,z,feet.y-start.y):0);
  function overlaps(x, z, min, max) {
    const dx = x - clamp(x, min.x, max.x),
      dz = z - clamp(z, min.z, max.z);
    return dx * dx + dz * dz < radius * radius;
  }
  const tiles = room.parts.filter((p) => p?.role === 'tile' && p.box.max.y < 0.1);
  const contact = new T.Vector3();
  // Sample at heel strike, not on every camera update. Use the actual
  // transformed stones and glass so sweeping them away also clears the grit.
  function footing() {
    if (standing) return standing.kind === 'fabric' ? 'rug' : standing.kind === 'ceramic' ? 'tile' : 'wood';
    const { x, z } = feet,
      level = floor(x, z);
    if((!room.loft||level<2.7) && rugs.some((p) => !p.loose && overlaps(x, z, p.box.min, p.box.max))) return 'rug';
    if(level>=2.7 && loftRug?.winter.footing(x,z))return 'rug';
    for (const mesh of room.fallen ?? []) {
      const p = mesh.userData.part;
      if (!p || !p.loose || !mesh.visible || (p.kind !== 'glass' && p.kind !== 'ceramic')) continue;
      const box = mesh.geometry.boundingBox;
      if (!box) continue;
      box.getCenter(contact).applyMatrix4(mesh.matrixWorld);
      if (Math.abs(contact.y - level) < 0.089 && (contact.x - x) ** 2 + (contact.z - z) ** 2 < 0.052)
        return 'grit';
    }
    if(room.loft&&level>=2.7)return 'tile';
    for (const p of tiles) {
      const { min, max } = p.box;
      if (x < min.x || x > max.x || z < min.z || z > max.z) continue;
      if (p.loose || p.moved) return 'grit';
      if (p.kind === 'ceramic') return 'tile';
    }
    return level ? 'tile' : 'wood';
  }
  // The eye anchor includes the height of the current support. A jump can
  // land on a real part, never on its old position after it has broken free.
  const headroom = start.y + 0.095,
    gravity = 14.8,
    launch = 4.72;
  let lift = 0,
    standing = null,
    landingAge = 0,
    compression = 0;
  function grounded() {
    lift = 0;
    standing = null;
    gait.airborne = false;
  }
  function jump() {
    if (gait.airborne) return;
    standing = null;
    gait.airborne = true;
    lift = launch;
    compression = 0;
  }
  // One broad phase covers the entire stride, including a sidestep and the
  // jump arc. Never use the original bounds as a floor over a cut-out.
  const close = [];
  function gather(x, z, reach = radius) {
    close.length = 0;
    for (const p of obstacles) {
      const { min, max } = p.box;
      if (x + reach < min.x || x - reach > max.x || z + reach < min.z || z - reach > max.z || p.free)
        continue;
      if (!p.shards) {
        if (!p.loose) close.push(p);
        continue;
      }
      // A split disables the parent body. Fixed leaves keep their original
      // fit across a rewind. Loose or replaced leaves stop carrying weight.
      for (const leaf of p.shards)
        if (!leaf.loose) {
          leaf.box ??= leaf.mesh.geometry.boundingBox.clone().applyMatrix4(leaf.fit);
          close.push(leaf);
        }
    }
  }
  function supported() {
    if (standing.free || standing.loose || standing.shards) return false;
    const slot = standing.mesh?.userData;
    if (slot?.shard != null && slot.part.shards?.[slot.shard] !== standing) return false;
    const { min, max } = standing.box;
    return Math.abs(feet.y-start.y-max.y)<.001 &&
      touches(standing,feet.x,feet.z,max.y-.001,max.y+.001);
  }
  function vertical(dt, moving) {
    const transfer = !gait.airborne;
    if (transfer) {
      if (supported()) return;
      // Walked off an edge, or the material underfoot just changed.
      standing = null;
      gait.airborne = true;
    }
    if (!moving) gather(feet.x, feet.z);
    const level = feet.y - start.y,
      base = floor(feet.x, feet.z);
    let next = level + dt * (lift - 0.5 * gravity * dt),
      ground = base,
      bearing = null;
    lift -= gravity * dt;
    // Only surfaces the soles have already cleared can catch a descending
    // player. A lintel, lamp or low ceiling instead clips the upward arc.
    for (const p of close) {
      const { min, max } = p.box;
      if(max.y<=base+stepHeight||min.y>next+headroom)continue;
      const plane=min.y>=level+headroom-.001?min.y:max.y;
      if(!touches(p,feet.x,feet.z,plane-.001,plane+.001))continue;
      if (min.y >= level + headroom - 0.001 && next + headroom > min.y) {
        next = min.y - headroom;
        lift = 0;
      } else if (max.y <= level + 0.001 && max.y > ground) {
        ground = max.y;
        bearing = p;
      }
    }
    if (next <= ground && lift <= 0) {
      const force = clamp(-lift / launch, 0.34, 1.15);
      grounded();
      standing = bearing;
      next = ground;
      if (transfer && Math.abs(level - ground) < 0.001) {
        feet.y = start.y + ground;
        return;
      }
      const soft = bearing?.kind === 'fabric';
      if (!reduced) {
        landingAge = 0;
        compression = (soft ? 0.085 : 0.044) * force;
      }
      footstep(gait.steps++, force, footing());
      gait.phase = (Math.floor(gait.phase / Math.PI) + 0.08) * Math.PI;
    }
    feet.y = start.y + Math.max(next, base);
  }
  const sole=level=>level+(gait.airborne?.001:stepHeight);
  function solid(p,level){
    return p.box.max.y>sole(level)&&p.box.min.y<level+headroom-.0001;
  }
  // Upholstery has a rounded crown, often with only one vertex at max.y.
  // Use its actual projected footprint at the nominal bearing height, not a
  // 1 mm slice through that vertex. The same contour must guard the jump:
  // otherwise a rising player can enter the wider lower half of a bolster.
  function surface(p,x,z,dx,dz,low,high,t){
    if(p.kind==='fabric'){
      low=p.box.min.y-.001;high=p.box.max.y+.001;
    }
    return sweepSurface(p,x,z,dx,dz,low,high,radius,t);
  }
  function touches(p,x,z,low,high){
    if(!overlaps(x,z,p.box.min,p.box.max))return false;
    return !p.mesh?.geometry.attributes?.position||!surface(p,x,z,0,0,low,high,1);
  }
  function obstacle(x,z,level=floor(x,z),gathered=false){
    if (!Number.isFinite(level) ||(!room.loft||level<2.1)&&landing?.overlap(x,z,radius)) return true;
    if(!gathered)gather(x,z);
    for (const p of close) if(solid(p,level)&&touches(p,x,z,sole(level),level+headroom))return p;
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
  function blocked(x,z,gathered){
    const level=floor(x,z);
    return outside(x,z)||obstacle(x,z,level,gathered)||room.duel?.overlap(x,z,level);
  }
  // Sweep the round footprint to first contact. Both coordinates take the same
  // fraction of the requested step, even at a grazing angle or a sloping wall.
  function sweep(x,z,dx,dz,level){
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
    for(const p of close){
      if(!solid(p,level))continue;
      const box=p.box,contact=clipBox(x,z,dx,dz,box,t);
      if(!p.mesh?.geometry.attributes?.position)t=contact;
      else if(contact<t||overlaps(x,z,box.min,box.max))
        t=surface(p,x,z,dx,dz,sole(level),level+headroom,t);
      if(t<=0)return 0;
    }
    if(landing&&(!room.loft||level<2.1))t=landing.clip(x,z,dx,dz,t,clipBox);
    if(room.duel)t=room.duel.clip(x,z,dx,dz,level,t);
    return t;
  }
  function advance(dx,dz,escaping=false){
    const {x,z}=feet,level=feet.y-start.y;
    let t=sweep(x,z,dx,dz,level);
    if(heat&&!escaping){
      const stop=heat.clip(x,z,dx,dz,level,t);
      if(stop<t){gait.heat||=1;t=stop}
    }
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
    feet.set(nextX, gait.airborne || standing ? feet.y : start.y + nextLevel, nextZ);
    return 1 - t;
  }
  function pose() {
    camera.position.copy(feet);
    head.copy(look);
    if (!reduced) {
      const { phase, weight, lean, turn, run } = gait;
      // The shoulder lags each heel strike. Only the lens moves; collision,
      // the aiming direction between steps and the jump arc are independent.
      const stride = weight * (1 + 0.68 * run),
        wave = Math.cos(phase);
      const sway = (0.01 + 0.015 * wave * stride) * lean;
      camera.position.x += Math.cos(look.y) * sway;
      camera.position.z -= Math.sin(look.y) * sway;
      const dip = compression * Math.sin(landingAge * 18) * Math.exp(-landingAge * 8.5);
      camera.position.y += stride * (0.018 * Math.sin(2 * phase - 0.98) - 0.0035 * Math.cos(4 * phase)) - dip;
      const jolt = Math.sin(recoil * 4.4) * recoil * recoil;
      head.x += 0.004 * stride * Math.sin(2 * phase - 0.38) + jolt * 0.014 - 0.16 * dip;
      head.z += -(0.016 + 0.0055 * stride * wave) * lean - 0.09 * turn + tilt * jolt;
    }
    camera.quaternion.setFromEuler(head);
    camera.updateMatrixWorld();
    change();
  }
  // The wheel captures keydown, but keyup always reaches the window. Record
  // both edges without moving, stealing focus or rearming a cancelled hold.
  function trackMovement(e) {
    if (!movement.has(e.code)||room.duel?.lost) return false;
    if (!e.repeat) {
      if(stick&&e.code.startsWith('Key'))releaseStick();
      if(!keys.has(e.code))direction(e);
      keys.add(e.code);
    }
    return true;
  }
  let push=0,pushX=0,pushZ=0;
  function halt(keepMovement=false){
    push=0;room.duel?.lower();
    gait.heat=0;guard?.clear();
    if (keepMovement !== true) keys.clear();
    else for (const code of keys) if (code.startsWith('Arrow')) keys.delete(code);
    cancelLock?.();
    releasePress();
    releaseStick();
    stop(trigger);
    velocity.set(0, 0);
    room.textiles?.drapes.release();
    gait.phase = 0.57 * Math.PI;
    gait.weight = gait.lean = gait.turn = gait.run = compression = recoil = 0;
    gait.travel.set(0, 0, 0);
    pose();
  }
  function unstick() {
    const pos = feet;
    if (!outside(pos.x, pos.z) && !obstacle(pos.x, pos.z, pos.y - start.y)) return;
    function place(x,z,gathered){
      if(blocked(x,z,gathered)) return false;
      grounded();
      pos.set(x, start.y + floor(x, z), z);
      halt(true);
      return true;
    }
    // Undo may restore a cabinet around the player. Keep the nearest valid point and the viewing direction.
    for (let i = 1; i <= 60; i++)
      for (let j = 0; j < 32; j++) {
        const angle = (j * Math.PI) / 16;
        const x = clamp(pos.x + Math.sin(angle) * i * 0.045, left + radius, right - radius);
        const z = clamp(pos.z + Math.cos(angle) * i * 0.045, back + radius, near - radius);
        if(room.loft&&!j&&(i-1)%8===0)gather(clamp(pos.x,left+radius,right-radius),
          clamp(pos.z,back+radius,near-radius),radius+(i+7)*.045);
        if(place(x,z,!!room.loft))return;
      }
    // A broad tabletop can cover the entire local search. The original spawn may itself be obstructed.
    if (place(start.x, start.z)) return;
    for (let z = near - radius; z >= back + radius; z -= radius / 2)
      for (let x = left + radius; x <= right - radius; x += radius / 2) if (place(x, z)) return;
  }
  function reset() {
    grounded();
    feet.copy(start);
    camera.position.copy(start);
    camera.quaternion.setFromRotationMatrix(room.bindPose);
    look.copy(heading);
    look.z = 0;
    gait.steps=0;
    if(room.loft&&new URLSearchParams(location.search).get('start')==='5b')player.threshold(true);
    else halt();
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
  function step(dt,at=Infinity) {
    if (!dt || !live()) return;
    const burn=room.duel?.burn,level=feet.y-start.y;
    gait.heat=0;heat=null;
    if(burn?.active.length&&level<2.735){
      heat=guard??=heatGuard(radius,headroom,entry,clipBox);
      heat.sync(burn,feet.x,feet.z);
      if(heat.hot(feet.x,feet.z,level))gait.heat=2;
      else heat.clear();
    }
    if (
      !gait.heat && !stick &&
      !keys.size &&
      !push&&!velocity.lengthSq()&&
      !gait.weight &&
      !gait.turn &&
      !gait.lean &&
      !recoil &&
      !gait.airborne &&
      !standing &&
      !compression &&
      !gait.run &&
      !gait.travel.lengthSq()
    )
      return;
    const yaw = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
    const pitch = Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp'));
    if(yaw||pitch)turn(yaw*clamp((at-yawSince)*.001,0,dt)*1.68,
      pitch*clamp((at-pitchSince)*.001,0,dt)*1.38);
    let forward = Number(keys.has('KeyW')) - Number(keys.has('KeyS')) + (stick?.forward ?? 0);
    let side=Number(keys.has('KeyD'))-Number(keys.has('KeyA'))+(stick?.side??0);
    const walk=forward?clamp((at-walkSince)*.001,0,dt):0;
    const strafe=side?clamp((at-strafeSince)*.001,0,dt):0;
    const held=Math.max(walk,strafe);
    if(walk<held)forward*=walk/held;
    if(strafe<held)side*=strafe/held;
    const sin = Math.sin(look.y),
      cos = Math.cos(look.y);
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const speed = ((forward < 0 ? 1.43 : 1.8) * (sprint ? 1.55 : 1)) / Math.max(1, Math.hypot(forward, side));
    const x0 = feet.x,
      y0 = feet.y,
      z0 = feet.z,
      wasAir = gait.airborne;
    if (forward || side) {
      // Smooth acceleration only. The current controls own the direction;
      // release, opposing keys and a centred stick all stop immediately.
      const ax = (side * cos - forward * sin) * speed,
        az = (-forward * cos - side * sin) * speed;
      const keep = clamp((ax * velocity.x + az * velocity.y) / (ax * ax + az * az), 0, 1);
      const w=1-Math.exp(-24*held),stride=held+((keep-1)*w)/24;
      velocity.set(ax, az).multiplyScalar(keep + (1 - keep) * w);
      gather(x0, z0, radius + Math.hypot(ax, az) * stride);
      const rest = advance(ax * stride, az * stride);
      // Two independent key commands can deliberately sidestep a desk.
      // A single key or stick vector never falls through to a world axis.
      if (rest && forward && side && !stick) {
        const distance = rest * stride * speed;
        if (advance(side * cos * distance, -side * sin * distance) === 1)
          advance(-forward * sin * distance, -forward * cos * distance);
      }
    }
    if(gait.heat===2){
      if(feet.x!==x0||feet.z!==z0)heat.clear();
      else{
        velocity.set(0,0);
        gather(x0,z0,radius+(heat.planning?retreatReach:.15));
        heat.retreat(x0,z0,level,dt,floor,sweep,advance,standing||gait.airborne);
      }
    }
    if(push){
      const rest=Math.max(0,push-dt/.245),d=.42*(push*push-rest*rest);
      gather(feet.x,feet.z,radius+d);
      push=advance(pushX*d,pushZ*d)?0:rest;
    }
    const mx=feet.x-x0,
      mz = feet.z - z0,
      walked = Math.hypot(mx, mz);
    if (walked < 1e-7 || velocity.lengthSq() < 0.0001) velocity.set(0, 0);
    const settling = !!compression;
    if (settling) {
      landingAge += dt;
      if (landingAge > 0.58) compression = 0;
    }
    if (standing || gait.airborne) vertical(dt, forward || side);
    if (
      !walked &&
      !yaw &&
      !pitch &&
      feet.y === y0 &&
      !wasAir &&
      !gait.weight &&
      !gait.turn &&
      !gait.lean &&
      !gait.run &&
      !recoil &&
      !settling &&
      !gait.travel.lengthSq()
    )
      return;
    const weight = gait.airborne ? 0 : Math.min(1, walked / (dt * 1.8));
    const ease = 1 - Math.exp(-dt * 16);
    gait.run += ((sprint ? weight : 0) - gait.run) * ease;
    gait.weight += (weight - gait.weight) * ease;
    gait.lean += (clamp((mx * cos - mz * sin) / (dt * 1.8), -1, 1) - gait.lean) * ease;
    gait.turn *= 1 - ease;
    recoil = Math.max(0, recoil - dt * 5.8);
    if (gait.weight < 0.001) gait.weight = 0;
    if (gait.run < 0.001) gait.run = 0;
    if (Math.abs(gait.lean) < 0.001) gait.lean = 0;
    if (Math.abs(gait.turn) < 0.0002) gait.turn = 0;
    // Shutter travel in metres, not frame displacement. Low FPS must not
    // turn a short exposure into a long smear. Wall contact gives zero.
    if (!reduced) gait.travel.set(mx, 0, mz).multiplyScalar((0.0009 + 0.0021 * gait.run) / dt);
    if (walked > 1e-6) {
      move(feet, mx, mz, radius, feet.y - start.y);
      if (!gait.airborne && !wasAir) {
        const before = Math.floor(gait.phase / Math.PI);
        gait.phase += (walked * Math.PI) / (0.73 + 0.17 * gait.run);
        if (Math.floor(gait.phase / Math.PI) !== before)
          footstep(gait.steps++, weight + 0.17 * gait.run, footing());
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
  window.addEventListener('pointerup',cancelPointer);
  function useDoor(){return room.duel?.knock(camera)||landing?.use(camera,player)}
  if(room.duel){
    const buttons=room.duel.touch;
    if(buttons){
      buttons.use.addEventListener('pointerdown',e=>{
        if(!live()||e.button!==0)return;
        e.preventDefault();unlock();useDoor();
      });
      buttons.guard.addEventListener('pointerdown',e=>{
        if(!live()||e.button!==0)return;
        e.preventDefault();unlock();buttons.guard.setPointerCapture(e.pointerId);
        room.duel.block(e.pointerId,true);
      });
      for(const type of ['pointerup','pointercancel','lostpointercapture'])
        buttons.guard.addEventListener(type,e=>room.duel.block(e.pointerId,false));
      // Keyboard and assistive activation have no pointerdown. Clicks
      // attached to an actual pointer must not repeat its action on release.
      buttons.use.addEventListener('click',e=>{
        if(e.detail||e.pointerType||!live())return;
        unlock();useDoor();
      });
      buttons.guard.addEventListener('click',e=>{
        if(e.detail||e.pointerType||!live())return;
        unlock();room.duel.block('button',!room.duel.guarding);
      });
      buttons.guard.addEventListener('blur',()=>room.duel.block('button',false));
      for(const type of ['keydown','keyup'])buttons.guard.addEventListener(type,e=>{
        if(e.code!=='Space'&&e.code!=='Enter')return;
        e.preventDefault();
        if(e.repeat||!live())return;
        if(type==='keydown')unlock();
        room.duel.block('button',type==='keydown');
      });
    }
    canvas.addEventListener('contextmenu',event=>event.preventDefault());
    // Pointer events only report down/up for the first/last mouse button.
    // Releasing right while left is still down must lower the guard too.
    canvas.addEventListener('mousedown',e=>{if(e.button===2&&live())room.duel.block('mouse',true)});
    window.addEventListener('mouseup',e=>{if(e.button===2)room.duel.block('mouse',false)});
    window.addEventListener('pointercancel',()=>room.duel.block('mouse',false));
  }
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
    if(e.code==='KeyB'&&room.duel){
      e.preventDefault();if(!e.repeat)room.duel.block('key',true);
    }else if(e.code==='KeyR'&&nextTrack){
      if (e.shiftKey || e.repeat || e.defaultPrevented || e.isComposing || document.hidden) return;
      e.preventDefault();
      nextTrack();
      unlock();
    } else if (e.code === 'KeyE' && (landing || grab)) {
      e.preventDefault();
      if (!e.repeat) {
        unlock();
        if(!useDoor())grab?.();
      }
    } else if (e.code === 'Space' || e.code === 'Enter') {
      if (e.target.tagName === 'BUTTON') return;
      e.preventDefault();
      if (!e.repeat) {
        unlock();
        if (e.code === 'Space') jump();
        else fire('Enter');
      }
    } else if (trackMovement(e)) {
      e.preventDefault();
      if (e.repeat) return;
      unlock();
      canvas.focus({ preventScroll: true });
    } else if (e.code === 'Escape') halt();
  });
  window.addEventListener(
    'keyup',
    (e) => {
      if(keys.delete(e.code))direction(e);
    if(e.code==='KeyB')room.duel?.block('key',false);
      if (e.code === 'Enter') stop('Enter');
      if (e.code === 'KeyE') room.textiles?.drapes.release();
    },
    true,
  );
  window.addEventListener('blur', halt);
  window.addEventListener('pagehide', halt);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) halt();
  });
  const player = {attach,
    shove(yaw){pushX=Math.sin(yaw);pushZ=Math.cos(yaw);push=1},
    fall(dt){if(gait.airborne){vertical(dt,false);pose()}},
    threshold(arrival=false){
      const x=arrival?5.68:4.76;
      grounded();feet.set(x,start.y+landing.floor(x,5.59,room.loft.level),5.59);
      look.set(arrival?.2:0,Math.PI*.5,0);halt();
    },
    step,
    reset,
    unstick,
    halt,
    trackMovement,
    impact,
    gait,
    feet,
    radius,
    get level() {
      return feet.y - start.y;
    },
  };
  return player;
}
