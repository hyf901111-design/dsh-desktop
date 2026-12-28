// A single distant skyline beyond the river, shared by every window in
// town. Trees, paths and other buildings keep their real depth in front.
import * as T from 'three'
import { paintTexture } from '../src/surfaces'
import { city } from '../src/finishes'

export function horizon(scene, night) {
  scene.background = new T.Color(night ? 0x0c172c : 0x9abece)
  const map = paintTexture(3584, 384, (p, w, h) => city(p, w, h, night ? 1 : 0), false)
  const sky = new T.MeshBasicMaterial({
    map,
    side: T.BackSide,
    depthWrite: false,
    fog: false,
    color: night ? 0x989fb0 : 0xeaf5fe,
  })
  // Put the skyline on the far plane, even for a short indoor lens.
  sky.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\n gl_Position.z = gl_Position.w;',
    )
  }
  const ring = new T.Mesh(new T.CylinderGeometry(131, 131, 76, 112, 1, true), sky)
  ring.name = '河岸远景'
  ring.position.y = 13
  ring.frustumCulled = false
  ring.renderOrder = 1
  scene.add(ring)
}
