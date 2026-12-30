import { expect, it } from 'vitest'
import { resolve } from 'node:path'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'
import { digitalEfundAppId } from '../src/shared/builtin-workspace-apps'
import { FactoryProjectStore } from '../src/main/app-factory-projects'
import { officeFixture } from './digital-office-fixture'

const html = `<!doctype html><html lang="zh"><head><style>
  [data-dsh-sidebar-root] { padding: 28px 14px; box-sizing: border-box; height: 100vh; font: 14px system-ui; color: #313237; background:#f5f5f6 }
  [data-dsh-sidebar-root] strong { display: block; margin: 10px 10px 22px; font-size: 17px }
  [data-dsh-sidebar-root] small { display: block; padding: 6px 10px; opacity: .65 }
  [data-dsh-sidebar-root] button { display: block; width: 100%; margin: 2px 0; padding: 9px 10px; border: 0; border-radius: 8px; color: inherit; background: transparent; font: inherit; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; cursor: pointer }
  [data-dsh-sidebar-root] button:hover,[data-dsh-sidebar-root] button[aria-current=true] { background: color-mix(in srgb,currentColor 9%,transparent) }
  :is(html[data-odyssey-theme=dark],body[data-ds-dark-theme]) [data-dsh-sidebar-root] { color: #e0e0e1; background: #161616 }
  #odyssey-right-workspace-panel { background: #f2f2f2 }
  html[data-odyssey-theme=dark] #odyssey-right-workspace-panel,
  html:not([data-odyssey-theme=light]) body[data-ds-dark-theme] #odyssey-right-workspace-panel { background: #1f1f1f }
</style></head><body style="margin:0">
  <aside data-dsh-sidebar-root data-dsh-sidebar-wide="true" style="width:220px"><strong>EWork Odyssey</strong><small>工作区</small><button class="hHd-Xa_toggle" tabindex="-1">切换侧栏</button><nav></nav></aside>
  <main class="pI_x6G_centerCol" style="position:absolute;left:220px;right:400px;top:6px;height:888px">
    <article class="wSkVaW_root" data-odyssey-page="home"><div class="wSkVaW_composerHero"><div class="uV2eYG_card"></div></div></article>
  </main>
  <aside id="odyssey-right-workspace-panel" style="position:fixed;right:0;top:0;width:390px;height:900px">
    <button id="tab">对话</button><button id="other">资料</button><button id="fold">收起</button>
    <section data-research-conversation-panel data-research-active="true" style="height:calc(100% - 34px);display:flex">
      <div data-conversation-scroll><div data-research-conversation-host>原有对话</div>
        <div data-research-composer-host><textarea id="original">原来的草稿</textarea></div>
      </div>
    </section>
  </aside></body></html>`
