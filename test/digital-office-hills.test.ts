import { bounded, viewLimits, townFraming, project } from '../packages/digital-efund/src/community'
import { askGuard } from '../packages/digital-efund/src/hills-directions'
import {
  areaFraming,
  gatePin,
  marketPin,
  communityOutline,
  canopyLimit,
  overviewFrame,
  pitch,
  streetYaw,
  townPoint,
  valleyFlight,
  entrance,
  valley,
  promenade,
  greenways,
} from '../packages/digital-efund/src/hills-overview'
import { blueprints, homeDesign, floorArea } from '../packages/digital-efund/src/home-design'
import { expect, it } from 'vitest'
import {
  avenueCount,
  distance,
  hillside,
  residentialAreas,
  groundHeight,
  plotFor,
  siteBoundary,
  siteRise,
  siteGrid,
  sitePoint,
  workshopSite,
} from '../packages/digital-efund/src/hills-plan'
import { townPages } from '../packages/digital-efund/src/resident'
import {
  districtCount,
  districtSize,
  outerAddresses,
  districtOf,
  address,
} from '../packages/digital-efund/tools/home-lots.mjs'

it('空地的点击边界贴合坡地土层，未入住用户可选择新开放的街区', () => {
  for (const plot of hillside.plots) {
    const vertices = siteBoundary(plot)
    const corners = [sitePoint(plot, 0, 0), sitePoint(plot, 1, 0), sitePoint(plot, 1, 1), sitePoint(plot, 0, 1)]
    for (const corner of corners) expect(vertices).toContainEqual(corner)
    for (const p of vertices) expect(p.y).toBeCloseTo(groundHeight(p.x, p.z) + siteRise)
    for (const t of siteGrid) {
      for (const point of [
        sitePoint(plot, t, 0),
        sitePoint(plot, t, 1),
        sitePoint(plot, 0, t),
        sitePoint(plot, 1, t),
      ]) {
        const aligned = vertices.some((a, index) => {
          const b = vertices[(index + 1) % vertices.length]!
          const ratio = distance(a, point) / distance(a, b)
          return (
            Math.abs(distance(a, b) - distance(point, a) - distance(point, b)) < 1e-6 &&
            Math.abs(a.y + (b.y - a.y) * ratio - point.y) < 1e-6
          )
        })
        expect(aligned).toBe(true)
      }
    }
  }
  expect(townPages({ organizations: [], homes: [], vacantLots: [1, 120] })).toBe(1)
  expect(townPages({ organizations: [], homes: [], vacantLots: [121, 240] })).toBe(2)
})

it('12 片住宅用地各有 24 个可独立选择的门牌，避开道路、邻居和工具栏', () => {
  const lots = residentialAreas.flatMap((r) => r.plots.map((p) => p.lot))
  expect(residentialAreas).toHaveLength(12)
  expect(lots.slice().sort((a, b) => a - b)).toEqual(outerAddresses)
  expect(new Set(lots.map(address)).size).toBe(288)
  for (const { area, plots, paths, avenues, lens, level, town } of residentialAreas) {
    expect(plots).toHaveLength(24)
    expect(plots[0]!.lot).toBe(area.lot)
    for (const plot of plots) {
      expect(plotFor(plot.lot)).toBe(plot)
      expect(districtOf(plot.lot)).toBe(area.page)
      const corners = siteBoundary(plot)
      for (const p of corners) {
        expect(p.y).toBeCloseTo(level(p.x, p.z) + siteRise)
        const site = town(p)
        const park = project(site.x, site.z, 0.155 + p.y * lens.scale)
        const street = townPoint(p, lens)
        expect(street.x).toBeCloseTo(park.x, 7)
        expect(street.y).toBeCloseTo(park.y, 7)
      }
      const c = Math.cos(plot.yaw),
        s = Math.sin(plot.yaw)
      for (const [i, path] of paths.entries()) {
        const nearest = Math.min(
          ...path.map((p) => {
            const dx = p.x - plot.x,
              dz = p.z - plot.z
            return Math.hypot(
              Math.max(0, Math.abs(dx * c - dz * s) - 6.05),
              Math.max(0, Math.abs(dx * s + dz * c) - 6.05),
            )
          }),
        )
        expect(nearest, address(plot.lot) + ' 院落应避开人行道').toBeGreaterThan((i < avenues ? 3.31 : 2.76) + 0.62)
      }
      for (const p of plots) {
        if (plot === p) continue
        const separated = [plot.yaw, p.yaw].some((angle) => {
          const a = Math.abs(Math.cos(plot.yaw - p.yaw)),
            b = Math.abs(Math.sin(plot.yaw - p.yaw))
          const x = p.x - plot.x,
            z = p.z - plot.z
          return (
            Math.abs(x * Math.cos(angle) - z * Math.sin(angle)) > 6.05 * (1 + a) + 5.95 * b + 0.62 ||
            Math.abs(z * Math.cos(angle) + x * Math.sin(angle)) > 5.95 * (1 + a) + 6.05 * b + 0.62
          )
        })
        if (!separated) throw Error(address(plot.lot) + ' 与 ' + address(p.lot) + ' 院落相交')
      }
    }
    for (const [w, h] of [
      [1400, 840],
      [835, 768],
      [385, 840],
      [1400, 450],
    ] as const) {
      const shot = areaFraming(plots, w, h)
      const at = townPoint(shot.center, lens)
      for (const p of plots.flatMap(siteBoundary)) {
        const q = townPoint(p, lens)
        const x = w / 2 + ((q.x - at.x) * h) / shot.span / lens.scale
        const y = h / 2 + ((q.y - at.y) * h) / shot.span / lens.scale
        if (x < 12 || x > w - 12 || y < 62 || y > h - 60) throw Error(area.page + ' 地块超出初始取景 ' + [w, h, x, y])
      }
    }
  }
})

