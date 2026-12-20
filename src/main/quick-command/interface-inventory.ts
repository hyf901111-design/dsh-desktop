import { isDeepStrictEqual } from 'node:util'
import {
  interfaceFields,
  safeInterfaceQuery,
  type CategoryId,
  type InterfaceSnapshot,
  type InterfaceProbe,
  type InventoryQuery,
} from '../../shared/command-interface'
import { enclosed } from './spoken-literal'
import { groupLabels } from './interface-facets'

// Compile only a complete question. The noun phrase or tab must be
// consumed in full. No search field or switch is changed.
const tabs = Object.entries(interfaceFields.category)
const label = '(' + tabs.map(([, name]) => name).join('|') + ')'
const tab = '(?:分类|类目|类别|那一栏|那栏|页签|栏)?'
const where = new RegExp('^(?:在)?' + label + tab + '(?:这边|那边|里面|中的?|下的?|里的?),?', 'iu')
const head =
  /^(?:那|我|我想|接着|然后|现在|请你?|帮我|给我|麻烦你?|再|先|顺便|看一?看|瞅一?瞅|比较|对比|比一?比|核实|核对|确认|了解|查一?查|看|查|一下|下|告诉我){0,9}/u
const tail = /(?:了|呀|吗|呢|来着|啊|哈|吧|就好|即可|哦|就行|[?。!]){0,5}$/u
const stop =
  /(?<!类)别|不要|算了|取消|不做|停一下|先不|转述|他说|她说|说过|如果|还是别|要不要|怎么|刚才|这里|列表|筛选|关键词|搜索|过滤|切换|切到|切去|新建|删除|调[整到成]|改[成为动]|[换设][成为到]|设置|触发|执行|发送|复制|全部|所有|[前后倒第]([一二三四五六七八九十\d]+|几)|这几|那几|这些|那些|当前的?这|刚刚/u
const keyFor = (word: string) => tabs.find(([, s]) => s === word.toUpperCase())?.[0] as CategoryId | undefined
const subject =
  /^([「“"]?)([\p{L}\d_+.-]{2,40}?)([」”"]?)(?:(?:这|那)(?:个|条|项)(任务|定时任务|插件|技能|应用|工具|条目))?(?:的)?(?:当前|现在|目前)?(?:的)?(?:(?:启用|运行|开启)?状态|开关|启用情况)(?:是否开启|到底怎么样|是什么|如何|是开还是关|是开启还是暂停)?$/u
const question =
  /^([\p{L}\d_+.-]{2,40}?)(?:(?:这|那)(?:个|条)(定时任务|任务))?(?:现在|目前|当前)?(?:是开还是关|是开启还是暂停|还开着|是不是开着|是否已开启|开启了吗?)$/u
const countScope = new RegExp(
  '^' +
    label +
    tab +
    '(?:和|跟|与|、|以及|对比)' +
    label +
    tab +
    '(?:里|中|下)?的?,?(已?启用|未启用|没启用|已开启|已停用|开着|关着)(?:的)?(?:数量|数目|项目数|条目数|个数|项数)?(?:哪个|哪边|哪一类|谁|哪类|分别|各自)?(?:数量|数目|个数)?(?:最|更|比较)?(多|少|有几个|有几项|是多少|(?:相)?差(?:多少|几)(?:个|项)?|一样多)$',
  'iu',
)
// A fully consumed enumeration or enablement question. A generic noun after
// the predicate isn't a second tab. Consume the entire scope and read verb.
const members = /^(列出|列一下|读出|念出|报出|说一下|有哪些|有哪几项)?(已启用|未启用|没启用|已停用|开着|关着)的?(?:那几[项个]|条目|工具|插件|项目|记录|项)?(?:(?:都|全|全部)?(是哪些|有哪些|有哪几[个项]|叫什么|列(?:出|出来|一下|给我(?:看一?看|听听)?)|报(?:出来|一下)|念(?:出来|一下)|读(?:出来|一下)))?$/u
const enabledQuestion = /^([\p{L}\d_+.-]{2,40}?)(?:这个(?:工具|插件|应用|技能))?(?:现在|目前|当前)?(?:是(?:已)?启用(?:了)?还是(?:没|未)(?:有)?启用|是否(?:已经|已)?启用|有没(?:有)?启用|是开着还是关着|启用了吗)$/u
type Reading = { query: InventoryQuery; metric?: 'on' | 'off'; compare?: string }
// Parse a verbal name constraint independently from the active search
// field. The client can inspect all four categories without switching tabs.
const seek =
  /^(?:继续|请你?|给我|帮我|我想|我要|先|再|麻烦你?){0,5}(?:搜索?|找出?|看看?|查找|查查?|统计|数数|核对|列出)(?:一?下|一搜)?/u
