// Persist only the preset. The server owns the mapping to Seed TTS speakers.
const presets = {
  'male-clear': '男声 · 清朗',
  'male-calm': '男声 · 沉稳',
  'male-bright': '男声 · 活力',
  'female-gentle': '女声 · 温柔',
  'female-light': '女声 · 明快',
  'female-steady': '女声 · 知性',
}
export type TwinVoice = 'auto' | keyof typeof presets
export const twinVoiceOptions = [
  {value:'auto',label:'跟随形象'},
  ...Object.entries(presets).map(([value,label])=>({value,label})),
]

export function voicePreference(value:unknown):TwinVoice {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(presets,value)
    ? value as TwinVoice : 'auto'
}

export type TwinSpeech = { owner: string; text: string; voice: keyof typeof presets; preview: boolean }
export type TwinSpeechError = 'login' | 'denied' | 'limit' | 'unavailable' | 'cancelled'
export type TwinSpeechResult = { error: TwinSpeechError } | { audio: Uint8Array }

export function resolvedTwinVoice(preference: TwinVoice, female: boolean): TwinSpeech['voice'] {
  const voice = voicePreference(preference)
  return voice === 'auto' ? female ? 'female-gentle' : 'male-clear' : voice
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
