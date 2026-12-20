import type { Input, WebContents } from 'electron'

// Observe only this Odyssey session. Do not reserve Escape globally, consume
// the event, record text, or move keyboard focus. The first press can still
// close a menu, cancel composition or dismiss an editor.
export function watchCommandBrake(contents: WebContents, stop: () => void, clock = () => performance.now()) {
  let first: number | undefined
  let released = false
  const reset = () => {
    first = undefined
    released = false
  }
  const key = (_event: unknown, input: Input) => {
    if (input.isComposing || input.shift || input.alt || input.meta || input.control || input.key !== 'Escape') {
      reset()
      return
    }
    if (input.type === 'keyUp') {
      released = true
      return
    }
    if (input.type !== 'keyDown' || input.isAutoRepeat) return
    const now = clock()
    if (first !== undefined && released && now >= first && now - first <= 1000) {
      reset()
      stop()
      return
    }
    first = now
    released = false
  }
  contents.on('before-input-event', key)
  contents.on('blur', reset)
  return () => {
    reset()
    contents.off('before-input-event', key)
    contents.off('blur', reset)
  }
}
