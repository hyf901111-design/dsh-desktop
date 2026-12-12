import React, { useLayoutEffect, useRef } from 'react'

const widthKey = 'sherlock.knowledge.navigation-width'

export function KnowledgeNavigationDivider({ navigationId }: { navigationId: string }) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const divider = ref.current
    const body = divider?.parentElement
    const nav = divider?.ownerDocument.getElementById(navigationId)
    const win = divider?.ownerDocument.defaultView
    if (!divider || !body || !nav || !win) return

    let preference: number | undefined
    let drag: { pointer: number; x: number; width: number; previous: number | undefined } | undefined
    try {
      const stored = Number(win.localStorage.getItem(widthKey))
      if (Number.isFinite(stored) && stored > 0) preference = stored
    } catch { /* Resizing still works when storage is unavailable. */ }

    const bounds = () => {
      const layout = win.getComputedStyle(body)
      const min = parseFloat(layout.getPropertyValue('--knowledge-nav-min'))
      const available = body.clientWidth - parseFloat(layout.paddingLeft) - parseFloat(layout.paddingRight)
      const max = Math.max(min, Math.min(available * parseFloat(layout.getPropertyValue('--knowledge-nav-fraction')),
        available - parseFloat(layout.getPropertyValue('--knowledge-list-min')),
        parseFloat(layout.getPropertyValue('--knowledge-nav-max'))))
      return { min, max }
    }
    const describe = () => {
      const { min, max } = bounds()
      divider.setAttribute('aria-valuemin', String(min))
      divider.setAttribute('aria-valuemax', String(Math.round(max)))
      divider.setAttribute('aria-valuenow', String(nav.offsetWidth))
    }
    const layout = (next: number | undefined) => {
      preference = next
      if (next === undefined) body.style.removeProperty('--knowledge-nav-width')
      else body.style.setProperty('--knowledge-nav-width', `${next}px`)
      describe()
    }
    const resize = (width: number) => {
      const { min, max } = bounds()
      layout(Math.round(Math.min(max, Math.max(min, width))))
    }
    const save = () => {
      try {
        if (preference === undefined) win.localStorage.removeItem(widthKey)
        else win.localStorage.setItem(widthKey, String(preference))
      } catch { /* The current preference remains in use. */ }
    }
    const start = (event: PointerEvent) => {
      if (event.button !== 0 || drag) return
      event.preventDefault()
      divider.focus({ preventScroll: true })
      divider.setPointerCapture(event.pointerId)
      drag = { pointer: event.pointerId, x: event.clientX, width: nav.offsetWidth, previous: preference }
      divider.dataset.resizing = ''
    }
    const move = (event: PointerEvent) => {
      if (drag?.pointer !== event.pointerId) return
      resize(drag.width + event.clientX - drag.x)
    }
    const finish = (event: PointerEvent) => {
      if (drag?.pointer !== event.pointerId) return
      const { previous } = drag
      drag = undefined
      delete divider.dataset.resizing
      if (event.type === 'pointerup') save()
      else layout(previous)
    }
    const adjust = (event: KeyboardEvent) => {
      const { min, max } = bounds()
      const step = event.shiftKey ? 48 : 16
      const widths = { ArrowLeft: nav.offsetWidth - step, ArrowRight: nav.offsetWidth + step, Home: min, End: max }
      if (!Object.hasOwn(widths, event.key)) return
      event.preventDefault()
      resize(widths[event.key as keyof typeof widths])
      save()
    }
    const reset = () => { layout(undefined); save() }
    const events = new AbortController()
    const options = { signal: events.signal }
    divider.addEventListener('pointerdown', start, options)
    divider.addEventListener('pointermove', move, options)
    divider.addEventListener('pointerup', finish, options)
    divider.addEventListener('pointercancel', finish, options)
    divider.addEventListener('lostpointercapture', finish, options)
    divider.addEventListener('keydown', adjust, options)
    divider.addEventListener('dblclick', reset, options)
    const observer = new win.ResizeObserver(describe)
    observer.observe(body)
    observer.observe(nav)
    layout(preference)
    return () => { events.abort(); observer.disconnect() }
  }, [navigationId])

  return <div ref={ref} className="knowledge-navigation-divider" role="separator" aria-label="调整知识库分类栏宽度"
    aria-orientation="vertical" aria-controls={navigationId} tabIndex={0} />
}
