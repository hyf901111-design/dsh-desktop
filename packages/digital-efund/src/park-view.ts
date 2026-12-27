import * as T from 'three'
import { neighbourhood } from '../tools/community-background.mjs'
import framing from '../assets/venues/framing.json'
import { easing } from './camera'
import { plan } from './community'
import { pavilion } from './theater-plan'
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

// Project the two footprints onto the horizontal and vertical camera axes.
// A foreground roof must clear the near edge of the open room, including a
// small gutter for its shadow. Behind the room, natural occlusion is correct.
function span(key: Venue, yaw: number) {
  const { turn, scale } = plan.sites[key]
  if (key === 'theater') return pavilion.eave * scale + 0.6
  return (10.9 * scale + 0.68) * (Math.abs(Math.cos(yaw - turn)) + Math.abs(Math.sin(yaw - turn)))
}

export function neighbourVisibility(venue: Venue, key: Venue, eye: T.Camera, height: number, progress = 1) {
  const m = eye.matrixWorld.elements
  const yaw = Math.atan2(m[8], m[10])
  const x = plan.sites[key].x - plan.sites[venue].x
  const z = plan.sites[key].z - plan.sites[venue].z
  const near = x * Math.sin(yaw) + z * Math.cos(yaw)
  if (near <= 0) return 1
  const extent = span(venue, yaw) + span(key, yaw)
  const across = Math.abs(x * Math.cos(yaw) - z * Math.sin(yaw)) - extent
  const below = (near - extent) * m[9] - height * Math.hypot(m[8], m[10])
  const clear = T.MathUtils.smoothstep(Math.max(across, below), 0.45, 4.0)
  return 1 - (1 - clear) * T.MathUtils.smoothstep(near, 0, 4) * easing(progress)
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
        const eye = parkLens(camera, venue, park.buildings[venue].model.matrixWorld, progress)
        for (const key of Object.keys(park.buildings) as Venue[]) {
          const { lot, model, height, coverage } = park.buildings[key]
          model.visible = key !== venue
          coverage.value = key === venue ? 1 : neighbourVisibility(venue, key, eye, height, progress)
          lot.visible = coverage.value > 0
        }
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
