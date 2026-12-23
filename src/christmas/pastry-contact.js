import { Color, Vector3 } from 'three'
import { distanceToSkin } from './loft-fracture-support.js'

// Only plated solids. The cookie house carries a chimney, the biscotti
// crumbs and citrus curls have no solid inside, and the half-peeled fruit
// pulls apart at its six exposed segment membranes.
export function pastryKind({ type, key, loft }) {
  if (!loft) return
  if (type === 'produce') {
    if (key === 'suite-mandarins' || key === 'aperitivo-orange' || key === 'aperitivo-slice') return 'citrus'
    return
  }
  if (type !== 'carving') return
  if (key === 'suite-pudding') return 'pudding'
  if (key === 'suite-stollen' || key.startsWith('suite-slice')) return 'stollen'
  if (key === 'pastry-gateau') return 'gateau'
  if (key.startsWith('pastry-opera-')) return 'opera'
  if (key.startsWith('pastry-macaron-')) return 'macaron'
  if (key.startsWith('aperitivo-cantuccio-') || key === 'suite-toast') return 'biscuit'
}

// Authored cuts have the same actual icing, fruit and crumb as a live cut.
// -3 passes the UVs and tint through the host while still being a cut face
// for picking. All food sections use craft.fracture's signed float flag.
export function edibleCaps(p) {
  if (!p.cuts || !p.winter.key.startsWith('feast-') && !pastryKind(p.winter)) return
  for (const g of p.cuts) {
    const outside = g.attributes.outside.array
    for (let i = 0; i < outside.length; i++) if (outside[i] === 0) outside[i] = -3
  }
}

// The hook can lift a portion along the baker's original knife line.
// The mallet drives through several such portions. A point or blade instead
// starts on the uninterrupted loaf: a drill must not open all radial seams.
export function pastryProfile(p, source, kind, tool) {
  const pile = p.winter.key === 'suite-mandarins'
  const layer = kind === 'opera' || kind === 'macaron'
  const servings = kind === 'stollen' || kind === 'pudding' || kind === 'gateau'
  const portioned = source === p && p.cuts && (pile || servings && tool === 'mallet' || tool === 'pry')
  const lift = tool === 'pry' && (portioned || p.cuts?.includes(source.mesh.geometry))
  const tissue = source.mesh.geometry.userData.tissue ?? { kind, floor: p.box.min.y, center: p.center, pastry: true }
  if (layer && tissue.filling == null)
    tissue.filling = new Color().fromBufferAttribute(p.cuts[kind === 'opera' ? 2 : 0].attributes.color, 0).getHex()
  return { tissue, portioned, lift, layer, pile }
}

// Dimensions follow the baked layers in patisserie.js. Thin cream and
// cherry lines are exposed by an oblique slice as well as a lifted wedge.
export function crumbColour(p, tissue, fleck) {
  const h = p.y - tissue.floor
  switch (tissue.kind) {
    case 'pudding': return h > .138 ? 0xfff4da : fleck > .82 ? 0xffefc4 : 0xffdbbd
    case 'stollen': {
      const z = p.z - tissue.center.z - .012
      if (((h - .046) / .024) ** 2 + (z / .028) ** 2 < 1) return 0xffe8a9
      return fleck < -1.6 ? 0x732524 : fleck > 1.56 ? 0xe07726 : fleck > .25 ? 0xffd998 : 0xe9ad66
    }
    case 'gateau': return h < .026 ? 0xc77639 : h < .034 ? 0xffdba7 : h < .041 ? 0xb11032 :
      h < .065 ? 0xca854d : h < .078 ? 0xffe1ba : fleck > .7 ? 0x6e3032 : 0x471820
    case 'opera': return h < .028 || h > .062 ? 0x512522 : h < .038 ? 0xfff4dc : tissue.filling
    case 'macaron': return h >= .018 && h <= .026 ? 0xfff5df : tissue.filling
    case 'citrus': return fleck > .95 ? 0xffd077 : fleck < -.75 ? 0xe9550b : 0xff9420
    default: return fleck < -1.34 ? 0x8c4b20 : fleck > .95 ? 0xffebbe : 0xe5a953
  }
}

// The second row of mandarins sits on the lower row. A macaron's shell
// sits on its cream. Lose only the load over an absent layer, not the
// untouched half of the fruit bowl or all the pastries on the tier.
const near = new Vector3()
export function settleLayers(p, fall, pile) {
  const byHeight = p.shards.filter(q => !q.loose).sort((a, b) =>
    a.mesh.geometry.boundingBox.min.y - b.mesh.geometry.boundingBox.min.y)
  for (const q of byHeight) {
    const box = q.mesh.geometry.boundingBox
    if (box.min.y <= p.box.min.y + .0035) continue
    box.getCenter(near); near.y = box.min.y
    const radius = pile ? .035 : .004
    if (!byHeight.some(other => {
      if (q === other || other.loose) return false
      const g = other.mesh.geometry
      return g.boundingBox.min.y < box.min.y - .002 && distanceToSkin(g, near, radius) < radius
    })) fall(q)
  }
}
