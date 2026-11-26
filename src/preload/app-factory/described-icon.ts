import { factoryIconLibrary, filledFactoryIcon } from './icon-library'

const icons = new Map<string, string[]>(factoryIconLibrary.map(({label, icon}) => [label, [icon]]))

// On the 24-unit canvas a three-quarter truck and an overhead race car keep the
// vehicles identifiable at sidebar size without the length of a side elevation.
icons.set('卡车', [filledFactoryIcon(
  'M2 4.3 10.1 2l5.4 1.5v2.2h-3.6c-1.1 0-1.9.8-2.1 1.9L9 13.9l-7-2z',
  'M2 13.7l7.1 2v2.4l-2.2-.6c-.2 1-.8 1.7-1.6 1.7-1.2 0-2-1.4-2.1-2.9L2 16z',
  'M11.5 8.3c.1-.8.7-1.3 1.5-1.3h5.8c.6 0 1.1.3 1.4.9l1.9 4.2v6.1c0 .7-.5 1.3-1.2 1.5v.9a1.5 1.5 0 0 1-3 0v-.8h-3.7v.8a1.5 1.5 0 0 1-3 0v-1c-.7-.2-1.1-.8-1.1-1.5v-4.8z M13.3 9l-.6 3.9h7.6L18.6 9z M13.6 15.4v1.7h5.1v-1.7z'
), ...icons.get('货车')!])

icons.set('赛车', [filledFactoryIcon(
  'M4.8 2h14.4v2.6H4.8z',
  'M9 4.1h6l.6 2.9 1.8 2.6v3.1l-2.7 2.4-.9 4h-3.6l-.9-4-2.7-2.4V9.6L8.4 7z M10 9.8c0-3 4-3 4 0v1.4c0 1.3-1.2 2.2-2 3-.8-.8-2-1.7-2-3z',
  'M3.1 5.2h1.7c.6 0 1 .4 1 1v1h2.7v2H5.8v1c0 .6-.4 1-1 1H3.1c-.6 0-1-.4-1-1v-4c0-.6.4-1 1-1z M19.2 5.2h1.7c.6 0 1 .4 1 1v4c0 .6-.4 1-1 1h-1.7c-.6 0-1-.4-1-1v-1h-2.7v-2h2.7v-1c0-.6.4-1 1-1z',
  'M3.6 13.1h1.3c.7 0 1.1.4 1.1 1.1v.6l4.2.8-.4 2.1-3.8-.8v.9c0 .7-.4 1.1-1.1 1.1H3.6c-.7 0-1.1-.4-1.1-1.1v-3.6c0-.7.4-1.1 1.1-1.1z M19.1 13.1h1.3c.7 0 1.1.4 1.1 1.1v3.6c0 .7-.4 1.1-1.1 1.1h-1.3c-.7 0-1.1-.4-1.1-1.1v-.9l-3.8.8-.4-2.1 4.2-.8v-.6c0-.7.4-1.1 1.1-1.1z',
  'M6.1 18.9h3.4l1.7-.8h1.6l1.7.8h3.4v2.8h-4.7l-1.2-.8-1.2.8H6.1z'
)])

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
