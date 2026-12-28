// A selection is an item ID, never a URL, an HTML fragment or a user-supplied
// material. Only this public projection travels with a house to other viewers.
export const slots = ['style', 'roof', 'yard', 'room'] as const
export type DecorSlot = (typeof slots)[number]
export type HomeLook = Partial<Record<DecorSlot, string>>
export type HomeCloset = { version: number; starter?: string; owned: string[] }
export type HomeItem = { sku: string; slot: DecorSlot; name: string; cost: number; color: string; hint: string }

export const styles = [
  ['moon', '月牙星舍', '#d1e3ff', '金色月牙，星星阁楼'],
  ['mushroom', '蘑菇邮局', '#fce0e3', '圆顶菌伞，秘密信箱'],
  ['beacon', '海盐灯塔', '#d1eaf5', '塔灯照亮回家的路'],
  ['biscuit', '蜜糖烘焙屋', '#f9e3d8', '糖霜屋檐，条纹雨篷'],
  ['balloon', '云朵飞屋', '#e9e0ff', '彩色气球，云端庭院'],
  ['bamboo', '竹影茶屋', '#d4eae2', '青瓦翘角，一盏茶灯'],
] as const
export type HouseStyle = (typeof styles)[number][0]
export const isHouseStyle = (id: unknown): id is HouseStyle => styles.some(([key]) => key === id)

type Accessory = [string, string, number, string, string]
function shelf(slot: DecorSlot, entries: Accessory[]): HomeItem[] {
  return entries.map(([sku, name, cost, color, hint]) => ({ sku, slot, name, cost, color, hint }))
}

export const decorCatalog: readonly HomeItem[] = [
  ...styles.map(([sku, name, color, hint]) => ({ sku, slot: 'style' as const, name, color, hint, cost: 30 })),
  ...shelf('roof', [
    ['roof-base', '原色屋顶', 0, '#e6e8f0', '跟随当前房型'],
    ['cherry', '樱花汽水', 10, '#ffdfeb', '花瓣粉与莓果红'],
    ['pistachio', '薄荷森林', 10, '#cef1dc', '清透的薄荷绿'],
    ['tide', '极地海蓝', 10, '#d2ebff', '海蓝渐变'],
    ['honey', '琥珀落日', 10, '#ffebc7', '蜂蜜色的金瓦'],
    ['iris', '葡萄星云', 10, '#e6ddff', '紫罗兰夜色'],
  ]),
  ...shelf('yard', [
    ['yard-base', '原生庭院', 0, '#e9eed9', '跟随当前房型'],
    ['windmill', '彩虹风车', 20, '#deedff', '一座糖果色的荷兰风车'],
    ['whale', '鲸鱼喷泉', 20, '#c8effa', '蓝鲸和它的小池塘'],
    ['swing', '樱树秋千', 20, '#fbe0ed', '花树下留一席空位'],
    ['camp', '星光营地', 20, '#fde8c8', '尖顶帐篷与小篝火'],
    ['planet', '行星花园', 20, '#e5deff', '草坪上的微型星系'],
  ]),
  ...shelf('room', [
    ['room-base', '原装软装', 0, '#ebe6db', '跟随当前房型'],
    ['coral', '珊瑚海', 20, '#cfebfa', '海蓝布艺，珊瑚水景'],
    ['panda', '熊猫竹林', 20, '#dbeedc', '一只熊猫，满屋青绿'],
    ['arcade', '霓虹街机', 20, '#e1dcff', '游戏机与紫色灯带'],
    ['berry', '莓莓甜铺', 20, '#fee0e2', '草莓蛋糕和奶油色沙发'],
    ['jazz', '午夜唱片', 20, '#fde9cd', '胡桃木和金色留声机'],
  ]),
]

export const findItem = (sku: unknown) => decorCatalog.find((item) => item.sku === sku)
export const selectedItem = (look: HomeLook | undefined, slot: DecorSlot) => look?.[slot] ?? slot + '-base'
export function tryItem(look: HomeLook | undefined, item: HomeItem): HomeLook {
  const next = { ...look }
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
    if (!item?.cost || item.slot !== key) return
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
