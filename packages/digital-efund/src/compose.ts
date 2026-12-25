export const arrow = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>'
export function resizeDraft(field: HTMLTextAreaElement, limit = 104) {
  field.style.height = '0px'
  const height = Math.max(24, Math.min(limit, field.scrollHeight))
  field.style.height = height + 'px'
  return height
}
