import { memo, useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { CanvasScope } from '../../shared/image-factory-canvas'

type Flash = { revision: number; delay: number; previousImageUrl?: string }
type Listener = (flash?: Flash, endedRevision?: number) => void
type Listeners = Map<string, Listener>

export function useLiveLayerHighlights(doc: Document, scope: CanvasScope, sceneId?: string) {
  const [listeners] = useState<Listeners>(() => new Map())
  const owner = useRef<{ scope: CanvasScope; sceneId?: string }>()
  const revision = useRef(0)
  const timers = useRef(new Set<number>())
  useLayoutEffect(() => {
    owner.current = { scope, sceneId }
    const clear = () => {
      for (const timer of timers.current) doc.defaultView?.clearTimeout(timer)
      timers.current.clear()
      for (const notify of listeners.values()) notify()
    }
    const surfaceChanged = () => { if (doc.body.dataset.workspaceSurface !== 'image-factory') clear() }
    doc.addEventListener('sherlock:workspace-surface-change', surfaceChanged)
    return () => {
      doc.removeEventListener('sherlock:workspace-surface-change', surfaceChanged)
      owner.current = undefined
      clear()
    }
  }, [doc, scope, sceneId, listeners])

  const highlightLiveLayers = useCallback((target: CanvasScope, id: string, layerIds: string[], previousImageUrl?: string) => {
    const win = doc.defaultView
    if (!win || doc.body.dataset.workspaceSurface !== 'image-factory' || owner.current?.scope !== target || owner.current?.sceneId !== id) return
    const changed = [...new Set(layerIds)].filter(key => listeners.has(key))
    if (!changed.length) return
    const next = ++revision.current
    const before = previousImageUrl && !win.matchMedia('(prefers-reduced-motion: reduce)').matches ? previousImageUrl : undefined
    // A large batch finishes revealing within the same brief interval as a small one.
    const stagger = Math.min(35, 140 / Math.max(1, changed.length - 1))
    changed.forEach((key, index) => listeners.get(key)?.({ revision: next, delay: Math.round(index * stagger), previousImageUrl: before }))
    const timer = win.setTimeout(() => {
      timers.current.delete(timer)
      for (const key of changed) listeners.get(key)?.(undefined, next)
    }, 800)
    timers.current.add(timer)
  }, [doc, listeners])
  return { listeners, highlightLiveLayers }
}

export const LiveLayerHighlight = memo(function LiveLayerHighlight({ listeners, layerId, imageStyle }: {
  listeners: Listeners; layerId: string; imageStyle?: CSSProperties
}) {
  const [flash, setFlash] = useState<Flash>()
  useLayoutEffect(() => {
    listeners.set(layerId, (next, ended) => setFlash(old => ended === undefined || old?.revision === ended ? next : old))
    return () => { listeners.delete(layerId) }
  }, [listeners, layerId])
  if (!flash) return null
  const delay = flash.delay + 'ms'
  const before = imageStyle && flash.previousImageUrl
  return <span key={flash.revision} aria-hidden="true" className="if-live-layer-highlight" data-live-layer-highlight={layerId}
    data-live-wipe={before ? '' : undefined} style={{ ...imageStyle, animationDelay: delay }}>
    {before && <img className="if-poster-before" draggable={false} alt="" src={before} style={{ animationDelay: delay }}
      onError={event => { event.currentTarget.hidden = true }}/>}
  </span>
})
