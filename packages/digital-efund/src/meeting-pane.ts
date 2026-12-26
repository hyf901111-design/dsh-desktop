import { Mentions } from './mentions'
import type { Identity } from './identity'
import { portrait } from './portraits'
import { chatTurn, control, discussion, done, noDiscussion, type MeetingControl, type Feedback, type Task } from './collaboration'
import { actions, tabs, tabFor, transcript, type Reading } from './minutes'
import { FeedbackBox, type MeetingDraft } from './feedback'

import { placeName, toVenue, venueNames, type VacantVenue } from './venue-switch'

const groupName = () => {
  const root = document.documentElement
  return (root.hasAttribute('data-venue-home') ? '数字易方达' : venueNames[toVenue(root.dataset.odysseyVenue)]) + '群聊'
}
const backLabel = () => '回到' + placeName()
const get = (id: string) => document.getElementById(id)!
export type PaneState = {
  job?: Task
  vacant?: VacantVenue
  draft?: string
  note?: MeetingDraft
  total: number
  groupSize?: number
  audience?: Identity[]
  self?: Identity
  prior?: Task[]
  starting?: boolean
  faces?: Identity[]
  sample: boolean
  connected: boolean
  canPost: boolean
  focused: boolean
  label: string
  speaker?: string
  problem?: string
}
export type PaneRequest =
  | {
      action:
        | 'close'
        | 'play'
        | 'team'
        | 'end'
        | 'focus'
        | 'read'
        | 'interact'
        | 'retry'
        | 'locate'
        | 'new'
        | 'back'
      id?: string
    }
  | { action: 'forward' | 'review'; id: string; part?: string }
  | { action: 'post'; change: Feedback }
  | { action: 'manage'; change: MeetingControl }
export type Request = (req: PaneRequest) => Promise<void>

