import * as T from 'three'
import { plan, project } from './community'
import { dinerJunction, dinerWalk } from './town-sites'
import { roadsideDiner } from './hills-diner'
import { riverStations as stations, southBridge, footbridges } from './town-stream'
import { distance, groundHeight, type Point } from './hills-plan'
import { pointAt, promenade, streetYaw, throughWoods, type Lens } from './hills-overview'
import { random } from './random'
import type { AreaSurvey } from './hills-survey'
import type { Builder } from './hills-kit'
import { lantern } from './hills-villas'

const { sin, cos, atan2 } = Math
const sides = [-1, 1] as const

type Survey = (x: number, z: number) => Point & { y: number }
type Height = (x: number, z: number) => number

function footbridge(survey: Survey, level: Height, size: number, { x, z, turn, length }: typeof southBridge) {
  const bridge = (d: number) => survey(x + d * sin(turn), z + d * cos(turn))
  const start = bridge(-length / 2),
    end = bridge(length / 2)
  const span = distance(start, end)
  const yaw = atan2(end.x - start.x, end.z - start.z)
  const center = bridge(0)

  function decorate(k: Builder) {
    const deck = k.at(center.x, center.y, center.z, yaw)
    const lift = (d: number) =>
      level(center.x + sin(yaw) * d, center.z + cos(yaw) * d) -
      center.y +
      0.26 +
      size * 0.555 * Math.max(0, 1 - 4 * (d / span) ** 2)
    const pitch = (d: number, len: number) => atan2(lift(d - len / 2) - lift(d + len / 2), len)
    for (let i = 0; i < length * 3; i++) {
      const run = span / (length * 3),
        d = run * (i + 0.5) - span / 2
      deck
        .at(0, lift(d), d, 0, 1, pitch(d, run))
        .box(0, 0, 0, 3.39 * size, 0.31, run - 0.016, i % 3 ? 0xb47c4d : 0xbe895a)
    }
    for (const side of sides) {
      const frame = deck.at(side * 1.53 * size, 0, 0)
      const run = span / length
      for (let i = 0; i <= length; i++) {
        const d = run * i - span / 2
        frame.box(0, lift(d) + size * 0.42, d, 0.155 * size, 0.99 * size, 0.162 * size, 0x80503b)
        if (i % 3 === 0)
          frame.box(0, lift(d) + size * 0.96, d, 0.208 * size, 0.09 * size, 0.216 * size, 0xffdc96, 'light')
        if (i < length) {
          const m = d + run / 2
          frame
            .at(0, lift(m) + size * 0.853, m, 0, 1, pitch(m, run))
            .box(0, 0, 0, 0.183 * size, 0.136 * size, run + 0.12, 0xcd965e)
        }
      }
      const lamp = deck.at(side * 1.94 * size, lift(span / 2), span / 2 + 0.37 * size)
      lantern(lamp, 2.41 * size, 1.87)
      lamp.light(0, 0.08, 0, 7.13 * size, 7.13 * size, 0xffe5a7)
    }
  }
  return { center, span, bridge, start, end, decorate }
}

function waterline(survey: Survey) {
  return stations.map(({ x, z, dx, dz, r }) => {
    const at = (v: number) => survey(x + dx * v, z + dz * v)
    const left = at(-r),
      right = at(r)
    const half = distance(left, right) / 2
    return { left, right, half, point: at(0), edge: at(-r - 0.45) }
  })
}

function decorateBanks(
  k: Builder,
  rows: ReturnType<typeof waterline>,
  bridges: ReturnType<typeof footbridge>[],
  size: number,
  level: Height,
) {
  const r = random(772)
  for (const [i, { left, right, edge, point }] of rows.entries()) {
    if (
      Math.abs(point.x) > 255 ||
      Math.abs(point.z) > 244 ||
      bridges.some(({ center, span }) => distance(point, center) < span * 0.6)
    )
      continue
    if (i % 3 === 1 || r() > 0.57) {
      const p = r() < 0.43 ? right : left
      const base = k.at(p.x, level(p.x, p.z) + 0.21, p.z, r() * 6)
      const s = size * (0.16 + r() * 0.194)
      base.orb(0, 0.1 * s, 0, 1.42 * s, 0.63 * s, 0.98 * s, r() < 0.4 ? 0x817965 : 0xb3a28b)
      if (i % 5 === 2) base.orb(s, 0.15 * s, 0.51 * s, 0.9 * s, 0.61 * s, 0.96 * s, 0x719154)
    }
    if (i % 7 === 3) {
      k.orb(edge.x, edge.y + 0.38, edge.z, 0.77, 0.68, 1.22, 0x487748)
    }
    for (let j = 0; j < 2; j++) {
      const t = 0.08 + r() * 0.84
      const x = left.x + (right.x - left.x) * t,
        z = left.z + (right.z - left.z) * t
      k.box(x, level(x, z) + 0.159, z, 0.14 + r() * 0.48, 0.015, 0.057, k.night ? 0x466893 : 0xd3f6df)
    }
  }
}

