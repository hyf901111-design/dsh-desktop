import type { InterfaceAttribute, InterfaceSnapshot } from '../../shared/command-interface'

// Ordinary observations expose counts only. Keep at most the first six
// display labels per group on the live list, never a task reference, ID,
// prompt, schedule or account. Replacing the element revokes this view.
type Task = { state: string; component?: unknown; title?: string }
type Row = { title: string; attributes: InterfaceAttribute[] }
type Population = { counts: Readonly<Record<string, number>>; groups: Map<string, Row[]> }
const totalsByList = new WeakMap<Element, Population>()

export function observeTaskCounts(list: Element, tasks: readonly Task[]) {
  const counts: Record<string, number> = { results: 0, global: 0, component: 0 }
  for (const status of ['paused', 'enabled', 'completed']) {
    counts[status] = counts[status + '.global'] = counts[status + '.component'] = 0
  }
  const groups = new Map<string, Row[]>()
  for (const task of tasks) {
    const state = task.state
    if (state !== 'paused' && state !== 'enabled' && state !== 'completed') {
      totalsByList.delete(list)
      return
    }
    const type = task.component ? 'component' : 'global'
    let row: Row | undefined
    for (const key of ['results', state, type, state + '.' + type]) {
      counts[key] = counts[key]! + 1
      if (counts[key]! > 6 || typeof task.title !== 'string') continue
      row ??= {
        title: task.title
          .replace(/[\p{C}\s]+/gu, ' ')
          .trim()
          .slice(0, 52),
        attributes: [type, state],
      }
      const preview = groups.get(key)
      if (preview) preview.push(row)
      else groups.set(key, [row])
    }
  }
  totalsByList.set(list, { counts: Object.freeze(counts), groups })
}

export function allTaskCounts(list: Element) {
  return totalsByList.get(list)?.counts
}

export function inspectTaskGroup(
  list: Element | undefined,
  counts: InterfaceSnapshot['taskTotals'],
  key: string,
): InterfaceSnapshot['taskPreview'] {
  if (!list?.isConnected || !counts || !Object.hasOwn(counts, key)) return
  const scope = totalsByList.get(list)
  if (!scope || scope.counts !== counts) return
  const rows = scope.groups.get(key)
  const count = counts[key]!
  if (!rows || rows.length !== Math.min(count, 6)) return
  return { key, results: { count, names: rows.map((r) => r.title), attributes: rows.map((r) => [...r.attributes]) } }
}
