import type { UpdateStatus } from '../shared/contracts'

export type UpdateLocale = 'en' | 'zh'

// Keep actual transfer phases on the main-process side. At the limit of a
// local feed, both About and the sidebar must stop offering further actions.
export function displayUpdateStatus(status: UpdateStatus): UpdateStatus {
  if ((status.localUpdateMode === 'check-only' && status.phase === 'available') ||
      (status.localUpdateMode && status.phase === 'downloaded')) {
    return { ...status, phase: 'unsupported', message: 'local-test' }
  }
  return status
}

/** Legacy errors without a target version must never imply a download. */
export function updateErrorStage(status: UpdateStatus): NonNullable<UpdateStatus['errorStage']> {
  return status.errorStage ?? (status.availableVersion ? 'download' : 'check')
}

export function updateErrorCopy(status: UpdateStatus, locale: UpdateLocale): { title: string; description: string; retryLabel: string } {
  const zh = locale === 'zh', stage = updateErrorStage(status), message = status.message ?? ''
  if (status.failureReason === 'signature') {
    return {
      title: zh ? '更新签名验证失败' : 'Update signature check failed',
      description: zh ? '更新包的签名与当前应用不匹配，已停止安装。请从官方渠道获取新版，或稍后检查更新。' : 'The update signature does not match this app. Installation stopped. Get the official release or check again later.',
      retryLabel: zh ? '检查新版本' : 'Check for a new version'
    }
  }
  if (status.failureReason === 'timeout') {
    if (stage === 'download') return {
      title: zh ? '下载更新超时' : 'Download timed out',
      description: zh ? '下载超时。请检查网络连接后重试。' : 'The download timed out. Check your connection and try again.',
      retryLabel: zh ? '重新下载' : 'Retry download'
    }
    const installer = stage === 'install'
    return {
      title: zh ? installer ? '等待安装器超时' : '检查更新超时' : installer ? 'Installer timed out' : 'Update check timed out',
      description: installer
        ? (zh ? '安装器可能仍在后台运行。你可以继续工作，稍后再检查更新。' : 'The installer may still be running. You can keep working and check again later.')
        : (zh ? '检查更新超时。请检查网络连接后重试。' : 'The update check timed out. Check your connection and try again.'),
      retryLabel: zh ? '重新检查' : 'Check again'
    }
  }
  if (stage === 'check') {
    let description = zh ? '暂时无法检查更新，请稍后重试。' : 'Unable to check for updates. Please try again later.'
    if (/timed?\s*out|timeout|ETIMEDOUT|超时/i.test(message)) description = zh ? '检查更新超时，请稍后重试。' : 'The update check timed out. Please try again later.'
    else if (/ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|offline|network|网络/i.test(message)) description = zh ? '请检查网络连接后重试。' : 'Check your network connection and try again.'
    else if (/\b50[0234]\b|service unavailable|bad gateway/i.test(message)) description = zh ? '更新服务暂时不可用，请稍后重试。' : 'The update service is temporarily unavailable. Please try again later.'
    return { title: zh ? '检查更新失败' : 'Update check failed', description, retryLabel: zh ? '重新检查' : 'Check again' }
  }
  // Native errors can include file paths, signed URLs, and full digest pairs.
  // Keep the original status for diagnostics, never interpolate it in the UI.
  const installer = stage === 'install'
  const checksum = /checksum|sha.?512|校验失败|hash mismatch/i.test(message)
  const retryLabel = installer ? (zh ? '重试更新' : 'Retry update') : (zh ? '重新下载' : 'Retry download')
  let title = installer ? (zh ? '更新未完成' : 'Update incomplete') : (zh ? '下载未完成' : 'Download incomplete')
  let description = installer
    ? (zh ? '更新未完成。请保存工作后重试。' : 'The update could not be installed. Save your work and try again.')
    : (zh ? '下载未完成，请稍后重试。' : 'The update could not be downloaded. Please try again later.')
  if (checksum) {
    title = zh ? '更新文件校验失败' : 'Update verification failed'
    description = zh ? '更新文件校验失败，已停止安装。请重新下载。' : 'File verification failed. Installation stopped. Download the update again.'
  } else if (/ENOSPC|no space left|磁盘空间不足/i.test(message)) {
    description = zh ? '磁盘空间不足，请腾出空间后重试。' : 'Free up disk space and try again.'
  } else if (/EACCES|EPERM|permission denied|read-only file system/i.test(message)) {
    description = zh ? '无法写入更新文件。请检查文件夹权限后重试。' : 'Unable to write the update files. Check folder permissions and try again.'
  } else if (!installer && /aborted|socket hang up|ERR_INTERNET_DISCONNECTED|ENOTFOUND|ECONNREFUSED|ECONNRESET|offline|network|网络中断/i.test(message)) {
    description = zh ? '下载中断。请检查网络连接后重试。' : 'The download was interrupted. Check your connection and try again.'
  } else if (installer && /保存|persist(?:ence)? failed|failed to save/i.test(message)) {
    description = zh ? '工作区尚未保存，已取消重启。请保存后重试。' : 'The workspace could not be saved. Restart was canceled. Save your work and try again.'
  } else if (/安装器准备超时/.test(message)) {
    description = zh ? '安装器准备超时' : 'Installer preparation timed out.'
  }
  return { title, description, retryLabel }
}

