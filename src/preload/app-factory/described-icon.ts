import { factoryIconLibrary, filledFactoryIcon, headOnTruckIcon, raceCarIcon } from './icon-library'

const icons = new Map<string, string[]>(factoryIconLibrary.map(({label, icon}) => [label, [icon]]))

icons.set('卡车', [headOnTruckIcon, ...icons.get('货车')!])
icons.set('赛车', [raceCarIcon])

icons.set('相机', [filledFactoryIcon(
  'M3.8 6.5h3.3l1.6-3h6.6l1.6 3h3.3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3.8a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2z M12 8.2a5 5 0 1 0 0 10 5 5 0 1 0 0-10z',
  'M12 10.5a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 1 1 0-5.4z'
)])

icons.set('通用', [filledFactoryIcon(
  'M3 2.6h6.6c.6 0 1 .4 1 1v6.6c0 .6-.4 1-1 1H3c-.6 0-1-.4-1-1V3.6c0-.6.4-1 1-1z M17.5 1.9l5 5-5 5-5-5z M3 13.4h6.6c.6 0 1 .4 1 1V21c0 .6-.4 1-1 1H3c-.6 0-1-.4-1-1v-6.6c0-.6.4-1 1-1z M14.2 13.4h6.6c.6 0 1 .4 1 1V21c0 .6-.4 1-1 1h-6.6c-.6 0-1-.4-1-1v-6.6c0-.6.4-1 1-1z'
)])

const aliases = new Map<string, string>()
for (const [subject, ...names] of [
  ['卡车', '货车', '大卡车', '大货车', '厢式货车', 'truck', 'lorry', 'cargo truck', 'delivery truck'],
  ['赛车', '赛车游戏', '方程式赛车', 'f1', 'f1赛车', 'f1 赛车', 'race car', 'racecar', 'formula 1 car', 'racing game'],
  ['相机', '照相机', 'camera'], ['通用', '通用应用', 'generic', 'generic app'],
  ['公文包', 'briefcase'], ['购物车', 'shopping cart'], ['包裹', '包裹箱', 'parcel', 'package'],
  ['沙漏', 'hourglass'], ['帆船', 'sailboat'], ['奖杯', 'trophy'], ['耳机', 'headphones'],
  ['自行车', '单车', 'bike', 'bicycle'], ['咖啡杯', 'coffee cup'], ['雨伞', 'umbrella']
] as const) {
  for (const name of names) aliases.set(name, subject)
}

export function describedFactoryIcon(description: string, reserved: ReadonlySet<string>): string | undefined {
  // Strip only request wording. The remaining subject must match in full so a
  // modifier, a second object or a requested emblem reaches the image provider.
  const subject = description.normalize('NFKC').trim().toLowerCase()
    .replace(/[。.!！]+$/u, '').trim()
    .replace(/^(?:请\s*)?(?:[帮给]我\s*)?(?:绘制|设计|生成|画)(?:一下|出)?\s*/u, '')
    .replace(/^(?:please\s+)?(?:draw|design|generate)\s+/u, '')
    .replace(/^(?:一[个枚辆艘只架台把顶副座张]|an?\s+)\s*/u, '')
    .replace(/\s*(?:的)?(?:应用图标|图标)$|\s+icon$/u, '').trim()
  return icons.get(aliases.get(subject) ?? subject)?.find(icon => !reserved.has(icon))
}
