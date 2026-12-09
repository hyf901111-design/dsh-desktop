export const WINDOW_CONTROL_CHANNEL = 'desktop-window:control'
export const WINDOW_CONTROL_STATE_CHANNEL = 'desktop-window:control-state'

export type WindowControl = 'state' | 'close' | 'minimize' | 'toggle-fullscreen'
export type WindowControlState = { fullscreen: boolean }
