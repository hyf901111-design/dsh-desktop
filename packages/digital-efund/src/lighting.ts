import * as T from 'three'
import { rearOffset } from './layout'
import type { Surfaces } from './surfaces'

// Fixed local civil-time cues avoid a location permission and keep offline
// playback identical across machines set to the same clock.
const night = {
  background: 0x191c20,
  sky: 0x9dbef2,
  ground: 0xa48b85,
  sun: 0x799cff,
  fill: 0xbfd9ff,
  ambient: 0.69,
  key: 0.68,
  bounce: 0.46,
  power: 1.17,
  lamp: 1.14,
  x: 5,
  y: 17,
}
const dawn = {
  background: 0xd6ccc3,
  sky: 0xc1d9fa,
  ground: 0xc49681,
  sun: 0xffc394,
  fill: 0xffedda,
  ambient: 1.5,
  key: 3.27,
  bounce: 0.73,
  power: 0.56,
  lamp: 0.89,
  x: -12,
  y: 12,
}
const noon = {
  background: 0xd6dedd,
  sky: 0xe4f1ff,
  ground: 0xe3cdb7,
  sun: 0xffeed5,
  fill: 0xfff4eb,
  ambient: 1.59,
  key: 2.28,
  bounce: 0.75,
  power: 0.22,
  lamp: 0.64,
  x: -4,
  y: 28,
}
const dusk = {
  background: 0xcdb9ab,
  sky: 0xa5bdf3,
  ground: 0xb08472,
  sun: 0xffad72,
  fill: 0xffdabb,
  ambient: 1.35,
  key: 3.91,
  bounce: 0.79,
  power: 0.78,
  lamp: 1,
  x: 9,
  y: 11,
}
const keys: [number, typeof noon][] = [
  [0, night],
  [5, night],
  [6.75, dawn],
  [10, noon],
  [14, { ...noon, x: 5 }],
  [17.75, dusk],
  [20, night],
  [24, night],
]

// The embedded office follows Odyssey even when the operating system and
// local time disagree. In daylight the sun can still travel across the desks.
type Scheme = 'dark' | 'light'
export function daylight(date: Date, scheme?: Scheme) {
  const local = date.getHours() + (date.getMinutes() + date.getSeconds() / 60) / 60
  const hour = scheme === 'dark' ? 0 : scheme === 'light' ? T.MathUtils.clamp(local, 10, 14) : local
  const index = keys.findIndex(([at]) => at > hour)
  const [start, a] = keys[index - 1],
    [end, b] = keys[index]
  const t = T.MathUtils.smoothstep(hour, start, end)
  const mix = (x: number, y: number) => T.MathUtils.lerp(x, y, t)
  const color = (x: number, y: number) => new T.Color(x).lerp(new T.Color(y), t)
  return {
    night: mix(Number(a === night), Number(b === night)),
    background: color(a.background, b.background),
    sky: color(a.sky, b.sky),
    ground: color(a.ground, b.ground),
    sun: color(a.sun, b.sun),
    fill: color(a.fill, b.fill),
    ambient: mix(a.ambient, b.ambient),
    key: mix(a.key, b.key),
    bounce: mix(a.bounce, b.bounce),
    power: mix(a.power, b.power),
    lamp: mix(a.lamp, b.lamp),
    x: mix(a.x, b.x),
    y: mix(a.y, b.y),
  }
}

export function lighting(scene: T.Scene, surfaces: Surfaces, restaurant = false, fixtures?: number[][]) {
  const sun = new T.DirectionalLight()
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(2048)
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00015
  sun.shadow.normalBias = 0.014
  const hemi = new T.HemisphereLight()
  const fill = new T.DirectionalLight()
  fill.position.set(11, 16, 12)
  sun.target.position.z = rearOffset / 2
  scene.add(sun, sun.target, hemi, fill)
  const lamps = (fixtures ?? (
    restaurant
      ? [
          [-7.45, 3.18, -5.77, 15.55, 6.84, 0xffe0ba],
          [-8.52, 3.11, 0.15, 10.79, 6.24, 0xffd394],
          [-7.26, 3.85, 5.46, 16.35, 8.21, 0xffdeab],
          [-1.87, 3.08, -4.11, 12.91, 6.57, 0xffd7a6],
          [3.07, 3.5, -5.42, 23.37, 7.96, 0xffedcd],
          [8.54, 3.67, -4.37, 16.39, 7.24, 0xffe6ca],
          [-2.9, 3.75, 1.19, 19.78, 8.37, 0xffedce],
          [2.36, 3.3, 1.28, 15.58, 6.81, 0xfff1d8],
          [7.97, 3.68, 3.28, 22.52, 8.75, 0xffe8bd],
          [0.12, 3.23, 7.49, 17.53, 7.83, 0xffda94],
          [-6.14, 3.19, 10.38, 10.98, 6.74, 0xffd49b],
          [8.67, 3.83, 11.49, 12.47, 6.96, 0xffdec3],
        ]
      : [
          [-7.43, 2.89, -5.91, 10.71, 6.15, 0xfff4e3],
          [-8.14, 2.738, 2.89, 6.28, 4.95, 0xffdcc1],
          [-8.26, 2.875, -1.032, 8.948, 5.29, 0xffe7c3],
          [-3.838, 2.783, 0.095, 7.433, 4.92, 0xffe0ba],
          [-3.515, 2.663, 6.12, 7.918, 5.383, 0xffebcd],
          [0.024, 2.736, -5.92, 8.641, 5.603, 0xfff5e7],
          [1.652, 3.16, 3.146, 12.63, 6.394, 0xfff4e6],
          [7.238, 3.16, 4.817, 15.841, 7.511, 0xfff6e9],
          [5.808, 3.154, 10.087, 15.259, 7.859, 0xfff5e1],
          [6.931, 3.156, -2.141, 15.149, 7.806, 0xfff7e6],
        ]
  )).map(([x, y, z, strength, dist, color]) => {
    const light = new T.PointLight(color, 1, dist)
    light.position.set(x, y, z)
    scene.add(light)
    return { light, strength }
  })
  const background = new T.Color()
  scene.background = background
  const warm = new T.Color(0xffd7ab)
  const base = lamps.map(({ light }) => light.color.clone())
  return (date: Date, inside = false, scheme?: Scheme) => {
    const k = daylight(date, scheme)
    background.copy(k.background)
    sun.color.copy(k.sun)
    sun.position.set(k.x, k.y, -17 + rearOffset / 2)
    sun.intensity = k.key * (inside ? 0.24 : 1)
    hemi.color.copy(k.sky)
    hemi.groundColor.copy(k.ground)
    hemi.intensity = k.ambient + (inside ? 0.416 : 0)
    fill.color.copy(k.fill)
    fill.intensity = k.bounce + (inside ? 0.253 : 0)
    lamps.forEach(({ light, strength }, i) => {
      light.color.copy(base[i]).lerp(warm, 0.48 * k.night)
      light.intensity = strength * (inside ? Math.max(k.power * 0.77, 0.55) : k.power)
    })
    surfaces.light.color.setScalar(k.lamp)
    surfaces.setNight(k.night)
    surfaces.skyline.color
      .copy(k.sky)
      .multiplyScalar(1.63 * (1.36 - k.power))
      .lerp(new T.Color(0xffffff), k.night)
    return k.night >= 0.5
  }
}
