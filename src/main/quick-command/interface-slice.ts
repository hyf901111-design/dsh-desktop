import { isDeepStrictEqual } from 'node:util'
import {
  interfaceFields,
  type InterfaceSnapshot,
  type InterfaceList,
  type InterfaceAttribute,
} from '../../shared/command-interface'
import { compareBuckets, matchGroups, requestedKeys, statisticQuestion } from './interface-analysis'
import { groupLabels } from './interface-facets'
import { interfaceLabels } from './interface-speech'
import { excluded } from './interface-scope'
import { hasTrailingName, rowSlice, type RowScope } from './interface-slice-language'
import type { Interpret } from './interface-choice'
import type { InterfaceCommand } from './interface-native'
import { sameBinding, type WorkBinding } from './workspace-intent'

type Reference = { binding?: WorkBinding; token: string; surface: string; positions: number[]; at: number }
type Question = { scope: RowScope; question: string }
const stale = '上次读到的条目已无法确认，请重新指定范围'
const partial = '当前预览未覆盖所问范围，请先缩小列表'
const conflict = '未确认要查的条目范围，保留当前界面'
const norm = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/gu, '')
const keys = (text: string, view: InterfaceSnapshot) => {
  if (/各自|分别|每个|每一/u.test(text) && !/几[条项个]|多少|哪类|谁多|谁少/u.test(text)) return []
  // A suspended task may also be described as "on hold, not running".
  // "Not running" alone is ambiguous between paused and completed.
  const field = interfaceLabels(text).replace(
    /(?:暂时)?(?:搁着|搁置|挂起|停着|暂停)(?:了)?[,，]?(?:没(?:有)?[再在]跑|不[再在]运行)?/gu,
    '暂停',
  )
  return requestedKeys(field, view)
}

function select(scope: RowScope, rows: InterfaceList, prior?: Reference) {
  const n = rows.count
  if (scope.kind === 'previous') {
    if (!prior || (scope.count && scope.count !== prior.positions.length) || prior.positions.some((i) => i >= n))
      throw Error(stale)
    return prior.positions
  }
  if (scope.kind === 'indices') {
    if (scope.count > 6 || scope.count > n) throw Error('当前列表共 ' + n + ' 项，一次最多核对六项，请确定范围')
    const start = scope.side === 'last' ? n - scope.count : 0
    if (start + scope.count > rows.names.length) throw Error(partial)
    return Array.from({ length: scope.count }, (_, i) => i + start)
  }
  if (n !== rows.names.length || rows.names.some((name) => !name)) throw Error(partial)
  if (scope.kind === 'current') {
    if (scope.count !== n) throw Error('当前列表数量与所说的不同，请指定要核对的条目')
    return rows.names.map((_, i) => i)
  }
  const term = norm(scope.literal)
  const method = scope.match === 'contains' ? 'includes' : scope.match === 'starts' ? 'startsWith' : 'endsWith'
  return rows.names.flatMap((name, i) => (norm(name)[method](term) ? [i] : []))
}

// Never cache names, search terms, model output, a selector or authority.
// The renderer must still own the last observation. A manual operation,
// a re-render, a failed command or an unrelated query breaks the reference.
export class ListInspection {
  private last?: Reference
  forget() {
    this.last = undefined
  }
  // A completed filter or a single complete group can introduce a
  // referent too. Derive positions from attributes, never by name alone
  // (rows can have duplicate titles or be reordered by an update).
  remember(command: InterfaceCommand, view: InterfaceSnapshot, key = 'results') {
    const rows = view.groups?.results
    const visible = view.groups?.[key]
    if (
      view.busy ||
      !['scheduled', 'integrations'].includes(view.surface) ||
      !rows?.attributes ||
      !visible?.count ||
      rows.count > 6 ||
      rows.count !== rows.names.length ||
      rows.attributes.length !== rows.count ||
      visible.count !== visible.names.length ||
      (command.binding && command.binding.mode !== view.surface)
    )
      return
    const facets = key === 'results' ? [] : (key.split('.') as InterfaceAttribute[])
    const positions = rows.attributes.flatMap((fields, i) => (facets.every((k) => fields.includes(k)) ? [i] : []))
    if (
      !isDeepStrictEqual(
        positions.map((i) => rows.names[i]),
        visible.names,
      )
    )
      return
    this.rememberPositions(command,view,positions)
  }
  rememberPositions(command:InterfaceCommand,view:InterfaceSnapshot,positions:number[]){
    this.last = { binding: command.binding, token: view.token, surface: view.surface, positions, at: Date.now() }
  }
  begin(command: InterfaceCommand) {
    const prior = this.last
    this.last = undefined
    if (command.binding && !['scheduled', 'integrations'].includes(command.binding.mode)) return
    const primary = rowSlice(command.text)
    const secondary = command.local ? rowSlice(command.local) : undefined
    if (!primary && !secondary) {
      if (hasTrailingName(command.text) || (command.local && hasTrailingName(command.local))) throw Error(conflict)
      return
    }
    if (!primary || (command.local && !isDeepStrictEqual(primary.scope, secondary?.scope))) throw Error(conflict)
    if (primary.scope.kind === 'previous') {
      if (
        !prior ||
        Date.now() - prior.at > 60000 ||
        Boolean(prior.binding) !== Boolean(command.binding) ||
        (prior.binding && !sameBinding(prior.binding, command.binding))
      )
        throw Error(stale)
      return { prior, primary, secondary, command }
    }
    return { primary, secondary, command }
  }

