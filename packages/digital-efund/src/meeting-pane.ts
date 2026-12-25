import { discussion, done, type Feedback, type Task } from './collaboration'
import { actions, tabs, tabFor, transcript, type Reading } from './minutes'
import { FeedbackBox } from './feedback'

const get = (id: string) => document.getElementById(id)!
export type PaneState = {
  job?: Task
  sample: boolean
  connected: boolean
  canPost: boolean
  focused: boolean
  label: string
  speaker?: string
  problem?: string
}
export type PaneRequest =
  | { action: 'close' | 'play' | 'team' | 'end' | 'focus' | 'read' | 'interact' | 'retry'; id?: string }
  | { action: 'post'; change: Feedback }
export type Request = (req: PaneRequest) => Promise<void>

// The meeting overlay and the client's right conversation pane have one
// renderer. Each surface owns its own scroll position and unsent draft.
export class MeetingPane {
  private feed = get('room-feed')
  private footer = get('room-actions')
  private panel = get('meeting')
  private composer: FeedbackBox
  private state?: PaneState
  private reading: Reading = 'discussion'
  private follow = true
  private lastContent = ''
  private lastTab = ''
  private lastFooter = ''
  private lastRead = ''
  private lastSpeaker = ''
  constructor(
    signal: AbortSignal,
    private request: Request,
    private side = false,
  ) {
    this.composer = new FeedbackBox(
      signal,
      (change) => this.request({ action: 'post', change }),
      () => {
        this.follow = true
        this.reading = 'discussion'
        this.render(true)
      },
    )
    this.panel.addEventListener(
      'click',
      (e) => {
        const button = (e.target as HTMLElement).closest('button')
        if (!button) return
        const action = button.dataset.room
        switch (action) {
          case 'discussion':
          case 'tasks':
          case 'result':
            this.follow = false
            this.reading = action
            this.render(true)
            break
          case 'copy':
            void this.copy(button)
            break
          case 'team':
          case 'end':
          case 'play':
          case 'close':
          case 'focus':
          case 'retry':
            void this.request({ action, id: this.state?.job?.id }).catch(() => {})
        }
      },
      { signal },
    )
    for (const event of ['focusin', 'pointerdown', 'wheel'])
      this.panel.addEventListener(
        event,
        () => {
          void this.request({ action: 'interact' }).catch(() => {})
        },
        { signal, passive: true },
      )
  }
  private async copy(button: HTMLButtonElement) {
    const text = this.state?.job?.summary
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      button.textContent = '已复制'
    } catch {
      const report = this.feed.querySelector('.report > div:last-child')
      if (report) {
        const range = document.createRange()
        range.selectNodeContents(report)
        getSelection()?.removeAllRanges()
        getSelection()?.addRange(range)
        button.textContent = '已选中，请复制'
      }
    }
  }
  disconnect() {
    this.state = undefined
    this.composer.clear()
    this.feed.replaceChildren()
    get('room-topic').textContent = ''
    this.lastContent = ''
    this.lastRead = ''
  }
  show(state: PaneState, reset = false) {
    const { job, sample, canPost, connected } = state
    const changed =
      this.state?.job?.id !== job?.id || this.state?.job?.interventions?.length !== job?.interventions?.length
    this.state = state
    if (changed || reset) {
      this.follow = true
      this.reading = this.side ? 'discussion' : tabFor(job)
    }
    this.composer.bind(job, sample, canPost, this.side && connected && !job)
    this.render(reset || changed)
  }
  private render(reset = false) {
    if (!this.state) return
    const { job, connected, sample, problem, focused, label, speaker } = this.state
    const pinned = this.feed.scrollHeight - this.feed.clientHeight - this.feed.scrollTop < 35
    if (
      !this.side &&
      job &&
      this.follow &&
      !this.feed.hidden &&
      (pinned ||
        (this.reading === 'tasks' && this.feed.scrollTop < 4 && !this.feed.querySelector('details[open]'))) &&
      this.reading !== tabFor(job)
    ) {
      this.reading = tabFor(job)
      reset = true
    }
    get('room-type').textContent = sample ? '本地演练 · 不发送消息' : job ? job.parts.length + ' 位主智能体' : ''
    const topic = get('room-topic')
    if (topic.textContent !== (job?.text ?? '')) topic.textContent = job?.text ?? ''
    topic.hidden = !job
    const nav = get('room-tabs')
    nav.hidden = !job || this.feed.hidden
    const rail = job ? tabs(job, this.reading) : ''
    if (this.lastTab !== rail) {
      nav.innerHTML = rail
      this.lastTab = rail
    }
    if (this.side) {
      const toggle = this.panel.querySelector<HTMLButtonElement>('.close')!
      toggle.dataset.room = focused ? 'close' : 'focus'
      toggle.textContent = focused ? '全景' : '看现场'
      toggle.setAttribute('aria-label', focused ? '回到办公室' : '查看会议现场')
    }
    const foot =
      (problem && !connected && !sample ? '<button type="button" data-room="retry">重新连接</button>' : '') +
      (this.side && !job && connected
        ? '<button type="button" data-room="play">本地演练</button>'
        : actions(job, sample, connected)) +
      (job?.summary && (this.reading === 'result' || (this.side && this.reading === 'discussion'))
        ? '<button class="primary" type="button" data-room="copy">复制成果</button>'
        : '')
    if (this.lastFooter !== foot) {
      this.footer.innerHTML = foot
      this.lastFooter = foot
    }
    this.footer.hidden = !foot
    const content = transcript(job, this.reading, connected, this.side)
    if (this.lastContent !== content || reset) {
      const expanded = new Set(
        [...this.feed.querySelectorAll('details[open]')].map((el) => el.getAttribute('data-item')),
      )
      const top = this.feed.scrollTop
      this.lastContent = content
      this.feed.innerHTML = content
      for (const el of this.feed.querySelectorAll('details')) if (expanded.has(el.dataset.item!)) el.open = true
      if (this.side && !job && connected) {
        const message = this.feed.querySelector('.room-empty div')
        if (message) message.textContent = '输入任务，预览分工后召集大家。'
      }
      if (problem && !connected && !sample) {
        const message = this.feed.querySelector('.room-empty div')
        if (message) message.textContent = problem
      }
      this.feed.scrollTop =
        this.reading === 'discussion' && (pinned || reset) ? this.feed.scrollHeight : reset ? 0 : top
      this.lastSpeaker = '*'
    }
    this.indicate(label, speaker)
    if (
      job &&
      !sample &&
      done(job) &&
      (this.reading === 'result' || (this.side && this.reading === 'discussion' && pinned))
    ) {
      const id = job.id + '#' + (job.interventions?.length ?? 0)
      if (this.lastRead !== id) {
        this.lastRead = id
        void this.request({ action: 'read', id: job.id }).catch(() => {})
      }
    }
  }
  indicate(label: string, speaker?: string) {
    const current = this.state
    if (!current) return
    current.label = label
    current.speaker = speaker
    const status = get('room-state')
    if (status.textContent !== label) status.textContent = label
    status.hidden = !label
    if ((speaker ?? '') === this.lastSpeaker) return
    this.lastSpeaker = speaker ?? ''
    const speech = current.job && speaker && discussion(current.job).find((p) => p.agent.id === speaker)?.id
    for (const el of this.feed.querySelectorAll<HTMLElement>('.speech'))
      el.toggleAttribute('data-talking', !!speech && el.dataset.response === speech && this.reading === 'discussion')
  }
}