const status =
  /^(?:(已启用|启用|未启用|没启用|已停用|开着|关着)(?:且|并且|的)?)?(?:名[称字](?:中|里)?)?(?:带有?|包含|含有?)$/u
const requested =
  /^(?:字样?|这个词|这个字|关键词)?的(?:插件|工具|扩展)(?:项)?(?:的)?(?:给我看看?|是哪些|都?有哪些|(?:数量|数目|总数)?(?:有几[个项]|有?多少[个项]?|是多少)?)?$/u
export function toolPredicate(raw: string) {
  return /(?:带有?|包含|含有?).{1,48}(?:字样?|这个词|这个字|关键词)的(?:插件|工具|扩展)/u.test(raw.replace(/\s+/gu, ''))
}
function lookup(raw: string): Reading | undefined {
  const body = raw.replace(/\s+/gu, '').replace(tail, '')
  const start = seek.exec(body)
  if (!start) return
  const target = body.slice(start[0].length)
  const quotes = enclosed(target)
  if (quotes && quotes.length !== 1) return
  const unquoted = /^(.+?(?:带有?|包含|含有?))([\p{L}\d._+-]{1,28}?)(字样?的.+)$/u.exec(target)
  const [before, name, after] = quotes
    ? [quotes[0]!.before, quotes[0]!.value, quotes[0]!.after]
    : (unquoted?.slice(1) ?? [])
  if (
    !before ||
    !after ||
    !name ||
    name.length > 40 ||
    !safeInterfaceQuery(name) ||
    !raw.includes(name) ||
    !requested.test(after)
  )
    return
  if (
    !quotes &&
    /(?:不含|不带|且|还有|以及|还是|或者|刚才|启用|不要|取消|换成|改成|算了|撤销|筛选|然后|和|并|删除|发送|别)/u.test(
      name,
    )
  )
    return
  const match = status.exec(before)
  if (!match) return
  return { query: { kind: 'matchingTools', name, ...(match[1] ? { enabled: !/未|没|停|关/u.test(match[1]) } : {}) } }
}

// Reported speech alone cannot request an action. A separately stated
// request to verify a complete comparison is strictly a read.
const verify = new RegExp(
  '^(?:(?:同事|他们?|她们?|有人)说,?)?' +
    label +
    tab +
    '(?:里|中|下)?(已?启用|未启用|没启用|已停用|开着|关着)的?(?:数量)?比' +
    label +
    tab +
    '(多|少),?(?:请你?|麻烦你?|帮我|给我)(?:核实|核对|确认|查|看)(?:一?下|对不对)?$',
  'iu',
)
export function verifyComparison(raw: string) {
  if (raw.length > 96) return
  const q = verify.exec(raw.normalize('NFKC').replace(/\s+/gu, '').replace(tail, ''))
  if (q && keyFor(q[1]!) !== keyFor(q[3]!)) return q[1] + '和' + q[3] + q[2] + '的哪边更' + q[4]
}

