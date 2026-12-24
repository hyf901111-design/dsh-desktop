export const FOCUSED_RESEARCH_VOICE_SHORTCUT = 'Alt+Shift+V'

export function usesFocusedResearchVoiceShortcut(platform: string): platform is 'linux' | 'win32' {
  return platform === 'linux' || platform === 'win32'
}

export type ResearchVoiceResult = { ok: boolean; error?: string; source?: 'cloud' }
export type ResearchVoiceActiveRequest = { sessionId: string; active: boolean }
export type ResearchVoiceRequest = { sessionId: string; requestId: string }
export type ResearchVoiceState = 'authorizing' | 'listening' | 'transcribing'

type ResearchVoiceCaptureEvent =
  | { type: 'state'; state: ResearchVoiceState }
  | { type: 'partial'; text: string; source?: 'cloud' }
  | { type: 'level'; level: number }
  | { type: 'input-stalled' | 'input-restored' | 'input-incomplete' }
  | { type: 'final'; text: string }
  | { type: 'utterance'; text: string; clearSpeech?: boolean; quoted?: true; continuationMs?: number }
  | { type: 'error'; code: string; message: string }
  | { type: 'cancelled' }

export type ResearchVoiceNativeEvent =
  | { type: 'command-lead'; requestId: string }
  | { type: 'command-frame' | 'command-end'; requestId: string; commandPcm?: Uint8Array; quietAfterSample?: number; sustainedSpeech?: boolean }
  | { type: 'command-reset'; requestId: string; witness?: string; peer?: string; reviewTail?: Uint8Array }
  | { type: 'command-down'; requestId: string }
  | { type: 'command-up'; requestId: string }
  | { type: 'toggle' }
  | { type: 'hold-start' }
  | { type: 'finish' }
  | (ResearchVoiceCaptureEvent & { requestId: string; commandPcm?: Uint8Array; reviewText?: string })

export type ResearchVoiceEvent =
  | ({ type: 'command-lead' | 'command-onset' | 'command-sustained' } & ResearchVoiceRequest)
  | { type: 'toggle'; sessionId: string }
  | { type: 'hold-start'; sessionId: string }
  | { type: 'finish'; sessionId: string }
  | (ResearchVoiceCaptureEvent & ResearchVoiceRequest)

export type ResearchVoiceApi = {
  shortcut?: string
  setActive(value: ResearchVoiceActiveRequest): Promise<ResearchVoiceResult>
  start(value: ResearchVoiceRequest): Promise<ResearchVoiceResult>
  startComposer(value: ResearchVoiceRequest): Promise<ResearchVoiceResult>
  stop(value: ResearchVoiceRequest): Promise<ResearchVoiceResult>
  cancel(value: ResearchVoiceRequest): Promise<ResearchVoiceResult>
  subscribe(listener: (event: ResearchVoiceEvent) => void): () => void
}
