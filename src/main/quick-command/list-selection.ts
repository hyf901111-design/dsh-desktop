import {
  interfaceFields,
  safeInterfaceQuery,
  type InterfaceChange,
  type InterfaceSnapshot,
  type CategoryId,
} from '../../shared/command-interface'
import { groupLabels } from './interface-facets'
import { splitConstraint, politeStart } from './scene-constraints'

// Compile list navigation only. A subject such as "in [tab]" is a
// precondition, never a second navigation. Predicates on the list cannot
// target a row, an enable switch or an action inside the search results.
type Facet = Exclude<keyof typeof interfaceFields, 'library'>
type Pick = Exclude<InterfaceChange, { field: 'search' | 'library' }>
type Plan = {
  action: 'scoped'
  steps: InterfaceChange[]
  resident?: CategoryId
  keep: string[]
  report?: string
}
const labels = (field: Facet) => Object.entries(interfaceFields[field])
function option(name: string): Pick | undefined {
  for (const field of ['status', 'type', 'category'] as const) {
    const value = labels(field).find(([, s]) => s === name.toUpperCase())?.[0]
    if (value && value !== 'all') return { field, value } as Pick
  }
}
const lit = /^[\p{L}\d+._-]{1,36}$/u
const cancel =
  /不对|算了|不要了|等一下|等会|等等|别了|暂停一下|取消|撤[销回]|不弄|录入|按下|点击|删除|发[给送]|运行|转账|支付|[?？]/u
const tab =
  '(?:' +
  labels('category')
    .map(([, v]) => v)
    .join('|') +
  ')'
const value =
  '(?:' +
  (['status', 'type', 'category'] as const)
    .flatMap((f) =>
      labels(f)
        .filter(([k]) => k !== 'all')
        .map(([, v]) => v),
    )
    .join('|') +
  ')'
const field = '(?:分类|类别|页签|栏目)'
const command = new RegExp(
  '^(?:(?:当前|现在的?|原来的?)?(' +
    field +
    '|状态|类型))?(?:切换?[回到成]|换[回到成]|选[中择]|只(?:看|要|显示|保留)|筛选?出|显示)(?:全部|所有)?(' +
    value +
    ')(' +
    field +
    '|的?任务)?',
  'iu',
)
const except = new RegExp(
  '^(?:别|不要|不用)(?:把|将)?(' +
    value +
    ')(?:的?任务)?(?:也|再)?(?:包含|算|放|列|加|选|显示)(?:出来|进去|进来|上|在内)?$',
  'iu',
)
const retain = new RegExp(
  '^((?:别的|其余|其它|其他)' +
    field +
    '|(' +
    tab +
    ')(?:' +
    field +
    '|那边|里面|里|下|中)?的?(?:启用状态|开关|状态))(?:也|都|先)?(?:别|不要|不用|不)(?:改动?|更改|调整|碰|动|变)$',
  'iu',
)
const locate = new RegExp('^在(?:当前的?|现在的?)?(' + tab + ')(?:' + field + ')?(?:里面|里|下|中)', 'iu')
const defaultTab =
  /^(?:刚才的?|当前的?|之前的?)?(?:关键词|搜索词|搜索内容|搜索框)(?:清空|清除|清掉),?(?:然后|再)?(?:切回|回到|返回)默认(?:分类|类别|页签)(?:页[面]?)?$/u
const search =
  /^(?:在搜索(?:框|栏)(?:里|中)?)?(?:搜(?:索|一下)?|检索|查找)(?:包含|带有?|含有?)?(?:"([\p{L}\d+._-]{1,36})"|“([\p{L}\d+._-]{1,36})”|「([\p{L}\d+._-]{1,36})」)(?:相关)?(?:的(插件|条目|任务|工具|项目|记录|结果))?$/u
