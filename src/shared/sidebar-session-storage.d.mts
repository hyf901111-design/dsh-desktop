export const sidebarEditsKey: string
export function sidebarViewKey(): string
export function readSidebarViewMode(win: Window, key: string): 'directory' | 'recent'
export function writeSidebarViewMode(win: Window, key: string, mode: 'directory' | 'recent'): void
export function parseSidebarTimes(raw: unknown): [string, number][] | null
