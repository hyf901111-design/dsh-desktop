import * as T from 'three'
import { Avenue, streetFinishes } from './hills-kit'
import { pitch, pointAt, streetYaw } from './hills-overview'
import { districtLights, groundShadow, type Parcel } from './hills-park'
import { gardenFromAbove, shell } from './hills-villas'
import { houseZ } from './home-design'

const { cos, sin, min } = Math
// Pack only occupied addresses into a temporary strip. Each tile is drawn
// at the same 2× resolution as South Bridge, then reduced to its own small
// canvas. Empty land costs no pixels and the street renderer stays shared.
export const tileSpan = 24
const pixels = 80
export type RoofTile = { parcel: Parcel; canvas: HTMLCanvasElement }
export function paintRoofs(renderer: T.WebGLRenderer, tiles: RoofTile[], night: boolean, interior?: T.Object3D) {
  if (!tiles.length) return
  const cols = min(16, tiles.length)
  const rows = min(2, Math.ceil(tiles.length / cols))
  const width = cols * tileSpan, height = rows * tileSpan
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 0.1, 1000)
  camera.position.set(sin(streetYaw) * cos(pitch), sin(pitch), cos(streetYaw) * cos(pitch)).multiplyScalar(500)
  camera.lookAt(0, 0, 0)
  const span = width + height / sin(pitch)
  const lights = districtLights(night, span, new T.Vector3())
  lights.sun.shadow.mapSize.setScalar(cols <= 4 ? 512 : 2048)
  const finishes = streetFinishes()
  const floor = new T.Mesh(new T.PlaneGeometry(span, span), groundShadow(night))
  floor.rotation.set(-Math.PI / 2, streetYaw, 0, 'YXZ')
  floor.position.y = -0.125
  floor.receiveShadow = true
  scene.add(lights.root, floor)
  if (interior) scene.add(interior)
  const step = pixels * 2
  try {
    renderer.setDrawingBufferSize(cols * step, rows * step, 1)
    for (let start = 0; start < tiles.length; start += cols * rows) {
      const batch = tiles.slice(start, start + cols * rows)
      const models = new Avenue(night, finishes)
      try {
        for (const [i, { parcel: { plot, design } }] of batch.entries()) {
          const slot = pointAt({ x: (cols - 1) / 2, y: (rows - 1) / 2, scale: 1 / tileSpan },
            i % cols, Math.floor(i / cols), 0)
          const lot = models.at(slot.x, 0, slot.z, plot.yaw)
          gardenFromAbove(lot, design)
          if (!interior) shell(lot.at(0, 0.14, houseZ), design)
        }
        scene.add(models.finish())
        renderer.shadowMap.needsUpdate = true
        renderer.render(scene, camera)
        for (const [i, { canvas }] of batch.entries()) {
          canvas.width = canvas.height = pixels
          const ctx = canvas.getContext('2d')!
          ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(renderer.domElement, (i % cols) * step, Math.floor(i / cols) * step, step, step, 0, 0, pixels, pixels)
        }
      } finally {
        models.dispose()
      }
    }
  } finally {
    floor.material.dispose()
    floor.geometry.dispose()
    lights.dispose()
    finishes.dispose()
  }
}
