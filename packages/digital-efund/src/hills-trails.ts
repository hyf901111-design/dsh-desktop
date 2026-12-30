import { pathCurve } from '../tools/park-curve.mjs'
import { townWalks } from './town-sites'
import { groundHeight, type Point } from './hills-plan'
import { greenways, promenade, townPoint } from './hills-overview'
import type { AreaSurvey } from './hills-survey'
import { riverStations } from './town-stream'
import { plan } from './community'

// Put the ends of the south trails on the very same paving seen at
// street level. The town bake, the live camera and the admin plan share
// these splines, including the two paths that were diverted around gardens.
export function parkGround(u: number, v: number): [number, number] {
  const { pitch, yaw } = plan
  const d = (v + 0.155 * Math.cos(pitch)) / Math.sin(pitch)
  return [u * Math.cos(yaw) + d * Math.sin(yaw), d * Math.cos(yaw) - u * Math.sin(yaw)]
}
function onPark(p: Point) {
  const q = townPoint({ ...p, y: groundHeight(p.x, p.z) })
  return parkGround(q.x, q.y)
}
export function parkTrails() {
  const walks = townWalks()
  const west = greenways[0]!,
    east = greenways[1]!
  const bridgeWalk = walks[22]![0],
    eastWalk = walks[23]![0],
    westWalk = walks[24]![0]
  walks.splice(
    22,
    3,
    [[...bridgeWalk.slice(0, 5), ...[31, 28, 22, 16, 12].map((i) => onPark(promenade[i]!))], 1.87],
    [
      [
        ...[0, 10, 20, 30, 40].map((i) => onPark(east[i]!)),
        parkGround(23, 44.5),
        parkGround(25.59, 36.44),
        ...eastWalk.slice(4),
      ],
      1.51,
    ],
    [
      [
        ...westWalk.slice(0, 4),
        parkGround(-59.42, 8.4),
        parkGround(-66.65, 17.62),
        parkGround(-69.46, 26.2),
        onPark(west[27]!),
      ],
      1.65,
    ],
    [[...[0, 10, 19, 27, 36, 51, 68].map((i) => onPark(west[i]!)), parkGround(-94, 40), parkGround(-104, 47)], 1.45],
    [
      [
        onPark(west[56]!),
        parkGround(-65.74, 48.32),
        parkGround(-61.23, 56.7),
        parkGround(-46.31, 62.74),
        parkGround(-37.64, 69.7),
        parkGround(-44.42, 81.47),
      ],
      1.86,
    ],
  )
  return walks.map(([points, width]) => [pathCurve(points), width] as const)
}

// Resample the park only once. Clip runs individually so paths which leave
// the local view never take a shortcut back across a building site.
function trailSamples() {
  return parkTrails().map(([line, width]) => ({
    points: line.getSpacedPoints(Math.ceil(line.getLength() * 5)),
    radius: width / 2,
  }))
}
let samples: ReturnType<typeof trailSamples> | undefined
export function parkWalks() {
  return (samples ??= trailSamples())
}
export function parkSurroundings({ local, scale }: AreaSurvey) {
  const walks: { points: Point[]; radius: number }[] = []
  const margin = 340 * scale
  // Index the occupied ground in street metres, so a tall tree and a
  // small shrub can ask for different clearance from the same edge.
  const grid = new Map<number, { x: number; z: number; radius: number }[]>()
  const cell = (x: number, z: number) => Math.floor(x / 12) * 1000 + Math.floor(z / 12)
  function reserve({ x, z }: Point, radius: number) {
    const padding = radius + 5
    for (let a = Math.floor((x - padding) / 12); a <= Math.floor((x + padding) / 12); a++) {
      for (let b = Math.floor((z - padding) / 12); b <= Math.floor((z + padding) / 12); b++) {
        const key = a * 1000 + b
        let entries = grid.get(key)
        if (!entries) grid.set(key, (entries = []))
        entries.push({ x, z, radius })
      }
    }
  }
  for (const { points, radius } of parkWalks()) {
    let run: Point[] = []
    const width = radius / scale
    function flush() {
      if (run.length > 1) walks.push({ points: run, radius: width })
      run = []
    }
    for (const { x, z } of points) {
      const pt = local(x, z)
      if (Math.max(Math.abs(pt.x), Math.abs(pt.z)) * scale > margin + radius) {
        if (run.length) flush()
        continue
      }
      run.push(pt)
      reserve(pt, width)
    }
    flush()
  }
  for (const { x, z, r } of riverStations) {
    const p = local(x, z)
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) * scale < margin + r) reserve(p, (r + 0.45) / scale)
  }
  function reserved({ x, z }: Point, r: number) {
    return grid.get(cell(x, z))?.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < (r + p.radius) ** 2) ?? false
  }
  return { walks, reserved }
}
