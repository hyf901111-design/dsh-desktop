import { interfaceFields, type InterfaceProbe, type InterfaceSnapshot } from '../../shared/command-interface'
import type { InterfaceCommand } from './interface-native'
import { namePredicate } from './name-predicate'
import { assertSearchLiteral } from './interface-batch'
import { noDependency } from './result-context'

const uncertain = '名称条件或所在列表不明确，已保留原来的筛选'
const changed = '预览不完整或列表已变化，未核实名称范围'

// One shared operation for the two lists. Bind the predicate to the
// current tab, not an unrelated application with an identically named
// search box. Read-only queries never pass a change through the probe.
export function inspectListNames(
  request: InterfaceCommand,
  view: InterfaceSnapshot,
  probe: InterfaceProbe,
  signal: AbortSignal,
  check: () => void,
) {
  const { surface } = view
  if (surface !== 'scheduled' && surface !== 'integrations') return
  const a = namePredicate(request.text, surface)
  const b = request.local ? namePredicate(request.local, surface) : a
  if (!a && !b) return
  if (
    !a ||
    !b ||
    a.term !== b.term ||
    a.kind !== b.kind ||
    ('scope' in a && a.scope && a.scope !== surface) ||
    ('scope' in b && b.scope && b.scope !== surface) ||
    a.limit !== b.limit ||
    request.confirmed ||
    (request.binding && request.binding.mode !== surface) ||
    view.busy ||
    !view.fields.search ||
    !view.groups?.results
  )
    throw Error(uncertain)
  const label =
    surface === 'scheduled'
      ? '当前任务'
      : interfaceFields.category[view.selected?.category as keyof typeof interfaceFields.category]
  if (!label) throw Error(uncertain)
  assertSearchLiteral(a.term)
  const total = view.groups.results.count
  return (async () => {
    const current = await probe({ token: view.token, readName: a.term }, signal)
    check()
    const match = current.matchedNames
    if (
      current.surface !== surface ||
      current.busy ||
      !match ||
      match.total !== total ||
      !Number.isSafeInteger(match.count) ||
      match.count < 0 ||
      match.count > match.total ||
      match.names.length !== Math.min(5, match.count)
    )
      throw Error(changed)
    if (a.kind === 'sameName') {
      const n = match.visibleExact
      if (n === undefined || !Number.isSafeInteger(n) || n < 0 || n > match.count) throw Error(changed)
      return { message: label + '列表中与「' + a.term + '」' + (n ? '同名的有 ' + n + ' 项' : '没有同名项') }
    }
    const summary = label + '列表中名称含「' + a.term + '」的有 ' + match.count + ' 项'
    if (a.kind === 'inspect') {
      if (!a.limit || !match.count) return { message: summary }
      if (match.names.some((n) => !n || !n.toLowerCase().includes(a.term.toLowerCase()))) throw Error(changed)
      return {
        message:
          summary +
          (match.count > match.names.length ? '，前 ' + match.names.length + ' 项为' : '，分别为') +
          match.names.join('、'),
      }
    }
    if (request.readOnly) throw Error(request.unconfirmedList ? noDependency : uncertain)
    if (match.hasQuery) throw Error('搜索框里已有内容，请先明确是否清空。' + summary)
    if (!match.count || !match.equivalent)
      throw Error(summary + (match.equivalent ? '，已保留原列表' : '。普通搜索还会命中其他字段，未改筛选'))
    const after = await probe(
      { token: current.token, change: { field: 'search', value: a.term, matchedNames: match.count } },
      signal,
    )
    check()
    const receipt = await probe({ token: after.token, matchSearch: a.term }, signal)
    check()
    if (
      receipt.surface !== surface ||
      receipt.busy ||
      !receipt.searchMatches ||
      receipt.selected?.category !== view.selected?.category ||
      receipt.selected?.type !== view.selected?.type ||
      receipt.selected?.status !== view.selected?.status ||
      receipt.groups?.results?.count !== match.count
    )
      throw Error(changed)
    return {
      applied: true,
      receipt,
      message:
        '已筛选。' +
        label +
        '列表中含「' +
        a.term +
        '」的有 ' +
        match.count +
        (surface === 'scheduled' ? ' 条任务' : ' 项') +
        '，已按名称核对',
    }
  })()
}
