import { analysisCandidate } from './interface-analysis'
import { interfaceFields, type InterfaceList, type InterfaceSnapshot } from '../../shared/command-interface'
import { groupLabels, taskGroups } from './interface-facets'
import { asksPosition, matchingLabels, readRowAttributes, positionedNames } from './interface-rows'

// Pair row labels with their own state. Titles are display data only and
// the preview is bounded independently of the count of the full list.
function describe(rows: InterfaceList, attributes: boolean) {
  return rows.names.map((name, i) => {
    const tags = attributes ? rows.attributes?.[i]?.map((k) => groupLabels[k]).filter(Boolean) : undefined
    return (name || '未命名') + (tags?.length ? '（' + tags.join('、') + '）' : '')
  })
}

export function listReceipt(view: InterfaceSnapshot, request: string, before?: InterfaceSnapshot) {
  const match = view.groups?.results
  if (view.busy || !match || !view.facts.count) throw Error('已调整列表，尚未取得完整的结果，请稍后核对')
  const result = [view.facts.filters, view.facts.count]
  const details = /状态|类型|启用|打开|关闭|开关|情况|是[开关]的|开了|开着|没开|跑着|暂停|完成|运行/u.test(request)
  const names = details || /条目|任务名|任务是|工具是|有什么|名[字称]|哪些|哪几|都有谁|有没有|叫|是不是|读|念|列出|分别是/u.test(request)
  const related = matchingLabels(view,request)
  if (related) result.push(related)
  else if (asksPosition(request)) {
    const specific = readRowAttributes(view, request) ?? positionedNames(request, match)
    if (specific) result.push(specific)
  } else if (names && match.count) {
    result.push(
      (match.names.length < match.count ? '前 ' + match.names.length + ' 项为' : '') +
        describe(
          match,
          details || (view.surface === 'integrations' && !/只(?:念|读|报|看|要)(?:一下)?(?:名|标)/u.test(request)),
        ).join('、'),
    )
  }
  const tab = view.selected?.category as keyof typeof interfaceFields.category | undefined
  const total = tab && view.groups?.['category.' + tab]?.count
  if (tab && typeof total === 'number') {
    result.push(interfaceFields.category[tab] + '分类共 ' + total + ' 项')
    const base = before?.groups?.results
    // A speaker may compare matching rows with named peers. Use only a
    // complete snapshot from the same tab immediately before the query.
    // Never infer a disabled state from absence in the search results.
    if (details && before?.selected?.category === tab && base && base.count === total && base.names.length === total) {
      const peers = describe(base, true).filter((_, i) => {
        const title = base.names[i]!
        if (!title || match.names.includes(title)) return false
        const stem = title.slice(0, 2)
        return (
          request.includes(title) ||
          (stem.length === 2 && request.includes(stem) && base.names.filter((n) => n.startsWith(stem)).length === 1)
        )
      })
      if (peers.length) result.push('筛选前同类中另有' + peers.join('、'))
    }
  }
  return result.filter(Boolean).join('。')
}

// A bare count, reference to “the list”, or a question about visible
// results cannot ask the renderer for hidden names. Require one explicit
// population and the names column in *both* readings. Other conditions
// (a date, keyword, negative or second group) are outside this projection.
function taskNameGroup(raw: string) {
  const words = raw.normalize('NFKC').replace(/[\s，,。！!？?、]/gu, '')
  if (words.length > 90) return
  // Parse the population and requested columns separately. “任务” can
  // qualify both the population and its name. Never drop a free-form
  // condition on the title when requesting rows outside the current view.
  const body = words.replace(
    /^(?:现在|请你?|帮我|麻烦你?|给我|我想知道|想看|把|先|念出?|读出?|列出?|报出?|告诉我|看一?下|看看|查一?下|一下|下){0,6}/u,
    '',
  )
  const group = /^(?:全部|所有)的?(?:属于)?(?:(?:已?(?:开启|暂停|完成)|组件|全局)的?){0,2}(?:定时)?任务/u.exec(body)
  if (!group) return
  const columns = body
    .slice(group[0].length)
    .replace(/(?:快点?|赶紧)?(?:给我)?(?:看看|看一下|看下|听听|听一下)(?:吧|呀|啊|哈|呗|哦)?$/u, '')
  if (
    !/^(?:的|都|各自|分别|叫什么|(?:任务)?名[字称]?|(?:任务)?标题|状态|类型|和|及|跟|与|还有|列出?|给我|读出?|念出?|报出?|告诉我|一下|下|一遍|吧|呀|啊|哈|呗|哦){1,14}$/u.test(
      columns,
    ) ||
    !/名|叫什么|标题/u.test(columns)
  )
    return
  const keys = taskGroups(group[0])
  if (keys.length <= 1) return keys[0] ?? 'results'
}

