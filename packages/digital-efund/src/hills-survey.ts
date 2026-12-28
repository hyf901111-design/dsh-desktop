import { pathCurve } from '../tools/park-curve.mjs'
import { outerLots, type OuterLot } from '../tools/home-lots.mjs'
import { plan, project } from './community'
import { riverStations } from './town-stream'
import type { Plot, Point } from './hills-plan'

// Residential metres use the same camera elevation as the town. Only the
// north bearing and the scale on the park survey differ from street units.
export const streetYaw = 0.315 - Math.PI
export const pitch = plan.pitch
const bearing = plan.yaw - streetYaw
const c = Math.cos(bearing),
  s = Math.sin(bearing)

// Surveyed in *town* coordinates, from the public trail to each bend.
// Positive/negative stations are the two curbs, at 88 stations per
// spline segment. Explicit gaps reserve intersections, lamp posts and
// riparian strips. Addresses never depend on the current list of residents.
type Lane = { route: [number, number][]; stops: number[] }
const stations = 88
// prettier-ignore
const surveys: { scale: number; lanes: Lane[] }[] = [
  // 01 · 从富凯北侧沿河湾走到林间岔路
  { scale: 0.15, lanes: [
      { route: [[-34.5, -23.5], [-40, -24.3], [-45, -26.3], [-51.8, -26.9], [-56.3, -27.35]], stops: [60, 103, -105, -141, 142, -183, 197, -215, 224, -244, 253, -277, 293, -321] },
      { route: [[-45, -26.3], [-44, -30.1], [-40.8, -33.1], [-35.6, -33.9]], stops: [-79, 96, -117, 153, -154, -188, 213, -220, 250, -257] },
  ] },
  // 02 · 在富凯背后的步道旁
  { scale: 0.116, lanes: [
      { route: [[-20.6, -28.1], [-21.3, -33], [-21.7, -37.9], [-21.6, -43.6]], stops: [-36, 38, -66, 67, -119, 122, -150, -194, 207] },
      { route: [[-28.8, -32], [-25.7, -32.6], [-21.3, -33], [-17.5, -33.9]], stops: [-32, 76, -79, -115, 117, 242, -250] },
      { route: [[-29.6, -36.8], [-25.7, -37.7], [-21.7, -37.9], [-17.8, -39.3]], stops: [25, 65, -75, 109, -109, 198, 233, -255] },
  ] },
  // 03 · 在富凯和剧院之间，沿北侧小径上坡
  { scale: 0.11, lanes: [
      { route: [[-11.4, -30.1], [-11.7, -34.6], [-11.8, -40], [-11, -45.1]], stops: [-125, 129, -151, 153, -177, 196, -204, 226, -232, 254] },
      { route: [[-11.8, -40], [-7, -39.6], [-4.9, -40.4], [-3.8, -42.7]], stops: [50, -51, 78, -92, 121, 169, 211, -214] },
      { route: [[-15.4, -34.6], [-11.7, -34.6], [-7.8, -35.5], [-6.7, -36.1]], stops: [-20, 20, 59, 122, -154, 169] },
  ] },
  // 04 · 在剧院后方，靠近北侧路口
  { scale: 0.105, lanes: [
      { route: [[7.8, -31.2], [7.6, -36.1], [8.1, -42.1], [9.68, -45.65]], stops: [39, -65, -115, 116, -137, 139] },
      { route: [[1.7, -35.6], [7.6, -36.1], [13.3, -36.6]], stops: [-4, -27, 45, -51, 106, 131, -133, 156, -158] },
      { route: [[3.8, -40.5], [8.1, -42.1], [13.9, -43.8]], stops: [14, -21, -52, 103, 127, -129, 150, -152, 173] },
  ] },
  // 05 · 在剧院东北的林地里
  { scale: 0.15, lanes: [
      { route: [[21.1, -30.7], [21.7, -35.5], [22.3, -41.9], [25.8, -47.6]], stops: [-92, 119, -125, -153, -220, 244, -249] },
      { route: [[16.4, -43.5], [22.3, -41.9], [29.5, -41.3], [32.7, -42.5]], stops: [-31, 33, -65, 108, -118, 133, -146, 158, -188, 189, 239, -255] },
      { route: [[21.7, -35.5], [26.5, -34], [31.5, -35.2]], stops: [41, -56, 75, -116, -157] },
  ] },
  // 06 · 在剧院东侧，沿河步道旁
  { scale: 0.118, lanes: [
      { route: [[26.1, -19.5], [30.4, -19.4], [35.4, -19.7], [36.85, -22.6], [37.4, -25.3]], stops: [-131, 134, -207, -259, 281, -322, 335] },
      { route: [[31.7, -26.3], [30.4, -19.4], [30.1, -14], [31.5, -8.4]], stops: [-2, 6, -24, 28, -46, 50, 72, 112, -118, -149, -182, 196, -212] },
      { route: [[35.4, -19.7], [35, -15], [35.62, -9.85]], stops: [67, 97, 126, 156] },
  ] },
  // 07 · 走过剧院东侧的桥，沿对岸步道向南
  { scale: 0.15, lanes: [
      { route: [[55, 12.3], [59.9, 12.6], [66.9, 11.9], [70.3, 10.5]], stops: [65, 115, -135, 141] },
      { route: [[58.3, 3.1], [59.9, 12.6], [61.9, 20.9]], stops: [-11, -32, 46, -53, 67, -74, 125, -133, 149, -157, 173] },
      { route: [[63.7, 3.6], [66.4, 7.3], [66.9, 11.9], [67.62, 15.4], [69.95, 17.6]], stops: [31, -57, 89, -91, -126, -212, 256, 300, -317] },
  ] },
  // 08 · 在南桥东侧河对岸的林间小路旁
  { scale: 0.14, lanes: [
      { route: [[58.8, 28.2], [54.7, 31.8], [49.4, 35.6]], stops: [126, -129, 155] },
      { route: [[51.4, 22.4], [52.2, 26.9], [54.7, 31.8], [58.2, 36.4], [58.7, 41.1]], stops: [61, -63, 95, -107, 127, -143, -200, 224, -231, -258, 267, 316] },
      { route: [[41.3, 35.35], [45.2, 36.1], [49.4, 35.6], [52.3, 40.3]], stops: [-43, 80, -104, 113, -145, 198, -227, 235, -259] },
  ] },
  // 09 · 在中心公园东边的河岸上
  { scale: 0.11, lanes: [
      { route: [[31.1, 16], [34.9, 17.2], [39.35, 18.2]], stops: [60, -63, 130, -132] },
      { route: [[35.7, 8.4], [36.3, 12.1], [34.9, 17.2], [32.4, 22.9], [29.5, 26.4]], stops: [-55, -109, 132, -211, 219, -247, -271] },
      { route: [[38.7, 9.4], [39.8, 13.5], [39.35, 18.2], [37.8, 21.7], [35.9, 23.9]], stops: [-22, 47, -55, 120, -124, -152, -182, -216, -251, 252, -291, 308, -340] },
  ] },
  // 10 · 从南桥向西，沿餐厅旁的河岸前往林地
  { scale: 0.148, lanes: [
      { route: [[-35.8, 47.7], [-30.6, 47.2], [-25.5, 46.4], [-21.2, 44.9], [-16.7, 45.05]], stops: [58, 122, -131, -172, -220, 245, -258, -294, 302] },
      { route: [[-32.8, 39.2], [-30.7, 43.3], [-30.6, 47.2], [-30.3, 51.9]], stops: [10, -14, 52, -55, -91, 119, 251, -255] },
      { route: [[-25.5, 46.4], [-24.5, 50.8], [-20.4, 51.77], [-17.5, 50.31]], stops: [-28, 64, 95, -121, 128, 163, -198] },
  ] },
  // 11 · 在图书馆西侧河对岸的弯道旁
  { scale: 0.125, lanes: [
      { route: [[-44.4, 32.2], [-40.4, 30.9], [-35.4, 28.3]], stops: [-48, 62, 121, -135, 150] },
      { route: [[-43.4, 22], [-42.9, 26.1], [-40.4, 30.9], [-36.8, 36.7]], stops: [-7, 19, -47, 58, 91, -94, 120, -130, 216, -222, -246] },
      { route: [[-38.1, 22.3], [-37.1, 25], [-35.4, 28.3], [-31.9, 34.1]], stops: [2, -53, 58, 107, -110, -157, 220, 244] },
  ] },
  // 12 · 走过富凯西侧的桥，沿河岸往图书馆方向走
  { scale: 0.116, lanes: [
      { route: [[-48.8, 14.7], [-44.7, 14.9], [-40.1, 14.1], [-39.1, 11.1], [-39.4, 8.9]], stops: [-119, 120, -154, 216, -244, 256, 307, -324] },
      { route: [[-43.2, 9], [-44.7, 14.9], [-44.3, 19.7]], stops: [21, -35, 46, 70, 111, 141, -146, 174, -174] },
      { route: [[-40.1, 14.1], [-39.3, 17.3], [-37.7, 19.6]], stops: [-30, 39, 80, -84, 123, -150, 174] },
  ] },
]

