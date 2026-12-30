import type { UpdateLocale } from './update-view'

function pluginFailureMessage(error: unknown): string {
  if (typeof error === 'string') return error
  const { message, reason } = (error ?? {}) as { message?: unknown; reason?: unknown }
  if (typeof message === 'string') return message
  if (typeof reason === 'string') return reason
  const nested = (reason as { message?: unknown } | null)?.message
  return typeof nested === 'string' ? nested : ''
}

export function isPluginLoadError(error: unknown): boolean {
  const message = error instanceof Error ? [error.message, error.stack].join('\n') : pluginFailureMessage(error)
  return (
    /client-modules:\s*bundle\s*script\s*.*failed\s*to\s*load/i.test(message) ||
    /failed\s*to\s*import\s*loader\s*entry/i.test(message) ||
    /client-modules:.*missed\s*the\s*module\s*table/i.test(message)
  )
}

const BOOT_FAILURE_SETTLE_MS = 400

// The desktop boot bundle marks only the loader's failure panel. Do not
// search a chat, a note or a document for a quoted error, or copy its text
// into recovery logs. Read siblings together so conflict details survive.
function bootPanel(): HTMLElement | undefined {
  const panel = document.getElementById('ework-plugin-boot-failure')
  return panel?.firstElementChild?.textContent?.trim() === 'Failed to load plugins' ? panel : undefined
}

export function installPluginBootRecovery(recover: (message: string) => void): () => void {
  const messages = new Set<string>()
  let timer: number | undefined
  let panelSeen = false
  let reported = false

  function schedule(): void {
    // The panel can appear well after the native error. Give it a full
    // settling period, without extending the timer for unrelated mutations.
    if (timer !== undefined) window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      timer = undefined
      panelSeen = false
      const panel = bootPanel()
      const text = (panel?.innerText || panel?.textContent)?.split(/\r?\n/).map(line => line.trim()).filter(Boolean).join('\n')
      if (text) messages.add(text)
      if (!messages.size) return
      reported = true
      recover([...messages].join('\n'))
      messages.clear()
    }, BOOT_FAILURE_SETTLE_MS)
  }

  function onError(error: unknown): void {
    if (reported || !isPluginLoadError(error)) return
    const text = pluginFailureMessage(error).trim()
    if (!text || messages.has(text)) return
    messages.add(text)
    schedule()
  }
  window.addEventListener('error', event => onError(event.error ?? event.message))
  window.addEventListener('unhandledrejection', event => onError(event.reason))

  return () => {
    if (reported || panelSeen || !bootPanel()) return
    panelSeen = true
    schedule()
  }
}

export function extractPluginName(error: unknown): string | undefined {
  const message = pluginFailureMessage(error)

  // Matches pattern: entry <hash> (@scope/pkg or pkg)
  const entryMatch = /loader\s+entry\s+[a-f0-9]+\s+\((@[^)]+|[^)]+)\)/i.exec(message)
  if (entryMatch?.[1]) return entryMatch[1].trim()

  // Matches pattern: /plugins/<name>/client.js
  const scriptMatch = /\/plugins\/((?:@[^/]+\/)?[^/?]+)\/client\.js/i.exec(message)
  if (scriptMatch?.[1]) return scriptMatch[1].trim()

  return undefined
}

export function pluginErrorMessage(
  locale: UpdateLocale,
  pluginName?: string
): { title: string; message: string } {
  const zh = locale === 'zh'
  return {
    title: zh ? '插件加载异常' : 'Plugin Loading Error',
    message: zh
      ? pluginName
        ? `插件 ${pluginName} 加载失败或已被卸载，请重启 Harness 运行时使更改生效。`
        : '检测到插件已被卸载或加载失败，请重启 Harness 运行时使更改生效。'
      : pluginName
        ? `Plugin ${pluginName} failed to load or was uninstalled. Restart Harness to apply changes.`
        : 'A plugin was uninstalled or failed to load. Restart Harness to apply changes.'
  }
}
