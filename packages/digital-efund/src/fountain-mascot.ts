import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { random } from './kit'

import { carvePedestal, baseY, baseZ } from './fountain-stone'

// Use the supplied mascot's 640-unit front elevation throughout the carving.
// The ear span, visor, single egg-shaped body and flat feet share one scale.
const scale = 1 / 244
const origin = new T.Vector3(0, baseY, baseZ)
const point = (x: number, y: number, z: number) => new T.Vector3(x, 594 - y, z).multiplyScalar(scale).add(origin)
// The stream starts just inside the recessed lip, in the same frame as the hand.
const outlet = new T.Vector3(0, 70, 159)
export const spout = outlet.clone().multiplyScalar(scale).add(origin)
export const spoutAxis = new T.Vector3(0, 0.57, 1).normalize()

// Project aggregate along all three axes. Mipmaps average the mica and dark
// mineral inclusions at map scale instead of producing crawling noise.
function carvedStone() {
  const rng = random(7734)
  const size = 256
  const texels = new Uint8Array(size * size * 4)
  for (let i = 0; i < texels.length; i += 4) {
    for (let channel = 0; channel < 3; channel++) texels[i + channel] = rng() * 256
    texels[i + 3] = 255
  }
  const map = new T.DataTexture(texels, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  const material = new T.MeshBasicMaterial({ map, vertexColors: true })
  const varyings = 'varying vec3 localPosition, surfaceNormal, viewNormal;\n'
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      varyings +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      localPosition = position;
      surfaceNormal = normal;
      viewNormal = normalMatrix * normal;`,
      )
    shader.fragmentShader =
      varyings +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec3 a = pow(abs(normalize(surfaceNormal)),vec3(5.));
      a /= a.x+a.y+a.z;
      vec3 p = localPosition * .32;
      vec3 grains = a.x*texture2D(map,p.zy).rgb + a.y*texture2D(map,p.xz).rgb + a.z*texture2D(map,p.xy).rgb;
      vec2 st = vec2(p.x + .61*p.z,p.y - .54*p.z);
      vec3 quartz = texture2D(map,st*.55).rgb;
      vec3 pits = texture2D(map,st*1.96).rgb;
      float clouds = texture2D(map,st*.049).b;
      float grain = .97 + .18*(grains.x-.5) + .132*(quartz.x-.5) + .112*(clouds-.5);
      grain += .26*smoothstep(.773,.97,grains.y) - .42*smoothstep(.781,.943,grains.z);
      grain += .21*(pits.x-.5) - .29*smoothstep(.81,.93,pits.y);
      grain -= .17*smoothstep(.79,.93,quartz.z);
      float rim = pow(1.-abs(normalize(viewNormal).z),3.);
      // Soft contact where the soles bear on the upper lip of the plinth.
      vec2 feet=localPosition.xz-vec2(0.,${baseZ});
      float sole=length(vec2((abs(feet.x)-.50)*1.92,(feet.y-.1+.155*feet.x)*2.15));
      float onTop=(1.-smoothstep(.003,.06,abs(localPosition.y-${baseY})));
      grain *= 1. - onTop * (.51*(1.-smoothstep(.75,1.15,sole))+.19*(1.-smoothstep(.91,1.52,sole)));
      diffuseColor.rgb *= grain;
      diffuseColor.rgb += .074*rim*(.5+grains.r) + .026*smoothstep(.86,.995,quartz.y);
    `,
      )
  }
  return material
}