export function inventoryReading(raw: string): Reading | undefined {
  if (!raw || raw.length > 96) return
  const text = verifyComparison(raw) ?? raw.normalize('NFKC').trim()
  const lookupResult = lookup(text)
  if (lookupResult) return lookupResult
  if (/[\p{L}\d]\s+[\p{L}\d]/u.test(text.replace(/(\p{Script=Han})\s+(?=\p{Script=Han})/gu, '$1'))) return
  const body = text
    .replace(/\s+/gu, '')
    .replace(tail, '')
    .replace(/,?(?:先|但|请)?(?:不要|别)(?:碰|改动?|动)(?:它|它的开关|开关|设置)$/u, '')
    .replace(head, '')
  if (!body || stop.test(body)) return
  const count = countScope.exec(body)
  if (count) {
    const a = keyFor(count[1]!),
      b = keyFor(count[2]!)
    if (!a || !b || a === b) return
    return {
      query: { kind: 'counts', categories: [a, b] },
      metric: /未|没|停|关/u.test(count[3]!) ? 'off' : 'on',
      compare: count[4],
    }
  }
  const enumeration = /^(?:列出|列一下|读出|念出|报出|说一下|有哪些)/u.exec(body)?.[0] ?? ''
  const target = body.slice(enumeration.length)
  const inTab = where.exec(target)
  const category = inTab && keyFor(inTab[1]!)
  const item = target.slice(inTab?.[0].length ?? 0)
  const availability = /^有没(?:有)?(已?启用|未启用|没启用|已停用|开着|关着)的(?:条目|工具|插件|项目|记录|项)?[啊呀吗呢]?[?,。]?(?:(?:数量|总数|一共)(?:是|有)?(?:多少|几)[项个]?)?$/u.exec(item)
  if (category && availability)
    return { query: { kind: 'members', category, enabled: !/未|没|停|关/u.test(availability[1]!) } }
  const list = category && members.exec(item)
  if (category && list && (enumeration || list[1] || list[3]))
    return { query: { kind: 'members', category, enabled: !/未|没|停|关/u.test(list[2]!) } }
  if (enumeration) return
  const exact = enabledQuestion.exec(item)
  const row = subject.exec(item),
    task = !inTab && question.exec(item)
  const name = exact?.[1] || row?.[2] || (task ? task[1] : undefined)
  if (
    !name ||
    !safeInterfaceQuery(name) ||
    !text.includes(name) ||
    /任务|结果|分类|状态|现在|目前|是否|哪个|怎样|几个|数量|帮我|对比|确认|打开|切到|暂停|关闭|以外|全部|启用|开关|[和与跟及]|都有|比较|当前/u.test(
      name,
    )
  )
    return
  if (exact && !category) {
    if (
      /它|这[个项条]|那[个项条]|全局|任务|设置|主题|界面|菜单|按钮|面板|侧栏|窗口|说|让|能不能|能否|试试|停用|打开|关闭|查询|对比|一起|并且|然后|记录/u.test(
        name,
      )
    )
      return
    return { query: { kind: 'uniqueTool', name } }
  }
  if (row && ['', '「', '“', '"'].indexOf(row[1]!) !== ['', '」', '”', '"'].indexOf(row[3]!)) return
  const kind = row?.[4]
  if (category) {
    if (kind && kind !== '工具' && kind !== '条目' && kind !== interfaceFields.category[category]) return
    return { query: { kind: 'tool', category, name } }
  }
  if (
    (!row && !task) ||
    (kind && !kind.endsWith('任务')) ||
    /插件|技能|应用|启用|按钮|控件|面板|侧栏|页签|排序|主题|窗口|看板|表格|笔记|演示|工作区|画布/u.test(item)
  )
    return
  return { query: { kind: 'task', name } }
}

