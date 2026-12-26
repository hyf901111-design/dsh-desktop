import type { OfficePages, OfficeReply, OfficeRequest } from '../../shared/digital-office'
import { workspaceColorScheme } from '../workspace-surface-host'

type Theme = ReturnType<typeof workspaceColorScheme>
export type OfficeSettings = (
  topbar: HTMLElement,
  accountId: string,
  current: () => boolean,
  dark: boolean,
  saved: () => void,
) => { theme: (dark: boolean) => void; dispose: () => void }

// Serialized with the built-in document. A port is handed in by the trusted
// parent on first load, never via a shared top-level RPC listener.
function installOfficePort(nonce: string, conversation: boolean, initialTheme: Theme) {
  // Run in the head, before styles or the WebGL renderer pick a palette.
  const applyTheme = (theme: Theme) => {
    const root = document.documentElement
    if (root.dataset.odysseyTheme === theme) return
    root.dataset.odysseyTheme = theme
    root.style.colorScheme = theme
    window.dispatchEvent(new Event('odyssey:themechange'))
  }
  applyTheme(initialTheme)
  type Receive = (channel: MessagePort) => void
  let host: MessagePort | undefined
  let listener: Receive | undefined
  let held: MessagePort | undefined
  const queued: (object | 'show')[] = []
  let serial = 0, revision = 0
  const waiting = new Map<number, (value: OfficeReply) => void>()
  const send = (data: object | 'show') => {
    if (host) host.postMessage(data)
    else queued.push(data)
  }
  const register = (receive: Receive) => {
    listener = receive
    if (held) {
      listener(held)
      held = undefined
    }
  }
  function receive(event: MessageEvent) {
    if (!event.isTrusted || event.source !== parent || event.data !== nonce || event.ports.length !== 1) return
    window.removeEventListener('message', receive)
    host = event.ports[0]!
    host.onmessage = ({ data, ports }) => {
      if (data?.theme === 'light' || data?.theme === 'dark') {
        applyTheme(data.theme)
        return
      }
      if (!conversation && data?.officeSwitch) {
        revision = data.revision
        window.dispatchEvent(new CustomEvent('odyssey:office-session', { detail: data.officeSwitch }))
        return
      }
      if (!conversation && data === 'profileChanged') {
        window.dispatchEvent(new Event('odyssey:office-profile'))
        return
      }
      if (data === 'link' && ports[0]) {
        if (listener) listener(ports[0])
        else {
          held?.close()
          held = ports[0]
        }
        return
      }
      const complete = waiting.get(data?.id)
      if (complete) {
        waiting.delete(data.id)
        complete(data.result)
      }
    }
    for (const item of queued.splice(0)) host.postMessage(item)
  }
  window.addEventListener('message', receive)
  const request = (data: object) =>
    new Promise<OfficeReply>((resolve) => {
      const id = ++serial
      const timeout = setTimeout(() => {
        waiting.delete(id)
        resolve({ status: 504, body: { error: '暂未收到回执，请先查看对话记录。' } })
      }, 132000)
      waiting.set(id, (result) => {
        clearTimeout(timeout)
        resolve(result)
      })
      send({ id, data, revision })
    })
  const remember = (target: string, text: string, members?: string[]) => send({ localDraft: { target, text, members }, revision })
  Object.defineProperty(window, conversation ? 'officeConversation' : 'digitalOffice', {
    value: Object.freeze(
      conversation ? { onOffice: register } : { request, remember, onPane: register, showPane: () => send('show') },
    ),
  })
}

const conversationRoot = '#odyssey-right-workspace-panel [data-research-conversation-panel]'
const restricted =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'"
const closed = { status: 401, body: { error: '当前办公室已切换。' } }
const unavailable = { status: 503, body: { error: '暂时无法连接主智能体。' } }

