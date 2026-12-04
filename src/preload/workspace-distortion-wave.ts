import { WaveController } from 'distortion-waves'

const centerRoot = '.pI_x6G_centerCol .wSkVaW_root:not([hidden], [hidden] *, [data-odyssey-subagent-panel] *)'
const activeNote = '[data-ework-note-composer-agent=active]:not([hidden], [hidden] *, [data-note-editor-active=false], [data-note-editor-active=false] *)'
const workspaceNodes = '.pI_x6G_centerCol, .wSkVaW_root, [data-workspace-surface], [data-ework-note-composer-agent], [data-image-canvas-session], .af-generation'
const maxRenderPixels = 480_000

type Playback = {
  surface: HTMLElement
  layer: HTMLElement
  scope: string | undefined
  controller?: WaveController
  resize?: ResizeObserver
  release?: number
}

export function mountWorkspaceDistortionWave(doc: Document) {
  const win = doc.defaultView!
  const reducedMotion = win.matchMedia('(prefers-reduced-motion: reduce)')
  let playback: Playback | undefined

  function releaseRenderer(current: Playback) {
    current.resize?.disconnect()
    current.controller?.destroy()
    current.controller = undefined
  }

  function stop() {
    if (!playback) return
    const current = playback
    playback = undefined
    win.clearTimeout(current.release)
    releaseRenderer(current)
    current.layer.remove()
    delete current.surface.dataset.workspaceDistortionWave
  }

  function showStatic(current: Playback) {
    releaseRenderer(current)
    current.surface.dataset.workspaceDistortionWave = 'static'
  }

  function finish(current: Playback) {
    if (!current.controller) {
      stop()
      return
    }
    if (current.release !== undefined) return
    current.surface.dataset.workspaceDistortionWave = 'leaving'
    current.release = win.setTimeout(stop, 460)
  }

  function start(surface: HTMLElement, scope: string | undefined) {
    const layer = doc.createElement('div')
    layer.setAttribute('data-workspace-wave-layer', '')
    layer.setAttribute('aria-hidden', 'true')
    surface.append(layer)
    const current: Playback = { surface, layer, scope }
    playback = current
    if (reducedMotion.matches) {
      showStatic(current)
      return
    }

    surface.dataset.workspaceDistortionWave = 'webgl'
    // Observe only the empty effects layer so live editor updates stay out of the renderer.
    const controller = current.controller = new WaveController(layer, doc.createElement('div'))
    const options = {
      type: 'horizontal' as const,
      palette: '#437cce',
      waveStyle: {
        // Keep the library's moving rim alive until the workspace activity fades it out.
        linger: Number.MAX_SAFE_INTEGER / 1000,
        anticipation: .75,
        travel: 2.6,
        strength: .18,
        lead: 100,
        tail: 210,
        gatherGlow: .04,
        particleCount: 0,
        rimWidth: 10,
        rimStrength: .35,
        rimPulse: .45,
        hairlineOpacity: .24,
        hairlineWhite: 0,
      },
      capture: false,
      live: false,
      prewarm: false,
      onFinish: () => {
        if (current !== playback) return
        if (current.release !== undefined) stop()
        else showStatic(current)
      },
    }

    function setResolution(width: number, height: number) {
      const resolution = Math.min(.8, Math.sqrt(maxRenderPixels / Math.max(1, width * height)))
      controller.update({ ...options, resolution })
    }

    setResolution(layer.clientWidth, layer.clientHeight)
    try {
      controller.play()
      if (controller.debug.webgl) {
        current.resize = new ResizeObserver(() => setResolution(layer.clientWidth, layer.clientHeight))
        current.resize.observe(layer)
        return
      }
    } catch {
      // Drivers can expose WebGL2 and still fail to compile the shader.
    }
    showStatic(current)
  }

  function sync() {
    if (doc.hidden) {
      stop()
      return
    }

    const mode = doc.body.dataset.workspaceSurface
    const roots = Array.from(doc.querySelectorAll<HTMLElement>(centerRoot))
    const residentActive = (root: HTMLElement) =>
      root.dataset.eworkWorkspaceAgentPhase === 'active' &&
      (!mode || root.dataset.eworkWorkspaceAgent === mode)
    const owner = roots.find(root => residentActive(root) || (!mode && (
      root.dataset.eworkDemoAgent === 'active' ||
      (root.dataset.eworkTurnView === 'notes' && root.querySelector(activeNote))
    ))) ?? roots[0]
    const surface = mode ? doc.body.querySelector<HTMLElement>(
      `:scope > [data-workspace-surface="${mode}"]:not([hidden])`
    ) : owner
    const scope = surface?.querySelector<HTMLElement>('[data-image-canvas-session]')?.dataset.imageCanvasSession ??
      owner?.dataset.eworkTurnSession

    if (playback && (playback.surface !== surface || playback.scope !== scope || !playback.layer.isConnected)) stop()
    if (!surface) return

    const active = surface.dataset.eworkDemoAgent === 'active' ||
      (owner && residentActive(owner)) ||
      ((mode ?? surface.dataset.eworkTurnView) === 'notes' && surface.querySelector(activeNote)) ||
      (mode === 'app-factory' && surface.querySelector(':scope > .af-generation[data-factory-composer-operation]:not([data-leaving])'))
    if (active) {
      if (!playback) start(surface, scope)
      else if (playback.release !== undefined) {
        win.clearTimeout(playback.release)
        playback.release = undefined
        surface.dataset.workspaceDistortionWave = 'webgl'
      }
    } else if (playback) {
      finish(playback)
    }
  }

  function syncPreference() {
    stop()
    sync()
  }

  function affectsWorkspace(node: Node) {
    return node instanceof Element && (
      node.matches(workspaceNodes) || node.querySelector(workspaceNodes) ||
      node === playback?.layer && !node.isConnected
    )
  }

  const observer = new MutationObserver(records => {
    if (records.some(record =>
      record.type === 'attributes' ||
      Array.from(record.addedNodes).some(affectsWorkspace) ||
      Array.from(record.removedNodes).some(affectsWorkspace)
    )) sync()
  })
  observer.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: [
    'data-workspace-surface', 'hidden', 'data-factory-composer-operation', 'data-leaving',
    'data-ework-workspace-agent', 'data-ework-workspace-agent-phase', 'data-ework-demo-agent',
    'data-ework-turn-session', 'data-ework-turn-view', 'data-image-canvas-session',
    'data-ework-note-composer-agent', 'data-note-editor-active',
  ] })
  doc.addEventListener('visibilitychange', sync)
  reducedMotion.addEventListener('change', syncPreference)
  sync()
  return () => {
    observer.disconnect()
    doc.removeEventListener('visibilitychange', sync)
    reducedMotion.removeEventListener('change', syncPreference)
    stop()
  }
}
