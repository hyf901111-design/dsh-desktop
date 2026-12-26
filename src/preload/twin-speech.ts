import type { TwinSpeech, TwinSpeechError, TwinSpeechResult } from '../shared/twin-voice'
export { resolvedTwinVoice } from '../shared/twin-voice'

type Completion = (error?: TwinSpeechError) => void
type Player = (request: TwinSpeech, signal: AbortSignal, done: Completion) => void
let player: Player | undefined
export function setTwinSpeechPlayer(value?: Player) { player = value }
export function playTwinSpeech(request: TwinSpeech, signal: AbortSignal, done: Completion) {
  if (signal.aborted) return
  if (!request.owner || !player) return done('login')
  try { player(request, signal, done) }
  catch { done('unavailable') }
}

export function speechMessage(error: TwinSpeechError, en = false) {
  switch (error) {
    case 'login': return en ? 'Sign in to EWork to play voices.' : '请登录 EWork 后使用分身语音'
    case 'denied': return en ? 'Voice access is unavailable for this account.' : '当前账号未开通语音服务'
    case 'limit': return en ? 'Voice limit reached. Try later.' : '语音调用已达上限，请稍后再试'
    default: return en ? 'Voice playback is unavailable. Try again.' : '火山引擎语音暂不可用，请重试'
  }
}

// Audio never crosses into the sandboxed office or transcript frames.
export function hostedTwinPlayer(
  synthesize: (id: string, request: TwinSpeech) => Promise<TwinSpeechResult>,
  cancel: (id: string) => void,
): Player {
  return (request, signal, done) => {
    const id = crypto.randomUUID()
    let pending = true, closed = false
    let audio: HTMLAudioElement | undefined, url: string | undefined
    const stop = () => finish('cancelled')
    const finish = (error?: TwinSpeechError) => {
      if (closed) return
      closed = true
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      if (pending) cancel(id)
      if (audio) {
        audio.onended = audio.onerror = null
        audio.pause()
        audio.removeAttribute('src')
      }
      if (url) URL.revokeObjectURL(url)
      if (!signal.aborted) done(error)
    }
    let timer = setTimeout(() => finish('unavailable'), 98000)
    signal.addEventListener('abort', stop, { once: true })
    void synthesize(id, request).then(result => {
      pending = false
      if (closed) return
      if ('error' in result) return finish(result.error)
      clearTimeout(timer)
      timer = setTimeout(() => finish('unavailable'), Math.max(25000, request.text.length * 800))
      url = URL.createObjectURL(new Blob([new Uint8Array(result.audio)], { type: 'audio/mpeg' }))
      audio = new Audio(url)
      audio.onended = () => finish()
      audio.onerror = () => finish('unavailable')
      return audio.play()
    }).catch(() => finish('unavailable'))
  }
}