it('120 个独立地块避开所有道路和邻居，后续门牌范围沿用相同坐标', () => {
  const { paths, plots } = hillside
  const points = paths.flat()
  // A through street runs between two distinct ends. The shorter lanes
  // must meet a real through street at both ends.
  const avenues = paths.slice(0, avenueCount)
  for (const path of avenues) expect(distance(path[0]!, path.at(-1)!)).toBeGreaterThan(150)
  for (const lane of paths.slice(avenueCount))
    for (const end of [lane[0]!, lane.at(-1)!]) {
      expect(avenues.some((path) => path.some((p) => distance(p, end) < 0.01))).toBe(true)
    }
  expect(plots).toHaveLength(districtSize)
  expect(districtSize).toBeGreaterThanOrEqual(100)
  for (const plot of plots) {
    expect(plotFor(plot.lot + districtSize)).toBe(plot)
    expect(Math.min(...points.map((p) => distance(p, plot)))).toBeGreaterThan(11)
    for (const edge of [-6.05, 6.05])
      for (const along of [-5.95, 5.95]) {
        const { sin, cos } = Math
        const corner = {
          x: plot.x + edge * cos(plot.yaw) + along * sin(plot.yaw),
          z: plot.z - edge * sin(plot.yaw) + along * cos(plot.yaw),
        }
        expect(Math.min(...points.map((p) => distance(corner, p)))).toBeGreaterThan(3.67)
      }
    const others = plots.filter((p) => p !== plot)
    // Keep the entire rotated 12.1 x 11.9 yard clear on at least one
    // separating axis. A centre-distance heuristic misses turned corners.
    for (const p of others) {
      const separated = [plot.yaw, p.yaw].some((angle) => {
        const a = Math.abs(Math.cos(plot.yaw - p.yaw)),
          b = Math.abs(Math.sin(plot.yaw - p.yaw))
        const x = p.x - plot.x,
          z = p.z - plot.z
        return (
          Math.abs(x * Math.cos(angle) - z * Math.sin(angle)) > 6.05 * (1 + a) + 5.95 * b + 0.62 ||
          Math.abs(z * Math.cos(angle) + x * Math.sin(angle)) > 5.95 * (1 + a) + 6.05 * b + 0.62
        )
      })
      if (!separated) throw new Error(plot.lot + ' 与 ' + p.lot + ' 院落相交')
    }
    expect(others.every((p) => Math.abs(p.x - plot.x) > 13.2 || Math.abs(p.z - plot.z) > 11.4)).toBe(true)
  }
  expect(districtCount([{ lot: 1 }, { lot: 121 }])).toBe(2)
})

