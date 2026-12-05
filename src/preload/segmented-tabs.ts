import styles from './segmented-tabs.css?raw'

export function mountSegmentedTabStyles(document: Document) {
  if (document.getElementById('odyssey-segmented-tab-styles')) return
  const style = document.createElement('style')
  style.id = 'odyssey-segmented-tab-styles'
  style.textContent = styles
  document.head.append(style)
}

export function handleSegmentedTabKey(
  event: Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'preventDefault' | 'stopPropagation'>,
  track: HTMLElement
) {
  if (event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  event.stopPropagation()
  const tabs = [...track.querySelectorAll<HTMLButtonElement>('button[role=tab]:enabled')]
  const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1)
    : tabs.find(tab => tab.getAttribute('aria-selected') !== 'true')
  next?.click()
  next?.focus({ preventScroll: true })
}
