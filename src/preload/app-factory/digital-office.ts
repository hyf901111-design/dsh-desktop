import {findItem,itemPrice,isHouseStyle} from '../../shared/town-decor'
import {readFloor,kitOf} from '../../shared/town-floor'
import { readWallet } from '../../shared/town-points'
import { officeRoom, type OfficeRoom } from '../../../packages/digital-efund/tools/seating.mjs'
import { preferredVenue, rememberVenue, venueNames, type Venue } from '../../../packages/digital-efund/src/venue-switch'
import { chatHistory, type ChatHistory, type ChatWelcome } from '../../../packages/digital-efund/src/chat-history'
import type { Identity } from '../../../packages/digital-efund/src/identity'
import type { mountOfficeComposer } from '../messaging/office-composer'
import type { CommunityChat } from '../messaging/community-chat'
import { mountTownPoints } from './town-points'
import type { TownComputerStop, mountTownComputers } from './town-computer'
import type { ComputerFlight } from '../../../packages/digital-efund/src/computer-flight'
import { mountGuard } from './town-guard'
import { OfficeVoice } from './digital-office-voice'
import { theaterNarration } from './theater-narration'
import { theaterAudio } from '../../../packages/digital-efund/src/live-audio'
import { mountTheaterHost, type TheaterService } from './theater-host'
import { bindTheaterScene } from './agent-theater'
import type { TownHomes } from '../../../packages/digital-efund/src/resident'
import type { LibraryMount } from './library-catalog'
import { OfficeDrafts, type MeetingNote, type OfficeDraftRecord } from '../../shared/digital-office-drafts'
import type { DigitalOfficeRow } from '../../../scripts/lib/digital-office-sidebar.mjs'
import type { GroupStatus, OfficePages, OfficeReply, OfficeRequest, StudioAgent } from '../../shared/digital-office'
import { workspaceColorScheme } from '../workspace-surface-host'

type Theme = ReturnType<typeof workspaceColorScheme>
export type OfficeSettings = (
  topbar: HTMLElement,
  accountId: string,
  current: () => boolean,
  dark: boolean,
  saved: (createdId?: string) => void,
  voice: HTMLElement,
) => {
  theme: (dark: boolean) => void
  editSubagent?: (id: string) => void
  createSubagent?: () => void
  dispose: () => void
}
export type OfficeControls = { mount: OfficeSettings; composer?: typeof mountOfficeComposer; direct?: CommunityChat['open'] }

