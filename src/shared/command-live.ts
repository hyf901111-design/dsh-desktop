// This channel carries structural changes inside Odyssey only. A pulse
// can invalidate an action or wake a waiter. It cannot authorize an action.
// No pixels, labels, searches, editor contents, ids or selectors cross it.
export type ScenePart = 'page' | 'modal' | 'controls' | 'results' | 'layout'
export type SceneInterruption = 'obscured' | 'moved'
export type ScenePulse = {
  serial: number
  changed: ScenePart[]
  interrupt?: SceneInterruption
}
export type LiveScene = {
  readonly sequence: number
  wait(after: number, deadline: number, signal: AbortSignal): Promise<void>
}
