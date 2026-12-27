import * as T from 'three'
import { neighbourhood } from '../tools/community-background.mjs'
import framing from '../assets/venues/framing.json'
import { easing } from './camera'
import { plan } from './community'
import type { Surfaces } from './surfaces'
import type { Venue } from './venue-switch'
import type { OfficeCamera } from './visit'

// Carry the room lens across the map's site transform. Preserve off-centre
// framing during the map dissolve and the custom projection of a moving eye.
export function parkLens(source: OfficeCamera, venue: Venue, anchor: T.Matrix4, progress = 1) {
  const camera = source.clone()
  const site = plan.sites[venue]
  camera.position.applyMatrix4(anchor)
  camera.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), site.turn))
  if (camera instanceof T.OrthographicCamera) {
    // The map was cropped around the facade, but the room opens on the
    // occupied floor. Start the streets at the facade crop, then join the room.
    const frame = framing[venue]
    const ratio = frame.width / frame.entry.width
    const remaining = 1 - easing(progress)
    const scale = site.scale * T.MathUtils.lerp(1, ratio, remaining)
    const dx = site.scale * (frame.x - ratio * frame.entry.x) * remaining
    const dy = site.scale * (frame.y - ratio * frame.entry.y) * remaining
    camera.left = camera.left * scale + dx
    camera.right = camera.right * scale + dx
    camera.top = camera.top * scale + dy
    camera.bottom = camera.bottom * scale + dy
    camera.near = -180
    camera.far = 310
    camera.updateProjectionMatrix()
  } else {
    camera.projectionMatrix.scale(new T.Vector3().setScalar(1 / site.scale))
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  }
  camera.updateMatrixWorld()
  return camera
}

// Only rebuild the low-resolution backdrop when its lens, site or lighting
// changes. It never participates in room depth, raycasting, bloom or picking.
export function createParkView(gl: T.WebGLRenderer, surfaces: Surfaces) {
  let park: ReturnType<typeof neighbourhood> | undefined
  const target = new T.WebGLRenderTarget(1, 1)
  const pose = new T.Matrix4(),
    lens = new T.Matrix4()
  let last: Venue | undefined
  let lastProgress = 1
  let shadows = true
  return {
    invalidate() {
      last = undefined
      shadows = true
    },
    draw(camera: OfficeCamera, venue: Venue, night: boolean, width: number, height: number, progress = 1) {
      if (camera instanceof T.PerspectiveCamera && camera.near <= 38) return undefined
      const ratio = Math.min(0.55, Math.sqrt(330000 / (width * height)))
      const w = Math.max(1, Math.round(width * ratio)),
        h = Math.max(1, Math.round(height * ratio))
      if (!park || park.night !== night) {
        park?.dispose()
        park = neighbourhood(surfaces, night)
        shadows = true
      }
      if (
        shadows ||
        last !== venue ||
        lastProgress !== progress ||
        w !== target.width ||
        h !== target.height ||
        !pose.equals(camera.matrixWorld) ||
        !lens.equals(camera.projectionMatrix)
      ) {
        for (const [key, house] of Object.entries(park.buildings)) house.visible = key !== venue
        const eye = parkLens(camera, venue, park.buildings[venue].matrixWorld, progress)
        target.setSize(w, h)
        gl.setRenderTarget(target)
        gl.shadowMap.needsUpdate = shadows
        gl.render(park.scene, eye)
        shadows = false
        last = venue
        lastProgress = progress
        pose.copy(camera.matrixWorld)
        lens.copy(camera.projectionMatrix)
      }
      return { texture: target.texture, opacity: night ? 0.37 : 0.32 }
    },
    dispose() {
      park?.dispose()
      target.dispose()
    },
  }
}
