import { esc, type Task } from './collaboration'

// The sandbox has no network or general HTML renderer. Only render formatting
// that can be derived from plain text; links and HTML stay inert.
function inline(text: string) {
  return esc(text)
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/^\s*#{1,5}[ \t]+(.+)$/, '<strong>$1</strong>')
}
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((v) => v.trim())
export function reportBody(raw: string) {
  const lines = raw.split(/\r?\n/)
  const result: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!line.includes('|') || !lines[i + 1]?.includes('|')) {
      result.push(inline(line))
      continue
    }
    const headers = cells(line)
    const bars = cells(lines[i + 1])
    if (
      headers.length < 2 ||
      headers.length > 12 ||
      bars.length !== headers.length ||
      !bars.every((s) => /^:?-{3,}:?$/.test(s)) ||
      !lines[i + 2]?.includes('|') ||
      cells(lines[i + 2]).length !== headers.length
    ) {
      result.push(inline(line))
      continue
    }
    const head = headers.map((h) => '<th scope="col">' + inline(h) + '</th>').join('')
    const rows = []
    i++
    while (lines[i + 1]?.includes('|')) {
      const values = cells(lines[i + 1])
      if (values.length !== headers.length) break
      rows.push('<tr>' + values.map((v) => '<td>' + inline(v) + '</td>').join('') + '</tr>')
      i++
    }
    result.push(
      '<div class="office-table" tabindex="0" role="region" aria-label="协作表格"><table><thead><tr>' +
        head +
        '</tr></thead><tbody>' +
        rows.join('') +
        '</tbody></table></div>',
    )
  }
  return result.join('\n')
}

export function reviewNote(job: Task) {
  if (!job.summary || !job.warnings?.length) return ''
  return (
    '<div class="report-check" role="status"><strong>请复核</strong>' +
    job.warnings.map((v) => '<div>' + esc(v) + '</div>').join('') +
    '</div>'
  )
}
