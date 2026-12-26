// Presets are portable names for local Chinese voices. System identifiers
// vary by OS and language. Never send text to a network speech service.
export const presets = {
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

export type TwinAudio = { voice: TwinVoice; readAloud: boolean }
export type TwinAudioUpdate = { voice: TwinVoice } | { readAloud: boolean }
export function audioUpdate(change: unknown): TwinAudioUpdate | undefined {
  if (!change || typeof change !== 'object' || Object.keys(change).length !== 1) return
  if ('voice' in change) {
    const voice = voicePreference(change.voice)
    if (voice === change.voice) return { voice }
  }
  if ('readAloud' in change && typeof change.readAloud === 'boolean') return { readAloud: change.readAloud }
}