it('每批住宅先用不同外形，搬家保持设计，书房朝向与外墙一致', () => {
  const build = (i: number) => homeDesign('resident-' + i, i + 1)
  const designs = Array.from({ length: 240 }, (_, i) => build(i))
  expect(blueprints.length).toBeGreaterThanOrEqual(16)
  for (let i = 0; i + blueprints.length <= designs.length; i += blueprints.length)
    expect(new Set(designs.slice(i, i + blueprints.length).map((d) => d.form)).size).toBe(blueprints.length)
  expect(new Set(designs.map((d) => d.layout)).size).toBeGreaterThanOrEqual(8)
  expect(new Set(designs.map((d) => [d.width, d.depth, d.form, d.palette].join('/'))).size).toBe(designs.length)
  for (const [i, d] of designs.entries()) {
    expect(build(i)).toEqual(d)
    const wall = d.libraryWall
    if (d.sideStudy) {
      expect(Math.abs(wall.x)).toBeCloseTo(d.width / 2)
      expect(wall.x * Math.sin(wall.yaw)).toBeLessThan(0)
      expect(Math.abs(wall.z) + 2).toBeLessThan(d.depth / 2)
    } else {
      expect(wall.z).toBeCloseTo(-d.depth / 2)
      expect(Math.abs(wall.x) + 2).toBeLessThan(d.width / 2)
    }
  }
})

it('住宅区从地图边缘或平移后的视口拉近时，街区中心始终向屏幕中心移动', () => {
  for (const { plots, lens } of residentialAreas) {
    for (const view of [
      { dx: -72, dy: 96, w: 1072, h: 826, unit: 9.52 },
      { dx: 125, dy: -54, w: 390, h: 728, unit: 5.03 },
    ]) {
      const target = areaFraming(plots, view.w, view.h)
      const focus = townPoint(target.center, lens)
      const startX = view.dx + focus.x * view.unit
      const startY = view.dy + focus.y * view.unit
      // Neither zooming in nor retracing the shot may swing a visible
      // neighbourhood away from the destination, even after a map pan.
      for (let i = 0; i <= 20; i++) {
        const t = i / 20
        const shot = valleyFlight(t, view, target, lens)
        expect(shot.x + focus.x * view.unit * shot.zoom).toBeCloseTo(startX * (1 - t), 5)
        expect(shot.y + focus.y * view.unit * shot.zoom).toBeCloseTo(startY * (1 - t), 5)
      }
    }
  }
})

it('在远景切入住宅用地的每一帧中，真实住宅在小镇投影与三维镜头下的位置一致', () => {
  const view = { dx: -72, dy: 96, w: 1072, h: 826, unit: 9.52 }
  const target = { center: { x: 13, y: 1.3, z: 21 }, span: 56 }
  const { cos, sin } = Math
  let worst = 0
  for (const { lens, plots } of [{ lens: valley, plots: hillside.plots }, ...residentialAreas]) {
    const frame = overviewFrame(lens)
    expect(townPoint(frame.center, lens).x).toBeCloseTo(valley.x)
    expect(townPoint(frame.center, lens).y).toBeCloseTo(valley.y)
    expect(frame.span * lens.scale).toBeCloseTo(valley.height)
    for (const t of [0, 0.21, 0.48, 0.77, 1]) {
      const shot = valleyFlight(t, view, target, lens)
      for (const plot of plots) {
        const point = { ...plot, y: (plot.level ?? groundHeight)(plot.x, plot.z) + 1.67 }
        const placed = townPoint(point, lens)
        const dx = point.x - shot.center.x,
          dy = point.y - shot.center.y,
          dz = point.z - shot.center.z
        const x = ((dx * cos(streetYaw) - dz * sin(streetYaw)) * view.h) / shot.span
        const y = (((dx * sin(streetYaw) + dz * cos(streetYaw)) * sin(pitch) - dy * cos(pitch)) * view.h) / shot.span
        worst = Math.max(
          worst,
          Math.hypot(x - shot.x - placed.x * view.unit * shot.zoom, y - shot.y - placed.y * view.unit * shot.zoom),
        )
      }
      if (t === 1) {
        expect(shot.center.x).toBeCloseTo(target.center.x)
        expect(shot.center.z).toBeCloseTo(target.center.z)
        expect(shot.span).toBeCloseTo(target.span)
      }
    }
  }
  expect(worst).toBeLessThan(0.001)
})
it('桥头和公园两侧的步道接到街区，连同加宽的路肩避开全部院落', () => {
  const gap = (q: { x: number; z: number }) =>
    Math.min(
      ...hillside.plots.map((p) => {
        const x = Math.abs((q.x - p.x) * Math.cos(p.yaw) - (q.z - p.z) * Math.sin(p.yaw))
        const z = Math.abs((q.x - p.x) * Math.sin(p.yaw) + (q.z - p.z) * Math.cos(p.yaw))
        return Math.hypot(Math.max(0, x - 6.05), Math.max(0, z - 5.95))
      }),
    )
  for (const q of promenade) expect(gap(q)).toBeGreaterThan(1.78)
  for (const path of greenways) {
    expect(hillside.paths.some((street) => street.some((q) => distance(q, path[0]!) < 0.001))).toBe(true)
    for (const [i, q] of path.entries())
      expect(gap(q)).toBeGreaterThan(2.45 * (1 + 1.57 * Math.min(1, i / 37) ** 2) + 1)
  }
})

