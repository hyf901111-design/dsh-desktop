export type OfficePages = { html: string; conversation: string }
export type OfficeReply = { status: number; body: Record<string, unknown> }
export type OfficeRequest = (action: object) => Promise<OfficeReply>
