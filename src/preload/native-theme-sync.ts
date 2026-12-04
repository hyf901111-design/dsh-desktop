import type { IpcRenderer } from 'electron'

const nativeThemeSyncedDocuments = new WeakSet<Document>()

export function mountNativeThemeSync(
  options: { document: Document; ipcRenderer: Pick<IpcRenderer, 'invoke'> }
): void {
  const { document, ipcRenderer } = options
  if (!document.body || nativeThemeSyncedDocuments.has(document)) return
  nativeThemeSyncedDocuments.add(document)

  let lastTheme: boolean | undefined
  const syncIfChanged = () => {
    const theme = documentIsDark(document)
    if (theme === lastTheme) return
    lastTheme = theme
    syncTheme(ipcRenderer, theme)
  }
  syncIfChanged()
  const themeObserver = new MutationObserver(syncIfChanged)
  themeObserver.observe(document.body, {
    attributes: true,
    attributeFilter: ['data-ds-dark-theme']
  })
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    syncIfChanged()
  })
}

function syncTheme(ipcRenderer: Pick<IpcRenderer, 'invoke'>, isDark: boolean): void {
  void ipcRenderer.invoke('desktop-titlebar:set-theme', isDark).catch((error: unknown) => {
    console.warn('[desktop-titlebar] unable to synchronize native theme', error)
  })
}

function documentIsDark(document: Document): boolean {
  if (document.body.hasAttribute('data-ds-dark-theme')) return true
  const color = document.defaultView?.getComputedStyle(document.body).backgroundColor ?? ''
  const channels = color.match(/[\d.]+/g)?.slice(0, 3).map(Number)
  if (!channels || channels.length < 3 || channels.some(Number.isNaN)) {
    return document.defaultView?.matchMedia('(prefers-color-scheme: dark)').matches ?? false
  }
  const [red = 255, green = 255, blue = 255] = channels
  return red * 0.2126 + green * 0.7152 + blue * 0.0722 < 128
}
