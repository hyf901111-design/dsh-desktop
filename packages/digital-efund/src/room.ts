import * as T from 'three'
import type { Tour, Subject } from './camera'
import type { OfficeState } from './chat'
import type { makeStaff } from './actors'
import { waitingForCompany, type FloorProgress } from './meeting'
import { chatTurn, changedReport, discussion, done, noDiscussion, received, reportTitle, type Task } from './collaboration'
import { sound } from './minutes'
import { inRestaurant, inTheater } from './venue-switch'
import { desktop, focusControl } from './desktop'
import { MeetingPane, type PaneRequest, type PaneState } from './meeting-pane'
import type { mountChat } from './chat'
import { Rehearsal, cast } from './rehearsal'
import { makeDisplay } from './meeting-display'
import { SpeechBubble } from './speech-bubble'
import { placeSpeakerMark } from './speaker-mark'

const get = (id: string) => document.getElementById(id)!
const anchor = new T.Vector3()
type ChatActions = ReturnType<typeof mountChat>

export class Room {
  private panel = get('meeting')
  private reply: SpeechBubble
  private pin = get('meeting-pin')
  private pane?: MeetingPane
  private side?: MessagePort
  private sideVisible = false
  private focusOnShow = false
  private focused = false
  private bubble = get('speech-balloon')
  private balloonId = ''
  private balloonPoint = new T.Vector3()
  private markOffset?: { x: number; y: number }
  private wall: ReturnType<typeof makeDisplay>
  private state!: OfficeState
  private findPerson = ''
  private starting = false
  private selected = ''
  private guide = false
  private sample?: Rehearsal
  private progress?: FloorProgress
  private signature = '-'
  private viewed = ''
  private phase = ''
  constructor(
    private tour: Tour,
    private staff: ReturnType<typeof makeStaff>,
    wall: T.Group,
    private chat: () => ChatActions,
    private request: () => void,
    signal: AbortSignal,
    private resume: () => void,
  ) {
    this.wall = makeDisplay(wall)
    this.reply = new SpeechBubble(staff, signal)
    const takeControl = () => (this.guide = false)
    window.addEventListener('pointerdown', takeControl, { signal })
    window.addEventListener('wheel', takeControl, { signal, passive: true })
    window.addEventListener(
      'focusin',
      (e) => {
        if ((e.target as Element).closest?.('#dock,dialog')) takeControl()
      },
      { signal },
    )
    this.pin.addEventListener('click', () => this.open(), { signal })
    if (desktop) {
      this.panel.remove()
      // The desktop marker contains only the waveform used by the dialogue
      // tab. No names or message excerpts, even when the tab is closed.
      this.bubble.id = 'speaker-signal'
      this.bubble.innerHTML = sound
    } else this.pane = new MeetingPane(signal, (req) => this.handle(req))
    if (desktop) window.addEventListener('odyssey:office-session', () => {
      this.close()
      this.selected = this.viewed = ''
      this.starting = false
      this.findPerson = ''
    }, { signal })
    desktop?.onPane((port) => {
      this.side?.close()
      this.side = port
      this.sideVisible = false
      port.onmessage = ({ data }) => {
        if (data?.kind === 'teamDraft') {
          if (this.sideVisible && (!this.job || chatTurn(this.job))) this.chat().setTeamDraft(data.value)
          return
        }
        if (data?.thread) {
          if (this.sideVisible && !this.sample) this.chat().thread?.receive(data.thread)
          return
        }
        if (data?.ready) {
          this.render(true)
          this.chat().thread?.connect(port)
          return
        }
        if (typeof data?.visible === 'boolean') {
          this.sideVisible = data.visible
          if (this.focused) this.tour.reframe()
          if (data.visible) {
            this.render()
            if (this.focusOnShow && this.focused) port.postMessage({ kind: 'focus' })
            this.focusOnShow = false
          }
          return
        }
        if (!Number.isSafeInteger(data?.serial) || !data.data?.action) return
        const reply = (error?: string) => port.postMessage({ kind: 'result', serial: data.serial, error })
        if (!this.sideVisible) {
          reply('请展开对话屏。')
          return
        }
        void this.handle(data.data).then(
          () => reply(),
          (e) => reply(e instanceof Error ? e.message : '暂时无法处理。'),
        )
      }
    })
    signal.addEventListener('abort', () => this.side?.close(), { once: true })
    window.addEventListener(
      'keydown',
      (e) => {
        if (
          e.defaultPrevented ||
          e.isComposing ||
          e.ctrlKey ||
          e.altKey ||
          e.metaKey ||
          document.querySelector('dialog[open]')
        )
          return
        if (e.key === 'Escape' && this.isOpen) {
          this.close()
          e.preventDefault()
        } else if (
          e.key.toLowerCase() === 'm' &&
          !e.repeat &&
          !(e.target as Element).closest('textarea,input,button,[contenteditable]')
        ) {
          if (this.isOpen) this.close()
          else this.open()
          e.preventDefault()
        }
      },
      { signal },
    )
  }
  shareDraft(value: string) {
    if (!this.job || chatTurn(this.job)) this.side?.postMessage({ kind: 'teamDraft', value })
  }
  get isOpen() {
    return this.focused
  }
  get preview() {
    return !!this.sample
  }
  private get current() {
    return this.sample?.task ?? this.state.meeting
  }
  private get job() {
    if (this.starting) return
    if (this.sample) return this.current
    const topics = this.state.topics
    return (this.selected && topics.find(task => task.id === this.selected)) || topics.at(-1)
  }
  private async handle(req: PaneRequest) {
    this.guide = false
    switch (req.action) {
      case 'interact':
        return
      case 'close':
        this.close()
        break
      case 'focus':
        this.open(req.id)
        break
      case 'retry':
        await this.chat().attach()
        break
      case 'play':
        this.rehearse()
        break
      case 'read':
        if (req.id) {
          if (req.id === this.current?.id) this.viewed = req.id
          this.chat().readMeeting(req.id)
        }
        break
      case 'locate':
        if (!req.id || !(chatTurn(this.job) ? this.state.people?.some(p=>p.id===req.id) : this.job?.parts.some((p) => p.agent.id === req.id))) return
        if (this.sample) this.open()
        else {
          this.close()
          this.findPerson = req.id
          this.chat().locate(req.id)
        }
        break
      case 'new':
      case 'back':
        if (this.sample || !this.state.connected) return
        this.close()
        this.starting = req.action === 'new'
        this.render(true)
        this.side?.postMessage({ kind: 'focus' })
        break
      case 'team':
        this.close()
        this.chat().showTeam()
        break
      case 'end':
        if (this.sample && req.id === this.sample.task.id) {
          this.close()
          this.staff.assign(this.state.visible, this.state.selected, this.state.working, {
            ...this.sample.task,
            stopped: true,
          })
          this.sample = undefined
          get('dock').hidden = false
          this.viewed = ''
          this.render()
          this.request()
        }
        break
      case 'review':
      case 'forward':
        if (this.sample || !this.state.connected || !this.job || req.id !== this.job.id ||
            (req.action === 'forward' && !req.part))
          throw Error('任务已切换，请重新查看。')
        this.chat().revise(req.id, req.action === 'forward' ? req.part : undefined)
        if (req.action === 'review') {
          this.starting = true
          this.render(true)
          this.side?.postMessage({ kind: 'focus' })
        }
        return
      case 'manage':
        if (this.sample || !this.state.connected || !this.job || req.change?.id !== this.job.id)
          throw Error('会议已切换，请核对后再试。')
        await this.chat().manage(req.change)
        return
      case 'post': {
        const change = req.change
        if (!change.id && (!this.job || chatTurn(this.job)) && this.state.connected) {
          this.close()
          await this.chat().propose(change.text)
          return
        }
        if (!this.current || this.job !== this.current || change.id !== this.current.id || this.current.stopped)
          throw Error('会议已切换，请核对后再发言。')
        this.viewed = ''
        this.resume()
        if (this.sample) {
          this.sample.respond(change)
          this.assign()
        } else await this.chat().feedback(change)
        return
      }
    }
  }
  setState(next: OfficeState) {
    if (this.state?.topics.at(-1)?.id !== next.topics.at(-1)?.id || !next.connected) {
      this.starting = false
      this.selected = ''
    }
    if (this.state && this.state.connected !== next.connected) {
      this.close()
      this.sample = undefined
      get('dock').hidden = false
      this.pane?.disconnect()
      this.viewed = ''
    }
    this.state = next
    this.assign()
  }
  private assign() {
    const job = this.current,
      actors = this.sample ? cast : this.state.visible
    const busy = this.sample
      ? new Set(this.sample.task.parts.filter((p) => !p.answer).map((p) => p.agent.id))
      : this.state.working
    this.staff.assign(actors, this.state.selected, busy, job)
    const speech = this.sample ? undefined : this.state.speech
    const index = actors.findIndex(person=>person.id===speech?.id)
    this.staff.voice(speech?.live ? index : -1)
    // Meeting text stays in the conversation pane. Use the compact
    // waveform on the floor and keep the normal bubble for quick chats.
    this.reply.bind(speech?.meeting ? undefined : speech,index)
    this.signature = '-'
    if (this.isOpen || this.side) this.render()
    this.request()
  }
  rehearse() {
    if (desktop || this.state.connected) return
    this.close()
    this.chat().close()
    this.resume()
    this.tour.visit.leave()
    this.sample = new Rehearsal()
    this.guide = true
    this.phase = ''
    this.assign()
    get('view').focus({ preventScroll: true })
  }
  open(id = '', guided = false) {
    if (!guided) this.guide = false
    this.chat().close()
    this.starting = false
    const requested = id && this.state.topics.find(task => task.id === id)
    if (desktop && requested && requested.mode !== 'meeting') {
      // Opening a delivery in the task list shouldn't move the 3D camera.
      this.close()
      this.selected = id
      this.render(true)
      return
    }
    this.selected = id || this.current?.id || ''
    if (desktop && !id && !this.current && this.state.topics.length) this.starting = true
    const job = this.job
    if (job && done(job)) {
      this.viewed = job.id
      this.chat().readMeeting(job.id)
    }
    this.pin.hidden = true
    this.focused = true
    this.panel.hidden = !!desktop
    if (desktop && !guided) desktop.showPane()
    get('dock').hidden = true
    this.tour.frameRoom(this.panel, this.subject())
    this.render(true)
    this.focusOnShow = !!desktop && !guided && !this.sideVisible
    if (!guided && this.sideVisible) this.side?.postMessage({ kind: 'focus' })
    else get('view').focus({ preventScroll: true })
    this.request()
  }
  close(guided = false) {
    if (!guided) this.guide = false
    if (!this.isOpen) return
    this.panel.hidden = true
    this.focused = false
    this.focusOnShow = false
    // Returning to the floor changes the camera, not the task being read.
    if (!desktop) this.selected = ''
    if (this.side) this.render()
    get('dock').hidden = !!this.sample && this.state.connected
    this.tour.leaveRoom()
    focusControl(get('view'))
    this.request()
  }
  private subject(): Subject {
    const job = this.job
    if (!job || job.id !== this.current?.id) return 'meeting'
    if (job.id === this.progress?.id) {
      const { phase, present, total } = this.progress
      if (phase === 'working' || phase === 'complete') return 'work'
      if (phase === 'returning' || (phase === 'gathering' && waitingForCompany(present.length, total))) return 'floor'
    } else if (!done(job)) return 'floor'
    return 'meeting'
  }
  private describe(job: Task, short = false) {
    const current = this.progress?.id === job.id ? this.progress : undefined
    if (job.stopped) return '已停止'
    if (job.paused) return '协作已暂停'
    if (chatTurn(job)) {
      if (job.intent === 'notice') return ''
      if (job.intent === 'mention' && job.parts.length > 1) {
        if (job.writing) return '正在汇总回复'
        if (job.summaryError) return '汇总待处理'
        return '已回复 ' + received(job) + ' / ' + job.parts.length
      }
      if (job.writing) return '分身正在整理答复'
      if (done(job)) return ''
      if (job.intent === 'delegate' && job.parts.length === 1) return '分身正在处理'
      return '等待' + job.parts.at(-1)!.agent.owner + '回应'
    }
    if (noDiscussion(job)) return '讨论未完成'
    const count = received(job)
    if (job.writing) return '正在汇总'
    if (job.summaryError) return '汇总待处理'
    if (changedReport(job)) return '收到新交付'
    if (job.warnings?.length) return '成果待复核'
    if (job.summary) return reportTitle(job) + '已就绪'
    if (job.mode !== 'meeting') {
      if (done(job) && !count) return '暂未收到答复'
      return '已回复 ' + count + ' / ' + job.parts.length
    }
    if (done(job)) return count ? '已交付 ' + count + ' / ' + job.parts.length : '暂无交付'
    if (job.round === 'minutes') return '整理会议要点'
    if (desktop && !count && job.round === 'work') return '等待交付'
    if (!this.sample && !short && (count || job.round === 'work' || job.resumeAt)) {
      return (job.round === 'discussion' ? '已发言 ' : '已交付 ') + count + ' / ' + job.parts.length
    }
    const floor =
      !this.sample && job.parts.length > this.state.visible.length
        ? short
          ? '本层 '
          : '第 ' + this.state.floor + ' 层 '
        : ''
    if (current && current.phase === 'gathering')
      return floor + '集合中  ' + current.present.length + ' / ' + current.total
    if (current?.phase === 'meeting' || job.round === 'discussion') return '会议讨论中'
    if (current?.phase === 'returning')
      return floor + (inTheater() ? '入座  ' : inRestaurant() ? '回餐位  ' : '回工位  ') + current.seated.length + ' / ' + current.total
    return '已交付  ' + job.parts.filter((p) => p.answer).length + ' / ' + job.parts.length
  }
  private activeSpeaker() {
    const p = this.progress,
      job = this.current
    if (
      !job ||
      job.stopped ||
      p?.id !== job.id ||
      p.speaker === undefined ||
      (p.revision ?? 0) !== (job.interventions?.length ?? 0)
    )
      return
    return (this.sample ? cast : this.state.visible)[p.speaker]?.id
  }
  private talkingTurn() {
    // The same teammate can speak in discussion, handoff and later rounds.
    // Highlight only the actual turn being read, not every message by them.
    if (desktop) return this.state.speech?.live ? this.state.speech.turn : undefined
    const job = this.current
    if (!job || job !== this.job) return
    const who = this.activeSpeaker()
    return discussion(job).find(p => p.agent.id === who)?.id
  }
  private label() {
    const job = this.job
    if (!job) return ''
    let label = this.describe(job)
    if (job.interventions?.length) label = '第 ' + (job.interventions.length + 1) + ' 轮 · ' + label
    if (job.resumeAt && !job.stopped)
      label += ' · 下一批 ' + new Date(job.resumeAt).toLocaleTimeString('zh-CN', { hour12: false })
    const progress = this.progress
    if (
      this.isOpen &&
      !job.stopped &&
      !job.resumeAt &&
      progress?.id === job.id &&
      (!desktop || job.round === 'discussion') &&
      progress.phase === 'gathering' &&
      !label.includes('集合中') &&
      waitingForCompany(progress.present.length, progress.total)
    ) {
      const prefix =
        (job.round === 'work' ? '回看 · ' : '') + (job.parts.length > progress.total ? '本层到场 ' : '到场 ')
      return prefix + progress.present.length + '/' + progress.total + ' · ' + label
    }
    return label
  }
  private render(reset = false) {
    if (!this.state) return
    const job = this.job
    const value: PaneState = {
      job,
      starting: this.starting,
      self: this.state.people?.find(p=>p.mine),
      prior: chatTurn(job) ? this.state.topics.slice(0,this.state.topics.indexOf(job!)).filter(chatTurn).slice(-40) : undefined,
      audience: job && !chatTurn(job) ? job.parts.map((p) => p.agent) : this.state.people,
      total: this.state.total,
      vacant: this.state.vacant,
      draft: (!job || chatTurn(job)) && this.state.connected ? this.chat()?.teamDraft() : undefined,
      groupSize: this.state.group?.length,
      faces: !job && this.state.connected ? (this.state.group ?? this.state.people ?? this.state.visible).slice(0, 3) : undefined,
      sample: !!this.sample,
      connected: this.state.connected,
      canPost: !!job && job === this.current && !job.stopped && !job.paused,
      focused: this.isOpen,
      label: this.label(),
      speaker: this.talkingTurn(),
      problem: this.state.problem,
    }
    if (!this.panel.hidden) this.pane?.show(value, reset)
    this.side?.postMessage({ kind: 'state', value, reset })
    this.signature = '-'
  }
  private status() {
    const speaker = this.talkingTurn(),
      label = this.label()
    const key = label + '|' + speaker
    if (this.signature === key) return
    this.signature = key
    if (!this.panel.hidden) this.pane?.indicate(label, speaker)
    this.side?.postMessage({ kind: 'status', label, speaker })
  }
  private balloon() {
    const job = this.current
    const live = this.state.speech
    const index = desktop
      ? live?.meeting && live.live ? this.state.visible.findIndex(a => a.id === live.id) : -1
      : this.progress?.speaker ?? -1
    if (index < 0 || !this.staff.head(index, this.balloonPoint, desktop ? 0 : 0.6)) {
      if (!this.bubble.hidden) this.bubble.hidden = true
      return
    }
    const anchor = this.balloonPoint.project(this.tour.camera)
    const x = Math.round((1 + anchor.x) * 0.5 * innerWidth),
      y = Math.round((1 - anchor.y) * 0.5 * innerHeight)
    if (desktop && live) {
      // Indoors, use the 3D marker so walls can hide it.
      const camera = this.tour.camera
      const mark =
        camera instanceof T.OrthographicCamera &&
        Math.abs(anchor.z) <= 1 &&
        x >= 0 &&
        x <= innerWidth &&
        y >= 0 &&
        y <= innerHeight &&
        placeSpeakerMark(
          { x, y },
          innerHeight * camera.projectionMatrix.elements[5] * 0.5,
          this.staff.otherHeads(index, camera, innerWidth, innerHeight),
          innerWidth,
          innerHeight,
          this.balloonId === live.turn ? this.markOffset : undefined,
        )
      if (this.bubble.hidden !== !mark) this.bubble.hidden = !mark
      if (mark) {
        this.balloonId = live.turn
        this.markOffset = mark.offset
        const tail = Math.round(Math.max(-8, Math.min(8, -mark.offset.x))) + 'px'
        if (this.bubble.style.getPropertyValue('--tail') !== tail) this.bubble.style.setProperty('--tail', tail)
        const transform = 'translate3d(' + mark.x + 'px,' + mark.y + 'px,0) translate(-50%,-50%)'
        if (this.bubble.style.transform !== transform) this.bubble.style.transform = transform
      }
      return
    }
    const turnId = this.talkingTurn()
    const turn = job && discussion(job).find(p => p.id === turnId)
    if (!turn?.answer) {
      this.bubble.hidden = true
      return
    }
    const { width, top, left } = this.panel.getBoundingClientRect()
    const right = width && width < innerWidth * 0.56 ? left : innerWidth
    const bottom = width && right === innerWidth ? top : innerHeight
    if (x < 12 || x > right - 12 || y < 82 || y > bottom - 7 || anchor.z > 1 || anchor.z < -1) {
      this.bubble.hidden = true
      return
    }
    if (this.balloonId !== turn.id) {
      this.balloonId = turn.id
      const words = [...turn.answer.replace(/\s+/g, ' ').trim()]
      this.bubble.querySelector('b')!.textContent = turn.agent.name
      this.bubble.querySelector('span')!.textContent = words.slice(0, 32).join('') + (words.length > 32 ? '…' : '')
    }
    this.bubble.hidden = false
    const w = this.bubble.offsetWidth
    const offset = Math.max(8, Math.min(right - w - 8, x - w * 0.5))
    const transform = 'translate3d(' + Math.round(offset) + 'px,' + (y - 8) + 'px,0) translateY(-100%)'
    if (this.bubble.style.transform !== transform) {
      this.bubble.style.transform = transform
      this.bubble.style.setProperty('--pointer', Math.round(Math.max(12, Math.min(w - 12, x - offset))) + 'px')
    }
  }
  update(progress: FloorProgress | undefined, dt: number) {
    this.progress = progress
    if (this.findPerson) {
      const i = this.state.visible.findIndex((p) => p.id === this.findPerson)
      if (i >= 0 && this.staff.head(i, anchor)) this.tour.reveal(anchor)
      this.findPerson = ''
    }
    const sample = this.sample
    if (sample && progress?.id === sample.task.id) {
      if (sample.advance(dt, progress)) this.assign()
      if (this.guide) {
        const phase = sample.task.summary ? 'result' : progress.phase
        if (phase !== this.phase) {
          if (phase === 'meeting' || phase === 'result') this.open('', true)
          if (phase === 'returning') this.close(true)
          this.phase = phase
        }
      }
    }
    const job = this.current
    this.wall(job, progress?.id === job?.id ? progress : undefined)
    if (this.isOpen) this.tour.frameRoom(this.panel, this.subject())
    if (this.isOpen || this.side) this.status()
    this.balloon()
    this.reply.frame(this.tour.camera, (this.isOpen && !this.state.speech?.live) || !!this.sample)
    // The right conversation already shows this status and offers “看现场”.
    // Keep the room shortcut available when reading another tab or a private chat.
    const inConversation = this.sideVisible && this.job === job && !this.chat().thread?.active
    const hide = !job || this.isOpen || (inTheater() && this.tour.visit.active) || inConversation || (!sample && done(job) && this.viewed === job.id)
    if (this.pin.hidden !== hide) this.pin.hidden = hide
    if (!job || hide) return
    const description = (sample ? '演练 · ' : '') + this.describe(job, true)
    if (this.pin.dataset.label !== description) {
      this.pin.innerHTML = (done(job) ? '<b>✓</b>' : sound) + '<span>' + description + '</span>'
      this.pin.dataset.label = description
      this.pin.title = '查看讨论现场'
    }
    if (inTheater()) anchor.set(-2.34,1.16,-4.321)
    else anchor.set(-7.615, 3.228, -6.079)
    anchor.project(this.tour.camera)
    const x = Math.max(94, Math.min(innerWidth - 94, (1 + anchor.x) * 0.5 * innerWidth))
    const y = Math.max(32, Math.min(innerHeight - 117, (1 - anchor.y) * 0.5 * innerHeight))
    const position = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0) translate(-50%,-50%)'
    if (this.pin.style.transform !== position) this.pin.style.transform = position
  }
}
