// A selection is an item ID, never a URL, an HTML fragment or a user-supplied
// material. Only this public projection travels with a house to other viewers.
export const slots = ['style', 'roof', 'yard', 'room'] as const
export type DecorSlot = (typeof slots)[number]
export type HomeLook = Partial<Record<DecorSlot, string>>
export type HomeCloset = { version: number; starter?: string; owned: string[] }
export type HomeItem = {
  sku: string
  slot: DecorSlot | 'furniture'
  name: string
  cost: number
  color: string
  hint: string
}

export const styles = [
  ['bauhaus', '包豪斯小屋', '#e1e1d9', '白色错层、水平长窗与屋顶露台'],
  ['timber', '木质山居', '#c69a77', '雪松横板、砖烟囱与宽木廊'],
  ['minka', '日式庭院', '#b6b5aa', '深檐灰瓦、木格栅与缘侧'],
  ['riviera', '地中海小屋', '#e0b09d', '白墙红瓦、拱券门廊与海蓝百叶'],
  ['nordic', '北欧坡顶', '#b78d7d', '赭红立板与通高山墙窗'],
  ['modern', '现代平顶', '#a2b1b6', '悬挑雨篷、石材基座与转角玻璃'],
] as const
export type HouseStyle = (typeof styles)[number][0]
export const isHouseStyle = (id: unknown): id is HouseStyle => styles.some(([key]) => key === id)

type Accessory = [string, string, number, string, string]
function shelf(slot: HomeItem['slot'], entries: Accessory[]): HomeItem[] {
  return entries.map(([sku, name, cost, color, hint]) => ({ sku, slot, name, cost, color, hint }))
}

export const decorCatalog: readonly HomeItem[] = [
  ...styles.map(([sku, name, color, hint]) => ({ sku, slot: 'style' as const, name, color, hint, cost: 30 })),
  ...shelf('roof', [
    ['roof-base', '原色屋顶', 0, '#e6e4dc', '恢复当前房型的原始屋面'],
    ['terracotta', '赤陶红', 10, '#ad573d', '温暖的南欧赤陶色'],
    ['slate', '石墨灰', 10, '#424b52', '深灰色，衬托浅色外墙'],
    ['zinc', '钛锌银', 10, '#97a3a6', '低饱和的银灰色'],
    ['cedar', '胡桃棕', 10, '#755242', '与木门廊同色系的深棕'],
    ['sage', '松柏绿', 10, '#41665a', '融入林荫的松绿色'],
  ]),
  ...shelf('yard', [
    ['yard-base', '原生庭院', 0, '#e9eed9', '恢复原来的庭院布置'],
    ['pergola', '紫藤花架', 20, '#ac9fbe', '木格架下的花荫小憩'],
    ['pond', '石砌水景', 20, '#79b2ac', '浅水、溪石与睡莲'],
    ['maple', '红枫长椅', 20, '#cb7f5a', '在枫树下留一把长椅'],
    ['firepit', '围炉露台', 20, '#bf8a67', '石砌围炉和两把靠背椅'],
    ['greenhouse', '玻璃花房', 20, '#89a794', '细框玻璃小温室与盆栽'],
  ]),
  ...shelf('furniture', [
    ['concert', '音乐角', 20, '#8a6a55', '立式钢琴与唱片柜'],
    ['atelier', '小画室', 20, '#ccba98', '木质画架与石膏雕像'],
    ['office', '研究室', 20, '#728591', '长工作桌与档案柜'],
  ]),
  ...shelf('room', [
    ['room-base', '原装软装', 0, '#ebe6db', '恢复房屋的原始配色'],
    ['oak', '浅橡木', 20, '#dcb889', '浅木、苔绿棉麻与暖白墙面'],
    ['walnut', '中古胡桃', 20, '#88593d', '深胡桃木与焦糖色皮革'],
    ['mono', '黑白现代', 20, '#62676d', '深色木作与珍珠灰布艺'],
    ['washi', '和纸素木', 20, '#d4c8aa', '原木、米色织物与淡茶绿'],
    ['linen', '海蓝亚麻', 20, '#6193ac', '水洗蓝亚麻与漂白木色'],
  ]),
]

export const findItem = (sku: unknown) => decorCatalog.find((item) => item.sku === sku)
export const selectedItem = (look: HomeLook | undefined, slot: DecorSlot) => look?.[slot] ?? slot + '-base'
export function tryItem(look: HomeLook | undefined, item: HomeItem): HomeLook {
  const next = { ...look }
  if (item.slot === 'furniture') return next
  if (item.cost) next[item.slot] = item.sku
  else delete next[item.slot]
  return next
}
export function itemPrice(item: HomeItem, closet: HomeCloset) {
  if (closet.owned.includes(item.sku) || (item.slot === 'style' && (!closet.starter || closet.starter === item.sku)))
    return 0
  return item.cost
}
export function readLook(value: unknown): HomeLook | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const look: HomeLook = {}
  for (const [key, sku] of Object.entries(value)) {
    const item = findItem(sku)
    if (!item?.cost || item.slot === 'furniture' || item.slot !== key) return
    look[item.slot] = item.sku
  }
  return look
}
export function readCloset(value: unknown): HomeCloset | undefined {
  if (!value || typeof value !== 'object') return
  const { owned, version, starter } = value as HomeCloset
  if (
    !Number.isSafeInteger(version) ||
    version < 0 ||
    (starter !== undefined && !isHouseStyle(starter)) ||
    !Array.isArray(owned) ||
    owned.length > decorCatalog.length ||
    !owned.every((sku) => findItem(sku)?.cost) ||
    new Set(owned).size !== owned.length
  )
    return
  return { owned, version, ...(starter && { starter }) }
}
