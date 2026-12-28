export type DigitalOfficeRow = { id: string; title: string; status?: string; updatedAt: number }
export function projectDigitalOfficeSessions<T extends { byId: object }>(list: T, rows: DigitalOfficeRow[]): T
export function patchDigitalOfficeSidebar(source: string): string
