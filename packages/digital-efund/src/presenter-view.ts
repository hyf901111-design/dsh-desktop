import * as T from 'three'
import { glass, lectern, presenter } from './theater-plan'

// The camera looks out into +Z locally. The operator stands behind the pad,
// at the same point reached by the owner's path up the stairs.
export const speakerEye = {
  x: presenter.x,
  y: lectern.y + 1.94,
  z: presenter.z,
  yaw: Math.PI + lectern.yaw,
  pitch: 0.18,
}
const pad = new T.Matrix4()
  .makeRotationFromEuler(new T.Euler(glass.pitch, speakerEye.yaw, 0, 'YXZ'))
  .setPosition(
    lectern.x + Math.sin(lectern.yaw) * glass.z,
    lectern.y + glass.y,
    lectern.z + Math.cos(lectern.yaw) * glass.z,
  )
const face = new T.Matrix4()
  .makeRotationFromEuler(new T.Euler(-speakerEye.pitch, speakerEye.yaw, 0, 'YXZ'))
  .setPosition(speakerEye.x, speakerEye.y, speakerEye.z)
  .invert().multiply(pad)
const bottom = new T.Vector3(0, -glass.height / 2, 0).applyMatrix4(face)
const widthAt = (aspect: number) => Math.min(glass.width, Math.max(0.77, aspect * 1.58))
export function speakerLens(aspect: number) {
  const span = Math.max(-bottom.y / 0.89, widthAt(aspect) / (2 * aspect * 0.905)) / -bottom.z
  return T.MathUtils.radToDeg(2 * Math.atan(span))
}

// Compose the local millimetres, camera projection and browser viewport in
// homogeneous coordinates. The same transform handles keystrokes, pointer
// hits, and the host's drop polygon. It is only re-computed on resize.
export function projectConsole(camera: T.Camera, w: number, h: number) {
  const width = widthAt(w / h)
  const transform = new T.Matrix4().set(
    w / 2, 0, 0, w / 2,
    0, -h / 2, 0, h / 2,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(pad)
  const scale = transform.elements[0] / transform.elements[15]
  const px = Math.max(1, Math.round(width * scale))
  const py = Math.max(1, Math.round(glass.height * scale))
  const compact = px < 668 || py < 218
  transform.multiply(new T.Matrix4().makeScale(width / px, -glass.height / py, 1))
    .multiply(new T.Matrix4().makeTranslation(-px / 2, -py / 2, 0))
  const drop: number[] = []
  const edge = compact ? px : Math.round(px * 0.511)
  for (const [x,y] of [[0,0], [edge,0], [edge,py], [0,py]]) {
    const pixel = new T.Vector3(x,y,0).applyMatrix4(transform)
    drop.push(pixel.x / w, pixel.y / h)
  }
  // Preserve perspective for x/y and collapse the hardware depth to the
  // browser's compositing plane so a near clip cannot hide a corner.
  const m = transform.elements.map(v => v / transform.elements[15])
  m[2] = m[6] = m[8] = m[9] = m[11] = m[14] = 0
  m[10] = 1
  return { width:px, height:py, compact, drop, transform:'matrix3d('+m.join(',')+')' }
}
