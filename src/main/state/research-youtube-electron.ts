import { session, shell, WebContentsView, type BrowserWindow, type Rectangle } from 'electron'
import { youtubeSignInUrl, youtubeVideo } from '../../../packages/dsh-research-task-runtime/youtube-template-contract.js'
import type { YoutubeNativeDriver } from './research-youtube-native'

const loadError = '系统播放器暂时无法载入，请重试或在浏览器观看。'
const statusTitle = 'sherlock-youtube:'

type Player = {
  window: BrowserWindow
  view: WebContentsView
  source: string
  embed: string
  base: string
  document: string
  loading: boolean
  error: string
  ready: boolean
  visible: boolean
  fullscreen: boolean
  bounds: Rectangle
  generation: number
}

function playerDocument(embed: string): string {
  const src = embed.replaceAll('&', '&amp;')
  const page = `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-youtube-player' https://www.youtube.com https://s.ytimg.com; style-src 'unsafe-inline'; frame-src https://www.youtube.com; base-uri 'none'; form-action 'none'">
<title>${statusTitle}loading</title>
<style>html,body,iframe{margin:0;width:100%;height:100%;border:0;display:block;background:#111;overflow:hidden}</style>
<iframe id="player" title="YouTube" src="${src}" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox" allow="encrypted-media; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
<script nonce="youtube-player">
let player, active = false;
const setStatus = status => { document.title = '${statusTitle}' + status; };
const pauseIfHidden = () => {
  const state = player?.getPlayerState?.();
  if (!active && (state === 1 || state === 3)) player.pauseVideo();
};
window.sherlockYoutubeSetActive = value => {
  active = value;
  if (!active && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  pauseIfHidden();
};
window.onYouTubeIframeAPIReady = () => {
  player = new YT.Player('player', {
    events: {
      onReady: () => { setStatus('ready'); pauseIfHidden(); },
      onStateChange: pauseIfHidden,
      onError: event => { setStatus('error:' + event.data); }
    }
  });
};
const api = document.createElement('script');
api.src = 'https://www.youtube.com/iframe_api';
api.onerror = () => setStatus('error:api');
document.head.append(api);
setTimeout(() => { if (document.title === '${statusTitle}loading') setStatus('error:api'); }, 15000);
</script>
</html>`
  return 'data:text/html;charset=UTF-8,' + encodeURIComponent(page)
}

export function openYoutubeInSystemBrowser(source: string, signIn: boolean): Promise<void> {
  const video = youtubeVideo(source)
  if (!video) throw Error('Invalid YouTube video')
  if (signIn) {
    const url = youtubeSignInUrl(source)
    if (!url) throw Error('Invalid YouTube sign-in destination')
    return shell.openExternal(url)
  }
  const watch = new URL('https://www.youtube.com/watch')
  watch.searchParams.set('v', video.id)
  if (video.startSeconds) watch.searchParams.set('t', video.startSeconds + 's')
  return shell.openExternal(watch.href)
}

function trustedUrl(value: string): URL | undefined {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port) return url
  } catch { /* An invalid link stays blocked. */ }
  return undefined
}

function playerError(code: string): string {
  if (code === '100') return '此视频不可用，请在浏览器查看。'
  if (code === '101' || code === '150') return '此视频限制嵌入播放，请在浏览器观看。'
  return loadError
}

