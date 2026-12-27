import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { inflateSync, strToU8 } from 'fflate'
import mascot from '../assets/yuanli-stone.json'
import { random } from './kit'
import { carvePedestal, baseY, baseZ } from './fountain-stone'

// The stream starts inside the lower belly. The stone itself hides its origin.
export const spout = new T.Vector3(0, baseY + 0.31, baseZ + 0.335)

// tools/prepare-yuanli.py bakes the STL into three compressed vertex/index
// streams. Scale the entire sculpture uniformly, keeping both soles at y=0.
function sculpture() {
  const decode = (data: string) => inflateSync(strToU8(atob(data), true))
  const position = decode(mascot.position)
  const index = decode(mascot.index)
  const points = new Int16Array(position.buffer, position.byteOffset, position.byteLength / 2)
  const indices = new Uint16Array(index.buffer, index.byteOffset, index.byteLength / 2)
  const shape = new T.BufferGeometry()
  shape.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  shape.setAttribute('color', new T.BufferAttribute(decode(mascot.color), 3, true))
  shape.setIndex(new T.BufferAttribute(indices, 1))
  shape.setAttribute('uv', new T.BufferAttribute(new Float32Array(shape.attributes.position.count * 2), 2))
  const scale = 2.31 / mascot.height
  shape.scale(scale, scale, scale).translate(0, baseY, baseZ)
  shape.computeVertexNormals()
  return shape
}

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
      // Blend independent projections for the mineral grains and fine pits.
      vec3 grains = a.x*texture2D(map,p.zy).rgb + a.y*texture2D(map,p.xz).rgb + a.z*texture2D(map,p.xy).rgb;
      vec3 fine = 1.96 * p;
      vec3 pits = a.x*texture2D(map,fine.zy).rgb + a.y*texture2D(map,fine.xz).rgb + a.z*texture2D(map,fine.xy).rgb;
      vec2 quartz = texture2D(map,p.xy*.55).rg;
      float clouds = texture2D(map,(p.xy + vec2(.61,-.54)*p.z)*.049).b;
      float grain = .97 + .21*(grains.x-.5) + .07*(quartz.x-.5) + .112*(clouds-.5);
      grain += .26*smoothstep(.773,.97,grains.y) - .42*smoothstep(.768,.943,grains.z);
      grain += .21*(pits.x-.5) - .37*smoothstep(.77,.93,pits.y);
      grain -= .17*smoothstep(.79,.93,pits.z);
      float rim = pow(1.-abs(normalize(viewNormal).z),3.);
      // Soft contact where the soles bear on the upper lip of the plinth.
      vec2 feet=localPosition.xz-vec2(0.,${baseZ});
      float sole=length(vec2((abs(feet.x)-.50)*1.92,(feet.y-.052)*2.15));
      float onTop=(1.-smoothstep(.003,.06,abs(localPosition.y-${baseY})));
      grain *= 1. - onTop * (.51*(1.-smoothstep(.75,1.15,sole))+.19*(1.-smoothstep(.91,1.52,sole)));
      diffuseColor.rgb *= grain;
      diffuseColor.rgb += .074*rim*(.5+grains.r) + .026*smoothstep(.86,.995,quartz.y);
    `,
      )
  }
  return material
}

// The figure already carries baked contact shadows. Apply the plaza light
// and the pool's bounce to the carving and its pedestal in one draw call.
export function stoneMascot(night: boolean) {
  const parts: T.BufferGeometry[] = []
  const light = new T.Vector3(-0.74, 0.8, 0.52).normalize()
  const edge = new T.Vector3(0.68, 0.6, -0.78).normalize()
  const n = new T.Vector3()
  function add(shape: T.BufferGeometry, shade?: number) {
    const { position, normal, color: tones } = shape.attributes
    if (!shape.index) shape.setIndex(Array.from({ length: position.count }, (_, i) => i))
    const color = new T.Color(shade)
    const colors = new T.BufferAttribute(new Float32Array(position.count * 3), 3)
    for (let i = 0; i < position.count; i++) {
      if (tones) color.fromBufferAttribute(tones, i)
      n.fromBufferAttribute(normal, i)
      const key = Math.max(0, n.dot(light)),
        rim = Math.max(0, n.dot(edge))
      const luminance = night ? 0.181 + 0.782 * key + 0.783 * rim : 0.399 + 0.87 * key + 0.593 * rim
      const water = (night ? 0.217 : 0.089) * (1 - n.y) * Math.max(0, 1 - Math.abs(position.getY(i) - 1.13) * 0.45)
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
  carvePedestal(add)
  add(sculpture())
  const geometry = mergeGeometries(parts)
  const figure = new T.Mesh(geometry, carvedStone())
  figure.castShadow = true
  figure.name = '灰石雕像'
  return figure
}
