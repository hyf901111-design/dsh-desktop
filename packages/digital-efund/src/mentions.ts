import { mentionAt, moveMention } from './chat-behavior'
import { esc } from './collaboration'
import { memberName, type Identity } from './identity'
import { memberCaption } from './member-picker'
import { portrait } from './portraits'

// Chinese sentences often run straight into @. Keep the shared token rules
// for normal boundaries and email addresses, and preserve the caret offsets.
function officeMention(field: HTMLTextAreaElement) {
  const caret = field.selectionStart
  const prefix = field.value.slice(0, caret).replaceAll('＠', '@')
  const at = prefix.lastIndexOf('@')
  if (at < 0) return
  const start = /\p{Script=Han}$/u.test(prefix.slice(0, at)) ? at : 0
  const token = mentionAt(prefix.slice(start), caret - start)
  return token && { ...token, from: start + token.from, to: caret }
}

// The picker inserts a visible address. The main process resolves it again
// against its own authenticated roster before any message is sent.
export class Mentions {
  private field = document.getElementById('opinion') as HTMLTextAreaElement
  private pop = document.createElement('div')
  private trigger = document.createElement('button')
  private people: Identity[] = []
  private matches: Identity[] = []
  private cursor = 0
  private composing = false
  constructor(signal: AbortSignal, scene = false) {
    if (scene) this.field = document.getElementById('message') as HTMLTextAreaElement
    const field = this.field
    const pop = this.pop
    pop.className = 'im-mentions'
    pop.id = scene ? 'quick-mentions' : 'mentions'
    pop.setAttribute('role', 'listbox')
    pop.setAttribute('aria-label', '提及群成员')
    pop.hidden = true
    field.setAttribute('aria-controls', pop.id)
    field.setAttribute('aria-autocomplete', 'list')
    const at = this.trigger
    at.type = 'button'
    at.title = '提及群成员'
    at.setAttribute('aria-label', at.title)
    at.setAttribute('aria-expanded', 'false')
    at.textContent = '@'
    document.getElementById(scene ? 'dock' : 'feedback')!.append(pop)
    if (scene) {
      at.id = 'quick-at'
      document.getElementById('send')!.before(at)
    } else document.querySelector('.feedback-tools')!.prepend(at)
    at.addEventListener(
      'click',
      () => {
        if (!pop.hidden) return this.hide()
        if (officeMention(field)) {
          field.focus()
          this.refresh()
        } else this.insert('@')
      },
      { signal },
    )
    pop.addEventListener('pointerdown', (e) => e.preventDefault(), { signal })
    pop.addEventListener(
      'click',
      (e) => {
        const button = (e.target as HTMLElement).closest('button')
        if (button) this.select(button.dataset.id)
      },
      { signal },
    )
    const outside = (event: Event) => {
      if (event.target !== field && event.target !== at && !pop.contains(event.target as Node)) this.hide()
    }
    document.addEventListener('pointerdown', outside, { signal })
    document.addEventListener('focusin', outside, { signal })
    window.addEventListener('blur', () => this.hide(), { signal })
    field.addEventListener(
      'compositionstart',
      () => {
        this.composing = true
        this.hide()
      },
      { signal },
    )
    field.addEventListener(
      'compositionend',
      () => {
        this.composing = false
        this.refresh()
      },
      { signal },
    )
    field.addEventListener('input', () => this.refresh(), { signal })
    field.addEventListener('click', () => this.refresh(), { signal })
    field.addEventListener(
      'keydown',
      (e) => {
        if (pop.hidden || e.isComposing || this.composing || e.keyCode === 229) return
        if (e.key === 'Escape') this.hide()
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          this.cursor = moveMention(this.cursor, this.matches.length, e.key)
          this.indicate()
        } else if (e.key === 'Enter' && !e.shiftKey) {
          if (!e.repeat) this.select(this.matches[this.cursor]?.id)
        } else {
          if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Tab'].includes(e.key)) this.hide()
          return
        }
        e.preventDefault()
        e.stopImmediatePropagation()
      },
      { capture: true, signal },
    )
  }
  bind(people: Identity[]) {
    if (people.length !== this.people.length || people.some((p, i) => p.id !== this.people[i]?.id)) this.hide()
    this.people = people
    this.trigger.hidden = people.length < 1
    if (!people.length) this.hide()
  }
  hide() {
    this.pop.hidden = true
    this.trigger.setAttribute('aria-expanded', 'false')
    this.field.removeAttribute('aria-activedescendant')
    this.matches = []
    this.pop.replaceChildren()
  }
  private refresh() {
    const f = this.field
    const token = officeMention(f)
    if (!token || f.selectionEnd !== f.selectionStart || this.composing || f.readOnly) return this.hide()
    const match = token.query.toLocaleLowerCase()
    this.matches = this.people.filter((p) => (p.name + ' ' + p.owner + (p.mine ? ' 自己 我 我的分身' : '')).toLocaleLowerCase().includes(match))
    if (!this.matches.length) return this.hide()
    this.pop.innerHTML =
      '<small>选择回应的分身</small>' + this.matches
        .map(
          (p, i) =>
            '<button type="button" tabindex="-1" role="option" id="mention-' +
            i +
            '" data-id="' +
            esc(p.id) +
            '"><span class="portrait">' +
            portrait(p) +
            '</span><span class="clip">' +
            memberCaption(memberName(p, this.people)) +
            '</span><small class="clip">' +
            (p.mine ? '自主发言或工作' : '') +
            '</small></button>',
        )
        .join('')
    this.cursor = 0
    this.pop.hidden = false
    this.trigger.setAttribute('aria-expanded', 'true')
    this.indicate()
  }
  private indicate() {
    const options = this.pop.querySelectorAll('button')
    options.forEach((button, index) => button.setAttribute('aria-selected', String(index === this.cursor)))
    const selected = options[this.cursor]
    if (selected) {
      this.field.setAttribute('aria-activedescendant', selected.id)
      selected.scrollIntoView({ block: 'nearest' })
    }
  }
  select(id?: string) {
    const person = this.people.find((p) => p.id === id)
    if (!person || this.field.readOnly) return
    this.insert('@' + memberName(person, this.people) + ' ')
    this.hide()
  }
  private insert(value: string) {
    const f = this.field
    if (f.readOnly || f.closest('[hidden]')) return
    const token = officeMention(f)
    const from = token?.from ?? f.selectionStart
    const space = from > 0 && !/[\s，。！？；：、]/u.test(f.value[from - 1]) ? ' ' : ''
    const text = space + value
    if (f.value.length - (f.selectionEnd - from) + text.length > f.maxLength) return
    f.focus({ preventScroll: true })
    f.setRangeText(text, from, f.selectionEnd, 'end')
    f.dispatchEvent(new Event('input', { bubbles: true }))
  }
}
