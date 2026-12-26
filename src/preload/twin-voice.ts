// Presets are portable names for local Chinese voices. System identifiers
// vary by OS and language. Never send text to a network speech service.
const presets = {
  'male-clear': { label:'男声 · 清朗', female:false, prefer:/瀚|^han\b|yunxi|云希|kangkang/i, pitch:1, rate:1 },
  'male-calm': { label:'男声 · 沉稳', female:false, prefer:/reed|yunyang|云扬|danny|康康/i, pitch:.91, rate:.92 },
  'male-bright': { label:'男声 · 活力', female:false, prefer:/eddy|yunfeng|云枫|rocko/i, pitch:1.06, rate:1.08 },
  'female-gentle': { label:'女声 · 温柔', female:true, prefer:/婷婷|ting.?ting|xiaoxiao|晓晓|huihui/i, pitch:1, rate:.97 },
  'female-light': { label:'女声 · 明快', female:true, prefer:/sandy|xiaoyi|晓伊|lili/i, pitch:1.08, rate:1.06 },
  'female-steady': { label:'女声 · 知性', female:true, prefer:/shelley|xiaohan|晓涵|tracy/i, pitch:.93, rate:.96 },
}
export type TwinVoice = 'auto' | keyof typeof presets
export const twinVoiceOptions = [
  {value:'auto',label:'跟随形象'},
  ...Object.entries(presets).map(([value,p])=>({value,label:p.label})),
]

export function voicePreference(value:unknown):TwinVoice {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(presets,value)
    ? value as TwinVoice : 'auto'
}
const storageKey = (id:string) => 'ework.twin.local-voice.'+id
export const twinVoiceChanged = 'odyssey:twin-voice-preference'
export const sampleStart = 'odyssey:twin-voice-sample'
export const officeSpeechStart = 'odyssey:twin-office-speech'
export function savedVoice(id:string, win:Window = window):TwinVoice {
  try { return voicePreference(win.localStorage.getItem(storageKey(id))) }
  catch { return 'auto' }
}
export function saveVoice(id:string,value:TwinVoice,win:Window = window) {
  if (!id || savedVoice(id,win) === value) return
  try { win.localStorage.setItem(storageKey(id),value) }
  catch { throw Error('本机无法保存音色，请检查客户端存储权限。') }
  win.dispatchEvent(new Event(twinVoiceChanged))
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
}
export function twinGreeting(name:string) {
  return '你好，我是' + name.trim() + '，很高兴认识你。'
}
