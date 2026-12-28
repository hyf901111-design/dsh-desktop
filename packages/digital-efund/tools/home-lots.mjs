// The first lots surround the garden. The same numbers are used on the
// administration plan and in the 3D district. Never compact after a move.
export const districtSize = 120

// There is only one outer ring per organisation. Keep its storage keys out
// of the consecutive street ranges, including future pages beyond 120.
// Each survey records its centre and a point on the adjoining public walk.
export const outerPage = -1
const outerBase = 1_200_000
export const outerLots = [
  [-42, -27.7, -34.5, -23.5, '从富凯北侧沿河湾走到林间岔路'],
  [-21.7, -34.35, -20.6, -28.1, '在富凯背后的步道旁'],
  [-10.5, -37.15, -11.4, -30.1, '在富凯和剧院之间，沿北侧小径上坡'],
  [8.1, -38.11, 7.8, -31.2, '在剧院后方，靠近北侧路口'],
  [22.8, -41, 21.1, -30.7, '在剧院东北的林地里'],
  [32.8, -19.6, 26.1, -19.5, '在剧院东侧，沿河步道旁'],
  [60.9, 12.6, 55, 12.3, '走过剧院东侧的桥，沿对岸步道向南'],
  [52, 32.5, 58.8, 28.2, '在社区东侧河对岸的林间小路旁'],
  [37.4, 17.28, 31.1, 16, '在中心公园东边的河岸上'],
  [-28, 45.7, -35.8, 47.7, '从南桥向西，沿餐厅旁的河岸前往林地'],
  [-38.4, 28.4, -44.4, 32.2, '在图书馆西侧河对岸的弯道旁'],
  [-40.7, 15.3, -48.8, 14.7, '走过富凯西侧的桥，沿河岸往图书馆方向走'],
].map(([x, z, gateX, gateZ, landmark], i) => ({
  lot: outerBase + i + 1,
  x, z, gateX, gateZ, landmark,
  turn: Math.atan2(gateX - x, gateZ - z),
}))

export const outerLot = lot => outerLots[lot - outerBase - 1]
export const validLot = (lot, pages = outerBase / districtSize) =>
  Number.isSafeInteger(lot) && lot > 0 && (lot <= Math.min(pages * districtSize, outerBase) || !!outerLot(lot))
export const districtOf = lot => outerLot(lot) ? outerPage : Math.floor((lot - 1) / districtSize)
export const districtCount = homes => homes.reduce((n, h) => Math.max(n, districtOf(h.lot) + 1), 1)
export const address = lot => outerLot(lot) ? '外圈 ' + String(lot - outerBase).padStart(2, '0') : String(lot).padStart(3, '0')

export const addressRange = page => page === outerPage ? '小镇外圈' :
  address(page * districtSize + 1) + '–' + address((page + 1) * districtSize) + ' 号'
