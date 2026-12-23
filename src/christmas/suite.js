import { face, finish, grid, join, swatch, turn } from './craft.js'
import { supper } from './suite-dinner.js'
import { cocktailBar, kitchen } from './suite-kitchen.js'

const { abs, cos, exp, pow, sign, sin } = Math

// Grain along X; the gold figure follows the undulations of the dark pores.
function walnut() {
  return swatch(256, 128, (u, v) => {
    const x = turn * u, y = turn * v
    const w = 9 * y + 2 * sin(x + y) + .78 * sin(2 * x - 3 * y) + .27 * sin(5 * x + 2 * y)
    const curl = sin(w + 1.6 * sin(.7 * sin(6 * y) + x))
    const pore = sin(5 * w + 2 * sin(7 * x + y)) + cos(6 * w + 3 * x + 1.2 * sin(19 * x))
    return [0xac6239, .87 + .125 * curl + .069 * sin(w * 3) + .043 * pore]
  })
}

function breccia() {
  return swatch(384, 256, (u, v) => {
    const x = u * turn, y = v * turn
    const f = x + y + .8 * sin(2 * x - y) + .26 * cos(4 * x + 2 * y)
    const t = f + .09 * sin(11 * y - 3 * x) + .032 * sin(17 * f + 5 * x) + .013 * sin(37 * x + 34 * y)
    const vein = abs(sin(t)), hair = abs(cos(2 * t + .36 * sin(7 * x)))
    const light = .96 - .16 * exp(-8 * vein) - .19 * exp(-28 * hair) + .046 * sin(5 * f)
    return [vein < .021 ? 0xae7850 : vein < .11 ? 0xc3afa1 : 0xffedd3, light]
  })
}

// A closed lathe, with an optional superelliptical cross-section for cushions
// and cabinetry. Profiles go from the underside to the lip, then down inside.
function turned(x, y, z, tint, profile, n = 24, depth = 1, power = 1) {
  const point = (i, j) => {
    const [r, h] = profile[j], a = i * turn / n
    const c = cos(a), s = sin(a)
    return [x + r * sign(c) * pow(abs(c), power), y + h, z - r * depth * sign(s) * pow(abs(s), power)]
  }
  const cap = j => {
    const p = Array.from({ length:n }, (_, i) => point(i, j))
    return face(j ? p : p.reverse(), profile[j][2] ?? tint, [0, 2])
  }
  return join(grid(n, profile.length - 1, (i, j) => [point(i, j), profile[j][2] ?? tint], true),
    cap(0), cap(profile.length - 1))
}

// Cut along the real joints of assemblies (e.g. chandelier prisms).
function loose(parts) {
  return { geometry:join(...parts), cuts:parts }
}

export function suite(add) {
  const metal = finish(.23, .73), glaze = finish(.18, .08), cloth = finish(.88), food = finish(.51)
  const glass = finish(.075, .036, { transparent:true, opacity:.026, depthWrite:false })
  const light = finish(.2, .05, { emissive:0xffb764, emissiveIntensity:2.1 })
  const stone = finish(.24, .08, { map:breccia() }), timber = finish(.33, .09, { map:walnut() })
  const part = (key, parent, label, kind, type, material, mass, model, lights) => {
    const mount = p => ['slab', 'wall', 'ceiling'].includes(p) ? p : `suite-${p}`
    add({ key:mount(key), parent:Array.isArray(parent) ? parent.map(mount) : mount(parent),
      label, kind, type, material, mass, lights, ...(model.isBufferGeometry ? { geometry:model } : model) })
    return key
  }
  const kit = { part, turned, loose, metal, glaze, glass, light, stone, timber, cloth, food,
    gold:0xe8ac59, bronze:0x96603c, cream:0xffeed4, ink:0x123338, red:0x9e2136 }
  supper(kit)
  cocktailBar(kit)
  kitchen(kit)
}
