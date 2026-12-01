import type { WindowControl, WindowControlState } from '../shared/window-controls'

const HOST_ID = 'dsh-desktop-window-controls'

type Bridge = {
  invoke(control: WindowControl): Promise<WindowControlState>
  subscribe(listener: (state: WindowControlState) => void): () => void
}

const styles = `
  :host {
    position:fixed;top:0;left:0;z-index:2147483500;
    transform:scale(var(--auth-native-scale,1));transform-origin:top left;
  }
  .controls { display:flex;padding:2px 0 0 8px; }
  :host([data-fullscreen="true"]:not(:hover):not(:focus-within)) .controls { opacity:0; }
  button {
    appearance:none;display:grid;place-items:center;
    width:20px;height:26px;padding:0;border:0;background:transparent;
    user-select:none;
  }
  .dot {
    display:grid;place-items:center;
    width:12px;height:12px;box-sizing:border-box;padding:0;
    border:1px solid rgb(0 0 0 / .14);border-radius:50%;
    background:var(--color);color:rgb(0 0 0 / .64);pointer-events:none;
  }
  button[data-control="close"] { --color:#ff5f57; }
  button[data-control="minimize"] { --color:#febc2e; }
  button[data-control="toggle-fullscreen"] { --color:#28c840; }
  button:focus-visible { outline:none; }
  button:focus-visible .dot { outline:2px solid Highlight;outline-offset:2px; }
  .dot > span { font:700 10px/1 system-ui,sans-serif;opacity:0; }
  .controls:hover .dot > span, button:focus-visible .dot > span { opacity:1; }
  @media (forced-colors:active) { .dot { forced-color-adjust:none; } }
`

export function mountDesktopWindowControls(doc: Document, bridge: Bridge, locale: 'en' | 'zh'): () => void {
  if (!doc.body || doc.getElementById(HOST_ID)) return () => {}
  const zh = locale === 'zh'
  const host = doc.createElement('div')
  host.id = HOST_ID
  // Electron hit-tests drag regions before Blink dispatches mouse events. Reserve
  // the whole control strip in the light DOM, including the gaps around the dots.
  host.style.setProperty('-webkit-app-region', 'no-drag')
  const shadow = host.attachShadow({ mode: 'closed' })
  const style = doc.createElement('style')
  style.textContent = styles
  const controls = doc.createElement('div')
  controls.className = 'controls'
  controls.setAttribute('role', 'group')
  controls.setAttribute('aria-label', zh ? '窗口控制' : 'Window controls')
  let fullscreenRevision = 0

  const button = (control: WindowControl, label: string, symbol: string) => {
    const element = doc.createElement('button')
    element.type = 'button'
    element.dataset.control = control
    element.setAttribute('aria-label', label)
    element.title = label
    const dot = doc.createElement('span')
    dot.className = 'dot'
    dot.setAttribute('aria-hidden', 'true')
    const glyph = doc.createElement('span')
    glyph.textContent = symbol
    dot.append(glyph)
    element.append(dot)
    element.addEventListener('click', event => {
      if (!event.isTrusted) return
      const revision = control === 'toggle-fullscreen' ? ++fullscreenRevision : fullscreenRevision
      void bridge.invoke(control).then(state => {
        if (control === 'toggle-fullscreen' && revision === fullscreenRevision && host.isConnected) applyState(state)
      }).catch(error => console.error('[desktop] Window control failed', control, error))
    })
    return element
  }
  const close = button('close', zh ? '关闭窗口' : 'Close window', '×')
  const minimize = button('minimize', zh ? '最小化' : 'Minimize', '−')
  const fullscreen = button('toggle-fullscreen', zh ? '进入全屏' : 'Enter full screen', '⤢')
  controls.append(close, minimize, fullscreen)
  shadow.append(style, controls)
  doc.body.append(host)

  const applyState = (state: WindowControlState) => {
    host.dataset.fullscreen = String(state.fullscreen)
    const label = state.fullscreen ? (zh ? '退出全屏' : 'Exit full screen') : (zh ? '进入全屏' : 'Enter full screen')
    fullscreen.setAttribute('aria-label', label)
    fullscreen.title = label
  }
  const disposeSubscription = bridge.subscribe(state => {
    fullscreenRevision++
    applyState(state)
  })
  void bridge.invoke('state').then(state => {
    if (fullscreenRevision === 0 && host.isConnected) applyState(state)
  }).catch(() => {})
  return () => { disposeSubscription(); host.remove() }
}
