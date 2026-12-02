import { shell, type BrowserWindow, type WebFrameMain } from 'electron'
import { FACTORY_BUNDLE_SCHEME } from '../shared/app-factory-bundle'
import { canGrantComposerMicrophone, canGrantWindowPermission, isTrustedAppUrl } from './security-policy'
import { youtubeSignInUrl } from '../../packages/dsh-research-task-runtime/youtube-template-contract.js'

export function secureWindow(
  window: BrowserWindow,
  options: { allowsFactoryWidget?(parent:string,target:string):boolean; allowsFactoryBundleUrl?(url:string):boolean; openWebLink?(url:string):void; allowsResearchFrameUrl?(url: string): boolean; ownsResearchFrame?(frame: WebFrameMain | null | undefined): boolean; researchFrameUrl?(frame: WebFrameMain | null | undefined): string | null; youtubeAppId?: string; allowsComposerMicrophone?(): boolean } = {}
): void {
  const openWebLink=(url:string)=>{if(options.openWebLink)options.openWebLink(url);else void shell.openExternal(url)}
  // Desktop embeds identify the installed application, not the loopback shell.
  // Scope this to the exact registered player document; never rewrite Google
  // sign-in, YouTube API requests, unrelated frames or the browser identity.
  const youtube = options.youtubeAppId && /^[a-z][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*)+$/.test(options.youtubeAppId)
  if (youtube || options.allowsFactoryBundleUrl) {
    const referer = `https://${options.youtubeAppId}/`
    const requests = window.webContents.session.webRequest
    const urls = [
      ...(youtube ? ['https://www.youtube.com/embed/*', 'https://youtube.com/embed/*'] : []),
      ...(options.allowsFactoryBundleUrl ? [FACTORY_BUNDLE_SCHEME + '://*/*'] : [])
    ]
    requests.onBeforeSendHeaders({urls}, (details, callback) => {
      if (details.url.startsWith(FACTORY_BUNDLE_SCHEME + '://')) {
        // Custom protocols omit Origin even on POST. Chromium identifies the initiating
        // document independently of headers supplied by page scripts.
        const headers = details.requestHeaders
        try {
          const frame = details.frame
          const target = new URL(details.url)
          const origin = target.protocol + '//' + target.host
          const sameProject = frame?.url.startsWith(origin + '/')
          const shellMount = details.resourceType === 'subFrame' && (!frame?.url || frame.url === 'about:blank')
          if (details.webContentsId === window.webContents.id && frame && sameFrame(frame.parent, window.webContents.mainFrame) &&
              (sameProject || shellMount) && options.allowsFactoryBundleUrl?.(details.url) &&
              !Object.keys(headers).some(key => key.toLowerCase() === 'origin')) {
            callback({requestHeaders: {...headers, Origin: origin}})
            return
          }
        } catch { /* Frames may disappear while a request is pending. */ }
        callback({requestHeaders: headers})
        return
      }
      let authorized = false
      try {
        authorized = details.webContentsId === window.webContents.id && details.resourceType === 'subFrame' &&
          details.frame?.parent === window.webContents.mainFrame && !/^about:srcdoc(?:[?#]|$)/i.test(details.frame?.url ?? '') &&
          options.ownsResearchFrame?.(details.frame) === true && isYouTubeEmbedUrl(details.url) &&
          options.researchFrameUrl?.(details.frame) === details.url
      } catch { /* A destroyed or released frame cannot identify this request. */ }
      if (!authorized) { callback({ requestHeaders: details.requestHeaders }); return }
      const requestHeaders = Object.fromEntries(Object.entries(details.requestHeaders).filter(([name]) => name.toLowerCase() !== 'referer'))
      callback({ requestHeaders: { ...requestHeaders, Referer: referer } })
    })
    window.webContents.on('destroyed', () => requests.onBeforeSendHeaders(null))
  }
  window.webContents.setWindowOpenHandler(({ url, referrer }) => {
    const sources = referrer?.url ? window.webContents.mainFrame.framesInSubtree?.filter(frame => (
      frame.url === referrer.url && options.ownsResearchFrame?.(frame)
    )) ?? [] : []
    if (sources.length) {
      const browserSignIn = sources.length === 1 ? youtubeBrowserSignIn(url, options.researchFrameUrl?.(sources[0])) : null
      if (browserSignIn) { openWebLink(browserSignIn); return { action: 'deny' } }
      if (sources.length === 1 && isExternalUrl(url) && !isTrustedAppUrl(url)) {
        void sources[0]!.executeJavaScript(`location.assign(${JSON.stringify(url)})`).catch(() => undefined)
      }
      return { action: 'deny' }
    }
    if (isTrustedAppUrl(url)) return { action: 'allow' }
    if (isExternalUrl(url)) openWebLink(url)
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    if (isTrustedAppUrl(url)) return
    event.preventDefault()
    if (isExternalUrl(url)) openWebLink(url)
  })

  window.webContents.on('will-frame-navigate', (event) => {
    // Offline generated documents cannot borrow another link's URL authorization.
    // CSP blocks subresources; this guard also blocks a frame's own navigation.
    if (/^about:srcdoc(?:[?#]|$)/i.test(event.frame?.url ?? '') || /^about:srcdoc(?:[?#]|$)/i.test(event.initiator?.url ?? '')) {
      event.preventDefault()
      return
    }
    if (event.isMainFrame) {
      const initiator = event.initiator
      const mainFrame = window.webContents.mainFrame
      if (
        !initiator ||
        initiator.processId !== mainFrame.processId ||
        initiator.routingId !== mainFrame.routingId
      ) {
        event.preventDefault()
      }
      return
    }
    const mainFrame = window.webContents.mainFrame
    const initiatorUrl = event.initiator?.url ?? ''
    const bundleTarget = options.allowsFactoryBundleUrl?.(event.url)
    const bundleScheme = FACTORY_BUNDLE_SCHEME + ':'
    const widgetParent=event.frame?.parent
    if(widgetParent && sameFrame(widgetParent.parent,mainFrame) && options.allowsFactoryWidget?.(widgetParent.url,event.url) &&
      (sameFrame(event.initiator,widgetParent) || (event.frame && sameFrame(event.initiator,event.frame))))return
    if (bundleTarget || initiatorUrl.startsWith(bundleScheme) || event.frame?.url?.startsWith(bundleScheme)) {
      // Only the shell may mount a project. A project frame may follow its own local links.
      if (bundleTarget && sameFrame(event.frame?.parent, mainFrame)) {
        if (sameFrame(event.initiator, mainFrame)) return
        if (event.frame && sameFrame(event.initiator, event.frame) && options.allowsFactoryBundleUrl?.(initiatorUrl) &&
            new URL(initiatorUrl).host === new URL(event.url).host) return
      }
      event.preventDefault()
      return
    }
    if (options.ownsResearchFrame?.(event.frame)) {
      const browserSignIn = youtubeBrowserSignIn(event.url, options.researchFrameUrl?.(event.frame))
      if (browserSignIn) { event.preventDefault(); openWebLink(browserSignIn); return }
      if (isExternalUrl(event.url) && !isTrustedAppUrl(event.url)) return
      event.preventDefault()
      return
    }
    if (isPreviewUrl(event.url)) return
    // Sidebar documents are direct child frames created by the trusted shell.
    // Keep this separate from document-initiated navigation: an embedded page
    // must not inherit the shell's access to local document routes.
    if (sameFrame(event.initiator, mainFrame) && sameFrame(event.frame?.parent, mainFrame) &&
      (isSidebarPreviewUrl(event.url, mainFrame.url) || isPresentationEditorUrl(event.url, mainFrame.url))) return
    try {
      if (options.allowsResearchFrameUrl?.(event.url) === true) return
    } catch {
      // Fail closed when the authorization registry cannot decide.
    }
    event.preventDefault()
  })

  window.webContents.on('frame-created', (_event, { frame }) => {
    if (!frame) return
    frame.on('dom-ready', () => {
      if (!options.ownsResearchFrame?.(frame) || !isExternalUrl(frame.url) || isTrustedAppUrl(frame.url)) return
      void frame.executeJavaScript(RESEARCH_IN_FRAME_NAVIGATION).catch(() => undefined)
    })
  })

  window.webContents.on('will-attach-webview', (event) => event.preventDefault())
  window.webContents.session.setPermissionCheckHandler(
    (requester, permission, requestingOrigin, details) => {
      if (permission === 'media') return requester === window.webContents && canGrantComposerMicrophone(
        details.requestingUrl ?? requestingOrigin, requester.mainFrame.url, details.isMainFrame,
        options.allowsComposerMicrophone?.() === true, details.mediaType ? [details.mediaType] : []
      )
      return canGrantWindowPermission(
        permission,
        details.requestingUrl ?? requestingOrigin,
        details.isMainFrame
      )
    }
  )
  window.webContents.session.setPermissionRequestHandler(
    (requester, permission, callback, details) => {
      if (permission === 'media') {
        callback(requester === window.webContents && canGrantComposerMicrophone(
          details.requestingUrl, requester.mainFrame.url, details.isMainFrame,
          options.allowsComposerMicrophone?.() === true, 'mediaTypes' in details ? details.mediaTypes ?? [] : []
        ))
        return
      }
      if (permission === 'fullscreen' && requester === window.webContents && !details.isMainFrame &&
          isPresentationEditorUrl(details.requestingUrl, requester.mainFrame.url) &&
          requester.mainFrame.frames.some(frame => frame.url === details.requestingUrl)) {
        callback(true)
        return
      }
      callback(
        canGrantWindowPermission(permission, details.requestingUrl, details.isMainFrame)
      )
    }
  )
}

// Google sign-in cannot run inside the sandboxed official player. Keep the
// player mounted and open account selection, with the original video as the
// post-login destination rather than replacing sign-in with video playback.
function youtubeBrowserSignIn(target: string, authorized: string | null | undefined): string | null {
  try {
    const login = new URL(target)
    if (login.origin !== 'https://accounts.google.com' || login.username || login.password || !isYouTubeEmbedUrl(authorized)) return null
    return youtubeSignInUrl(authorized)
  } catch { return null }
}

function isYouTubeEmbedUrl(value: string | null | undefined): boolean {
  try {
    const url = new URL(value ?? '')
    return url.protocol === 'https:' && ['www.youtube.com', 'youtube.com'].includes(url.hostname) &&
      !url.port && !url.username && !url.password && /^\/embed\/[A-Za-z0-9_-]{11}$/.test(url.pathname)
  } catch { return false }
}

function sameFrame(
  frame: { processId: number; routingId: number } | null | undefined,
  mainFrame: { processId: number; routingId: number }
): boolean {
  return !!frame && frame.processId === mainFrame.processId && frame.routingId === mainFrame.routingId
}

function isPresentationEditorUrl(rawUrl: string, shellUrl: string): boolean {
  try {
    const shell = new URL(shellUrl)
    return shell.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(shell.hostname) &&
      rawUrl === 'odyssey-presentation://editor/index.html?host=' + encodeURIComponent(shell.origin)
  } catch {
    return false
  }
}

function isSidebarPreviewUrl(rawUrl: string, shellUrl: string): boolean {
  try {
    const shell = new URL(shellUrl)
    if (shell.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(shell.hostname)) return false
    const target = new URL(rawUrl)
    if (target.username || target.password || target.search || target.hash) return false
    // The route enforces session/workspace file access; its iframe remains
    // sandboxed without allow-same-origin, Node, or the application preload.
    return target.origin === shell.origin && /^\/sidebar\/html\/[^/]+\/.+/.test(target.pathname)
  } catch {
    return false
  }
}

function isPreviewUrl(rawUrl: string): boolean {
  try {
    return new URL(rawUrl).protocol === 'sherlock-preview:'
  } catch {
    return false
  }
}

function isExternalUrl(rawUrl: string): boolean {
  try {
    const protocol = new URL(rawUrl).protocol
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}

const RESEARCH_IN_FRAME_NAVIGATION = `(() => {
  if (window.__sherlockInlineNavigation) return;
  window.__sherlockInlineNavigation = true;
  const navigate = value => { try { const url = new URL(String(value), location.href); if (!['http:', 'https:'].includes(url.protocol)) return; location.assign(url.href); } catch {} };
  document.addEventListener('click', event => {
    const link = event.target?.closest?.('a[href]');
    if (!link || event.button !== 0) return;
    if (link.target && link.target !== '_self' || event.ctrlKey || event.metaKey || event.shiftKey) { event.preventDefault(); event.stopImmediatePropagation(); navigate(link.href); }
  }, true);
  document.addEventListener('submit', event => { if(event.target?.tagName === 'FORM') event.target.target = '_self'; }, true);
  window.open = value => { if(value)navigate(value); return window; };
})()`
