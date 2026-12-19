import type { CategoryId, CategoryPreview, InterfaceAttribute } from '../../shared/command-interface'
import type { IntegrationRow } from './bridge'

// Bind the list projection to the exact header that rendered its counts.
// Replacing the header or cloning its DOM does not transfer this capability.
type Row = Pick<IntegrationRow, 'tab' | 'name' | 'enabled'>
const lists = new WeakMap<Element, () => readonly Row[] | undefined>()

export function registerCategoryList(nav: Element, read: () => readonly Row[] | undefined) {
  lists.set(nav, read)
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
