import * as T from 'three'
import { buildOffice } from '../src/floor'
import { buildRestaurant } from '../src/restaurant'
import { buildTheater } from '../src/theater'
import { buildLibrary } from '../src/library'
import { Surfaces } from '../src/surfaces'
import { lighting } from '../src/lighting'
import { createRenderer } from '../src/render'
import { makeStaff } from '../src/actors'
import { Kit } from '../src/kit'
import { theaterCanopy, exterior } from './community-buildings.mjs'
import plan from '../assets/venues/community.json'

// Project the room's normal camera target (0, 3, 1.8) into the opening.
// Uniform scaling and a lens shift keep all the furniture in registration
// with the real 3D room when the user clicks through the roof.
function roomCrop({ opening, fit }, center, lens) {
  const { x, z, floor, scale, turn = 0 } = fit
  const offset = center
    .clone()
    .sub(new T.Vector3(x, 0, z))
    .multiplyScalar(scale)
  offset.applyAxisAngle(new T.Vector3(0, 1, 0), turn)
  offset.y += floor
  const target = opening.localToWorld(offset).sub(center)
  const { yaw, pitch } = lens
  const right = target.x * Math.cos(yaw) - target.z * Math.sin(yaw)
  const up = target.y * Math.cos(pitch) - (target.x * Math.sin(yaw) + target.z * Math.cos(yaw)) * Math.sin(pitch)
  return {
    yaw: yaw - turn,
    pitch,
    x: (lens.x - right) / scale,
    y: (lens.y - up) / scale,
    width: lens.width / scale,
  }
}

