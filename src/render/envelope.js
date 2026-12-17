import * as T from 'three';

// In an oblique photo the back of an axis-aligned box can leave an entire extra room out
// of sight. Cut only the invisible wedge, perpendicular to the horizontal viewing direction.
export function rearPlane([left, right, back, near], bindPose) {
  const n = new T.Vector3(0, 0, -1).transformDirection(bindPose);
  n.y = 0;
  n.normalize();
  const origin = new T.Vector3().setFromMatrixPosition(bindPose).addScaledVector(n, -0.48);
  const normalX = n.x,
    normalZ = n.z;
  const corners = [
    [left, back],
    [right, back],
    [right, near],
    [left, near],
  ];
  const dist = ([x, z]) => (x - origin.x) * normalX + (z - origin.z) * normalZ;
  const ends = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i],
      b = corners[(i + 1) % 4],
      da = dist(a),
      db = dist(b);
    if (da < 0 === db < 0) continue;
    const t = da / (da - db);
    ends.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
  }
  if (ends.length !== 2) return null;
  const [[ax, az], [bx, bz]] = ends;
  return {
    x: (ax + bx) / 2,
    z: (az + bz) / 2,
    yaw: Math.atan2(n.x, n.z),
    width: Math.hypot(bx - ax, bz - az) + 0.04,
    normalX,
    normalZ,
  };
}

export function closeRoom(shell, layout, bindPose) {
  const [left, right, back, near, top] = layout.box;
  const rear = rearPlane(layout.box, bindPose);
  const wall = new T.MeshStandardMaterial({ color: layout.wallTint ?? 0xb9a78a, roughness: 0.94 });
  const edge = new T.MeshStandardMaterial({
    color: wall.color.clone().lerp(new T.Color(0xfff7de), 0.46),
    roughness: 0.83,
  });
  const finish = new T.Group();
  shell.add(finish);
  function panel(x, y, z, w, h, d, mat, yaw = 0) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    m.receiveShadow = true;
    finish.add(m);
  }
  const w = right - left,
    d = near - back,
    cx = (left + right) / 2,
    cz = (near + back) / 2;
  panel(cx, top / 2, near + 0.035, w, top, 0.07, wall);
  if (rear) panel(rear.x, top / 2, rear.z, rear.width, top, 0.04, wall, rear.yaw);
  // The photographed ceiling already contains its mouldings and pendant lights.
  panel(cx, 0.048, back, w, 0.096, 0.052, edge);
  for (const x of [left, right]) panel(x, 0.048, cz, 0.052, 0.096, d, edge);
  for (const y of [0.048, top - 0.045]) {
    panel(cx, y, near, w, 0.096, 0.052, edge);
    if (rear) panel(rear.x, y, rear.z, rear.width, 0.096, 0.08, edge, rear.yaw);
  }
  const sills = [];
  for (const { sill } of Object.values(layout.placed)) {
    if (!sill) continue;
    const [x, y, z, w, h, d] = sill;
    const ledge = new T.Mesh(new T.BoxGeometry(w, h, d), edge);
    ledge.position.set(x, y, z);
    ledge.receiveShadow = ledge.castShadow = true;
    shell.add(ledge);
    sills.push(sill);
  }
  return { rear, finish, sills };
}
