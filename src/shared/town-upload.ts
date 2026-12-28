import { createHash } from 'node:crypto'
import { knowledgeFormat } from './knowledge-library'

// Used only by the native importer and the cloud upload handler. The same
// bytes accrue once per account, regardless of path, filename, or device.
export function townUpload(owner: string, name: string) {
  if (!owner || owner === 'local' || name.startsWith('.')) return
  if (
    !['pdf', 'ppt', 'word', 'excel', 'markdown'].includes(knowledgeFormat(name)) &&
    !/\.(txt|html?|epub|pages|key|numbers)$/i.test(name)
  )
    return
  return createHash('sha256').update('ework-town:knowledge:v1\0').update(owner).update('\0')
}
