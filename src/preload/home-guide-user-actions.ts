const activity = ['beforeinput', 'input', 'compositionstart', 'click', 'dragstart', 'keydown'] as const

/** Focus, hover and scrolling leave playback in control. Editing and commands release it. */
export function observeHomeGuideUserActions(document: Document, onAction: (event:Event) => void, scope?: string) {
  const receive = (event: Event) => {
    const target = event.target as Element | null
    if (!event.isTrusted || !target?.closest || scope && !target.closest(scope)) return
    // The poster's playback button lives inside the editable canvas toolbar.
    if (target.closest('.odyssey-home-guide-resume')) return
    if (event.type === 'click' && !target.closest('button, a[href], [role=button], [role=menuitem], [role=option], [role=tab]')) return
    if (event.type === 'keydown') {
      const key = event as KeyboardEvent
      // Enter can commit the composer without a beforeinput event.
      if (key.isComposing || key.key !== 'Enter' || key.shiftKey || !target.closest('textarea, input, [contenteditable=true]')) return
    }
    onAction(event)
  }
  for (const name of activity) document.addEventListener(name, receive, true)
  return () => { for (const name of activity) document.removeEventListener(name, receive, true) }
}