const stale = '列表或分类信息已经变化，请重新核对'
export function inspectInventoryReading(
  view: InterfaceSnapshot,
  raw: string,
  local: string | undefined,
  probe: InterfaceProbe,
  signal: AbortSignal,
) {
  const intent = inventoryReading(raw)
  if (!intent) return
  const { query, metric, compare } = intent
  if (query.kind === 'task') {
    if (
      view.surface !== 'scheduled' ||
      !view.taskTotals ||
      !view.selected?.status ||
      !view.selected?.type ||
      (view.selected.status === 'all' && view.selected.type === 'all') ||
      view.groups?.results?.names.includes(query.name)
    )
      return
  } else if (view.surface !== 'integrations') return
  if (local && !isDeepStrictEqual(intent, inventoryReading(local)))
    throw Error('两次没有听到相同的名称和条件，请再说一次')
  if (view.busy || !view.listRevision) throw Error(stale)
  const keys = query.kind === 'counts' ? query.categories : query.kind === 'uniqueTool' || query.kind === 'matchingTools'
    ? Object.keys(interfaceFields.category) as CategoryId[]
    : query.kind === 'task' ? [] : [query.category]
  if (keys.some((k) => !view.fields.category?.includes(k) || !view.groups?.['category.' + k])) throw Error(stale)
  return (async () => {
    const next = await probe({ token: view.token, readInventory: query }, signal)
    signal.throwIfAborted()
    const value = next.inventory
    if (
      !value ||
      next.busy ||
      next.surface !== view.surface ||
      next.listRevision !== view.listRevision ||
      !isDeepStrictEqual(next.selected, view.selected) ||
      !isDeepStrictEqual(view.groups, next.groups)
    )
      throw Error(stale)
    if (query.kind === 'counts') {
      if (
        !('counts' in value) ||
        value.counts.length !== 2 ||
        value.counts.some(
          ({ category, enabled, total }, i) =>
            category !== keys[i] ||
            view.groups?.['category.' + category]?.count !== total ||
            !Number.isSafeInteger(enabled) ||
            !Number.isSafeInteger(total) ||
            enabled < 0 ||
            enabled > total,
        )
      )
        throw Error(stale)
      const columns = value.counts.map(({ category, enabled, total }) => ({
        name: interfaceFields.category[category],
        n: metric === 'off' ? total - enabled : enabled,
      }))
      const a = columns[0]!,
        b = columns[1]!,
        d = a.n - b.n
      const verb = compare === '少' ? '少' : '多'
      const larger = d > 0 ? a : b,
        smaller = d > 0 ? b : a
      const answer =
        d === 0
          ? '两边一样多'
          : /差/u.test(compare ?? '')
            ? '相差 ' + Math.abs(d) + ' 项'
            : (verb === '多' ? larger : smaller).name + verb + ' ' + Math.abs(d) + ' 项'
      return (
        (metric === 'on' ? '已启用' : '未启用') +
        '，' +
        a.name +
        ' ' +
        a.n +
        ' 项，' +
        b.name +
        ' ' +
        b.n +
        ' 项。' +
        answer
      )
    }
    if (query.kind === 'matchingTools') {
      if (!('matchesByTab' in value) || !Array.isArray(value.matchesByTab) || value.matchesByTab.length !== keys.length)
        throw Error(stale)
      let total = 0
      const list = []
      for (const [index, group] of value.matchesByTab.entries()) {
        const { category, count, names } = group
        const size = view.groups?.['category.' + category]?.count
        if (
          category !== keys[index] ||
          size === undefined ||
          !Number.isSafeInteger(count) ||
          count < 0 ||
          count > size ||
          !Array.isArray(names) ||
          names.length !== Math.min(Math.max(0, 5 - total), count) ||
          names.some((name) => typeof name !== 'string' || !name.trim() || name.length > 52 || /\p{C}/u.test(name))
        )
          throw Error(stale)
        if (names.length) list.push(interfaceFields.category[category] + '里有' + names.join('、'))
        total += count
      }
      const constraint = query.enabled === undefined ? '' : query.enabled ? '且已启用' : '且未启用'
      const head = '所有分类中，名称含「' + query.name + '」' + constraint + '的有 ' + total + ' 项'
      return head + (list.length ? (total > 5 ? '。前 5 项中，' : '。') + list.join('，') : '')
    }
    if (query.kind === 'members') {
      const size = view.groups?.['category.' + query.category]?.count
      if (
        !('names' in value) ||
        value.category !== query.category ||
        value.enabled !== query.enabled ||
        size === undefined ||
        !Number.isSafeInteger(value.total) ||
        value.total < 0 ||
        value.total > size ||
        !Array.isArray(value.names) ||
        value.names.length !== Math.min(6, value.total) ||
        value.names.some((n) => typeof n !== 'string' || !n.trim() || n.length > 52 || /\p{C}/u.test(n))
      )
        throw Error(stale)
      return (
        interfaceFields.category[query.category] +
        '分类，' +
        (query.enabled ? '已启用' : '未启用') +
        ' ' +
        value.total +
        ' 项' +
        (value.total > 6 ? '，前 6 项是' : value.total ? '，' : '') +
        value.names.join('、')
      )
    }
    if (!('matches' in value) || !Number.isSafeInteger(value.matches) || value.matches < 0) throw Error(stale)
    if(query.kind==='uniqueTool'&&value.matches===1&&(!value.category||!keys.includes(value.category)))throw Error(stale)
    const where = query.kind === 'task' ? '全部任务' : query.kind === 'uniqueTool' ?
      value.matches===1 ? interfaceFields.category[value.category!]+'分类' : '所有分类' : interfaceFields.category[query.category] + '分类'
    if (!value.matches) throw Error(where + '中没有查到「' + query.name + '」，请说一下完整名称')
    if (value.matches !== 1) throw Error(where + '中有多条同名记录，请切换到相应列表后指定序号')
    const attrs = value.attributes
    if (
      !attrs ||
      (query.kind === 'task'
        ? attrs.length !== 2 ||
          !['global', 'component'].includes(attrs[0]!) ||
          !['enabled', 'paused', 'completed'].includes(attrs[1]!)
        : attrs.length !== 1 || !['on', 'off'].includes(attrs[0]!))
    )
      throw Error(stale)
    return where + '，' + query.name + '，' + attrs.map((k) => groupLabels[k]).join('、')
  })()
}
