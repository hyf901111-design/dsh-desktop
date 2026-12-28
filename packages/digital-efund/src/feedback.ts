import { mentions } from '../tools/address.mjs'
import type { Identity } from './identity'
import { arrow, resizeDraft } from './compose'
import { esc, type Feedback, type Task } from './collaboration'
import { portrait } from './portraits'
import { memberCaption } from './member-picker'

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export type MeetingDraft = Omit<Feedback, 'request'>
// A draft belongs to one meeting. Updates to its transcript never replace
// an input element, reset a selection or interrupt an IME composition.
export class FeedbackBox {
  private form = get<HTMLFormElement>('feedback')
  private input = get<HTMLTextAreaElement>('opinion')
  private edit = get<HTMLButtonElement>('adjust')
  private submit = get<HTMLButtonElement>('speak')
  private list = get('assignments')
  private job?: Task
  private busy = false
  private revision = -1
  private pending?: Feedback
  private sample = false
  private create = false
  private composing = false
  private changed = 0
  private audience: Identity[] = []
  constructor(
    signal: AbortSignal,
    private send: (change: Feedback) => Promise<void>,
    private reset: () => void,
    private shareDraft?: (value: string) => void,
    private shareNote?: (note: MeetingDraft) => void,
  ) {
    if (shareDraft) {
      this.form.classList.add('composer')
      this.submit.classList.add('send')
      this.submit.innerHTML = arrow
      this.form.append(this.submit)
    }
    // The client intentionally blocks native form navigation in both frames.
    this.submit.addEventListener(
      'click',
      (event) => {
        event.preventDefault()
        void this.post()
      },
      { signal },
    )
    this.edit.addEventListener('click', () => this.expand(this.list.hidden), { signal })
    this.input.addEventListener('compositionstart', () => (this.composing = true), { signal })
    this.input.addEventListener('compositionend', () => (this.composing = false), { signal })
    this.input.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Enter' || e.shiftKey || e.isComposing || this.composing || e.keyCode === 229 || e.repeat)
          return
        e.preventDefault()
        void this.post()
      },
      { signal },
    )
    this.form.addEventListener(
      'input',
      () => {
        this.dirty(true)
      },
      { signal },
    )
    this.list.addEventListener(
      'input',
      (e) => {
        const input = e.target as HTMLTextAreaElement
        if (input.matches('[data-assignment-search]')) return this.filterAssignments(input.value)
        if (!input.matches('textarea')) return
        this.resize(input)
        this.dirty(true)
      },
      { signal },
    )
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && !e.isComposing && !this.list.hidden) {
          e.preventDefault()
          this.expand(false)
          this.edit.focus()
        }
      },
      { signal },
    )
  }
  private resize(input: HTMLTextAreaElement) {
    resizeDraft(input, this.shareDraft && input === this.input ? 104 : 116)
  }
  private problem(text = '') {
    const el = get('feedback-error')
    el.hidden = !text
    el.textContent = text
  }
  private assignments() {
    return [...this.list.querySelectorAll('textarea')]
  }
  private fields() {
    return this.assignments().flatMap((input, i) => {
      const current = this.job?.parts[i]
      const brief = input.value.trim()
      const different = current && brief !== current.brief
      input.closest('label')?.toggleAttribute('data-changed', !!different)
      return different ? [{ agent: current.agent.id, brief }] : []
    })
  }
  private filterAssignments(query: string) {
    const term = query.trim().normalize('NFKC').toLowerCase()
    let count = 0
    for (const label of this.list.querySelectorAll<HTMLElement>('.allocation')) {
      label.hidden = !label.querySelector('strong')!.textContent?.normalize('NFKC').toLowerCase().includes(term)
      if (!label.hidden) {
        count++
        this.resize(label.querySelector('textarea')!)
      }
    }
    const empty = this.list.querySelector<HTMLElement>('[data-no-match]')
    if (empty) empty.hidden = count !== 0
    this.list.scrollTop = 0
  }
  private buildAssignments() {
    if (this.job && !this.list.childElementCount) {
      const tools = this.shareDraft ? `<div class="assignment-tools">
        <div><strong>调整分工</strong><small>发送后生效</small></div>
        ${this.job.parts.length > 5 ? '<input type="search" class="question" data-assignment-search aria-label="搜索分工成员" placeholder="搜索成员" autocomplete="off">' : ''}
      </div><p data-no-match hidden class="muted">没有匹配的成员</p>` : ''
      this.list.innerHTML = tools + this.job.parts
        .map(
          ({ agent, brief }) => `<label class="allocation">
        <span class="caption"><i class="portrait">${portrait(agent)}</i><strong class="clip" title="${esc(agent.name)}">${memberCaption(agent.name)}</strong><span class="clip">${agent.mine ? '我的' : ''}</span></span>
        <textarea maxlength="240" rows="2" aria-label="${esc(agent.name)}的分工">${esc(brief)}</textarea></label>`,
        )
        .join('')
    }
  }
  private expand(editing: boolean) {
    if (editing) this.buildAssignments()
    this.list.hidden = !editing
    // The installed scene reuses only the meeting editor. Its transcript
    // lives in the client's separate, read-only conversation tab.
    const feed = document.getElementById('room-feed')
    const pinned = feed && feed.scrollHeight - feed.clientHeight - feed.scrollTop < 34
    if (feed) {
      feed.hidden = editing && !this.shareDraft
      get('room-tabs').hidden = !!this.shareDraft || editing || !this.job
      get('meeting').toggleAttribute('data-editing', editing)
    }
    this.edit.setAttribute('aria-expanded', String(editing))
    if (editing) {
      const search = this.list.querySelector<HTMLInputElement>('[data-assignment-search]')
      if (search) search.value = ''
      this.filterAssignments('')
    }
    if (this.shareDraft && feed && pinned) feed.scrollTop = feed.scrollHeight
    this.buttons()
  }
  private buttons() {
    const n = this.changed
    this.edit.textContent = (this.list.hidden ? '调整分工' : this.shareDraft || this.shareNote ? '收起分工' : '返回讨论') + (n ? ' · ' + n : '')
    const label = this.busy ? '处理中' : this.create ? '预览任务' : n ? '调整并发言' : '发言'
    if (this.shareDraft) {
      this.submit.title = label
      this.submit.setAttribute('aria-label', label)
    } else this.submit.textContent = label
    this.submit.disabled = this.busy || (!n && !this.input.value.trim())
    this.edit.disabled = this.busy
    this.input.readOnly = this.busy
  }
  private dirty(edited = false) {
    this.pending = undefined
    this.problem()
    const edits = this.fields()
    this.changed = edits.length
    this.resize(this.input)
    this.buttons()
    this.address()
    if (!edited) return
    if (this.create) this.shareDraft?.(this.input.value)
    else if (this.job && !this.sample && !this.form.hidden)
      this.shareNote?.({ id: this.job.id, revision: this.revision, text: this.input.value, edits })
  }
  retryDraft() {
    if (this.form.hidden || this.busy || this.create || this.composing) return
    // Never resubmit a message whose delivery may be uncertain. Let the
    // user review the recipients and keep any existing edits intact.
    this.input.focus()
    if (this.input.value || this.changed) return
    this.input.value = '请按原任务和分工继续讨论。'
    this.dirty(true)
    this.input.select()
  }
  fillDraft(value: string) {
    if (!this.create || this.composing || this.input.value === value) return
    this.input.value = value
    this.dirty()
  }
  dismiss() {
    this.composing = false
    if (!this.list.hidden) this.expand(false)
  }
  disconnect() {
    this.job = undefined
    this.create = this.composing = false
    this.clear()
  }
  clear() {
    this.input.value = ''
    this.input.style.removeProperty('height')
    this.list.replaceChildren()
    this.changed = 0
    this.pending = undefined
    this.problem()
    this.expand(false)
  }
  bind(
    job: Task | undefined,
    sample: boolean,
    allowed: boolean,
    create: boolean,
    people: Identity[] = [],
    note?: MeetingDraft,
  ) {
    const revision = job?.interventions?.length ?? 0
    const switched = this.job?.id !== job?.id || this.sample !== sample || this.create !== create
    this.job = job
    this.sample = sample
    this.create = create
    this.form.hidden = !create && (!allowed || !job || !!job.stopped)
    if (switched || this.form.hidden) this.clear()
    else if (revision !== this.revision) {
      const own = this.pending && job?.interventions?.some((v) => v.id === this.pending!.request)
      const outdated = !own && (this.changed || this.input.value.trim())
      const text = outdated ? this.input.value : ''
      this.clear()
      if (outdated) {
        this.input.value = text
        this.dirty()
        this.problem('已收到新的发言，请重新核对分工。')
      }
    }
    this.revision = revision
    if (switched && job && !sample && !this.form.hidden && note?.id === job.id && note.revision === revision) {
      this.input.value = note.text
      if (note.edits.length) {
        this.buildAssignments()
        const edits = new Map(note.edits.map((e) => [e.agent, e.brief]))
        this.assignments().forEach((field, index) => {
          const value = edits.get(job.parts[index].agent.id)
          if (value !== undefined) field.value = value
        })
      }
      this.dirty()
    }
    this.edit.hidden = create
    this.audience = people
    this.input.placeholder = create
      ? '以分身发言，@ 指定谁回答…'
      : job?.summary
        ? '继续讨论或调整成果…'
        : '提意见或补充需求…'
    this.input.setAttribute('aria-label', create ? '新协作任务' : '会议发言')
    this.input.maxLength = create ? 7600 : 1200
    get('audience').textContent = create
      ? ''
      : sample
        ? this.shareDraft
          ? '仅本地可见'
          : '本地演练 · 不对外发送'
        : job
          ? '发给 ' + job.parts.length + ' 位，所属用户可见'
          : ''
    this.address()
    this.buttons()
  }
  private address() {
    if ((!this.shareDraft && !this.shareNote) || !this.audience.length || this.form.hidden) return
    const {ids,error} = mentions(this.input.value,this.audience)
    get('audience').textContent = error ? '请选成员' : ids.some(id=>this.audience.some(p=>p.mine && p.id===id))
      ? '私下委派 · 静音' : ids.length ? '请 '+ids.length+' 位回应' : this.create ? '' : '发给 '+this.audience.length+' 位参会者'
  }
  private async post() {
    if (this.form.hidden || this.busy || this.composing || this.submit.disabled) return
    const edits = this.fields()
    const text = this.input.value.trim()
    const job = this.job
    if (!this.create && !job) return
    if (!text && !edits.length) return
    if (edits.some((e) => !e.brief)) {
      if (this.list.hidden) this.expand(true)
      const search = this.list.querySelector<HTMLInputElement>('[data-assignment-search]')
      if (search) {
        search.value = ''
        this.filterAssignments('')
      }
      this.problem('分工内容不能为空。')
      this.assignments()
        .find((input) => !input.value.trim())
        ?.focus()
      return
    }
    const change = (this.pending ??= {
      id: job?.id ?? '',
      text,
      edits,
      revision: this.revision,
      request: crypto.randomUUID(),
    })
    this.busy = true
    this.buttons()
    this.problem()
    const fields = this.assignments()
    fields.forEach((input) => (input.readOnly = true))
    try {
      await this.send(change)
      // A preview is reversible. Only a posted meeting reply consumes text.
      if (change.id && this.job?.id === change.id) {
        this.clear()
        this.reset()
      }
    } catch (error) {
      if (this.pending === change) this.problem(error instanceof Error ? error.message : '发言失败，请重试。')
    } finally {
      this.busy = false
      fields.forEach((input) => (input.readOnly = false))
      this.buttons()
    }
  }
}
