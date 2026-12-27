export const maxNoticeFiles: number
export const maxNoticeBytes: number
export const noticeTypes: string[]
export type Playback = { revision: number; seconds: number; types: string[] }
export function validPlayback(value: unknown): value is Playback
export function validMediaId(value: unknown): value is number
export function matchesMediaHeader(type: string, bytes: Uint8Array): boolean
