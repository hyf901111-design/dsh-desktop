import type { InterfaceSnapshot, RowHint } from '../shared/command-interface'

// Dynamic rows are point-only. They never join the click catalog, the
// voice pointer history, or an IPC response containing a DOM handle.
export const rowHints = { resume: '继续任务', pause: '暂停任务', on: '启用', off: '停用' } as const
type Observed = Pick<InterfaceSnapshot, 'surface' | 'busy' | 'groups'> & { root?: HTMLElement }
export function recordControl(doc: Document, view: Observed, hint: RowHint) {
  if (!view.root || !view.root.isConnected || view.busy || doc.querySelector('.VOzbGW_overlay,dialog[open]')) return
  const { index, operation } = hint
  const rows = view.groups?.results
  if (
    !Number.isSafeInteger(index) ||
    index < 0 ||
    !rows ||
    rows.names.length !== rows.count ||
    rows.count > 6 ||
    !rows.attributes ||
    !rows.names[index] ||
    !Object.hasOwn(rowHints, operation)
  )
    return
  const attrs = rows.attributes[index]
  const task = view.surface === 'scheduled'
  const expected =
    operation === 'resume' ? 'paused' : operation === 'pause' ? 'enabled' : operation === 'on' ? 'off' : 'on'
  if (
    !attrs?.includes(expected) ||
    (!task && view.surface !== 'integrations') ||
    task !== (operation === 'resume' || operation === 'pause')
  )
    return
  const list = view.root.querySelectorAll<HTMLElement>(task ? '.st-list .st-row[data-state]' : '.ig-list .ig-row')
  const row = list[index]
  if (!row || list.length !== rows.count) return
  const controls = row.querySelectorAll<HTMLButtonElement>(
    task ? ':scope > button.st-quick-toggle' : 'button.ig-toggle[data-mutation]',
  )
  const node = controls[0]
  if (!node || controls.length !== 1 || node.disabled || node.closest('[aria-disabled=true],[hidden],[inert]')) return
  const label = row.querySelector(task ? '.st-task-title strong' : '.ig-row-main strong')
  const name = label?.textContent?.trim().replace(/\s+/gu, ' ')
  if (!name || rows.names[index] !== name || rows.names.filter((n) => n === name).length !== 1) return
  function valid() {
    if (
      !row?.isConnected ||
      !node?.isConnected ||
      !view.root?.contains(row) ||
      !row.contains(node) ||
      node.disabled ||
      label?.textContent?.trim().replace(/\s+/gu, ' ') !== name ||
      doc.querySelector('.VOzbGW_overlay,dialog[open]')
    )
      return false
    return task
      ? row.dataset.state === expected && node.dataset.state === expected
      : node.getAttribute('aria-checked') === String(expected === 'on') &&
          row.querySelector('.ig-row-meta [data-enabled]')?.getAttribute('data-enabled') === String(expected === 'on')
  }
  if (valid()) return { node, label: rowHints[operation] + ' · 由你确认', valid }
}