function sandbox(doc: Document, source: string, conversation: boolean, loaded: () => void) {
  const win = doc.defaultView!
  const nonce = win.crypto.randomUUID()
  const frame = doc.createElement('iframe')
  const { port1, port2 } = new win.MessageChannel()
  frame.sandbox.add('allow-scripts')
  frame.referrerPolicy = 'no-referrer'
  frame.title = conversation ? '数字易方达对话' : '数字易方达三维办公区'
  frame.dataset.digitalOffice = conversation ? 'conversation' : 'scene'
  frame.style.cssText =
    'display:block;border:0;width:100%;height:100%;min-width:0;min-height:0;flex:1;background:transparent'
  let theme = workspaceColorScheme(doc)
  frame.style.colorScheme = theme
  const boot = `(${installOfficePort.toString()})(${JSON.stringify(nonce)},${conversation},"${theme}")`
  frame.srcdoc = source.replace(
    '<head>',
    () =>
      '<head><meta http-equiv="Content-Security-Policy" content="' + restricted + '"><script>' + boot + '</script>',
  )
  let ready = false
  frame.addEventListener('load', () => {
    if (!frame.isConnected || !frame.contentWindow) return
    if (ready) {
      port1.close()
      return
    }
    frame.contentWindow.postMessage(nonce, '*', [port2])
    ready = true
    loaded()
  })
  return {
    frame,
    port: port1,
    setTheme(next: Theme) {
      if (theme === next) return
      theme = next
      frame.style.colorScheme = theme
      port1.postMessage({ theme })
    },
    get ready() {
      return ready
    },
    dispose() {
      port1.close()
      if (!ready) port2.close()
      frame.remove()
    },
  }
}

// Only a verified snapshot from the main process can restore local text. Office
// creates a new random version on every sign-in and on any roster change. No
// draft is written to disk, sent over IPC, or exposed to the regular chat tab.
type MeetingNote = {
  id: string
  revision: number
  text: string
  edits: { agent: string; brief: string }[]
}
export class OfficeDrafts {
  constructor(private readonly changed: () => void = () => {}) {}
  private version = ''
  private modified = 0
  private recipients = new Set<string>()
  private texts = new Map<string, string>()
  private group?: string[]
  private note?: MeetingNote
  clear() {
    this.version = ''
    this.modified = 0
    this.recipients.clear()
    this.texts.clear()
    this.group = undefined
    this.note = undefined
  }
  bind(body: Record<string, unknown>, attach: boolean) {
    if (typeof body.version !== 'string' || !body.version || !Array.isArray(body.agents)) return
    if (body.version !== this.version) {
      this.clear()
      this.version = body.version
      this.modified = Date.now()
      this.recipients.add('*')
      for (const agent of body.agents) this.recipients.add(agent.id)
    }
    if (attach) {
      body.unsent = Array.from(this.texts)
      body.unsentMembers = this.group?.slice()
    }
  }
  get updatedAt() {
    return this.modified
  }
  get hasDraft() {
    return !!(this.texts.size || this.note || this.group)
  }
  write(target: string, text: string, members?: string[]) {
    if (!this.recipients.has(target) || typeof text !== 'string' || text.length > 7600) return
    if (members !== undefined && (
      target !== '*' || !Array.isArray(members) || members.length < 2 || members.length >= this.recipients.size ||
      new Set(members).size !== members.length || !members.every(id => id !== '*' && this.recipients.has(id))
    )) return
    // A confirmed subset is a recipient choice even before typing. Never
    // broaden it to the entire office on an empty-draft session switch.
    if ((this.texts.get(target) ?? '') === text &&
        (target !== '*' || JSON.stringify(this.group) === JSON.stringify(members))) return
    this.modified = Date.now()
    if (target === '*') this.group = members?.slice()
    if (text) this.texts.set(target, text)
    else this.texts.delete(target)
    this.changed()
  }
  // The scene may have closed while waiting for the confirmed send to
  // finish. Remove only the submitted draft, never a newer edit or account.
  sent(body: Record<string, unknown>, id: string) {
    if (body.version !== this.version || !Array.isArray(body.jobs)) return
    const job = body.jobs.find((item) => item.id === id)
    if (!job || this.texts.get(job.target)?.trim() !== job.text) return
    if (job.target === '*') {
      // A matching message with a different audience is a different draft.
      const ids = job.subset && Array.isArray(job.parts) ? job.parts.map((p: { agent: { id: string } }) => p.agent.id) : undefined
      if (JSON.stringify(ids) !== JSON.stringify(this.group)) return
      this.group = undefined
    }
    this.texts.delete(job.target)
    this.changed()
  }
  rememberNote(note: MeetingNote) {
    if (
      !this.version ||
      typeof note.id !== 'string' ||
      !Number.isSafeInteger(note.revision) ||
      typeof note.text !== 'string' ||
      note.text.length > 1200 ||
      !Array.isArray(note.edits) ||
      note.edits.length > this.recipients.size ||
      !note.edits.every(
        (e) => e && this.recipients.has(e.agent) && typeof e.brief === 'string' && e.brief.length <= 240,
      )
    )
      return
    const next = note.text || note.edits.length ? note : undefined
    const previous = this.note
    if (!previous && !next) return
    if (previous && next && previous.id === next.id && previous.revision === next.revision &&
        previous.text === next.text && previous.edits.length === next.edits.length &&
        previous.edits.every((edit, i) => edit.agent === next.edits[i]?.agent && edit.brief === next.edits[i]?.brief)) return
    this.modified = Date.now()
    this.note = next
    this.changed()
  }
  noteFor(job: { id: string; interventions?: unknown[] }) {
    if (this.note?.id !== job.id) return
    if (this.note.revision !== (job.interventions?.length ?? 0)) this.note = undefined
    return this.note
  }
}