// Serialized with the built-in document. A port is handed in by the trusted
// parent on first load, never via a shared top-level RPC listener.
function installOfficePort(nonce: string, conversation: boolean, initialTheme: Theme, initialLocale: 'zh' | 'en', initialVenue: Venue, canProject: boolean, liveStage: boolean, canChat: boolean, pinnedPoints: boolean, canUseComputer: boolean, returning: 'office' | 'home' | undefined, screenScale: number) {
  // Run in the head, before styles or the WebGL renderer pick a palette.
  const applyTheme = (theme: Theme) => {
    const root = document.documentElement
    if (root.dataset.odysseyTheme === theme) return
    root.dataset.odysseyTheme = theme
    root.style.colorScheme = theme
    window.dispatchEvent(new Event('odyssey:themechange'))
  }
  document.documentElement.dataset.odysseyLocale = initialLocale
  applyTheme(initialTheme)
  document.documentElement.dataset.odysseyVenue = initialVenue
  if (pinnedPoints) document.documentElement.setAttribute('data-town-points', '')
  if (!conversation) window.addEventListener('odyssey:venue-home-opened', () => send({ venueHome: true }))
  let host: MessagePort | undefined
  const queued: (object | 'show')[] = []
  let serial = 0, revision = 0
  let trackingPointer = false
  const waiting = new Map<number, (value: OfficeReply) => void>()
  const send = (data: object | 'show') => {
    if (host) host.postMessage(data)
    else queued.push(data)
  }
  if (!conversation) window.addEventListener('odyssey:town-market-closed', () => send({ marketClosed: true, revision }))
  if (!conversation) window.addEventListener('odyssey:town-presented', () => send({ townPresented: true, revision }), { once: true })
  if (liveStage && !conversation) {
    window.addEventListener('odyssey:agent-talk-ready', () => send({ agentTalkReady: true }), { once: true })
    window.addEventListener('odyssey:agent-talk-result', event =>
      send({ agentTalkResult: (event as CustomEvent).detail, revision }))
  }
  if (!conversation) window.addEventListener('odyssey:venue-ready', (event) => {
    const venue = (event as CustomEvent).detail
    if (venue === 'office' || venue === 'mcdonalds' || venue === 'theater' || venue === 'library')
      send({ venueReady: venue, flat: !!document.getElementById('town-2d-room') })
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
  // One physical click or Enter authorizes a single action. Bind a post to
  // the exact draft on screen. Completing an @ or composing text never posts.
  let gesture: { action: string; text?: string } | undefined
  function authorize(action: string, text?: string) {
    const token = { action, text }
    gesture = token
    setTimeout(() => { if (gesture === token) gesture = undefined }, 0)
  }
  if (!conversation) document.addEventListener('click', event => {
    if (!event.isTrusted || !(event.target instanceof Element)) return
    const confirmation = event.target.closest<HTMLButtonElement>('#hills-build[open] #hills-confirm')
    if (confirmation && !confirmation.disabled) {
      authorize('build-home', JSON.stringify([confirmation.dataset.org, Number(confirmation.dataset.lot),confirmation.dataset.style]))
      return
    }
    const save = event.target.closest<HTMLButtonElement>('#hills-editor[open] #hills-save')
    if (save && !save.disabled) {
      const {org,lot,version,floor} = save.dataset
      authorize('furnish-home', JSON.stringify([org, Number(lot),Number(version),floor]))
      return
    }
    const decorate = event.target.closest<HTMLButtonElement>('#hills-market[open] #hills-decorate')
    if (decorate && !decorate.disabled) {
      const {org,lot,sku,price,version} = decorate.dataset
      authorize('decorate-home',JSON.stringify([org,Number(lot),sku,Number(price),Number(version)]))
      return
    }
    const upgrade = event.target.closest<HTMLButtonElement>('#hills-market[open] #hills-upgrade')
    if (upgrade && !upgrade.disabled) {
      authorize('upgrade-home', upgrade.dataset.level)
      return
    }
    if (canChat && event.button === 0 && event.target.matches('#hills-view[open][data-level="house"]:not([data-checking]) #hills-host:not([hidden])')) {
      const door = document.querySelector<HTMLButtonElement>('#hills-view #hills-study:enabled:not([hidden])')
      if (door?.dataset.org && door.dataset.resident)
        send({ chatWith: door.dataset.resident, homeOrg: door.dataset.org, revision })
      return
    }
    const study = event.target.closest<HTMLButtonElement>('#hills-view[open] #hills-study')
    if (study && !study.disabled) {
      send({openStudy: {org:study.dataset.org, resident:study.dataset.resident}, revision})
      return
    }
    const button = event.target.closest<HTMLButtonElement>('#composer #send, #meeting-actions button, #talk-display button[data-command]')
    if (!button || button.disabled) return
    if (button.id === 'send') authorize('post', document.querySelector<HTMLTextAreaElement>('#composer #message')?.value)
    else if (button.id === 'speak') authorize('feedback')
    else if (button.dataset.command) authorize(button.dataset.command)
  }, true)
  if (!conversation) document.addEventListener('keydown', event => {
    if (!event.isTrusted || event.isComposing || event.keyCode === 229 || event.shiftKey || event.repeat ||
        event.key !== 'Enter' || !(event.target instanceof HTMLTextAreaElement)) return
    if (event.target.matches('#composer #message') && !document.querySelector('#quick-mentions:not([hidden])'))
      authorize('post', event.target.value)
    else if (event.target.matches('#meeting-actions #opinion') && !document.querySelector('#mentions:not([hidden])'))
      authorize('feedback')
  }, true)
  let restore: ((stop?: TownComputerStop) => void) | undefined
  const returnStop = returning && new Promise<TownComputerStop | undefined>(resolve => { restore = resolve })
  let supply: ((media: Record<string, string | Blob>) => void) | undefined
  const media = !conversation && new Promise<Record<string, string | Blob>>(resolve => { supply = resolve })
  function receive(event: MessageEvent) {
    if (!event.isTrusted || event.source !== parent || event.data !== nonce || event.ports.length !== 1) return
    window.removeEventListener('message', receive)
    host = event.ports[0]!
    host.onmessage = ({ data }) => {
      if (supply && data?.townMedia) {
        // A sandbox has an opaque origin. Create its URLs here so images
        // remain safe to read back in canvas and WebGL.
        const files: Record<string, string | Blob> = {}
        for (const [key, blob] of Object.entries(data.townMedia)) {
          if (!(blob instanceof Blob)) continue
          // These layers are only visible on the map. Give the scene the
          // compressed bytes so it can release decoded pixels on departure.
          const layer = /^assets\/venues\/(?:park-(?:base|near)|(?:office|theater|mcdonalds|library)(?:-roof)?)-(?:light|dark)\.webp$/.test(key)
          files[key] = layer || blob.type === 'video/webm' ? blob : URL.createObjectURL(blob)
        }
        window.addEventListener('pagehide', event => {
          if (!event.persisted) for (const url of Object.values(files))
            if (typeof url === 'string') URL.revokeObjectURL(url)
        })
        supply(files)
        supply = undefined
        return
      }
      if (data?.theme === 'light' || data?.theme === 'dark') {
        if (data.locale === 'zh' || data.locale === 'en') document.documentElement.dataset.odysseyLocale = data.locale
        applyTheme(data.theme)
        return
      }
      if (conversation) {
        if (data?.history) window.dispatchEvent(new CustomEvent('odyssey:office-history', { detail: data }))
        return
      }
      if (data === 'scene-pointer-left') {
        trackingPointer = false
        window.dispatchEvent(new Event('odyssey:scene-pointer-left'))
        return
      }
      if (restore && data?.computerReturn) {
        restore(data.revision === revision ? data.computerReturn : undefined)
        restore = undefined
        return
      }
      if (canUseComputer && data?.revision === revision && data.computerCancel === true) {
        window.dispatchEvent(new Event('odyssey:computer-cancel'))
        return
      }
      if (data?.townMarket === true && data.revision === revision) {
        window.dispatchEvent(new Event('odyssey:town-market'))
        return
      }
      if (data?.groupEdit && data.revision === revision) {
        if (data.groupEdit.submit) authorize('post', data.groupEdit.text)
        try {
          window.dispatchEvent(new CustomEvent('odyssey:office-edit', { detail: data.groupEdit }))
        } finally { gesture = undefined }
        return
      }
      if (canProject && !conversation && data?.reading && data.revision === revision) {
        window.dispatchEvent(new CustomEvent('odyssey:lectern-reading', {detail:data.reading}))
        return
      }
      if (liveStage && !conversation && data?.agentTalk && data.revision === revision) {
        window.dispatchEvent(new CustomEvent('odyssey:agent-talk', { detail: data.agentTalk }))
        return
      }
      if (liveStage && data?.stageIn && data.revision === revision) {
        window.dispatchEvent(new CustomEvent('odyssey:theater-live', {detail:data.stageIn}))
        return
      }
      if (canProject && data?.projectDrop && data.revision === revision) {
        window.dispatchEvent(new CustomEvent('odyssey:screen-drop', { detail: data.projectDrop }))
        return
      }
      if (!conversation && data?.studioChanged && data.revision === revision) {
        window.dispatchEvent(new CustomEvent('odyssey:studio-changed', { detail: data.createdId }))
        return
      }
      if (data?.homesExpired && data.revision === revision) {
        window.dispatchEvent(new Event('odyssey:homes-expired'))
        return
      }
      if (!conversation && data?.guardAction && data.revision === revision) {
        window.dispatchEvent(new CustomEvent('odyssey:guard-action', { detail: data.guardAction }))
        return
      }
      if (typeof data?.studyShelf === 'boolean' && data.revision === revision) {
        window.dispatchEvent(new CustomEvent('odyssey:study-shelf', {
          detail: {open:data.studyShelf, turn:data.deskTurn},
        }))
        return
      }
      if (typeof data?.readingDesk === 'boolean' && data.revision === revision) {
        window.dispatchEvent(new CustomEvent('odyssey:reading-desk', {
          detail: {open:data.readingDesk, turn:data.deskTurn, slot:data.shelfSlot},
        }))
        return
      }
      if (!conversation && data?.officeVoice && data.revision === revision) {
        window.dispatchEvent(new CustomEvent('odyssey:office-voice', { detail: data.line }))
        return
      }
      if (data?.officeScope) {
        revision = data.revision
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
      const command = data as Record<string, unknown>
      const authorized = !!gesture && gesture.action === command.action &&
        (command.action !== 'set-desk' || gesture.text === JSON.stringify(command.deskId)) &&
        (command.action !== 'build-home' || (typeof command.lot === 'number' &&
          gesture.text === JSON.stringify([command.org, command.lot,command.style]))) &&
        (command.action !== 'furnish-home' || gesture.text === JSON.stringify([command.org,command.lot,command.version,JSON.stringify(command.floor)])) &&
        (command.action !== 'decorate-home' || gesture.text === JSON.stringify([command.org,command.lot,command.sku,command.price,command.version])) &&
        (command.action !== 'upgrade-home' || (typeof command.level === 'number' && gesture.text === String(command.level))) &&
        (command.action !== 'post' || (typeof gesture.text === 'string' && gesture.text === command.text))
      if (authorized) gesture = undefined
      send({ id, data, revision, authorized })
    })
  const remember = (target: string, text: string, members?: string[]) => send({ localDraft: { target, text, members }, revision })
  const groupStatus = (status: GroupStatus) => send({ groupStatus: status, revision })
  const rememberNote = (note: MeetingNote) => send({ meetingNote: note, revision })
  // The 3D frame can point at a shelf during a real tap, never enumerate,
  // identify or open a file. All file interactions stay in the native host.
  let shelfGesture = 0
  if (!conversation) {
    // The scene hit-tests the geometry. Keep even category names in the
    // trusted desktop layer and only read the catalog on real interaction.
    let hovered: number | undefined
    const unhover = () => {
      if (hovered !== undefined) send({ libraryHover: null, revision })
      hovered = undefined
    }
    window.addEventListener('pointermove', event => {
      if (!event.isTrusted) return
      if (!trackingPointer && event.pointerType === 'mouse') {
        trackingPointer = true
        send({ scenePointer: true })
      }
      if (event.buttons || event.pointerType !== 'mouse' || !(event.target instanceof HTMLCanvasElement) ||
          event.target.id !== 'view' || document.documentElement.dataset.odysseyVenue !== 'library') return unhover()
      const slot = Number(event.target.dataset.libraryShelf)
      if (!Number.isInteger(slot)) return unhover()
      if (slot === hovered) return
      hovered = slot
      send({ libraryHover: { slot, x: event.clientX / innerWidth, y: event.clientY / innerHeight }, revision })
    })
    window.addEventListener('pointerout', unhover)
    window.addEventListener('blur', unhover)
    window.addEventListener('wheel', unhover, { passive: true })
    window.addEventListener('odyssey:venue-home-opened', unhover)
    window.addEventListener('odyssey:guard', e => send({ guard: (e as CustomEvent).detail, revision }))
    window.addEventListener('odyssey:leave-study', () => send({studyHide:true, revision}))
    window.addEventListener('odyssey:reading-ready', e => {
      const deskReady = (e as CustomEvent).detail
      if (Number.isSafeInteger(deskReady)) send({ deskReady, revision })
    })
    window.addEventListener('keydown', e => {
      if (e.isTrusted && e.key === 'Escape' && document.documentElement.hasAttribute('data-reading-desk'))
        send({ libraryHide:true, at:performance.timeOrigin + e.timeStamp, revision })
    })
    window.addEventListener('pointerdown', event => {
      unhover()
      if (event.isTrusted && document.documentElement.dataset.odysseyVenue === 'library')
        send({ libraryHide: true, at:performance.timeOrigin + event.timeStamp, revision })
    }, true)
    window.addEventListener('pointerup', event => {
      if (!event.isTrusted || event.button !== 0 || !event.isPrimary ||
          !(event.target instanceof HTMLCanvasElement) || event.target.id !== 'view' ||
          document.documentElement.dataset.odysseyVenue !== 'library') return
      shelfGesture = performance.timeOrigin + event.timeStamp
      setTimeout(() => { shelfGesture = 0 }, 0)
    }, true)
  }
  const library = (index: number) => {
    if (shelfGesture && Number.isInteger(index)) {
      send({ libraryLookup: index, at:shelfGesture, revision })
      shelfGesture = 0
    }
  }
  const projection = canProject ? {
    sendStage: liveStage ? (stageOut:object) => {
      if (host && document.documentElement.dataset.odysseyVenue === 'theater')
        host.postMessage({stageOut,revision},stageOut instanceof ArrayBuffer ? [stageOut] : [])
    } : undefined,
    async project(command: object) {
      const { status, body } = await request({ action: 'theater', command })
      if (status !== 200) throw Error(String(body.error || '放映内容暂不可用。'))
      return body.projection
    },
    screen(points: number[]) { send({ screen: points, revision }) }
  } : undefined
  // A map drag captures the pointer on the dialog. Use the original press
  // to identify the visitor, never the element under the release position.
  const handled = new WeakSet<Event>()
  // The sandbox can identify a figure or creation prop on a real click. All profile data,
  // authorization and writes stay in the host's existing settings editor.
  if (pinnedPoints && !conversation) window.addEventListener('click', event => {
    if (!event.isTrusted || event.button !== 0 || event.detail > 1 || handled.has(event) ||
        !(event.target instanceof Element) || document.documentElement.hasAttribute('data-computer')) return
    const button = event.target.closest<HTMLButtonElement>(
      '#hills-view[open][data-level="house"][data-studio]:not([data-checking]) > button:is([data-studio-edit],[data-studio-create]):enabled:not([hidden])'
    )
    if (!button || !button.isConnected) return
    handled.add(event)
    if (button.hasAttribute('data-studio-create')) send({ createStudioAgent: true, revision })
    else send({ editStudioAgent: button.dataset.studioEdit, revision })
  }, true)
  const deskGesture = canUseComputer ? (event: MouseEvent, desk: string | null) => {
    if (!(event instanceof MouseEvent) || !event.isTrusted || handled.has(event) || event.button !== 0 ||
        !(event.target instanceof Element) || !event.target.isConnected ||
        document.documentElement.dataset.odysseyVenue !== 'office' ||
        document.querySelector('#venue-home[open], html[data-computer]')) return false
    const button = event.target.closest<HTMLButtonElement>('button:enabled:not([hidden])')
    const tap = event instanceof PointerEvent && event.type === 'pointerup' && event.isPrimary &&
      event.target.matches('canvas#view') && desk !== null
    if (!tap && !(event.type === 'click' && button &&
        (desk === null ? button.id === 'office-leave-desk' :
          button.matches('#office-flex-desks button[data-desk]') && button.dataset.desk === desk))) return false
    handled.add(event)
    authorize('set-desk', JSON.stringify(desk))
    return true
  } : undefined
  // Bind a single real tap to its original screen before the camera moves.
  // The renderer spends this one-shot gesture only if the flight finishes.
  const computer = canUseComputer ? (event: MouseEvent, stop: object, ratio: number) => {
    if (!(event instanceof MouseEvent) || !event.isTrusted || handled.has(event) || event.button !== 0 ||
        !(event.target instanceof Element) || !event.target.isConnected || !Number.isFinite(ratio) || ratio <= 0) return
    const button = event.type === 'click' && event.target.closest<HTMLButtonElement>('button:enabled:not([hidden])')
    if ('desk' in stop) {
      if (document.documentElement.dataset.odysseyVenue !== 'office' || document.querySelector('#venue-home[open]')) return
      const tap = event instanceof PointerEvent && event.type === 'pointerup' && event.isPrimary &&
        event.target.matches('canvas#view')
      const ownDesk = button && button.id === 'office-use-desk' && button.dataset.occupied === stop.desk
      if (!tap && !ownDesk && !(button && button.matches('#office-computers button[data-desk]') && button.dataset.desk === stop.desk)) return
    } else if (!button || !button.matches('#hills-view[open][data-level="house"]:not([data-checking]) button[data-computer]') ||
        !('index' in stop) || button.dataset.computer !== String(stop.index)) return
    handled.add(event)
    const captured = structuredClone({ computerEnter: stop, ratio, revision })
    let used = false
    return (shot?: ComputerFlight) => {
      if (used || captured.revision !== revision) return
      used = true
      send({ ...captured, shot })
    }
  } : undefined
  const openPeer = canChat ? (event: MouseEvent | KeyboardEvent, scenePeer?: string) => {
    if (!event.isTrusted || handled.has(event) || !(event.target instanceof Element)) return
    if (scenePeer) {
      // The canvas has one hit target for the whole room. Only accept an
      // actual release from its tap handler, never a map drag or a UI click.
      if (!(event instanceof PointerEvent) || event.type !== 'pointerup' || event.button !== 0 ||
          !event.isPrimary || !event.target.matches('canvas#view') || document.querySelector('#venue-home[open]')) return
      handled.add(event)
      send({ chatWith: scenePeer, room: document.documentElement.dataset.odysseyVenue, revision })
      return
    }
    if (event instanceof KeyboardEvent
      ? event.type !== 'keydown' || event.isComposing || event.repeat || !['Enter', ' '].includes(event.key)
      : !(event instanceof MouseEvent) || event.button !== 0 ||
        (event.type !== 'pointerdown' && !(event.type === 'click' && !event.detail))) return
    const peer = event.target.closest<HTMLElement>('#venue-home[open]:not([aria-busy]) [data-peer]')
    if (!peer?.isConnected || !peer.dataset.peer) return
    handled.add(event)
    send({ chatWith: peer.dataset.peer, revision })
  } : undefined
  if (!conversation) Object.defineProperty(window, 'digitalOffice', {
    value: Object.freeze({ request, remember, rememberNote, groupStatus, projection, library, openPeer, computer, deskGesture, returning, returnStop, screenScale, media, showPane: () => send('show') }),
  })
}

const conversationRoot = '#odyssey-right-workspace-panel [data-research-conversation-panel]'
const restricted =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'"
const closed = { status: 401, body: { error: '当前办公室已切换。' } }
const unavailable = { status: 503, body: { error: '暂时无法连接主智能体。' } }

// Never put the map atlases and mascot video in every iframe's srcdoc.
// Only the installed pages are accepted here. A trip owns one set of Blobs
// and each fresh sandbox gets references through its private MessagePort.
const documents = new WeakMap<OfficePages, { html: string; files: Record<string, Blob> }>()
function mediaBytes(base64: string) {
  const typed = Uint8Array as Uint8ArrayConstructor & { fromBase64?: (input: string) => Uint8Array<ArrayBuffer> }
  if (typed.fromBase64) return typed.fromBase64(base64)
  const bytes = atob(base64)
  const binary = new Uint8Array(bytes.length)
  for (let i = 0; i < bytes.length; ++i) binary[i] = bytes.charCodeAt(i)
  return binary
}
function sceneDocument(pages: OfficePages) {
  const cached = documents.get(pages)
  if (cached) return cached
  const marker = '<script type="application/json" id="town-media">'
  const start = pages.html.indexOf(marker)
  if (start < 0) return { html: pages.html, files: undefined }
  const end = pages.html.indexOf('</script>', start)
  const files: Record<string, Blob> = {}
  const manifest: Record<string, string> = JSON.parse(pages.html.slice(start + marker.length, end))
  for (const [key, url] of Object.entries(manifest)) {
    const type = url.slice(5, url.indexOf(';'))
    const binary = mediaBytes(url.slice(url.indexOf(',') + 1))
    files[key] = new Blob([binary], { type })
  }
  const doc = { html: pages.html.slice(0, start) + pages.html.slice(end + '</script>'.length), files }
  documents.set(pages, doc)
  return doc
}

function sandbox(doc: Document, source: string, conversation: boolean, loaded: () => void, projection = false, live = false, canChat = false, pinnedPoints = false, canUseComputer = false, returning?: 'office' | 'home', screenScale = 1, previous?: HTMLIFrameElement) {
  const win = doc.defaultView!
  const nonce = win.crypto.randomUUID()
  const frame = previous ?? doc.createElement('iframe')
  const { port1, port2 } = new win.MessageChannel()
  frame.sandbox.add('allow-scripts')
  frame.referrerPolicy = 'no-referrer'
  frame.title = conversation ? '易方达小镇对话' : '易方达小镇 · 选择场景'
  frame.dataset.digitalOffice = conversation ? 'conversation' : 'scene'
  frame.style.cssText =
    'display:block;border:0;width:100%;height:100%;min-width:0;min-height:0;flex:1;background:transparent'
  let theme = workspaceColorScheme(doc)
  const language = () => doc.documentElement.dataset.odysseyLocale === 'en' ? 'en' : 'zh'
  let locale = language()
  frame.style.colorScheme = theme
  const boot = `(${installOfficePort.toString()})(${JSON.stringify(nonce)},${conversation},"${theme}","${locale}","${returning ? 'office' : preferredVenue(win)}",${projection},${live},${canChat},${pinnedPoints},${canUseComputer},${JSON.stringify(returning)},${screenScale})`
  // Local files selected by the viewer are blob URLs owned by the scene.
  // Keep both sandbox documents offline and the chat frame media-free.
  const policy = conversation ? restricted : restricted + '; media-src blob:'
  let page = source.replace(
    '<head>',
    () =>
      '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '"><script>' + boot + '</script>',
  )
  let ready = false
  function onLoad() {
    if (!frame.isConnected || !frame.contentWindow) return
    if (ready) {
      port1.close()
      return
    }
    frame.contentWindow.postMessage(nonce, '*', [port2])
    ready = true
    loaded()
  }
  function load() {
    frame.addEventListener('load', onLoad)
    frame.srcdoc = page
    page = ''
  }
  if (!previous) load()
  return {
    frame,
    load,
    port: port1,
    setAppearance(next: Theme) {
      const nextLocale = language()
      if (theme === next && locale === nextLocale) return
      locale = nextLocale
      theme = next
      frame.style.colorScheme = theme
      port1.postMessage({ theme, locale })
    },
    get ready() {
      return ready
    },
    dispose(handoff?: (frame: HTMLIFrameElement) => boolean) {
      frame.removeEventListener('load', onLoad)
      port1.onmessage = null
      port1.close()
      if (!ready) port2.close()
      if (ready && handoff?.(frame)) return
      frame.remove()
      // Drop the large document even if a pending reply still holds the
      // frame. Removing srcdoc while connected would start a navigation.
      frame.removeAttribute('srcdoc')
    },
  }
}

export { OfficeDrafts }

type OfficeJob = {
  id: string
  mode: string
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
  private parked = new Map<OfficeRoom, Map<string, OfficeDraftRecord>>()
  private venue?: OfficeRoom
  private saved = new Map<string, DigitalOfficeRow>()
  private version = ''
  private managedOwner = ''
  private jobs: OfficeJob[] = []
  private sidebar = '[]'
  constructor(
    private readonly changed: () => void = () => {},
    private readonly save?: (id: string, version: string, draft: OfficeDraftRecord) => void,
  ) {}
  list(rows: DigitalOfficeRow[], venue?: Venue) {
    // The bootstrap read may arrive after a newer attach, even in the same room.
    if (this.version || (this.venue && venue && venue !== this.venue)) return
    this.saved = new Map(rows.map(row => [row.id, row]))
    this.publish()
  }
  // Stable scalar for React's external store across Electron's context bridge.
  // Never project unsent text, private messages, recipients or meeting notes.
  get sidebarSnapshot() { return this.sidebar }
  hasLocalContent(id: string) {
    if (this.drafts.get(id)?.hasDraft || this.jobs.some(job => job.officeSession === id)) return true
    for (const room of this.parked.values()) {
      const draft = room.get(id)
      if (draft && (draft.texts.length || draft.note || draft.group)) return true
    }
    return false
  }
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
    this.parked.clear()
    this.clearView()
  }
  private clearView(publish = true) {
    this.venue = undefined
    this.saved.clear()
    for (const drafts of this.drafts.values()) drafts.clear()
    this.drafts.clear()
    this.jobs = []
    this.version = ''
    this.managedOwner = ''
    if (publish) this.publish()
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
    const saved = this.saved.get(id)
    const title = saved?.title && saved.title !== '新会话' ? saved.title :
      team?.intent === 'delegate' ? '给我的分身的任务' : team?.text.replace(/\s+/g, ' ').trim().slice(0, 48) ||
      (peer ? '与' + peer.name + '的对话' : '新会话')
    const active = tasks.some(job => job.writing || job.parts.some(p => pending(job, p.status)))
    const status = active ? '进行中' : tasks.some(job=>job.paused) ? '可继续' : drafts?.hasDraft ? '草稿' : undefined
    // A native session can predate this sign-in and does not record office
    // traffic. Count only local edits and events belonging to this session.
    let updatedAt = Math.max(drafts?.updatedAt ?? 0, saved?.updatedAt ?? 0)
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
    const owner = typeof body.selfId === 'string' ? body.selfId : ''
    let rebound: OfficeDraftRecord | undefined
    const venue = body.venue ? officeRoom(body.venue as Venue,
      typeof body.theaterOrg === 'string' ? body.theaterOrg : undefined) : undefined
    if (this.version !== body.version || venue !== this.venue) {
      if (this.version && venue && this.venue && venue !== this.venue && this.managedOwner === owner) {
        // Desktop storage supplies its own fresh rows and editors. Hosts
        // without storage keep a separate in-memory draft per venue.
        if (!Array.isArray(body.rows))
          this.parked.set(this.venue, new Map([...this.drafts].map(([key, slot]) => [key, slot.record()])))
        // Publish only after replacing the room state. An intermediate []
        // causes the native sidebar to briefly paint every row as 新会话.
        this.clearView(false)
      } else if (!restore && owner && owner === this.managedOwner) {
        // Only a change of participants inside the same room may rebind
        // the active editor. Validate the recipients against the new roster.
        rebound = this.drafts.get(id)?.record()
      } else if (this.version) {
        this.parked.clear()
        this.clearView(!owner || owner !== this.managedOwner)
      }
      this.version = body.version
      this.venue = venue
    }
    this.managedOwner = owner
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
    if (restore) {
      result.savedDraft = savedDraft
      if (venue && !Array.isArray(body.rows)) {
        for (const [key, record] of this.parked.get(venue) ?? []) {
          if (key === id) result.savedDraft = record
          else this.forSession(key).bind({version:body.version, agents:body.agents, savedDraft:record}, true)
        }
        this.parked.delete(venue)
      }
    } else if (rebound) result.savedDraft = rebound
    const slot = this.forSession(id)
    slot.bind(result, restore || !!rebound)
    const meeting = jobs.filter(job => job.mode === 'meeting').at(-1)
    if (meeting) result.meetingNote = slot.noteFor(meeting)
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
  settings?: OfficeControls & { topbar: HTMLElement },
  theater?: TheaterService,
  library?: LibraryMount,
  computers?: ReturnType<typeof mountTownComputers>,
) {
  const doc = container.ownerDocument,
    win = doc.defaultView!
  let disposed = false,
    frame = 0
  const active = () => !disposed && container.isConnected && current()
  let sessionId = doc.body.dataset.appFactoryChatSession ?? ''
  let revision = 0
  let lastSnapshot: Record<string, unknown> | undefined
  let history: ChatHistory = { lines: [] }
  const currentDrafts = () => sessions.forSession(sessionId)
  let panel: HTMLElement | undefined
  let right: ReturnType<typeof sandbox> | undefined
  let composer: ReturnType<typeof mountOfficeComposer> | undefined
  let visitors: Identity[] = []
  let direct: ReturnType<CommunityChat['open']> | undefined
  let peerId: string | undefined
  let peerHomeOrg: string | undefined
  function closeDirect() {
    direct?.dispose()
    direct = undefined
    peerId = peerHomeOrg = undefined
    panel?.removeAttribute('data-office-direct')
  }
  function syncDirect() {
    guard?.attach(panel, workspaceColorScheme(doc) === 'dark')
    if (!direct) return
    panel?.setAttribute('data-office-direct', '')
    direct.attach(panel, workspaceColorScheme(doc) === 'dark')
  }
  const tabSize = new win.ResizeObserver(syncDirect)
  let status: GroupStatus | undefined
  const style = doc.createElement('style')
  style.textContent = `
    [data-theater-drop] { background:#65cee342; -webkit-app-region:no-drag; }
    [data-theater-drop][data-over] { background:#64d6e674; }
    body:has([data-theater-drop][data-over]) { --odyssey-theater-drop:on; }
    @container style(--odyssey-theater-drop:on) {
      :root body > .knowledge-pointer-drag-preview { opacity:0; }
    }
    [data-theater-drop] span {
      pointer-events:none; white-space:nowrap; position:absolute; transform:translate(-50%,-50%);
      padding:8px 14px; color:#fff; font-size:13px; font-weight:550; border-radius:9px;
      background:#172632dc; box-shadow:0 2px 10px #10252f22;
    }
    [data-research-conversation-panel][data-office-conversation] > [data-conversation-scroll],
    [data-research-conversation-panel][data-office-conversation] > .sRp_selectionAction,
    [data-research-conversation-panel][data-office-conversation] > .sRp_sourceMessageStatus { display:none!important }
    [data-research-conversation-panel][data-office-conversation][data-research-active=true] {
      flex-direction:column; grid-template-rows:minmax(0,1fr) auto!important;
    }
    [data-research-conversation-panel][data-office-conversation] > iframe[data-digital-office] { grid-area:1/1; }
    /* Chromium may keep stale cross-process hit regions for a few frames.
       Hand off as soon as the pointer or keyboard enters the composer,
       returning scrolling to the transcript when the pointer moves back. */
    [data-office-conversation]:is(:has(.im-office-composer:hover),:has(.im-office-composer .im-popover),
        :not(:hover):has(.im-office-composer:focus-within))
      > iframe[data-digital-office=conversation] { pointer-events:none }
    [data-office-lobby] > .im-office-composer,
    :is([data-office-direct],[data-office-guard]) > :is(iframe[data-digital-office],.im-office-composer),
    [data-research-conversation-panel][data-research-active=false] > :is(iframe[data-digital-office],.im-office-composer,.im-community-chat,#hills-guard) {display:none!important}
  `
  function publishTranscript() {
    const lobby = !entered && !!settings?.direct
    panel?.toggleAttribute('data-office-lobby', lobby)
    if (active() && right?.ready) {
      // Do not expose the preloaded or last visited room in the lobby.
      const visible = entered && lastSnapshot?.venue === entered
      const transcript = visible ? history : { lines: [] }
      let welcome: ChatWelcome | undefined
      if (!transcript.lines.length) {
        const agents = (lastSnapshot?.agents ?? []) as Identity[]
        const self = agents.find(person => person.mine)
        const roster = visible ? agents : lobby ? visitors : []
        const peers = roster.filter(person => !person.mine && person.id !== self?.id)
        const people = self && (visible || lobby) ? [self, ...peers] : peers
        welcome = {
          mode: lobby ? 'map' : visible && self ? 'room' : 'preview',
          faces: people.slice(0, 3).map(({ id, character, appearance }) => ({ id, character, appearance })),
        }
      }
      right.port.postMessage({ history: transcript, revision, welcome })
    }
  }
  function publishHistory() {
    publishTranscript()
    renderComposer()
  }
  function renderComposer() {
    if (!composer || !active()) return
    const snapshot = entered && lastSnapshot?.venue === entered ? lastSnapshot : undefined
    composer.render({
      session: sessionId, text: snapshot ? currentDrafts().groupText() : '', dark: workspaceColorScheme(doc) === 'dark',
      inVenue: !!entered, agents: snapshot ? snapshot.agents as Identity[] : [],
      status: snapshot && status?.version === snapshot.version ? status : undefined,
    })
  }
  function editGroup(scope: string, version: string, text: string, submit: boolean) {
    if (!active() || !entered || scope !== sessionId || lastSnapshot?.venue !== entered || version !== lastSnapshot.version ||
        status?.phase === 'busy' || text.length > 7600 || panel?.dataset.researchActive !== 'true') return
    const drafts = currentDrafts()
    if (submit && (!composer?.visible() || drafts.groupText() !== text || status?.phase !== 'ready')) return
    if (!submit) drafts.write('@broadcast', text)
    scene.port.postMessage({ groupEdit: { text, version, submit }, revision })
    renderComposer()
  }
  // Start directly at the verified destination. Do not wait for a painted
  // town map before providing the bookmark to the scene.
  let returnTo = computers?.takeReturn()
  function releaseDesk() {
    if (entered === 'office' && (lastSnapshot?.presence as {flex?: unknown})?.flex)
      void request({ action: 'release-desk', officeSession: sessionId }).catch(() => {})
  }
  // Read the current roster while the returning house parses its scene.
  // Only the first matching request of this mount may consume that read.
  let returningHomes: { org?: string; revision: number; reply: Promise<OfficeReply> } | undefined
  const source = sceneDocument(pages)
  const vacant = returnTo?.previous ? undefined : computers?.takeVacant()
  const previous = returnTo?.previous ?? vacant?.frame
  const scene = sandbox(doc, source.html, false, () => {
    // On a busy machine the sandbox process itself can take longer than
    // the fallback. Never remove the wordmark over an empty document.
    // Once loaded, reveal a failed WebGL startup's own error if needed.
    if (opening) revealTimeout = win.setTimeout(revealTown, 15000)
    if (returnTo?.stop) scene.port.postMessage({ computerReturn: returnTo.stop, revision })
    reconcileLobbyPanel()
    mountTab()
  }, !!theater, !!theater?.connect, !!settings?.direct, !!settings, !!computers,
  returnTo?.stop && ('desk' in returnTo.stop ? 'office' : 'home'), computers?.sceneScale, previous)
  if (source.files) scene.port.postMessage({ townMedia: source.files })
  // Keep both existing documents, their drafts and the active task connected.
  // Only remember a choice after the renderer confirms the new floor.
  let entered: Venue | undefined
  let catalog: ReturnType<LibraryMount> | undefined
  let deskTurn = 0
  const reading = () => active() && entered === 'library'
  let neighborhood: TownHomes | undefined
  // Keep the actual venue and its presentation connected under the market.
  // Only a click in the native header can open this scope. No build, study,
  // furniture edit or purchase gesture is delegated by that click.
  let marketVenue: Venue | undefined
  const canShop = () => !entered || marketVenue === entered
  const points = settings && mountTownPoints(settings.topbar, () => {
    if (!active() || !mounted || !sessionId) return
    endGuard()
    catalog?.hide()
    marketVenue = entered
    scene.port.postMessage({ townMarket: true, revision })
  })
  function refreshVenueBalance() {
    if (!points || !entered || !active() || marketVenue) return
    const order = ++homesRead
    const venue = entered
    void request({ action: 'homes' }).then(reply => {
      if (order !== homesRead || !active() || entered !== venue || marketVenue) return
      if (reply.status === 200) points.update(reply.body.wallet)
      else if (reply.status === 401 || reply.status === 403) points.update()
    }).catch(() => { /* keep the last verified balance for this account */ })
  }
  // The map, homes and market already poll; in a venue only re-read on
  // a knowledge change so library uploads also refresh the pinned amount.
  let pointsTimer = 0
  function onKnowledgeChanged() {
    win.clearTimeout(pointsTimer)
    if (entered && !marketVenue) pointsTimer = win.setTimeout(refreshVenueBalance, 480)
  }
  doc.addEventListener('sherlock:knowledge-changed', onKnowledgeChanged)
  let guard: ReturnType<typeof mountGuard> | undefined
  let restoreGuardPanel = false
  let guardPanelSeen = false
  function endGuard(notify = true, restore = true) {
    if (!guard) return
    const { ticket } = guard
    guard.dispose()
    guard = undefined
    if (notify && !disposed) scene.port.postMessage({ revision, guardAction: { op:'close', ticket } })
    if (restoreGuardPanel && restore) {
      lobbyPanelRequested = false
      hidePane()
    }
    guardPanelSeen = restoreGuardPanel = false
  }
  // Keep a single verified roster outside of the scene for computer labels.
  // Neither a name supplied by the frame nor the owner's own name is a fallback.
  let studio: { org?: string; resident: string; lot: number; mine: boolean; agents: StudioAgent[] } | undefined
  let studioRead = 0
  let studioTimer = 0
  function onMessagingChanged() {
    if (!studio?.mine || !active()) return
    // The chat service can emit several changes during one profile save.
    win.clearTimeout(studioTimer)
    studioTimer = win.setTimeout(() => {
      if (studio?.mine && active() && !entered) scene.port.postMessage({ studioChanged: true, revision })
    }, 220)
  }
  doc.addEventListener('sherlock:messaging-changed', onMessagingChanged)
  let homesRead = 0
  let study: {org?:string; resident:string} | undefined
  function leaveLibrary() {
    const previous = catalog
    catalog = undefined
    study = undefined
    previous?.dispose()
  }
  function forgetHomes() {
    marketVenue = undefined
    endGuard()
    homesRead++
    studioRead++
    studio = undefined
    neighborhood = undefined
    if (study) leaveLibrary()
  }
  function openStudy(org: unknown, resident: unknown) {
    if (!active() || entered || study || (org !== undefined && typeof org !== 'string') || typeof resident !== 'string' ||
        !library || !neighborhood || neighborhood.organization?.id !== org) return
    const home = neighborhood.homes.find(h => h.id === resident && (org || (h.mine && !neighborhood!.organizations.length)))
    if (!home) return
    const visit = {org, resident}
    study = visit
    const browsing = () => active() && !entered && study === visit
    const shelf = library(container, browsing)
    catalog = shelf
    shelf.onDesk(open => {
      scene.port.postMessage({studyShelf:open, revision, deskTurn:++deskTurn})
      if (!open && study === visit) {
        study = undefined
        catalog = undefined
        queueMicrotask(() => shelf.dispose())
      }
    })
    shelf.study({owner:home.owner, mine:!!home.mine, async access() {
      const reply = await request({action:'study-catalog', org, resident})
      if (!browsing() || reply.status !== 200 || reply.body.mine !== !!home.mine || !Array.isArray(reply.body.shares)) {
        if (browsing() && (reply.status === 401 || reply.status === 403)) {
          forgetHomes()
          scene.port.postMessage({homesExpired:true, revision})
        }
        throw Error('无法读取书房。')
      }
      return {mine:reply.body.mine === true, shares:reply.body.shares as string[]}
    }})
  }
  // Chat-only theater visits must never subscribe to a live projection
  // or count as viewers, including after a roster refresh.
  const watching = () => active() && entered === 'theater' && !scene.frame.hasAttribute('data-town-2d')
  let canProject = !theater?.connect, audience = false
  let soundEpoch = 0
  const narrator = theater && theaterNarration(doc, {
    active: () => watching() && canProject,
    speaker: () => voice.speaker(lastSnapshot?.agents),
    speaking: on => voice.setReading(on),
    changed: reading => {
      if (watching()) scene.port.postMessage({reading, revision})
    },
    send: samples => {
      if (stage && soundEpoch && canProject) stage.postMessage(theaterAudio(soundEpoch, samples))
    },
  })
  const projection = theater && mountTheaterHost(scene.frame, theater,
    watching, () => sessionId,
    projectDrop => scene.port.postMessage({projectDrop, revision}),
    () => audience,
    () => scene.port.postMessage({stageIn:{type:'notice',reason:'occupied'},revision}), narrator)
  let stage: MessagePort | undefined
  let rejected: {version: unknown} | undefined
  let stageWatch: number | undefined
  let agentTalkReady = false
  const agentTalk = theater?.profile && theater.connect && projection ? bindTheaterScene({
    profile: theater.profile, session: () => sessionId,
    active: () => active() && !!scene.frame.clientWidth && !!scene.frame.clientHeight,
    ready: () => agentTalkReady && scene.ready,
    sharedStage: org => watching() && !!stage && lastSnapshot?.venue === 'theater' &&
      (!org || !lastSnapshot.theaterOrg || lastSnapshot.theaterOrg === org),
    register: projection.registerTalk,
    send: command => scene.port.postMessage({ agentTalk: command, revision }),
  }) : undefined
  function disconnectStage() {
    agentTalk?.leave()
    soundEpoch = 0
    narrator?.stop()
    rejected=undefined
    if (stage && canProject) projection?.reset()
    canProject=!theater?.connect
    audience=false
    win.clearInterval(stageWatch)
    stageWatch=undefined
    stage?.postMessage({op:'exit'})
    stage?.close()
    stage=undefined
  }
  function connectStage() {
    if (!theater?.connect || stage || !watching() || lastSnapshot?.venue!=='theater') return
    if (rejected && rejected.version===lastSnapshot.version) return
    const link = stage = theater.connect(sessionId)
    stageWatch=win.setInterval(()=>{
      if (!watching()) disconnectStage()
      else link.postMessage({op:'present'})
    },5000)
    link.onmessage = ({data}) => {
      if (!watching() || stage!==link) return
      if (data?.type==='stage' || data?.type==='personal' || data?.type==='offline') {
        const allowed = data.type==='personal' || data.type==='stage' && data.mine===true
        soundEpoch = data.type==='stage' && allowed && data.viewers > 0 ? data.epoch : 0
        if (canProject && !allowed) projection?.reset()
        canProject=allowed
        audience=data.type==='stage' && !!data.host && !data.mine
      }
      scene.port.postMessage({stageIn:data,revision},data instanceof ArrayBuffer ? [data] : [])
      if (data?.type==='offline' && data.ended) {
        disconnectStage()
        rejected={version:lastSnapshot?.version}
      }
    }
  }
  // Keep playback independent of the settings dialog's lifetime. Only its
  // toggle is mounted in the editor alongside voice selection and audition.
  const voiceControl = doc.createElement('span')
  const voice = new OfficeVoice(doc, voiceControl, active, line => {
    if (active()) scene.port.postMessage({ officeVoice:true, revision, line })
  })
  let twin: ReturnType<OfficeSettings> | undefined
  let owner: string | undefined
  // Use the authenticated office roster, never a peer ID supplied by a frame.
  const bindSettings = (id?: string) => {
    if (!id || (owner && owner !== id)) points?.update()
    if (owner && id !== owner) {
      narrator?.stop()
      forgetHomes()
    }
    voice.bind(id)
    if (!settings || id === owner) return
    closeDirect()
    visitors = []
    twin?.dispose()
    owner = id
    const valid = () => owner === id && active()
    twin = id ? settings.mount(settings.topbar, id, valid, workspaceColorScheme(doc) === 'dark', createdId => {
      if (!valid()) return
      scene.port.postMessage('profileChanged')
      if (createdId && studio?.mine && studio.resident === id && !entered) {
        win.clearTimeout(studioTimer)
        scene.port.postMessage({ studioChanged: true, createdId, revision })
      } else onMessagingChanged()
    }, voiceControl) : undefined
    if (twin) points?.afterSettings()
  }
  // Observe the same native markers as the regular app preview. Do not
  // replace either document on theme changes, even while its tab is hidden.
  const themes = new win.MutationObserver(() => {
    const next = workspaceColorScheme(doc)
    scene.setAppearance(next)
    right?.setAppearance(next)
    syncDirect()
    renderComposer()
    twin?.theme(next === 'dark')
  })
  themes.observe(doc.documentElement, {
    attributes: true,
    attributeFilter: ['data-odyssey-theme', 'data-odyssey-locale', 'data-theme', 'class'],
  })
  themes.observe(doc.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
  const hidePane = () => {
    if (!active() || !sessionId) return
    doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-hide-chat', { detail: { sessionId } }))
  }
  // On a cold start the shell can restore the session's saved panel after
  // the map mounts. Respect explicit opens, including the native toggle.
  let lobbyPanelRequested = false
  function reconcileLobbyPanel() {
    if (guard && active()) {
      if (doc.body.dataset.odysseyGlobalRightOpen === 'true') guardPanelSeen = true
      else if (guardPanelSeen && doc.body.dataset.odysseyGlobalRightOpen === 'false') {
        lobbyPanelRequested = false
        endGuard(true, false)
      }
    }
    if (!entered && !lobbyPanelRequested && doc.body.dataset.odysseyGlobalRightOpen === 'true' &&
        doc.body.dataset.appFactoryChatSession === sessionId) hidePane()
  }
  // The Explore menu and navigation shortcuts open game tabs directly,
  // without clicking the global panel toggle.
  function panelGameOpening() {
    if (active() && !entered) lobbyPanelRequested = true
  }
  function panelToggle(event: MouseEvent) {
    if (active() && !entered && event.target instanceof win.Element &&
        event.target.closest('[data-odyssey-panel-entry="right"][aria-expanded="false"]')) lobbyPanelRequested = true
  }
  win.addEventListener('sherlock:global-right-panel-state', reconcileLobbyPanel)
  doc.addEventListener('click', panelToggle, true)
  doc.addEventListener('sherlock:panel-game-opening', panelGameOpening)
  const show = () => {
    if (!active() || !sessionId) return
    lobbyPanelRequested = true
    doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-show-chat', { detail: { ensureTab: true, sessionId } }))
    schedule()
  }
  // Chromium can skip pointerleave in a sandbox when the cursor jumps to
  // the toolbar. Relay the first movement outside, not every mouse position.
  function stopTrackingPointer() {
    doc.removeEventListener('pointermove', leaveScene, true)
    doc.removeEventListener('pointerover', leaveScene, true)
    win.removeEventListener('blur', leaveScene)
  }
  function leaveScene(event: Event) {
    if (event.target === scene.frame || !event.isTrusted) return
    stopTrackingPointer()
    scene.port.postMessage('scene-pointer-left')
  }
  async function enterComputer(stop: TownComputerStop, ratio: number, shot?: ComputerFlight) {
    if (!computers || !active() || !sessionId || !scene.ready || !stop || typeof stop !== 'object' ||
        !Number.isSafeInteger(stop.index) || stop.index < 0 || !stop.id || typeof stop.id !== 'string' ||
        !Number.isFinite(ratio) || ratio <= 0) return false
    // Resolve the label from the latest verified roster. An avatar may have
    // moved, lost its assignment or left the organization during the flight.
    let person: Identity | undefined
    let agentName: string | undefined
    if ('desk' in stop) {
      if ('studioAgent' in stop || 'lot' in stop || typeof stop.desk !== 'string' || !stop.desk || entered !== 'office' ||
          lastSnapshot?.venue !== entered || !Array.isArray(lastSnapshot.agents)) return false
      person = lastSnapshot.agents.find(p => !p.visiting && p.id === stop.id && p.deskId === stop.desk)
    } else {
      if (entered || study || guard || !neighborhood || neighborhood.organization?.id !== stop.org) return false
      person = neighborhood.homes.find(p => p.id === stop.id && p.lot === stop.lot)
      if (stop.studioAgent !== undefined) {
        if (!studio || studio.org !== stop.org || studio.resident !== stop.id || studio.lot !== stop.lot) return false
        agentName = studio.agents.find(a => a.id === stop.studioAgent)?.name
        if (!agentName) return false
      }
    }
    if (!person) return false
    const box = scene.frame.getBoundingClientRect()
    if (!box.width || !box.height) return false
    return computers.enter(stop, agentName || person.owner || person.name, box, pages, shot)
  }
  scene.port.onmessage = async ({ data }) => {
    if (data?.agentTalkReady) { agentTalkReady = true; return }
    if (data?.agentTalkResult) {
      if (!disposed && data.revision === revision) agentTalk?.result(data.agentTalkResult)
      return
    }
    if (data?.scenePointer === true) {
      if (disposed) return
      doc.addEventListener('pointermove', leaveScene, true)
      doc.addEventListener('pointerover', leaveScene, true)
      win.addEventListener('blur', leaveScene)
      return
    }
    if (data?.townPresented === true) {
      if (active()) revealTown()
      return
    }
    if (data?.editStudioAgent || data?.createStudioAgent === true) {
      const id = data.editStudioAgent
      if (!active() || !sessionId || data.revision !== revision || entered || study || guard || marketVenue ||
          !scene.frame.clientWidth || !scene.frame.clientHeight || !studio?.mine || studio.resident !== owner ||
          !neighborhood || neighborhood.organization?.id !== studio.org ||
          !neighborhood.homes.some(h => h.mine && h.id === owner && h.lot === studio!.lot)) return
      if (data.createStudioAgent === true) {
        if (id === undefined) twin?.createSubagent?.()
      } else if (studio.agents.some(a => a.id === id)) twin?.editSubagent?.(id)
      return
    }
    if (data?.computerEnter) {
      const turn = data.revision
      if (turn === revision && !await enterComputer(data.computerEnter, data.ratio, data.shot).catch(() => false) &&
          !disposed && turn === revision) scene.port.postMessage({ computerCancel: true, revision })
      return
    }
    if (data === 'show') {
      endGuard(true, false)
      closeDirect()
      return show()
    }
    if (data?.marketClosed === true) {
      if (data.revision === revision && marketVenue) forgetHomes()
      return
    }
    if (data?.venueHome === true) {
      if (active()) {
        endGuard(true, false)
        closeDirect()
        lobbyPanelRequested = false
        hidePane()
        disconnectStage()
        leaveLibrary()
        projection?.reset()
        if (marketVenue) forgetHomes()
        releaseDesk()
        entered = undefined
        voice.clear()
        publishHistory()
        scene.frame.title = '易方达小镇 · 选择场景'
      }
      return
    }
    if (data?.venueReady === 'office' || data?.venueReady === 'mcdonalds' || data?.venueReady === 'theater' || data?.venueReady === 'library') {
      if (active()) {
        if (direct) hidePane()
        closeDirect()
        visitors = []
        forgetHomes()
        const venue: Venue = data.venueReady
        if (entered === 'theater' && venue !== entered) projection?.reset()
        entered = venue
        scene.frame.toggleAttribute('data-town-2d', data.flat === true)
        refreshVenueBalance()
        if (venue==='theater') connectStage()
        else disconnectStage()
        if (venue === 'library') {
          catalog ??= library?.(container, reading)
          catalog?.onDesk((readingDesk, shelfSlot) =>
            scene.port.postMessage({readingDesk, shelfSlot, revision, deskTurn:++deskTurn}))
        }
        else leaveLibrary()
        publishHistory()
        rememberVenue(win, venue)
        scene.frame.title = '易方达小镇 · ' + venueNames[venue]
      }
      return
    }
    if (data?.revision !== revision) {
      if (Number.isSafeInteger(data?.id)) scene.port.postMessage({ id: data.id, result: closed })
      return
    }
    if (data?.guard) {
      const { ticket, open, org } = data.guard
      if (!Number.isSafeInteger(ticket)) return
      if (open === false) {
        if (guard?.ticket === ticket) endGuard(false)
        return
      }
      if (open !== true || !active() || entered || study || !neighborhood || neighborhood.organization?.id !== org ||
          (!org && neighborhood.organizations.length)) {
        scene.port.postMessage({ revision, guardAction: { op:'close', ticket } })
        return
      }
      if (guard?.ticket === ticket) return
      endGuard(false, false)
      closeDirect()
      const turn = revision
      const scope = sessionId
      guardPanelSeen = doc.body.dataset.odysseyGlobalRightOpen === 'true'
      restoreGuardPanel = !guardPanelSeen
      guard = mountGuard(doc, request, {
        ticket, neighborhood,
        current: () => guard?.ticket === ticket && active() && revision === turn && sessionId === scope &&
          !entered && !study && !!neighborhood && neighborhood.organization?.id === org,
        close: () => endGuard(),
        speak: () => scene.port.postMessage({ revision, guardAction: { op:'speak', ticket } }),
        guide: resident => {
          scene.port.postMessage({ revision, guardAction: { op:'guide', ticket, id:resident.id, lot:resident.lot } })
          endGuard(false)
        },
        expired: () => {
          forgetHomes()
          scene.port.postMessage({ homesExpired:true, revision })
        },
      })
      show()
      syncDirect()
      return
    }
    if (typeof data?.chatWith === 'string') {
      if (!settings?.direct || !active() || data.room !== entered || !owner || !lastSnapshot || data.chatWith === owner) return
      // Map visitors can differ from the participants admitted to a room.
      if (entered && lastSnapshot.venue !== entered) return
      // The map can show just a few walkers. A home visit is authorized
      // by the active organization's verified directory, never the cast
      // of a room preloaded behind the map or a name supplied by the frame.
      const org = data.homeOrg
      if (org !== undefined && (typeof org !== 'string' || !org || entered || study ||
          !neighborhood || neighborhood.organization?.id !== org)) return
      const roster = org ? neighborhood!.homes : entered ? lastSnapshot.agents as Identity[] : visitors
      const peer = roster.find(person => person.id === data.chatWith && !person.mine)
      if (!peer) return
      endGuard(true, false)
      show()
      if (peerId === peer.id && direct) {
        peerHomeOrg = org
        syncDirect()
        direct.focus()
        return
      }
      closeDirect()
      peerId = peer.id
      peerHomeOrg = org
      direct = settings.direct(owner, peer, () => {
        closeDirect()
        if (!entered) {
          lobbyPanelRequested = false
          hidePane()
        }
      })
      syncDirect()
      return
    }
    if (data?.stageOut) {
      if (watching()) {
        if (data.stageOut.op === 'release' || data.stageOut.op === 'grant') narrator?.stop()
        // MessagePortMain receives null for an ArrayBuffer in the transfer
        // list. Clone once at the Electron boundary. Pure DOM ports transfer.
        stage?.postMessage(data.stageOut)
      }
      return
    }
    if (data?.openStudy) {
      openStudy(data.openStudy.org, data.openStudy.resident)
      return
    }
    if (data?.studyHide) {
      if (study) leaveLibrary()
      return
    }
    if (data?.deskReady === deskTurn && (reading() || (study && active() && !entered))) {
      catalog?.reveal()
      return
    }
    if (data?.libraryHover !== undefined) {
      if (reading()) catalog?.hover(data.libraryHover)
      return
    }
    if (data?.libraryHide || Number.isInteger(data?.libraryLookup)) {
      if (reading()) {
        if (data.libraryHide) catalog?.hide(data.at)
        else catalog?.lookup(data.libraryLookup, data.at)
      }
      return
    }
    // The first paint can precede venueReady. A stationary camera only sends
    // these bounds once. Cache them now, keeping file access and drops gated
    // by the theater host's active venue check.
    if (data?.screen && active()) {
      projection?.screen(data.screen)
      return
    }
    if (data?.screenRelease && watching()) {
      projection?.screenRelease(data.screenRelease)
      return
    }
    if (data?.groupStatus) {
      if (active() && data.groupStatus.version === lastSnapshot?.version) {
        status = data.groupStatus
        renderComposer()
      }
      return
    }
    if (data?.meetingNote) {
      if (active()) currentDrafts().rememberNote(data.meetingNote)
      return
    }
    if (data?.localDraft) {
      if (active()) currentDrafts().write(data.localDraft.target, data.localDraft.text, data.localDraft.members)
      if (data.localDraft.target === '@broadcast') renderComposer()
      return
    }
    if (!Number.isSafeInteger(data?.id) || typeof data.data?.action !== 'string') return
    if (data.data.action === 'theater') {
      const rev = revision
      let result: OfficeReply = closed
      if (projection && watching() && (canProject || data.data.command?.op==='close')) {
        try {
          result = { status: 200, body: { projection: await projection.request(data.data.command) } }
        } catch (err) {
          const message = (err instanceof Error ? err.message : '').replace(/^Error invoking remote method '[^']+': (?:Error: )?/u, '')
          result = { status: 400, body: { error: /^[\u3400-\u9fffA-Z][^/\\\n]{1,110}$/u.test(message) ? message : '内容暂时无法放映，请重试或选择其他文件。' } }
        }
      }
      if (!disposed) scene.port.postMessage({id: data.id, result: watching() && rev === revision ? result : closed})
      return
    }
    const { action, text, version, fromVenue } = data.data
    const scope = sessionId
    const attempt = revision
    if (['talks','talk-members','reserve-talk','cancel-talk'].includes(action)) {
      const available = () => watching() && attempt === revision && scope === sessionId
      const read = action === 'talks' || action === 'talk-members'
      const allowed = read || (data.authorized && scene.frame.clientWidth && scene.frame.clientHeight)
      const result = available() && allowed
        ? await request({ ...data.data, officeSession:scope }).catch(() => unavailable)
        : closed
      if (!disposed) scene.port.postMessage({ id:data.id, result:available() ? result : closed })
      return
    }
    if (action === 'home-studio') {
      const { org, resident } = data.data
      const order = ++studioRead
      const home = () => active() && !entered && attempt === revision && scope === sessionId &&
        order === studioRead && neighborhood && neighborhood.organization?.id === org
        ? neighborhood.homes.find(h => h.id === resident && (org || (h.mine && !neighborhood!.organizations.length)))
        : undefined
      const before = home()
      if (!before || !studio || studio.org !== org || studio.resident !== resident || studio.lot !== before.lot) studio = undefined
      const result: OfficeReply = before ? await request({ action, org, resident }).catch(() => unavailable) : closed
      const after = home()
      const valid = before && after && before.lot === after.lot && before.mine === after.mine
      if (valid && result.status === 200 && Array.isArray(result.body.agents)) {
        studio = { org, resident, lot: after.lot, mine: after.mine, agents: result.body.agents }
        // On a direct return from a monitor the home can precede the office snapshot.
        if (after.mine && !owner) bindSettings(after.id)
      } else if (valid && (result.status === 401 || result.status === 403)) studio = undefined
      if (!disposed) scene.port.postMessage({ id: data.id, result: valid ? result : closed })
      return
    }
    if (action === 'build-home') {
      const {org, lot,style} = data.data
      const available = () => active() && !entered && !study && !guard && attempt === revision &&
        scope === sessionId && neighborhood && neighborhood.organization?.id === org
      const allowed = data.authorized && scene.frame.clientWidth && scene.frame.clientHeight &&
        (style===undefined || isHouseStyle(style)) && neighborhood?.vacantLots?.includes(lot) && !neighborhood.homes.some(h => h.mine)
      const result = available() && allowed ? await request({action,org,lot,...(style && {style})}).catch(() => unavailable) : closed
      if (available() && allowed && result.status === 200 && neighborhood) {
        homesRead++
        delete neighborhood.stamp
        neighborhood.vacantLots = []
      }
      if (!disposed) scene.port.postMessage({ id:data.id, result:available() ? result : closed })
      return
    }
    if (action === 'decorate-home' || action==='furnish-home') {
      const {org,lot,sku,price,version}=data.data
      const available=()=>active() && (action === 'decorate-home' ? canShop() : !entered) && !study && !guard && attempt===revision &&
        scope===sessionId && neighborhood && neighborhood.organization?.id===org
      const closet=neighborhood?.closet
      const own=neighborhood?.homes.find(h=>h.mine)
      const item=findItem(sku)
      const floor=data.data.floor===null?null:readFloor(data.data.floor)
      const allowed=data.authorized && scene.frame.clientWidth && scene.frame.clientHeight &&
        closet && own && own.lot===lot && closet.version===version &&
        (action==='decorate-home' ? item && itemPrice(item,closet)===price && (neighborhood?.wallet?.balance??0)>=price
         : floor!==undefined && (!floor || (floor.pieces.every(piece=>{
            if (piece.kind === 'cabinet') return own.honorWall === true
            const kit = kitOf(piece.kind)
            return !kit || closet.owned.includes(kit)
          }) &&
            floor.display.every(e=>!e.grant||neighborhood?.awards?.some(a=>a.id===e.grant)))))
      const payload=action==='decorate-home'?{action,org,lot,sku,price,version}:{action,org,lot,version,floor}
      const result=available() && allowed?await request(payload).catch(()=>unavailable):closed
      if(available() && allowed && neighborhood){
        homesRead++
        delete neighborhood.stamp
      }
      if(!disposed)scene.port.postMessage({id:data.id,result:available()?result:closed})
      return
    }
    if (action === 'upgrade-home') {
      const {level} = data.data
      const available = () => active() && canShop() && !study && attempt === revision && scope === sessionId
      const own = neighborhood?.homes.find(h=>h.mine)
      const allowed = data.authorized && scene.frame.clientWidth && scene.frame.clientHeight &&
        own?.level && own.level === neighborhood?.wallet?.level && level === own.level + 1
      const result = available() && allowed ? await request({action,level}).catch(()=>unavailable) : closed
      // Future trusted upgrades use the last acknowledged level, even when
      // the user returns to the market before the next directory refresh.
      if (available() && allowed && neighborhood && result.status === 200 && 'wallet' in result.body) {
        const wallet = readWallet(result.body.wallet)
        const resident = neighborhood.homes.find(h=>h.mine && h.id === own.id)
        if (wallet && wallet.level === level && resident && resident.level === own.level) {
          homesRead++
          delete neighborhood.stamp
          neighborhood.wallet = wallet
          points?.update(wallet)
          resident.level = wallet.level
        }
      }
      if (!disposed) scene.port.postMessage({ id:data.id, result:available() ? result : closed })
      return
    }
    // A late map read is not a chat response or a sign-out. Do not let it
    // rebind an editor, tear down a projection, or clear other rooms' drafts.
    if (action === 'homes' || action === 'community' || action === 'notices' || action === 'notice-screen' || action === 'notice-media') {
      const available = () => active() && (action === 'homes' ? canShop() : !entered) && attempt === revision && scope === sessionId
      const order = action === 'homes' ? ++homesRead : 0
      const cached = action==='homes' && data.data.poll===true && neighborhood?.organization?.id===data.data.org ? neighborhood : undefined
      const query = action === 'homes' ? { action, org:data.data.org,...(cached?.stamp&&{stamp:cached.stamp}) }
        : action === 'notice-media' ? { action, id:data.data.id, revision:data.data.revision, index:data.data.index }
        : action === 'notice-screen' ? { action }
        : action === 'notices' ? { action, before: data.data.before } : { action, officeSession: scope, fromVenue }
      const initialHomes = action === 'homes' ? returningHomes : undefined
      if (action === 'homes') returningHomes = undefined
      const prefetched = returnTo && initialHomes && !cached && initialHomes.revision === attempt &&
        initialHomes.org === data.data.org ? initialHomes.reply : undefined
      let result: OfficeReply = available()
        ? await (prefetched ?? request(query).catch(() => unavailable))
        : closed
      if (action === 'homes' && available() && order === homesRead) {
        if (result.status === 304 && cached?.stamp && cached === neighborhood)
          result = { status: 200, body: { ...cached, viewer: result.body.viewer ?? cached.viewer } }
        const before = neighborhood
        neighborhood = result.status === 200 ? result.body as TownHomes : undefined
        if (neighborhood || result.status === 401 || result.status === 403) points?.update(neighborhood?.wallet)
        if (peerHomeOrg && (neighborhood?.organization?.id !== peerHomeOrg ||
            !neighborhood.homes.some(h => !h.mine && h.id === peerId))) {
          closeDirect()
          lobbyPanelRequested = false
          hidePane()
        }
        if (guard && (!neighborhood || before?.organization?.id !== neighborhood.organization?.id ||
            before?.homes.length !== neighborhood.homes.length || before.homes.some((entry, i) => {
              const fresh = neighborhood!.homes[i]
              return !fresh || entry.id !== fresh.id || entry.lot !== fresh.lot || entry.owner !== fresh.owner
            }))) endGuard()
        if (studio && (!neighborhood || neighborhood.organization?.id !== studio.org ||
            !neighborhood.homes.some(h => h.id === studio!.resident && h.lot === studio!.lot))) studio = undefined
        if (study && (!neighborhood || neighborhood.organization?.id !== study.org ||
            !neighborhood.homes.some(h => h.id === study!.resident))) leaveLibrary()
      }
      if (action === 'community' && available()) {
        visitors = result.status === 200 && 'visitors' in result.body && Array.isArray(result.body.visitors)
          ? result.body.visitors : []
        publishTranscript()
      }
      if (!disposed) {
        const reply = available() ? result : closed
        const bytes = 'bytes' in reply.body && reply.body.bytes
        scene.port.postMessage({ id:data.id, result:reply }, bytes instanceof ArrayBuffer ? [bytes] : [])
      }
      return
    }
    const drafts = currentDrafts()
    const invalidDesk = action === 'set-desk' && (entered !== 'office' || fromVenue !== entered ||
      lastSnapshot?.venue !== entered || version !== lastSnapshot.version || data.data.renew !== undefined)
    const needsGesture = ['set-desk', 'post', 'feedback', 'advance', 'retry', 'summarize', 'stop', 'resume'].includes(action)
    const legacy = ['plan', 'send', 'whisper', 'suggest'].includes(action)
    const invalidPost = action === 'post' && (typeof text !== 'string' || !text.trim() ||
      text !== drafts.groupText() || fromVenue !== entered || lastSnapshot?.venue !== entered || version !== lastSnapshot?.version)
    // The scene can supply message text, never an audience, extra permissions
    // or a task prepared elsewhere. Resolve routing in the authenticated host.
    const command = action === 'set-desk'
      ? { action, deskId: data.data.deskId, version, fromVenue: entered, officeSession: scope, nativeSidebar: true }
      : action === 'post'
      ? { action, text, version, fromVenue: entered, officeSession: scope }
      : { ...data.data, officeSession: scope, nativeSidebar: true, switching: attempt > 0 && !lastSnapshot }
    let result: OfficeReply = !active() || (action === 'enter-venue' && !!entered) ||
        ['release-desk', 'sidebar', 'session-empty', 'archive', 'save-draft', 'set-presence', 'study-catalog', 'ask-guard'].includes(action)
      ? closed
      : legacy || invalidPost || invalidDesk || (needsGesture && (!data.authorized || !entered || !scene.frame.clientWidth || !scene.frame.clientHeight))
        ? { status: 409, body: { error: '当前消息或场景已变化，请重试。' } }
        : await request(command).catch(() => unavailable)
    const receipt = result.body.posted as { id?: string } | undefined
    if (action === 'post' && result.status === 200 && receipt?.id) drafts.sent(result.body, receipt.id)
    if (attempt !== revision) {
      if (!disposed) scene.port.postMessage({ id: data.id, result: closed })
      return
    }
    if (active()) {
      if (result.status === 401 || result.body.expired) {
        disconnectStage()
        lastSnapshot = undefined
        status = undefined
        history = { lines: [] }
        sessions.clear()
        bindSettings()
        publishHistory()
      } else if (result.status === 200) {
        if (Array.isArray(result.body.agents)) {
          const {posted, hasLegacy:_, ...snapshot} = result.body
          const moved = !!lastSnapshot && (lastSnapshot.venue !== snapshot.venue ||
            lastSnapshot.theaterOrg !== snapshot.theaterOrg)
          const attached = data.data.action === 'attach' || moved
          if (moved) {
            // Invalidate pending IPC, approvals and speech from the old scene
            // before returning the first snapshot for the new one.
            disconnectStage()
            voice.clear()
            status = undefined
            lastSnapshot = undefined
            history = { lines:[] }
            scene.port.postMessage({officeScope:true, revision:++revision})
          }
          const continued = (data.data.action === 'resume' || data.data.action === 'retry') &&
            Array.isArray(lastSnapshot?.jobs) ? lastSnapshot.jobs.find(job =>
              (job.officeSession ?? '') === sessionId && job.id === data.data.id) : undefined
          // A delayed poll must not undo a newer roster after a move.
          if (!lastSnapshot || data.data.action === 'attach' ||
              Number(result.body.changed) >= Number(lastSnapshot.changed)) lastSnapshot = snapshot
          if (lastSnapshot?.venue==='theater') connectStage()
          else disconnectStage()
          result = { ...result, body: sessions.project(lastSnapshot, sessionId, attached) }
          const self = (result.body.agents as Identity[]).find(agent => agent.mine === true)
          const cached = history.self?.id === result.body.selfId ? history.self : undefined
          history = chatHistory(Array.isArray(result.body.jobs) ? result.body.jobs : [], self ?? cached)
          bindSettings(typeof result.body.selfId === 'string' ? result.body.selfId :
            typeof self?.id === 'string' ? self.id : undefined)
          publishHistory()
          if (entered === result.body.venue) voice.update(result.body,posted,{attached,continued})
        }
      }
    }
    if (!disposed) scene.port.postMessage({ id: data.id, result: active() ? result : closed })
  }

  function switchSession(id: string) {
    if (!active() || !id || sessionId === id) return
    agentTalk?.reset()
    closeDirect()
    visitors = []
    disconnectStage()
    forgetHomes()
    catalog?.reset()
    voice.clear()
    projection?.reset()
    sessionId = id
    lobbyPanelRequested = false
    if (!mounted) return mountScene()
    // Clear immediately. Late replies carry their original revision and
    // cannot populate the newly selected conversation.
    lastSnapshot = undefined
    status = undefined
    history = { lines: [] }
    scene.port.postMessage({ officeSwitch: true, revision: ++revision })
    publishHistory()
    if (!entered) hidePane()
  }
  function detach() {
    tabSize.disconnect()
    direct?.attach(undefined, false)
    guard?.attach(undefined, false)
    composer?.dispose()
    composer = undefined
    right?.dispose()
    right = undefined
    panel?.removeAttribute('data-office-conversation')
    panel?.removeAttribute('data-office-direct')
    panel?.removeAttribute('data-office-lobby')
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
    if (tab !== panel || (right && !right.frame.isConnected)) {
      detach()
      panel = tab
      tabSize.observe(tab)
      panel.setAttribute('data-office-conversation', '')
      panel.removeAttribute('data-office-guard')
      panel.removeAttribute('data-office-direct')
      // A tab replacement may clone stale DOM without its React bindings.
      panel.querySelectorAll(':scope > .im-office-composer, :scope > iframe[data-digital-office], :scope > .im-community-chat, :scope > #hills-guard').forEach(el => el.remove())
      // The draft belongs to the workspace even while the transcript is hidden.
      composer = settings?.composer?.(panel, editGroup)
      publishHistory()
    }
    // The welcome portraits have their own WebGL context. Wait for the
    // first visible tab, then keep its document and draft across toggles.
    if (!right && tab.dataset.researchActive !== 'false' && doc.body.dataset.odysseyGlobalRightOpen !== 'false' &&
        !tab.closest('[hidden], [aria-hidden=true], [inert]')) {
      right = sandbox(doc, pages.conversation, true, publishHistory)
      tab.prepend(right.frame)
    }
    syncDirect()
  }
  function schedule() {
    if (!disposed && !frame) frame = win.requestAnimationFrame(mountTab)
  }
  const observer = new win.MutationObserver(schedule)
  observer.observe(doc.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-research-active', 'data-odyssey-global-right-open', 'hidden', 'aria-hidden', 'inert'],
  })
  doc.head.append(style)
  let opening = container.querySelector<HTMLElement>(':scope > [data-town-opening]')
  let revealTimeout = 0
  function revealTown() {
    const layer = opening
    const trip = returnTo
    returnTo = undefined
    returningHomes = undefined
    trip?.presented(scene.frame)
    if (!layer) return
    opening = null
    win.clearTimeout(revealTimeout)
    layer.style.pointerEvents = 'none'
    scene.frame.style.removeProperty('opacity')
    if (trip?.covered || win.matchMedia('(prefers-reduced-motion: reduce)').matches) return layer.remove()
    if (!trip) scene.frame.animate([{opacity: 0}, {opacity: 1}], { duration: 320, easing: 'ease-out' })
    const exit = layer.animate([{opacity: 1}, {opacity: 0}], {
      duration: 320, easing: 'cubic-bezier(.3,0,.25,1)', fill: 'forwards',
    })
    exit.onfinish = exit.oncancel = () => layer.remove()
  }
  // The client lays out the center surface after activating it. Mount the
  // WebGL document only once that surface can receive both drawing and input.
  let mounted = false
  const initial = new win.ResizeObserver(mountScene)
  function mountScene() {
    if (mounted || !sessionId || !active() || !container.clientWidth || !container.clientHeight) return
    mounted = true
    initial.disconnect()
    if (returnTo?.stop && 'lot' in returnTo.stop) {
      const { org } = returnTo.stop
      returningHomes = { org, revision, reply: request({ action: 'homes', org }).catch(() => unavailable) }
    }
    hidePane()
    const moved = vacant ? vacant.attach(container) : returnTo?.reattach(container, scene.frame)
    if (previous) {
      if (!moved || doc.hidden) scene.load()
      else win.requestAnimationFrame(() => {
        if (!disposed && scene.frame.isConnected) scene.load()
      })
    }
    if (opening) {
      // The map signals readiness after its first WebGL animation frame.
      // Keep even a reused cross-process frame eligible to paint while the
      // wordmark is up. A return flight already covers the whole frame.
      if (!returnTo?.covered) {
        scene.frame.style.opacity = '0.01'
        if (returnTo) opening.style.background = 'var(--af-canvas, Canvas)'
      }
      if (!moved) container.prepend(scene.frame)
    } else if (!moved) container.replaceChildren(scene.frame)
    if (returnTo?.leavingOffice) void request({ action: 'release-desk' }).catch(() => {})
    returnTo?.mount(scene.frame)
  }
  initial.observe(container)
  mountScene()
  mountTab()
  return {
    show,
    switchSession,
    dispose() {
      if (disposed) return
      agentTalk?.dispose()
      disposed = true
      returnTo?.cancel()
      win.clearTimeout(revealTimeout)
      opening?.remove()
      win.removeEventListener('sherlock:global-right-panel-state', reconcileLobbyPanel)
      doc.removeEventListener('click', panelToggle, true)
      doc.removeEventListener('sherlock:panel-game-opening', panelGameOpening)
      stopTrackingPointer()
      initial.disconnect()
      observer.disconnect()
      themes.disconnect()
      win.cancelAnimationFrame(frame)
      endGuard(false, false)
      closeDirect()
      detach()
      bindSettings()
      win.clearTimeout(studioTimer)
      doc.removeEventListener('sherlock:messaging-changed', onMessagingChanged)
      win.clearTimeout(pointsTimer)
      doc.removeEventListener('sherlock:knowledge-changed', onKnowledgeChanged)
      points?.dispose()
      leaveLibrary()
      narrator?.dispose()
      voice.dispose()
      disconnectStage()
      projection?.dispose()
      if (!computers?.enteringComputer) releaseDesk()
      scene.dispose(computers?.handoff)
      vacant?.release()
      style.remove()
    },
  }
}
