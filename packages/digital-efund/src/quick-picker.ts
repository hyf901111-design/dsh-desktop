import { deskLabel } from '../tools/seating.mjs'
import { broadcastId } from '../tools/address.mjs'
import { esc } from './collaboration'
import { focusControl } from './desktop'
import { occupiedFloors, type Identity } from './identity'
import { memberCaption } from './member-picker'
import { portrait } from './portraits'

// The scene owns this picker. It never sends a navigation message to the
// conversation panel (which may have a draft, a preview, or be collapsed).
export function quickPicker(
  trigger: HTMLButtonElement,
  name: (person: Identity) => string,
  choose: (id: string) => void,
  signal: AbortSignal,
  visit: (floor: number) => void,
) {
  const popup = document.createElement('section')
  popup.id = 'quick-picker'
  popup.hidden = true
  popup.setAttribute('role', 'dialog')
  popup.setAttribute('aria-label', '切换对话对象')
  popup.innerHTML = `<div id="quick-area" hidden><span class="clip"></span><select aria-label="切换办公楼层"></select></div><label>
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="8.5" cy="8.5" r="6"/><path d="m13 13 5 5"/></svg>
    <input type="search" role="combobox" aria-label="搜索主智能体" placeholder="搜索姓名或分身" autocomplete="off"
      aria-expanded="true" aria-controls="quick-options" aria-autocomplete="list">
    </label>
    <div id="quick-options" role="listbox" aria-label="主智能体"></div>
    <p role="status" hidden>没有匹配的分身</p>`
  trigger.setAttribute('aria-haspopup', 'dialog')
  trigger.setAttribute('aria-controls', popup.id)
  const search = popup.querySelector('input')!
  const list = popup.querySelector<HTMLElement>('#quick-options')!
  const empty = popup.querySelector('p')!
  document.getElementById('dock')!.append(popup)
  let rows: HTMLElement[] = []
  let cursor: HTMLElement | undefined
  function highlight(next?: HTMLElement) {
    cursor?.removeAttribute('data-active')
    cursor = next
    if (!next) return search.removeAttribute('aria-activedescendant')
    search.setAttribute('aria-activedescendant', next.id)
    next.toggleAttribute('data-active', true)
    next.scrollIntoView({ block: 'nearest' })
  }
  function filter() {
    const query = search.value.trim().normalize('NFKC').toLowerCase()
    rows = Array.from(list.children as HTMLCollectionOf<HTMLElement>).filter((row) => {
      row.hidden = !row.dataset.search!.includes(query)
      return !row.hidden
    })
    empty.hidden = !!rows.length
    highlight((!query && rows.find((row) => row.ariaSelected === 'true')) || rows[0])
  }
  function close() {
    if (popup.hidden) return
    popup.hidden = true
    trigger.setAttribute('aria-expanded', 'false')
    highlight()
    list.replaceChildren()
    rows = []
  }
  function select(row?: HTMLElement) {
    const id = row?.dataset.peer
    if (!id) return
    close()
    choose(id)
  }
  const heading = popup.querySelector<HTMLElement>('#quick-area')!
  const levels = heading.querySelector('select')!
  levels.addEventListener('change', () => {
    const floor = Number(levels.value)
    close()
    visit(floor)
    focusControl(trigger)
  }, { signal })
  function toggle(people: Identity[], current: string | undefined, drafts: Map<string, string>, floor: number, area?: string) {
    if (!popup.hidden) return close()
    const floors = occupiedFloors(people)
    heading.hidden = !area && floors.length < 2
    heading.querySelector('span')!.textContent = area ?? '办公区'
    levels.hidden = floors.length < 2
    levels.replaceChildren(...floors.map(n => new Option('第 ' + n + ' 层', String(n), false, n === floor)))
    search.value = ''
    const self = people.find(p=>p.mine)
    list.innerHTML = (self ? `<button type="button" role="option" tabindex="-1" aria-selected="${current === broadcastId}"
      id="quick-broadcast" data-peer="${broadcastId}" data-search="和大家说 全体 办公室 所有人 我的分身">
      <span class="portrait" aria-hidden="true">${portrait(self)}</span><span class="clip">和大家说</span>
      <small>${drafts.get(broadcastId)?.trim() ? '草稿' : people.length + ' 位'}</small>
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m2 8 4 4 8-8"/></svg></button>` : '') + people.filter(person=>!person.mine).map((person, i) => {
      const label = name(person)
      const seat = person.deskId ? person.floor + 'F · ' + deskLabel(person.deskId) : ''
      const terms = [label, person.owner, seat].join(' ').normalize('NFKC').toLowerCase()
      const note = drafts.get(person.id)?.trim() ? '草稿' : seat || '单聊'
      return `<button type="button" role="option" tabindex="-1" aria-selected="${current === person.id}"
        id="quick-person-${i}" data-peer="${esc(person.id)}" data-search="${esc(terms)}">
        <span class="portrait" aria-hidden="true">${portrait(person)}</span>
        <span class="clip">${memberCaption(label)}</span><small>${note}</small>
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m2 8 4 4 8-8"/></svg>
        </button>`
    }).join('')
    popup.hidden = false
    trigger.setAttribute('aria-expanded', 'true')
    filter()
    focusControl(search)
  }
  search.addEventListener('input', filter, { signal })
  list.addEventListener('mousedown', (e) => e.preventDefault(), { signal })
  list.addEventListener('click', (event) => select((event.target as Element).closest<HTMLElement>('[data-peer]') ?? undefined), { signal })
  popup.addEventListener('keydown', (event) => {
    event.stopPropagation()
    if (event.isComposing || event.keyCode === 229) return
    if (event.target === levels && event.key !== 'Escape') return
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault()
      close()
      focusControl(trigger)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      select(cursor)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (rows.length && cursor) {
        const delta = event.key === 'ArrowDown' ? 1 : -1
        highlight(rows[(rows.indexOf(cursor) + delta + rows.length) % rows.length])
      }
    }
  }, { signal })
  const outside = (event: Event) => {
    const target = event.target as Node
    if (!popup.hidden && !popup.contains(target) && !trigger.contains(target)) close()
  }
  document.addEventListener('pointerdown', outside, { signal, capture: true })
  document.addEventListener('focusin', outside, { signal })
  window.addEventListener('blur', close, { signal })
  signal.addEventListener('abort', () => popup.remove(), { once: true })
  return { toggle, close }
}
