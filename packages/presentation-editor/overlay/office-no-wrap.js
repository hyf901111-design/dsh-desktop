// PPTX has a single wrap flag per text box. Mixed or missing paragraph
// styles must not disable wrapping for the other lines of the box.
export function officeNoWrap(html) {
  if (!html || !html.includes('white-space')) return false
  const template = document.createElement('template')
  template.innerHTML = html
  const lines = template.content.querySelectorAll('p')
  return lines.length > 0 && Array.from(lines).every(p => p.style.whiteSpace === 'pre')
}
