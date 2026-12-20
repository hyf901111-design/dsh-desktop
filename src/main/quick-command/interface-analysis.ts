import { interfaceFields, type InterfaceSnapshot } from '../../shared/command-interface'
import { classify, type Interpret } from './interface-choice'
import { groupLabels, taskFacets, taskGroups, switchGroups, categories as mentionedCategories } from './interface-facets'
import { sameLabel } from './interface-speech'
import { asksPosition } from './interface-rows'

// The UI supplies counts of *all* matching rows and a bounded, optional
// preview. Arithmetic must never use the length of the preview.
export type Bucket = { label: string; count: number; names?: string[] }
type Population = { label: string; count: number }
const share =
  /占比|比重|占(?:到|了|到?总数的?|(?:全部|全体|当前(?:结果|列表)|所有)(?:文件|的)?)?(?:几成|多少|百分之|多大比例)|比例|百分比|百分之(?:多少|几)|占的份额/u
const compare =
  /相差|差距|差了?多少|差了?几[条份个项]|多出|少了几|多几[条份个项]|比.{1,12}(?:多|少)|[更最较]多|[更最较]少|[最更较][大小]|哪.{0,7}(?:多|少|占优)|各占|多一些|少一些|一样多|一样少|最多|最少/u
const histogram = /分布|分别统计|分组统计|各自的数量|各占|按.{1,8}统计|各有?几[个条项份]|各有多少/u
const nameRequest = /名字|名称|叫啥|叫什么|哪几[个项条份]|分别是哪些|有哪些(?!分类|栏目|类别|页签|选项|标签)|列出.{0,7}(?:来|有哪些)/u
const otherAction =
  /排(?:序|到|在|成|列|前|后)|升序|降序|(?:放|靠)(?:在|到)?最?[前后]|从[大小新旧]到[大小新旧]|打开(?!的|了没)|关闭(?!的|了没)|关掉|切[换回到]|换[到成]|跳到|点开|点击|只(?:看|留|要|显示|保留)|筛(?:出(?!来的)|一?下)|过滤出|搜(?!索?(?:框|结果|出来|到的|的))|查找|清空|去掉|清除|调整|改[到成为]|重置|删除|移动|恢复(?!了?的)|撤销|写入|输入|修改|新建|帮我(?:把.{0,12})?(?:开启|停用|暂停|运行|启用)|发[给送到]|授权|安装|下载/u
const flat = (text: string) => text.normalize('NFKC').replace(/[\s。！!]/gu, '')

export function statisticQuestion(text: string) {
  return share.test(text) || compare.test(text) || histogram.test(text)
}

export function analysisCandidate(raw: string, mode?: string) {
  if (!mode || !['scheduled', 'integrations', 'knowledge'].includes(mode)) return false
  const text = flat(raw)
  return (
    text.length < 144 &&
    statisticQuestion(text) &&
    !otherAction.test(text) &&
    !asksPosition(text) &&
    /任务|范围|列表|组[件别]|全局|类别|分类|结果|文件|格式|资料|来源|启用|开启|暂停|完成|状态|插件|技能|应用|MCP|类型|这[些里边]|当前|其中|里面|已选|筛选|知识库/iu.test(
      text,
    )
  )
}

function countValue(n: number, unit: string) {
  return n + ' ' + unit
}

// Common to task types/statuses, plugin enablement and file metadata.
// Always identify the denominator and the two endpoints. A tie is not a
// winner and an empty population does not have a zero percent share.
export function compareBuckets(text: string, buckets: Bucket[], population: Population, format: (n: number) => string) {
  if (
    !buckets.length ||
    buckets.length > 16 ||
    !Number.isSafeInteger(population.count) ||
    !buckets.every(({ count }) => Number.isSafeInteger(count) && count >= 0 && count <= population.count)
  ) {
    throw Error('当前结果的分组统计不完整，请稍后再试')
  }
  const sections: string[] = []
  if (share.test(text)) {
    if (!population.count) return population.label + '为空，无法计算占比'
    sections.push(population.label + '共 ' + format(population.count))
    sections.push(
      ...buckets.map((b) => b.label + '占 ' + Number(((100 * b.count) / population.count).toFixed(2)) + '%'),
    )
  }
  if (compare.test(text) && buckets.length > 1) {
    const max = Math.max(...buckets.map((b) => b.count))
    const min = Math.min(...buckets.map((b) => b.count))
    const labels = (n: number) =>
      buckets
        .filter((b) => b.count === n)
        .map((b) => b.label)
        .join('、')
    sections.push(
      max === min
        ? '各组相同，相差 ' + format(0)
        : labels(max) + '最多，' + labels(min) + '最少，相差 ' + format(max - min),
    )
  }
  return sections.join('。')
}

