export function requestsHistorySearch(text: unknown): boolean
export function requestsMessagingDraft(text: unknown): boolean
export function permitsMessagingDraftReplace(text: unknown): boolean

export function bindAthenaGroupTools(session: object, messageId: string, tools: string[]): () => void