// The meeting overlay and the client's right conversation pane have one
// renderer. Each surface owns its own scroll position and unsent draft.
export class MeetingPane {
  private feed = get('room-feed')
  private footer = get('room-actions')
  private panel = get('meeting')
  private composer: FeedbackBox
  private mentions?: Mentions
  private state?: PaneState
  private reading: Reading = 'discussion'
  private follow = true
  private atBottom = true
  private lastContent = ''
  private lastTab = ''
  private lastFooter = ''
  private lastRead = ''
  private lastSpeaker = ''
  private latest?: HTMLButtonElement
  private speakerLink?: HTMLButtonElement
  constructor(
    signal: AbortSignal,
    private request: Request,
    private side = false,
    shareDraft?: (value: string) => void,
    shareNote?: (note: MeetingDraft) => void,
  ) {
    this.composer = new FeedbackBox(
      signal,
      (change) => this.request({ action: 'post', change }),
      () => {
        this.follow = true
        this.reading = 'discussion'
        this.render(true)
      },
      shareDraft,
      shareNote,
    )
    if (side) {
      const title = this.panel.querySelector('header')!
      this.mentions = new Mentions(signal)
      const heading = title.querySelector('h2')!
      let group = groupName()
      heading.textContent = group
      // Only change labels. Rebinding the feed would reset draft selection and scroll.
      window.addEventListener('odyssey:venuechange', () => {
        const previous = group
        group = groupName()
        if (heading.textContent === previous) heading.textContent = group
        const empty = this.feed.querySelector('.room-empty .team-faces + strong')
        if (empty) empty.textContent = group
        title.querySelector('[data-room="close"]')?.setAttribute('aria-label', backLabel())
      }, { signal })
      this.feed.setAttribute('role', 'log')
      this.feed.setAttribute('aria-label', '群聊消息')
      title.querySelector('.close')!.before(this.footer)
      const latest = document.createElement('button')
      latest.type = 'button'
      latest.className = 'latest'
      latest.textContent = '回到最新 ↓'
      latest.hidden = true
      this.latest = latest
      const status = get('room-state')
      const progress = document.createElement('div')
      progress.className = 'progress'
      status.before(progress)
      const speakerLink = document.createElement('button')
      speakerLink.className = 'speaker-link clip'
      speakerLink.type = 'button'
      speakerLink.hidden = true
      this.speakerLink = speakerLink
      progress.append(status, speakerLink, latest)
      speakerLink.addEventListener(
        'click',
        () => {
          const speech = this.feed.querySelector<HTMLElement>('.speech[data-talking]')
          if (!speech) return
          // Keep assignments collapsed until the user requests this turn.
          const group = speech.closest<HTMLDetailsElement>('details.handoffs')
          const delivery = speech.querySelector<HTMLDetailsElement>('details[data-item]')
          if (group) group.open = true
          if (delivery) delivery.open = true
          const target = delivery?.querySelector('div') ?? speech
          this.feed.scrollTop += target.getBoundingClientRect().top - this.feed.getBoundingClientRect().top - 12
          this.position()
        },
        { signal },
      )
      latest.addEventListener(
        'click',
        () => {
          this.feed.scrollTop = this.feed.scrollHeight
          this.position()
        },
        { signal },
      )
      this.feed.addEventListener('scroll', () => this.position(), { signal, passive: true })
      // A send commits while the recipient preview still hides the feed.
      // Its scrollHeight is then zero. Reapply the saved position when
      // layout returns, without pulling a reader away from older messages.
      const observer = new ResizeObserver(() => {
        if (!this.feed.clientHeight) return
        if (this.atBottom) this.feed.scrollTop = this.feed.scrollHeight
        this.position()
      })
      observer.observe(this.feed)
      signal.addEventListener('abort', () => observer.disconnect(), { once: true })
    }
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
          case 'stop':
          case 'resume':
          case 'advance':
          case 'summarize':
          case 'retryPart':
            void this.manage(button, action === 'retryPart' ? 'retry' : action)
            break
          case 'unresolved': {
            const details = this.feed.querySelector<HTMLDetailsElement>('details.handoffs')
            const seat = details?.querySelector<HTMLElement>('[data-unresolved]:has([data-room=retryPart])') ??
              details?.querySelector<HTMLElement>('[data-unresolved]')
            if (details && seat) {
              details.open = true
              const retry = seat.querySelector<HTMLButtonElement>('[data-room=retryPart]')
              const target = retry ?? seat
              if (!retry) target.tabIndex = -1
              target.focus({ preventScroll: true })
              const box = (seat.offsetHeight < this.feed.clientHeight ? seat : target).getBoundingClientRect()
              this.feed.scrollTop += box.top - this.feed.getBoundingClientRect().top -
                (this.feed.clientHeight - box.height) / 2
              this.position()
            }
            break
          }
          case 'review':
          case 'forward':
            if (this.state?.job)
              void this.perform(button, { action, id: this.state.job.id, part: button.dataset.part })
            break
          case 'retryDraft':
            if (this.state?.canPost && !this.state.sample && this.state.job && noDiscussion(this.state.job))
              this.composer.retryDraft()
            break
          case 'copy':
            void this.copy(button)
            break
          case 'locate':
            void this.request({ action, id: button.dataset.id }).catch(() => {})
            break
          case 'mention':
            this.mentions?.select(button.dataset.id)
            break
          case 'new':
          case 'back':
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
  private position() {
    if (!this.feed.clientHeight) return
    const bottom = this.feed.scrollHeight - this.feed.clientHeight - this.feed.scrollTop < 35
    this.atBottom = bottom
    const job = this.state?.job
    if (this.latest) this.latest.hidden = !job || this.feed.hidden || bottom
    if (
      job &&
      !this.state?.sample &&
      !this.feed.hidden &&
      done(job) &&
      (this.reading === 'result' || (this.side && this.reading === 'discussion' && bottom))
    ) {
      const id = [
        job.id,
        job.interventions?.length ?? 0,
        job.reportedAt,
        job.parts.filter((p) => p.answer).length,
      ].join('#')
      if (this.lastRead !== id) {
        this.lastRead = id
        void this.request({ action: 'read', id: job.id }).catch(() => {})
      }
    }
  }
  fillDraft(value: string) {
    this.composer.fillDraft(value)
  }
  private async manage(button: HTMLButtonElement, action: MeetingControl['action']) {
    const state = this.state
    if (!state?.job || state.sample || !state.connected || button.disabled) return
    return this.perform(button, { action: 'manage', change: control(state.job, action, button.dataset.part) })
  }
  private async perform(button: HTMLButtonElement, request: PaneRequest) {
    this.feed.querySelector('.control-error')?.remove()
    button.disabled = true
    try {
      await this.request(request)
    } catch (e) {
      if (!button.isConnected) return
      const issue = document.createElement('p')
      issue.className = 'caution control-error'
      issue.setAttribute('role', 'alert')
      issue.textContent = e instanceof Error ? e.message : '暂时无法处理。'
      button.after(issue)
    } finally {
      button.disabled = false
    }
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
    this.mentions?.hide()
    this.composer.disconnect()
    this.feed.replaceChildren()
    get('room-topic').textContent = ''
    this.lastContent = ''
    this.lastRead = ''
    this.atBottom = true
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
    if (this.side)
      this.panel.querySelector('header h2')!.textContent =
        chatTurn(job) ? groupName() : job?.mode === 'same' ? '分别询问' : job?.mode === 'split' ? '直接分工' :
          job?.subset || (!job && state.groupSize) ? '小组群聊' : groupName()
    const composing = this.side && connected && (!job ? !state.vacant : chatTurn(job))
    this.mentions?.bind(composing || canPost ? (state.audience ?? []) : [])
    this.panel.toggleAttribute('data-readonly', !!job && !canPost && !composing)
    this.composer.bind(composing ? undefined : job, sample, canPost, composing, state.audience, state.note)
    if (state.draft !== undefined) this.fillDraft(state.draft)
    this.render(reset || changed)
  }
  private render(reset = false) {
    if (!this.state) return
    const { job, connected, sample, problem, focused, label, speaker } = this.state
    const pinned = this.side ? this.atBottom : this.feed.scrollHeight - this.feed.clientHeight - this.feed.scrollTop < 35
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
    get('room-type').textContent = this.side
      ? sample
        ? '本地演练'
        : job
          ? (chatTurn(job) ? this.state.total : job.parts.length) + ' 位'
          : connected && !this.state.vacant
            ? (this.state.groupSize ?? this.state.total) + ' 位'
            : ''
      : sample
        ? '本地演练 · 不发送消息'
        : job
          ? job.parts.length + ' 位主智能体'
          : ''
    const topic = get('room-topic')
    if (topic.textContent !== (job?.text ?? '')) topic.textContent = job?.text ?? ''
    topic.hidden = this.side || !job
    const nav = get('room-tabs')
    nav.hidden = this.side || !job || this.feed.hidden
    const rail = !this.side && job ? tabs(job, this.reading) : ''
    if (this.lastTab !== rail) {
      nav.innerHTML = rail
      this.lastTab = rail
    }
    if (this.side) {
      const toggle = this.panel.querySelector<HTMLButtonElement>('.close')!
      const noScene = job ? job.mode !== 'meeting' : !!this.state.vacant
      toggle.hidden = !!this.state.starting || (noScene && !focused)
      toggle.dataset.room = focused ? 'close' : 'focus'
      toggle.textContent = focused ? '回到全景' : '看现场'
      toggle.setAttribute('aria-label', focused ? backLabel() : '查看会议现场')
    }
    const foot = this.side
      ? sample
        ? '<button type="button" data-room="end">结束演练</button>'
        : job
          ? '<button type="button" data-room="team" aria-label="全部任务" title="本次会话的任务"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h9"/></svg></button>' +
            (chatTurn(job) ? '' : '<button type="button" data-room="new" title="在当前会话发起新任务">新任务</button>')
          : this.state.starting
            ? '<button type="button" data-room="back">返回群聊</button>'
            : ''
      : actions(job, sample, connected) +
        (job?.summary && this.reading === 'result'
          ? '<button class="primary" type="button" data-room="copy">复制成果</button>'
          : '')
    if (this.lastFooter !== foot) {
      this.footer.innerHTML = foot
      this.lastFooter = foot
    }
    this.footer.hidden = !foot
    let content = this.side && !job
      ? this.welcome()
      : transcript(job, this.reading, connected, this.side, this.state.canPost && !sample,this.state.self)
    if (this.side && this.state.prior?.length) content = this.state.prior.map(p =>
      transcript(p, 'discussion', connected, true, false,this.state?.self, true)).join('') + content
    if (connected && problem) content = '<p class="caution">本地会话保存失败，请检查磁盘空间。</p>' + content
    if (job?.paused && this.side) {
      content += '<div class="delivery-issues"><p>上次协作已暂停。继续时只处理未完成的步骤。</p>' +
        '<button class="action" data-room="resume">继续协作</button>' +
        '<button class="action" data-room="stop">结束任务</button></div>'
    }
    if (this.lastContent !== content || reset) {
      const expanded = new Set(
        [...this.feed.querySelectorAll('details[open]')].map((el) => el.getAttribute('data-item')),
      )
      const top = this.feed.scrollTop
      this.lastContent = content
      this.feed.innerHTML = content
      for (const el of this.feed.querySelectorAll('details')) if (expanded.has(el.dataset.item!)) el.open = true
      if (problem && !connected && !sample) {
        const message = this.feed.querySelector('.room-empty .problem')
        if (message) message.textContent = problem
      }
      this.atBottom = this.reading === 'discussion' && (pinned || reset)
      this.feed.scrollTop = this.atBottom ? this.feed.scrollHeight : reset ? 0 : top
      this.lastSpeaker = '*'
    }
    this.indicate(label, speaker)
    this.position()
  }
  private welcome() {
    const { connected, problem, faces, total, vacant } = this.state!
    if (!connected)
      return problem
        ? '<div class="room-empty"><strong>暂时无法连接</strong><div class="problem"></div><button type="button" data-room="retry">重新连接</button></div>'
        : '<div class="room-empty">正在连接主智能体…</div>'
    if (vacant) {
      const { venue, access } = vacant
      const theater = venue === 'theater'
      const title = theater ? '无需入座也能放映' : venueNames[venue] + '暂时没有分身'
      const detail = access === 'closed' ? '此场景暂未开放给你的分身。'
        : access === 'elsewhere' ? '点顶栏的定位图标，选择「' + venueNames[venue] + '」' + (theater ? '后即可入座。' : '让分身来这里。')
        : theater ? '点击银幕左侧的演讲台选择内容。' : '有分身加入后就可以聊天了。'
      return '<div class="room-empty"><strong>' + title + '</strong><div>' + detail + '</div></div>'
    }
    if (!total)
      return '<div class="room-empty"><strong>暂无可联系的主智能体</strong><button type="button" data-room="retry">重新连接</button></div>'
    return (
      '<div class="room-empty"><span class="team-faces" aria-hidden="true">' +
      (faces ?? []).map(portrait).join('') +
      '</span><strong>' + groupName() + '</strong><div>用自己的分身和大家说话。<br>@ 同事请对方回答，@ 自己让分身处理。</div></div>'
    )
  }
  indicate(label: string, speaker?: string) {
    const current = this.state
    if (!current) return
    current.label = label
    current.speaker = speaker
    const status = get('room-state')
    if (status.textContent !== label) status.textContent = label
    status.hidden = !label
    const talk = current.job && speaker ? discussion(current.job).find(p => p.id === speaker)
      ?? current.job.parts.find(p => p.id === speaker) : undefined
    const speech = talk?.id
    if (this.speakerLink) {
      const show = !!talk?.answer && (current.focused || current.job?.mode === 'meeting')
      this.speakerLink.hidden = !show
      if (show && talk && current.job) {
        const { agent } = talk
        const who = agent.name
        const action = '发言中 ' + who
        if (this.speakerLink.textContent !== action) this.speakerLink.textContent = action
        this.speakerLink.title = '定位到' + who + '的发言'
      }
    }
    if ((speaker ?? '') === this.lastSpeaker) return
    this.lastSpeaker = speaker ?? ''
    // A reply can also appear in the recipient checklist. Mark the actual
    // message first and never highlight a second copy of the same turn.
    let marked = false
    for (const el of this.feed.querySelectorAll<HTMLElement>('.speech')) {
      const active = !marked && !!speech && el.dataset.response === speech && this.reading === 'discussion'
      el.toggleAttribute('data-talking', active)
      if (active) marked = true
    }
  }
}
