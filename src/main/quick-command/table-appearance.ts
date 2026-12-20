import type { CellFormat } from '../../shared/spreadsheet/workbook'
import { gridConditions } from './spoken-grid'
import type { Test } from './table-constraints'
import { sameLabel } from './interface-sounds'

export type CellStyleRequest = {
  kind: 'cellStyle'
  conditions: Test[]
  axis?: '行' | '列'
  target: { by: 'numeric' | 'all' | 'labels' } | { by: 'field'; name: string }
  format: CellFormat
}
const palette = { 红: '#FF0000', 蓝: '#0000FF', 绿: '#008000', 黑: '#000000', 橙: '#FFA500', 黄: '#FFFF00' } as const
const styles: Record<string, CellFormat> = {
  加粗: { bold: true },
  粗体: { bold: true },
  斜体: { italic: true },
  下划线: { underline: true },
}
const styleEnd =
  /(?:全部|都|统一|一律)?(?:给我|帮我)?(?:改成|设成|设为|设置为|换成|加上|加个|加一条|加条|加|用|标为|标成)?(加粗|粗体|斜体|下划线|下\p{Script=Han}线|(?:标|字体|字|文字|背景|底色|填充|涂成|标成)?[红蓝绿黑橙黄]色?(?:字|底|背景)?)$/u

// Limit edits to cell attributes and explicitly addressed records. Distinct
// from a label-only request, a visible selection, or persistent format rules.
export function cellStyle(words: string, witness = false): CellStyleRequest | undefined {
  if (
    words.length > 100 ||
    !/(?:行|列|记录|数值|数字|数格)/u.test(words) ||
    /[?？]|是否|不要|不准|别|撤|停止|只看|刚才|说|想|原来|如果|以后|条件格式|选中|公式|以后|最近|排序|筛选|再把|然后|其中|或者|忽略|尝试|试试|改数|新增|填入|粘贴|删除|发送|范围|保留|看看|能否|可以吗|好不好/u.test(
      words,
    )
  )
    return
  const line = words
    .replace(/[。!呀啊吧哦]+$/u, '')
    .replace(
      /^(?:请你?|麻烦你?|替我|帮我|给我|接着|现在|再|先|顺便){0,5}(?:把|给|将)?(?:当前这张表[里中]?|表格?[里中])?/u,
      '',
    )
  const end = styleEnd.exec(line)
  if (!end) return
  let word = end[1]!
  if (witness && sameLabel('下划线', word)) word = '下划线'
  const hue = word.match(/[红蓝绿黑橙黄]/u)?.[0] as keyof typeof palette | undefined
  const format = hue
    ? { [/底|背景|填充/u.test(word) ? 'background' : 'color']: palette[hue] }
    : Object.hasOwn(styles, word)
      ? styles[word]
      : undefined
  if (!format) return
  const phrase = line.slice(0, end.index).replace(/[,，]/gu, '')
  const scope =
    /^(.+?)的(?:(?:那|这)?(?:几|些|几条|些个)?|所(?:有|在)|每|各)?(整?[行列]|记录)?(?:中|里|上)?(?:的)?(.{0,24})$/u.exec(
      phrase,
    )
  if (!scope) return
  const conditions = gridConditions(scope[1]!)
  if (!conditions) return
  const unit = scope[2],
    raw = scope[3]!.replace(/^(?:所有|全部|各个|每个)/u, '')
  const axis = unit?.includes('行') ? '行' : unit?.includes('列') ? '列' : undefined
  let target: CellStyleRequest['target']
  if (/^(?:数值|数格|数字|数值型)(?:格子?|单元格|部分)?$/u.test(raw)) target = { by: 'numeric' }
  else if (!unit) return
  else if (!raw || /^(?:整条|整组|所有单元格|全部单元格|每个单元格|单元格|整条记录)$/u.test(raw)) target = { by: 'all' }
  else if (/^(?:行名|列名|名称|标签|名字)$/u.test(raw)) target = { by: 'labels' }
  else if (
    !unit.startsWith('整') &&
    /^[\p{L}\d_.-]{2,24}$/u.test(raw) &&
    !/增加|标记|减去|调高|降低|调整|标题|第.{1,3}[行列]|新建|修改|改成/u.test(raw)
  )
    target = { by: 'field', name: raw }
  else return
  return { kind: 'cellStyle', conditions, axis, target, format }
}
