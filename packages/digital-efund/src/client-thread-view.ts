import { bindFigures } from './portraits'
import { focusControl } from './desktop'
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
  const feedback = el('feedback')
  const scrollArea = () => panel.querySelector<HTMLElement>('.messages,.roster') ?? panel
  const button = compose.querySelector('button')!
  button.innerHTML = arrow
  let state: ThreadView | undefined
  function emit(event: Omit<ThreadEvent, 'revision'>) {
    if (state?.mode) port.postMessage({ thread: { ...event, revision: state.revision } })
  }
  let reviewAnchor: HTMLElement | null = null
  meeting.addEventListener('click', e => {
    reviewAnchor = (e.target as Element).closest<HTMLElement>('[data-room=forward]')
  }, { signal, capture: true })
  const position = () => {
    if (!state?.floating) return
    const box = state.mode === 'reviewer' && reviewAnchor?.isConnected ? reviewAnchor.getBoundingClientRect() : null
    const below = !!box && box.top < innerHeight / 2
    chat.toggleAttribute('data-below', below)
    const lift = box ? (below ? box.bottom : innerHeight - box.top) + 6 : innerHeight - feedback.getBoundingClientRect().top + 7
    chat.style.setProperty('--picker-lift', Math.max(8, Math.min(lift, innerHeight - 230)) + 'px')
  }
  const geometry = new ResizeObserver(position)
  geometry.observe(feedback)
  geometry.observe(document.body)
  signal.addEventListener('abort', () => {
    geometry.disconnect()
    meeting.inert = false
    chat.hidden = true
    chat.removeAttribute('data-floating')
    panel.replaceChildren()
  }, { once: true })
  const cancelPicker = () => panel.querySelector<HTMLButtonElement>(
    state?.mode === 'reviewer' ? '[data-act=close]' : '[data-act=cancel-pick]',
  )?.click()
  window.addEventListener('blur', () => {
    if (state?.floating) cancelPicker()
  }, { signal })
  chat.addEventListener('pointerdown', (event) => {
    if (state?.floating && event.target === chat) {
      event.preventDefault()
      cancelPicker()
    }
  }, { signal })
  chat.addEventListener('keydown', (event) => {
    const reviewing = state?.mode === 'reviewer'
    if ((!reviewing && state?.mode !== 'pick') || event.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') {
      event.preventDefault()
      cancelPicker()
      return
    }
    const target = event.target as HTMLElement
    const visible = Array.from(panel.querySelectorAll<HTMLElement>(
      reviewing ? 'button.member:not([hidden]):enabled' : '.member:not([hidden]) input',
    ))
    const current = visible.indexOf(target)
    if (target.id === 'search' || current !== -1) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const next = event.key === 'ArrowUp' ? current - 1 : current + 1
        if (next < 0) panel.querySelector<HTMLInputElement>('#search')?.focus()
        else visible[Math.min(next, visible.length - 1)]?.focus()
      } else if (event.key === 'Enter') {
        event.preventDefault()
        if (!event.repeat) (current >= 0 ? visible[current] : visible.length === 1 ? visible[0] : null)?.click()
      }
    }
  }, { signal })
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
      return !!state?.mode && !state.floating
    },
    update(data: ThreadView) {
      const prev = state
      state = data
      chat.hidden = !data.mode
      chat.toggleAttribute('data-floating', data.floating)
      meeting.hidden = !!data.mode && !data.floating
      meeting.inert = data.floating
      const members = feedback.querySelector<HTMLButtonElement>('[data-room=members]')
      members?.setAttribute('aria-expanded', String(data.floating && data.mode === 'pick'))
      if (data.floating) position()
      if (!data.mode) {
        panel.replaceChildren()
        field.value = ''
        if (prev?.floating && prev.mode === 'pick') focusControl(el('opinion'))
        if (prev?.mode === 'reviewer' && document.hasFocus() && reviewAnchor?.isConnected)
          reviewAnchor.focus({ preventScroll: true })
        return
      }
      const area = scrollArea()
      const top = area.scrollTop
      const pinned = area.scrollHeight - area.clientHeight - top < 43
      const expanded = new Set([...panel.querySelectorAll('details[open]')].map((d) => d.getAttribute('data-ref')))
      const same = prev?.mode === data.mode && prev?.recipient === data.recipient
      panel.dataset.view = data.mode
      panel.setAttribute('role', data.floating ? 'dialog' : 'region')
      panel.setAttribute('aria-label', data.mode === 'reviewer' ? '选择复核人' : data.mode === 'pick' ? '选择协作成员' : data.mode === 'history' ? '全部任务' : '主智能体对话')
      if (!same || prev?.html !== data.html) {
        panel.innerHTML = data.html
        bindFigures(panel, data.figures)
        for (const d of panel.querySelectorAll('details')) if (expanded.has(d.getAttribute('data-ref'))) d.open = true
        const filter = panel.querySelector<HTMLInputElement>('#search')
        if (filter) {
          filterMembers(panel, filter.value)
          if (!same) focusControl(filter)
        }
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
