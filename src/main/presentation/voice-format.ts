import type { TextStyle } from './voice-fields'

// The renderer accepts a closed, typed set of changes. A model response
// cannot supply CSS, styles, or a destination. Recheck at the save boundary.
export type TextAdjustment = { pt?: number; align?: 'left' | 'right' | 'center'; bold?: true; underline?: true }
const invalid = '无法核实要改的文字样式，已保留原文'
export function formatProperties(changes: TextAdjustment) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw Error(invalid)
  const keys = Object.keys(changes)
  if (!keys.length || keys.length > 4) throw Error(invalid)
  return keys.map((key) => {
    switch (key) {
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
