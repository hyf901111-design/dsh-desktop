import { expect, it } from 'vitest'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'
import { digitalEfundAppId } from '../src/shared/builtin-workspace-apps'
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
  <aside data-dsh-sidebar-root style="width:220px"><strong>EWork Odyssey</strong><small>工作区</small><nav></nav></aside>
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
import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
import { setFactoryProfile } from './src/preload/app-factory/catalog'
import { mountAppFactory } from './src/preload/app-factory/workspace'
import { officeTwin } from './src/preload/messaging/office-twin'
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
    button.onclick = () => selectSession(row.id)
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
window.openOffice = () => window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{appId:'${digitalEfundAppId}'}}))
window.openOffice()
`
it('links the installed 3D scene, participant messages and feedback exclusively to the resident conversation tab', async () => {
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
            contents: 'export const ipcRenderer={invoke:async(channel,...args)=>window.native(channel,args)}',
          }))
        },
      },
    ],
  })
  let appearance: unknown
  const f = officeFixture([{voice:'male-calm'}, {voice:'female-steady'}, {}, {voice:'male-bright'}],
    id => id === 'reader' ? appearance : undefined, undefined, true)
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
  const thread = pane.locator('#panel')
  try {
    await page.route('**/*', (r: any) =>
      r.request().url() === 'http://localhost/'
        ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
        : (errors.push('unexpected request'), r.abort()),
    )
    await page.exposeFunction('saveAppearance', (value: unknown) => { appearance = value })
    await page.exposeFunction('native', (channel: string, args: unknown[]) => {
      if (channel === 'app-factory:digital-office') return pages
      if (channel === 'app-factory:digital-office-request') return f.service.request(args[0], args[1])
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
      const say = (window as any).spoken = [] as string[]
      const voices = (window as any).voices = [] as string[]
      let active: SpeechSynthesisUtterance | undefined
      ;(window as any).overlap = false
      Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class {
        text:string
        constructor(text:string){ this.text=text }
      }})
      Object.defineProperty(window,'speechSynthesis',{value:{
        getVoices:()=>['婷婷','Sandy','Reed','Shelley','Eddy'].map(name=>({lang:'zh-CN',name,localService:true})),
        speak:(u:SpeechSynthesisUtterance)=>{
          if (active) (window as any).overlap = true
          active = u
          voices.push(u.voice!.name)
          ;(window as any).lastVoice = u.voice?.name
          say.push(u.text)
          setTimeout(()=>{
            if (active === u) active = undefined
            u.onend?.call(u,{} as SpeechSynthesisEvent)
          },800)
        },
        cancel:()=>{ active = undefined },
      }})
    })
    const spoken = ():Promise<string[]> => page.evaluate(()=>(window as any).spoken)
    const voices = ():Promise<string[]> => page.evaluate(()=>(window as any).voices)
    await page.addScriptTag({ content: client.outputFiles[0]!.text })
    const enterScene = async () => {
      await scene.locator('#venue-home[open] #enter-venue').click()
      await scene.locator('#venue-home').waitFor({ state: 'hidden' })
    }
    await enterScene()
    await scene.locator('#view[data-ready][data-projection=overview]').waitFor()
    await scene.locator('#who').filter({ hasText: '演练用户的数字分身' }).waitFor()
    expect(await scene.locator('#meeting,#panel,#room-feed,#speech-balloon').count()).toBe(0)
    const signal = scene.locator('#speaker-signal')
    expect(await signal.locator('.sound').count()).toBe(1)
    expect(await signal.isVisible()).toBe(false)
    expect(await signal.textContent()).toBe('')
    expect(await signal.evaluate((node: HTMLElement) => getComputedStyle(node).pointerEvents)).toBe('none')
    expect(await page.locator('#original').isVisible()).toBe(false)
    expect(await page.locator('iframe[data-digital-office=scene]').getAttribute('sandbox')).toBe('allow-scripts')
    await pane.locator('#opinion').waitFor()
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
    await capture('dark')
    const night = await brightness()
    expect(night.background).toBeLessThan(56)
    const text = scene.locator('#message')
    const send = scene.locator('#send')
    expect(await send.isDisabled()).toBe(true)
    const entry = pane.locator('#opinion')
    const arrow = pane.locator('#speak')
    const nativeField = async (dock: any, arrow: any, background: string, height = 126) => {
      const style = await dock.evaluate((el: HTMLElement) => {
        const css = getComputedStyle(el)
        return [css.borderRadius, css.backgroundColor, el.offsetHeight]
      })
      expect(style).toEqual(['10.5px', background, height])
      expect((await arrow.boundingBox()).width).toEqual(30)
      expect(await arrow.isDisabled()).toBe(true)
    }
    const glass = async (color: string) => {
      const style = await scene.locator('#composer').evaluate((el: HTMLElement) => {
        const css = getComputedStyle(el)
        return [css.backdropFilter, css.backgroundColor, el.offsetHeight]
      })
      expect(style).toEqual(['blur(22px) saturate(1.45)', color, 46])
    }
    const placeholder = (field: any) => field.evaluate((el: HTMLTextAreaElement) => getComputedStyle(el, '::placeholder').color)
    expect(await placeholder(text)).toBe('rgb(146, 150, 157)')
    expect(await placeholder(entry)).toBe('rgb(157, 159, 163)')
    const welcome = pane.locator('.team-faces svg')
    await welcome.first().waitFor()
    expect(await welcome.evaluateAll((heads: SVGElement[]) => heads.map(head => {
      const style = getComputedStyle(head)
      return [style.width, style.height, style.backgroundColor, style.borderRadius, style.boxShadow]
    }))).toEqual(Array(3).fill(['36px', '36px', 'rgba(0, 0, 0, 0)', '0px', 'none']))
    await glass('rgba(37, 38, 41, 0.62)')
    await nativeField(pane.locator('#feedback'), arrow, 'rgb(54, 54, 54)')
    await text.fill('只验证主题切换时草稿保留')
    expect(await entry.inputValue()).toBe('')
    expect(await arrow.isEnabled()).toBe(false)
    await entry.fill('群聊草稿单独保存')
    expect(await send.isEnabled()).toBe(true)
    const settings = page.getByRole('button', { name: '主智能体设置', exact: true })
    const officeView = scene.locator('#view')
    const addSession = page.locator('[data-office-sessions] > [data-workspace-new-session="app-factory"]')
    const history = page.getByRole('button', { name: '会话历史', exact: true })
    await addSession.waitFor()
    expect(await addSession.count()).toBe(1)
    expect(await history.count()).toBe(0)
    const venue = page.locator('[data-office-sessions] .od-venue-button')
    const changeVenue = async (next: 'office' | 'mcdonalds') => {
      const label = next === 'office' ? '数字富凯' : '餐厅'
      const before = await officeView.elementHandle()
      await venue.click()
      await page.getByRole('menuitemradio', { name: label, exact: true }).click()
      await scene.locator('#view[data-venue="' + next + '"]').waitFor()
      await expect.poll(() => venue.innerText()).toBe(label)
      await expect.poll(() => pane.locator('html').getAttribute('data-odyssey-venue')).toBe(next)
      expect(await officeView.evaluate((el: Element, prev: Element) => el === prev, before)).toBe(true)
      expect(await page.evaluate(() => localStorage.getItem('ework.digital-efund.venue'))).toBe(next)
    }
    expect(await venue.innerText()).toBe('数字富凯')
    await venue.click()
    const selected = page.getByRole('menuitemradio', { name: '数字富凯' })
    expect(await selected.getAttribute('aria-checked')).toBe('true')
    await capture('venue-menu')
    await page.keyboard.press('Escape')
    expect(await selected.isVisible()).toBe(false)
    await changeVenue('mcdonalds')
    await pane.locator('header h2').filter({ hasText: '餐厅群聊' }).waitFor()
    expect(await text.inputValue()).toBe('只验证主题切换时草稿保留')
    expect(await entry.inputValue()).toBe('群聊草稿单独保存')
    expect((await brightness()).background).toBeLessThan(56)
    await capture('restaurant-night')
    await changeVenue('office')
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
    expect(settingsRect.x + settingsRect.width).toBeLessThanOrEqual(plusRect.x + 1)
    await capture('twin-entry')
    const ownPortrait = scene.locator('#portraits svg').first()
    expect(await text.getAttribute('placeholder')).toBe('和大家说点什么…')
    const initialPortrait = await ownPortrait.getAttribute('data-figure')
    await officeView.evaluate((el: HTMLElement) => { el.dataset.testOriginal = 'yes' })
    await settings.click()
    const panel = page.getByRole('dialog', { name: '助手设置' })
    await panel.getByRole('button', { name: '编辑形象' }).waitFor()
    expect(await panel.getByLabel('助手名称').inputValue()).toBe('演练用户的数字分身')
    expect(await panel.getByLabel('助手名称').isEditable()).toBe(false)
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
    await editor.getByRole('button', { name: '保存形象' }).click()
    await editor.waitFor({ state: 'detached' })
    expect(appearance).toMatchObject({ hair: 18, hairColor: 18, eyes: 4, outfit: 5 })
    await expect.poll(() => ownPortrait.getAttribute('data-figure')).not.toBe(initialPortrait)
    expect(await officeView.getAttribute('data-test-original')).toBe('yes')
    expect(await text.inputValue()).toBe('只验证主题切换时草稿保留')
    expect(await entry.inputValue()).toBe('群聊草稿单独保存')
    expect(f.delivered).toEqual([])
    await settings.click()
    await panel.getByRole('button', { name: '编辑形象' }).waitFor()
    const voiceChoice = panel.getByRole('combobox', { name: '音色' })
    await voiceChoice.click()
    await panel.getByRole('option', { name: '女声 · 明快' }).click()
    await panel.getByRole('button', { name: '试听音色' }).click()
    await expect.poll(spoken).toEqual(['你好，我是演练用户的数字分身，很高兴认识你。'])
    expect(await page.evaluate(() => (window as any).lastVoice)).toBe('Sandy')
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
    const who = await scene.locator('#recipient').boundingBox()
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
    expect(await placeholder(entry)).toBe('rgb(115, 118, 123)')
    await expect.poll(async () => (await brightness()).background).toBeGreaterThan(184)
    expect((await brightness()).office).toBeGreaterThan(night.office + 10)
    expect(await text.inputValue()).toBe('只验证主题切换时草稿保留')
    expect(await entry.inputValue()).toBe('群聊草稿单独保存')
    await glass('rgba(255, 255, 255, 0.63)')
    await capture('light')
    await changeVenue('mcdonalds')
    await expect.poll(async () => (await brightness()).background).toBeGreaterThan(184)
    await capture('restaurant-day')
    await changeVenue('office')
    const long = '请逐项核对费用与数量，'.repeat(28) + '\n按责任人列出明细。'
    await text.fill(long)
    expect(await entry.inputValue()).toBe('群聊草稿单独保存')
    await text.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
    expect(await entry.isVisible()).toBe(true)
    expect(await scene.locator('#composer').boundingBox()).toEqual(body)
    await entry.fill(long + '\n补充交付时间。')
    expect(await text.inputValue()).toBe(long)
    expect(await text.boundingBox()).toEqual(input)
    expect(f.delivered).toEqual([])
    await entry.fill('')
    expect(await text.inputValue()).toBe(long)
    await text.fill('只验证主题切换时草稿保留')
    await nativeField(pane.locator('#feedback'), arrow, 'rgb(255, 255, 255)')
    await entry.fill('群聊草稿单独保存')
    expect(await text.inputValue()).toBe('只验证主题切换时草稿保留')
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
    const withinPane = async (selector: string) => {
      const clipped = await pane.locator(selector).evaluateAll((nodes: HTMLElement[]) =>
        nodes.flatMap((el) => {
          if (!el.getClientRects().length) return []
          const b = el.getBoundingClientRect()
          const inside =
            b.left >= 0 &&
            b.right <= innerWidth &&
            b.top >= 0 &&
            b.bottom <= innerHeight &&
            el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
          return inside ? [] : [el.id || el.textContent]
        }),
      )
      expect(clipped).toEqual([])
    }
    await entry.fill('')
    await capture('start')
    const mentions = pane.locator('#mentions')
    await entry.fill('office@example')
    expect(await mentions.isVisible()).toBe(false)
    await entry.fill('请联系＠翎风')
    await mentions.getByRole('option').click()
    expect(await entry.inputValue()).toBe('请联系 @翎风的数字分身 ')
    await entry.fill('')
    await entry.press('@')
    await mentions.getByRole('option').first().waitFor()
    expect(await mentions.getByRole('option').count()).toBe(4)
    expect(await mentions.locator('.portrait svg').evaluateAll((faces: SVGElement[]) =>
      faces.map(face => {
        const css = getComputedStyle(face)
        return css.backgroundColor === 'rgba(0, 0, 0, 0)' && css.boxShadow === 'none' &&
          css.borderRadius === '0px' && !face.querySelector('path[d="M0 0h32v32H0z"]')
      }))).toEqual([true, true, true, true])
    await entry.press('ArrowDown')
    await entry.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
    expect(await mentions.isVisible()).toBe(true)
    await capture('mentions')
    await entry.press('Enter')
    expect(await entry.inputValue()).toMatch(/^@[^ ]+ $/)
    expect(await mentions.isVisible()).toBe(false)
    await entry.fill('一起看看，@翎风')
    await mentions.getByRole('option').click()
    expect(await entry.inputValue()).toContain('一起看看，@翎风的数字分身')
    const participants = pane.locator('[data-room=members]')
    expect(await participants.count()).toBe(0)
    await arrow.click()
    await thread.getByText('指定回应 · 1 位').waitFor()
    expect(await thread.locator('[data-act=pick],[data-candidate]').count()).toBe(0)
    expect(await thread.locator('ul').innerText()).toContain('翎风')
    expect(await thread.locator('ul').innerText()).not.toContain('小岚')
    await thread.locator('[data-act=edit]').click()
    await entry.waitFor()
    await entry.fill('@小岚 @翎风 一起分工整理日程')
    await arrow.click()
    await thread.getByText('指定回应 · 2 位').waitFor()
    expect(await thread.locator('textarea.brief').count()).toBe(2)
    expect(await thread.locator('#auto').isChecked()).toBe(true)
    await thread.locator('[data-act=same]').click()
    await thread.locator('[data-act=same][aria-pressed=true]').waitFor()
    expect(await thread.locator('#auto').isChecked()).toBe(false)
    await thread.locator('[data-act=split]').click()
    await thread.locator('[data-act=split][aria-pressed=true]').waitFor()
    expect(await thread.locator('#auto').isChecked()).toBe(true)
    await capture('addresses')
    await thread.locator('[data-act=edit]').click()
    await entry.fill('全体协作草稿')
    await arrow.click()
    await thread.locator('[data-act=edit]').click()
    await entry.waitFor()
    expect(await entry.inputValue()).toBe('全体协作草稿')
    expect(await text.inputValue()).toBe('')
    expect(f.delivered).toEqual([])
    await resizePanel(298, 600)
    expect(await pane.locator('[data-room=play]').count()).toBe(0)
    await entry.fill('@')
    await mentions.getByRole('option').nth(3).waitFor()
    expect(await mentions.getByRole('option').count()).toBe(4)
    await capture('narrow-addresses')
    await entry.press('Escape')
    await entry.fill('全体协作草稿')
    await expect.poll(() => entry.inputValue()).toBe('全体协作草稿')
    expect(f.delivered).toEqual([])
    await resizePanel()
    await page.click('#other')
    const focused = (el: HTMLElement) => el === document.activeElement && document.hasFocus()
    await page.waitForFunction(() => !navigator.userActivation.isActive)
    await scene.locator('#view').press('m')
    await pane.getByRole('button', { name: '回到办公室' }).waitFor()
    await expect.poll(() => entry.evaluate(focused)).toBe(true)
    expect(await participants.count()).toBe(0)
    expect(await scene.locator('#dock').isVisible()).toBe(false)
    await pane.getByRole('button', { name: '回到办公室' }).click()
    await pane.getByRole('button', { name: '查看会议现场' }).waitFor()
    await expect.poll(() => scene.locator('#view').evaluate(focused)).toBe(true)
    await text.click()
    await thread.waitFor({ state: 'hidden' })
    expect(await text.evaluate(focused)).toBe(true)
    expect(await entry.inputValue()).toBe('全体协作草稿')
    const trigger = scene.locator('#recipient')
    const choices = scene.locator('#quick-picker')
    const search = choices.getByRole('combobox')
    const selectAgent = async (id: string) => {
      const before = await entry.inputValue()
      await trigger.click()
      await choices.locator('[data-peer="' + id + '"]').click()
      expect(await choices.isVisible()).toBe(false)
      expect(await entry.inputValue()).toBe(before)
      expect(await entry.isVisible()).toBe(true)
      expect(await pane.locator('#direct-text').isVisible()).toBe(false)
      await expect.poll(() => text.evaluate(focused)).toBe(true)
    }
    await trigger.click()
    await search.waitFor()
    expect(await choices.locator('[aria-selected=true]').getAttribute('data-peer')).toBe('@broadcast')
    expect((await choices.boundingBox()).y + (await choices.boundingBox()).height).toBeLessThan((await trigger.boundingBox()).y)
    await search.fill('没有这个名字')
    await choices.getByRole('status').waitFor()
    await search.press('Escape')
    expect(await trigger.getAttribute('aria-expanded')).toBe('false')
    await trigger.click()
    await search.fill('翎风')
    expect(await choices.getByRole('option').count()).toBe(1)
    await search.press('Enter')
    await expect.poll(() => text.evaluate(focused)).toBe(true)
    expect(await scene.locator('#who').textContent()).toContain('翎风')
    expect(await entry.isVisible()).toBe(true)
    expect(await entry.inputValue()).toBe('全体协作草稿')
    await scene.locator('#quick-reply').click()
    await thread.locator('[data-act=reply]').waitFor()
    await page.waitForFunction(() => !navigator.userActivation.isActive)
    await thread.locator('[data-act=reply]').click()
    await expect.poll(() => text.evaluate(focused)).toBe(true)
    await thread.locator('[data-act=all]').click()
    await entry.waitFor()
    await text.fill('小北的单聊草稿')
    const session = () => page.evaluate(() => document.body.dataset.appFactoryChatSession)
    const oldSession = await session()
    const oldCanvas = await officeView.elementHandle()
    await addSession.click()
    const secondSession = await session()
    expect(secondSession).not.toBe(oldSession)
    await expect.poll(() => entry.inputValue()).toBe('')
    expect(await text.inputValue()).toBe('')
    expect(await officeView.evaluate((el: Element, before: Element) => el === before, oldCanvas)).toBe(true)
    await expect.poll(() => entry.evaluate(focused)).toBe(true)
    // An @ address is visible content, not a second recipient picker.
    await entry.fill('@翎风 ')
    const sessionRows = page.locator('[data-dsh-sidebar-root] nav button')
    const firstRow = page.locator('[data-session="' + oldSession + '"]')
    const secondRow = page.locator('[data-session="' + secondSession + '"]')
    await secondRow.filter({hasText:'新会话 · 草稿'}).waitFor()
    expect(await sessionRows.count()).toBe(2)
    expect(await sessionRows.evaluateAll((items: HTMLButtonElement[]) =>
      items.every(item => Number(item.dataset.updated) >= Date.now()))).toBe(true)
    await firstRow.click()
    await expect.poll(()=>entry.inputValue()).toBe('全体协作草稿')
    await secondRow.click()
    await expect.poll(()=>entry.inputValue()).toBe('@翎风 ')
    const otherTopic = '@翎风 讨论周一例会的议程与负责人'
    await entry.fill(otherTopic)
    expect(await secondRow.getAttribute('aria-current')).toBe('true')
    expect((await sessionRows.allInnerTexts()).join(' ')).not.toMatch(/小北的单聊草稿|全体协作草稿|周一例会/)
    await capture('sidebar-sessions')
    await firstRow.click()
    await expect.poll(session).toBe(oldSession)
    await expect.poll(() => entry.inputValue()).toBe('全体协作草稿')
    await selectAgent('u1')
    expect(await text.inputValue()).toBe('小北的单聊草稿')
    await selectAgent('@broadcast')
    expect(await text.inputValue()).toBe('')
    const speechSwitch = page.getByRole('button', { name: '关闭分身朗读' })
    await speechSwitch.click()
    expect(await text.getAttribute('title')).toBe('开启朗读后，分身会依次读出你的发言和收到的回复')
    await page.getByRole('button', { name: '开启分身朗读' }).click()
    await scene.locator('#quick-at').click()
    const selfOption=scene.locator('#quick-mentions [data-id=reader]')
    await selfOption.filter({hasText:'自主发言或工作'}).waitFor()
    expect(await send.isDisabled()).toBe(true)
    expect(await send.getAttribute('aria-label')).toBe('请选择要提及的分身')
    await capture('self-mention')
    await selfOption.click()
    expect(await text.inputValue()).toBe('@演练用户的数字分身 ')
    await text.fill('@自己 个人任务')
    expect(await text.getAttribute('title')).toBe('只交给你的分身，原指令不朗读')
    expect(await send.isDisabled()).toBe(false)
    await capture('roster')
    const reopen = async () => {
      await page.evaluate(() => (window as any).backHome())
      await page.locator('#original').waitFor()
      await page.evaluate(() => (window as any).openOffice())
      await enterScene()
      await scene.locator('#who').filter({ hasText: '演练用户的数字分身' }).waitFor()
    }
    await changeVenue('mcdonalds')
    await reopen()
    await entry.waitFor()
    expect(await officeView.getAttribute('data-venue')).toBe('mcdonalds')
    await changeVenue('office')
    await expect.poll(() => text.inputValue()).toBe('@自己 个人任务')
    expect(await entry.inputValue()).toBe('全体协作草稿')
    await selectAgent('u1')
    expect(await text.inputValue()).toBe('小北的单聊草稿')
    await selectAgent('@broadcast')
    expect(await text.inputValue()).toBe('@自己 个人任务')
    await scene.locator('#view').press('m')
    await entry.waitFor()
    expect(await entry.inputValue()).toBe('全体协作草稿')
    await pane.getByRole('button', { name: '回到办公室' }).click()
    await expect.poll(() => text.inputValue()).toBe('@自己 个人任务')
    await page.click('#fold')
    await trigger.click()
    await choices.locator('[data-peer=u1]').filter({ hasText: '草稿' }).waitFor()
    await capture('local-picker')
    await search.press('ArrowDown')
    await search.press('Escape')
    expect(await page.locator('#odyssey-right-workspace-panel').isVisible()).toBe(false)
    expect(await text.inputValue()).toBe('@自己 个人任务')
    await text.press('Enter')
    await thread.getByText('委派给我的分身',{exact:true}).waitFor()
    expect(await thread.locator('#help').isChecked()).toBe(false)
    expect(await spoken()).toEqual([])
    await capture('private-assignment')
    await thread.locator('[data-act=confirm]').click()
    const reply = scene.locator('#quick-reply[data-kind=spoken]')
    await pane.getByText('已收到，请继续。', { exact: true }).waitFor()
    expect(await pane.locator('#room-feed .im-sender').allTextContents()).toEqual(['我私下委派','演练用户的数字分身自主回应'])
    expect(await page.locator('#odyssey-right-workspace-panel').isVisible()).toBe(true)
    expect(await text.inputValue()).toBe('')
    expect(f.delivered).toEqual([])
    expect(f.hosted.filter((item) => item.includes('个人任务'))).toHaveLength(1)
    expect(await spoken()).toEqual([])
    await capture('delegated')
    await entry.waitFor()
    expect(await entry.inputValue()).toBe('全体协作草稿')
    await selectAgent('@broadcast')
    await text.fill('大家早上好')
    await text.press('Enter')
    await thread.locator('[data-act=same][aria-pressed=true]').waitFor()
    expect(await thread.locator('ul li').count()).toBe(1)
    expect(await thread.locator('ul').innerText()).not.toContain('演练用户')
    expect(await spoken()).toEqual([])
    await capture('broadcast-preview')
    // A second submit should return to the open plan, even if the right
    // pane was collapsed. Editing must not inherit a stale "busy" error.
    expect(await send.getAttribute('aria-label')).toBe('回到右侧确认或修改')
    await page.click('#fold')
    expect(await page.locator('#odyssey-right-workspace-panel').isVisible()).toBe(false)
    await text.press('Enter')
    await thread.locator('[data-act=edit]').waitFor()
    await send.click()
    expect(await scene.locator('#quick-notice').isVisible()).toBe(false)
    expect(await thread.locator('ul li').count()).toBe(1)
    expect(f.delivered).toEqual([])
    expect(await spoken()).toEqual([])
    await thread.locator('[data-act=edit]').click()
    await expect.poll(() => send.getAttribute('aria-label')).toBe('以演练用户的数字分身的身份发言')
    expect(await text.inputValue()).toBe('大家早上好')
    expect(await scene.locator('#quick-notice').isVisible()).toBe(false)
    await send.click()
    await thread.locator('[data-act=confirm]').click()
    await expect.poll(async ()=>(await spoken())[0],{timeout:9500}).toBe('大家早上好')
    expect((await voices())[0]).toBe('Sandy')
    await pane.locator('#room-feed').getByText('大家早上好',{exact:true}).waitFor()
    expect(await text.inputValue()).toBe('')
    await capture('broadcast')
    await pane.locator('#room-feed').getByText(/会议反馈 u0/).waitFor()
    await expect.poll(spoken,{timeout:9500}).toEqual(['大家早上好','会议反馈 u0 · 第1条'])
    expect(await voices()).toEqual(['Sandy','Reed'])
    await reply.filter({hasText:'会议反馈 u0'}).waitFor()
    expect(await pane.locator('#room-feed [data-mine=true] .portrait').count()).toBe(1)
    expect(await entry.inputValue()).toBe('全体协作草稿')
    expect(f.delivered).toEqual(['大家早上好'])
    await capture('response')
    await selectAgent('u0')
    await text.fill('请给我一个建议')
    await page.click('#fold')
    await text.press('Enter')
    await thread.locator('[data-act=reply]').waitFor()
    await thread.getByText('请给我一个建议',{exact:true}).waitFor()
    await thread.getByText(/会议反馈 u0/).waitFor()
    await expect.poll(spoken,{timeout:9500}).toEqual(['大家早上好','会议反馈 u0 · 第1条','请给我一个建议','会议反馈 u0 · 第2条'])
    expect(await voices()).toEqual(['Sandy','Reed','Sandy','Reed'])
    await capture('direct')
    await thread.locator('[data-act=all]').click()
    await entry.waitFor()
    await selectAgent('@broadcast')
    expect(await entry.inputValue()).toBe('全体协作草稿')
    await text.fill('@翎')
    await scene.locator('#quick-mentions [data-id=u1]').click()
    expect(await text.inputValue()).toBe('@翎风的数字分身 ')
    await text.fill('')
    expect(await reply.count()).toBeLessThanOrEqual(1)
    await entry.fill('开会讨论，请整理一份演示议程')
    await arrow.click()
    await thread.locator('[data-act=confirm]').waitFor()
    expect(await thread.locator('textarea.brief').count()).toBe(3)
    expect(await thread.locator('textarea.brief:visible').count()).toBe(0)
    expect(
      await thread
        .getByText(/所属用户/)
        .last()
        .isVisible(),
    ).toBe(true)
    const stage = thread.locator('[data-act=meeting]')
    expect(await stage.getAttribute('aria-pressed')).toBe('true')
    expect(await thread.getByText('和大家说 · 3 位参会', { exact: true }).isVisible()).toBe(true)
    expect(await thread.locator('[data-act=pick],[data-candidate]').count()).toBe(0)
    expect(await thread.locator('textarea.brief').count()).toBe(3)
    expect(await thread.locator('ul').innerText()).not.toContain('演练用户')
    await thread.locator('[data-act=same]').click()
    await thread.locator('[data-act=same][aria-pressed=true]').waitFor()
    expect(await thread.getByText('和大家说 · 1 位回应', { exact: true }).isVisible()).toBe(true)
    expect(await thread.locator('textarea.brief').count()).toBe(0)
    await stage.click()
    await thread.locator('[data-act=meeting][aria-pressed=true]').waitFor()
    expect(f.delivered).toEqual(['大家早上好','请给我一个建议'])
    await capture('brief')
    await resizePanel(298, 620)
    await withinPane('#panel footer button,details.plan summary,.select-mode button')
    await capture('narrow-brief')
    await thread.locator('details.plan summary').click()
    await resizePanel(298, 360)
    await capture('short-plan')
    const briefs = thread.locator('details.plan ul')
    await expect.poll(() => briefs.evaluate((el: HTMLElement) => el.clientHeight)).toBeGreaterThanOrEqual(90)
    await withinPane('#panel footer button,details.plan summary,.select-mode button')
    await resizePanel(298, 620)
    const secondBrief = thread.locator('textarea.brief').nth(1)
    await secondBrief.fill('请确认议程的各段时间，核实参会人数，准备投屏与演示材料，最后汇总大家的提问。')
    const height = await secondBrief.evaluate((el: HTMLTextAreaElement) => ({
      visible: el.clientHeight,
      content: el.scrollHeight,
    }))
    expect(height.visible).toBeGreaterThan(60)
    expect(height.content).toBeLessThanOrEqual(height.visible + 1)
    await withinPane('#panel footer button')
    await resizePanel()
    await secondBrief.fill('演练需求与环节')
    expect(f.delivered).toHaveLength(2)
    await capture('preview')
    // Collect transitions in the pane itself. Polling a particular row
    // can miss short turns when a discussion switches to assignments.
    const feed = pane.locator('#room-feed')
    await feed.evaluate((el:HTMLElement) => {
      const highlighted = new Map<string,string>()
      const watch = new MutationObserver(() => {
        for (const row of el.querySelectorAll<HTMLElement>('[data-response][data-talking]'))
          highlighted.set(row.dataset.response!,row.querySelector('.words,details[data-item] > div')!.textContent!)
      })
      watch.observe(el,{subtree:true,attributes:true,attributeFilter:['data-talking']})
      ;(el as any).readTurns = () => [...highlighted.values()]
      ;(el as any).endWatch = () => watch.disconnect()
    })
    await thread.locator('[data-act=confirm]').click()
    await pane.getByText('本轮协作成果', { exact: true }).first().waitFor({ timeout: 30000 })
    expect(await text.getAttribute('placeholder')).toContain('和大家说')
    expect(await entry.getAttribute('placeholder')).toContain('继续讨论')
    expect(f.delivered).toHaveLength(8)
    const assignments = feed.locator('details.handoffs')
    await assignments.locator('[data-talking]').waitFor({state:'attached',timeout:16000})
    expect(await assignments.getAttribute('open')).toBeNull()
    await pane.locator('.speaker-link').click({timeout:6000})
    await assignments.locator('.speech details[open] > div').first().waitFor()
    expect(await assignments.locator('.speech details[open]').count()).toBe(1)
    await assignments.locator(':scope > summary').click()
    // Three discussion turns, then three distinct handoffs. They must
    // survive the transition from discussion to work without replay.
    await expect.poll(async ()=>(await spoken()).length,{timeout:22000}).toBe(11)
    const contributions = (await spoken()).slice(5)
    expect(new Set(contributions).size).toBe(6)
    expect((await voices()).slice(5)).toEqual(contributions.map(line =>
      line.includes('u0') ? 'Reed' : line.includes('u1') ? 'Shelley' : 'Eddy'))
    await expect.poll(() => feed.evaluate((el:HTMLElement) => (el as any).readTurns())).toEqual(contributions)
    await feed.evaluate((el:HTMLElement) => (el as any).endWatch())
    expect(await page.evaluate(()=>(window as any).overlap)).toBe(false)
    expect(f.delivered.join('')).toContain('演练需求与环节')
    await capture('report')
    expect(await pane.locator('#room-tabs').isVisible()).toBe(false)
    const handoffs = pane.locator('details.handoffs')
    await capture('group-chat')
    expect(await pane.locator('#room-feed .im-message[data-mine=true]').count()).toBe(1)
    expect(await pane.locator('#room-feed .im-message[data-mine=false]').count()).toBe(3)
    expect(await pane.locator('#room-feed').innerText()).not.toContain('个人任务')
    await pane.locator('[data-room=mention][data-id=u0]').click()
    expect(await entry.inputValue()).toContain('@小岚的数字分身')
    await pane.locator('[data-room=locate][data-id=u0]').click()
    await expect.poll(() => scene.locator('#who').innerText()).toBe('小岚的数字分身')
    expect(await entry.inputValue()).toContain('@小岚的数字分身')
    await pane.locator('[data-room=new]').click()
    await pane.locator('[data-room=back]').waitFor()
    expect(await entry.inputValue()).toBe('')
    await entry.fill('另一个话题')
    await pane.locator('[data-room=back]').click()
    await expect.poll(() => entry.inputValue()).toContain('@小岚的数字分身')
    await pane.locator('[data-room=new]').click()
    await expect.poll(() => entry.inputValue()).toBe('另一个话题')
    await entry.fill('')
    await pane.locator('[data-room=back]').click()
    await expect.poll(() => entry.inputValue()).toContain('@小岚的数字分身')
    expect(await handoffs.locator('.speech:visible').count()).toBe(0)
    await handoffs.locator(':scope > summary').click()
    expect(await handoffs.locator('.speech:visible').count()).toBe(3)
    await handoffs.locator(':scope > summary').click()
    await capture('stream')
    await pane.locator('#opinion').fill('调整到 20 分钟')
    expect(await text.inputValue()).toBe('')
    await page.click('#fold')
    expect(await scene.locator('#meeting,#panel,#room-feed,#speech-balloon').count()).toBe(0)
    await scene.locator('#view').press('m')
    await pane.locator('#opinion').waitFor()
    expect(await pane.locator('#opinion').inputValue()).toBe('调整到 20 分钟')
    await pane.locator('#adjust').click()
    await pane.locator('#assignments textarea').nth(1).fill('只负责收尾')
    expect(await pane.locator('#room-feed').isVisible()).toBe(true)
    await pane.getByText('发送后生效', {exact: true}).waitFor()
    await capture('assign')
    await changeVenue('mcdonalds')
    await pane.getByRole('button', { name: '回到门店' }).waitFor()
    expect(await entry.inputValue()).toBe('调整到 20 分钟')
    expect(await pane.locator('#assignments textarea').nth(1).inputValue()).toBe('只负责收尾')
    await capture('restaurant-discussion')
    await resizePanel(298, 580)
    await page.evaluate(() => {
      document.documentElement.dataset.odysseyTheme = 'light'
    })
    await theme('light')
    expect(await entry.inputValue()).toBe('调整到 20 分钟')
    expect(await pane.locator('#assignments textarea').nth(1).inputValue()).toBe('只负责收尾')
    await withinPane('#meeting header button,#speak,#adjust,#opinion,#audience')
    await capture('narrow-assign')
    await resizePanel()
    await page.evaluate(() => {
      delete document.documentElement.dataset.odysseyTheme
    })
    await theme('dark')
    await pane.locator('#speak').click()
    await pane.locator('.amendment').getByText('只负责收尾').first().waitFor()
    await expect.poll(() => f.delivered.length, { timeout: 22000 }).toBe(14)
    await pane.getByText('本轮协作成果', { exact: true }).last().waitFor({ timeout: 22000 })
    const firstRound = pane.locator('.older details[data-item^="past-"]').first()
    const oldLabel = firstRound.locator('summary').first()
    expect(await oldLabel.innerText()).toBe('第 1 轮记录')
    expect(await firstRound.getAttribute('open')).toBeNull()
    expect(await pane.locator('.amendment .im-sender').last().innerText()).toContain('第 2 轮 · 调整分工')
    await oldLabel.click()
    expect(await firstRound.innerText()).toContain('协作成果')
    await oldLabel.click()
    expect(f.delivered.slice(8).every((q) => q.includes('调整到 20 分钟'))).toBe(true)
    expect(await scene.locator('body').innerText()).not.toMatch(/只负责收尾|协作成果|会议反馈/)
    await capture('changes')
    await changeVenue('office')
    await feed.evaluate((el: HTMLElement) => (el.scrollTop = 0))
    const latest = pane.locator('button.latest')
    await latest.waitFor()
    await resizePanel(298, 580)
    const status = await pane.locator('#room-state').boundingBox()
    const jump = await latest.boundingBox()
    expect(status.x + status.width).toBeLessThanOrEqual(jump.x)
    await latest.click()
    await resizePanel()
    await expect
      .poll(() => feed.evaluate((el: HTMLElement) => el.scrollHeight - el.clientHeight - el.scrollTop))
      .toBeLessThan(2)
    await pane.locator('[data-room=team]').click()
    await thread.locator('[data-meeting]').filter({hasText:'演示议程'}).waitFor()
    expect(await pane.locator('#direct').isVisible()).toBe(false)
    await capture('task-history')
    await thread.locator('[data-meeting]').filter({hasText:'演示议程'}).click()
    await pane.locator('.amendment').first().waitFor()
    expect(await pane.locator('#opinion').inputValue()).toBe('')
    expect(f.delivered).toHaveLength(14)
    await entry.fill('这段建议还没有提交')
    await pane.locator('#adjust').click()
    await pane.locator('#assignments textarea').last().fill('调整还没有提交')
    await expect.poll(() => pane.locator('#adjust').textContent()).toContain('· 1')
    await page.evaluate(() => {
      const p = document.querySelector('[data-research-conversation-panel]')!
      const clone = p.cloneNode(true) as HTMLElement
      clone.querySelector('iframe')?.remove()
      p.replaceWith(clone)
    })
    await pane.locator('.amendment').first().waitFor()
    await theme('dark')
    await expect.poll(() => entry.inputValue()).toBe('这段建议还没有提交')
    expect(await pane.locator('#adjust').textContent()).toContain('· 1')
    await page.evaluate(() => (window as any).backHome())
    await page.locator('#original').waitFor()
    expect(await page.locator('#original').inputValue()).toBe('原来的草稿')
    expect(await page.locator('iframe[data-digital-office]').count()).toBe(0)
    expect(await settings.count()).toBe(0)
    await page.evaluate(() => (window as any).openOffice())
    await enterScene()
    await pane.locator('.amendment').first().waitFor()
    expect(await text.inputValue()).toBe('')
    expect(await entry.inputValue()).toBe('这段建议还没有提交')
    await pane.locator('#adjust').click()
    expect(await pane.locator('#assignments textarea').last().inputValue()).toBe('调整还没有提交')
    await pane.locator('#adjust').click()
    await selectAgent('@broadcast')
    expect(await text.inputValue()).toBe('')
    expect(await firstRow.getAttribute('aria-current')).toBe('true')
    await secondRow.click()
    await expect.poll(session).toBe(secondSession)
    await expect.poll(() => entry.inputValue()).toBe(otherTopic)
    expect(await participants.count()).toBe(0)
    expect(await pane.locator('.amendment').count()).toBe(0)
    expect(await scene.locator('#quick-reply').isVisible()).toBe(false)
    await firstRow.click()
    await expect.poll(() => entry.inputValue()).toBe('这段建议还没有提交')
    await pane.locator('#adjust').click()
    expect(await pane.locator('#assignments textarea').last().inputValue()).toBe('调整还没有提交')
    await pane.locator('#adjust').click()
    await text.fill('需要清除的单聊草稿')
    await scene.locator('#view').press('m')
    await entry.waitFor()
    await pane.getByRole('button', { name: '回到办公室' }).click()
    await pane.locator('[data-room=new]').click()
    await pane.locator('[data-room=back]').waitFor()
    await entry.fill('需要清除的全体草稿')
    f.switch()
    await reopen()
    await entry.waitFor()
    expect(await text.inputValue()).toBe('')
    expect(await entry.inputValue()).toBe('')
    await selectAgent('@broadcast')
    expect(await text.inputValue()).toBe('')
    expect(f.delivered).toHaveLength(14)

    // Real IPC timing: a straggler can be left out without losing their later
    // speech, and a late handoff must never trigger an extra paid call.
    f.holdReplies()
    await entry.waitFor()
    await entry.fill('开会讨论，给新同事准备一份入职分享议程')
    await pane.locator('#speak').click()
    await thread.locator('[data-act=confirm]').click()
    await pane.locator('#room-state').filter({ hasText: '已发言 2 / 3' }).waitFor()
    const leaveRoom = pane.getByRole('button', { name: '回到办公室' })
    if (await leaveRoom.isVisible()) await leaveRoom.click()
    // Other tabs still need a way back to the live meeting. The resident
    // conversation must not duplicate the status pin over the meeting table.
    const pin = scene.locator('#meeting-pin')
    await page.click('#other')
    await pin.waitFor()
    await page.click('#tab')
    await pin.waitFor({ state: 'hidden' })
    const advance = pane.locator('#room-feed [data-room=advance]')
    expect(await advance.count()).toBe(0)
    await advance.filter({ hasText: '已发言的 2 位' }).waitFor({timeout:24000})
    await pane.locator('.awaiting summary').click()
    await capture('waiting')
    await advance.click()
    await expect.poll(() => f.delivered.length).toBe(19)
    await advance.filter({ hasText: '先汇总 1 份' }).waitFor({timeout:24000})
    await advance.click()
    const report = pane.locator('#room-feed .report')
    await report.filter({hasText:'阶段成果'}).waitFor()
    expect(await report.innerText()).toContain('1 / 3')
    const calls = f.hosted.length
    await capture('partial')
    f.releaseReplies()
    const update = pane.locator('#room-feed [data-room=summarize]')
    await update.waitFor()
    expect(await pane.locator('#room-feed').innerText()).toContain('补充发言')
    expect(f.hosted.length).toBe(calls)
    await capture('late')
    await update.click()
    await report.filter({hasText:'2 / 3'}).waitFor()
    expect(f.hosted.length).toBe(calls+1)
    expect(f.delivered).toHaveLength(19)
    expect(await scene.locator('body').innerText()).not.toMatch(/迟到|阶段成果|会议反馈/)
    await capture('updated')

    // A revised request must not stay stuck on a peer's previous round.
    // A stop from the conversation pane cannot roll back delivered messages.
    f.holdReplies()
    await entry.fill('改到周三，只保留核心议程')
    await pane.locator('#speak').click()
    const current = pane.locator('#room-state')
    await current.filter({ hasText: '第 2 轮 · 已发言 2 / 3' }).waitFor()
    await entry.fill('再加一个练习环节')
    await pane.locator('#speak').click()
    await current.filter({ hasText: '第 3 轮 · 已发言 2 / 3' }).waitFor()
    await pane.locator('.awaiting summary').click()
    await pane.locator('.awaiting .note').filter({ hasText: '上轮待回复' }).waitFor()
    expect(f.delivered).toHaveLength(24)
    expect(await advance.count()).toBe(0)
    await advance.filter({ hasText: '已发言的 2 位' }).waitFor({ timeout: 24000 })
    await capture('prior-wait')
    await advance.click()
    await current.filter({ hasText: '第 3 轮 · 已交付 1 / 3' }).waitFor()
    await pane.locator('.awaiting:not([open]) summary').click()
    const stop = pane.locator('.awaiting [data-room=stop]')
    await stop.click()
    await current.filter({ hasText: '已停止' }).waitFor()
    expect(f.delivered).toHaveLength(26)
    const afterStop = f.hosted.length
    f.releaseReplies()
    await pane.locator('.older').filter({ hasText: /会议反馈 u1 · 第2[012]条/ }).waitFor({ timeout: 18000 })
    expect(f.delivered).toHaveLength(26)
    expect(f.hosted).toHaveLength(afterStop)
    expect(await report.count()).toBe(0)
    expect(await advance.count()).toBe(0)
    expect(await stop.count()).toBe(0)
    await capture('stopped')

    // A meeting that had zero useful replies must expose the actual reason,
    // not a wall of empty handoffs. Retry is a draft, never a blind resend.
    const originalPost = f.account.messagingRequest
    const originalModel = f.account.officeHostedRequest
    const fail = () => Response.json({error:{code:'QUOTA'}}, {status:402})
    f.account.messagingRequest = async (path, init) => path === '/messages' ? fail() : originalPost(path, init)
    f.account.officeHostedRequest = async (...args) => args[0] === 'catalog' ? originalModel(...args) : fail()
    await pane.locator('[data-room=new]').click()
    await entry.fill('开会讨论下周例会安排')
    await pane.locator('#speak').click()
    await thread.locator('[data-act=confirm]').click()
    const issues = pane.locator('.delivery-issues')
    await issues.filter({hasText:'模型额度暂不可用'}).waitFor()
    expect(await handoffs.count()).toBe(0)
    expect(await report.count()).toBe(0)
    await issues.locator('summary').click()
    await issues.getByText(/翎风的数字分身/).waitFor()
    await capture('discussion-issue')
    const retryDraft = issues.locator('[data-room=retryDraft]')
    const writes = f.routes.filter(path => path === '/messages').length
    await retryDraft.click()
    expect(await entry.inputValue()).toContain('按原任务')
    expect(await entry.evaluate(focused)).toBe(true)
    await entry.fill('下周一的例会暂缓，待确认时间。')
    await retryDraft.click()
    expect(await entry.inputValue()).toBe('下周一的例会暂缓，待确认时间。')
    expect(f.routes.filter(path => path === '/messages')).toHaveLength(writes)
    expect(f.delivered).toHaveLength(26)

    // Cross-mode task history stays a list, including after an unsuccessful
    // meeting. Opening a direct assignment must not stage another meeting.
    f.account.messagingRequest = originalPost
    f.account.officeHostedRequest = originalModel
    await entry.fill('')
    for (const [mode, prompt] of [['split', '分别核对工作清单'], ['same', '@小岚 @翎风 @小晴 分享适合安排在周几？']]) {
      await pane.locator('[data-room=new]').click()
      await entry.fill(prompt)
      await pane.locator('#speak').click()
      await thread.locator('[data-act=' + mode + ']').click()
      await thread.locator('[data-act=' + mode + '][aria-pressed=true]').waitFor()
      await thread.locator('[data-act=confirm]').click()
      await feed.getByText(prompt, { exact: true }).waitFor()
      // A recipient checklist and a reply refer to the same task part.
      // The speaking marker must be on the bubble, even with the list shut.
      await feed.locator('.im-message[data-talking] .words').first().waitFor({timeout:22000})
      if (mode === 'same') {
        const summarize = feed.getByRole('button',{name:'汇总回复',exact:true})
        await summarize.waitFor({timeout:24000})
        expect(await report.count()).toBe(0)
        expect(await entry.isVisible()).toBe(true)
        await summarize.click()
      }
      await report.waitFor({timeout: 24000})
      expect(await feed.locator('details.handoffs [data-response]').count()).toBe(0)
      expect(await feed.locator('.im-message[data-response]').count()).toBe(3)
      expect(await feed.locator('.im-message[data-mine=false]').count()).toBe(3)
      expect(await feed.locator('.im-message[data-mine=true]').count()).toBe(1)
      expect(await feed.innerText()).not.toContain('下周例会安排')
    }
    await pane.locator('[data-room=team]').click()
    const tasks = thread.locator('.task-row')
    await tasks.nth(3).waitFor()
    expect(await tasks.count()).toBe(4)
    await capture('task-modes')
    await tasks.nth(1).click()
    await feed.getByText('分别核对工作清单', { exact: true }).waitFor()
    expect(await feed.innerText()).not.toContain('分享适合')
    expect(await pane.locator('[data-room=focus]').isVisible()).toBe(false)
    await capture('direct-work')
    const forward = feed.locator('[data-room=forward]').first()
    await trigger.click()
    await choices.locator('[data-peer=u0]').click()
    await text.fill('选复核人不能覆盖这条草稿')
    await forward.click()
    await thread.locator('#search').waitFor()
    expect(await feed.isVisible()).toBe(true)
    expect(await thread.locator('[data-peer=u0]').isDisabled()).toBe(true)
    await thread.locator('#search').press('Escape')
    await thread.waitFor({state:'hidden'})
    expect(await text.inputValue()).toBe('选复核人不能覆盖这条草稿')
    await forward.click()
    await thread.locator('#search').fill('翎风')
    await thread.locator('#search').press('Enter')
    await thread.waitFor({state:'hidden'})
    await expect.poll(() => text.inputValue()).toContain('请独立复核')
    expect(await feed.isVisible()).toBe(true)
    expect(f.delivered).toHaveLength(32)
    await feed.locator('[data-room=review]').click()
    await entry.waitFor()
    expect(await entry.inputValue()).toContain('本轮协作成果')
    expect(f.delivered).toHaveLength(32)
    const reviewDraft = await entry.inputValue()
    await selectAgent('@broadcast')
    await text.fill('@翎')
    await scene.locator('#quick-mentions [data-id=u1]').click()
    await text.pressSequentially('请独立检查归档时间')
    const directed = await text.inputValue()
    await text.press('Enter')
    await thread.getByText('指定回应 · 1 位',{exact:true}).waitFor()
    expect(await thread.locator('ul').innerText()).toContain('翎风')
    await thread.locator('[data-act=confirm]').click()
    await expect.poll(() => f.delivered.at(-1)).toBe('请独立检查归档时间')
    await expect.poll(async () => (await spoken()).includes('翎风，请独立检查归档时间'),{timeout:16000}).toBe(true)
    await pane.locator('#room-feed').getByText(directed,{exact:true}).waitFor()
    await pane.locator('#room-feed').getByText(/会议反馈 u1/).last().waitFor()
    expect(f.delivered).toHaveLength(33)
    await expect.poll(async ()=>(await spoken()).at(-1),{timeout:9500}).toBe('会议反馈 u1 · 第33条')
    expect((await voices()).at(-1)).toBe('Shelley')
    expect(await page.evaluate(()=>(window as any).overlap)).toBe(false)
    expect(await entry.inputValue()).toBe(reviewDraft)
    await capture('peer-mention')
    const addressed='@翎风的数字分身 @小岚的数字分身 请各自说一句话。'
    const beforeGroup = (await spoken()).length
    const reports = f.hosted.length
    await text.fill(addressed)
    await text.press('Enter')
    await thread.getByText('指定回应 · 2 位',{exact:true}).waitFor()
    expect(await thread.locator('#auto').isChecked()).toBe(false)
    await thread.locator('[data-act=confirm]').click()
    await pane.locator('#room-feed').getByText(addressed,{exact:true}).waitFor()
    await expect.poll(() => f.delivered.length,{timeout:65000}).toBe(35)
    expect(f.delivered.slice(-2)).toEqual(['请各自说一句话。','请各自说一句话。'])
    await pane.getByRole('button',{name:'汇总回复',exact:true}).waitFor()
    await expect.poll(async ()=>(await spoken()).length,{timeout:16000}).toBe(beforeGroup+3)
    expect((await spoken())[beforeGroup]).toBe('翎风、小岚，请各自说一句话。')
    expect(f.hosted).toHaveLength(reports)
    expect(await page.evaluate(()=>(window as any).overlap)).toBe(false)
    expect(await entry.isVisible()).toBe(true)
    expect(await entry.inputValue()).toBe(reviewDraft)
    await expect.poll(() => feed.evaluate((el:HTMLElement)=>el.scrollHeight-el.clientHeight-el.scrollTop)).toBeLessThan(35)
    expect(await latest.isVisible()).toBe(false)
    await capture('two-peer-chat')
    await feed.evaluate((el:HTMLElement)=>{el.scrollTop=0})
    await latest.waitFor()
    await resizePanel(330,690)
    expect(await feed.evaluate((el:HTMLElement)=>el.scrollTop)).toBeLessThan(35)
    await latest.click()
    await expect.poll(() => feed.evaluate((el:HTMLElement)=>el.scrollHeight-el.clientHeight-el.scrollTop)).toBeLessThan(35)
    expect(errors).toEqual([])
  } catch (e) {
    await capture('error')
    console.error(errors, f.routes.slice(0, 10), f.delivered.length)
    throw e
  } finally {
    f.service.dispose()
    await browser.close()
  }
}, 330000)
