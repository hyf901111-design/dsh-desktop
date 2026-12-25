import { esc } from './collaboration'
import { memberName, type Identity } from './identity'
import { portrait } from './portraits'

// Both the detached thread and its visible conversation receive the same
// input event. Keep checkmarks and totals local without replacing the list.
export function memberPicker(people: Identity[], picked: Set<string>) {
  const options = people
    .map((a) => {
      const owner = a.mine ? '我的' : ''
      const label = memberName(a, people)
      return `<label class="member"><span class="portrait">${portrait(a)}</span><strong class="clip">${esc(label)}</strong><span class="muted clip">${esc(owner)}</span><input type="checkbox" aria-label="${esc(label)}" data-candidate="${esc(a.id)}" ${picked.has(a.id) ? 'checked' : ''}></label>`
    })
    .join('')
  return `<input id="search" type="search" class="question" placeholder="搜索名称或所属用户" aria-label="搜索协作成员">
 <div class="roster" role="group" aria-label="协作成员">${options}<p class="muted" data-empty hidden>没有匹配的成员</p></div>
 <footer><button type="button" class="action" data-act="cancel-pick">取消</button><button type="button" class="primary" data-act="use-pick"></button></footer>`
}
export function filterMembers(panel: HTMLElement, query: string) {
  let count = 0
  const key = query.trim().toLowerCase()
  for (const row of panel.querySelectorAll<HTMLElement>('.roster .member')) {
    row.hidden = !row.textContent?.toLowerCase().includes(key)
    if (!row.hidden) count++
  }
  const empty = panel.querySelector<HTMLElement>('[data-empty]')
  if (empty) empty.hidden = !!count
}
export function showSelection(panel: HTMLElement) {
  const apply = panel.querySelector<HTMLButtonElement>('[data-act=use-pick]')
  if (!apply) return
  const inputs = panel.querySelectorAll<HTMLInputElement>('[data-candidate]')
  const count = Array.from(inputs).filter((i) => i.checked).length
  panel.querySelector('[data-act=toggle-pick]')!.textContent = count === inputs.length ? '清空选择' : '全选'
  panel.querySelector('[data-picked]')!.textContent = '已选 ' + count + ' / ' + inputs.length
  apply.textContent = count >= 2 ? '确认选择' : '至少选 2 位'
  apply.disabled = count < 2
}
