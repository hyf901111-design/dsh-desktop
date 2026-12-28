// These passes run offline. The navigation view only composites the
// resulting registered images, including while a roof is being lifted.
import * as T from 'three'
import plan from '../assets/venues/community.json'
import { Surfaces } from '../src/surfaces'
import { district } from './community-scene.mjs'
import { mountShell } from './community-background.mjs'

async function facades(lots, night) {
  const surfaces = new Surfaces()
  await surfaces.load()
  const buildings = new T.Scene()
  for (const [name, site] of Object.entries(plan.sites)) {
    const lot = lots[name].clone(false)
    mountShell(lot, name, site, surfaces, night)
    buildings.add(lot)
  }
  return buildings
}

// Orthographic map: along any one camera ray, the higher point is nearer
// to the viewer. Store the nearest opaque park surface in centimetres.
// No RGB or time-of-day lighting is needed for the walkers' depth test.
export async function streetHeights() {
  const { scene, camera, lots } = district(false, 1024)
  const { width, height } = plan.foreground
  Object.assign(camera, { left: -width / 2, right: width / 2, top: height / 2, bottom: -height / 2 })
  camera.updateProjectionMatrix()
  scene.traverse((object) => {
    if (object.material?.transparent || object.material?.colorWrite === false) object.visible = false
  })
  // The video sign and facades are independent UI targets but must
  // still mask silhouettes at the pixel level, including stair landings.
  scene.add(await facades(lots, false))
  const gl = new T.WebGLRenderer({ preserveDrawingBuffer: true })
  gl.setSize(width * 20, height * 20)
  scene.overrideMaterial = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexShader: `varying float h;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        h=world.y;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `varying float h;
      void main(){
        float aboveGround=h<.26 ? 0. : min(1.,(h-.16)/2.55);
        gl_FragColor=vec4(vec3(aboveGround),1.);
      }`,
  })
  gl.render(scene, camera)
  const data = gl.domElement.toDataURL('image/png').split(',')[1]
  gl.dispose()
  return data
}

export async function bake(night, width = 3560) {
  const { scene, camera, lots } = district(night, 4096, { bakingMap: true })
  const gl = new T.WebGLRenderer({ alpha: true, stencil: true, antialias: true, preserveDrawingBuffer: true })
  gl.setSize(width, Math.round((width * plan.height) / plan.width))
  gl.shadowMap.enabled = true
  gl.shadowMap.type = T.PCFSoftShadowMap
  gl.setClearColor(0, 0)
  const render = (quality) => {
    gl.render(scene, camera)
    return gl.domElement.toDataURL('image/webp', quality).split(',')[1]
  }
  const base = render(0.91)
  gl.shadowMap.autoUpdate = false
  const { width: w, height: h } = plan.foreground
  Object.assign(camera, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2 })
  camera.updateProjectionMatrix()
  gl.setSize(Math.round((width * w) / plan.width), Math.round((width * h) / plan.width))
  // Populate the depth buffer using the actual four buildings. Stencil
  // restricts the colour pass to their silhouettes plus a narrow bleed so
  // that resampling or a hover shadow cannot slice off the edge of a tree.
  const buildings = await facades(lots, night)
  const body = new T.MeshBasicMaterial({
    colorWrite: false,
    side: T.DoubleSide,
    depthWrite: false,
    stencilWrite: true,
    stencilRef: 1,
    stencilZPass: T.ReplaceStencilOp,
  })
  buildings.overrideMaterial = body
  for (const lot of buildings.children) {
    lot.scale.setScalar(1.065)
    lot.position.y -= 0.38
  }
  gl.render(buildings, camera)
  gl.autoClear = false
  for (const lot of buildings.children) {
    lot.scale.setScalar(1)
    lot.position.y += 0.38
  }
  body.depthWrite = true
  gl.render(buildings, camera)

  const box = new T.Box3()
  scene.traverseVisible((mesh) => {
    if (!mesh.isMesh) return
    const mat = mesh.material
    // Leave cast shadows, paving, patches of light and the hidden
    // shadow-casting blocks in the base. Keep lamp heads and their halos.
    if (!mat.colorWrite || box.setFromObject(mesh).max.y <= 0.305 || (mat.transparent && !mesh.userData.lantern)) {
      mesh.visible = false
      return
    }
    if (mesh.userData.lantern) mat.blending = T.NormalBlending
    mat.stencilWrite = true
    mat.stencilWriteMask = 0
    mat.stencilRef = 1
    mat.stencilFunc = T.EqualStencilFunc
  })
  const near = render(0.96)
  gl.dispose()
  return { base, near }
}