it('三档房屋按同一蓝图扩建，书房始终可进入，升级不改变配色或地址', () => {
  const layouts = new Map<number, Set<string>>()
  for (let i = 1; i <= districtSize; i++) {
    const id = 'neighbor-' + i
    const [cottage, courtyard, villa] = [homeDesign(id, i, 1), homeDesign(id, i, 2), homeDesign(id, i, 3)] as const
    expect(villa).toEqual(homeDesign(id, i))
    expect(floorArea(cottage)).toBeGreaterThanOrEqual(50)
    expect(floorArea(courtyard) - floorArea(cottage)).toBeGreaterThanOrEqual(28)
    expect(floorArea(villa) - floorArea(courtyard)).toBeGreaterThanOrEqual(33)
    for (const d of [cottage, courtyard, villa]) {
      expect([d.form, d.palette, d.roof, d.seed]).toEqual([villa.form, villa.palette, villa.roof, villa.seed])
      const plans = layouts.get(d.level) ?? new Set<string>()
      layouts.set(d.level, plans.add(d.layout))
      const wall = d.libraryWall
      if (d.sideStudy) {
        expect(Math.abs(wall.x)).toBeCloseTo(d.width / 2)
        expect(Math.abs(wall.z) + 2).toBeLessThan(d.depth / 2)
        expect(wall.x * Math.sin(wall.yaw)).toBeLessThan(0)
      } else {
        expect(wall.z).toBeCloseTo(-d.depth / 2)
        expect(Math.abs(wall.x) + 2).toBeLessThan(d.width / 2)
      }
    }
  }
  expect([...layouts.values()].map((plans) => plans.size)).toEqual([4, 4, 8])
})

it('整片南岸共用同一投影，所有街道、院落和屋顶始终留在远景内', () => {
  const footprints = [...hillside.paths.flat(), entrance, workshopSite, ...hillside.plots]
  const projected = footprints.map((p) => townPoint({ ...p, y: groundHeight(p.x, p.z) }))
  const xs = projected.map((p) => p.x),
    ys = projected.map((p) => p.y)
  // Keep the south garden between the two park paths and away from the
  // four public buildings. A courtyard should be visible at town scale.
  expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(71)
  expect(Math.min(...ys)).toBeGreaterThan(16)
  expect(Math.max(...ys)).toBeLessThan(65)
  expect(Math.max(...xs)).toBeLessThan(15)
  expect(Math.min(...xs)).toBeGreaterThan(-65)
  function selectable(pos: { x: number; y: number }) {
    const x = 50 + ((pos.x - valley.x) * 100) / valley.width
    const y = 50 + ((pos.y - valley.y) * 100) / valley.height
    let inside = false
    for (const [i, a] of communityOutline.entries()) {
      const b = communityOutline[(i + 1) % communityOutline.length]!
      if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) inside = !inside
    }
    return inside
  }
  for (const lot of hillside.plots) {
    expect(distance(lot, workshopSite)).toBeGreaterThan(14)
    const lens = valley
    for (const x of [-7, 7])
      for (const z of [-7, 7])
        for (const h of [0, 6.7]) {
          const pos = townPoint({ x: lot.x + x, z: lot.z + z, y: groundHeight(lot.x, lot.z) + h }, lens)
          expect(selectable(pos), '可悬停的院落和屋顶 ' + lot.lot).toBe(true)
          expect(Math.abs(pos.x - valley.x)).toBeLessThan(valley.width / 2)
          expect(Math.abs(pos.y - valley.y)).toBeLessThan(valley.height / 2)
        }
  }
})