export function taskNameScope(view: InterfaceSnapshot, text: string, local?: string) {
  if (view.surface !== 'scheduled' || view.busy || !view.taskTotals || !view.groups) return
  const key = taskNameGroup(text)
  const peer = local ? taskNameGroup(local) : key
  if (key !== peer) throw Error('没有确认要列出名称的任务范围')
  if (key && Object.hasOwn(view.taskTotals, key) && (view.groups[key]?.count ?? Infinity) < view.taskTotals[key]!) return key
}

// "All tasks" and "these results" can be different populations. For
// explicit, read-only count questions show both, without temporarily
// clearing the user's filters. Names require a separate group request.
export function countAllTasks(view: InterfaceSnapshot, text: string, local?: string) {
  if (view.surface !== 'scheduled' || !view.taskTotals || !view.groups?.results || view.busy) return
  if(analysisCandidate(text,view.surface))return
  const detail = /列[一出下]?|任务名|标题|名称|名字|哪些|哪几|念|叫什么|读出(?!.*(?:数量|总数|多少|几个|几条))/u
  // A filter on an orthogonal dimension still applies. A *contradictory*
  // single-choice dimension, e.g. asking for completed items in the paused
  // tab, makes "0" ambiguous. Give both counts, never silently widen a
  // question about the visible subset or return hidden titles.
  const requested = (raw: string) => {
    if (taskNameGroup(raw)) return 'all'
    const s = raw.replace(/[\s，,。？！!?]/gu, '')
    const count = /多少|几条|几个|数量|总数|任务数|数数|数清|一共/u.test(s)
    // Count a requested filter only after applying it. A population
    // count here would describe the old view and swallow the switch.
    if (/(?:任务)?(?:类型|状态)(?:先|直接|就)?(?:换[成到为]|切换?[到成为]|设(?:置)?[为成]|调整?[到成为]|选[中为成择]?)/u.test(s)) return
    if ((!count && !detail.test(s)) ||
        /当前|这[个些批]|筛选后|筛出来|搜出|结果里|这里|里面的|哪个|各自|状态分布|占比|百分|比例|比较|相差|只[看显留]|仅显示|重置|清空|清除(?!总共)|启动|执行|停用|关掉|撤销|选择|切到|改[成为]|排序|先把|清掉|打开|搜索|筛[出下]/u.test(s)) return
    if (/所有.{0,12}任务|全部任务|筛选前|过滤前|未筛选时/u.test(s)) return 'all'
    if (!count || !s.includes('任务') ||
        /列表|名[称字]|标题|含|有字|带|结尾|开头|顺序|[前后第]|关键词|本页|这[里边儿页次]|此处|刚才|结果|选中|筛|查询|[“”「」"]|和|以及|与|[各每]有|分[别组]|多少[天时分秒]|频率|时间/u.test(s)) return
    const keys = taskGroups(s)
    if (keys.length !== 1) return
    const ids = keys[0]!.split('.')
    for (const field of ['type', 'status'] as const) {
      const selected = view.selected?.[field]
      if (selected && selected !== 'all' && ids.some(id => Object.hasOwn(interfaceFields[field], id) && id !== selected)) return 'both'
    }
  }
  const scope = requested(text)
  if (!scope || (local && scope !== requested(local))) return
  const keys = taskGroups(text).sort()
  if (local && keys.join() !== taskGroups(local).sort().join()) throw Error('未确认要统计的任务范围')
  const all = view.taskTotals
  if (!keys.length) keys.push('results')
  const phrase = (key: string) =>
    key === 'results'
      ? '全部任务'
      : key
          .split('.')
          .map((id) => groupLabels[id])
          .join('')
  const values = keys.map((key) => {
    const n = all[key],
      visible = view.groups?.[key]?.count
    if (n == null || visible == null || !Number.isSafeInteger(n) || n < visible) throw Error('任务总数仍在刷新')
    const heading=phrase(key)+' '+n+' 条'+(visible<n || scope === 'both'?'（当前筛选结果内 '+visible+' 条）':'')
    if(!detail.test(text)||!n)return heading
    if (visible < n) {
      const rows = view.taskPreview?.key === key ? view.taskPreview.results : undefined
      if (!rows || rows.count !== n || rows.names.length !== Math.min(n, 6))
        return heading + '。当前筛选隐藏了部分任务，清除筛选后才能列全名称'
      const prefix = n > rows.names.length ? '前 ' + rows.names.length + ' 条为' : ''
      return heading + '，' + prefix + describe(rows, /类型|状态|种类/u.test(text)).join('、')
    }
    const group=view.groups![key]!
    return heading+'，'+(group.names.length<visible?'当前可读到的前 '+group.names.length+' 项为':'')+describe(group,/类型|状态|种类/u.test(text)).join('、')
  })
  return '按全部任务统计，' + values.join('，')
}
