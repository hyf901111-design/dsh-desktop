import * as T from 'three'
import { neighbourhood } from '../tools/community-background.mjs'
import { easing } from './camera'
import { plan } from './community'
import { pavilion } from './theater-plan'
import type { Surfaces } from './surfaces'
import type { Venue } from './venue-switch'
import type { OfficeCamera } from './visit'

// Carry the room lens across the map's site transform. Preserve off-centre
// framing during the map dissolve and the custom projection of a moving eye.
export function parkLens(source: OfficeCamera, venue: Venue, anchor: T.Matrix4) {
  const camera = source.clone()
  const site = plan.sites[venue]
  camera.position.applyMatrix4(anchor)
  camera.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), site.turn))
  if (camera instanceof T.OrthographicCamera) {
    camera.left *= site.scale
    camera.right *= site.scale
    camera.top *= site.scale
    camera.bottom *= site.scale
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
  // The apron and the overhanging disc share a centre. Whichever reaches
  // farther defines the silhouette, with the same shadow gutter as below.
  if (key === 'theater') return Math.max(pavilion.base * scale + pavilion.apron, pavilion.eave * scale)
  const radius = key === 'office' ? 12.4 : key === 'library' ? 12.71 : 10.9
  return (radius * scale + 0.68) * (Math.abs(Math.cos(yaw - turn)) + Math.abs(Math.sin(yaw - turn)))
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
  // Use the same low-resolution render target and existing park shaders
  // while moving. Only a single textured quad touches the main framebuffer.
  const display = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ map: target.texture }))
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  flat.position.z = 1
  const pose = new T.Matrix4(),
    lens = new T.Matrix4()
  let last: Venue | undefined
  let lastProgress = 1
  let shadows = true
  function district(night: boolean) {
    if (!park || park.night !== night) {
      park?.dispose()
      park = neighbourhood(surfaces, night)
      shadows = true
    }
    return park
  }
  return {
    // Render the actual street while the map camera lowers to eye level.
    // The accessible DOM fixture occupies the same plane as the park prop.
    board(eye: T.PerspectiveCamera, night: boolean) {
      const town = district(night)
      const previous = gl.getRenderTarget()
      const m = eye.matrixWorld.elements
      const yaw = Math.atan2(m[8], m[10])
      for (const key of Object.keys(town.buildings) as Venue[]) {
        const { lot, model, height, coverage } = town.buildings[key]
        const x = plan.sites[key].x - plan.bulletin.x, z = plan.sites[key].z - plan.bulletin.z
        const near = x * Math.sin(yaw) + z * Math.cos(yaw)
        const edge = span(key, yaw)
        const gap = Math.abs(x * Math.cos(yaw) - z * Math.sin(yaw)) - edge
        const below = (near - edge) * m[9] - height * Math.hypot(m[8], m[10])
        // Clear the restaurant parapet before reaching the height of its roof.
        coverage.value = near <= 0 ? 1 : T.MathUtils.smoothstep(Math.max(gap, below), -1.2, 1.1)
        model.visible = true
        lot.visible = coverage.value > 0
      }
      last = undefined
      town.bulletin.visible = false
      try {
        gl.setRenderTarget(target)
        gl.shadowMap.needsUpdate = shadows
        gl.render(town.scene, eye)
        gl.setRenderTarget(null)
        gl.render(display, flat)
        shadows = false
      } finally {
        gl.setRenderTarget(previous)
        town.bulletin.visible = true
      }
    },
    invalidate() {
      last = undefined
      shadows = true
    },
    draw(camera: OfficeCamera, venue: Venue, night: boolean, width: number, height: number, progress = 1) {
      // The theatre already wraps the audience in the baked curved panorama.
      // Flat glazing in the other buildings looks out on the live park.
      const inside = camera instanceof T.PerspectiveCamera && camera.near <= 38
      if (inside && venue === 'theater') return undefined
      const ratio = inside ? Math.min(0.85, Math.sqrt(680000 / (width * height))) :
        Math.min(0.55, Math.sqrt(330000 / (width * height)))
      const w = Math.max(1, Math.round(width * ratio)),
        h = Math.max(1, Math.round(height * ratio))
      const park = district(night)
      if (
        shadows ||
        last !== venue ||
        lastProgress !== progress ||
        w !== target.width ||
        h !== target.height ||
        !pose.equals(camera.matrixWorld) ||
        !lens.equals(camera.projectionMatrix)
      ) {
        const eye = parkLens(camera, venue, park.buildings[venue].model.matrixWorld)
        for (const key of Object.keys(park.buildings) as Venue[]) {
          const { lot, model, height, coverage } = park.buildings[key]
          model.visible = key !== venue
          coverage.value = key === venue || inside ? 1 : neighbourVisibility(venue, key, eye, height, progress)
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
      display.geometry.dispose()
      display.material.dispose()
    },
  }
}
