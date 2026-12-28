import {
  interfaceFields,
  safeInterfaceQuery,
  type InterfaceChange,
  type InterfaceSnapshot,
} from '../../shared/command-interface'
import { reviewPhrase, searchLiteral } from './interface-clauses'
import { corroborateQuery, sameLabel } from './interface-speech'

// Bind a property, a value, and a requested result independently. Only a
// property exposed by the active surface can be assigned. Treat “把任务
// 设成暂停” as a different operation from “把状态筛选设成暂停”.
type Evidence = {
  changes: InterfaceChange[]
  exact: boolean
  report: string
}

const lead =
  /^(?:嗯|那|先|再|然后|接下来|请你?|麻烦你?|帮我|给我|替我|现在|这里|把|将|在|当前|这个|任务列表里|列表里|上面|的|[，,。]){0,10}/u
const fieldNames = { type: '类型', status: '状态' } as const
const verbs = [
  '设为',
  '改为',
  '改成',
  '设成',
  '调成',
  '选成',
  '选为',
  '换成',
  '换到',
  '调整为',
  '限定为',
  '设置为',
  '切换为',
  '选择',
  '切到',
]

function assignment(raw: string): Evidence | undefined {
  const frame = reviewPhrase(raw)
  const head = (frame?.head ?? raw)
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .replace(lead, '')
    .replace(/[。!！]+$/u, '')
  if (
    !head ||
    head.length > 85 ||
    /[?？]|不|别(?!的)|说|要是|请问|谁|怎么|已经|应该|想问|有没|吗|假如|如果|算了|刚才|之前|还有|或者/u.test(head)
  )
    return
  const report = frame?.report ?? ''
  const key = /^(?:任务)?(?:筛选)?(类型|状态)(?:的?筛选(?:器|条件)?)?(.+)$/u.exec(head)
  if (key && /筛选/u.test(head)) {
    const field = key[1] === fieldNames.type ? 'type' : 'status'
    const operation = key[2]!
    for (const [value, label] of Object.entries(interfaceFields[field])) {
      for (const word of new Set([label, label.replace(/^已|任务$/gu, '')])) {
        const verb = operation.slice(0, -word.length)
        if (!verbs.some((item) => sameLabel(verb, item)) || !sameLabel(operation.slice(verb.length), word)) continue
        return {
          changes: [{ field, value } as InterfaceChange],
          report,
          exact: verbs.includes(verb) && operation.endsWith(word),
        }
      }
    }
  }
  // A natural conjunction can join two single-choice facets in either
  // order. Resolve both before applying either. An alternative is not a join.
  const both = /^(?:筛|筛选|筛出|只看|只显示|过滤出)(.{2,6}?)(?:加上?|并且|而且|同时|且|里的?)(.{2,6}?)$/u.exec(head)
  if (both) {
    const changes: InterfaceChange[] = []
    let exact = true
    for (const original of both.slice(1)) {
      const word = original.replace(/(?:的)?(?:任务)?$/u, '')
      const options = (['status', 'type'] as const).flatMap((field) =>
        Object.entries(interfaceFields[field]).flatMap(([value, label]) => {
          const match = label.replace(/任务$/u, '')
          return value !== 'all' && sameLabel(match, word) ? [{ field, value, match }] : []
        }),
      )
      if (options.length !== 1) return
      const item = options[0]!
      if (changes.some((c) => c.field === item.field)) return
      changes.push({ field: item.field, value: item.value } as InterfaceChange)
      exact &&= item.match === word
    }
    return { changes, report, exact }
  }
  const column = /^按(?:照)?(?:名称|名字|标题)(?:搜|查找)/u.test(head)
  // Normalize a verb only inside a closed containment phrase, never
  // letters of a proper name. The peer must still have the exact verb.
  const input = head.replace(
    /^(?:(?:加上|追加|再加)(?:一个)?筛选(?:条件)?[,，。]?)?(?:只显示|仅显示|只看|只留|筛选出|过滤出)(?=(?:标题|名称|名字)(?:里面|里|中|上)?.+的(?:定时)?任务$)/u,
    '搜索',
  )
  const text = input.replace(
    /^((?:搜索?|查找)(?:一下|下)?(?:标题|名称|名字|文件名)(?:里面|里|中|上)?)[，,。]?(\p{Script=Han})/u,
    (_, prefix: string, verb: string) => prefix + (sameLabel(verb, '带') ? '带' : verb),
  )
  const predicate =
    /^(?:搜索?|查找)(?:一下|下)?(?:标题|名称|名字|文件名)(?:里面|里|中|上)?(?:带|有|含|包含).+的(?:那[几些]|这[几些])?(?:(?:定时)?任务|条目|结果)?(?:给我|就好|就行)?$/u.test(
      text,
    )
  if (!column && !predicate) return
  const term = searchLiteral(text)
  if (term && safeInterfaceQuery(term))
    return { changes: [{ field: 'search', value: term }], report, exact: text === input }
}

export function assignmentCandidate(raw: string, mode?: string) {
  return mode === 'scheduled' && !!assignment(raw)
}

export function assignedFields(raw: string, local: string | undefined, view: InterfaceSnapshot) {
  if (view.surface !== 'scheduled') return
  const a = assignment(raw),
    b = local ? assignment(local) : a
  if (!a && !b) return
  const first = a?.changes[0],
    second = b?.changes[0]
  if (first?.field === 'search' && second?.field === 'search' && first.value !== second.value) {
    const query = corroborateQuery(first.value, second.value, view, raw, local)
    if (query !== undefined) first.value = second.value = query
  }
  if (
    !a ||
    !b ||
    !(a.exact || b.exact) ||
    !!a.report !== !!b.report ||
    JSON.stringify(a.changes) !== JSON.stringify(b.changes) ||
    a.changes.some((c) => !view.fields[c.field] || (c.field !== 'search' && !view.fields[c.field]!.includes(c.value)))
  )
    throw Error('未核实当前列表的字段和值，已保留现有条件')
  return { change: a.changes[0]!, then: a.changes[1], report: a.report, listReceipt: true as const }
}
