import { isAbsolute } from 'node:path'
import type { UpdateStatus } from '../../shared/contracts'
import { createMetadataDiagnosticLog } from '../state/generation-delivery-log'

const phases = new Set([
  'idle', 'checking', 'available', 'downloading', 'preparing', 'downloaded',
  'installing', 'updated', 'up-to-date', 'error', 'unsupported'
])
const safeCode = /\b(?:ERR_UPDATER_INVALID_SIGNATURE|errSecCSReqFailed|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ENOSPC|EACCES|EPERM|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED)\b/

// electron-updater forwards response bodies, temporary archive URLs and
// NSError objects to its logger. Only emit known categories, never the inputs.
export function updateLogCategory(value: unknown): string {
  const message = typeof value === 'string' ? value : value instanceof Error ? value.message : ''
  if (typeof message !== 'string') return 'unknown'
  const code = safeCode.exec(message)?.[0]
  if (code) return code
  if (/checksum|sha.?512|hash mismatch|校验失败/i.test(message)) return 'checksum'
  if (/signature|签名/i.test(message)) return 'signature'
  if (/timed?\s*out|超时/i.test(message)) return 'timeout'
  if (/aborted|socket hang up|disconnected/i.test(message)) return 'interrupted'
  if (/range.unsupported|不支持差分Range/i.test(message)) return 'range-unsupported'
  if (/cache|缓存/i.test(message)) return 'cache'
  const status = /\bHTTP(?:\/\d(?:\.\d)?)?\s+([45]\d\d)\b/i.exec(message)
  return status ? `HTTP ${status[1]}` : 'unknown'
}

function version(value?: string): string | undefined {
  return typeof value === 'string' && /^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(value) ? value : undefined
}

// Never serialize the original status. Feed text and native errors can contain
// account names, local paths, signed URLs or credentials.
function metadata(status: UpdateStatus) {
  const { phase, prepareStage, installStage, errorStage, failureReason } = status
  return {
    currentVersion: version(status.currentVersion),
    availableVersion: version(status.availableVersion),
    manual: status.manual === true,
    phase,
    prepareStage: prepareStage && ['checksum', 'checking', 'verifying', 'confirming'].includes(prepareStage) ? prepareStage : undefined,
    installStage: installStage && ['preparing', 'saving', 'restarting'].includes(installStage) ? installStage : undefined,
    errorStage: errorStage && ['check', 'download', 'install'].includes(errorStage) ? errorStage : undefined,
    failureReason: failureReason === 'signature' || failureReason === 'timeout' ? failureReason : undefined,
    code: phase === 'error' ? status.message?.match(safeCode)?.[0] : undefined
  }
}

function createUpdateLog(directory: string) {
  const log = createMetadataDiagnosticLog(directory, 'update', line => JSON.parse(line) as object)
  let previous: string | undefined
  let startedAt: number | undefined

  return (status: UpdateStatus) => {
    const fields = metadata(status)
    const key = JSON.stringify(fields)
    const at = Date.now()
    const start = status.prepareStartedAt
    const preparing = status.phase === 'preparing'
    const newAttempt = preparing && start !== undefined && Number.isSafeInteger(start) &&
      start >= 0 && start <= at && start !== startedAt
    // Progress events can arrive on every chunk. Only persist transitions.
    if (key === previous && !newAttempt) return
    if (newAttempt) startedAt = start
    else if (preparing) startedAt ??= at
    // Include the final duration even though the reducer clears the start
    // timestamp on success, failure or a change of target.
    const prepareMs = startedAt === undefined ? undefined : Math.max(0, at - startedAt)
    if (!preparing) startedAt = undefined
    if (log.write(JSON.stringify({ at, ...fields, prepareMs }))) previous = key
  }
}

let active: { directory: string; write: ReturnType<typeof createUpdateLog> } | undefined

export function recordUpdateDiagnostic(logDirectory: string, status: UpdateStatus): void {
  try {
    if (!logDirectory || !isAbsolute(logDirectory) || !phases.has(status.phase)) return
    if (active?.directory !== logDirectory) {
      active = { directory: logDirectory, write: createUpdateLog(logDirectory) }
    }
    active.write(status)
  } catch {
    // Diagnostics must not prevent delivery of the update status to windows.
  }
}
