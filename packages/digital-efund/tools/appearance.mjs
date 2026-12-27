// Style indices are stable across existing clients, contacts and the 3D scene.
// No unbounded strings, images, remote URLs or profile text cross this boundary.
export const outfitCount = 10
const sizes = {
  gender: 3,
  hair: 20,
  hairColor: 20,
  skin: 9,
  face: 6,
  eyes: 6,
  brows: 6,
  smile: 6,
  glasses: 6,
  build: 5,
  height: 5,
  outfit: outfitCount,
  jacket: 18,
  trousers: 7,
}
const flags = ['freckles', 'beard', 'earrings']
const size = 1 + Object.keys(sizes).length + flags.length

// Public identity contains only a portable preset, never an engine name,
// sample, URL or the listener's choice to enable/disable local playback.
const voices = new Set(['auto', 'male-clear', 'male-calm', 'male-bright', 'female-gentle', 'female-light', 'female-steady'])
export function readVoice(value) {
  if (voices.has(value)) return value
}

export function readAppearance(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.v !== 1 ||
      Object.keys(value).length !== size) return
  const clean = { v: 1 }
  for (const [key, count] of Object.entries(sizes)) {
    const index = value[key]
    if (!Object.hasOwn(value, key) || !Number.isInteger(index) || index < 0 || index >= count) return
    clean[key] = index
  }
  for (const key of flags) {
    if (!Object.hasOwn(value, key) || typeof value[key] !== 'boolean') return
    clean[key] = value[key]
  }
  return clean
}

// One derived name for every primary. Leave room for the suffix in the
// 48-code-unit profile field and never split a supplementary character.
export function primaryName(owner) {
  const suffix = '的数字分身'
  const name = typeof owner === 'string' ? owner.replace(/[\u0000-\u001f\u007f]/g, '').trim() : ''
  if (!name) return '数字分身'
  const prefix = name.length > 48 - suffix.length
    ? name.slice(0, 47 - suffix.length).replace(/[\uD800-\uDBFF]$/, '') + '…'
    : name
  return prefix + suffix
}
