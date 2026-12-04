import { WaveController } from 'distortion-waves'

type Playback = {
  surface: HTMLElement
  scope: string | undefined
  controller?: WaveController
  release?: number
}

export function mountWorkspaceDistortionWave(doc: Document) {
  const win = doc.defaultView!
  const reducedMotion = win.matchMedia('(prefers-reduced-motion: reduce)')
  let playback: Playback | undefined

  function stop() {
    if (!playback) return
    const { surface, controller, release } = playback
    playback = undefined
    win.clearTimeout(release)
    controller?.destroy()
    delete surface.dataset.workspaceDistortionWave
  }

  function showStatic(current: Playback) {
    current.controller?.destroy()
    current.controller = undefined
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
    const current: Playback = { surface, scope }
    playback = current
    if (reducedMotion.matches) {
      showStatic(current)
      return
    }

    surface.dataset.workspaceDistortionWave = 'webgl'
    // The controller captures the whole surface. Give its visibility controls
    // a separate element so it never changes the editor's focus or inert state.
    const controller = current.controller = new WaveController(surface, doc.createElement('div'))
    controller.update({
      type: 'horizontal',
      palette: '#6896ce',
      waveStyle: {
        // Keep the library's rim alive until the workspace activity fades it out.
        linger: Number.MAX_SAFE_INTEGER / 1000,
        anticipation: .62,
        strength: .30,
        amplitude: 11,
        aberration: 0,
        pull: 8,
        blur: 8,
        gatherGlow: .09,
        particleCount: 0,
        rimWidth: 11,
        rimStrength: .35,
        hairlineOpacity: .30,
        hairlineWhite: 0,
      },
      // The image editor is DOM; app previews contain an iframe that snapshots omit.
      capture: surface.dataset.workspaceSurface === 'image-factory',
      live: false,
      prewarm: false,
      resolution: 1,
      onFinish: () => {
        if (current !== playback) return
        if (current.release !== undefined) stop()
        else showStatic(current)
      },
    })
    try {
      controller.play()
      if (controller.debug.webgl) return
    } catch {
      // Drivers can expose WebGL2 and still fail to compile the shader.
    }
    showStatic(current)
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
