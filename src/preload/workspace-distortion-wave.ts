import { WaveController } from 'distortion-waves'

type Playback = {
  surface: HTMLElement
  scope: string | undefined
  active: boolean
  controller?: WaveController
  next?: number
}

export function mountWorkspaceDistortionWave(doc: Document) {
  const win = doc.defaultView!
  const reducedMotion = win.matchMedia('(prefers-reduced-motion: reduce)')
  let playback: Playback | undefined

  function stop() {
    if (!playback) return
    const { surface, controller, next } = playback
    playback = undefined
    win.clearTimeout(next)
    controller?.destroy()
    delete surface.dataset.workspaceDistortionWave
  }

  function play(current: Playback) {
    const { surface, controller } = current
    if (current !== playback || !current.active || !controller) return
    try {
      controller.play()
      if (controller.debug.webgl) return
    } catch {
      // Drivers can expose WebGL2 and still fail to compile the shader.
    }
    controller.destroy()
    current.controller = undefined
    surface.dataset.workspaceDistortionWave = 'static'
  }

  function start(surface: HTMLElement, scope: string | undefined) {
    const current: Playback = { surface, scope, active: true }
    playback = current
    if (reducedMotion.matches) {
      surface.dataset.workspaceDistortionWave = 'static'
      return
    }

    surface.dataset.workspaceDistortionWave = 'webgl'
    // The controller captures the whole surface. Give its visibility controls
    // a separate element so it never changes the editor's focus or inert state.
    const controller = current.controller = new WaveController(surface, doc.createElement('div'))
    controller.update({
      type: 'horizontal',
      // The image editor is DOM; app previews contain an iframe that snapshots omit.
      capture: surface.dataset.workspaceSurface === 'image-factory',
      live: false,
      prewarm: false,
      resolution: 1,
      onFinish: () => {
        if (current !== playback) return
        if (!current.active) stop()
        else current.next = win.setTimeout(() => play(current), 450)
      },
    })
    play(current)
  }

  function sync() {
    const mode = doc.body.dataset.workspaceSurface
    if (doc.hidden || (mode !== 'image-factory' && mode !== 'app-factory')) {
      stop()
      return
    }
    const surface = doc.body.querySelector<HTMLElement>(`:scope > [data-workspace-surface=${mode}]:not([hidden])`)
    const owner = doc.querySelector<HTMLElement>('.pI_x6G_centerCol .wSkVaW_root[data-ework-turn-session]')
    const scope = surface?.querySelector<HTMLElement>('[data-image-canvas-session]')?.dataset.imageCanvasSession ?? owner?.dataset.eworkTurnSession
    if (playback && (playback.surface !== surface || playback.scope !== scope)) stop()
    if (!surface) return

    const active = surface.dataset.eworkDemoAgent === 'active' ||
      (mode === 'app-factory' && surface.hasAttribute('data-generating') && !surface.querySelector(':scope > .af-generation[data-leaving]')) ||
      !!doc.querySelector(`.pI_x6G_centerCol .wSkVaW_root[data-ework-workspace-agent=${mode}][data-ework-workspace-agent-phase=active]`)
    if (active) {
      if (playback) playback.active = true
      else start(surface, scope)
    } else if (playback) {
      playback.active = false
      if (!playback.controller?.debug.running) stop()
    }
  }

  function syncPreference() {
    stop()
    sync()
  }

  const observer = new MutationObserver(sync)
  observer.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: [
    'data-workspace-surface', 'hidden', 'data-generating', 'data-leaving',
    'data-ework-workspace-agent', 'data-ework-workspace-agent-phase', 'data-ework-demo-agent',
    'data-ework-turn-session', 'data-image-canvas-session',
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
