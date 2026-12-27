import * as T from 'three'
import { buildOffice } from '../src/floor'
import { buildRestaurant } from '../src/restaurant'
import { buildTheater } from '../src/theater'
import { buildLibrary } from '../src/library'
import { Surfaces } from '../src/surfaces'
import { lighting } from '../src/lighting'
import { createRenderer } from '../src/render'
import { makeStaff } from '../src/actors'
import { exterior } from './community-buildings.mjs'
import plan from '../assets/venues/community.json'

// Frame the union of the shell and its contents. Both passes have exactly
// the same lens, image registration, floor height and light/dark variant.
export async function models(venue) {
  const surfaces = new Surfaces()
  await surfaces.load()
  const world =
    venue === 'library'
      ? buildLibrary(surfaces)
      : venue === 'theater'
        ? buildTheater(surfaces)
        : venue === 'mcdonalds'
          ? buildRestaurant(surfaces)
          : await buildOffice(surfaces)
  const room = world.scene
  const light = world.light ?? lighting(room, surfaces, venue === 'mcdonalds')
  const staff = makeStaff(room, surfaces, false, world.layout)
  staff.assign([], 'preview', new Set())
  const yaw = plan.yaw - plan.sites[venue].turn,
    pitch = plan.pitch
  const center = new T.Vector3(0, 3, 1.8)
  const cam = new T.OrthographicCamera(-24, 24, 24, -24, 0.1, 140)
  cam.position
    .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    .multiplyScalar(68)
    .add(center)
  cam.lookAt(center)
  world.cutaway({ x: 0, z: 1.8, height: 32, yaw, pitch, meeting: false, eye: false })
  const canvas = document.createElement('canvas')
  const live = createRenderer(canvas, world.steam, venue === 'mcdonalds', venue === 'theater')
  const gl = live.gl
  const mask = new T.WebGLRenderTarget(1, 1, { samples: 4 })
  function silhouette(scene, width, height) {
    const previous = scene.background
    scene.background = null
    mask.setSize(width, height)
    gl.setRenderTarget(mask)
    gl.setClearColor(0, 0)
    gl.shadowMap.needsUpdate = true
    gl.render(scene, cam)
    const pixels = new Uint8Array(width * height * 4)
    gl.readRenderTargetPixels(mask, 0, 0, width, height, pixels)
    gl.setRenderTarget(null)
    scene.background = previous
    return pixels
  }
  function relight(theme) {
    light(new Date(2026, 0, 1, 12), false, theme)
    world.update?.(1)
    staff.update(0, 0, yaw)
  }
  relight('light')
  const outer = exterior(venue, surfaces, false)
  const n = 768
  let x0 = n,
    x1 = 0,
    y0 = n,
    y1 = 0
  for (const scene of [outer, room]) {
    const pixels = silhouette(scene, n, n)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++)
        if (pixels[(y * n + x) * 4 + 3] > 12) {
          x0 = Math.min(x0, x)
          x1 = Math.max(x1, x)
          y0 = Math.min(y0, y)
          y1 = Math.max(y1, y)
        }
  }
  const aspect = 1.2
  const w = (Math.max(x1 - x0 + 7, (y1 - y0 + 7) * aspect) * 48) / n
  const x = ((x0 + x1 + 1 - n) * 24) / n,
    y = ((y0 + y1 + 1 - n) * 24) / n
  cam.left = x - w / 2
  cam.right = x + w / 2
  cam.top = y + w / (2 * aspect)
  cam.bottom = y - w / (2 * aspect)
  cam.updateProjectionMatrix()
  const width = 1200,
    height = 1000
  live.resize(width, height)
  const art = document.createElement('canvas')
  art.width = width
  art.height = height
  const brush = art.getContext('2d')
  const frames = []
  for (const theme of ['light', 'dark']) {
    relight(theme)
    const facade = theme === 'light' ? outer : exterior(venue, surfaces, true)
    for (const [scene, stem] of [
      [room, venue],
      [facade, venue + '-exterior'],
    ]) {
      const pixels = silhouette(scene, width, height)
      const shape = brush.createImageData(width, height)
      for (let row = 0; row < height; row++) {
        const offset = (height - 1 - row) * width * 4
        shape.data.set(pixels.subarray(offset, offset + width * 4), row * width * 4)
      }
      live.render(scene, cam, 68, 0, true)
      live.present(cam, 1000, scene === room ? world.cinema?.film : undefined)
      brush.putImageData(shape, 0, 0)
      brush.globalCompositeOperation = 'source-in'
      brush.drawImage(canvas, 0, 0)
      frames.push([stem + '-' + theme, art.toDataURL('image/webp', 0.91).split(',')[1]])
    }
  }
  mask.dispose()
  live.dispose()
  return { frames, camera: { yaw, pitch, x, y, width: w } }
}