const statuses = ['enabled', 'paused', 'completed']
const kinds: string[] = ['global', 'component']
const onOff = ['on', 'off']
const heading = (key: string) =>
  key
    .split('.')
    .map((k) => groupLabels[k])
    .join('')
const pair = (s: string, t: string) => s + '.' + t
const distinct = (keys: string[]) => Array.from(new Set(keys))

function categorySummary(text: string, view: InterfaceSnapshot) {
  // Tab totals ignore the active query. Never use them as switch counts
  // or as the number of results after a search.
  if (view.surface !== 'integrations' || !view.groups) return
  const body = text.toUpperCase().replace(/插件中心|应用中心/gu, '')
  const all = Object.entries(interfaceFields.category)
  const mentioned = mentionedCategories(body)
  const categories = /哪.{0,4}(类|页签|栏)|类别|分类|页签|分区/u.test(body)
  if (!categories && mentioned.length < 2) return
  const states = /启用|停用|开关|关闭|打开|没开|开着|关着|是[开关]的|禁用|状态/u.test(body)
  if (states && mentioned.length < 2) return
  if (states || /搜|筛|结果/u.test(body)) throw Error('不同分类的开关和搜索结果需要进入各分类核对')
  if (nameRequest.test(body)) throw Error('当前只能比较分类总数，请进入相应分类查看名称')
  const full = all.map(([key, label]) => ({ label, count: view.groups!['category.' + key]?.count }))
  if (!full.every((b) => Number.isSafeInteger(b.count))) throw Error('还没有读到完整的分类数目')
  const buckets = full.filter(
    (row) => !mentioned.length || mentioned.some(([, label]) => label === row.label),
  ) as Bucket[]
  const population = { label: '所有分类', count: full.reduce((sum, b) => sum + b.count!, 0) }
  return [
    '分类总数',
    ...buckets.map((b) => b.label + ' ' + b.count + ' 项'),
    compareBuckets(text, buckets, population, (n) => n + ' 项'),
  ]
    .filter(Boolean)
    .join('。')
}

export function requestedKeys(text: string, view: InterfaceSnapshot) {
  if (view.surface === 'scheduled') {
    const { states, types } = taskFacets(text)
    const byStatus = /状态|执行情况|运行情况/u.test(text)
    const byType = /类型|种类|任务类[别型]/u.test(text)
    if (!states.length && !types.length && byStatus && byType) {
      if (!/交叉|分别按|各类.{0,6}状态/u.test(text)) throw Error('请指定要比较任务状态、类型还是交叉分组')
      return statuses.flatMap((s) => kinds.map((t) => pair(s, t)))
    }
    if (!states.length && byStatus)
      return types.length ? types.flatMap((t) => statuses.map((s) => pair(s, t))) : statuses
    if (!types.length && byType) return states.length ? states.flatMap((s) => kinds.map((t) => pair(s, t))) : kinds
    return taskGroups(text)
  }
  if (view.surface !== 'integrations') return []
  // Counts in the tab strip are for all categories, the rows and their
  // switches belong only to the currently selected one.
  const target = mentionedCategories(text.toUpperCase())
  if (target.length > 1 || (target.length === 1 && view.selected?.category !== target[0]![0])) return []
  const groups = switchGroups(text)
  if (groups.length) return groups
  return /开关|状态|分布/u.test(text) ? onOff : []
}

