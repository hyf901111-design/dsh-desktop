import { speechProfile } from './speech-profile.js'
import { Buffer } from 'node:buffer'

export const speechUrl = 'https://openspeech.bytedance.com/api/v3/plan/tts/unidirectional'
// Seed TTS 2.0 costs 1350 AFP per 10,000 billable characters.
const unitsPerCharacter = 135000

// Keep provider identifiers server-side. Existing slide narration omits voice.
const twinSpeakers = {
  'male-clear': 'zh_male_taocheng_uranus_bigtts',
  'male-calm': speechProfile.speaker,
  'male-bright': 'zh_male_liufei_uranus_bigtts',
  'female-gentle': 'zh_female_vv_uranus_bigtts',
  'female-light': 'zh_female_tianmeitaozi_uranus_bigtts',
  'female-steady': 'zh_female_gaolengyujie_uranus_bigtts'
}

export function speechInput(input) {
  if (typeof input?.text !== 'string' || !input.text.trim() || input.text.length > 600) throw Error('speech text')
  const text = input.text.trim()
  const { voice } = input
  if (voice !== undefined && (typeof voice !== 'string' || !Object.hasOwn(twinSpeakers, voice))) throw Error('speech voice')
  const speaker = voice === undefined ? speechProfile.speaker : twinSpeakers[voice]
  return {
    voice,
    // The provider can count a non-ASCII character as two billing characters.
    amountUnits: Array.from(text).reduce((n, c) => n + (c.codePointAt(0) > 127 ? 2 : 1), 0) * unitsPerCharacter,
    wire: JSON.stringify({ req_params: { text, speaker, audio_params: { format: speechProfile.format, sample_rate: speechProfile.sampleRate } } })
  }
}

export function decodeSpeech(body, reserved) {
  const chunks = []
  let complete = false, billed
  for (const line of body.toString('utf8').split('\n')) {
    if (!line.trim()) continue
    const frame = JSON.parse(line)
    if (complete) throw Error('unexpected speech frame')
    if (frame.code === 20000000) complete = true
    else if (frame.code !== 0) throw Error('speech synthesis failed')
    if (Number.isSafeInteger(frame.usage?.text_words) && frame.usage.text_words > 0)
      billed = frame.usage.text_words * unitsPerCharacter
    if (frame.data) chunks.push(Buffer.from(frame.data, 'base64'))
  }
  const audio = Buffer.concat(chunks)
  if (!complete || !audio.length) throw Error('incomplete speech')
  return { audio, units: billed !== undefined && billed <= reserved ? billed : undefined }
}