it('首屏拉近中央广场且保留市场和南桥住宅入口，缩回全景后所有住宅仍可访问', () => {
  for (const [w, h] of [
    [1280, 830],
    [905, 831],
    [1333, 831],
    [970, 715],
    [1040, 720],
  ] as const) {
    const { fit, entry, min } = viewLimits(w, h)
    expect(entry / fit).toBeGreaterThan(1.5)
    expect(entry / fit).toBeLessThan(1.65)
    const start = townFraming(h, entry)
    const centre = bounded(start.x, start.y, entry, w, h)
    expect(Math.abs(centre.x)).toBeLessThan(w*.04)
    expect(Math.abs(centre.y)).toBeLessThan(h*.05)
    for (const pin of [marketPin(), gatePin()]) {
      expect(Math.abs(centre.x + pin.x * entry)).toBeLessThan(w / 2 - 40)
      expect(Math.abs(centre.y + pin.y * entry)).toBeLessThan(h / 2 - 40)
    }
    // The old overview remains reachable by zooming and panning south.
    expect(min).toBeLessThanOrEqual(fit)
    const { x, y } = bounded(4*fit, -13.7*fit, fit, w, h)
    for (const { plots, lens } of [{ plots: hillside.plots, lens: valley }, ...residentialAreas])
      for (const p of plots) {
        const q = townPoint({ ...p, y: (p.level ?? groundHeight)(p.x, p.z) + 2.1 }, lens)
        expect(Math.abs(x + q.x * fit)).toBeLessThan(w / 2 - 8)
        expect(Math.abs(y + q.y * fit)).toBeLessThan(h / 2 - 8)
      }
  }
})

it('保安仅在当前社区查找住户，能按门牌、姓名和分身名指路，遇到重名保留选择', () => {
  const me = { owner: '张林', name: '小鹿', mine: true, lot: 1 }
  const room = { owner: '林川', name: '云舟', mine: false, lot: 2 }
  const other = { owner: '林川', name: '小新', mine: false, lot: 121 }
  const homes = [me, room, other]
  const find = (q: string) => askGuard(q, homes).residents
  for (const q of ['我的家怎么走', '我住哪', '请问小鹿在哪', '001', '一号是谁家']) expect(find(q)).toEqual([me])
  for (const q of ['云舟在哪', '请带我去云舟家', '麻烦问一下，００２ 号住的是谁？', '二号', '零零二'])
    expect(find(q)).toEqual([room])
  expect(find('一百二十一号住哪位？')).toEqual([other])
  const outer = { ...room, lot: 1200001 }
  expect(askGuard('外圈 01 号在哪里', [me, outer]).residents).toEqual([outer])
  expect(askGuard('外圈一号', [me, outer]).line).toContain('林间岔路')
  expect(askGuard('外圈一号', [me]).residents).toEqual([])
  expect(askGuard('一号是谁家', [me, outer]).residents).toEqual([me])
  expect(find('林川家在哪？')).toEqual([room, other])
  expect(find('有哪些住户')).toEqual(homes)
  expect(askGuard('她家怎么走', homes, room).residents).toEqual([room])
  expect(askGuard('她家怎么走', [me], room).residents).toEqual([])
  expect(askGuard('云舟在哪', [me]).residents).toEqual([])
  expect(askGuard('二号是谁家', [me]).line).not.toContain('林川')
  expect(askGuard('查询云舟家', [{ ...room, lot: 58 }]).line).toContain('058 号')
})

it('正前方的树冠低于住宅，侧方和屋后的乔木保留自然高度', () => {
  const plot = hillside.plots[0]!
  const cap = canopyLimit([plot])
  const x = Math.sin(streetYaw),
    z = Math.cos(streetYaw)
  expect(cap(plot.x + 12 * x, plot.z + 12 * z, 12)).toBeLessThan(6)
  expect(cap(plot.x - 12 * x, plot.z - 12 * z, 12)).toBe(12)
  expect(cap(plot.x + 16 * z + 12 * x, plot.z - 16 * x + 12 * z, 12)).toBe(12)
  expect(canopyLimit([])(plot.x + 12 * x, plot.z + 12 * z, 12)).toBe(12)
})
