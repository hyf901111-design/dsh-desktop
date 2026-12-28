export { send as arrow } from './town-glyphs'
export function resizeDraft(field: HTMLTextAreaElement, limit = 104) {
  field.style.height = '0px'
  const height = Math.max(24, Math.min(limit, field.scrollHeight))
  field.style.height = height + 'px'
  return height
}