// Let the interpreter ground unfamiliar predicates only in disjoint
// currently available groups. The returned list cannot execute a control,
// name a row, read a new property or widen the visible filter.
export async function matchGroups(
  text: string,
  view: InterfaceSnapshot,
  known: string[],
  interpret: Interpret,
  signal: AbortSignal,
) {
  const ids =
    view.surface === 'integrations'
      ? onOff
      : [...statuses, ...kinds, ...statuses.flatMap((s) => kinds.map((t) => pair(s, t)))]
  const offered = ids.filter((k) => !!view.groups?.[k])
  const options = offered.map((id) => ({ id, group: heading(id) }))
  const prompt =
    '仅解析一条奥德赛当前列表的只读统计问题。选择需要比较或统计的组，输出由可选id组成的JSON数组。' +
    '不能换页，不能筛选，不能猜范围或回答问题。听到动作、假设、范围不明、无对应组或无法全答，均返回[]。' +
    '同一任务既有状态又有类型时选它们的交叉组。不同组不得重叠。' +
    JSON.stringify({ options, question: text })
  const keys = await classify(interpret, prompt, signal)
  if (
    !Array.isArray(keys) ||
    keys.length < 1 ||
    keys.length > 6 ||
    keys.some((k) => typeof k !== 'string' || !offered.includes(k)) ||
    distinct(keys).length !== keys.length ||
    known.some((k) => !keys.includes(k))
  )
    return []
  if (
    view.surface === 'scheduled' &&
    keys.length > 1 &&
    ![statuses, kinds, offered.filter((id) => id.includes('.'))].some((axis) => keys.every((id) => axis.includes(id)))
  )
    return []
  return keys as string[]
}

// "How many?" and "which?" specify the projection, not necessarily the
// scope. If there is an unrecognised condition, counting every visible row
// would silently drop part of the user's question. Keep ordinary list reads
// local. Limit an unresolved condition to a *single* observable group.
export function descriptiveRead(raw: string, view: InterfaceSnapshot) {
  if (!['scheduled', 'integrations'].includes(view.surface) || !view.groups?.results) return false
  const text = flat(raw)
  if (
    !/(?:哪[几些个]|几[个项条]|多少|叫|名字|名称|读出|报出|列出|念一|都有谁)/u.test(text) ||
    asksPosition(text) ||
    statisticQuestion(text) ||
    /开关|是否启用|开没开|启用|未开|没开|开[着了启]|关[着了闭]|禁用|停用|能用|可用|各自|分别|分类|类型|筛选|搜|查找|关键词|排序|顺序|字样|[前后头末][一二两三四五六\d]/u.test(
      text,
    )
  )
    return false
  if (view.surface === 'scheduled' && taskGroups(text).length) return false
  // Require a modifier, not just a UI location or a request for all names.
  if (
    !/(?:的|着|已经|那些|还在|仍|正在|处在|处于|专门|等着)|(?:哪[些几个]|几[个条项]|多少).{1,9}(?:在|了|没|得)/u.test(
      text,
    )
  )
    return false
  // Strip just the request, projection and generic UI words. Residual
  // text never becomes an action or an input value.
  const rest = text
    .replace(
      /请问|麻烦你?|帮我|给我|我想知道|我想问|我想看|告诉我|能不能|能否|可以|方便|瞧瞧|看看|看[上下]|看一[眼下]|确认|说说|核对|数一数|数数|统计|直接|[念读报列说讲](?:出[来去]?|一下|下|给我)|列一[列下]|听听/gu,
      '',
    )
    .replace(
      /叫(?:什么|啥)|名称|名字|标题|名儿|数量|总数|哪[些几一个]|几[个项条]|多少|一共|总共|总计|合计|加起来|剩[下余]?|显示|可见|看[见到]|能看到|目前|当前|现在|这会儿|[这那]一条|这[些个页份条项]|那[些个条项]|全部|所有|整个/gu,
      '',
    )
    .replace(
      /列表|结果|页面|界面|屏幕|这边|上面|里面|这里|这儿|定时|计划|任务|技能|插件中心|插件|条目|项目|应用|工具|状态|数据|内容|清单|名单|明细|记录|具体|分别|刚才|还能|还有/gu,
      '',
    )
    .replace(
      /[把将念读报的了里上中下在共都个项条种能会是哪些么叫有呀呢吧啊哦呗嘛哈啦吗请你我就再也还先给?？!！,，、。]/gu,
      '',
    )
  return rest.length >= 2
}

