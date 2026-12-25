import { arrow, resizeDraft } from './compose'
import { filterMembers, showSelection } from './member-picker'
import { controls, type ThreadEvent, type ThreadView } from './client-thread'
const el = (id: string) => document.getElementById(id)!
export function installThread(port: MessagePort, signal: AbortSignal) {
  const chat = el('thread'),
    panel = el('panel'),
    compose = el('direct'),
    field = el('direct-text') as HTMLTextAreaElement
  const meeting = el('meeting')
  const scrollArea = () => panel.querySelector<HTMLElement>('.messages,.roster') ?? panel
  const button = compose.querySelector('button')!
  button.innerHTML = arrow
  let state: ThreadView | undefined
  function emit(event: Omit<ThreadEvent, 'revision'>) {
    if (state?.mode) port.postMessage({ thread: { ...event, revision: state.revision } })
  }
  const index = (target: Element) => Array.from(panel.querySelectorAll(controls)).indexOf(target)
  panel.addEventListener(
    'click',
    (e) => {
      const target = (e.target as Element).closest('button')
      if (!target || target.disabled) return
      if (target.dataset.copy) {
        const report = target.closest('article')?.querySelector<HTMLElement>(':scope > .answer')
        if (report) {
          const range = document.createRange()
          range.selectNodeContents(report)
          getSelection()?.removeAllRanges()
          getSelection()?.addRange(range)
          target.textContent = '已选中，请复制'
        }
        return
      }
      emit({
        type: 'click',
        index: index(target),
        focusScene: !!target.dataset.peer || target.dataset.act === 'reply',
      })
    },
    { signal },
  )
  panel.addEventListener(
    'input',
    (e) => {
      const t = e.target as HTMLInputElement
      if (t.id === 'search') filterMembers(panel, t.value)
      if (t.hasAttribute('data-candidate')) showSelection(panel)
      emit({ type: 'input', index: index(t), value: t.value, checked: t.checked })
    },
    { signal },
  )
  const size = () => {
    resizeDraft(field)
    button.disabled = field.disabled || !field.value.trim()
  }
  field.addEventListener(
    'input',
    () => {
      size()
      emit({ type: 'draft', value: field.value })
    },
    { signal },
  )
  const send = () => {
    if (field.value.trim() && !field.disabled) emit({ type: 'submit', value: field.value })
  }
  field.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter' && !e.isComposing && !e.shiftKey && e.keyCode !== 229) {
        e.preventDefault()
        send()
      }
    },
    { signal },
  )
  button.addEventListener(
    'click',
    (e) => {
      e.preventDefault()
      send()
    },
    { signal },
  )
  return {
    get active() {
      return !!state?.mode
    },
    update(data: ThreadView) {
      const prev = state
      state = data
      chat.hidden = !data.mode
      meeting.hidden = !!data.mode
      if (!data.mode) {
        panel.replaceChildren()
        field.value = ''
        return
      }
      const area = scrollArea()
      const top = area.scrollTop
      const pinned = area.scrollHeight - area.clientHeight - top < 43
      const expanded = new Set([...panel.querySelectorAll('details[open]')].map((d) => d.getAttribute('data-ref')))
      const same = prev?.mode === data.mode && prev?.recipient === data.recipient
      panel.dataset.view = data.mode
      if (!same || prev?.html !== data.html) {
        panel.innerHTML = data.html
        for (const d of panel.querySelectorAll('details')) if (expanded.has(d.getAttribute('data-ref'))) d.open = true
        const filter = panel.querySelector<HTMLInputElement>('#search')
        if (filter) filterMembers(panel, filter.value)
      }
      if (field.value !== data.draft) field.value = data.draft
      field.placeholder = data.placeholder
      field.disabled = data.locked
      compose.hidden = data.mode !== 'chat'
      if (!compose.hidden) {
        el('direct-target').textContent = '发给' + data.recipient
        button.title = button.ariaLabel = !!panel.querySelector('[data-act=list]') ? '预览任务' : '预览消息'
        size()
      }
      const scroller = scrollArea()
      scroller.scrollTop =
        data.bottom || ((data.mode === 'chat' || data.mode === 'peer') && pinned)
          ? scroller.scrollHeight
          : same
            ? top
            : 0
    },
    setDraft(revision: number, value: string) {
      if (state?.revision === revision && value !== field.value && document.activeElement !== field) {
        field.value = value
        size()
      }
    },
  }
}