// Keep the same water line and bridge approaches when zooming from the
// town to a riverside street. Do not draw a river in a landlocked clearing.
export function areaRiver({ local, scale, level }: AreaSurvey) {
  const survey = (x: number, z: number) => {
    const p = local(x, z)
    return { ...p, y: level(p.x, p.z) }
  }
  const size = 1 / scale
  const rows = waterline(survey)
  const crossings = footbridges
    .map((b) => footbridge(survey, level, size, b))
    .filter(({ center, span }) => Math.hypot(center.x, center.z) < 340 + span / 2)
  return {
    rows,
    decorate(k: Builder) {
      for (const crossing of crossings) crossing.decorate(k)
      decorateBanks(k, rows, crossings, size, level)
    },
  }
}

// The rising south terraces are projected onto the flat park at the
// height of their soil. Invert that projection for the bank and bridge.
export function southRiver(lens: Lens) {
  function survey(x: number, z: number) {
    const { x: u, y: v } = project(x, z, 0.155)
    let q = pointAt(lens, u, v, 0)
    for (let i = 0; i < 4; i++) q = pointAt(lens, u, v, groundHeight(q.x, q.z))
    return q
  }
  const size = 1 / lens.scale
  const crossing = footbridge(survey, groundHeight, size, southBridge)
  const { start, end, bridge } = crossing
  const { length } = southBridge

  // Continue the door walk directly onto the bridge. The first part is
  // visible at both scales, so its control points must never drift.
  const walk = promenade.slice(0, 24)
  const a = walk.at(-1)!,
    b = walk.at(-2)!
  const junction = survey(...dinerJunction)
  const approach = new T.CatmullRomCurve3(
    [a, { x: a.x + 6 * (a.x - b.x), z: a.z + 6 * (a.z - b.z) }, junction, end].map((p) => new T.Vector3(p.x, 0, p.z)),
  )
  for (const p of approach.getSpacedPoints(23).slice(1)) walk.push({ x: p.x, z: p.z })
  const site = plan.sites.mcdonalds
  const diner = survey(site.x, site.z)
  const bearing = streetYaw - plan.yaw + site.turn
  const scale = site.scale / lens.scale
  const doorstep = new T.Vector3(1.77 * scale, 0, 10.55 * scale)
    .applyAxisAngle(new T.Vector3(0, 1, 0), bearing)
    .add(new T.Vector3(diner.x, 0, diner.z))
  const drive = new T.CatmullRomCurve3([
    doorstep,
    ...dinerWalk()
      .slice(1)
      .map(([x, z]) => {
        const p = survey(x, z)
        return new T.Vector3(p.x, 0, p.z)
      }),
  ]).getSpacedPoints(44)
  function nearDiner(p: Point, pad: number) {
    return distance(diner, p) < 15.5 * scale + pad || drive.some((q) => distance(q, p) < 2 + pad)
  }

  const farWalk = throughWoods([bridge(-length / 2 + 0.1), start]).slice(1)
  const rows = waterline(survey)
  // A narrow zone on either side also keeps the shadows of tall
  // background vegetation out of the channel and clear of the railings.
  function wet(p: Point, pad: number) {
    return rows.some(({ point, half }) => Math.abs(point.z - p.z) < half + pad && distance(point, p) < half + pad)
  }

  function decorate(k: Builder) {
    roadsideDiner(k.at(diner.x, diner.y, diner.z, bearing, scale))
    crossing.decorate(k)
    decorateBanks(k, rows, [crossing], size, groundHeight)
  }
  return { rows, walk, farWalk, drive, nearDiner, wet, decorate, start, end }
}
