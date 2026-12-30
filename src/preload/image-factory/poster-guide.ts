import {imagePosterArtwork, imagePosterGuideCopy, imagePosterLayerPlan, imagePosterTemplate} from '../../../packages/dsh-research-task-runtime/image-poster-guide-copy.js'
import type { HomeGuideAdapter, HomeGuideMountOptions } from '../home-guides'
import { homeGuideTargetPoint } from '../home-guide-pointer'
import { observeHomeGuideUserActions } from '../home-guide-user-actions'
import { galleryArtwork } from './gallery'
import { canvasFor, encode, loadRaster, type Size } from './raster'

type OpenPoster = (sessionId: string, template: string, playback: {
  runId: string; signal: AbortSignal; wait: (ms: number) => Promise<void>
}) => () => Promise<void>

export function mountImagePosterGuide(doc: Document, options: HomeGuideMountOptions, open: OpenPoster): HomeGuideAdapter {
  const win = doc.defaultView!
  const locale = doc.documentElement.dataset.odysseyLocale === 'en' ? 'en' : 'zh'
  const copy = imagePosterGuideCopy[locale]
  const signal = options.signal
  const flushCanvas = open(options.sessionId, imagePosterTemplate, {runId:options.runId, signal, wait:options.wait})
  const status = {
    template: locale === 'en' ? 'The poster template is unavailable.' : '海报模板尚未就绪。',
    composer: locale === 'en' ? 'The Image conversation is unavailable.' : '图像对话尚未就绪。',
    canvas: locale === 'en' ? 'The poster did not update on the canvas.' : '海报改稿未能应用到画板。'
  }
  const art = () => doc.querySelector<HTMLImageElement>('.image-factory:not([hidden]) .if-raster-artwork > img.if-image-layer')
  const scope = { sessionId: options.sessionId, runId: options.runId }
  let source: string | undefined
  let edit: (NonNullable<ReturnType<typeof imagePosterLayerPlan>> & { id: string; size: Size }) | undefined
  let prepared = false
  let finished = false

  const check = () => {
    signal.throwIfAborted()
    if (doc.body.dataset.workspaceSurface !== 'image-factory') throw new DOMException('Image workspace switched', 'AbortError')
  }
  const receive = (event: Event) => {
    const detail = (event as CustomEvent).detail
    if (!prepared || signal.aborted || detail?.sessionId !== scope.sessionId ||
        detail.wholeCanvas !== true || typeof detail.id !== 'string') return
    const plan = imagePosterLayerPlan(detail.targetLayers, locale)
    if (plan && Number.isInteger(detail.width) && Number.isInteger(detail.height)) {
      edit = { ...plan, id: detail.id, size: { width: detail.width, height: detail.height } }
    }
  }
  doc.addEventListener('sherlock:image-factory-prepared', receive)
  const releaseInteraction = observeHomeGuideUserActions(doc, event => options.onTakeover?.(event),
    '.image-factory,#odyssey-right-workspace-panel')

  const waitFor = async <T>(read: () => T | undefined, message: string) => {
    for (let budget = 12_000; budget > 0; budget -= 50) {
      await options.waitUntilPlaying()
      check()
      const ready = read()
      if (ready !== undefined) return ready
      await options.wait(50, signal)
    }
    throw Error(message)
  }
  const click = async <T extends HTMLElement>(read: () => T | undefined, message: string,
    action: (el: T) => void = el => el.click()) => {
    const target = await waitFor(() => {
      const node = read()
      if (!node) return
      try { homeGuideTargetPoint(doc, node); return node } catch { return undefined }
    }, message)
    const commit = () => {
      check()
      const node = read()
      if (!node?.isConnected) throw Error(message)
      action(node)
    }
    if (options.point) await options.point({ target, action: 'click', hover: 'none', onClick: commit })
    else commit()
  }
  const rpc = async (action: string, fields: Record<string, unknown> = {}) => {
    const disposing = action === 'dispose'
    if (!disposing) check()
    const response = await win.fetch('/sherlock/home-guide/image-poster', {
      method: 'POST', keepalive: disposing, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, ...scope, ...fields }),
      signal: disposing ? AbortSignal.timeout(10_000) : AbortSignal.any([signal, AbortSignal.timeout(20_000)])
    })
    const result = await response.json()
    if (!response.ok || !result.ok) throw Error(result.message || status.composer)
  }
  const panel = () => doc.querySelector<HTMLElement>('#odyssey-right-workspace-panel')
  const composer = () => {
    const inputs = [...(panel()?.querySelectorAll<HTMLTextAreaElement>('textarea[data-odyssey-file-reference-session]') ?? [])]
      .filter(el => el.dataset.odysseyFileReferenceSession === scope.sessionId && !el.disabled && !el.readOnly &&
        el.getClientRects().length && el.checkVisibility({checkVisibilityCSS:true}))
    return inputs.length === 1 ? inputs[0] : undefined
  }
  const canvasText = () => [...doc.querySelectorAll<HTMLElement>('.image-factory .if-raster-artwork .if-text-layer')]
    .map(el => el instanceof win.HTMLTextAreaElement ? el.value : el.textContent)

  async function typePrompt() {
    const chat = () => panel()?.querySelector<HTMLElement>('[data-odyssey-panel-tab-id="sherlock-research-conversation"]') ?? undefined
    if (chat()?.getAttribute('aria-selected') === 'false') await click(chat, status.composer)
    const initial = await waitFor(composer, status.composer)
    if (initial.value) throw Error(status.composer)
    if (doc.activeElement === initial) {
      // Follow the viewer's gaze from the template, without clicking a live caret.
      await options.point?.({ target:initial, action:'move', hover:'none' })
      check()
      if (composer() !== initial || doc.activeElement !== initial || initial.value) throw Error(status.composer)
    } else {
      await click(composer, status.composer, input => {
        if (input.value) throw Error(status.composer)
        input.focus({preventScroll:true})
      })
    }
    const setValue = Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value')!.set!
    let written = ''
    for (const part of copy.prompt.match(/.{1,3}/gsu) ?? []) {
      const input = await waitFor(() => composer()?.value === written ? composer() : undefined, status.composer)
      written += part
      setValue.call(input, written)
      input.setSelectionRange(written.length, written.length)
      input.dispatchEvent(new win.InputEvent('input', { bubbles:true, inputType:'insertText', data:part }))
      if (written !== copy.prompt) await options.wait(42, signal)
    }
  }

  return {
    async runStep(step: string) {
      if (step === 'poster-template') {
        const template = () => doc.querySelector<HTMLButtonElement>(
          '.image-factory [data-repeat="false"] [data-gallery-template="' + imagePosterTemplate + '"] .if-gallery-art:not(:disabled)') ?? undefined
        await click(template, status.template)
        source = await waitFor(() => {
          const image = art()
          if (image?.complete && image.naturalWidth) return image.src
        }, status.template)
        return
      }
      if (step === 'poster-ask') {
        await rpc('prepare', { cwd: options.cwd, fresh: options.fresh, locale })
        prepared = true
        await typePrompt()
        await rpc('arm', { prompt: copy.prompt })
        await click(() => composer()?.closest('.uV2eYG_root')?.querySelector<HTMLButtonElement>('button.uV2eYG_primary:not(:disabled)') ?? undefined,
          status.composer, send => {
            if (composer()?.value !== copy.prompt) throw Error(status.composer)
            send.click()
          })
        await rpc('accepted')
        options.workspaceActivity?.(true)
        return
      }
      if (step !== 'poster-edit') throw Error('Unknown image poster step')
      const planned = await waitFor(() => edit, status.canvas)
      const asset = galleryArtwork(imagePosterArtwork)
      if (!asset) throw Error(status.canvas)
      const response = await win.fetch(asset, { signal })
      if (!response.ok) throw Error(status.canvas)
      const city = await loadRaster(doc, await response.blob())
      let artwork: Blob
      try {
        const { width, height } = planned.size
        const { canvas, context } = canvasFor(doc, planned.size)
        const skylineY = Math.round(height * .21)
        const skylineHeight = Math.round(height * .47)
        const scale = Math.max(width / city.width, skylineHeight / city.height)
        const cropWidth = width / scale
        context.fillStyle = '#081b42'
        context.fillRect(0, 0, width, height)
        const photoHeight = skylineHeight / scale
        context.drawImage(city.image, city.width - cropWidth, (city.height - photoHeight) / 2,
          cropWidth, photoHeight, 0, skylineY, width, skylineHeight)
        // Protect the white title on the original template and let the city
        // appear below it, just above the editable product information panel.
        const shade = context.createLinearGradient(0, skylineY, 0, height * .45)
        shade.addColorStop(0, '#081b42')
        shade.addColorStop(.37, '#081b42b8')
        shade.addColorStop(1, '#081b4200')
        context.fillStyle = shade
        context.fillRect(0, skylineY, width, height * .24)
        artwork = await encode(canvas, 'image/jpeg', .93)
      } finally { URL.revokeObjectURL(city.url) }
      check()
      const url = URL.createObjectURL(artwork)
      doc.dispatchEvent(new win.CustomEvent('sherlock:image-factory-deliver-layers', {
        detail: { ...scope, id: planned.id, imageKey: planned.imageKey, edits: planned.edits, url, title: copy.title }
      }))
      try {
        await waitFor(() => {
          const current = art()
          const text = canvasText()
          if (current?.complete && current.naturalWidth && current.src !== source &&
              !current.closest('[data-poster-preview]') &&
              planned.edits.every(({ patch }) => text.includes(patch.text))) return true
        }, status.canvas)
      } finally { URL.revokeObjectURL(url) }
      await flushCanvas()
      await rpc('advance', { stage:'poster-edit' })
      await rpc('flush')
      options.workspaceActivity?.(false)
      finished = true
    },
    async flush() { if (finished) await flushCanvas() },
    dispose() {
      doc.removeEventListener('sherlock:image-factory-prepared', receive)
      releaseInteraction()
      if (prepared) void rpc('dispose').catch(() => {})
    }
  }
}
