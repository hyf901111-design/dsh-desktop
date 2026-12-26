import { mountVenueSwitch, preferredVenue, venueNames, type Presence, type Venue } from '../../../packages/digital-efund/src/venue-switch'
import { OfficeVoice } from './digital-office-voice'
import { mountTheaterHost, type TheaterService } from './theater-host'
import { OfficeDrafts, type OfficeDraftRecord } from '../../shared/digital-office-drafts'
import type { DigitalOfficeRow } from '../../../scripts/lib/digital-office-sidebar.mjs'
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
function installOfficePort(nonce: string, conversation: boolean, initialTheme: Theme, initialVenue: Venue, canProject: boolean) {
  // Run in the head, before styles or the WebGL renderer pick a palette.
  const applyTheme = (theme: Theme) => {
    const root = document.documentElement
    if (root.dataset.odysseyTheme === theme) return
    root.dataset.odysseyTheme = theme
    root.style.colorScheme = theme
    window.dispatchEvent(new Event('odyssey:themechange'))
  }
  applyTheme(initialTheme)
  document.documentElement.dataset.odysseyVenue = initialVenue
  if (conversation) document.documentElement.setAttribute('data-venue-home', '')
  else window.addEventListener('odyssey:venue-home-opened', () => send({ venueHome: true }))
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
  if (!conversation) window.addEventListener('odyssey:venue-ready', (event) => {
    const venue = (event as CustomEvent).detail
    if (venue === 'office' || venue === 'mcdonalds' || venue === 'theater') send({ venueReady: venue })
  })
  // A coalesced move and release may both reach the cross-process frame
  // before Chromium applies pointer capture in the host. Report only the
  // release position. The host owns the press, the file and the hit test.
  if (canProject && !conversation) window.addEventListener('pointerup', (event) => {
    if (!event.isTrusted || !event.isPrimary || event.button !== 0 ||
        document.documentElement.dataset.odysseyVenue !== 'theater') return
    send({
      screenRelease: {
        id: event.pointerId,
        x: event.clientX / innerWidth,
        y: event.clientY / innerHeight,
        at: performance.timeOrigin + event.timeStamp,
      },
      revision,
    })
  }, true)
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
      if (!conversation && (data === 'venueHome' || data === 'venueResume')) {
        window.dispatchEvent(new Event(data === 'venueHome' ? 'odyssey:venue-home' : 'odyssey:venue-resume'))
        return
      }
      if (conversation && data?.venueHome === true) {
        document.documentElement.setAttribute('data-venue-home', '')
        window.dispatchEvent(new Event('odyssey:venuechange'))
        return
      }
      if (data?.theme === 'light' || data?.theme === 'dark') {
        applyTheme(data.theme)
        return
      }
      if (data?.venue === 'office' || data?.venue === 'mcdonalds' || data?.venue === 'theater') {
        if (conversation) document.documentElement.removeAttribute('data-venue-home')
        document.documentElement.dataset.odysseyVenue = data.venue
        window.dispatchEvent(new Event('odyssey:venuechange'))
        return
      }
      if (canProject && data?.projectDrop && data.revision === revision) {
        window.dispatchEvent(new CustomEvent('odyssey:screen-drop', { detail: data.projectDrop }))
        return
      }
      if (!conversation && data?.officeVoice && data.revision === revision) {
        window.dispatchEvent(new CustomEvent('odyssey:office-voice', { detail: data.line }))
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
  const projection = canProject ? {
    async project(command: object) {
      const { status, body } = await request({ action: 'theater', command })
      if (status !== 200) throw Error(String(body.error || '放映内容暂不可用。'))
      return body.projection
    },
    screen(points: number[]) { send({ screen: points, revision }) }
  } : undefined
  Object.defineProperty(window, conversation ? 'officeConversation' : 'digitalOffice', {
    value: Object.freeze(
      conversation ? { onOffice: register } : { request, remember, projection, onPane: register, showPane: () => send('show') },
    ),
  })
}

const conversationRoot = '#odyssey-right-workspace-panel [data-research-conversation-panel]'
const restricted =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'"
const closed = { status: 401, body: { error: '当前办公室已切换。' } }
const unavailable = { status: 503, body: { error: '暂时无法连接主智能体。' } }

function sandbox(doc: Document, source: string, conversation: boolean, loaded: () => void, projection = false) {
  const win = doc.defaultView!
  const nonce = win.crypto.randomUUID()
  const frame = doc.createElement('iframe')
  const { port1, port2 } = new win.MessageChannel()
  frame.sandbox.add('allow-scripts')
  frame.referrerPolicy = 'no-referrer'
  frame.title = conversation ? '数字易方达对话' : '数字易方达 · 选择场景'
  frame.dataset.digitalOffice = conversation ? 'conversation' : 'scene'
  frame.style.cssText =
    'display:block;border:0;width:100%;height:100%;min-width:0;min-height:0;flex:1;background:transparent'
  let theme = workspaceColorScheme(doc)
  frame.style.colorScheme = theme
  const boot = `(${installOfficePort.toString()})(${JSON.stringify(nonce)},${conversation},"${theme}","${preferredVenue(win)}",${projection})`
  // Local files selected by the viewer are blob URLs owned by the scene.
  // Keep both sandbox documents offline and the chat frame media-free.
  const policy = conversation ? restricted : restricted + '; media-src blob:'
  frame.srcdoc = source.replace(
    '<head>',
    () =>
      '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '"><script>' + boot + '</script>',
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

export { OfficeDrafts }

type OfficeJob = {
  officeSession?: string
  created: number
  reportedAt?: number
  assignedAt?: number
  interventions?: { at: number }[]
  discussion?: { answeredAt?: number }[]
  target: string
  intent?: string
  text: string
  round?: string
  writing?: boolean
  paused?: boolean
  parts: { status: string; agent: { id: string; name: string }; answeredAt?: number }[]
}

const pending = (job: OfficeJob, status: string) =>
  !job.paused && (job.round === 'discussion' || job.round === 'minutes' || ['queued', 'sending', 'waiting'].includes(status))

// The sidebar gets metadata before the 3D office is opened. Text, recipients
// and meeting notes are restored only after a fresh, account-bound attach.
export class OfficeSessions {
  private drafts = new Map<string, OfficeDrafts>()
  private saved = new Map<string, DigitalOfficeRow>()
  private version = ''
  private jobs: OfficeJob[] = []
  private sidebar = '[]'
  constructor(
    private readonly changed: () => void = () => {},
    private readonly save?: (id: string, version: string, draft: OfficeDraftRecord) => void,
  ) {}
  list(rows: DigitalOfficeRow[]) {
    this.saved = new Map(rows.map(row => [row.id, row]))
    this.publish()
  }
  // Stable scalar for React's external store across Electron's context bridge.
  // Never project unsent text, private messages, recipients or meeting notes.
  get sidebarSnapshot() { return this.sidebar }
  private publish = () => {
    const ids = new Set([...this.saved.keys(), ...this.drafts.keys(), ...this.jobs.map(job => job.officeSession)])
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
    this.saved.clear()
    for (const drafts of this.drafts.values()) drafts.clear()
    this.drafts.clear()
    this.jobs = []
    this.version = ''
    this.publish()
  }
  forSession(id: string) {
    let drafts = this.drafts.get(id)
    if (!drafts) {
      const slot = new OfficeDrafts(() => {
        if (slot !== this.drafts.get(id)) return
        if (id && this.version) this.save?.(id, this.version, slot.record())
        this.publish()
      })
      this.drafts.set(id, drafts = slot)
    }
    return drafts
  }
  label(id: string) {
    const tasks = this.jobs.filter(job => job.officeSession === id)
    const drafts = this.drafts.get(id)
    if (!drafts && !tasks.length) return this.saved.get(id)
    const team = tasks.find(job => job.target === '*')
    const peer = tasks[0]?.parts[0]?.agent
    const title = team?.intent === 'delegate' ? '给我的分身的任务' : team?.text.replace(/\s+/g, ' ').trim().slice(0, 48) ||
      (peer ? '与' + peer.name + '的对话' : '新会话')
    const active = tasks.some(job => job.writing || job.parts.some(p => pending(job, p.status)))
    const status = active ? '进行中' : tasks.some(job=>job.paused) ? '可继续' : drafts?.hasDraft ? '草稿' : undefined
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
      if (this.version) this.clear()
      this.version = body.version
    }
    if (restore && Array.isArray(body.rows))
      this.saved = new Map((body.rows as DigitalOfficeRow[]).map(row => [row.id, row]))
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
    const { rows: _rows, savedDraft, ...state } = body
    const result: Record<string, unknown> = { ...state, jobs, elsewhere: Array.from(elsewhere) }
    if (restore && savedDraft) result.savedDraft = savedDraft
    this.forSession(id).bind(result, restore)
    delete result.savedDraft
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
  theater?: TheaterService,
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
    [data-theater-drop] { background:#65cee342; -webkit-app-region:no-drag; }
    [data-theater-drop][data-over] { background:#64d6e674; }
    body:has([data-theater-drop][data-over]) > .knowledge-pointer-drag-preview { opacity:0; }
    [data-theater-drop] span {
      pointer-events:none; white-space:nowrap; position:absolute; transform:translate(-50%,-50%);
      padding:8px 14px; color:#fff; font-size:13px; font-weight:550; border-radius:9px;
      background:#172632dc; box-shadow:0 2px 10px #10252f22;
    }
    .od-app-factory .af-header .im-office-voice {
      order:4; display:grid; place-items:center; width:30px; height:30px; padding:0; flex:0 0 30px;
      background:transparent; color:var(--af-muted); border:0; cursor:pointer; border-radius:7px;
    }
    .od-app-factory .af-header .im-office-voice:hover { background:var(--af-control); color:var(--af-text); }
    .od-app-factory .af-header .im-office-voice:focus-visible { outline:2px solid var(--af-focus); }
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
  const scene = sandbox(doc, pages.html, false, connect, !!theater)
  // Keep both existing documents, their drafts and the active task connected.
  // Only remember a choice after the renderer confirms the new floor.
  let entered: Venue | undefined
  const projection = theater && mountTheaterHost(scene.frame, theater,
    () => active() && entered === 'theater', () => sessionId,
    projectDrop => scene.port.postMessage({projectDrop, revision}))
  const venueSwitch = settings
    ? mountVenueSwitch(
        doc,
        settings.topbar,
        preferredVenue(win),
        (venue) => { if (active()) scene.port.postMessage({ venue }) },
        () => {
          if (!active()) return
          scene.frame.focus({ preventScroll: true })
          scene.port.postMessage('venueHome')
        },
        false,
        async (venue, expected) => {
          const scope = sessionId, attempt = revision
          if (!active()) throw Error('当前场景已关闭。')
          const result: OfficeReply = await request({
            action: 'set-presence', officeSession: scope, venue, revision: expected,
          }).catch(() => unavailable)
          if (!active() || attempt !== revision) return
          // This controls the account's presence, independently of which
          // scene is being visited. Apply the authoritative roster via status.
          if (result.status === 200) venueSwitch?.locate(result.body.presence as Presence)
          scene.port.postMessage('profileChanged')
          if (result.status !== 200) throw Error(String(result.body.error || '无法确认分身位置。'))
          if ((result.body.presence as Presence)?.venue !== venue)
            throw Error('分身位置已在其他设备上更新。')
        },
      )
    : undefined
  const voice = new OfficeVoice(doc,settings?.topbar,active,line => {
    if (active()) scene.port.postMessage({ officeVoice:true, revision, line })
  })
  let twin: ReturnType<OfficeSettings> | undefined
  let owner: string | undefined
  // Use the authenticated office roster, never a peer ID supplied by a frame.
  const bindSettings = (id?: string) => {
    voice.bind(id)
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
    if (data?.venueHome === true) {
      if (active()) {
        projection?.reset()
        entered = undefined
        venueSwitch?.hide()
        scene.frame.title = '数字易方达 · 选择场景'
        right?.port.postMessage({ venueHome: true })
      }
      return
    }
    if (data?.venueReady === 'office' || data?.venueReady === 'mcdonalds' || data?.venueReady === 'theater') {
      if (active()) {
        const venue: Venue = data.venueReady
        if (entered === 'theater' && venue !== entered) projection?.reset()
        entered = venue
        venueSwitch?.reflect(venue)
        scene.frame.title = '数字易方达 · ' + venueNames[venue]
        right?.port.postMessage({ venue })
      }
      return
    }
    if (data?.revision !== revision) {
      if (Number.isSafeInteger(data?.id)) scene.port.postMessage({ id: data.id, result: closed })
      return
    }
    // The first paint can precede venueReady. A stationary camera only sends
    // these bounds once. Cache them now, keeping file access and drops gated
    // by the theater host's active venue check.
    if (data?.screen && active()) {
      projection?.screen(data.screen)
      return
    }
    if (data?.screenRelease && entered === 'theater' && active()) {
      projection?.screenRelease(data.screenRelease)
      return
    }
    if (data?.localDraft) {
      if (active()) currentDrafts().write(data.localDraft.target, data.localDraft.text, data.localDraft.members)
      return
    }
    if (!Number.isSafeInteger(data?.id) || typeof data.data?.action !== 'string') return
    if (data.data.action === 'theater') {
      const rev = revision
      let result: OfficeReply = closed
      if (projection && entered === 'theater' && active()) {
        try {
          result = { status: 200, body: { projection: await projection.request(data.data.command) } }
        } catch (err) {
          const message = (err instanceof Error ? err.message : '').replace(/^Error invoking remote method '[^']+': (?:Error: )?/u, '')
          result = { status: 400, body: { error: /^[\u3400-\u9fffA-Z][^/\\\n]{1,110}$/u.test(message) ? message : '内容暂时无法放映，请重试或选择其他文件。' } }
        }
      }
      if (!disposed) scene.port.postMessage({id: data.id, result: active() && rev === revision && entered === 'theater' ? result : closed})
      return
    }
    // The office engine validates a whisper against a single named
    // recipient and the exact text. Bulk and meeting actions stay here.
    const needsConfirmation = ['send', 'feedback', 'advance', 'retry', 'suggest', 'summarize', 'stop', 'resume'].includes(data.data.action)
    const scope = sessionId
    const attempt = revision
    const drafts = currentDrafts()
    let result: OfficeReply = !active() || ['sidebar', 'save-draft', 'set-presence'].includes(data.data.action)
      ? closed
      : needsConfirmation && !visible()
        ? { status: 409, body: { error: '请打开右侧对话，核对此操作。' } }
        : await request({ ...data.data, officeSession: scope, switching: attempt > 0 && !lastSnapshot }).catch(() => unavailable)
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
        venueSwitch?.locate()
        bindSettings()
      } else if (result.status === 200) {
        if (Array.isArray(result.body.agents)) {
          const {posted,...snapshot} = result.body
          const continued = (data.data.action === 'resume' || data.data.action === 'retry') &&
            Array.isArray(lastSnapshot?.jobs) ? lastSnapshot.jobs.find(job =>
              (job.officeSession ?? '') === sessionId && job.id === data.data.id) : undefined
          // A delayed poll must not undo a newer roster after a move.
          if (!lastSnapshot || data.data.action === 'attach' ||
              Number(result.body.changed) >= Number(lastSnapshot.changed)) lastSnapshot = snapshot
          result = { ...result, body: sessions.project(lastSnapshot, sessionId, data.data.action === 'attach') }
          const self = (result.body.agents as {id: string; mine: boolean}[]).find(agent => agent.mine === true)
          venueSwitch?.locate(result.body.presence as Presence | undefined)
          bindSettings(typeof result.body.selfId === 'string' ? result.body.selfId :
            typeof self?.id === 'string' ? self.id : undefined)
          voice.update(result.body,posted,{attached:data.data.action === 'attach',continued})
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
      if (right && visible() && (data?.data?.action === 'close' || data?.data?.action === 'focus' ||
          data?.data?.action === 'locate' || (data?.thread?.type === 'click' && data.thread.focusScene))) {
        if (!entered) scene.port.postMessage('venueResume')
        focusFrame(right.frame, scene.frame)
      }
      if (data?.ready || visible()) a.port1.postMessage(data)
      else if (Number.isSafeInteger(data?.serial))
        b.port1.postMessage({ kind: 'result', serial: data.serial, error: '请展开右侧对话。' })
    }
    announce()
    scene.port.postMessage('link', [a.port2])
    right.port.postMessage(entered ? { venue: entered } : { venueHome: true })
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
    voice.clear()
    projection?.reset()
    sessionId = id
    if (!mounted) return mountScene()
    // Invalidate both old message ports before publishing new text. A late
    // receipt may still settle the draft in its own slot, never in the new one.
    unlink()
    lastSnapshot = undefined
    scene.port.postMessage({ officeSwitch: true, revision: ++revision })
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
    if (mounted || !sessionId || !active() || !container.clientWidth || !container.clientHeight) return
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
      venueSwitch?.dispose()
      voice.dispose()
      projection?.dispose()
      scene.dispose()
      style.remove()
    },
  }
}