// Render the permanent building, including the interior, and just the removable
// roof in front of it. The same facade stays on screen throughout a hover.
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
  function aim({ yaw, x, y, width }, aspect = 1.2) {
    cam.position
      .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
      .multiplyScalar(68)
      .add(center)
    cam.lookAt(center)
    cam.left = x - width / 2
    cam.right = x + width / 2
    cam.top = y + width / (2 * aspect)
    cam.bottom = y - width / (2 * aspect)
    cam.updateProjectionMatrix()
  }
  const canvas = document.createElement('canvas')
  const live = createRenderer(canvas, world.steam, venue === 'mcdonalds', venue === 'theater')
  const gl = live.gl
  const mask = new T.WebGLRenderTarget(1, 1, { samples: 4 })
  // Depth-test the roof and aperture against the actual signboards,
  // gables and parapets. Red marks the exposed part, alpha the silhouette.
  // Count both faces of the curved gallery glass, including the tangent
  // bays. The roof must remain entirely inside the base alpha silhouette.
  const body = new T.MeshBasicMaterial({ color: 0x000000, side: world.cinema ? T.DoubleSide : T.FrontSide })
  const lid = new T.MeshBasicMaterial({ color: 0xff0000 })
  function matte({ scene, opening, roof }, width, height) {
    const previous = scene.background
    scene.background = null
    const materials = new Map()
    scene.traverseVisible((mesh) => {
      if (!mesh.isMesh) return
      materials.set(mesh, mesh.material)
      mesh.material = mesh.parent === opening || mesh.parent === roof ? lid : body
    })
    mask.setSize(width, height)
    gl.setRenderTarget(mask)
    gl.setClearColor(0, 0)
    gl.render(scene, cam)
    const pixels = new Uint8Array(width * height * 4)
    gl.readRenderTargetPixels(mask, 0, 0, width, height, pixels)
    gl.setRenderTarget(null)
    scene.background = previous
    materials.forEach((material, mesh) => (mesh.material = material))
    return pixels
  }
  // The live pavilion itself is the permanent layer. Even the seating
  // and the entrance sign are rendered on the same depth buffer as its rim.
  function pavilion(night) {
    const roof = Kit.build('银色天窗屋面', surfaces, (k) => theaterCanopy(k, night))
    room.add(roof)
    return { scene: room, roof }
  }
  if (world.cinema) world.cutaway({ eye: false, yaw, pitch })
  const outer = world.cinema ? pavilion(false) : exterior(venue, surfaces, false)
  aim({ yaw, x: 0, y: 0, width: 48 }, 1)
  const n = 768
  let x0 = n,
    x1 = 0,
    y0 = n,
    y1 = 0
  const pixels = matte(outer, n, n)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (pixels[(y * n + x) * 4 + 3] > 12) {
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
      }
  const aspect = 1.2
  const lens = {
    yaw,
    pitch,
    x: ((x0 + x1 + 1 - n) * 24) / n,
    y: ((y0 + y1 + 1 - n) * 24) / n,
    width: (Math.max(x1 - x0 + 7, (y1 - y0 + 7) * aspect) * 48) / n,
  }
  const entry = world.cinema ? lens : roomCrop(outer, center, lens)
  world.cutaway({ x: 0, z: 1.8, height: 40, yaw: entry.yaw, pitch, meeting: false, eye: false })
  const width = 1200,
    height = 1000
  live.resize(width, height)
  const art = document.createElement('canvas')
  art.width = width
  art.height = height
  const brush = art.getContext('2d', { willReadFrequently: true })
  // Both themes use the very same depth masks. Nothing outside the
  // permanent facade may appear, disappear or change the pointer target.
  aim(lens)
  const cover = matte(outer, width, height)
  outer.roof.visible = false
  const base = matte(outer, width, height)
  const offsets = [0.11, 0.31, 0.62].flatMap((distance) => {
    const step = 4 * Math.round((distance * width) / lens.width)
    return [-step, step, -width * step, width * step]
  })
  // Ambient occlusion on the inside lip of the opening, in model units.
  function transmission(m) {
    let sum = 0
    for (const step of offsets) sum += base[m + step] ?? 0
    return 0.51 + (0.49 * sum) / (255 * offsets.length)
  }
  function render(scene) {
    live.render(scene, cam, 68, 0, true)
    live.present(cam, 1000, scene === room ? world.cinema?.film : undefined)
    brush.drawImage(canvas, 0, 0)
    return brush.getImageData(0, 0, width, height)
  }
  const frames = []
  for (const theme of ['light', 'dark']) {
    light(new Date(2026, 0, 1, 12), false, theme)
    world.update?.(1)
    staff.advance(0)
    staff.update(0, entry.yaw)
    aim(entry)
    const inside = world.cinema ? null : render(room).data
    aim(lens)
    const building = theme === 'light' ? outer : world.cinema ? pavilion(true) : exterior(venue, surfaces, true)
    for (const closed of [false, true]) {
      building.roof.visible = closed
      const image = render(building.scene)
      const rgba = image.data
      for (let row = 0; row < height; row++) {
        const offset = (height - 1 - row) * width * 4
        for (let x = 0; x < width; x++) {
          const i = (row * width + x) * 4
          const m = offset + x * 4
          if (closed) {
            if (cover[m] && base[m + 3] !== 255)
              throw Error(venue + ' roof extends beyond the facade at ' + x + ',' + row)
            rgba[i + 3] = cover[m]
          } else {
            rgba[i + 3] = base[m + 3]
            if (!inside || !base[m]) continue
            const a = base[m] / 255
            const ambient = transmission(m)
            for (let c = 0; c < 3; c++) rgba[i + c] += (inside[i + c] * ambient - rgba[i + c]) * a
          }
        }
      }
      brush.putImageData(image, 0, 0)
      const name = venue + (closed ? '-roof-' : '-') + theme
      frames.push([name, art.toDataURL('image/webp', 0.91).split(',')[1]])
    }
    if (world.cinema) room.remove(building.roof)
  }
  body.dispose()
  lid.dispose()
  mask.dispose()
  live.dispose()
  return { frames, camera: { ...lens, entry } }
}
