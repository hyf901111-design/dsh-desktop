// Bake the actual neighbourhood outside the glass from a single central
// station. A cylindrical strip keeps the park out of the live scene graph.
import * as T from 'three'
import { district } from './community-scene.mjs'
import { exterior } from './community-buildings.mjs'
import { Surfaces } from '../src/surfaces'
import plan from '../assets/venues/community.json'
import { pavilion } from '../src/theater-plan'

export async function outlook(night) {
  const { scene } = district(night)
  const site = plan.sites.theater
  const surfaces = new Surfaces()
  await surfaces.load()
  for (const [id, { x, z, scale, turn, center }] of Object.entries(plan.sites)) {
    if (id === 'theater') continue
    const house = exterior(id, surfaces, night)
    const world = new T.Group()
    const pivot = new T.Group()
    pivot.position.set(0, 0.51, -center)
    pivot.add(...house.scene.children.filter((o) => o.isGroup))
    world.add(pivot)
    world.position.set(x, 0.214, z)
    world.rotation.y = turn
    world.scale.setScalar(scale)
    scene.add(world)
  }
  // Only the neighbourhood belongs in the reflection. Suppress the proxy
  // shadows used on the ground tile when seen from the theatre itself.
  scene.traverse((o) => {
    if (o.isMesh && !o.material.colorWrite) o.visible = false
  })
  const sky = night ? 0x243351 : 0xb8d4e5
  scene.background = new T.Color(sky)
  scene.fog = new T.Fog(sky, 12, night ? 71 : 65)
  const gl = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  gl.setSize(2048, 512)
  const panorama = new T.WebGLCubeRenderTarget(768, {
    generateMipmaps: true,
    minFilter: T.LinearMipMapLinearFilter,
  })
  const camera = new T.CubeCamera(0.22, 210, panorama)
  camera.position.set(site.x, 2.32, site.z)
  gl.shadowMap.enabled = true
  gl.shadowMap.autoUpdate = false
  gl.shadowMap.needsUpdate = true
  camera.update(gl, scene)
  const strip = new T.ShaderMaterial({
    uniforms: { park: { value: panorama.texture }, sweep: { value: pavilion.viewArc }, turn: { value: site.turn } },
    vertexShader: `varying vec2 tex;
       void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `varying vec2 tex;
      uniform samplerCube park;
      uniform float sweep,turn;
      void main(){
        float a=(tex.x-.5)*sweep+turn;
        vec3 dir=vec3(sin(a),(tex.y-.5)*1.18,cos(a));
        vec3 rgb=textureCube(park,dir).rgb;
        vec3 sky=mix(vec3(${night ? '0.025,0.045,0.094' : '0.465,0.643,0.767'}),
                     vec3(${night ? '0.014,0.019,0.043' : '0.132,0.342,0.586'}),max(0.,dir.y*1.69));
        gl_FragColor=vec4(mix(rgb,sky,smoothstep(.085,.36,dir.y)),1.);
        #include <colorspace_fragment>
      }`,
  })
  const plane = new T.Mesh(new T.PlaneGeometry(2, 2), strip)
  plane.frustumCulled = false
  gl.render(plane, new T.Camera())
  const frame = gl.domElement.toDataURL('image/webp', 0.91).split(',')[1]
  panorama.dispose()
  strip.dispose()
  gl.dispose()
  return frame
}
