import type { TextStyle } from './voice-fields'

// The renderer accepts a closed, typed set of changes. A model response
// cannot supply CSS, styles, or a destination. Recheck at the save boundary.
const faces = [
  '宋体',
  '黑体',
  '楷体',
  '仿宋',
  '微软雅黑',
  '等线',
  '华文黑体',
  '华文楷体',
  '思源黑体',
  '思源宋体',
] as const
export function spokenTypeface(raw: string) {
  return faces.find((face) => face === raw)
}
export type TextAdjustment = {
  font?: (typeof faces)[number]
  pt?: number
  align?: 'left' | 'right' | 'center'
  bold?: true
  italic?: true
  underline?: true
}
const invalid = '无法核实要改的文字样式，已保留原文'
export function formatProperties(changes: TextAdjustment) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw Error(invalid)
  const keys = Object.keys(changes)
  if (!keys.length || keys.length > 6) throw Error(invalid)
  return keys.map((key) => {
    switch (key) {
      case 'font':
        if (changes.font && spokenTypeface(changes.font)) return 'font'
        break
      case 'pt':
        if (typeof changes.pt === 'number' && changes.pt >= 5 && changes.pt <= 96 && Number.isInteger(changes.pt * 10))
          return 'size'
        break
      case 'align':
        if (['left', 'right', 'center'].some((x) => changes.align === x)) return 'align'
        break
      case 'bold':
        if (changes.bold === true) return 'weight'
        break
      case 'italic':
        if (changes.italic === true) return 'italic'
        break
      case 'underline':
        if (changes.underline === true) return 'underline'
        break
    }
    throw Error(invalid)
  })
}
export function verifyFormatting(style: TextStyle | undefined, changes: TextAdjustment) {
  formatProperties(changes)
  if (!style || Object.entries(changes).some(([key, value]) => style[key as keyof TextAdjustment] !== value))
    throw Error(invalid)
}
