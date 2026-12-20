import type { NameProjection, InterfaceAttribute } from '../shared/command-interface'

// Both ordinary search and the bounded voice probe go through the owning
// renderer. Never copy descriptions or task instructions to the voice
// controller. The comparison only reports whether the two filters agree.
type Reader = (term: string, query: string, describe?: boolean) => NameProjection | undefined
const readers = new WeakMap<Element, Reader>()
export function bindNames(anchor: Element, read: Reader) {
  readers.set(anchor, read)
}
export function projectNames(
  anchor: Element | undefined | null,
  term: string,
  query: string,
  currentCount: number | undefined,
  describe?: boolean,
) {
  if (!anchor?.isConnected || currentCount === undefined) return
  const proof = readers.get(anchor)?.(term, query, describe)
  if (!proof || proof.total !== currentCount) return
  return proof
}

export function inspectNames<T>(
  rows: readonly T[],
  term: string,
  query: string,
  title: (item: T) => string,
  search: (item: T, query: string) => boolean,
  describe?: (item:T) => InterfaceAttribute[] | undefined,
): NameProjection {
  const key = term.toLowerCase()
  const names: string[] = []
  let count = 0,
    total = 0
  // Appending another filter must never clobber an existing user search.
  let equivalent = !query
  // A full name can single out a row outside the current text search.
  // Keep the same category and facets. No off-list label, ID or action
  // handle leaves the owner, and duplicates never provide attributes.
  let matches = 0,
    visible = false,
    attributes: InterfaceAttribute[] | undefined
  for (const row of rows) {
    const present = !query || search(row, query)
    if (!describe && !present) continue
    const label = title(row)
    if (describe && label.trim().toLowerCase() === key) {
      matches++
      visible = present
      attributes = matches === 1 ? describe(row) : undefined
    }
    if (!present) continue
    total++
    const hit = label.toLowerCase().includes(key)
    if (equivalent && search(row, term) !== hit) equivalent = false
    if (!hit) continue
    count++
    if (names.length < 5)
      names.push(
        label
          .replace(/[\p{C}\s]+/gu, ' ')
          .trim()
          .slice(0, 64),
      )
  }
  return {
    total,
    count,
    names,
    equivalent,
    hasQuery: !!query,
    ...(describe && {
      exact: { count: matches, visible: matches === 1 && visible, ...(attributes && { attributes }) },
    }),
  }
}
