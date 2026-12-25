import type { OfficePages, OfficeReply, OfficeRequest } from '../../shared/digital-office'
import { workspaceColorScheme } from '../workspace-surface-host'

type Theme = ReturnType<typeof workspaceColorScheme>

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
  let serial = 0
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
      send({ id, data })
    })
  Object.defineProperty(window, conversation ? 'officeConversation' : 'digitalOffice', {
    value: Object.freeze(
      conversation ? { onOffice: register } : { request, onPane: register, showPane: () => send('show') },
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

// Only called for an installed immutable snapshot. The right hand document
// occupies the resident Conversation tab, inside its native tab strip and
// resize boundaries. Original chat DOM, history, drafts and focus live on.
export function mountDigitalOffice(
  container: HTMLElement,
  pages: OfficePages,
  current: () => boolean,
  request: OfficeRequest,
) {
  const doc = container.ownerDocument,
    win = doc.defaultView!
  let disposed = false,
    frame = 0
  const active = () => !disposed && container.isConnected && current()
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
  // Observe the same native markers as the regular app preview. Do not
  // replace either document on theme changes, even while its tab is hidden.
  const themes = new win.MutationObserver(() => {
    const next = workspaceColorScheme(doc)
    scene.setTheme(next)
    right?.setTheme(next)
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
    if (!Number.isSafeInteger(data?.id) || typeof data.data?.action !== 'string') return
    const needsConfirmation = ['send', 'feedback', 'retry', 'suggest', 'summarize', 'stop'].includes(data.data.action)
    const result = !active()
      ? closed
      : needsConfirmation && !visible()
        ? { status: 409, body: { error: '请打开右侧对话，核对此操作。' } }
        : await request(data.data).catch(() => unavailable)
    if (!disposed) scene.port.postMessage({ id: data.id, result: active() ? result : closed })
  }

  function connect() {
    if (!active() || !scene.ready || !right?.ready || leftLink) return
    const a = new win.MessageChannel(),
      b = new win.MessageChannel()
    leftLink = a.port1
    rightLink = b.port1
    leftLink.onmessage = ({ data }) => {
      if (active() && leftLink === a.port1) b.port1.postMessage(data)
    }
    rightLink.onmessage = ({ data }) => {
      if (!active() || rightLink !== b.port1) return
      announce()
      if (data?.ready || visible()) a.port1.postMessage(data)
      else if (Number.isSafeInteger(data?.serial))
        b.port1.postMessage({ kind: 'result', serial: data.serial, error: '请展开右侧对话。' })
    }
    announce()
    scene.port.postMessage('link', [a.port2])
    right.port.postMessage('link', [b.port2])
  }
  const size = new win.ResizeObserver(announce)
  function detach() {
    size.disconnect()
    leftLink?.postMessage({ visible: false })
    leftLink?.close()
    rightLink?.close()
    leftLink = rightLink = undefined
    lastVisible = undefined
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
    dispose() {
      if (disposed) return
      disposed = true
      initial.disconnect()
      observer.disconnect()
      themes.disconnect()
      win.cancelAnimationFrame(frame)
      detach()
      scene.dispose()
      style.remove()
    },
  }
}