// A task filter is a change of population, followed optionally by a
// projection. Bind each column independently. Never dispatch “改成已开启”
// on a named task as a change of the list selector.
const taskFilter =
  /^(?:接下来|然后|接着)?(?:只(?:保留|显示)|筛选?出|过滤出)(?:(状态|类型)(?:是|为|等于))?([\p{Script=Han}]{2,7}?)(状态|类型)?的?(?:定时)?任务(.*)$/u
const reportColumns =
  /^,?(?:再|然后|顺便|并)?(?:把|将)?((?:名称|名字|标题|类型|状态)(?:(?:和|及|、|跟|与)(?:名称|名字|标题|类型|状态)){0,2})(?:列出来?|列一下|念出来?|告诉我|读出来?|报出来?|展示出来?)(?:就行了?|就可以了?|就好|即可)?$/u
function filterTasks(scope: string, keep: string[]): Plan | undefined {
  const facetOnly=keep.length&&/^(?:筛选(?:条件)?(?:改成|换成|设为)?)?只(?:看|显示|留|保留)(?:任务)?(状态|类型)(?:等于|是|为)([\p{Script=Han}]{2,7}?)的?$/u.exec(scope)
  const match = taskFilter.exec(facetOnly?'只显示'+facetOnly[1]+'是'+facetOnly[2]+'的任务':scope)
  if (!match || !keep.every((k) => ['other','query','status','type'].includes(k))) return
  const [, prefix, attribute, suffix, tail] = match
  if (prefix && suffix) return
  const kind = prefix || suffix
  let choice: Pick | undefined
  for (const field of ['status', 'type'] as const) {
    if (kind && kind !== (field === 'status' ? '状态' : '类型')) continue
    for (const [id, label] of labels(field)) {
      if (id === 'all' || (attribute !== label.replace(/任务$/u, '') && attribute !== label)) continue
      if (choice) return
      choice = { field, value: id } as Pick
    }
  }
  if (!choice||keep.includes(choice.field)) return
  const columns = tail && reportColumns.exec(tail)?.[1]
  if (tail && !columns) return
  // Leave plain existing selectors to their existing resolver.
  if (!kind && !keep.length && !columns) return
  return { action: 'scoped', steps: [choice], keep, ...(columns && { report: columns }) }
}
export function listSelection(raw: string): Plan | undefined {
  if (!raw || raw.length > 96 || cancel.test(raw)) return
  // Do not merge two distinct words or rewrite the case of a query.
  if (/["“「][^"”」]*\s[^"”」]*["”」]/u.test(raw)) return
  const text = raw
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .replace(/[!。啊呀哦呗吧哈]+$/u, '')
    .replace(politeStart, '')
  if (defaultTab.test(text)) {
    // Matches the initial page in IntegrationsView. Clear is explicit even
    // when the tab handler would implicitly reset its private input.
    return {
      action: 'scoped',
      steps: [
        { field: 'search', value: '' },
        { field: 'category', value: 'plugins' },
      ],
      keep: [],
    }
  }
  const change = command.exec(text)
  if (change) {
    const condition = text.slice(change[0].length).replace(/^[,。]?(?:但是?|不过|然后)?/u, '')
    const selected = option(change[2]!)
    if (selected) {
      const prefix = change[1],
        suffix = change[3]
      if (prefix && selected.field !== (prefix === '状态' ? 'status' : prefix === '类型' ? 'type' : 'category')) return
      if (suffix && (selected.field === 'category') === suffix.endsWith('任务')) return
      if (suffix && selected.field === 'type') return
      const other = except.exec(condition)
      const lock = retain.exec(condition)
      if (other) {
        const exclude = option(other[1]!)
        if (!exclude || selected.field !== exclude.field || selected.value === exclude.value) return
        return { action: 'scoped', steps: [selected], keep: ['exclude.' + exclude.value] }
      }
      if (lock && selected.field === 'category') {
        const subject = lock[2] ? option(lock[2]) : undefined
        if (lock[2] && subject?.field !== 'category') return
        return { action: 'scoped', steps: [selected], keep: [subject ? 'switch.' + subject.value : 'otherTabs'] }
      }
    }
  }
  const guard = splitConstraint(raw)
  const scope = (guard?.body ?? text).replace(politeStart, '')
  const tasks = filterTasks(scope,guard?.keep??[])
  if(tasks)return tasks
  const where = locate.exec(scope)
  const category = where && option(where[1]!)
  if (where && category?.field !== 'category') return
  if (!guard && !where) return
  if (guard && !guard.keep.every((k) => k === 'list' || k === 'other' || (k === 'categories' && category))) return
  const rest = scope.slice(where?.[0].length ?? 0)
  const literal =
    /^(?:搜(?:索|一下)?|查找|检索)(?:含有?|带有?|包含)([\p{L}\d+._-]{1,12})(?:这个|这几个)?字的(?:条目|记录|项目|结果)?$/u.exec(
      rest,
    )
  const m = search.exec(literal ? '搜“' + literal[1] + '”' : rest)
  if (!m) return
  const term = m[1] ?? m[2] ?? m[3]!
  if (!lit.test(term) || !raw.includes(term) || !safeInterfaceQuery(term) || cancel.test(term)) return
  const object = m[4] === '任务' ? 'scheduled' : /插件|工具/u.test(m[4] ?? '') ? 'integrations' : ''
  if (where && object === 'scheduled') return
  return {
    action: 'scoped',
    steps: [{ field: 'search', value: term }],
    resident: category?.field === 'category' ? category.value : undefined,
    keep: [...(guard?.keep ?? []), ...(object ? [object] : [])],
  }
}

