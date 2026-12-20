import type {GuideSlot} from './command-guide'

// This channel carries structural changes inside Odyssey only. A pulse
// can invalidate an action or wake a waiter. It cannot authorize an action.
// Only catalog keys and regions. No pixels, user labels, document
// contents, identifiers, selectors, queries or coordinates cross it.
export type ScenePart = 'page' | 'modal' | 'controls' | 'results' | 'layout'
export type SceneInterruption = 'obscured' | 'moved'
export type ScenePulse = {
  serial: number
  changed: ScenePart[]
  interrupt?: SceneInterruption
  targets?:GuideSlot[]
}
export type LiveScene = {
  readonly sequence: number
  readonly targets?: readonly GuideSlot[]
  wait(after: number, deadline: number, signal: AbortSignal): Promise<void>
}
