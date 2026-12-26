export type OfficePages = { html: string; conversation: string }
export type OfficeReply = { status: number; body: Record<string, unknown> }
export type OfficeRequest = (action: object) => Promise<OfficeReply>
export type GroupEdit = { version: string; text: string; submit: boolean }
export type GroupStatus = { version: string; phase: 'busy' | 'review' | 'ready'; error?: string }
export type GroupReview = { id: string; recipient: string; text: string; name: string; version: string }

// Display-only projection. Never expose a resumable job, assistant binding or
// history cursor for saved conversations that predate venue attribution.
export type OfficeArchive = {
  title: string
  updatedAt: number
  lines: { label: string; text: string }[]
}[]
