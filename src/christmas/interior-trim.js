import { Color } from 'three'
import { face, grid, join } from './craft.js'

// Mitred rebates around a panel facing +Z. The section runs from the back
// towards the centre; keep separate normals at the corners and back arris.
export function panel(width, height, profile, color, repeatX = 1, repeatY = 1, open = false) {
  const x = width / 2, y = height / 2, tint = new Color()
  const corner = (i, [inset, z]) => [(i === 1 || i === 2 ? 1 : -1) * (x - inset),
    (i < 2 ? -1 : 1) * (y - inset), z]
  const uv = ([u, v]) => [(u / width + .5) * repeatX, (v / height + .5) * repeatY]
  const dye = ([, , gain, rgb = color]) => tint.set(rgb).multiplyScalar(gain)
  const parts = []
  for (let i = 0; i < 4; i++) {
    const strip = (start, count) => grid(1, count, (a, b) => {
      const row = profile[start + b], p = corner((i + a) % 4, row)
      return [p, dye(row), ...uv(p)]
    })
    parts.push(strip(0, 1), strip(1, profile.length - 2))
  }
  const fill = (row, order) => {
    const points = order.map(i => corner(i, row))
    return face(points, dye(row), [0, 1], points.map(uv))
  }
  if (open) {
    // Inner return and back of a hollow frame, not a second panel.
    for (let i = 0; i < 4; i++) parts.push(grid(1, 1, (s, t) => {
      const row = t ? profile[0] : profile.at(-1)
      return [corner((i + s) % 4, row), dye(row)]
    }))
  } else {
    parts.push(fill(profile[0], [3, 2, 1, 0]), fill(profile.at(-1), [0, 1, 2, 3]))
  }
  return join(...parts)
}

// Section in XY (clockwise from the back foot) extruded along the wall.
export function moulding(z, width, profile) {
  const count = profile.length
  const point = (i, end) => [profile[i][0], profile[i][1], z + (end - .5) * width]
  const skin = grid(1, count, (i, j) => [point(j % count, i), profile[j % count][2]])
  return join(skin, face(profile.map((_, i) => point(i, 0)), profile[0][2]),
    face(profile.map((_, i) => point(count - 1 - i, 1)), profile[0][2]))
}