type OfficeJob = {
  officeSession?: string
  created: number
  reportedAt?: number
  assignedAt?: number
  interventions?: { at: number }[]
  discussion?: { answeredAt?: number }[]
  target: string
  text: string
  round?: string
  writing?: boolean
  parts: { status: string; agent: { id: string; name: string }; answeredAt?: number }[]
}

const pending = (job: OfficeJob, status: string) =>
  job.round === 'discussion' || job.round === 'minutes' || ['queued', 'sending', 'waiting'].includes(status)

// Native conversations share one account, roster and delivery queue. Keep
// unsent text and titles in this window only. A sign-in creates a new version.
export class OfficeSessions {
  private drafts = new Map<string, OfficeDrafts>()
  private version = ''
  private jobs: OfficeJob[] = []
  private sidebar = '[]'
  constructor(private readonly changed: () => void = () => {}) {}
  // Stable scalar for React's external store across Electron's context bridge.
  // Never project unsent text, private messages, recipients or meeting notes.
  get sidebarSnapshot() { return this.sidebar }
  private publish = () => {
    const ids = new Set([...this.drafts.keys(), ...this.jobs.map(job => job.officeSession)])
    const rows = []
    for (const id of ids) {
      if (!id) continue
      const label = this.label(id)
      if (label) rows.push({ id, ...label })
    }
    const snapshot = JSON.stringify(rows)
    if (snapshot === this.sidebar) return
    this.sidebar = snapshot
    this.changed()
  }
  clear() {
    for (const drafts of this.drafts.values()) drafts.clear()
    this.drafts.clear()
    this.jobs = []
    this.version = ''
    this.publish()
  }
  forSession(id: string) {
    let drafts = this.drafts.get(id)
    if (!drafts) this.drafts.set(id, drafts = new OfficeDrafts(this.publish))
    return drafts
  }
  label(id: string) {
    const tasks = this.jobs.filter(job => job.officeSession === id)
    const drafts = this.drafts.get(id)
    // The native catalogue may outlive the current account version. Do
    // not offer empty shells from a previous sign-in as recoverable chats.
    if (!drafts && !tasks.length) return
    const index = [...this.drafts.keys()].filter(Boolean).indexOf(id) + 1
    const team = tasks.find(job => job.target === '*')
    const peer = tasks[0]?.parts[0]?.agent
    const title = team?.text.replace(/\s+/g, ' ').trim().slice(0, 48) ||
      (peer ? '与' + peer.name + '的对话' : index ? '数字易方达 ' + index : '数字易方达')
    const active = tasks.some(job => job.writing || job.parts.some(p => pending(job, p.status)))
    const status = active ? '进行中' : drafts?.hasDraft ? '草稿' : undefined
    // A native session can predate this sign-in and does not record office
    // traffic. Count only local edits and events belonging to this session.
    let updatedAt = drafts?.updatedAt ?? 0
    for (const task of tasks) {
      updatedAt = Math.max(updatedAt, task.created, task.assignedAt ?? 0, task.reportedAt ?? 0,
        task.interventions?.at(-1)?.at ?? 0)
      for (const part of task.discussion ?? []) updatedAt = Math.max(updatedAt, part.answeredAt ?? 0)
      for (const part of task.parts) updatedAt = Math.max(updatedAt, part.answeredAt ?? 0)
    }
    return { title, status, updatedAt }
  }
  project(body: Record<string, unknown>, id: string, restore: boolean): Record<string, unknown> {
    if (typeof body.version !== 'string' || !Array.isArray(body.agents) || !Array.isArray(body.jobs)) return body
    if (this.version !== body.version) {
      this.clear()
      this.version = body.version
    }
    this.jobs = body.jobs
    const elsewhere = new Set<string>()
    const jobs = []
    for (const {officeSession, ...job} of this.jobs) {
      if ((officeSession ?? '') === id) jobs.push(job)
      else for (const p of job.parts) {
        if (pending(job, p.status)) elsewhere.add(p.agent.id)
      }
    }
    // Never give either document the other sessions' messages or IDs.
    const result = { ...body, jobs, elsewhere: Array.from(elsewhere) }
    this.forSession(id).bind(result, restore)
    this.publish()
    return result
  }
}