export type UpdateAction =
  | { kind: 'hidden' }
  | { kind: 'download'; version: string }
  | { kind: 'install'; version: string }
  | { kind: 'progress'; percent: number }
  | { kind: 'verifying' }
  | { kind: 'completed' }
  | { kind: 'retry'; message: string }

export function updateAction(status: UpdateStatus): UpdateAction {
  if (status.phase === 'updated') return { kind: 'completed' }
  if (status.phase === 'available' && status.availableVersion) {
    return { kind: 'download', version: status.availableVersion }
  }
  if (status.phase === 'downloaded' && status.availableVersion) return { kind: 'install', version: status.availableVersion }
  if (status.phase === 'installing' || status.phase === 'preparing') return { kind: 'verifying' }
  if (status.phase === 'downloading') {
    return { kind: 'progress', percent: status.percent ?? 0 }
  }
  if (status.phase === 'error' && (status.manual || status.availableVersion || status.failureReason === 'signature')) {
    return { kind: 'retry', message: status.message ?? '' }
  }
  return { kind: 'hidden' }
}

export function shouldShowUpdate(status: UpdateStatus): boolean {
  return updateAction(status).kind !== 'hidden'
}

export function isUpdateDismissed(
  status: UpdateStatus,
  dismissedVersion: string | null,
  dismissedTransientPhase: UpdateStatus['phase'] | null = null
): boolean {
  if (status.availableVersion) return status.availableVersion === dismissedVersion
  return status.phase === dismissedTransientPhase
}

export function updateMessage(status: UpdateStatus, locale: UpdateLocale): string {
  const zh = locale === 'zh'
  const version = status.availableVersion ? ` ${status.availableVersion}` : ''

  switch (status.phase) {
    case 'checking':
      return zh ? '正在检查更新…' : 'Checking for updates…'
    case 'available':
      if (status.manualPackage === 'deb') {
        return zh ? `发现新版本${version}。下载 .deb 后，通过系统软件包管理器安装。` :
          `Update${version} is available. Download the .deb and install it with your system package manager.`
      }
      return zh ? `发现新版本${version}，可下载更新` : `Update${version} is available to download.`
    case 'downloading': {
      const percent = Math.round(status.percent ?? 0)
      const label = zh ? `正在下载更新 ${percent}%` : `Downloading update ${percent}%`
      return status.downloadKind ? `${label} · ${updateTransferMessage(status, locale)}` : label
    }
    case 'installing':
      if (status.installStage) { const copy = updateInstallCopy(status, locale); return `${copy.title} · ${copy.description}` }
      return zh ? '正在重启应用…' : 'Restarting the app…'
    case 'preparing':
      return preparationMessage(status, locale)
    case 'downloaded':
      return zh ? '更新已准备就绪，重启即可完成更新。' : 'Update ready. Restart to finish updating.'
    case 'up-to-date':
      return zh ? 'EWork Odyssey 已是最新版本' : 'EWork Odyssey is up to date'
    case 'updated':
      return zh ? `已更新至${version}，当前已是最新版本。` : `Updated to${version}. You are up to date.`
    case 'unsupported':
      if (status.localUpdateMode === 'check-only') {
        return zh ? `本地测试源发现版本${version}。本次仅检查版本，不下载或安装。`
          : `Local version${version} found. This check does not download or install updates.`
      }
      if (status.localUpdateMode === 'download-only') {
        return zh ? '本地测试文件已下载并通过校验，不会安装或重启。' : 'Local test file downloaded and verified. No installation or restart will take place.'
      }
      if (status.message === 'local-test') return zh ? '本地测试版已关闭在线更新。' : 'Online updates are disabled for this local test build.'
      return zh ? '当前版本不支持自动更新' : 'Automatic updates are unavailable in this build'
    case 'error':
      return updateErrorCopy(status, locale).description
    case 'idle':
      return ''
  }
}