// The plaza has no global point lights. Bake the local stone shading, the
// soft occlusion under the cheeks and the pool's blue bounce into one mesh.
export function stoneMascot(night: boolean) {
  const parts: T.BufferGeometry[] = []
  const granite = 0xa5a6a5,
    pale = 0xc8c6be,
    graphite = 0x474b50,
    trim = 0x8d8d8a
  let frame = new T.Matrix4()
  const cavities: [T.Vector3, number][] = [
    [point(0, 223, 4), 0.588],
    [point(0, 415, 0), 0.61],
    [point(0, 306, 116), 0.315],
    [point(-204, 396, 37), 0.195],
    [point(202, 377, 56), 0.202],
    [point(119, 471, 156), 0.158],
    [point(0, 611, 0), 0.602],
  ]
  const light = new T.Vector3(-0.74, 0.8, 0.52).normalize()
  const edge = new T.Vector3(0.68, 0.6, -0.78).normalize()
  const p = new T.Vector3(),
    n = new T.Vector3(),
    delta = new T.Vector3()
  function add(shape: T.BufferGeometry, shade = granite) {
    shape.applyMatrix4(frame)
    const { position, normal } = shape.attributes
    if (!shape.index) shape.setIndex(Array.from({ length: position.count }, (_, i) => i))
    const color = new T.Color(shade)
    const colors = new T.BufferAttribute(new Float32Array(position.count * 3), 3)
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i)
      n.fromBufferAttribute(normal, i)
      let ambient = 1
      for (const [center, radius] of cavities) {
        delta.subVectors(center, p)
        const falloff = Math.min(1, (radius * radius) / Math.max(0.01, delta.lengthSq()))
        ambient *= 1 - 0.82 * falloff * Math.max(0, n.dot(delta.normalize()))
      }
      const key = Math.max(0, n.dot(light)),
        rim = Math.max(0, n.dot(edge))
      const luminance = ambient * (night ? 0.181 + 0.782 * key + 0.783 * rim : 0.399 + 0.87 * key + 0.593 * rim)
      const water = (night ? 0.217 : 0.089) * (1 - n.y) * Math.max(0, 1 - Math.abs(p.y - 1.13) * 0.45)
      colors.setXYZ(
        i,
        color.r * (luminance * 1.025 + water * 0.16),
        color.g * (luminance + water * 0.87),
        color.b * (luminance * (night ? 1.09 : 0.985) + water),
      )
    }
    shape.setAttribute('color', colors)
    parts.push(shape)
  }
  function oval(x: number, y: number, z: number, rx: number, ry: number, rz: number, shade = granite, roll = 0) {
    add(new T.SphereGeometry(1, 32, 20).scale(rx, ry, rz).rotateZ(roll).translate(x, y, z), shade)
  }
  function softBox(x: number, y: number, z: number, w: number, h: number, d: number, r: number, shade: number) {
    add(new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z), shade)
  }
  carvePedestal(add)
  frame.makeScale(scale, scale, scale).setPosition(origin)

  // Circular sections share vertices, including the seam. Normals and the
  // polished toe channels stay continuous all the way around the carving.
  function surface(rings: number, slices: number, row: (k: number) => (j: number) => T.Vector3, shade = granite) {
    const pos: number[] = [],
      indices: number[] = []
    for (let k = 0; k <= rings; k++) {
      const sample = row(k)
      for (let j = 0; j < slices; j++) {
        const q = sample(j)
        pos.push(q.x, q.y, q.z)
        if (k < rings) {
          const i = k * slices + j,
            next = k * slices + ((j + 1) % slices)
          indices.push(i, i + slices, next, next, i + slices, next + slices)
        }
      }
    }
    const mesh = new T.BufferGeometry()
    mesh.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    mesh.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2))
    mesh.setIndex(indices)
    mesh.computeVertexNormals()
    add(mesh, shade)
  }
  // Interpolate closed elliptical sections. On the arms the cross-sections
  // turn with the wrist, keeping the bend free of seams.
  type Section = [x: number, y: number, z: number, width: number, depth: number]
  function carve(rows: Section[], bend = false, sculpt?: (p: T.Vector3) => void) {
    const centers = new T.CatmullRomCurve3(
      rows.map(([x, y, z]) => new T.Vector3(x, 594 - y, z)),
      false,
      'catmullrom',
      0.42,
    )
    const radii = new T.CatmullRomCurve3(
      rows.map(([, , , w, d]) => new T.Vector3(w, d, 0)),
      false,
      'catmullrom',
      0.42,
    )
    const rings = (rows.length - 1) * 5,
      slices = sculpt ? 112 : bend ? 28 : 48
    const right = new T.Vector3(1, 0, 0),
      front = new T.Vector3(0, 0, 1),
      axis = new T.Vector3(0, 0, 1)
    const profile: Section[] = []
    surface(rings, slices, (k) => {
      const t = k / rings,
        c = centers.getPoint(t),
        size = radii.getPoint(t)
      if (bend) {
        const dir = centers.getTangent(t)
        right.crossVectors(axis, dir).normalize()
        front.crossVectors(dir, right).normalize()
      }
      profile.push([c.x, c.y, c.z, size.x, size.y])
      return (j) => {
        const a = (j * Math.PI * 2) / slices
        const p = c
          .clone()
          .addScaledVector(right, size.x * Math.sin(a))
          .addScaledVector(front, size.y * Math.cos(a))
        sculpt?.(p)
        return p
      }
    })
    return profile
  }
  const belly = carve([
    [0, 78, 0, 0, 0],
    [0, 87, 0, 68, 77],
    [0, 113, 0, 119, 115],
    [0, 169, 0, 149, 141],
    [0, 246, 0, 158, 153],
    [0, 301, 0, 171, 162],
    [0, 372, 0, 168, 157],
    [0, 432, 0, 170, 161],
    [0, 479, -3, 156, 149],
    [0, 514, -5, 118, 122],
    [0, 541, -6, 60, 66],
    [0, 548, -6, 0, 0],
  ])
  // The ankles are tucked under the belly. Stagger the toes, not the legs.
  for (const side of [-1, 1]) {
    const z = side < 0 ? 16 : -14
    // One continuous foot, narrowing at the heel. Two shallow grooves fan
    // out from the instep, leaving the sole and the rounded ankle intact.
    carve(
      [
        [107 * side, 444, z, 0, 0],
        [108 * side, 481, z, 56, 68],
        [108 * side, 507, z, 60, 75],
        [116 * side, 527, z, 70, 82],
        [133 * side, 543, z + 10, 88, 98],
        [145 * side, 560, z + 17, 105, 112],
        [148 * side, 578, z + 21, 111, 117],
        [147 * side, 588, z + 21, 111, 116],
        [147 * side, 593, z + 21, 106, 111],
        [147 * side, 595, z + 21, 100, 106],
      ],
      false,
      (p) => {
        const forward = T.MathUtils.smoothstep(p.z - z, 4, 73) * (1 - T.MathUtils.smoothstep(p.y, 36, 67))
        const x = side * p.x - (p.z - z - 90) * 0.23
        const groove = (center: number, w: number) => Math.exp(-(((x - center) / w) ** 2))
        const grooves = groove(136, 8) + groove(202, 8)
        const fold = forward * grooves
        p.z += forward * (9 * groove(94, 36) - 16 * grooves - Math.max(0, x - 128) * 0.137)
        p.y -= T.MathUtils.smoothstep(p.y, 0, 22) * (fold * 8 + forward * Math.max(0, x - 127) * 0.045)
      },
    )
    oval(side * 171, 354, 0, 65, 71, 63)
    softBox(side * 151, 393, 87, 35, 65, 58, 15, pale)
  }
  carve(
    [
      [-128, 317, -7, 0, 0],
      [-166, 348, 1, 35, 47],
      [-198, 386, 15, 52, 60],
      [-212, 426, 37, 52, 56],
      [-212, 455, 65, 51, 52],
      [-202, 481, 91, 44, 45],
      [-180, 495, 110, 34, 37],
      [-161, 495, 123, 20, 26],
      [-154, 495, 129, 0, 0],
    ],
    true,
  )
  oval(-181, 129, 130, 35, 21, 20, granite, -0.49)
  carve(
    [
      [132, 316, -2, 0, 0],
      [168, 351, 8, 43, 49],
      [201, 392, 36, 53, 55],
      [212, 423, 77, 51, 55],
      [197, 460, 112, 47, 49],
      [152, 487, 136, 42, 44],
      [96, 512, 133, 38, 42],
      [51, 530, 127, 36, 38],
      [15, 536, 125, 33, 35],
      [-7, 536, 124, 31, 32],
      [-25, 536, 124, 26, 27],
      [-36, 536, 124, 16, 17],
      [-40, 536, 124, 0, 0],
    ],
    true,
  )
  oval(48, 76, 149, 34, 19, 21, granite, 0.22)
  const direction = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), spoutAxis)
  function collar(section: [number, number][], shade: number) {
    const profile = section.map(([r, distance]) => new T.Vector2(r, distance))
    add(new T.LatheGeometry(profile, 40).applyQuaternion(direction).translate(outlet.x, outlet.y, outlet.z), shade)
  }
  collar([[20, -24], [20, -5], [19, 0], [17, 3], [14, 4], [11, 4], [10, 3]], pale)
  collar([[10, 3], [10, -3], [0, -3]], graphite)
  // One sweep over the visor, two small tufts behind it.
  for (const [x, y, z, w, h, roll] of [
    [-58, 490, -13, 41, 37, -0.64],
    [40, 498, -23, 34, 49, 0.35],
    [-13, 509, 3, 44, 60, 0.76],
  ]) {
    const tuft = new T.SphereGeometry(1, 32, 20)
    const p = tuft.attributes.position
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i)
      p.setXYZ(i, w * p.getX(i) * (1 - 0.19 * t), h * t, 43 * p.getZ(i) - 6 * t * t)
    }
    tuft.computeVertexNormals()
    add(tuft.rotateZ(roll).translate(x, y, z))
  }

  oval(0, 594 - 307, 96, 158, 109, 97, pale)
  const smile = new T.CatmullRomCurve3(
    [
      [-24, 325, 191],
      [4, 326, 192],
      [33, 320, 191],
      [60, 298, 186],
    ].map(([x, y, z]) => new T.Vector3(x, 594 - y, z)),
  )
  add(new T.TubeGeometry(smile, 22, 2.8, 8), 0x717475)
  // Wrap the inlaid eye pixels onto the same arc as the dark polished visor.
  function dome(x: number, y: number) {
    return 216 - 0.00341 * x * x - 0.00072 * (y - 188) ** 2
  }
  function visor(width: number, height: number, z: number, shade: number) {
    const shape = new T.SphereGeometry(1, 64, 36)
    const v = shape.attributes.position
    const round = (a: number) => Math.sign(a) * Math.abs(a) ** 0.736
    for (let i = 0; i < v.count; i++) {
      const u = round(v.getX(i)),
        x = u * width
      const v1 = round(v.getY(i))
      const y = 185 - height * v1 + 13 * u * u + 7 * (1 - v1) * Math.sin(u * 3.14) ** 2
      const d = v.getZ(i)
      v.setXYZ(i, x, 594 - y, dome(x, y) + z + (d >= 0 ? 15 * round(d) - 15 : 81 * d - 15))
    }
    shape.computeVertexNormals()
    add(shape, shade)
  }
  visor(157, 80, 0, pale)
  visor(142, 67, 9, graphite)
  function pixel(x: number, y: number, w: number, h: number) {
    const tile = new RoundedBoxGeometry(w, h, 9, 2, 1.8)
    const v = tile.attributes.position
    for (let i = 0; i < v.count; i++) {
      const xx = x + v.getX(i),
        yy = y - v.getY(i)
      v.setXYZ(i, xx, 594 - yy, dome(xx, yy) + 7 + v.getZ(i))
    }
    add(tile, 0xfffdf6)
  }
  for (const side of [-1, 1]) pixel(side * 54, 211, 25, 25)
  pixel(-54, 181, 49, 13)
  pixel(54, 169, 25, 13)
  for (const side of [-1, 1]) pixel(54 + side * 18.6, 181, 12.7, 13)
  oval(0, 594 - 260, 210, 46, 21, 24, trim)
  // Conform the four rounded rays to the sampled belly. A flat extruded
  // badge here would cut into the round belly and lose its lower point.
  const ray = new T.Path()
  ray.moveTo(0, 35)
  ray.bezierCurveTo(-3, 35, -5, 33, -5, 30)
  ray.bezierCurveTo(-5.6, 15, -15, 5.6, -30, 5)
  ray.bezierCurveTo(-33, 5, -35, 3, -35, 0)
  const outline = Array.from({ length: 4 }, (_, i) =>
    ray
      .getSpacedPoints(16)
      .slice(0, -1)
      .map((p) => p.rotateAround(new T.Vector2(), (i * Math.PI) / 2)),
  ).flat()
  const relief = [
    [0, 6],
    [0.42, 6],
    [0.75, 6],
    [0.905, 5.8],
    [0.965, 5.2],
    [1, 3.7],
    [1.015, -2],
  ]
  surface(
    relief.length - 1,
    outline.length,
    (i) => (j) => {
      const [s, d] = relief[i],
        x = s * outline[j].x,
        y = 594 - 456 + s * outline[j].y
      const k = belly.findIndex((p) => p[1] <= y)
      const a = belly[k - 1],
        b = belly[k],
        t = (a[1] - y) / (a[1] - b[1])
      const w = T.MathUtils.lerp(a[3], b[3], t)
      const depth = T.MathUtils.lerp(a[4], b[4], t) * Math.sqrt(1 - (x / w) ** 2)
      return new T.Vector3(x, y, depth + T.MathUtils.lerp(a[2], b[2], t) + d)
    },
    0xe3e1d6,
  )
  const geometry = mergeGeometries(parts)
  const figure = new T.Mesh(geometry, carvedStone())
  figure.castShadow = true
  figure.name = '灰石雕像'
  return figure
}
