import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, DataTexture, DoubleSide,
  Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial,
  RepeatWrapping, ShapeUtils, SphereGeometry, SRGBColorSpace, TubeGeometry, Vector2, Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const turn = Math.PI * 2
export const finish = (roughness, metalness = 0, extra) => new MeshStandardMaterial({
  roughness, metalness, vertexColors: true, side: DoubleSide, ...extra,
})

// The swatches are printed in sRGB; the tints on the mesh are linear.
export function swatch(width, height, sample) {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const [rgb, gain] = sample((x + .5) / width, (y + .5) / height)
    const i = 4 * (y * width + x)
    pixels[i] = (rgb >> 16) * gain
    pixels[i + 1] = (rgb >> 8 & 255) * gain
    pixels[i + 2] = (rgb & 255) * gain
    pixels[i + 3] = 255
  }
  return colourMap({ data: new Uint8Array(pixels.buffer), width, height })
}

// A worker-printed swatch must sample exactly like one printed in this realm.
export function colourMap({ data, width, height }) {
  const map = new DataTexture(data, width, height)
  map.colorSpace = SRGBColorSpace
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

export function join(...parts) {
  return parts.length === 1 ? parts[0] : mergeGeometries(parts)
}

// For the intact model keep the unbroken skin only, never coplanar internal faces.
export function fracture(skins, caps) {
  const geometry = mergeGeometries(skins)
  const cuts = skins.map((part, i) => {
    if (!caps[i].length) return part
    for (const cap of caps[i]) cap.attributes.outside.array.fill(0)
    return join(part, ...caps[i])
  })
  return { geometry, cuts }
}

function tint(geometry, rgb) {
  const n = geometry.attributes.position.count
  if (rgb !== undefined) {
    const color = new Color(rgb)
    const colors = new Float32Array(3 * n)
    for (let i = 0; i < n; i++) color.toArray(colors, i * 3)
    geometry.setAttribute('color', new BufferAttribute(colors, 3))
  }
  geometry.setAttribute('outside', new BufferAttribute(new Float32Array(n).fill(1), 1))
  return geometry
}

export function box(at, dimensions, color) {
  return tint(new BoxGeometry(...dimensions).translate(...at), color)
}

export function bead(at, radii, color, n = 8) {
  return tint(new SphereGeometry(1, n, Math.max(4, n >> 1)).scale(...radii).translate(...at), color)
}

export function cord(points, radius, color, divisions = points.length * 2, sides = 5) {
  const path = new CatmullRomCurve3(points.map(p => new Vector3(...p)))
  return tint(new TubeGeometry(path, divisions, radius, sides), color)
}

// One indexed strip per curved surface. Matching seam normals keep the join
// invisible even where the pattern's UVs wrap or change direction.
export function grid(columns, rows, sample, closed = false) {
  const color = new Color()
  const stride = columns + 1, count = stride * (rows + 1)
  const pos = new Float32Array(count * 3), uv = new Float32Array(count * 2), colors = new Float32Array(count * 3)
  const Index = count > 65535 ? Uint32Array : Uint16Array
  const indices = new Index(columns * rows * 6)
  let k = 0
  for (let y = 0; y <= rows; y++) for (let x = 0; x <= columns; x++) {
    const [p, rgb, u = x / columns, v = y / rows] = sample(x, y)
    const a = y * stride + x
    pos[3*a] = p[0]; pos[3*a+1] = p[1]; pos[3*a+2] = p[2]
    uv[2*a] = u; uv[2*a+1] = v
    color.set(rgb).toArray(colors, 3*a)
    if (x < columns && y < rows) {
      const b = a + stride
      indices[k++] = a; indices[k++] = a + 1; indices[k++] = b
      indices[k++] = b; indices[k++] = a + 1; indices[k++] = b + 1
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(pos, 3))
  geo.setAttribute('uv', new BufferAttribute(uv, 2))
  geo.setAttribute('color', new BufferAttribute(colors, 3))
  geo.setIndex(new BufferAttribute(indices, 1))
  geo.computeVertexNormals()
  if (closed) {
    const normals = geo.attributes.normal
    const a = new Vector3(), b = new Vector3()
    for (let i = 0; i < pos.length / 3; i += stride) {
      a.fromBufferAttribute(normals, i).add(b.fromBufferAttribute(normals, i + columns)).normalize()
      normals.setXYZ(i, a.x, a.y, a.z)
      normals.setXYZ(i + columns, a.x, a.y, a.z)
    }
  }
  return tint(geo)
}

// A possibly concave cut surface. Project on the two specified axes; keep the
// original winding of the perimeter, including on the reverse side of a tear.
export function face(points, rgb, axes = [0, 1], uv = points.map(p => axes.map(i => p[i]))) {
  const poly = points.map(p => new Vector2(p[axes[0]], p[axes[1]]))
  const index = ShapeUtils.triangulateShape(poly, []).flat()
  if (ShapeUtils.isClockWise(poly)) index.reverse()
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(points.flat(), 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv.flat(), 2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return tint(geo, rgb)
}
