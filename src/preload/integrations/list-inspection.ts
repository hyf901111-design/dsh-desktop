import { exactStatus } from '../command-row-inspection'
import { interfaceFields, type InventoryQuery, type InventoryResult, type CategoryId, type CategoryPreview, type InterfaceAttribute } from '../../shared/command-interface'
import type { IntegrationRow } from './bridge'

// Bind the list projection to the exact header that rendered its counts.
// Replacing the header or cloning its DOM does not transfer this capability.
type Row = Pick<IntegrationRow, 'tab' | 'name' | 'enabled'>
const lists = new WeakMap<Element, () => readonly Row[] | undefined>()

const rememberable = new WeakMap<Element, () => CategoryId[]>()
const pending = new WeakMap<Element, () => void>()
export function registerCategoryList(
  nav: Element,
  read: () => readonly Row[] | undefined,
  perTab?: () => CategoryId[],
) {
  lists.set(nav, read)
  if (perTab) rememberable.set(nav, perTab)
  else rememberable.delete(nav)
}
export function retainedSearchTabs(nav: Element | undefined | null) {
  return nav?.isConnected && lists.get(nav)?.() ? rememberable.get(nav)?.() : undefined
}

// Arm one synchronous, verified click on an attached button. No query
// text leaves the view, and a canceled pointer cannot arm the next click.
export function switchRememberingSearch(button: Element, click: () => boolean) {
  if (!retainedSearchTabs(button.closest('.ig-tabs')) || pending.has(button)) return false
  let received = false
  pending.set(button, () => {
    received = true
  })
  try {
    return click() && received
  } finally {
    pending.delete(button)
  }
}
export function shouldRememberSearch(button: Element) {
  const accept = pending.get(button)
  pending.delete(button)
  accept?.()
  return !!accept
}

export function inspectCategory(
  nav: Element | null | undefined,
  id: CategoryId,
  count: number | undefined,
): CategoryPreview | undefined {
  if (!nav?.isConnected || count === undefined) return
  const rows = lists.get(nav)?.()?.filter((row) => row.tab === id)
  if (!rows || rows.length !== count || rows.some((row) => typeof row.enabled !== 'boolean')) return
  const preview = rows.slice(0, 6)
  const names = preview.map((row) => row.name.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 52))
  const attributes = preview.map((row): InterfaceAttribute[] => [row.enabled ? 'on' : 'off'])
  return { id, results: { count, names, attributes }, enabled: rows.filter((row) => row.enabled).length }
}

// Compare all requested columns in one render, including the current
// category when its search box is non-empty. Do not read descriptions.
export function inspectInventory(nav:Element|undefined|null,
 query:Exclude<InventoryQuery,{kind:'task'}>, count:(key:CategoryId)=>number|undefined
):InventoryResult|undefined{
  if (!nav?.isConnected) return
  const source = lists.get(nav)?.()
  if (!source) return
  // No active search text, IDs, source URLs or descriptions cross this boundary.
  // An unqualified name is only answerable after checking *all* tabs.
  if (query.kind === 'uniqueTool' || query.kind === 'matchingTools') {
    const matchesByTab = []
    let remaining = 5
    if (query.kind === 'matchingTools' && query.enabled !== undefined && typeof query.enabled !== 'boolean') return
    let matches = 0,
      hit: InventoryResult | undefined
    if (!query.name || typeof query.name !== 'string') return
    const key = query.name.trim().normalize('NFKC').toLowerCase()
    if (!key) return
    for (const category of Object.keys(interfaceFields.category) as CategoryId[]) {
      const rows = source.filter((r) => r.tab === category)
      if (rows.length !== count(category) || rows.some((r) => typeof r.enabled !== 'boolean')) return
      if (query.kind === 'matchingTools') {
        const subset = rows.filter(
          (r) =>
            (query.enabled === undefined || r.enabled === query.enabled) &&
            r.name.normalize('NFKC').toLowerCase().includes(key),
        )
        const names = subset.slice(0, remaining).map((r) =>
          r.name
            .replace(/[\p{C}\s]+/gu, ' ')
            .trim()
            .slice(0, 52),
        )
        remaining -= names.length
        matchesByTab.push({ category, count: subset.length, names })
        continue
      }
      const result = exactStatus(
        rows,
        query.name,
        (r) => r.name,
        (r) => [r.enabled ? 'on' : 'off'],
      )
      if (!('matches' in result)) return
      matches += result.matches
      if (result.matches === 1) hit = { ...result, category }
    }
    if (query.kind === 'matchingTools') return { matchesByTab }
    return matches === 1 ? hit : { matches }
  }
  if (query.kind === 'members') {
    const { category, enabled } = query
    if (
      typeof category !== 'string' ||
      !Object.hasOwn(interfaceFields.category, category) ||
      typeof enabled !== 'boolean'
    )
      return
    const rows = source.filter((r) => r.tab === category)
    if (rows.length !== count(category) || rows.some((r) => typeof r.enabled !== 'boolean')) return
    const subset = rows.filter((r) => r.enabled === enabled)
    const names = subset.slice(0, 6).map((r) =>
      r.name
        .replace(/[\p{C}\s]+/gu, ' ')
        .trim()
        .slice(0, 52),
    )
    return { category, enabled, total: subset.length, names }
  }
  const keys = query.kind === 'tool' ? [query.category] : query.kind === 'counts' ? query.categories : undefined
  if (
    !Array.isArray(keys) ||
    keys.length < (query.kind === 'tool' ? 1 : 2) ||
    keys.length > Object.keys(interfaceFields.category).length ||
    new Set(keys).size !== keys.length
  )
    return
  const counts = []
  for (const category of keys) {
    if (typeof category !== 'string' || !Object.hasOwn(interfaceFields.category, category)) return
    const rows = source.filter((r) => r.tab === category)
    if (rows.length !== count(category) || rows.some((r) => typeof r.enabled !== 'boolean')) return
    if (query.kind === 'tool')
      return exactStatus(
        rows,
        query.name,
        (r) => r.name,
        (r) => [r.enabled ? 'on' : 'off'],
      )
    counts.push({ category, total: rows.length, enabled: rows.filter((r) => r.enabled).length })
  }
  return { counts }
}
