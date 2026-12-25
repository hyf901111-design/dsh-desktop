import React, { useEffect, useRef, useState } from 'react'
import { fallbackFace, cachedThumbnail, portraitKey, requestThumbnail, seedOf, type Figure, type PortraitView } from '../../../packages/digital-efund/tools/figure.mjs'

export function FigureImage({ person, view = 'loop' }: { person: Figure; view?: PortraitView }) {
  const holder = useRef<HTMLSpanElement>(null)
  const key = portraitKey(person, view)
  const [result, setResult] = useState<{ key: string; image: string; owner: string }>()
  const image = result?.key === key ? result.image : cachedThumbnail(key)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const node = holder.current
    if (!node || typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(entries => setVisible(!!entries[0]?.isIntersecting),
      view === 'loop' ? undefined : { rootMargin: '240px', scrollMargin: '240px' } as IntersectionObserverInit)
    observer.observe(node)
    return () => observer.disconnect()
  }, [view])
  useEffect(() => {
    if (!visible || result?.key === key) return
    return requestThumbnail(person, view, image => setResult({ key, image, owner: person.id }))
  }, [key, visible, result?.key])
  const animate = view === 'loop'
  // A palette change keeps the same cut on screen until its new tint is ready.
  const previous = !animate && result?.owner === person.id ? result.image : undefined
  return <span ref={holder} className="im-figure-image" aria-hidden="true"
    data-loop={animate && !!image} data-visible={visible} data-render={image ? 'model' : 'vector'}>
    <img alt="" draggable={false} src={image || previous || fallbackFace(person, view)}
      style={{ animationDelay: -(seedOf(person.id) % 4700) + 'ms' }} />
  </span>
}

export function DigitalAvatar({ person }: { person: Figure }) {
  return <span className="im-avatar im-digital-avatar" aria-hidden="true"
    style={{ '--im-portrait-tint': ['#d4e4f3', '#dfe6d9', '#f5e1cd', '#e6dff2'][seedOf(person.id) % 4] } as React.CSSProperties}>
    <FigureImage person={person} />
  </span>
}
