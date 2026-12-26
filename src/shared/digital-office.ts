export type OfficePages = { html: string; conversation: string }
export type OfficeReply = { status: number; body: Record<string, unknown> }
export type OfficeRequest = (action: object) => Promise<OfficeReply>

// Display-only projection. Never expose a resumable job, assistant binding or
// history cursor for saved conversations that predate venue attribution.
export type OfficeArchive = {
  title: string
  updatedAt: number
  lines: { label: string; text: string }[]
}[]