export function selectedPlan(plan: Plan, view: InterfaceSnapshot) {
  const integrations = view.surface === 'integrations'
  const scheduled = view.surface === 'scheduled'
  const invalid = '当前列表与指定条件不一致，已保留原筛选'
  if ((!integrations && !scheduled) || view.busy) throw Error(invalid)
  const { fields, selected } = view
  const { steps, keep, resident } = plan
  if (resident && (selected?.category !== resident || !fields.category?.includes(resident))) throw Error(invalid)
  for (const key of keep) {
    if ((key === 'integrations' || key === 'scheduled') && view.surface !== key) throw Error(invalid)
    if((key==='status'||key==='type')&&(!scheduled||!fields[key]?.includes(selected?.[key]??''))) throw Error(invalid)
    if (key.startsWith('switch.') && !fields.category?.includes(key.slice(7))) throw Error(invalid)
  }
  for (const step of steps) {
    if (step.field === 'search') {
      if (!fields.search || !safeInterfaceQuery(step.value)) throw Error(invalid)
      if (
        scheduled &&
        (!fields.status?.includes(selected?.status ?? '') || !fields.type?.includes(selected?.type ?? ''))
      )
        throw Error(invalid)
      if (integrations && !fields.category?.includes(selected?.category ?? '')) throw Error(invalid)
    } else {
      const options = fields[step.field]
      if ((step.field === 'category') !== integrations || !options?.includes(step.value)) throw Error(invalid)
      if (keep.some((k) => k.startsWith('exclude.') && !options.includes(k.slice(8)))) throw Error(invalid)
      if (
        step.field === 'category' &&
        steps.length === 1 &&
        step.value !== selected?.category &&
        view.facts.search !== '搜索框为空'
      ) {
        if (keep.includes('otherTabs') && view.retainedSearchTabs && view.facts.search==='已输入搜索词')
          return {steps:[{...step, rememberSearch:true as const}]}
        throw Error('切换分类会清空当前搜索词，请先确认是否清空')
      }
    }
  }
  return { steps,...(plan.report&&{report:plan.report}) }
}

// The visible list and a requested off-tab projection share the same schema.
// A quantity followed by "each" projects attributes for every row; an
// existence question checks a group count, including the empty group.
const question =
  /^(?:麻烦你?|帮我|给我|请你?|再|先|查(?:一下|下|查)?|看(?:一下|下|看)?|确认|核对|告诉我|一下|现在|这边){0,7}/u