  async read(
    request: { prior?: Reference; primary: Question; secondary?: Question; command: InterfaceCommand },
    initial: InterfaceSnapshot,
    refresh: () => Promise<InterfaceSnapshot>,
    interpret: Interpret | undefined,
    signal: AbortSignal,
  ) {
    const { primary, secondary, command, prior } = request
    const { scope, question } = primary
    const view = initial
    const rows = view.groups?.results
    if (
      view.busy ||
      !rows?.attributes ||
      !['integrations', 'scheduled'].includes(view.surface) ||
      (prior && prior.surface !== view.surface) ||
      (command.binding && command.binding.mode !== view.surface)
    )
      throw Error(stale)
    const task = view.surface === 'scheduled'
    if (!task) {
      const other = Object.entries(interfaceFields.category).some(
        ([id, label]) =>
          id !== view.selected?.category &&
          norm(question)
            .replace(/插件中心/gu, '')
            .includes(norm(label)),
      )
      if (other) throw Error('请切到对应分类后再核对条目')
    }
    const indices = select(scope, rows, prior)
    const unit = task ? ' 条' : ' 项'
    if (scope.kind === 'name' && scope.count !== undefined && scope.count !== indices.length)
      throw Error('当前列表名称符合的有 ' + indices.length + unit + '，与所说数量不同，请核对筛选')
    const title =
      scope.kind === 'name'
        ? '名称' + { starts: '开头为', ends: '结尾为', contains: '包含' }[scope.match] + '“' + scope.literal + '”'
        : scope.kind === 'current'
          ? '当前列表'
          : scope.kind === 'previous'
            ? '上次读到的项目'
            : (scope.side === 'first' ? '最前' : '最后') + scope.count + unit
    const entries = indices.map((i) => {
      const attrs = rows.attributes![i]
      if (!rows.names[i] || !attrs?.length || attrs.some((k) => !Object.hasOwn(groupLabels, k))) throw Error(partial)
      return { index: i, name: rows.names[i]!, attrs }
    })
    if (!entries.length) return title + '的结果为 0' + unit
    const details = /属性|开关|状态|属于|[类种]型|种类|类别|分别是|各自|是否|是不是|哪种|哪类/u.test(question)
    const names = details || /哪一|哪些|哪几|哪个|哪项|哪条|什么名字|叫|名称|名字|标题|谁|列出|读出|念/u.test(question)
    const summary = statisticQuestion(question)
    const answer: string[] = [title + '，共 ' + indices.length + unit]
    // Apply a negative property *inside* the previously resolved range.
    // Taking the complement of the whole list would answer a different question.
    const omit = task ? excluded(interfaceLabels(question)) : undefined
    if (task && secondary && !isDeepStrictEqual(omit, excluded(interfaceLabels(secondary.question))))
      throw Error(conflict)
    if (omit?.all) throw Error('请明确要查全部任务还是指定范围')
    let filters = omit ? [omit.omit] : keys(question, view)
    const witness = secondary && !omit ? keys(secondary.question, view) : []
    if (witness.length && filters.length && !isDeepStrictEqual(witness, filters)) throw Error(conflict)
    let token = view.token
    // The cloud may select a fixed attribute ID to interpret an unfamiliar
    // description. Do not send the name predicate, identities, rows or
    // counts. Arithmetic and position lookup always remain in the client.
    if (
      !filters.length &&
      !details &&
      interpret &&
      question.length <= 56 &&
      /(?:谁|哪[个些几项条]|多少|几[个项条]).{2,22}(?:了|着|的|中|完)|(?:还在|已经|仍然).{1,12}(?:多少|几个|哪)/u.test(
        question,
      ) &&
      !/[a-z0-9"'“”<>@#]|规则|提示|名字|标题|搜索|名称|列出|前几|命令|口令|账号/iu.test(question) &&
      !rows.names.some((n) => n && norm(question).includes(norm(n)))
    ) {
      filters = await matchGroups(question, view, [], interpret, signal)
      signal.throwIfAborted()
      const renewed = await refresh()
      if (renewed.surface !== view.surface || !isDeepStrictEqual(renewed.groups, view.groups)) throw Error(stale)
      token = renewed.token
      if (!filters.length) throw Error('未确认要核对的属性，请说明状态或类型')
    }
    if (filters.length > 6) throw Error(conflict)
    const positions = new Set<number>()
    const buckets = []
    const list = (item: (typeof entries)[number]) =>
      item.name + (details ? '（' + item.attrs.map((key) => groupLabels[key]).join('、') + '）' : '')
    for (const key of filters.length ? filters : ['']) {
      const fields = key ? (key.split('.') as InterfaceAttribute[]) : []
      if (fields.some((k) => !Object.hasOwn(groupLabels, k))) throw Error(conflict)
      const selected = entries.filter((item) => {
        if (omit) {
          if (omit.base !== 'results' && !item.attrs.some((attribute) => attribute === omit.base)) return false
          return !fields.every((k) => item.attrs.includes(k))
        }
        return fields.every((k) => item.attrs.includes(k))
      })
      const label = omit?.title ?? fields.map((k) => groupLabels[k]).join('')
      for (const row of selected) positions.add(row.index)
      const count = selected.length
      if (label) buckets.push({ label, count })
      const line = [label ? label + ' ' + count + unit : '', names ? selected.map(list).join('、') : '']
        .filter(Boolean)
        .join('，')
      if (line) answer.push(line)
    }
    if (summary && buckets.length) {
      const comparison = compareBuckets(
        question,
        buckets,
        { label: '所问范围', count: indices.length },
        (count) => count + unit,
      )
      if (comparison) answer.push(comparison)
    }
    signal.throwIfAborted()
    // Future references keep the original visual order, including when
    // the answer happened to compare the groups in a different order.
    if (positions.size)
      this.last = {
        binding: command.binding,
        token,
        surface: view.surface,
        positions: indices.filter((i) => positions.has(i)),
        at: Date.now(),
      }
    return answer.join('。')
  }
}
