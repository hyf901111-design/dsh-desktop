export type OfficePages = { html: string; conversation: string }
export type OfficeReply = { status: number; body: Record<string, unknown> }
// The studio never needs the agent's instructions, permissions, memory or messages.
export type StudioAgent = { id: string; name: string; character: string }
export type OfficeRequest = (action: object) => Promise<OfficeReply>
export type GroupEdit = { version: string; text: string; submit: boolean }
export type GroupStatus = { version: string; phase: 'busy' | 'ready'; error?: string }

// Display-only projection. Never expose a resumable job, assistant binding or
// history cursor for saved conversations that predate venue attribution.
export type OfficeArchive = {
  title: string
  updatedAt: number
  lines: { label: string; text: string }[]
}[]
