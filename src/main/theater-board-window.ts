import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, nativeImage, session, type NativeImage } from 'electron'
import { buildResearchHtmlPreview, researchInteractionVersion } from '../../packages/dsh-research-task-runtime/html-artifact.js'
import type { TheaterBoardAction, TheaterBoardFrame } from '../shared/theater-sources'
import type { BoardPosition } from '../../packages/digital-efund/src/projection-link'
import { releaseResearchBoard, researchSource } from './theater-research'

const width = 1120, height = 630
type Query = (input: unknown) => Promise<unknown>
const screens = new Map<string, ReturnType<typeof createScreen>>()

// Only the bundled viewer loads here. Component documents retain the same
// opaque, script-only nested sandbox as Research. There is no client session,
// filesystem bridge, network, navigation or browser permission in this view.
function isolatedSession(url: string) {
  const isolated = session.fromPartition('theater-board', { cache: false })
  isolated.setPermissionRequestHandler((_wc, _permission, reply) => reply(false))
  isolated.setPermissionCheckHandler(() => false)
  isolated.webRequest.onBeforeRequest((request, done) => {
    done({ cancel: !(request.url === url && request.resourceType === 'mainFrame') && !request.url.startsWith('data:') })
  })
  return isolated
}

function createScreen(token: string, dark: boolean, query: Query) {
  const source = researchSource(token)
  const file = join(__dirname, 'digital-efund-board.html')
  const win = new BrowserWindow({
    width, height, show: false, frame: false, useContentSize: true, focusable: false, skipTaskbar: true,
    backgroundColor: dark ? '#17191d' : '#edf0f4',
    webPreferences: {
      session: isolatedSession(pathToFileURL(file).href),
      preload: join(__dirname, 'digital-efund-board-preload.cjs'),
      nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true,
      backgroundThrottling: false, offscreen: true, disableDialogs: true, devTools: false,
    },
  })
  const wc = win.webContents
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  wc.on('will-navigate', event => event.preventDefault())
  wc.setAudioMuted(true)
  wc.setFrameRate(20)
  const live = () => {
    if (win.isDestroyed()) throw Error('看板已关闭。')
    source.check()
  }
  const cardAt = (index: number) => {
    live()
    const card = source.cards[index]
    if (!Number.isSafeInteger(index) || !card) throw Error('无效的看板组件。')
    return card
  }
  // Restrict requests to this single top-level renderer, never its children.
  wc.ipc.handle('theater:board', async (event, index?: number | 'font', request?: unknown) => {
    if (event.senderFrame !== wc.mainFrame) throw Error('无效的看板来源。')
    live()
    if (index === 'font') return readFile(join(app.getAppPath(), 'node_modules/@deepseek-ai/dsh-web-frontend/dist/fonts/NotoSansSC.woff2'))
    if (index === undefined) return { dark, items: source.cards.map(({ title, section, height }) => ({ title, section, height })) }
    const { spec, interaction, events, previews } = cardAt(index)
    if (typeof request === 'number' && previews) {
      const resolve = previews.get(request)
      const file = await resolve?.()
      if (!file || !/\.(png|webp|gif|jpe?g)$/i.test(file.path)) return
      const image = await nativeImage.createThumbnailFromPath(file.path, { width: 1080, height: 640 })
      const current = await resolve?.()
      live()
      if (current?.path === file.path && !image.isEmpty()) return image.toDataURL()
      return
    }
    if (request !== undefined) {
      if (spec.type !== 'financial-widget') throw Error('此组件无法请求行情。')
      const result = await query(request)
      live()
      return result
    }
    if (spec.type !== 'html') return { spec, events }
    const html = String(spec.html)
    return {
      document: buildResearchHtmlPreview(html, String(spec.title), dark ? 'dark' : 'light', { workbench: true, notoFont: 'runtime', projection: true }),
      state: interaction ?? { version: researchInteractionVersion(html), events: {} },
    }
  })

  let latest: NativeImage | undefined
  let last: NativeImage | undefined
  let lastJpeg: Buffer | undefined
  wc.on('paint', (_event, _dirty, frame) => { latest = frame })
  wc.once('render-process-gone', () => releaseResearchBoard(token))
  source.dispose = () => {
    screens.delete(token)
    latest = last = undefined
    lastJpeg = undefined
    if (!win.isDestroyed()) win.destroy()
  }
  const ready = win.loadFile(file).then(() => wc.executeJavaScript('window.film.ready'))
  let busy = false
  return async (action: Exclude<TheaterBoardAction, { type: 'close' }>): Promise<TheaterBoardFrame> => {
    if (busy) throw Error('正在更新看板。')
    busy = true
    try {
      await ready
      live()
      let move: { delta: number } | { index: number } | { dismiss: true } | undefined
      if (action.type === 'click' || action.type === 'move') {
        if (![action.x, action.y].every(v => Number.isFinite(v) && v >= 0 && v <= 1)) throw Error('无效的看板位置。')
        const point = { x: Math.round((width - 1) * action.x), y: Math.round((height - 1) * action.y) }
        wc.sendInputEvent({ type: 'mouseMove', ...point })
        if (action.type === 'click') {
          wc.sendInputEvent({ type: 'mouseDown', ...point, button: 'left', clickCount: 1 })
          wc.sendInputEvent({ type: 'mouseUp', ...point, button: 'left', clickCount: 1 })
        }
      } else if (action.type === 'leave') {
        wc.sendInputEvent({ type: 'mouseLeave', x: 0, y: 0 })
      } else if (action.type === 'dismiss') {
        move = { dismiss:true }
      } else if (action.type === 'jump') {
        cardAt(action.index)
        move = { index: action.index }
      } else if (action.type === 'scroll' && Number.isFinite(action.delta)) {
        move = { delta: Math.min(4, Math.max(-4, action.delta)) }
      } else if (action.type !== 'start' && action.type !== 'watch') throw Error('无效的看板操作。')
      const position: BoardPosition = await wc.executeJavaScript('window.film.position(' + JSON.stringify(move ?? null) + ')')
      live()
      // The offscreen compositor repaints independently for live charts. A
      // static board produces no extra encoded frames or audience traffic.
      if (!latest || action.type === 'start') latest = await wc.capturePage(undefined, { stayHidden: true })
      live()
      if (latest === last) return { position }
      last = latest
      const bitmap = latest.getSize().width > 1920 ? latest.resize({ width: 1920, quality: 'good' }) : latest
      const jpeg = bitmap.toJPEG(94)
      if (lastJpeg?.equals(jpeg) && action.type !== 'start') return { position }
      lastJpeg = jpeg
      return { position, jpeg }
    } finally {
      busy = false
    }
  }
}

export async function projectResearchBoard(token: string, action: TheaterBoardAction, query: Query) {
  if (action?.type === 'close') return releaseResearchBoard(token)
  const source = researchSource(token)
  try {
    if (action.type === 'start' && !source.dispose) screens.set(token, createScreen(token, action.dark === true, query))
    const update = screens.get(token)
    if (!update) throw Error('请先打开研究看板。')
    return await update(action)
  } catch (err) {
    releaseResearchBoard(token)
    throw err
  }
}
