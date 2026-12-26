import { presets, voicePreference, type TwinAudio, type TwinAudioUpdate, type TwinVoice } from '../shared/twin-voice'
export { voicePreference, twinVoiceOptions, type TwinVoice } from '../shared/twin-voice'

// The desktop shell listens on a fresh loopback port after every launch.
// Its private IPC store survives that origin change. Browser previews have
// no native preload and use their own storage instead.
type AudioStore = (id: string, change?: TwinAudioUpdate) => TwinAudio | null
let nativeStorage: AudioStore | undefined
export function setTwinVoiceStorage(storage?: AudioStore) { nativeStorage = storage }

const storageKey = (id:string) => 'ework.twin.local-voice.'+id
export const twinVoiceChanged = 'odyssey:twin-voice-preference'
export const sampleStart = 'odyssey:twin-voice-sample'
export const officeSpeechStart = 'odyssey:twin-office-speech'
export function savedVoice(id:string, win:Window = window):TwinVoice {
  if (nativeStorage) return voicePreference(nativeStorage(id)?.voice)
  try { return voicePreference(win.localStorage.getItem(storageKey(id))) }
  catch { return 'auto' }
}
export function saveVoice(id:string,value:TwinVoice,win:Window = window) {
  if (!id) return
  if (nativeStorage) {
    if (nativeStorage(id, { voice: value })?.voice !== value) throw Error('本机无法保存音色，请重试。')
  } else {
    try { win.localStorage.setItem(storageKey(id),value) }
    catch { throw Error('本机无法保存音色，请检查客户端存储权限。') }
  }
  win.dispatchEvent(new Event(twinVoiceChanged))
}

const readKey = (id: string) => 'ework.office.read-aloud.' + id
export function savedReadAloud(id: string, win: Window = window) {
  // Never unmute a signed-in user because a native read failed.
  if (nativeStorage) return nativeStorage(id)?.readAloud === true
  try { return win.localStorage.getItem(readKey(id)) !== '0' } catch { return true }
}
export function saveReadAloud(id: string, readAloud: boolean, win: Window = window) {
  if (nativeStorage) return nativeStorage(id, { readAloud })?.readAloud === readAloud
  try { win.localStorage.setItem(readKey(id), readAloud ? '1' : '0'); return true } catch { return false }
}

export function localSpeech(list:SpeechSynthesisVoice[], preference:TwinVoice, female:boolean) {
  const preset = presets[preference==='auto' ? (female ? 'female-gentle' : 'male-clear') : preference]
  const voices = list.filter(v=>v.localService && /^zh[-_](CN|Hans)(?:\b|_)/i.test(v.lang))
  const direct = voices.find(v=>preset.prefer.test(v.name))
  const same = direct ?? voices.find(v=>Object.values(presets).some(p=>p.female===preset.female && p.prefer.test(v.name)))
  const voice = same ?? voices.find(v=>v.default) ?? voices[0]
  if (!voice) return
  // On systems with only one Mandarin voice, gently adjust the register
  // and cadence so the presets still sound distinct.
  const pitch = same ? preset.pitch : preset.pitch * (preset.female ? 1.12 : .84)
  return {voice, pitch, rate:preset.rate}
}
export function configureSpeech(u:SpeechSynthesisUtterance, selected:NonNullable<ReturnType<typeof localSpeech>>) {
  u.voice = selected.voice
  u.lang = selected.voice.lang
  u.rate = selected.rate
  u.pitch = selected.pitch
  // The local Mandarin voices have different output levels. Apply headroom
  // to the engine actually used (including fallback), never the device mixer.
  const name = selected.voice.name
  const limit = /^(?:瀚（高音质）|Han \(Premium\))$/i.test(name) ? .72
    : /^(?:婷婷|Tingting(?: \(中文（中国大陆）\))?)$/i.test(name) ? .83 : 1
  u.volume = Math.min(u.volume ?? 1, limit)
}
export function twinGreeting(name:string) {
  return '你好，我是' + name.trim() + '，很高兴认识你。'
}
