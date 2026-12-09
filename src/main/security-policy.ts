function isHarnessUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl)
    return (
      url.protocol === 'http:' &&
      (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
    )
  } catch {
    return false
  }
}

export function isTrustedAppUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol === 'file:' || parsed.protocol === 'dsh-recovery:') return true
  } catch {
    return false
  }
  return isHarnessUrl(rawUrl)
}

export function canGrantWindowPermission(
  permission: string,
  requestingUrl: string | undefined,
  isMainFrame: boolean
): boolean {
  return (
    permission === 'clipboard-sanitized-write' &&
    isMainFrame &&
    requestingUrl !== undefined &&
    isHarnessUrl(requestingUrl)
  )
}

export function canGrantComposerMicrophone(
  requestingUrl: string | undefined,
  mainUrl: string,
  isMainFrame: boolean,
  lease: boolean,
  mediaTypes: readonly string[]
): boolean {
  if (!lease || !isMainFrame || !requestingUrl || !isHarnessUrl(requestingUrl) || !isHarnessUrl(mainUrl)) return false
  return mediaTypes.length === 1 && mediaTypes[0] === 'audio' && new URL(requestingUrl).origin === new URL(mainUrl).origin
}
