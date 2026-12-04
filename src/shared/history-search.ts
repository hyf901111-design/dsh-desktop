export type HistoryHit = { sessionId: string; seq: number; excerpt: string; role: 'user' | 'assistant'; citation: string }
export const historySessionId = /^session-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu
export const historyCitation = (id: string, seq: number) => 'sherlock-history://session/' + id + '/' + seq
