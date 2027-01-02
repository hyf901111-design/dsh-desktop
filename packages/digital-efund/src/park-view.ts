import * as T from 'three'
import { neighbourhood } from '../tools/community-background.mjs'
import { easing } from './camera'
import { plan } from './community'
import { pavilion } from './theater-plan'
import type { Surfaces } from './surfaces'
import type { Venue } from './venue-switch'
import type { OfficeCamera } from './visit'
import type { ParkPhoto } from './computer-flight'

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
  const closeup = new T.WebGLRenderTarget(1, 1, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter })
  // Use the same low-resolution render target and existing park shaders
  // while moving. Only a single textured quad touches the main framebuffer.
  const display = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ map: target.texture }))
  // The street stays in focus on approach. As the camera settles beside the
  // bowl, soften only the distant facades, leaving the paving under it sharp.
  const focusDepth = { value: 0 }
  const size = new T.Vector2()
  display.material.onBeforeCompile = shader => {
    shader.uniforms.focusDepth = focusDepth
    shader.fragmentShader = 'uniform float focusDepth;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      float blur = focusDepth * smoothstep(.045,.49,vMapUv.y);
      vec3 park = textureLod(map,vMapUv,blur*2.18).rgb;
      diffuseColor.rgb *= mix(park, park * .57 + vec3(.007,.012,.019), blur);
    `)
  }
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  flat.position.z = 1
  const pose = new T.Matrix4(),
    lens = new T.Matrix4()
  let last: Venue | 'fountain' | undefined
  let lastProgress = 1
  let shadows = true
  // This render target contains only the scenery outside the windows. Its
  // pixels are invariant while the camera, viewport and lighting match.
  let saved: { photo: ParkPhoto; texture: T.Texture; bitmap: ImageBitmap } | undefined
  function clearSaved() {
    if (!saved) return
    saved.bitmap.close()
    saved.texture.dispose()
    saved = undefined
  }
  function district(night: boolean) {
    if (!park || park.night !== night) {
      park?.dispose()
      park = neighbourhood(surfaces, night)
      shadows = true
    }
    return park
  }
  return {
    // Only assemble the shared scenery. Upload, shadows and rendering
    // stay in draw(), after the venue request succeeds.
    prepare(night: boolean) {
      if (!park && !saved) district(night)
    },
    async photograph(): Promise<ParkPhoto | undefined> {
      if (saved) return saved.photo
      if (!park || last !== 'office' || lastProgress !== 1) return
      const { width, height } = target
      const night = park.night
      const pixels = new Uint8Array(width * height * 4)
      await gl.readRenderTargetPixelsAsync(target, 0, 0, width, height, pixels)
      const canvas = new OffscreenCanvas(width, height)
      const context = canvas.getContext('2d')
      if (!context) return
      context.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), width, height), 0, 0)
      return { image: await canvas.convertToBlob({ type: 'image/png' }), night }
    },
    async restore(photo: ParkPhoto, signal: AbortSignal) {
      const bitmap = await createImageBitmap(photo.image, { colorSpaceConversion: 'none' }).catch(() => undefined)
      if (!bitmap) return
      if (signal.aborted) return bitmap.close()
      clearSaved()
      // WebGL readback starts at the bottom row. Upload in that same order.
      const texture = new T.Texture(bitmap)
      texture.flipY = texture.generateMipmaps = false
      texture.minFilter = T.LinearFilter
      texture.needsUpdate = true
      saved = { photo, texture, bitmap }
      last = undefined
    },
    // Render the actual street while the map camera lowers to eye level.
    // The accessible DOM fixture occupies the same plane as the park prop.
    street(eye: T.PerspectiveCamera, night: boolean, waterTime?: number) {
      clearSaved()
      const town = district(night)
      const previous = gl.getRenderTarget()
      const autoClear = gl.autoClear
      const fountain = waterTime !== undefined
      const background = fountain ? closeup : target
      display.material.map = background.texture
      gl.getDrawingBufferSize(size)
      const ratio = Math.min(.64, Math.sqrt(430000 / Math.max(1, size.x * size.y)))
      const width = Math.max(1, Math.round(size.x * ratio))
      const height = Math.max(1, Math.round(size.y * ratio))
      focusDepth.value = fountain ? T.MathUtils.smoothstep(eye.fov, 1, 12) : 0
      const focus = fountain ? plan.fountain : plan.bulletin
      const m = eye.matrixWorld.elements
      const yaw = Math.atan2(m[8], m[10])
      for (const key of Object.keys(town.buildings) as Venue[]) {
        const { lot, model, height, coverage } = town.buildings[key]
        const x = plan.sites[key].x - focus.x, z = plan.sites[key].z - focus.z
        const near = x * Math.sin(yaw) + z * Math.cos(yaw)
        const edge = span(key, yaw)
        const gap = Math.abs(x * Math.cos(yaw) - z * Math.sin(yaw)) - edge
        const below = (near - edge) * m[9] - height * Math.hypot(m[8], m[10])
        // Clear the restaurant parapet before reaching the height of its roof.
        coverage.value = near <= 0 ? 1 : T.MathUtils.smoothstep(Math.max(gap, below), -1.2, 1.1)
        model.visible = true
        lot.visible = coverage.value > 0
      }
      town.bulletin.visible = fountain
      town.fountain.group.visible = !fountain
      try {
        // Once the lens settles, reuse the static street. Only the close
        // sculpture, water and spray are drawn at full resolution each frame.
        if (!fountain || last !== 'fountain' || shadows || width !== background.width || height !== background.height ||
          !pose.equals(eye.matrixWorld) || !lens.equals(eye.projectionMatrix)) {
          background.setSize(width, height)
          gl.setRenderTarget(background)
          gl.shadowMap.needsUpdate = shadows
          gl.render(town.scene, eye)
          shadows = false
          last = fountain ? 'fountain' : undefined
          pose.copy(eye.matrixWorld)
          lens.copy(eye.projectionMatrix)
        }
        gl.setRenderTarget(null)
        gl.render(display, flat)
        if (fountain) {
          gl.autoClear = false
          gl.clearDepth()
          town.fountain.group.visible = true
          town.fountain.step(waterTime)
          gl.render(town.fountain.group, eye)
        }
      } finally {
        gl.autoClear = autoClear
        gl.setRenderTarget(previous)
        town.bulletin.visible = true
        town.fountain.group.visible = true
      }
    },
    invalidate() {
      clearSaved()
      last = undefined
      shadows = true
    },
    draw(camera: OfficeCamera, venue: Venue, night: boolean, width: number, height: number, progress = 1, approaching = false) {
      // The theatre already wraps the audience in the baked curved panorama.
      // Flat glazing in the other buildings looks out on the live park.
      const inside = camera instanceof T.PerspectiveCamera && camera.near <= 38
      if (inside && venue === 'theater') return undefined
      const ratio = inside ? Math.min(0.85, Math.sqrt(680000 / (width * height))) :
        Math.min(0.55, Math.sqrt(330000 / (width * height)))
      const w = Math.max(1, Math.round(width * ratio)),
        h = Math.max(1, Math.round(height * ratio))
      if (saved) {
        if (last === undefined) {
          pose.copy(camera.matrixWorld)
          lens.copy(camera.projectionMatrix)
          last = 'office'
        }
        const { photo, texture, bitmap } = saved
        // On an immediate second approach the monitor fills the frame.
        // Keep the distant scenery behind the live desk during that zoom.
        // A free camera move, resize or theme change restores the live park.
        if (venue === 'office' && progress === 1 && night === photo.night &&
            (approaching || (bitmap.width === w && bitmap.height === h &&
              pose.equals(camera.matrixWorld) && lens.equals(camera.projectionMatrix))))
          return { texture, opacity: night ? 0.37 : 0.32 }
        clearSaved()
      }
      const park = district(night)
      // Reuse the window scenery during the short push to an office screen,
      // just as we do for a restored photo. Leave the live desk and occupants
      // in 3D and avoid reallocating the park target as the lens changes.
      if (approaching && !shadows && last === 'office' && venue === last && progress === 1 && lastProgress === 1)
        return { texture: target.texture, opacity: night ? 0.37 : 0.32 }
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
      clearSaved()
      park?.dispose()
      target.dispose()
      closeup.dispose()
      display.geometry.dispose()
      display.material.dispose()
    },
  }
}