const locus = new RegExp(
  '^(?:在)?(' + tab + '|当前|这个|这个页面)(?:' + field + '(?:里面|里|下|中|这边)?|里面|里|下|中|这边)',
  'iu',
)
const thing = '(?:个|条|项)?(?:插件|条目|项目|记录|工具|应用|技能|任务|结果)'
const predicate: Record<string, string> = {
  已启用: 'on',
  未启用: 'off',
  开启: 'on',
  停用: 'off',
  开着: 'on',
  关着: 'off',
  已开启: 'enabled',
  已暂停: 'paused',
  已完成: 'completed',
  全局: 'global',
  组件: 'component',
}
const exists = new RegExp('^(?:是否有|有没有|有无)(' + Object.keys(predicate).join('|') + ')的?' + thing + '$', 'u')
const rows = new RegExp(
  '^(?:一共|总共|共有|有)?(?:多少|几)' +
    thing +
    '(?:以及|还有|和|再说下|跟)?(?:各自|分别|每个|每条|每项|逐项|逐个)的?(?:是什么|什么)?(启用状态|启用情况|开关|类型|任务类型|状态|任务状态)(?:是啥|是什么|怎么样|如何)?$',
  'u',
)
function projection(raw: string) {
  if (raw.length > 90) return
  const text = raw
    .normalize('NFKC')
    .replace(/[\s,。]/gu, '')
    .replace(question, '')
    .replace(/[呢啊哦呀吗?！!]+$/u, '')
  const match = locus.exec(text)
  const scope = match && option(match[1]!)
  const name = scope?.field === 'category' ? scope.value : undefined
  const rest = text.slice(match?.[0].length ?? 0)
  const some = exists.exec(rest)
  if (some) {
    const key = predicate[some[1]!]!
    return { name, key, byRow: false, tasks: rest.includes('任务') }
  }
  const all = rows.exec(rest)
  if (all) return { name, key: all[1]!, byRow: true, tasks: rest.includes('任务') }
}
export function listProjection(view: InterfaceSnapshot, text: string, other?: string) {
  if (!['scheduled', 'integrations'].includes(view.surface) || !view.groups?.results || view.busy) return
  const a = projection(text)
  if (!a) return
  if (other && JSON.stringify(a) !== JSON.stringify(projection(other)))
    throw Error('没有确认同一范围和字段，请再说一下')
  const tasks = view.surface === 'scheduled'
  if (
    (a.name && view.selected?.category !== a.name) ||
    a.tasks !== tasks ||
    (tasks ? /^(?:on|off|启用|开关)/u : /^(?:enabled|paused|completed|global|component|类型)/u).test(a.key)
  )
    throw Error('当前列表与提问范围不一致，请指定分类')
  const group = view.groups.results
  const unit = tasks ? '条任务' : '项'
  if (!a.byRow) {
    const n = view.groups[a.key]?.count
    if (n === undefined || !Number.isSafeInteger(n) || n < 0 || n > group.count) throw Error('当前列表缺少该状态的统计')
    return (n ? '有，' : '没有，') + groupLabels[a.key] + ' ' + n + ' ' + unit
  }
  if (
    group.count > 6 ||
    group.names.length !== group.count ||
    (group.count && group.attributes?.length !== group.count)
  )
    throw Error('当前共 ' + group.count + ' ' + unit + '，请先缩小范围再逐项核对')
  const answer = group.names.map((name, i) => {
    const attributes = group.attributes![i]
    if (!name || !attributes?.length || !attributes.every((k) => Object.hasOwn(groupLabels, k)))
      throw Error('当前列表缺少逐项状态')
    return name + '，' + attributes.map((k) => groupLabels[k]).join('、')
  })
  return ['共 ' + group.count + ' ' + unit, ...answer].join('。')
}