const main = `
import { projectDigitalOfficeSessions } from './scripts/lib/digital-office-sidebar.mjs'
import { onSidebarAppSession, openSidebarAppSession, switchActiveOfficeSession } from './src/preload/sidebar-app-sessions'
import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
import { setFactoryProfile } from './src/preload/app-factory/catalog'
import { mountAppFactory } from './src/preload/app-factory/workspace'
import { officeTwin } from './src/preload/messaging/office-twin'
import { setTwinSpeechPlayer } from './src/preload/twin-speech'
let speaking
setTwinSpeechPlayer(({owner,text,voice},signal,done)=>{
  if (owner !== 'reader') throw Error('Unexpected speech owner')
  if (speaking) window.overlap = true
  speaking = signal
  window.voices.push(voice)
  window.lastVoice = voice
  window.spoken.push(text)
  signal.addEventListener('abort',()=>{if(speaking===signal)speaking=undefined},{once:true})
  setTimeout(()=>{
    if (speaking===signal) {speaking=undefined;done()}
  },800)
})
import { mountSessionWorkspaceViewShortcuts } from './src/preload/workspace-view-shortcuts'
import { mountWorkspaceTopbarStyles } from './src/preload/workspace-topbar'
import css from './src/preload/messaging/workspace.css?raw'
document.head.appendChild(document.createElement('style')).textContent = css
setFactoryProfile('fixture')
const host = new WorkspaceSurfaceHost(document)
const listeners = new Set()
let snapshot = {accountId:'reader',assistant:{character:'athena',name:'演练用户的数字分身',persona:'测试形象'}}
function refresh(patch) {
  snapshot = {...snapshot,...patch}
  for (const notify of listeners) notify()
}
window.changeOfficeViewer = id => refresh({accountId:id})
const personal = officeTwin({
  getSnapshot: () => snapshot,
  subscribe: notify => { listeners.add(notify); return () => listeners.delete(notify) },
  request: async args => {
    if (args.accountId !== 'reader') throw Error('wrong account')
    if (args.action === 'athena-knowledge-folders') return []
    if (args.assistantId !== 'athena:personal') throw Error('wrong assistant')
    if (args.action === 'athena-profile') return snapshot.assistant
    if (args.action === 'save-athena-profile') {
      await window.saveAppearance(args.profile.appearance)
      refresh({assistant:args.profile})
      return
    }
    throw Error('unexpected profile request')
  }
})
const factory = mountAppFactory(document, host, () => '', personal)
mountWorkspaceTopbarStyles(document)
// Supply the same bindings that the native workspace publishes. The allocation
// and blank-session rules themselves are covered in resident-conversations.
const catalog = []
function renderSessions() {
  const current = document.body.dataset.appFactoryChatSession
  const {byId} = projectDigitalOfficeSessions({
    current, byId: Object.fromEntries(catalog.map(row=>[row.id,row]))
  },JSON.parse(factory.officeSessionRows()))
  const visible = Object.values(byId).filter(row => !row.blank || row.id === current).sort((a,b)=>b.updatedAt-a.updatedAt)
  document.querySelector('[data-dsh-sidebar-root] nav').replaceChildren(...visible.map(row=>{
    const button = document.createElement('button')
    button.dataset.session = row.id
    button.dataset.updated = row.updatedAt
    button.textContent = row.title
    button.setAttribute('aria-current', String(row.id === current))
    button.onclick = () => openSidebarAppSession(document, '${digitalEfundAppId}', row.id)
    return button
  }))
}
function selectSession(sessionId) {
  if (!sessionId) {
    sessionId = 'session-' + crypto.randomUUID()
    catalog.unshift({id:sessionId,title:catalog.length ? '' : '新应用',blank:true,updatedAt:Date.UTC(2020,0,1)})
  }
  document.body.dataset.appFactoryChatSession = sessionId
  document.dispatchEvent(new CustomEvent('sherlock:app-factory-session-change',{detail:{sessionId}}))
  renderSessions()
}
document.addEventListener('sherlock:digital-office-sessions',renderSessions)
document.addEventListener('sherlock:app-factory-open-chat', event => {
  if (!catalog.some(row => row.id === event.detail.sessionId)) return
  event.preventDefault()
  selectSession(event.detail.sessionId)
})
onSidebarAppSession(document, async (app,id) => {
  if (!switchActiveOfficeSession(document,app,id)) {
    document.dispatchEvent(new CustomEvent('sherlock:sidebar-document-will-open',{detail:{view:'chat'}}))
  }
})
selectSession()
mountSessionWorkspaceViewShortcuts(document,()=>{},undefined,mode=>{
  if(mode!=='app-factory') throw Error('wrong session mode')
  selectSession()
})
const container = document.getElementById('odyssey-right-workspace-panel')
const resident = () => container.querySelector('[data-research-conversation-panel]')
const show = () => {
  container.hidden=false
  resident().dataset.researchActive='true'
  resident().inert=false
}
document.addEventListener('sherlock:app-factory-show-chat', e => { if(e.detail?.ensureTab) show() })
document.getElementById('tab').onclick = show
document.getElementById('fold').onclick = () => container.hidden=true
document.getElementById('other').onclick = () => { resident().dataset.researchActive='false';resident().inert=true }
window.backHome=()=>host.close('app-factory')
const rail = document.querySelector('[data-dsh-sidebar-root]')
rail.querySelector('.hHd-Xa_toggle').onclick = () => rail.dataset.dshSidebarWide = String(rail.dataset.dshSidebarWide!=='true')
window.openOffice = () => window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{appId:'${digitalEfundAppId}'}}))
window.openOffice()
`
it('shares one conversation and group draft between the trusted composer and the active scene', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const pages = await officePages(resolve('packages/digital-efund'), resolve('node_modules/three/LICENSE'))
  const client = await build({
    stdin: { contents: main, resolveDir: process.cwd() },
    bundle: true,
    minify: true,
    write: false,
    format: 'iife',
    target: 'chrome120',
    loader: { '.png': 'dataurl', '.svg': 'dataurl', '.webp': 'dataurl' },
    plugins: [
      {
        name: 'fixture',
        setup(ctx) {
          ctx.onResolve({ filter: /\?(raw|inline)$/ }, (a) => ({
            path: resolve(a.resolveDir, a.path.split('?')[0]!),
            namespace: a.path.endsWith('?raw') ? 'raw' : 'inline',
          }))
          ctx.onLoad({ filter: /.*/, namespace: 'raw' }, async (a) => ({
            loader: 'text',
            contents: await readFile(a.path, 'utf8'),
          }))
          ctx.onLoad({ filter: /.*/, namespace: 'inline' }, async (a) => ({
            loader: 'text',
            contents: 'data:image/svg+xml,' + encodeURIComponent(await readFile(a.path, 'utf8')),
          }))
          ctx.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'ipc' }))
          ctx.onLoad({ filter: /.*/, namespace: 'ipc' }, () => ({
            contents: `export const ipcRenderer={
              invoke:async(channel,...args)=>window.native(channel,args),
              postMessage(channel, request, [port]) {
                if(channel !== 'digital-office:theater' || request.owner !== 'fixture' || !request.session)
                  throw Error('Unexpected theater connection')
                port.onmessage = ({data}) => { if (data.op === 'exit') port.close() }
                port.postMessage({type:'personal'})
              }
            }`,
          }))
        },
      },
    ],
  })
  let appearance: unknown
  const root = await mkdtemp(resolve(tmpdir(), 'office-scene-history-'))
  let store = new FactoryProjectStore(root)
  const open = () => officeFixture([{voice:'male-calm'}, {voice:'female-steady'}, {}, {voice:'male-bright'}],
    id => id === 'reader' ? appearance : undefined, () => store.office, true)
  let f = open()
  const restart = () => {
    f.releaseReplies()
    const history = f.history
    f.service.dispose()
    store.close()
    store = new FactoryProjectStore(root)
    f = open()
    f.history.push(...history)
  }
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  // Reserve browser chrome space below the 1550 × 900 client fixture.
  // macOS Chromium clips OOPIF hit testing to the native content height.
  const page = await browser.newPage({ viewport: { width: 1550, height: 1000 }, reducedMotion: 'reduce' })
  const errors: string[] = []
  page.on('pageerror', (e: Error) => errors.push(e.message))
  page.on('console', (m: any) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 170))
  })
  const capture = async (name: string) => {
    if (process.env.OFFICE_SHOTS)
      await page.screenshot({
        clip: { x: 0, y: 0, width: 1550, height: 900 },
        path: resolve(process.env.OFFICE_SHOTS, 'od-' + name + '.png'),
      })
  }
  page.setDefaultTimeout(12500)
  const scene = page.frameLocator('iframe[data-digital-office=scene]')
  const pane = page.frameLocator(
    '#odyssey-right-workspace-panel [data-research-conversation-panel] > iframe[data-digital-office=conversation]',
  )
  const review = scene.locator('#panel')
  const feed = pane.getByRole('log', { name: '聊天记录' })
  let releaseTown!: () => void
  const firstRead = new Promise<void>(resolve => { releaseTown = resolve })
  try {
    await page.route('**/*', (r: any) =>
      r.request().url() === 'http://localhost/'
        ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
        : (errors.push('unexpected request'), r.abort()),
    )
    await page.exposeFunction('saveAppearance', (value: unknown) => { appearance = value })
    await page.exposeFunction('native', (channel: string, args: unknown[]) => {
      if (channel === 'app-factory:digital-office') return firstRead.then(() => pages)
      if (channel === 'app-factory:digital-office-request') {
        const data = args[1] as { action: string; officeSession: string }
        if (data.action === 'attach')
          store.request('bindConversation','fixture',digitalEfundAppId,{sessionId:data.officeSession,scope:'published'})
        return f.service.request(args[0], data)
      }
      if (channel === 'app-factory:project' && args[0] === 'conversations') return (args[3] as {visibleIds: string[]}).visibleIds
      if (channel === 'app-factory:project' && ['bindConversation','rememberConversationView'].includes(String(args[0]))) return
      throw Error('Unexpected IPC ' + channel)
    })
    // A light system and a dark client at midday should still show the night office.
    await page.emulateMedia({ colorScheme: 'light' })
    await page.clock.setFixedTime(new Date(2026, 11, 25, 12))
    await page.goto('http://localhost/')
    await page.evaluate(() => {
      document.documentElement.dataset.odysseyTheme = 'dark'
      Object.assign(window, { spoken: [], voices: [], overlap: false })
    })
    const spoken = ():Promise<string[]> => page.evaluate(()=>(window as any).spoken)
    const voices = ():Promise<string[]> => page.evaluate(()=>(window as any).voices)
    await page.addScriptTag({ content: client.outputFiles[0]!.text })
    const opening = page.getByRole('status', { name: '正在加载易方达小镇' })
    await opening.waitFor({ timeout: 3000 })
    expect(await opening.locator('svg path').count()).toBe(10)
    const mark = await opening.locator('svg').boundingBox()
    expect(mark?.width).toBeCloseTo(112.5, 1)
    expect(mark?.height).toBeCloseTo(112.5 * 137 / 253, 1)
    expect(await opening.evaluate((el: Element) => [getComputedStyle(el).backgroundImage,
      getComputedStyle(el).backgroundColor])).toEqual(['none','rgba(0, 0, 0, 0)'])
    expect(await page.locator('[data-factory-opening]').count()).toBe(0)
    await capture('town-loading')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect(await opening.evaluate((el: Element) => el.getAnimations({subtree:true}).length)).toBe(0)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    const loader = await opening.elementHandle()
    releaseTown()
    await page.locator('iframe[data-digital-office=scene]').waitFor()
    await opening.waitFor({state:'detached'})
    expect(await page.locator('iframe[data-digital-office=scene]').evaluate((frame: Element) =>
      getComputedStyle(frame).opacity)).toBe('1')
    expect(await loader.evaluate((el: Element) => el.isConnected)).toBe(false)
    expect(await scene.locator('#view[data-ready]').count()).toBe(1)
    expect(await scene.locator('#community-map').evaluate((map: HTMLElement) => {
      const layers = map.querySelectorAll<HTMLCanvasElement>('.venue-layer > canvas')
      const park = map.querySelector<HTMLCanvasElement>('.park-ground')!
      return layers.length === 9 && [...layers].every(layer => layer.width > 1 && layer.height > 1) &&
        !park.hidden && park.width > 1 && park.getContext('2d')!.getImageData(park.width >> 1, park.height >> 1, 1, 1).data.subarray(0, 3).some(Boolean)
    })).toBe(true)
    await capture('town-ready')
    // The map should dismiss a stale restored panel, but let the user open
    // a game deliberately without leaving the town or changing its session.
    expect(await page.evaluate(() => {
      let hidden = 0
      const hide = () => { hidden++ }
      const publish = () => window.dispatchEvent(new Event('sherlock:global-right-panel-state'))
      document.addEventListener('sherlock:app-factory-hide-chat', hide)
      document.body.dataset.odysseyGlobalRightOpen = 'true'
      publish()
      const restored = hidden
      document.dispatchEvent(new Event('sherlock:panel-game-opening'))
      publish()
      document.removeEventListener('sherlock:app-factory-hide-chat', hide)
      delete document.body.dataset.odysseyGlobalRightOpen
      return [restored,hidden]
    })).toEqual([1,1])

    const rail = page.locator('[data-dsh-sidebar-root]')
    const expanded = () => rail.getAttribute('data-dsh-sidebar-wide')
    await expect.poll(expanded).toBe('false')
    await rail.locator('.hHd-Xa_toggle').click()
    await expect.poll(expanded).toBe('true')
    const enterScene = async (wide = false, destination?: string) => {
      const home = scene.locator('#venue-home[open]')
      const key = destination ?? await home.getAttribute('data-selected')
      await home.locator('button[data-venue="' + key + '"]').click()
      await scene.locator('#venue-home').waitFor({ state: 'hidden' })
      // The theme probes sample the park outside the walls. A close arrival
      // on the owner's desk can fill that corner with furniture.
      if (wide) await scene.locator('#view').press('0')
    }
    await enterScene(true)
    await scene.locator('#view[data-ready][data-projection=overview]').waitFor()
    await scene.locator('#speaker-avatar svg[data-figure]').waitFor()
    expect(await scene.locator('#recipient, #who, #quick-picker, #quick-options').count()).toBe(0)
    expect(await scene.locator('#meeting,#room-feed,#speech-balloon').count()).toBe(0)
    const signal = scene.locator('#speaker-signal')
    expect(await signal.locator('.sound').count()).toBe(1)
    expect(await signal.isVisible()).toBe(false)
    expect(await signal.textContent()).toBe('')
    expect(await signal.evaluate((node: HTMLElement) => getComputedStyle(node).pointerEvents)).toBe('none')
    expect(await page.locator('#original').isVisible()).toBe(false)
    expect(await page.locator('iframe[data-digital-office=scene]').getAttribute('sandbox')).toBe('allow-scripts')
    await feed.waitFor()
    const group = page.locator('.im-office-composer')
    const groupText = group.getByRole('textbox', { name: '输入消息' })
    const groupSend = group.getByRole('button', { name: '发送消息' })
    const groupConfirm = group.getByRole('button', { name:'确认发送', exact:true })
    const checkTranscript = async () => {
      expect(await group.count()).toBe(1)
      expect(await pane.locator('form,button,input,textarea,select,nav,header,[contenteditable],[role=button]').count()).toBe(0)
      expect(await pane.locator('body').innerText()).not.toMatch(/群聊|单聊|广播|通知方式|选择主智能体|任务列表|查看会议现场/)
      expect(await pane.locator('body').evaluate(() => typeof (window as any).digitalOffice)).toBe('undefined')
    }
    await checkTranscript()
    expect(await pane.locator('[data-room="play"]').count()).toBe(0)
    expect(await pane.locator('body').innerText()).not.toContain('阿树')
    const theme = async (value: string) => {
      await expect.poll(() => scene.locator('html').getAttribute('data-odyssey-theme')).toBe(value)
      await expect.poll(() => pane.locator('html').getAttribute('data-odyssey-theme')).toBe(value)
    }
    // Read the actual WebGL output, not just a marker on the surrounding page.
    const brightness = async () => {
      const bounds = await scene.locator('#view').boundingBox()
      const bitmap = await page.screenshot({ clip: bounds })
      return page.evaluate(
        async (data: string) => {
          const image = await createImageBitmap(await (await fetch(data)).blob())
          const canvas = document.createElement('canvas')
          canvas.width = 60
          canvas.height = 52
          const ctx = canvas.getContext('2d')!
          ctx.drawImage(image, 0, 0, 60, 52)
          image.close()
          function luminance(x: number, y: number, w: number, h: number) {
            const pixels = ctx.getImageData(x, y, w, h).data
            let sum = 0
            for (let i = 0; i < pixels.length; i += 4)
              sum += pixels[i]! * 0.21 + pixels[i + 1]! * 0.72 + pixels[i + 2]! * 0.07
            return sum / (w * h)
          }
          return { background: luminance(0, 0, 4, 4), office: luminance(23, 15, 15, 14) }
        },
        'data:image/png;base64,' + bitmap.toString('base64'),
      )
    }
    await theme('dark')
    await scene.locator('#view').press('Space')
    const marker = scene.locator('#owner-mark')
    await marker.waitFor()
    expect(await marker.count()).toBe(1)
    await capture('dark')
    const night = await brightness()
    expect(night.background).toBeLessThan(56)
    const text = scene.locator('#message')
    const send = scene.locator('#send')
    expect(await send.isDisabled()).toBe(true)
    const glass = async (color: string) => {
      const style = await scene.locator('#composer').evaluate((el: HTMLElement) => {
        const css = getComputedStyle(el)
        return [css.backdropFilter, css.backgroundColor, el.offsetHeight]
      })
      expect(style).toEqual(['blur(22px) saturate(1.45)', color, 46])
    }
    const placeholder = (field: any) => field.evaluate((el: HTMLTextAreaElement) => getComputedStyle(el, '::placeholder').color)
    expect(await placeholder(text)).toBe('rgb(146, 150, 157)')
    await glass('rgba(37, 38, 41, 0.62)')
    await expect.poll(() => groupText.isEditable()).toBe(true)
    expect(await groupSend.isDisabled()).toBe(true)
    await groupText.fill('右侧未发送')
    await groupText.press('Shift+Enter')
    await groupText.pressSequentially('draft')
    await groupText.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
    await expect.poll(() => text.inputValue()).toBe('右侧未发送\ndraft')
    expect(await review.isVisible()).toBe(false)
    await group.getByRole('button', { name: '表情', exact: true }).click()
    await group.locator('.im-emojis').evaluate((el: Element) => Promise.all(el.getAnimations().map(animation => animation.finished)))
    const firstEmoji = group.locator('.im-emojis .im-emoji-grid button').first()
    const symbol = await firstEmoji.textContent()
    await firstEmoji.click()
    await expect.poll(() => groupText.inputValue()).toContain(symbol)
    await expect.poll(() => text.inputValue()).toBe(await groupText.inputValue())
    await groupText.fill('office@example')
    expect(await group.locator('.im-mentions').count()).toBe(0)
    await groupText.fill('@自己')
    await group.locator('.im-mentions button').filter({hasText:'演练用户'}).waitFor()
    await groupText.press('Escape')
    await groupText.fill('请联系＠翎风')
    await group.locator('.im-mentions button').filter({hasText:'翎风'}).waitFor()
    await groupText.press('Enter')
    expect(await groupText.inputValue()).toContain('请联系@翎风')
    await groupText.fill('')
    await group.getByRole('button', { name: '提及群成员' }).click()
    await group.locator('.im-mentions .im-digital-avatar').first().waitFor()
    await capture('group-mention')
    await group.locator('.im-mentions button').filter({hasText:'翎风'}).click()
    expect(await groupText.inputValue()).toContain('@翎风')
    await expect.poll(() => text.inputValue()).toBe(await groupText.inputValue())
    expect(await groupSend.isDisabled()).toBe(true)
    await groupText.fill('@不存在的成员 帮忙')
    await groupText.press('Enter')
    await group.getByRole('status').filter({ hasText:'没有识别' }).waitFor()
    expect(f.delivered).toEqual([])
    await text.fill('只验证主题切换时草稿保留')
    await expect.poll(() => groupText.inputValue()).toBe('只验证主题切换时草稿保留')
    expect(await send.isEnabled()).toBe(true)
    expect(await feed.innerText()).toBe('')
    const settings = page.getByRole('button', { name: '智能体设置', exact: true })
    const officeView = scene.locator('#view')
    const addSession = page.locator('[data-office-sessions] > [data-workspace-new-session="app-factory"]')
    const history = page.getByRole('button', { name: '会话历史', exact: true })
    await addSession.waitFor()
    expect(await addSession.count()).toBe(1)
    expect(await history.count()).toBe(0)
    const venue = scene.getByRole('button', { name: '返回小镇', exact: true })
    const toolbar = page.locator('[data-office-sessions]')
    const changeVenue = async (next: 'office' | 'mcdonalds' | 'theater' | 'library') => {
      const label = {office:'数字富凯',theater:'方达剧院',mcdonalds:'餐厅',library:'图书馆'}[next]
      const before = await officeView.elementHandle()
      await venue.click()
      const home = scene.locator('#venue-home[open]')
      await home.waitFor()
      expect(await marker.isVisible()).toBe(false)
      await expect.poll(() => groupText.inputValue()).toBe('')
      expect(await groupText.isEditable()).toBe(false)
      expect(await venue.count()).toBe(0)
      await expect.poll(()=>feed.textContent()).toBe('')
      await home.getByRole('button', { name: '进入' + label, exact: true }).hover()
      expect(await home.locator('#venue-pin').innerText()).toBe(label)
      await enterScene(next === 'office' || next === 'mcdonalds', next)
      await scene.locator('#view[data-venue="' + next + '"]').waitFor()
      await marker.waitFor()
      await scene.locator('#speaker-avatar svg[data-figure]').waitFor()
      expect(await scene.locator('#composer [aria-haspopup], #who, #recipient').count()).toBe(0)
      expect(await officeView.evaluate((el: Element, prev: Element) => el === prev, before)).toBe(true)
      expect(await page.evaluate(() => localStorage.getItem('ework.digital-efund.venue'))).toBe(next)
      await checkTranscript()
    }
    expect(await toolbar.locator('.od-venue-button,.od-presence-button,.od-venue-list,.im-office-voice').count()).toBe(0)
    expect(await addSession.getAttribute('aria-label')).toBe('新建会话')
    await addSession.focus()
    await page.keyboard.press('Tab')
    expect(await toolbar.getByRole('button', { name:'返回小镇' }).count()).toBe(0)
    expect(await settings.evaluate((el: HTMLElement) => el === document.activeElement)).toBe(true)
    await changeVenue('mcdonalds')
    await expect.poll(()=>text.inputValue()).toBe('')
    await expect.poll(() => groupText.isEditable()).toBe(true)
    expect(await groupText.inputValue()).toBe('')
    await groupText.fill('只在餐厅保留的草稿')
    await expect.poll(() => text.inputValue()).toBe('只在餐厅保留的草稿')
    expect((await brightness()).background).toBeLessThan(56)
    await capture('restaurant-night')
    expect(await expanded()).toBe('true')
    await changeVenue('office')
    await expect.poll(()=>text.inputValue()).toBe('只验证主题切换时草稿保留')
    await expect.poll(()=>groupText.inputValue()).toBe('只验证主题切换时草稿保留')
    expect(f.delivered).toHaveLength(0)
    await settings.hover()
    await settings.locator('[data-render="model"] img').waitFor()
    expect(await settings.evaluate((el: HTMLButtonElement) => {
      const bar = el.closest('.af-header')?.getBoundingClientRect()
      const button = el.getBoundingClientRect()
      const strip = el.querySelector('img')!
      const cell = strip.parentElement!
      return [!!bar && button.top >= bar.top && button.bottom <= bar.bottom && bar.right - button.right < 134,
        getComputedStyle(el).backgroundColor, getComputedStyle(el).boxShadow,
        Math.round(strip.getBoundingClientRect().width / cell.getBoundingClientRect().width),
        strip.offsetHeight / cell.offsetHeight]
    })).toEqual([true, 'rgba(0, 0, 0, 0)', 'none', 6, 1])
    const settingsRect = await settings.boundingBox()
    const plusRect = await addSession.boundingBox()
    const lobbyRect = await venue.boundingBox()
    const sceneRect = await officeView.boundingBox()
    expect(plusRect.x + plusRect.width).toBeLessThanOrEqual(settingsRect.x + 1)
    expect(settingsRect.x - plusRect.x - plusRect.width).toBeLessThan(24)
    expect(lobbyRect.x - sceneRect.x).toBeCloseTo(13, 0)
    expect(lobbyRect.y - sceneRect.y).toBeCloseTo(11, 0)
    await capture('twin-entry')
    const ownPortrait = scene.locator('#speaker-avatar svg').first()
    expect(await text.getAttribute('placeholder')).toBe('和大家说点什么…')
    const initialPortrait = await ownPortrait.getAttribute('data-figure')
    await officeView.evaluate((el: HTMLElement) => { el.dataset.testOriginal = 'yes' })
    await settings.click()
    const panel = page.getByRole('dialog', { name: '助手设置' })
    await panel.getByRole('button', { name: '编辑形象' }).waitFor()
    expect(await panel.getByLabel('助手名称').inputValue()).toBe('演练用户的数字分身')
    expect(await panel.getByLabel('助手名称').isEditable()).toBe(false)
    const mute = panel.getByRole('button', { name:'关闭分身朗读' })
    await mute.click()
    await panel.getByRole('button', { name:'开启分身朗读' }).click()
    expect(await mute.getAttribute('aria-pressed')).toBe('true')
    await capture('twin-settings')
    await panel.getByRole('button', { name: '编辑形象' }).click()
    const editor = page.getByRole('dialog', { name: '编辑数字形象' })
    await editor.getByRole('button', { name: '下一步' }).click()
    await editor.getByRole('button', { name: '枫红' }).click()
    await editor.getByRole('button', { name: '侧马尾' }).click()
    await editor.getByRole('button', { name: '五官' }).click()
    await editor.getByRole('button', { name: '杏眼' }).click()
    await editor.getByRole('button', { name: '穿搭' }).click()
    await editor.getByRole('button', { name: '条纹衫' }).click()
    await editor.getByRole('button', { name: '短风衣' }).click()
    await capture('town-outfit')
    await editor.getByRole('button', { name: '保存形象' }).click()
    await editor.waitFor({ state: 'detached' })
    expect(appearance).toMatchObject({ hair: 18, hairColor: 18, eyes: 4, outfit: 9 })
    await expect.poll(() => ownPortrait.getAttribute('data-figure')).not.toBe(initialPortrait)
    expect(await officeView.getAttribute('data-test-original')).toBe('yes')
    await capture('town-outfit-saved')
    expect(await text.inputValue()).toBe('只验证主题切换时草稿保留')
    expect(f.delivered).toEqual([])
    await settings.click()
    await panel.getByRole('button', { name: '编辑形象' }).waitFor()
    const voiceChoice = panel.getByRole('combobox', { name: '音色' })
    await voiceChoice.click()
    await panel.getByRole('option', { name: '女声 · 明快' }).click()
    await panel.getByRole('button', { name: '试听音色' }).click()
    await expect.poll(spoken).toEqual(['你好，我是演练用户的数字分身，很高兴认识你。'])
    expect(await page.evaluate(() => (window as any).lastVoice)).toBe('female-light')
    await panel.getByRole('button', { name: '保存', exact: true }).click()
    await panel.waitFor({ state: 'detached' })
    expect(f.delivered).toEqual([])
    await page.evaluate(() => { (window as any).spoken.length = 0; (window as any).voices.length = 0; (window as any).lastVoice = '' })
    await settings.click()
    await expect.poll(() => voiceChoice.textContent()).toContain('女声 · 明快')
    await page.evaluate(() => (window as any).changeOfficeViewer('u1'))
    await panel.waitFor({ state: 'detached' })
    expect(await settings.count()).toBe(0)
    await page.evaluate(() => (window as any).changeOfficeViewer('reader'))
    await settings.waitFor()
    expect(await panel.count()).toBe(0)
    const body = await scene.locator('#composer').boundingBox()
    const button = await send.boundingBox()
    const input = await text.boundingBox()
    const speaker = scene.locator('#speaker-avatar')
    const who = await speaker.boundingBox()
    expect(await speaker.innerText()).toBe('')
    expect(await speaker.evaluate((el: HTMLElement) => {
      const css=getComputedStyle(el)
      return [el.tabIndex, css.pointerEvents, css.backgroundColor, css.borderRadius, css.boxShadow]
    })).toEqual([0,'auto','rgba(0, 0, 0, 0)','0px','none'])
    expect(await speaker.getAttribute('type')).toBe('button')
    expect(await speaker.getAttribute('aria-pressed')).toBe('false')
    await page.mouse.click(who.x+who.width/2,who.y+who.height/2)
    await expect.poll(() => speaker.getAttribute('aria-pressed')).toBe('true')
    await capture('following')
    await speaker.press('Enter')
    await expect.poll(() => speaker.getAttribute('aria-pressed')).toBe('false')
    expect(await scene.locator('#quick-picker, #quick-mentions:not([hidden])').count()).toBe(0)
    expect(await text.inputValue()).toBe('只验证主题切换时草稿保留')
    expect(body.height).toBe(46)
    expect(button.width).toBe(30)
    expect(input.height).toBe(24)
    expect(who.x + who.width).toBeLessThanOrEqual(input.x)
    expect(input.x + input.width).toBeLessThanOrEqual(button.x)
    for (const el of [who, input, button])
      expect(Math.abs(el.y + el.height / 2 - body.y - body.height / 2)).toBeLessThan(1)
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.clock.setFixedTime(new Date(2026, 11, 25, 0, 20))
    await page.evaluate(() => {
      document.documentElement.dataset.odysseyTheme = 'light'
    })
    await theme('light')
    expect(await placeholder(text)).toBe('rgb(115, 118, 123)')
    await expect.poll(async () => (await brightness()).background).toBeGreaterThan(184)
    expect((await brightness()).office).toBeGreaterThan(night.office + 10)
    expect(await text.inputValue()).toBe('只验证主题切换时草稿保留')
    await glass('rgba(255, 255, 255, 0.63)')
    await capture('light')
    await changeVenue('mcdonalds')
    await expect.poll(()=>text.inputValue()).toBe('只在餐厅保留的草稿')
    await expect.poll(async () => (await brightness()).background).toBeGreaterThan(184)
    await capture('restaurant-day')
    await changeVenue('office')
    const long = '请逐项核对费用与数量，'.repeat(28) + '\n按责任人列出明细。'
    await text.fill(long)
    await text.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
    expect(await review.isVisible()).toBe(false)
    expect(await scene.locator('#composer').boundingBox()).toEqual(body)
    expect(await text.inputValue()).toBe(long)
    expect(await text.boundingBox()).toEqual(input)
    expect(f.delivered).toEqual([])
    await text.fill('只验证主题切换时草稿保留')
    await page.evaluate(() => {
      delete document.documentElement.dataset.odysseyTheme
      document.body.setAttribute('data-ds-dark-theme', '')
    })
    await theme('dark')
    await expect.poll(async () => (await brightness()).background).toBeLessThan(56)
    expect(await text.inputValue()).toBe('只验证主题切换时草稿保留')
    await text.fill('')
    await scene.locator('#view').press('Space')
    const resizePanel = async (width = 390, height = 900) => {
      await page.locator('#odyssey-right-workspace-panel').evaluate(
        (el: HTMLElement, [w, h]: number[]) => {
          el.style.width = w + 'px'
          el.style.height = h + 'px'
        },
        [width, height],
      )
      await expect.poll(async () => (await pane.locator('body').boundingBox()).width).toBe(width)
    }
    const messages = pane.locator('#room-feed .im-bubble')
    const ownFace = await ownPortrait.getAttribute('data-figure')
    const mentions = scene.locator('#quick-mentions')
    await text.fill('office@example')
    expect(await mentions.isVisible()).toBe(false)
    await text.fill('请联系＠翎风')
    await mentions.getByRole('option').click()
    expect(await text.inputValue()).toContain('翎风')
    await text.fill('会议开始前的草稿')
    await text.press('End')
    await scene.locator('#quick-at').click()
    await mentions.locator('[data-id="u1"]').click()
    const mentionDraft = await text.inputValue()
    expect(mentionDraft).toContain('会议开始前的草稿')
    expect(mentionDraft).toContain('@翎风')
    expect(await ownPortrait.getAttribute('data-figure')).toBe(ownFace)
    await expect.poll(() => groupText.inputValue()).toBe(mentionDraft)
    await groupText.fill('保留给大家的草稿')
    await expect.poll(() => text.inputValue()).toBe('保留给大家的草稿')
    await text.fill(mentionDraft)
    expect(await messages.count()).toBe(0)
    const session = () => page.evaluate(() => document.body.dataset.appFactoryChatSession)
    const oldSession = await session()
    const oldCanvas = await officeView.elementHandle()
    await addSession.click()
    await expect.poll(session).not.toBe(oldSession)
    const secondSession = await session()
    const firstRow = page.locator('[data-session="' + oldSession + '"]')
    const secondRow = page.locator('[data-session="' + secondSession + '"]')
    // Native sessions stay discoverable across the town, including after a
    // restart. The messages and unsent text still belong to each venue.
    const checkNativeSessions = async () => {
      expect(await secondRow.count()).toBe(1)
      expect(await secondRow.getAttribute('aria-current')).toBe('false')
      expect(await firstRow.getAttribute('aria-current')).toBe('true')
    }
    await expect.poll(() => text.inputValue()).toBe('')
    await expect.poll(() => text.isEditable()).toBe(true)
    expect(await officeView.evaluate((el: Element, prior: Element) => el === prior, oldCanvas)).toBe(true)
    expect(await scene.locator('#venue-home[open]').count()).toBe(0)
    await expect.poll(() => groupText.inputValue()).toBe('')
    await groupText.fill('另一会话的草稿')
    await expect.poll(() => text.inputValue()).toBe('另一会话的草稿')
    await secondRow.filter({hasText:'新会话 · 草稿'}).waitFor()
    await groupSend.evaluate((el: HTMLButtonElement) => el.click())
    await groupText.dispatchEvent('keydown', { key:'Enter' })
    expect(await groupConfirm.count()).toBe(0)
    await firstRow.click()
    expect(await session()).toBe(oldSession)
    expect(await officeView.evaluate((el: Element, prior: Element) => el === prior, oldCanvas)).toBe(true)
    expect(await scene.locator('#venue-home[open]').count()).toBe(0)
    expect(f.delivered).toEqual([])
    await expect.poll(() => text.inputValue()).toBe(mentionDraft)
    await expect.poll(() => groupText.inputValue()).toBe(mentionDraft)
    expect(await ownPortrait.getAttribute('data-figure')).toBe(ownFace)
    await capture('sidebar-sessions')
    const postFromScene = async (question: string) => {
      await text.fill(question)
      await text.press('Enter')
      await expect.poll(() => text.inputValue()).toBe('')
      await expect.poll(() => messages.allTextContents()).toContain(question)
      expect(await review.isVisible()).toBe(false)
      expect(await groupConfirm.count()).toBe(0)
    }
    // No click-throughs: synthetic clicks, script requests, IME and @ selection
    // cannot submit. Both sides keep editing the same text across pane changes.
    await groupText.fill('临时方案')
    await expect.poll(() => text.inputValue()).toBe('临时方案')
    await send.evaluate((el: HTMLButtonElement) => el.click())
    await text.dispatchEvent('keydown', { key:'Enter', isComposing:true })
    await text.dispatchEvent('keydown', { key:'Enter' })
    expect(await text.evaluate(async (el: HTMLTextAreaElement) => {
      const api = (window as any).digitalOffice
      const snapshot = (await api.request({action:'status'})).body
      return Promise.all(['send','post','plan','whisper'].map(async action =>
        (await api.request({action, version:snapshot.version, fromVenue:snapshot.venue, text:el.value})).status))
    })).toEqual([409,409,409,409])
    await text.fill('请联系＠翎风')
    await mentions.getByRole('option').waitFor()
    await text.press('Enter')
    expect(await text.inputValue()).toContain('@翎风')
    await groupText.fill('@翎风 单人草稿')
    await expect.poll(() => text.inputValue()).toBe('@翎风 单人草稿')
    await page.locator('#fold').click()
    expect(await review.isVisible()).toBe(false)
    expect(await messages.count()).toBe(0)
    await text.fill('已取消的草稿')
    await page.evaluate(() => document.getElementById('tab')!.click())
    await expect.poll(() => groupText.inputValue()).toBe('已取消的草稿')
    expect(f.delivered).toEqual([])
    await text.fill('@')
    await mentions.locator('[data-id="reader"]').click()
    expect(await text.inputValue()).toContain('@')
    const assignment = '@自己 个人任务'
    await page.locator('#fold').click()
    await postFromScene(assignment)
    expect(await page.locator('#odyssey-right-workspace-panel').isVisible()).toBe(false)
    await capture('private-assignment')
    await page.evaluate(() => document.getElementById('tab')!.click())
    await feed.getByText('已收到，请继续。', {exact:true}).waitFor()
    expect(await messages.allTextContents()).toEqual([assignment,'已收到，请继续。'])
    expect(await feed.locator('.im-message').evaluateAll((rows: HTMLElement[]) => rows.map(el=>el.dataset.mine))).toEqual(['true','false'])
    expect(await spoken()).toEqual([])
    expect(f.delivered).toEqual([])
    expect(f.hosted.filter(item => item.includes('个人任务'))).toHaveLength(1)
    await checkTranscript()
    const greeting = '大家早上好'
    await groupText.fill(greeting)
    await capture('group-send')
    await groupSend.click()
    expect(await groupConfirm.count()).toBe(0)
    expect(await review.isVisible()).toBe(false)
    const selfBubble = scene.locator('#quick-reply').filter({hasText:greeting})
    await selfBubble.waitFor()
    const [tag, balloon] = await Promise.all([marker.boundingBox(), selfBubble.boundingBox()])
    expect(balloon.y + balloon.height <= tag.y || balloon.y >= tag.y + tag.height).toBe(true)
    await capture('self-speaking')
    await expect.poll(() => text.inputValue()).toBe('')
    await expect.poll(() => messages.allTextContents()).toContain(greeting)
    await expect.poll(() => groupText.inputValue()).toBe('')
    await feed.getByText(/会议反馈 u[013] · 第1条/).first().waitFor()
    expect(f.delivered).toHaveLength(1)
    expect(f.sceneTurns).toHaveLength(1)
    expect(f.history).toHaveLength(0)
    expect(f.routes).not.toContain('/contacts/assistant-chat')
    const selectedSpeaker = f.sceneTurns[0]!.ownerId
    await expect.poll(async () => (await spoken()).length,{timeout:15000}).toBe(2)
    const speakerVoice = {u0:'male-calm',u1:'female-steady',u3:'male-bright'}[selectedSpeaker]
    expect(await voices()).toEqual(['female-light',speakerVoice])
    await scene.locator('#quick-at').click()
    await mentions.locator('[data-id="u1"]').click()
    await text.pressSequentially('请帮我看下第一段')
    const direct = await text.inputValue()
    expect(direct).toMatch(/^@翎风.+请帮我看下第一段$/u)
    expect(await ownPortrait.getAttribute('data-figure')).toBe(ownFace)
    await text.press('Enter')
    await expect.poll(() => messages.allTextContents()).toContain(direct)
    await feed.getByText('会议反馈 u1 · 第2条',{exact:true}).first().waitFor()
    expect(f.sceneTurns).toHaveLength(1)
    expect(f.history).toHaveLength(1)
    expect(await review.isVisible()).toBe(false)
    expect(f.delivered).toHaveLength(2)
    expect(await ownPortrait.getAttribute('data-figure')).toBe(ownFace)
    const silent = '下午三点开始，无需回复'
    await text.fill(silent)
    await send.click()
    await expect.poll(() => messages.allTextContents()).toContain(silent)
    expect(f.delivered).toHaveLength(2)
    expect(await messages.allTextContents()).toEqual([
      assignment, '已收到，请继续。', greeting, '会议反馈 ' + selectedSpeaker + ' · 第1条',
      direct, '会议反馈 u1 · 第2条', silent,
    ])
    await checkTranscript()
    await capture('one-conversation')
    const portrait = feed.locator('.portrait svg').first()
    expect(await portrait.evaluate((el: SVGElement) => {
      const css = getComputedStyle(el)
      return [css.width, css.height, css.backgroundColor, css.borderRadius, css.boxShadow]
    })).toEqual(['28px','28px','rgba(0, 0, 0, 0)','0px','none'])
    const addressed = '@翎风 @小岚 请各自说一句话。'
    const reports = f.hosted.length
    await postFromScene(addressed)
    await expect.poll(() => messages.count(),{timeout:18000}).toBe(10)
    expect(f.delivered.slice(-2)).toEqual(['请各自说一句话。','请各自说一句话。'])
    expect(f.hosted).toHaveLength(reports)
    const meeting = '开会讨论演示议程，分工并列出交付时间。'
    await groupText.fill(meeting)
    await groupText.press('Enter')
    await expect.poll(() => text.inputValue()).toBe('')
    await expect.poll(() => groupText.inputValue()).toBe('')
    await expect.poll(() => messages.allTextContents()).toContain(meeting)
    expect(await groupConfirm.count()).toBe(0)
    expect(await review.isVisible()).toBe(false)
    await capture('meeting-start')
    await feed.getByText('本轮协作成果',{exact:true}).first().waitFor({timeout:45000})
    expect(f.delivered).toHaveLength(10)
    expect(f.sceneTurns).toHaveLength(7)
    expect(f.history).toHaveLength(3)
    expect(f.delivered.join('')).toContain('开会讨论演示议程')
    const answers = (await messages.allTextContents()).filter((s:string) => s.startsWith('会议反馈'))
    expect(answers.length).toBe(10)
    expect(new Set(answers).size).toBe(10)
    expect(await feed.getByText(meeting,{exact:true}).count()).toBe(1)
    expect(await feed.getByText('协作成果',{exact:true}).count()).toBe(1)
    expect(await feed.getByText('会议纪要',{exact:true}).count()).toBe(1)
    await checkTranscript()
    await capture('meeting-log')
    await expect.poll(() => feed.evaluate((el:HTMLElement)=>el.scrollHeight-el.clientHeight-el.scrollTop)).toBeLessThan(35)
    await resizePanel(290,630)
    expect(await feed.evaluate((el:HTMLElement)=>el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    // Returning from the native composer to the sandbox must immediately
    // restore scrolling, even while the textarea retains keyboard focus.
    await groupText.click()
    const bounds = await feed.boundingBox()
    await page.mouse.move(bounds.x + 40, bounds.y + 90, {steps:8})
    await feed.hover()
    await page.mouse.wheel(0, -10000)
    await expect.poll(() => feed.evaluate((el:HTMLElement)=>el.scrollTop)).toBeLessThan(12)
    await capture('reading')
    await officeView.press('m')
    const actions = scene.locator('#meeting-actions')
    const opinion = actions.locator('#opinion')
    await opinion.waitFor()
    expect(await text.isVisible()).toBe(false)
    await opinion.fill('请再简洁一些。')
    await actions.locator('#adjust').click()
    await actions.locator('#assignments textarea').last().fill('补充两位演讲人的姓名')
    await capture('meeting-feedback')
    expect(await feed.innerText()).not.toContain('请再简洁一些。')
    await actions.locator('#speak').click()
    await expect.poll(() => feed.textContent()).toContain('请再简洁一些。')
    await expect.poll(() => feed.textContent()).toContain('补充两位演讲人的姓名')
    expect(await feed.evaluate((el:HTMLElement)=>el.scrollTop)).toBeLessThan(32)
    await expect.poll(() => opinion.inputValue()).toBe('')
    expect(await feed.getByText(meeting,{exact:true}).count()).toBe(1)
    const unsent = '这段建议还没有提交'
    await opinion.fill(unsent)
    await actions.locator('#adjust').click()
    await actions.locator('#assignments textarea').first().fill('调整还没有提交')
    await actions.getByRole('button',{name:'回到全景'}).click()
    await officeView.press('m')
    await expect.poll(() => opinion.inputValue()).toBe(unsent)
    await actions.locator('#adjust').click()
    expect(await actions.locator('#assignments textarea').first().inputValue()).toBe('调整还没有提交')
    await actions.getByRole('button',{name:'回到全景'}).click()
    await text.waitFor()
    await resizePanel()
    await secondRow.click()
    await expect.poll(() => text.inputValue()).toBe('另一会话的草稿')
    expect(await messages.count()).toBe(0)
    expect(await pane.locator('#empty').isVisible()).toBe(true)
    expect(await pane.locator('#empty .team-faces svg').count()).toBe(3)
    expect(await pane.locator('#empty strong').innerText()).toBe('想让大家一起做什么？')
    await firstRow.click()
    await feed.getByText(direct,{exact:true}).waitFor()
    expect(await pane.locator('#empty').isVisible()).toBe(false)
    expect(await feed.getByText(meeting,{exact:true}).count()).toBe(1)
    expect(await feed.textContent()).not.toContain(unsent)
    await officeView.press('m')
    await expect.poll(() => opinion.inputValue()).toBe(unsent)
    await actions.getByRole('button',{name:'回到全景'}).click()
    await feed.getByText('本轮协作成果',{exact:true}).nth(1).waitFor({timeout:40000})
    const final = await messages.allTextContents()
    expect(await page.evaluate(() => (window as any).overlap)).toBe(false)
    // The same real SQLite account, native session, and people are used
    // in each scene. Only a return to the original room restores its feed.
    for (const [venue, notice] of [['mcdonalds','仅通知，餐厅菜单'],['theater','仅通知，剧院排片']] as const) {
      await changeVenue(venue)
      await expect.poll(()=>messages.count()).toBe(0)
      await checkNativeSessions()
      expect(await actions.isVisible()).toBe(false)
      expect(await text.inputValue()).toBe(venue === 'mcdonalds' ? '只在餐厅保留的草稿' : '')
      await postFromScene(notice)
      expect(await messages.allTextContents()).toEqual([notice])
      await capture('isolated-' + venue)
    }
    await changeVenue('office')
    await expect.poll(()=>messages.allTextContents()).toEqual(final)
    await secondRow.waitFor()
    // Replacing the host tab should repopulate history without creating a job.
    await page.evaluate(() => {
      const p = document.querySelector('[data-research-conversation-panel]')!
      const clone = p.cloneNode(true) as HTMLElement
      clone.querySelector('iframe')?.remove()
      p.replaceWith(clone)
    })
    await feed.getByText(direct,{exact:true}).waitFor()
    expect(await messages.allTextContents()).toEqual(final)
    await theme('dark')
    await checkTranscript()
    await page.evaluate(() => (window as any).backHome())
    await page.locator('#original').waitFor()
    expect(await group.count()).toBe(0)
    expect(await page.locator('#original').inputValue()).toBe('原来的草稿')
    expect(f.delivered).toHaveLength(16)
    restart()
    await rail.locator('.hHd-Xa_toggle').click()
    expect(await expanded()).toBe('false')
    await page.evaluate(() => (window as any).openOffice())
    await enterScene()
    expect(await expanded()).toBe('true')
    await feed.getByText(direct,{exact:true}).waitFor()
    expect(await messages.allTextContents()).toEqual(final)
    await officeView.press('m')
    await expect.poll(() => opinion.inputValue()).toBe(unsent)
    await actions.getByRole('button',{name:'回到全景'}).click()
    await checkTranscript()
    expect(f.delivered).toHaveLength(0)
    expect(f.hosted).toHaveLength(0)
    await capture('reopened')
    for (const [venue, notice] of [['theater','仅通知，剧院排片'],['mcdonalds','仅通知，餐厅菜单']] as const) {
      await changeVenue(venue)
      await expect.poll(()=>messages.allTextContents()).toEqual([notice])
      await checkNativeSessions()
      expect(await text.inputValue()).toBe('')
    }
    await changeVenue('office')
    await expect.poll(()=>messages.allTextContents()).toEqual(final)
    expect(f.delivered).toHaveLength(0)
    expect(f.hosted).toHaveLength(0)
    // Restart during a meeting. No question that was already delivered
    // should be replayed when resuming from the scene.
    await secondRow.click()
    await expect.poll(() => text.inputValue()).toBe('另一会话的草稿')
    const interrupted = '@小岚 @翎风 @小晴 开会讨论进度，分工并汇总。'
    f.holdReplies()
    await postFromScene(interrupted)
    await expect.poll(() => f.delivered.length, {timeout:15000}).toBe(3)
    await page.evaluate(() => (window as any).backHome())
    await page.locator('#original').waitFor()
    restart()
    await page.evaluate(() => (window as any).openOffice())
    await enterScene()
    await feed.getByText(interrupted, {exact:true}).waitFor()
    const resume = actions.getByRole('button',{name:'继续协作'})
    await resume.waitFor()
    // The final reply arrived while this client was closed. The service
    // rejects resuming an outdated round until those replies are visible.
    await feed.getByText('会议反馈 u1 · 第2条',{exact:true}).waitFor()
    await expect.poll(()=>feed.getByText(/^会议反馈 u/).count()).toBe(3)
    await checkTranscript()
    expect(await feed.innerText()).not.toContain('已暂停')
    expect(f.delivered).toHaveLength(0)
    await capture('continue')
    await resume.click()
    await feed.getByText('本轮协作成果',{exact:true}).waitFor({timeout:45000})
    expect(f.delivered).toHaveLength(3)
    expect(f.delivered.every(line=>line.startsWith('【会后分工】'))).toBe(true)
    expect(await feed.getByText(interrupted, {exact:true}).count()).toBe(1)
    await checkTranscript()
    // Only the current avatar is in the library. Both composers publish a
    // normal line once, including the owner's voice, without an AI turn.
    const read = f.account.messagingRequest.bind(f.account)
    f.account.messagingRequest = async (path,init) => {
      const result = await read(path,init)
      if (path !== '/directory' || new Headers(init.headers).get('x-ework-digital-venue') !== 'library') return result
      return Response.json({...await result.json(),digitalOffice:{
        id:'main',name:'图书馆',organizationId:'same',layout:'library-v1',
        seats:[{userId:'reader',floor:1,deskId:'reading-a1'}],
      }})
    }
    const initial = [f.hosted.length, f.delivered.length]
    await changeVenue('library')
    const solo = ['大家好','我先来看看书']
    await postFromScene(solo[0]!)
    await expect.poll(() => groupText.inputValue()).toBe('')
    await expect.poll(() => spoken()).toContain(solo[0])
    await groupText.fill(solo[1])
    await groupSend.click()
    await expect.poll(() => messages.allTextContents()).toEqual(solo)
    await expect.poll(() => text.inputValue()).toBe('')
    await expect.poll(() => groupText.inputValue()).toBe('')
    // Each voice completes and leaves its bubble up before the next turn.
    await expect.poll(async () => (await spoken()).slice(-2), {timeout:10000}).toEqual(solo)
    await checkTranscript()
    expect(await feed.innerText()).not.toMatch(/仅通知|无需回复|空闲的同事|等待回应/)
    expect([f.hosted.length, f.delivered.length]).toEqual(initial)
    await capture('solo-library')
    expect(errors).toEqual([])
  } catch (e) {
    await capture('error')
    console.error(errors, f.routes.slice(0, 10), f.delivered.length,
      await pane.locator('body').textContent({ timeout: 1000 }).then((s: string) => s.trim().slice(0, 420)).catch(() => 'pane not mounted'),
      await scene.locator('#dock').innerText({timeout:1000}).catch(() => 'no dock'))
    throw e
  } finally {
    f.service.dispose()
    store.close()
    await rm(root,{recursive:true,force:true})
    await browser.close()
  }
}, 330000)
