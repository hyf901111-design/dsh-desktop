// false means a present array had no qualifying node. An empty title still
// identifies a research session, even when formatting stripped its first line.
export function firstResearchSidebarTitle(nodes) {
  if (!Array.isArray(nodes)) return false
  const node = nodes.find(value => value !== null && typeof value === 'object' &&
    typeof value.id === 'string' && value.id !== '' &&
    (typeof value.name === 'string' && value.name.trim() !== '' || typeof value.title === 'string' && value.title.trim() !== ''))
  if (!node) return false
  const raw = node.name ?? (typeof node.kind === 'string' && node.kind.startsWith('assistant-') && typeof node.excerpt === 'string' ? node.excerpt : node.title)
  const line = typeof raw === 'string' ? raw.split(/\r?\n/).find(part => part.trim() !== '') ?? '' : ''
  return [...line.replace(/^\s{0,3}#{1,6}\s+/, '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\s+/g, ' ').trim()].slice(0,80).join('')
}
