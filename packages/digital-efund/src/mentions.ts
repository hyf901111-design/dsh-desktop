import { mentionAt, moveMention } from './chat-behavior'
import { esc } from './collaboration'
import { portrait, type Identity } from './identity'

// Mentions address people in the text. Only the member picker can change
// the audience. Replacing or removing a mention never widens that audience.
export class Mentions {
  private field = document.getElementById('opinion') as HTMLTextAreaElement
  private pop = document.createElement('div')
  private trigger = document.createElement('button')
  private people: Identity[] = []
  private matches: Identity[] = []
  private cursor = 0
  private composing = false
  constructor(signal: AbortSignal) {
    const field = this.field
    const pop = this.pop
    pop.className = 'im-mentions'
    pop.id = 'mentions'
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
    document.getElementById('feedback')!.append(pop)
    document.querySelector('.feedback-tools')!.prepend(at)
    at.addEventListener(
      'click',
      () => {
        if (!pop.hidden) return this.hide()
        if (mentionAt(field.value, field.selectionStart)) {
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
  private hide() {
    this.pop.hidden = true
    this.trigger.setAttribute('aria-expanded', 'false')
    this.field.removeAttribute('aria-activedescendant')
    this.matches = []
    this.pop.replaceChildren()
  }
  private refresh() {
    const f = this.field
    const token = mentionAt(f.value, f.selectionStart)
    if (!token || f.selectionEnd !== f.selectionStart || this.composing || f.readOnly) return this.hide()
    const match = token.query.toLocaleLowerCase()
    this.matches = this.people.filter((p) => (p.name + ' ' + p.owner).toLocaleLowerCase().includes(match))
    if (!this.matches.length) return this.hide()
    this.pop.innerHTML =
      this.matches
        .map(
          (p, i) =>
            '<button type="button" tabindex="-1" role="option" id="mention-' +
            i +
            '" data-id="' +
            esc(p.id) +
            '"><span class="portrait">' +
            portrait(p) +
            '</span><span class="clip">' +
            esc(p.name) +
            '</span><small class="clip">' +
            (p.mine ? '我的' : esc(p.owner)) +
            '</small></button>',
        )
        .join('') + '<small>提及不改变群聊范围</small>'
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
    const duplicate = this.people.some((p) => p.id !== id && p.name === person.name)
    const suffix = duplicate ? '（' + (person.mine ? '我' : person.owner) + '）' : ''
    this.insert('@' + person.name + suffix + ' ')
    this.hide()
  }
  private insert(value: string) {
    const f = this.field
    if (f.readOnly || f.closest('[hidden]')) return
    const token = mentionAt(f.value, f.selectionStart)
    const from = token?.from ?? f.selectionStart
    const space = from > 0 && !/[\s，。！？；：、]/u.test(f.value[from - 1]) ? ' ' : ''
    const text = space + value
    if (f.value.length - (f.selectionEnd - from) + text.length > f.maxLength) return
    f.focus({ preventScroll: true })
    f.setRangeText(text, from, f.selectionEnd, 'end')
    f.dispatchEvent(new Event('input', { bubbles: true }))
  }
}
