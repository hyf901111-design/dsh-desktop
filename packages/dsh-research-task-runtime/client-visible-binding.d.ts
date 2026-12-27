export const NO_BOUND_CANVAS: string
export const LOST_CANVAS_GUIDANCE: string
export function requiresBoundCanvas(name: unknown): boolean
export function isLostCanvasResult(message: unknown, callId: string): boolean
export const NO_VISIBLE_CLIENT: string
export const VISIBLE_MODE_CHANGED: string
export const LOST_VIEW_GUIDANCE: string
export function isVisibleCapabilityTool(name: unknown): boolean
export function isLostViewResult(message: unknown, callId: string): boolean
