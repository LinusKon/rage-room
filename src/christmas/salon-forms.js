import { face, fracture, grid, join, turn } from './craft.js'

const stock = {
  board: 'wood', fitting: 'metal', festoon: 'metal', vessel: 'glass', glazing: 'glass',
  upholstery: 'fabric', fabric: 'fabric', lamp: 'glass', paper: 'paper', panel: 'ceramic',
  gift: 'paper', lid: 'paper', bow: 'fabric',
}

// Describe the solid rails of open fittings in the sculpt's coordinates.
// The rigid body sits at the centre of the actual mesh, including its trim.
export function compound(geometry, shapes) {
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox
  for (const { at } of shapes) {
    at[0] -= (min.x + max.x) / 2
    at[1] -= (min.y + max.y) / 2
    at[2] -= (min.z + max.z) / 2
  }
  geometry.userData.colliders = shapes
  return geometry
}

// Compose each collection about its own origin; the game needs the skin, the
// fracture surfaces and the sockets all in the same apartment coordinates.
export function place(add, x, z, angle = 0) {
  return (key, type, label, parent, mass, material, shape, lights) => {
    const { geometry = shape, cuts } = shape
    const move = g => g.rotateY(angle).translate(x, 0, z)
    move(geometry)
    cuts?.forEach(move)
    if (angle && geometry.userData.colliders) for (const shape of geometry.userData.colliders) {
      const [u, , v] = shape.at
      shape.at[0] = u * Math.cos(angle) + v * Math.sin(angle)
      shape.at[2] = v * Math.cos(angle) - u * Math.sin(angle)
      const [pitch, yaw, roll] = shape.rotation ?? [0, 0, 0]
      shape.rotation = [pitch, angle + yaw, roll, 'YXZ']
    }
    if (lights) for (const { at } of lights) {
      const [u, , v] = at
      at[0] = x + u * Math.cos(angle) + v * Math.sin(angle)
      at[2] = z - u * Math.sin(angle) + v * Math.cos(angle)
    }
    add({ key, type, label, kind: stock[type], parent, mass, geometry, material, cuts, lights })
    return key
  }
}

// Clockwise when seen from below. Each profile goes from the foot up the
// outside, over the lip and, on the open vessels, back down the inside.
function ring(profile, column, row, sides) {
  const [radius, y, , flute = 0] = profile[row], a = turn * column / sides
  const r = column % 2 ? radius - flute : radius
  return [r * Math.cos(a), y, -r * Math.sin(a)]
}

export function spun(profile, color, sides = 24) {
  const last = profile.length - 1
  const skin = grid(sides, last, (i, j) => [ring(profile, i, j, sides), profile[j][2] ?? color], true)
  function end(j) {
    return face(Array.from({ length: sides }, (_, i) => ring(profile, j ? i : -i, j, sides)),
      profile[j][2] ?? color, [0, 2])
  }
  return join(skin, end(0), end(last))
}

// Cut lead crystal along the actual facets. A full wall section continues
// through the lip; only the exposed radial faces use the fresh cut tint.
export function crystal(profile, color, sides = 24, sectors = 6) {
  const skins = [], caps = [], last = profile.length - 1
  const section = [[0, profile[0][1], 0], ...profile.map(([r, y]) => [r, y, 0]), [0, profile[last][1], 0]]
  for (let k = 0; k < sectors; k++) {
    const lo = Math.round(sides * k / sectors), hi = Math.round(sides * (k + 1) / sectors)
    const skin = grid(hi - lo, last, (i, j) => [ring(profile, i + lo, j, sides), profile[j][2] ?? color,
      (i + lo) / sides, j / last])
    function end(j) {
      const points = [[0, profile[j][1], 0]]
      for (let i = lo; i <= hi; i++) points.push(ring(profile, i, j, sides))
      return face(j ? points : points.reverse(), profile[j][2] ?? color, [0, 2])
    }
    skins.push(join(skin, end(0), end(last)))
    caps.push([face(section, 0xddeef1).rotateY(turn * lo / sides),
      face(section.slice().reverse(), 0xddeef1).rotateY(turn * hi / sides)])
  }
  return fracture(skins, caps)
}

export const power = (v, exponent) => Math.abs(v) < 1e-12 ? 0 : Math.sign(v) * Math.abs(v) ** exponent