export function createElectronYoutubeDriver(getWindow: () => BrowserWindow | undefined): YoutubeNativeDriver {
  const players = new Map<string, Player>()
  const isolated = session.fromPartition('research-youtube-player')
  isolated.setPermissionRequestHandler((_contents, permission, callback) => callback(permission === 'fullscreen'))
  isolated.setPermissionCheckHandler((_contents, permission) => permission === 'fullscreen')
  isolated.on('will-download', event => event.preventDefault())

  const playerFor = (id: string) => {
    const player = players.get(id)
    if (!player) throw Error('YouTube player unavailable')
    return player
  }

  const load = (player: Player) => {
    const generation = ++player.generation
    player.ready = false
    player.loading = true
    player.error = ''
    player.visible = false
    if (player.fullscreen) player.view.setBounds(player.bounds)
    player.fullscreen = false
    player.view.setVisible(false)
    const contents = player.view.webContents
    contents.setAudioMuted(true)
    void contents.loadURL(player.document, { baseURLForDataURL: player.base }).catch(() => {
      if (player.generation !== generation || contents.isDestroyed()) return
      player.loading = false
      player.error = loadError
    })
  }

  return {
    mount(_handle, id, source, base) {
      const window = getWindow()
      const video = youtubeVideo(source)
      if (!window || window.isDestroyed() || !video) throw Error('YouTube player unavailable')
      const embed = new URL('https://www.youtube.com/embed/' + video.id)
      embed.searchParams.set('autoplay', '0')
      embed.searchParams.set('controls', '1')
      embed.searchParams.set('playsinline', '1')
      if (video.startSeconds) embed.searchParams.set('start', String(video.startSeconds))
      embed.searchParams.set('enablejsapi', '1')
      embed.searchParams.set('origin', new URL(base).origin)

      const view = new WebContentsView({ webPreferences: {
        session: isolated,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        disableHtmlFullscreenWindowResize: true,
        autoplayPolicy: 'document-user-activation-required'
      } })
      const player: Player = {
        window, view, source, embed: embed.href, base, document: playerDocument(embed.href),
        loading: true, error: '', ready: false, visible: false, fullscreen: false,
        bounds: { x: 0, y: 0, width: 480, height: 270 }, generation: 0
      }
      players.set(id, player)
      view.setBounds(player.bounds)
      view.setVisible(false)
      window.contentView.addChildView(view)
      const contents = view.webContents

      // Keep credentials and navigation out of the embedded player.
      const guardNavigation = (event: {
        url: string
        frame: Electron.WebFrameMain | null
        isMainFrame: boolean
        preventDefault(): void
      }) => {
        const target = trustedUrl(event.url)
        const directFrame = event.frame?.parent === contents.mainFrame
        if (!event.isMainFrame && target && !['accounts.google.com', 'accounts.youtube.com'].includes(target.hostname) &&
          (!directFrame || target.href === player.embed)) return
        event.preventDefault()
      }
      contents.on('will-frame-navigate', guardNavigation)
      contents.on('will-redirect', guardNavigation)
      contents.setWindowOpenHandler(({ url }) => {
        const target = trustedUrl(url)
        if (player.visible && target) {
          if (target.hostname === 'accounts.google.com' ||
            (target.hostname === 'www.youtube.com' && target.pathname === '/signin')) {
            void openYoutubeInSystemBrowser(player.source, true).catch(() => {})
          } else if ((target.hostname === 'www.youtube.com' && youtubeVideo(target.href)) ||
            (target.hostname === 'support.google.com' && target.pathname.startsWith('/youtube/'))) {
            void shell.openExternal(target.href).catch(() => {})
          }
        }
        return { action: 'deny' }
      })
      contents.on('page-title-updated', (_event, title) => {
        if (title === statusTitle + 'ready') {
          player.ready = true
          player.loading = false
          player.error = ''
        } else if (title.startsWith(statusTitle + 'error:')) {
          player.loading = false
          player.error = playerError(title.slice(statusTitle.length + 6))
        }
      })
      contents.on('render-process-gone', () => {
        player.ready = false
        player.loading = false
        player.error = loadError
        player.visible = false
        view.setVisible(false)
      })
      contents.on('enter-html-full-screen', () => {
        if (!player.visible) return
        player.fullscreen = true
        const [width = 0, height = 0] = window.getContentSize()
        view.setBounds({ x: 0, y: 0, width, height })
      })
      contents.on('leave-html-full-screen', () => {
        player.fullscreen = false
        view.setBounds(player.bounds)
      })
      load(player)
    },
    place(id, x, y, width, height, visible) {
      const player = playerFor(id)
      const { view } = player
      const contents = view.webContents
      if (contents.isDestroyed()) return
      const show = visible && player.ready && !player.error
      const previous = player.bounds
      if (show && (previous.x !== x || previous.y !== y || previous.width !== width || previous.height !== height)) {
        player.bounds = { x, y, width, height }
        if (!player.fullscreen) view.setBounds(player.bounds)
      }
      if (show === player.visible) return
      player.visible = show
      view.setVisible(show)
      contents.setAudioMuted(!show)
      void contents.executeJavaScript(`window.sherlockYoutubeSetActive?.(${show})`).catch(() => {})
    },
    state(id) {
      const player = playerFor(id)
      return { loading: player.loading, error: player.error, image: '', imageRevision: 0, loginStatus: 'idle' }
    },
    login: id => openYoutubeInSystemBrowser(playerFor(id).source, true),
    reload: id => load(playerFor(id)),
    release(id) {
      const player = players.get(id)
      if (!player) return
      players.delete(id)
      if (!player.window.isDestroyed()) player.window.contentView.removeChildView(player.view)
      if (!player.view.webContents.isDestroyed()) player.view.webContents.close()
    }
  }
}
