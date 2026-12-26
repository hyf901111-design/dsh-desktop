import { desktop } from './desktop'
import { threadFigures } from './portraits'

// The installed client has one visible conversation, in the resident tab.
// The scene owns the task and the roster. Its detached template has the same
// action handlers as the standalone UI. No markup runs in the client shell.
export const controls = 'button,input,textarea'
export type ThreadView = {
  revision: number
  mode: string
  html: string
  floating: boolean
  figures: ReturnType<typeof threadFigures>
  bottom: boolean
  draft: string
  recipient: string
  placeholder: string
  locked: boolean
}
export type ThreadEvent = {
  revision: number
  type: 'click' | 'input' | 'draft' | 'submit'
  index?: number
  value?: string
  checked?: boolean
  focusScene?: boolean
}
export class ClientThread {
  private revision = 0
  private port?: MessagePort
  private mode = ''
  constructor(
    private panel: HTMLElement,
    private input: HTMLTextAreaElement,
    private submit: () => void,
  ) {
    panel.remove()
  }
  get active() {
    return !!this.mode
  }
  connect(port: MessagePort) {
    this.port = port
    this.draw(false)
  }
  focus() {
    this.port?.postMessage({ kind: 'focus' })
  }
  close() {
    this.mode = ''
    this.draw(false)
  }
  draw(bottom = false) {
    if (!this.port) return
    this.mode = this.panel.hidden ? '' : this.panel.dataset.view || ''
    // Serialize only the current display values. Credentials from the
    // standalone login dialog are never part of this detached subtree.
    for (const field of this.panel.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input,textarea')) {
      if (field instanceof HTMLTextAreaElement) field.defaultValue = field.value
      else if (field.type === 'checkbox') field.defaultChecked = field.checked
      else field.defaultValue = field.value
    }
    const value: ThreadView = {
      revision: ++this.revision,
      mode: this.mode,
      html: this.panel.innerHTML,
      floating: !!this.mode && this.panel.hasAttribute('data-floating'),
      figures: threadFigures(this.panel),
      bottom,
      recipient: this.panel.dataset.recipient ?? '',
      draft: this.mode === 'chat' ? this.input.value : '',
      placeholder: this.input.placeholder,
      locked: this.panel.querySelector('button:disabled') !== null,
    }
    this.port.postMessage({ kind: 'thread', value })
  }
  draft() {
    if (this.mode === 'chat')
      this.port?.postMessage({ kind: 'draft', revision: this.revision, value: this.input.value })
  }
  receive(data: ThreadEvent) {
    if (!this.mode || data.revision !== this.revision) return
    if (data.type === 'draft' || data.type === 'submit') {
      if (this.mode !== 'chat' || typeof data.value !== 'string' || data.value.length > this.input.maxLength) return
      this.input.value = data.value
      this.input.dispatchEvent(new Event('input', { bubbles: true }))
      if (data.type === 'submit') this.submit()
      return
    }
    if (!Number.isSafeInteger(data.index)) return
    const el = this.panel.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLTextAreaElement>(controls)[
      data.index!
    ]
    if (!el || el.disabled) return
    if (data.type === 'click' && el instanceof HTMLButtonElement) el.click()
    else if (data.type === 'input' && (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement)) {
      if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = !!data.checked
      else if (typeof data.value === 'string') el.value = data.value.slice(0, el.maxLength > 0 ? el.maxLength : 180)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }
  }
}
export function clientThread(panel: HTMLElement, input: HTMLTextAreaElement, submit: () => void) {
  return desktop ? new ClientThread(panel, input, submit) : undefined
}
