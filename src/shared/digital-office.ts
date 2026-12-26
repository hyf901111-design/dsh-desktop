export type OfficePages = { html: string; conversation: string }
export type OfficeReply = { status: number; body: Record<string, unknown> }
export type OfficeRequest = (action: object) => Promise<OfficeReply>
export type GroupEdit = { version: string; text: string; submit: boolean }
export type GroupStatus = { version: string; phase: 'busy' | 'review' | 'ready'; error?: string }
