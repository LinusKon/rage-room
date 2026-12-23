import { face, grid, join, turn } from './craft.js'
import { spun } from './salon-forms.js'

export const gold = 0xffd185, brass = 0xd59348, bronze = 0x87451f, ivory = 0xffedc5
export const blue = 0x101d2c, jade = 0x0c423d, ruby = 0x9c1023

// Work in the clockmaker's elevation: +x to the right, +z towards the viewer.
export function coin(x, y, profile, color, n = 32) {
  return spun(profile, color, n).rotateX(Math.PI / 2).translate(x, y, 0)
}

// A hollow turning. Run the cross-section up the outer edge, across the face
// and back down the bore. Used for the bezel, pulley holes and open wheels.
export function rim(x, y, profile, n = 48) {
  return grid(n, profile.length, (i, j) => {
    const [r, z, color] = profile[j % profile.length], a = turn * i / n
    return [[x + r * Math.cos(a), y + r * Math.sin(a), z], color]
  }, true)
}

export function band(x, y, r, width, z, h, color, n) {
  return rim(x, y, [[r, z, bronze], [r, z + h, color],
    [r - width, z + h, color], [r - width, z, bronze]], n)
}

export function relief(outline, z, h, color, edge = bronze) {
  const back = outline.map(([x, y]) => [x, y, z])
  const front = outline.map(([x, y]) => [x, y, z + h])
  const sides = grid(back.length, 1, (i, j) => [(j ? front : back)[i % back.length], edge], true)
  return join(sides, face(front, color), face(back.reverse(), edge))
}

// A fluted palmette, alternating highlights on the two folds of each leaf.
export function fan(radius, arc, count) {
  const folds = 2 * count
  return grid(folds, 3, (i, j) => {
    const a = arc * (i / folds - .5), crest = i % 2
    const len = radius * (1 - .26 * Math.abs(2 * i / folds - 1))
    const r = j === 0 ? radius * .095 : len * (j === 1 ? .79 : j === 2 ? .83 : crest ? 1 : .9)
    const color = j === 1 ? brass : j === 2 ? bronze : crest ? 0xffe1a2 : 0xb56a32
    return [[r * Math.sin(a), r * Math.cos(a), .002 + .038 * r * crest], color]
  })
}
