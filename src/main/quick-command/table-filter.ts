import { gridConditions } from './spoken-grid'
import { queryDimension } from './matrix-vocabulary'
import { categories } from './table-question'
import type { Test, Limit } from './table-constraints'

// The reference in a comparison can be a statistic over the same
// population. A text search applies to the record label, not a numeric
// column. Both are read-only and resolved after the workbook is leased.
export type LiveFilter =
  | { by: 'mean'; field: string; op: Limit['op'] }
  | { by: 'label'; dimension: string; op: 'prefix' | 'suffix' | 'contains'; value: string }

const forbidden =
  /[;:!?？\n\r]|点击(?!量|数|率)|打开|关闭|更换|新建|授权|选择|标[出红记]|清空|保持|编辑|删除|筛选器|设置|显示|隐藏|工作表|写|改|填|输入|粘贴|说|问他|他让|他叫|别人|同事|我想想|我要是|如果|是否|算了|先别|没有|不(?:想|是|要|行|对|含)|取消|稍后|只看|处理|高亮|格式|颜色|排序|合并|导出|提交|密码|账号|发送|确认后|或|以及|之外|以外|其他|去掉|排除|仅限|除了|忽略|加上|最后|取前|前几|后几|当前选区/u
const term = /^[\p{L}·_.\d-]{1,24}$/u
function dynamic(raw: string): LiveFilter | undefined {
  const average =
    /^([\p{L}·_.-]{2,24}?)(?:(大于|高于|低于|小于|超过|多于|少于|等于)(?:全表|整体|该列|这列|这一列)?(?:的)?(?:平均(?:数|值|水平)?|均值)|比(?:整体|全表)?(?:的)?(?:平均(?:值|数|水平)?|均值)(高|低|多|少|大|小))$/u.exec(
      raw,
    )
  if (average) {
    const field = average[1]!,
      word = average[2] ?? average[3]!
    if (/的|不|第|以[前后]|平均|总和|以上|以下|大于|高于|少于|加减|所有|全部/u.test(field)) return
    return { by: 'mean', field, op: /[大高多超]/u.test(word) ? 'gt' : word === '等于' ? 'eq' : 'lt' }
  }
  const exact = /^(.{1,18}?)(?:中|里|里面)?(包含|含有|含|带有|带|开头是|结尾是|以)(.{1,16}?)(字样|开头|结尾)?$/u.exec(
    raw,
  )
  if (!exact) return
  const [, dimension, verb, token, tail] = exact
  if (
    !term.test(dimension!) ||
    !term.test(token!) ||
    /的|不|且|并|都|以[上下]|超过|至少|大于|小于|多于|少于|后面|前面/u.test(dimension! + token!)
  )
    return
  if (verb === '以' ? !tail || tail === '字样' : !!tail && tail !== '字样') return
  const mode = verb === '以' ? tail : verb
  return {
    by: 'label',
    dimension: dimension!,
    op: mode?.startsWith('开头') ? 'prefix' : mode?.startsWith('结尾') ? 'suffix' : 'contains',
    value: token!,
  }
}
export function filterTerms(raw: string) {
  if (!raw || raw.length > 72 || forbidden.test(raw)) return
  const parts = raw.split(/(?:并且|且|同时|而且)/u)
  const conditions: Test[] = []
  let filter: LiveFilter | undefined
  for (const part of parts) {
    const test = dynamic(part)
    if (test) {
      if (filter) return
      filter = test
    } else {
      const numbers = gridConditions(part)
      if (!numbers?.length) return
      conditions.push(...numbers)
    }
  }
  if (filter && conditions.length <= 4) return { filter, conditions }
}
export function matchesLabel(filter: Extract<LiveFilter, { by: 'label' }>, key: string) {
  const method = { prefix: 'startsWith', suffix: 'endsWith', contains: 'includes' } as const
  return key.normalize('NFKC').toLowerCase().trim()[method[filter.op]](filter.value.normalize('NFKC').toLowerCase())
}
export function matchesDimensionLabel(category: string, field: string) {
  return field === '名称' || field === '名字' || categories(category).includes(field) || queryDimension(category, field)
}
export function filterPrompt(text: string) {
  if (!text || text.length > 112 || !/(?:平均|均值|包?含|带|开头|结尾)/u.test(text)) return
  const line = text.replace(/[!。?呀呢啊哦吧嘛呗哈]+$/u, '').replace(/(?<!\d)[,。]|[,。](?!\d)/gu, '')
  if (forbidden.test(line)) return
  const prefix =
    /^(?:请你?|帮我|给我|替我|麻烦你?|先|现在|再|接下来|顺便|那|然后){0,5}(?:把|将)?(?:找一找|找出|挑出|筛选出|筛出|看看|看下|找找|看|查询|读|查|找|列出|数一数|统计|计算|算|告诉我)(?:一?下|一?遍)?/u
  const body = line.replace(prefix, '')
  if (!body || line === body) return
  const m =
    /^(.{3,72}?)的(?:那(?:些|批)|这(?:些|批))?([\p{L}·_.]{1,18}?)(?:(?:一共|总共)?(?:有|是)?(多少(?:个|条|家|项|组|种|名)?|几[个条家项组种名]|哪(?:些|几个|几条|几家|几项|几组|几名|几种)|占比(?:是?多少)?)|(?:再|然后|接着|帮我|的|里|中){0,3}(?:计算|统计|算一算|算算|算|求|看|查)(?:一?下)?(?:[它他]们|其中|这批|这些)?的?(.{2,48}))?$/u.exec(
      body,
    )
  if (
    !m ||
    !m[2] ||
    /的|第|合计|总和|多少|哪些|筛选|找出|平均|算|其他|最|[不没]|列出|一共|总共|哪个|几|比|超过|那些|以及|然后/u.test(
      m[2],
    )
  )
    return
  const filters = filterTerms(m[1]!)
  if (!filters) return
  const selection = { by: 'predicate' as const, category: m[2]!, ...filters }
  const op =
    !m[3] || m[3]!.startsWith('哪')
      ? ('list' as const)
      : m[3]!.startsWith('占比')
        ? ('share' as const)
        : ('count' as const)
  return { selection, projection: m[4], op }
}
