import { FOCUSED_RESEARCH_VOICE_SHORTCUT, usesFocusedResearchVoiceShortcut, type ResearchVoiceApi, type ResearchVoiceEvent, type ResearchVoiceRequest, type ResearchVoiceResult } from '../shared/research-voice'

import { captureComposerMicrophone } from './composer-microphone'

type ResearchVoiceIpcRenderer = {
  invoke(channel: string, value: unknown): Promise<unknown>
  on(channel: string, listener: (event: unknown, value: ResearchVoiceEvent) => void): unknown
  removeListener(channel: string, listener: (event: unknown, value: ResearchVoiceEvent) => void): unknown
}

export function createResearchVoiceBridge(ipcRenderer: ResearchVoiceIpcRenderer, platform = process.platform, captureMicrophone = captureComposerMicrophone): ResearchVoiceApi {
  const invoke = (action: string, value: unknown) => ipcRenderer.invoke('research:voice:' + action, value) as Promise<ResearchVoiceResult>
  type Owner = {
    value: ResearchVoiceRequest
    abort: AbortController
    microphone?: Awaited<ReturnType<typeof captureComposerMicrophone>>
    unsubscribe?: () => void
    uploading: number
  }
  let owner: Owner | undefined
  const owns = (value: ResearchVoiceRequest) => owner?.value.requestId === value.requestId && owner.value.sessionId === value.sessionId
  function release(owned: Owner, flush = false) {
    if (owner !== owned) return
    owned.microphone?.stop(flush)
    owner = undefined
    owned.abort.abort()
    owned.unsubscribe?.()
  }
  return Object.freeze({
    ...(usesFocusedResearchVoiceShortcut(platform) ? { shortcut: FOCUSED_RESEARCH_VOICE_SHORTCUT } : {}),
    setActive: (value) => invoke('set-active', value),
    start: (value) => invoke('start', value),
    async startComposer(value) {
      if (owner) return { ok: false }
      const owned: Owner = { value, abort: new AbortController(), uploading: 0 }
      owner = owned
      try {
        const result = await invoke('start-composer', value)
        if (owner !== owned) return { ok: false }
        if (!result.ok || result.source !== 'cloud') { release(owned); return result }
        const releaseOnEvent = (_event: unknown, event: ResearchVoiceEvent) => {
          if (!('requestId' in event) || !owns(event)) return
          if (event.type === 'state' && event.state === 'transcribing' || ['final', 'error', 'cancelled'].includes(event.type)) release(owned)
        }
        ipcRenderer.on('research:voice:event', releaseOnEvent)
        owned.unsubscribe = () => ipcRenderer.removeListener('research:voice:event', releaseOnEvent)
        const disconnect = () => {
          if (owner !== owned) return
          release(owned)
          void invoke('cancel', value).catch(() => undefined)
        }
        try {
          owned.microphone = await captureMicrophone(owned.abort.signal, (pcm, level) => {
            if (owner !== owned) return
            if (owned.uploading >= 4) { disconnect(); return }
            owned.uploading++
            void invoke('composer-audio', { ...value, pcm, level }).then(receipt => {
              if (!receipt?.ok) disconnect()
            }, disconnect).finally(() => { owned.uploading-- })
          }, disconnect)
        } catch {
          if (owner !== owned) return { ok: false }
          release(owned)
          return invoke('start-composer-local', value)
        }
        if (owner === owned) return result
        owned.microphone.stop(false)
        return { ok: false }
      } catch (error) {
        release(owned)
        throw error
      }
    },
    stop(value) {
      if (owner && owns(value)) release(owner, true)
      return invoke('stop', value)
    },
    cancel(value) {
      if (owner && owns(value)) release(owner)
      return invoke('cancel', value)
    },
    subscribe(listener) {
      const receive = (_event: unknown, value: ResearchVoiceEvent) => listener(value)
      ipcRenderer.on('research:voice:event', receive)
      return () => { ipcRenderer.removeListener('research:voice:event', receive) }
    }
  } satisfies ResearchVoiceApi)
}
