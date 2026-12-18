// Adapted from Freefall src/freefall/audio/utterance.py, unchanged through
// v0.3.0 (8fc22dd). See docs/licenses/Freefall-MIT.txt.
// Preserve parenthesized instructions. Only discard recognized acoustic annotations.
export function cleanSpeech(text: string) {
  const words = text.replace(/[\[(（*]\s*(?:blank_audio|silence|music|laughs?|coughs?|coughing|noise|applause|静音|音乐|噪音|掌声|笑声)\s*[\])）*]|[♪♫]+/giu, ' ')
    .trim().replace(/\s+/gu, ' ')
  return /[\p{L}\p{N}]/u.test(words) ? words : ''
}

function normalize(value: string) {
  return value.toLowerCase().replace(/’/gu, "'").normalize('NFD').replace(/\p{Mn}/gu, '')
    .replace(/\p{P}/gu, p => p === "'" || p === '-' ? p : ' ').trim().replace(/\s+/gu, ' ')
}
const stops = new Set([
  'stop','stop it','stop now','stop that','cancel','cancel that','cancel it','abort','halt','never mind','nevermind','freeze',
  'arrête','arrête-toi','arrête toi','arrête ça','stoppe','annule','annuler','para','pare','detente','alto','cancela','basta','parar',
  'stopp','abbrechen','aufhören','hör auf','توقف','وقف','قف','أوقف','كفى','إلغاء','ألغ','रुको','बंद करो','रुक जाओ',
  '止めて','やめて','ストップ','止まれ','멈춰','그만','정지','стоп','остановись','хватит','отмена'
].map(normalize))

export function stopCommand(text: string) {
  const s = normalize(text).replace(/^(?:(?:hey|ok|okay|please|freefall|s'il te plait|por favor|bitte|من فضلك) )+/u, '')
    .replace(/(?: (?:please|freefall|s'il te plait|por favor|bitte|من فضلك))+$/u, '')
  if (/^(?:请|麻烦你)?(?:先)?(暂停|停一下|停止操作|取消操作|停下来|停下|停止|停|别动|别点了|不要继续|取消|等一下)\1{0,2}(?:吧|了)?$/u.test(s.replace(/ /gu, ''))) return true
  const parts = s.split(' ')
  return stops.has(s) || parts.length <= 3 && parts.every(word => word === parts[0]) && stops.has(parts[0]!)
}
