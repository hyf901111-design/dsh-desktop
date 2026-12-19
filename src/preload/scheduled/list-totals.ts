// The current task page already owns the unfiltered collection. Publish
// only counts, never identifiers, prompts, dates or hidden row titles.
// Bind to the mounted list, not the window or account, so a replacement
// list cannot inherit a previous session's data.
const totalsByList = new WeakMap<Element, Readonly<Record<string, number>>>()

export function observeTaskCounts(list: Element, tasks: ReadonlyArray<{ state: string; component?: unknown }>) {
  const totals: Record<string, number> = { results: tasks.length, global: 0, component: 0 }
  for (const status of ['paused', 'enabled', 'completed']) {
    totals[status] = totals[status + '.global'] = totals[status + '.component'] = 0
  }
  for (const task of tasks) {
    const state = task.state
    if (state !== 'paused' && state !== 'enabled' && state !== 'completed') {
      totalsByList.delete(list)
      return
    }
    const type = task.component ? 'component' : 'global'
    for (const key of [state, type, state + '.' + type]) totals[key] = totals[key]! + 1
  }
  totalsByList.set(list, Object.freeze(totals))
}

export function allTaskCounts(list: Element) {
  return totalsByList.get(list)
}