// Convert both ways on the horizontal ground plane. Screen-space depth must
// never determine which side of a footpath or river a property belongs to.
export function areaSurvey(area: OuterLot) {
  const { scale, lanes } = surveys[-area.page - 1]!
  function local(x: number, z: number) {
    const u = (x - area.x) / scale,
      v = (z - area.z) / scale
    return { x: u * c - v * s, z: u * s + v * c }
  }
  function town({ x, z }: Point) {
    return { x: area.x + (x * c + z * s) * scale, z: area.z + (z * c - x * s) * scale }
  }

  // The bank rises inland from the actual waterline. The north ridge
  // instead climbs gently from the public entrance towards the woodland.
  const bank = riverStations.filter((p) => Math.hypot(p.x - area.x, p.z - area.z) < 21 + p.r)
  const shore = bank.filter((_, i) => !(i % 2)).map((p) => ({ ...local(p.x, p.z), r: p.r / scale }))
  const gate = local(area.gateX, area.gateZ)
  const run = Math.hypot(gate.x, gate.z)
  function level(x: number, z: number) {
    let d = run - (x * gate.x + z * gate.z) / run
    if (shore.length) {
      // Minimise distance to the bank, not the centre of a wide bend.
      // Once the hillside plateaus, more distant points cannot affect it.
      let gap = 132
      for (const p of shore) {
        const sq = (x - p.x) ** 2 + (z - p.z) ** 2
        if (sq < (gap + p.r) ** 2) gap = Math.sqrt(sq) - p.r
      }
      d = gap - 6
    }
    const t = Math.min(1, Math.max(0, d / 126))
    return t * t * (3 - 2 * t) * (shore.length ? 2.45 : 3.8)
  }
  const plots: Plot[] = []
  const paths = lanes.map(({ route, stops }) => {
    const line = pathCurve(route)
    const points = line.getPoints(stations * (route.length - 1)).map((p) => local(p.x, p.z))
    for (const stop of stops) {
      const i = Math.abs(stop)
      const gate = points[i]!,
        a = points[i - 2]!,
        b = points[i + 2]!
      const yaw = Math.atan2(a.z - b.z, b.x - a.x) + (stop > 0 ? Math.PI : 0)
      const x = gate.x - Math.sin(yaw) * 11.45,
        z = gate.z - Math.cos(yaw) * 11.45
      plots.push({ lot: 0, x, z, yaw, gate, band: 0, level })
    }
    return points
  })
  plots.sort((a, b) => a.x * a.x + a.z * a.z - b.x * b.x - b.z * b.z)
  plots.forEach((p, i) => {
    p.lot = area.lots[i]!
  })
  const lens = { ...project(area.x, area.z, 0.155), scale }
  return { area, plots, paths, avenues: paths.length, scale, local, town, lens, level }
}
export const residentialAreas = outerLots.map(areaSurvey)
export type AreaSurvey = (typeof residentialAreas)[number]