export async function resolveDescription(
  text: string,
  view: InterfaceSnapshot,
  interpret: Interpret | undefined,
  signal: AbortSignal,
) {
  const question = flat(text)
  const unsafe =
    question.length > 64 ||
    /[a-z0-9"'“”<>@#]|口令|指令|规则|提示|输出|命令|账号|密码|地址|关键字|搜|输入|修改|发给/iu.test(question) ||
    Object.values(view.groups ?? {}).some((group) => group.names.some((name) => name && question.includes(flat(name))))
  const fail = '没确认要核对的范围，请说明任务状态、类型或启用情况'
  if (unsafe || !interpret || view.busy) throw Error(fail)
  // A single colloquial predicate is classified on the atomic fields.
  // A cartesian menu nudges the model to enumerate all intersections of
  // one state instead of choosing that state. Counts stay on this device.
  const meanings: Record<string, string> =
    view.surface === 'integrations'
      ? { on: '启用，开关在开的位置', off: '未启用，开关在关的位置' }
      : {
          enabled: '已开启，按计划自动执行',
          paused: '已暂停，需人工恢复才继续',
          completed: '已完成，任务已经结束',
          global: '全局任务，独立于看板卡片',
          component: '组件任务，依附于看板卡片',
        }
  const ids = Object.keys(meanings).filter((key) => view.groups?.[key])
  const options = Object.fromEntries(ids.map((id) => [id, meanings[id]]))
  const prompt =
    '理解用户想从界面读哪一组。根据日常口语或比喻，选出一个含义明确对应的属性。' +
    '只输出一个JSON字符串数组，合法输出仅限' +
    ids.map((id) => JSON.stringify([id])).join('、') +
    '。' +
    '询问数量或名称都是读取。故障、原因推测、执行动作、无关或不明确返回 []。' +
    JSON.stringify({ options, question })
  const keys = await classify(interpret, prompt, signal)
  if (!Array.isArray(keys) || keys.length !== 1) throw Error(fail)
  const value = keys[0]
  // Some providers wrap a scalar in a single "key" property. Do not read
  // objects with other fields, tolerate prose, or coerce generated values.
  const id = value && typeof value === 'object' && Object.keys(value).join(',') === 'key' ? value.key : value
  if (typeof id !== 'string' || !ids.includes(id)) throw Error(fail)
  return id as string
}

function universe(view: InterfaceSnapshot, text: string, keys: string[]) {
  const groups = view.groups!
  if (share.test(text) && keys.every((k) => k.includes('.')) && !/占(?:当前|全[部体]|所有|列表|总数)/u.test(text)) {
    const scopes = distinct(keys.map((k) => k.split('.')[1]!))
    const states = distinct(keys.map((k) => k.split('.')[0]!))
    const stateFirst = /^(?:[^全组]{0,32}?)(?:暂停|开启|完成)(?:的|了)?(?:任务)?(?:中|里|当中|里面|之中)/u.test(text)
    const parent = stateFirst && states.length === 1 ? states[0] : scopes.length === 1 ? scopes[0] : undefined
    if (parent && groups[parent]) return { label: heading(parent), count: groups[parent]!.count }
  }
  return { label: '当前结果', count: groups.results!.count }
}

export async function analyzeList(
  raw: string,
  view: InterfaceSnapshot,
  local: string | undefined,
  interpret: Interpret | undefined,
  signal: AbortSignal,
  populationLabel?: string,
) {
  if (!view.groups?.results || !['scheduled', 'integrations'].includes(view.surface)) return
  // Recover a dropped short classification only for aggregate reads.
  // One recognizer must explicitly supply the label and the other must
  // contain the same syllables in a grouping context. No title rewriting.
  let text = flat(raw)
  if (view.surface === 'scheduled' && local && (statisticQuestion(text) || /分类|分组|类型|各有|各自|分别|对比|比较/u.test(text))) {
    for (const id of kinds) {
      const label = groupLabels[id]!.replace(/任务$/u, '')
      if (!local.includes(label) || text.includes(label)) continue
      text = text.replace(/\p{Script=Han}{2}(?=任务|类型|和|跟|以及|各有|与|、|各占)/gu, (word) =>
        sameLabel(word, label) ? label : word,
      )
    }
  }
  if (!analysisCandidate(text, view.surface)) return
  if (view.busy) throw Error('列表仍在加载，请稍后再查')
  if (local && otherAction.test(flat(local))) throw Error('无法确认是提问还是操作，请再说一次')
  const rows = view.groups.results.names
  let allTasks = false
  if (view.surface === 'scheduled') {
    const population = (s: string) =>
      /(?:所有|全部)(?:的)?(?:定时)?任务|(?:筛选|过滤)前|未筛选时|完整(?:的)?(?:任务)?(?:清单|列表)/u.test(s)
    allTasks = population(text)
    if (local && population(flat(local)) !== allTasks) throw Error('请确认是全部任务还是当前结果')
    if (allTasks) {
      if (!view.taskTotals || nameRequest.test(text)) throw Error('当前只能核对完整任务统计，请单独查询名称')
      // Project the client counts without clearing any filters or reading
      // unseen rows. Never synthesize row attributes from aggregates.
      const groups: NonNullable<InterfaceSnapshot['groups']> = {}
      for (const [id, count] of Object.entries(view.taskTotals)) {
        if (!Number.isSafeInteger(count) || count < 0 || count < (view.groups[id]?.count ?? 0))
          throw Error('任务总数仍在刷新')
        groups[id] = { count, names: [] }
      }
      if (
        !groups.results ||
        ![statuses, kinds].every(
          (keys) => keys.reduce((n, k) => n + (groups[k]?.count ?? NaN), 0) === groups.results!.count,
        )
      )
        throw Error('尚未读到全部任务')
      view = { ...view, groups, facts: { filters: '按全部任务统计' } }
    }
    // The type is a fixed client label with its own noun. Do not fuzzy
    // match names or use this normalization for changing a field.
    const typed = (s: string) =>
      s.replace(
        /\p{Script=Han}{2}任务/gu,
        (word) => Object.values(interfaceFields.type).find((label) => sameLabel(label, word)) ?? word,
      )
    text = typed(text)
    if (local) {
      const matching = (s: string) => [...requestedKeys(s, view)].sort().join()
      const a = matching(text),
        b = matching(typed(flat(local)))
      if (a && b && a !== b) throw Error('没有确认要比较的分组')
    }
  }
  if (view.surface === 'integrations' && local) {
    const groups = (s: string) => switchGroups(s).sort().join()
    if (groups(text) && groups(flat(local)) && groups(text) !== groups(flat(local)))
      throw Error('没有确认所问的开关状态')
  }
  const summaryByTab = categorySummary(text, view)
  if (summaryByTab) return summaryByTab
  const keys = requestedKeys(text, view)
  const names = nameRequest.test(text) && (!local || nameRequest.test(flat(local)))
  // Local labels and user-provided search terms never enter the question
  // interpreter. It is only used for short, generic aggregate questions.
  const needPair = compare.test(text) && !share.test(text)
  let targets = keys
  if (!targets.length || (needPair && targets.length < 2)) {
    if (view.surface === 'integrations' && /类别|分类|页签|MCP|应用和|插件和/iu.test(text)) return
    if (
      interpret &&
      !names &&
      text.length <= 72 &&
      !/[a-z0-9"'“”<>@#]|关键[词字]|搜|指令|提示词|执行命令|规则|截图|输出|代码|网址/iu.test(text) &&
      !rows.some((label) => label && text.includes(flat(label)))
    ) {
      targets = await matchGroups(text, view, keys, interpret, signal)
    }
    if (!targets.length || (needPair && targets.length < 2)) {
      if (compare.test(text) || share.test(text)) throw Error('没确认要比较的分组，请说明类型或状态')
      return
    }
  }
  const unit = view.surface === 'scheduled' ? '条' : '项'
  const buckets = targets.map((key) => {
    const value = view.groups![key]
    if (!value) throw Error('当前页面未提供所需分组')
    return { label: heading(key), count: value.count, names: value.names }
  })
  const population = universe(view, text, targets)
  if (buckets.reduce((sum, b) => sum + b.count, 0) > population.count) throw Error('无法核对分组总数')
  if(population.label==='当前结果')population.label=allTasks?'全部任务':populationLabel??population.label
  const summary = compareBuckets(text, buckets, population, (n) => countValue(n, unit))
  const detail = buckets.map((b) => {
    const line = b.label + ' ' + countValue(b.count, unit)
    if (!names || !b.count) return line
    if (!b.names.length) throw Error('当前范围没有完整的名称预览')
    return line + (b.names.length < b.count ? '，前 ' + b.names.length + ' 项为' : '，分别为') + b.names.join('、')
  })
  return [view.facts.filters, ...detail, summary].filter(Boolean).join('。')
}