// Only called for an installed immutable snapshot. The right hand document
// occupies the resident Conversation tab, inside its native tab strip and
// resize boundaries. Original chat DOM, history, drafts and focus live on.
export function mountDigitalOffice(
  container: HTMLElement,
  pages: OfficePages,
  current: () => boolean,
  request: OfficeRequest,
  sessions = new OfficeSessions(),
  settings?: { topbar: HTMLElement; mount: OfficeSettings },
) {
  const doc = container.ownerDocument,
    win = doc.defaultView!
  let disposed = false,
    frame = 0
  const active = () => !disposed && container.isConnected && current()
  let sessionId = doc.body.dataset.appFactoryChatSession ?? ''
  let revision = 0
  let lastSnapshot: Record<string, unknown> | undefined
  let focusSession = false
  const currentDrafts = () => sessions.forSession(sessionId)
  let panel: HTMLElement | undefined
  let right: ReturnType<typeof sandbox> | undefined
  let leftLink: MessagePort | undefined, rightLink: MessagePort | undefined
  let lastVisible: boolean | undefined
  const style = doc.createElement('style')
  style.textContent = `
    [data-research-conversation-panel][data-office-conversation] > [data-conversation-scroll],
    [data-research-conversation-panel][data-office-conversation] > .sRp_selectionAction,
    [data-research-conversation-panel][data-office-conversation] > .sRp_sourceMessageStatus { display:none!important }
    [data-research-conversation-panel][data-office-conversation] > iframe[data-digital-office] { grid-area:1/1/-1/-1; }
    [data-research-conversation-panel][data-research-active=false] > iframe[data-digital-office] {display:none!important}
  `
  const visible = () =>
    !!(
      active() &&
      panel &&
      right?.frame.isConnected &&
      panel.dataset.researchActive !== 'false' &&
      !panel.closest('[hidden],[aria-hidden="true"],[inert]') &&
      right.frame.clientHeight &&
      right.frame.clientWidth
    )
  const announce = () => {
    const value = visible()
    if (leftLink && lastVisible !== value) {
      lastVisible = value
      leftLink.postMessage({ visible: value })
    }
  }
  const scene = sandbox(doc, pages.html, false, connect)
  let twin: ReturnType<OfficeSettings> | undefined
  let owner: string | undefined
  // Use the authenticated office roster, never a peer ID supplied by a frame.
  const bindSettings = (id?: string) => {
    if (!settings || id === owner) return
    twin?.dispose()
    owner = id
    const valid = () => owner === id && active()
    twin = id ? settings.mount(settings.topbar, id, valid, workspaceColorScheme(doc) === 'dark', () => {
      if (valid()) scene.port.postMessage('profileChanged')
    }) : undefined
  }
  // Observe the same native markers as the regular app preview. Do not
  // replace either document on theme changes, even while its tab is hidden.
  const themes = new win.MutationObserver(() => {
    const next = workspaceColorScheme(doc)
    scene.setTheme(next)
    right?.setTheme(next)
    twin?.theme(next === 'dark')
  })
  themes.observe(doc.documentElement, {
    attributes: true,
    attributeFilter: ['data-odyssey-theme', 'data-theme', 'class'],
  })
  themes.observe(doc.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
  const show = () => {
    if (!active()) return
    doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-show-chat', { detail: { ensureTab: true } }))
    schedule()
  }
  scene.port.onmessage = async ({ data }) => {
    if (data === 'show') return show()
    if (data?.revision !== revision) {
      if (Number.isSafeInteger(data?.id)) scene.port.postMessage({ id: data.id, result: closed })
      return
    }
    if (data?.localDraft) {
      if (active()) currentDrafts().write(data.localDraft.target, data.localDraft.text, data.localDraft.members)
      return
    }
    if (!Number.isSafeInteger(data?.id) || typeof data.data?.action !== 'string') return
    // The office engine validates a whisper against a single named
    // recipient and the exact text. Bulk and meeting actions stay here.
    const needsConfirmation = ['send', 'feedback', 'advance', 'retry', 'suggest', 'summarize', 'stop'].includes(data.data.action)
    const scope = sessionId
    const attempt = revision
    const drafts = currentDrafts()
    let result: OfficeReply = !active()
      ? closed
      : needsConfirmation && !visible()
        ? { status: 409, body: { error: '请打开右侧对话，核对此操作。' } }
        : await request({ ...data.data, officeSession: scope || undefined }).catch(() => unavailable)
    if (result.status === 200 && (data.data.action === 'send' || data.data.action === 'whisper'))
      drafts.sent(result.body, data.data.id)
    if (attempt !== revision) {
      if (!disposed) scene.port.postMessage({ id: data.id, result: closed })
      return
    }
    if (active()) {
      if (result.status === 401 || result.body.expired) {
        lastSnapshot = undefined
        sessions.clear()
        bindSettings()
      } else if (result.status === 200) {
        if (Array.isArray(result.body.agents)) {
          if (!lastSnapshot || Number(result.body.changed) >= Number(lastSnapshot.changed)) lastSnapshot = result.body
          result = { ...result, body: sessions.project(lastSnapshot, sessionId, data.data.action === 'attach') }
          const self = (result.body.agents as {id: string; mine: boolean}[]).find(agent => agent.mine === true)
          bindSettings(typeof self?.id === 'string' ? self.id : undefined)
        } else if (result.body.plan) {
          const { officeSession: _, ...plan } = result.body.plan as Record<string, unknown>
          result = { ...result, body: { ...result.body, plan } }
        }
      }
    }
    if (!disposed) scene.port.postMessage({ id: data.id, result: active() ? result : closed })
  }

  function connect() {
    if (!active() || !scene.ready || !right?.ready || leftLink) return
    const a = new win.MessageChannel(),
      b = new win.MessageChannel()
    leftLink = a.port1
    rightLink = b.port1
    // The two sandboxed frames have separate focus scopes. On an explicit
    // transition, move focus to the frame before it focuses its own control.
    // A late message must never pull focus away from another client surface.
    const focusFrame = (from: HTMLIFrameElement, to: HTMLIFrameElement) => {
      if (!visible() || !win.navigator.userActivation.isActive) return
      if (doc.activeElement !== from && doc.activeElement !== to) return
      // Chromium can leave activeElement on the destination while focus
      // is still in the source frame during pointer activation.
      if (doc.activeElement === to) to.blur()
      to.focus({ preventScroll: true })
    }
    leftLink.onmessage = ({ data }) => {
      if (!active() || leftLink !== a.port1) return
      if (data?.kind === 'state' && data.value?.job && !data.value.sample && data.value.canPost)
        data.value.note = currentDrafts().noteFor(data.value.job)
      if (data?.kind === 'focus' && right) focusFrame(scene.frame, right.frame)
      b.port1.postMessage(data)
      if (focusSession && data?.kind === 'state' && data.value?.connected && visible() && right) {
        focusSession = false
        if (win.navigator.userActivation.isActive) {
          right.frame.focus({ preventScroll: true })
          b.port1.postMessage({kind: 'focus'})
        }
      }
    }
    rightLink.onmessage = ({ data }) => {
      if (!active() || rightLink !== b.port1) return
      announce()
      if (data?.kind === 'meetingDraft') {
        if (visible() && data.note) currentDrafts().rememberNote(data.note)
        return
      }
      if (right && (data?.data?.action === 'close' || data?.data?.action === 'locate' ||
          (data?.thread?.type === 'click' && data.thread.focusScene)))
        focusFrame(right.frame, scene.frame)
      if (data?.ready || visible()) a.port1.postMessage(data)
      else if (Number.isSafeInteger(data?.serial))
        b.port1.postMessage({ kind: 'result', serial: data.serial, error: '请展开右侧对话。' })
    }
    announce()
    scene.port.postMessage('link', [a.port2])
    right.port.postMessage('link', [b.port2])
  }
  const size = new win.ResizeObserver(announce)
  function unlink() {
    leftLink?.postMessage({ visible: false })
    leftLink?.close()
    rightLink?.close()
    leftLink = rightLink = undefined
    lastVisible = undefined
  }
  function switchSession(id: string) {
    if (!active() || !id || sessionId === id) return
    sessionId = id
    if (!lastSnapshot) return // Initial native binding can arrive before attach.
    // Invalidate both old message ports before publishing new text. A late
    // receipt may still settle the draft in its own slot, never in the new one.
    unlink()
    const body = sessions.project(lastSnapshot, sessionId, true)
    scene.port.postMessage({ officeSwitch: { ...body, session: 'client' }, revision: ++revision })
    focusSession = true
    connect()
    show()
  }
  function detach() {
    size.disconnect()
    unlink()
    right?.dispose()
    right = undefined
    panel?.removeAttribute('data-office-conversation')
    panel = undefined
  }
  function mountTab() {
    frame = 0
    if (disposed) return
    if (!active()) return detach()
    const tab =
      doc.querySelector<HTMLElement>(conversationRoot + '[data-research-active="true"]') ??
      doc.querySelector<HTMLElement>(conversationRoot)
    if (!tab) return detach()
    if (tab !== panel || !right?.frame.isConnected) {
      detach()
      panel = tab
      right = sandbox(doc, pages.conversation, true, connect)
      panel.setAttribute('data-office-conversation', '')
      panel.append(right.frame)
      size.observe(right.frame)
    }
    announce()
  }
  function schedule() {
    if (!disposed && !frame) frame = win.requestAnimationFrame(mountTab)
  }
  const observer = new win.MutationObserver(schedule)
  observer.observe(doc.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-research-active', 'hidden', 'aria-hidden', 'inert'],
  })
  doc.head.append(style)
  // The client lays out the center surface after activating it. Mount the
  // WebGL document only once that surface can receive both drawing and input.
  let mounted = false
  const initial = new win.ResizeObserver(mountScene)
  function mountScene() {
    if (mounted || !active() || !container.clientWidth || !container.clientHeight) return
    mounted = true
    initial.disconnect()
    container.replaceChildren(scene.frame)
  }
  initial.observe(container)
  mountScene()
  mountTab()
  return {
    show,
    switchSession,
    dispose() {
      if (disposed) return
      disposed = true
      initial.disconnect()
      observer.disconnect()
      themes.disconnect()
      win.cancelAnimationFrame(frame)
      detach()
      bindSettings()
      scene.dispose()
      style.remove()
    },
  }
}