// The native installer exposes no fractional progress. Show elapsed time
// across the whole preparation, including the version checks on both sides.
export const PREPARE_HINT_MS = 30_000
export function preparationElapsed(status: UpdateStatus): number {
  if (status.phase !== 'preparing' || !Number.isFinite(status.prepareStartedAt)) return 0
  return Math.max(0, Date.now() - status.prepareStartedAt!)
}

function preparationMessage(status: UpdateStatus, locale: UpdateLocale): string {
  const zh = locale === 'zh'
  let stage: string
  switch (status.prepareStage) {
    case 'checksum': stage = zh ? '正在校验更新文件…' : 'Verifying the update file…'; break
    case 'checking': stage = zh ? '正在核对更新版本…' : 'Checking the update version…'; break
    case 'verifying': stage = zh ? '正在解压并验证应用签名…' : 'Extracting the app and verifying its signature…'; break
    case 'confirming': stage = zh ? '正在确认是否仍为最新版本…' : 'Confirming this is still the latest version…'; break
    default: stage = zh ? '正在校验并解压更新文件…' : 'Verifying and extracting update files…'
  }
  const elapsed = preparationElapsed(status)
  if (elapsed < PREPARE_HINT_MS) return stage
  const seconds = Math.floor(elapsed / 1000)
  return zh ? `${stage} 已等待 ${seconds} 秒。你可以继续工作，准备好后会提示重启。`
    : `${stage} ${seconds}s elapsed. You can keep working. We'll let you know when it's ready to restart.`
}

export function updateTransferMessage(status: UpdateStatus, _locale: UpdateLocale = 'zh'): string {
  const mb = (bytes: number) => (bytes / 1_000_000).toFixed(1).replace(/\.0$/, '')
  if (!Number.isFinite(status.transferredBytes) || !Number.isFinite(status.totalBytes) || (status.totalBytes ?? 0) <= 0) return ''
  let text = `${mb(status.transferredBytes!)} / ${mb(status.totalBytes!)} MB`
  if (Number.isFinite(status.bytesPerSecond) && status.bytesPerSecond! > 0) text += ` · ${mb(status.bytesPerSecond!)} MB/s`
  return text
}

export function updateInstallCopy(status: UpdateStatus, locale: UpdateLocale): { title: string; description: string } {
  const zh = locale === 'zh'
  const stage = status.phase === 'preparing' ? 'preparing' : status.phase === 'installing' ? status.installStage : undefined
  switch (stage) {
    case 'preparing': return { title: zh ? '正在准备更新' : 'Preparing update', description: preparationMessage(status, locale) }
    case 'saving': return { title: zh ? '正在保存研究状态' : 'Saving research state', description: zh ? '保存完成后将自动重启。' : 'The app will restart automatically after saving.' }
    case 'restarting': return { title: zh ? '正在重启应用' : 'Restarting the app', description: zh ? '更新安装中，请稍候。' : 'Installing the update. Please wait.' }
    default: return status.phase === 'installing'
      ? { title: zh ? '正在重启应用' : 'Restarting the app', description: zh ? '更新安装中，请稍候。' : 'Installing the update. Please wait.' }
      : { title: zh ? '更新已准备就绪' : 'Update ready', description: updateMessage({ ...status, phase: 'downloaded' }, locale) }
  }
}

type UpdateNoteBlock = { kind: 'paragraph'; text: string } | { kind: 'list'; items: string[] }

/** The feed publishes Markdown bullets under optional Chinese and English headings. */
export function updateReleaseNoteBlocks(notes: unknown, locale: UpdateLocale): UpdateNoteBlock[] {
  if (typeof notes !== 'string') return []
  const sections = notes.slice(0, 16_000).split(/^[ \t]*#{1,6}[ \t]+(中文|English)[ \t]*\r?$/gim)
  const heading = locale === 'zh' ? '中文' : 'english'
  const preferred = sections.findIndex((name, index) => index % 2 === 1 && name.toLowerCase() === heading)
  const content = sections[preferred + 1]?.trim() || sections[2]?.trim() || sections[0]?.trim() || ''
  const blocks: UpdateNoteBlock[] = []
  for (const line of content.split(/\r?\n/)) {
    const text = line.trim()
    if (!text) continue
    const bullet = /^[-*•]\s+(.+)$/.exec(text)
    if (!bullet) {
      blocks.push({ kind: 'paragraph', text: text.replace(/^#{1,6}\s+/, '') })
      continue
    }
    const previous = blocks.at(-1)
    if (previous?.kind === 'list') previous.items.push(bullet[1]!)
    else blocks.push({ kind: 'list', items: [bullet[1]!] })
  }
  return blocks
}
