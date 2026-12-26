import { esc } from './collaboration'
import { memberName, type Identity } from './identity'
import { portrait } from './portraits'

// Keep the distinguishing suffix readable even when a long name is elided.
export function memberCaption(name: string) {
  const suffix = name.match(/（(?:同名 \d+|我)）$/u)?.[0]
  return suffix ? '<span class="member-caption"><span class="clip">' +
    esc(name.slice(0, -suffix.length)) + '</span><span>' + esc(suffix) + '</span></span>' : esc(name)
}

// Both the detached thread and its visible conversation receive the same
// input event. Keep checkmarks and totals local without replacing the list.
export function memberPicker(people: Identity[], picked: Set<string>) {
  const options = people
    .map((a) => {
      const owner = a.mine ? '我' : ''
      const label = memberName(a, people)
      return `<label class="member" title="${esc(label)}" data-owner="${esc(a.owner)}"><span class="portrait">${portrait(a)}</span><strong class="clip">${memberCaption(label)}</strong><span class="muted clip">${esc(owner)}</span><input type="checkbox" aria-label="${esc(label)}" data-candidate="${esc(a.id)}" ${picked.has(a.id) ? 'checked' : ''}></label>`
    })
    .join('')
  return `<input id="search" type="search" class="question" placeholder="搜索成员" aria-label="搜索协作成员">
 <div class="roster" role="group" aria-label="协作成员">${options}<p class="muted" data-empty hidden>没有匹配的成员</p></div>
 <footer><button type="button" class="action" data-act="cancel-pick">取消</button><button type="button" class="primary" data-act="use-pick"></button></footer>`
}
export function filterMembers(panel: HTMLElement, query: string) {
  let count = 0
  const key = query.trim().toLowerCase()
  for (const row of panel.querySelectorAll<HTMLElement>('.roster .member')) {
    row.hidden = !(row.textContent + ' ' + (row.dataset.owner ?? '')).toLowerCase().includes(key)
    if (!row.hidden) count++
  }
  const empty = panel.querySelector<HTMLElement>('[data-empty]')
  if (empty) {
    empty.parentElement!.scrollTop = 0
    empty.hidden = !!count
    showSelection(panel)
  }
}
export function showSelection(panel: HTMLElement) {
  const apply = panel.querySelector<HTMLButtonElement>('[data-act=use-pick]')
  if (!apply) return
  const inputs = panel.querySelectorAll<HTMLInputElement>('[data-candidate]')
  const count = Array.from(inputs).filter((i) => i.checked).length
  const toggle = panel.querySelector<HTMLButtonElement>('[data-act=toggle-pick]')!
  const visible = Array.from(inputs).filter(field => !field.closest('[hidden].member'))
  const selected = visible.every(field => field.checked)
  toggle.disabled = !visible.length
  toggle.textContent = visible.length < inputs.length
    ? selected && visible.length ? '清除匹配' : '全选匹配'
    : selected ? '清空选择' : '全选'
  panel.querySelector('[data-picked]')!.textContent = '已选 ' + count + ' / ' + inputs.length
  apply.textContent = count >= 2 ? '确认选择' : '至少选 2 位'
  apply.disabled = count < 2
}
