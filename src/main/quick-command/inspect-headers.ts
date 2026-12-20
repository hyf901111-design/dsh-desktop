import { officeQuantity } from './office-numbers'
import { address } from '../../shared/spreadsheet/workbook'

export type HeaderRead = { axis: '行' | '列'; index?: number }
const lead =
  /^(?:嗯|请你?|先|那|接着|再|顺便|顺手|现在|麻烦你?|帮我|替我|给我|能否|我想知道|告诉我|念一?念|读一?读|看一?看|核对|确认|报|读|念|看|查|列出|说|把|下|一下){0,10}/u
// Only the physical first row/column is inspected. A label (including
// any text that sounds like a command) is returned as data, never a plan.
export function headerRead(raw: string): HeaderRead | undefined {
  if (!raw || raw.length > 82 || /[\n\r]/u.test(raw)) return
  const words = raw
    .normalize('NFKC')
    .replace(/[\s,、]/gu, '')
    .replace(/[!。?哈啊哦呀啦呢吧]+$/u, '')
  const text = words.replace(lead, '').replace(/^(?:这张表格?|这个表格?|当前(?:的)?(?:工作)?表格?)(?:中|里|的)?/u, '')
  const phrase = text.replace(
    /(?:分别|都)?(?:有哪(?:些|几(?:个|项))|叫什么(?:名字|名称)?|是(?:什么|啥)(?:名字|内容)?|写(?:的|了)(?:什么|啥)|读(?:一?下|一?读|一?遍|出来)|念(?:一?遍|一?下|出来)|报(?:一?下|出来)|列出来|说一下)$/u,
    '',
  )
  if (text === phrase && !/知道|告诉|[读念看查报]|核对|确认|列出|说/u.test(words)) return
  const one =
    /^(?:第([一二三四五六七八九十两零\d]{1,4})|([a-zA-Z]))([行列])(?:(?:的)?(表头(?:名[称字]?|标题)?|[行列](?:名(?:称|字)?|标题)|名称|名字|标题))?$/u.exec(
      phrase,
    )
  if (one) {
    const axis = one[3]! as HeaderRead['axis']
    const noun = one[4]
    if (
      (one[2] && axis !== '列') ||
      (!noun && !/叫什么|是什么名字|是什么名称/u.test(text)) ||
      (noun && /^[行列]/u.test(noun) && !noun.startsWith(axis))
    )
      return
    const index = one[2] ? one[2].toUpperCase().charCodeAt(0) - 64 : officeQuantity(one[1]!)
    if (index && Number.isInteger(index) && index > 0 && index <= 32) return { axis, index }
    return
  }
  if (
    /^(?:第一行的?|首行的?)?(?:所有|全部|每一?列的?|各列的?|整行的?)?(?:的)?(?:表头|列名(?:字|称)?|列标题|字段名(?:字|称)?)$/u.test(
      phrase,
    )
  )
    return { axis: '列' }
  if (/^(?:第一列的?|首列的?)?(?:所有|全部|每一?行的?|各行的?)?的?(?:行名(?:字|称)?|行标题)$/u.test(phrase))
    return { axis: '行' }
}

type Sheet = { lastUsedColumn: number; lastUsedRow: number; samples: { range: string; cells: unknown[][] }[] }
export function headerAnswer(q: HeaderRead, sheet?: Sheet) {
  const sample = sheet?.samples?.[0],
    row = q.axis === '列'
  const limit = row ? sheet?.lastUsedColumn : sheet?.lastUsedRow
  if (!sample || !limit || !/^A1:/.test(sample.range) || (q.index ?? limit) > Math.min(limit, 32))
    throw Error('没有读到完整表头，请指定要看的行号或列号')
  const result = []
  for (let i = q.index ?? 1; i <= (q.index ?? limit); i++) {
    const r = row ? 0 : i - 1,
      c = row ? i - 1 : 0
    const cell = sample.cells[r]?.[c] as { formula?: unknown; value?: unknown } | string | number | null | undefined
    const value = cell && typeof cell === 'object' && !cell.formula ? cell.value : cell
    if (typeof value !== 'string' || !value.trim() || value.length > 60 || /[\n\r]/u.test(value))
      throw Error('这个位置没有明确的文字表头，请指定单元格')
    result.push(address(r, c) + '「' + value.trim() + '」')
  }
  if (result.join().length > 420) throw Error('表头太长，请指定其中一项')
  return { answer: result.join('、') }
}
