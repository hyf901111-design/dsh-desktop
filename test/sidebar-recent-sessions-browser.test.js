import { afterAll, beforeAll, expect, it } from 'vitest'
import { build } from 'esbuild'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ResearchCanvasStorage } from '../src/main/state/research-canvas-storage'
import { patchResearchBoardSidebar, patchResearchBoardWorkspace } from '../scripts/lib/patch-research-board-client.mjs'

let browser, bundle, style, native
beforeAll(async () => {
  const pw = await import(process.env.SHERLOCK_TEST_PLAYWRIGHT || '/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js')
  browser = await pw.chromium.launch({ headless: true, executablePath: process.env.SHERLOCK_TEST_CHROMIUM ||
    '/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' })
  const vendor = name => readFile('node_modules/@deepseek-ai/' + name + '/lib/client.js', 'utf8')
  const sidebar = patchResearchBoardSidebar(await vendor('dsh-client-ui-sidebar'))
  const workspace = patchResearchBoardWorkspace(await vendor('dsh-client-ui-workspace'))
  expect(patchResearchBoardSidebar(sidebar)).toBe(sidebar)
  expect(patchResearchBoardWorkspace(workspace)).toBe(workspace)
  native = [(await vendor('dsh-client-runtime')).replace('exports.apply = apply;', 'exports.SessionManager = SessionManager; exports.SessionRuntime = SessionRuntime; exports.apply = apply;'),
    workspace.replace('exports.apply = apply;', 'exports.Browser = WorkspaceBrowser; exports.zh = zh; exports.apply = apply;'),
    sidebar.replace('exports.apply = apply;', 'exports.Root = SidebarRoot; exports.zh = zh; exports.apply = apply;')]
  style = (await Promise.all(['figma-final-shell.css', 'figma-refinements.css', 'figma-b-icons.css'].map(f => readFile('src/preload/' + f, 'utf8')))).join('\n')
  // The packed frontend stylesheet positions the real Menu root. The SSR
  // primitives entry in this fixture omits that class's bundled CSS.
  style += '\n [data-sidebar-recent-row] span:has(> [data-recent-more]){position:relative;display:inline-flex}'
  bundle = (await build({ entryPoints: ['test/fixtures/sidebar-recent-sessions-browser.tsx'], bundle: true, platform: 'browser',
    format: 'iife', write: false, loader: { '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' } })).outputFiles[0].text
})
afterAll(() => browser?.close())

it('shows digital office sessions in the native sidebar, recents and search only for this sign-in', async () => {
  const page = await browser.newPage(), errors = []
  page.setDefaultTimeout(4000)
  page.on('pageerror', e => errors.push(e.message))
  await page.route('https://recent.test/**', route => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><meta charset=utf-8><div id="root"></div>' }))
  await page.addInitScript(sources => { window.native = sources }, native)
  const publish = rows => page.evaluate(data => {
    window.dshDesktop = { ...window.dshDesktop, appFactoryOfficeSessions: () => JSON.stringify(data) }
    document.dispatchEvent(new Event('sherlock:digital-office-sessions'))
  }, rows)
  const draft = { id: 'draft', title: '数字易方达 2', status: '草稿', updatedAt: 400 }
  const sent = { id: 'blank', title: '周会纪要', updatedAt: 500 }
  try {
    await page.goto('https://recent.test/?workspace-actions')
    await page.addScriptTag({ content: bundle })
    await page.addStyleTag({ content: style })
    const toggle = page.getByRole('button', { name: '最近使用的会话', exact: true })
    await toggle.waitFor()
    const directory = page.getByText('周会纪要', { exact: true })
    expect(await directory.count()).toBe(0)
    await publish([sent, draft, { ...sent, id: 'hidden' }, { ...sent, id: 'removed' }, { ...sent, id: 'sub' }])
    await directory.waitFor()
    await page.getByText('数字易方达 2 · 草稿', { exact: true }).waitFor()
    await toggle.click()
    const recent = page.getByRole('navigation', { name: '最近使用的会话' })
    const active = recent.locator('[data-recent-key="session:blank"]')
    await active.waitFor()
    await expect.poll(() => recent.locator('button > span[data-ui-preserve]').allTextContents())
      .toEqual(['周会纪要', '数字易方达 2 · 草稿', '简报', '同名', '同名', '个人看板', '图像画布'])
    await active.click()
    await expect.poll(() => page.locator('main').textContent()).toBe('blank')
    await page.getByRole('button', { name: '搜索会话' }).click()
    const search = page.locator('.srb-session-search')
    await search.getByRole('searchbox').fill('数字易方达')
    await search.locator('.srb-session-search-results button').click()
    await expect.poll(() => page.locator('main').textContent()).toBe('draft')
    await publish([])
    await active.waitFor({state:'detached'})
    expect(await recent.getByText(/数字易方达|周会纪要/).count()).toBe(0)
    expect(errors).toEqual([])
  } finally { await page.close() }
}, 20000)

it('persists a flat recent list across folders, restores app history, and leaves the directory order intact', async () => {
  const page = await browser.newPage(), errors = []
  page.setDefaultTimeout(1500)
  page.on('pageerror', e => errors.push(e.message))
  await page.route('https://recent.test/**', route => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><meta charset=utf-8><style>html,body,#root{height:100%;margin:0;font:14px system-ui}</style><div id="root"></div>' }))
  await page.addInitScript(sources => { window.native = sources }, native)
  async function load() {
    await page.goto('https://recent.test'); await page.addScriptTag({ content: bundle }); await page.addStyleTag({ content: style })
  }
  try {
    await load()
    const toggle = page.getByRole('button', { name: '最近使用的会话', exact: true })
    const recent = page.getByRole('navigation', { name: '最近使用的会话' })
    const titles = () => recent.locator('button > span[data-ui-preserve]').allTextContents()
    const keys = () => recent.locator('[data-recent-key]').evaluateAll(rows => rows.map(row => row.dataset.recentKey))
    const row = id => recent.locator('[data-recent-key="session:' + id + '"]')
    const directories = page.getByRole('button', { name: '测试目录' })
    await expect.poll(async () => errors.length ? errors.join(' | ') : await directories.count()).toBe(1)
    await directories.waitFor()
    expect(await toggle.getAttribute('aria-pressed')).toBe('false')
    const modeBox = await toggle.boundingBox(), searchBox = await page.getByRole('button', { name: '搜索会话' }).boundingBox()
    expect(modeBox.x + modeBox.width).toBeLessThanOrEqual(searchBox.x)
    await toggle.focus(); await page.keyboard.press('Enter')
    await recent.waitFor()
    expect(await directories.count()).toBe(0)
    expect(await titles()).toEqual(['简报', '同名', '同名', '个人看板', '图像画布'])
    expect(await row('review').innerText()).toContain('工作区二')
    expect(await row('product').innerText()).toContain('工作区一')
    expect(await row('product').getByRole('img', { name: '等待审批' }).isVisible()).toBe(true)
    await row('review').click()
    expect(await page.locator('main').textContent()).toBe('review')
    expect(await row('review').getAttribute('aria-current')).toBe('true')
    const initial = ['session:newest', 'session:product', 'session:review', 'favorite:f', 'session:image']
    expect(await keys()).toEqual(initial)
    await row('review').click()
    expect(await keys()).toEqual(initial)
    await row('product').click()
    expect(await page.locator('main').textContent()).toBe('product')
    await row('image').click()
    await expect.poll(() => page.locator('main').textContent()).toBe('图像应用 image')
    await recent.getByRole('button', { name: '个人看板' }).click()
    expect(await page.locator('main').textContent()).toBe('研究画板 pin')
    expect(await keys()).toEqual(initial)
    await page.getByRole('button', { name: '搜索会话' }).click()
    const search = page.locator('.srb-session-search')
    await search.getByRole('searchbox').fill('图像画布')
    await search.locator('.srb-session-search-results button').click()
    await expect.poll(() => page.locator('main').textContent()).toBe('图像应用 image')
    expect(await keys()).toEqual(initial)
    await page.evaluate(() => window.fixture.frame({type:'session/subscribed',sessionId:'review',lastSeq:4}))
    expect(await keys()).toEqual(initial)
    await page.evaluate(() => window.fixture.frame({type:'session/event',sessionId:'review',event:{type:'user/message',time:150,data:{source:{kind:'user'}}}}))
    await expect.poll(keys).toEqual(['session:review', 'session:newest', 'session:product', 'favorite:f', 'session:image'])
    await page.evaluate(() => window.fixture.remove('newest'))
    await expect.poll(titles).not.toContain('简报')
    expect(await page.evaluate(() => localStorage.getItem('sherlock.sidebar.activity.v2'))).toBeNull()
    await page.getByRole('button', { name: '收起侧边栏' }).click()
    await page.waitForSelector('[data-dsh-sidebar-wide=false]')
    expect(await toggle.count()).toBe(0)
    expect(await recent.count()).toBe(0)
    await page.getByRole('button', { name: '打开侧边栏' }).click()
    await recent.waitFor()
    await load()
    await recent.waitFor()
    expect(await keys()).toEqual(initial)
    // The glyph shows the current order. Changing it must not leave the hover fill behind.
    await page.addStyleTag({content:':root { --dsw-alias-interactive-bg-hover: rgb(40, 46, 52) }'})
    const icon = () => toggle.evaluate(node => getComputedStyle(node, '::before').maskImage)
    const background = () => toggle.evaluate(node => getComputedStyle(node).backgroundColor)
    await page.mouse.move(900, 500)
    expect(await icon()).toContain('odyssey-b-scheduled-18.svg')
    const idle = await background()
    await toggle.hover()
    await expect.poll(background).not.toBe(idle)
    await toggle.click()
    await directories.waitFor()
    await page.mouse.move(900, 500)
    expect(await icon()).toContain('odyssey-board-folder-closed-18.svg')
    await expect.poll(background).toBe(idle)
    await directories.click()
    await toggle.click()
    expect(await keys()).toEqual(initial)
    expect(errors).toEqual([])
  } catch (error) { if (errors.length) throw new Error(errors.join(" | "), { cause: error }); throw error } finally { await page.close() }
}, 15000)

it('lets explicit recent chats and boards leave the active image tab while resident image tab selection stays native', async () => {
  const page = await browser.newPage(), errors = []
  page.setDefaultTimeout(3000)
  page.on('pageerror',error=>errors.push(error.message))
  await page.route('https://recent.test/**',route=>{
    if(new URL(route.request().url()).pathname==='/sherlock/image-factory/history-mode')
      return route.fulfill({json:{mode:'image'}})
    return route.fulfill({contentType:'text/html',body:'<!doctype html><div id="root"></div>'})
  })
  await page.addInitScript(sources=>{window.native=sources},native)
  try {
    await page.goto('https://recent.test/?resident-image&shared-board=first')
    await page.addScriptTag({content:bundle})
    await page.getByRole('button',{name:'最近使用的会话',exact:true}).click()
    const click = key => page.locator('[data-recent-key="'+key+'"]').click()
    const state = () => page.evaluate(()=>window.fixture.navigation())
    const image = async () => {
      await click('session:image')
      await expect.poll(state).toMatchObject({current:'image',surface:'image-factory'})
    }
    await image()
    // A stale row whose owner has just lost access must leave the active canvas in place.
    await page.evaluate(()=>window.fixture.deny('product'))
    const previousCompletion = (await state()).completed
    await click('session:product')
    await expect.poll(state).toMatchObject({current:'image',surface:'image-factory',denied:['访问已撤销'],completed:previousCompletion})
    // A pending native spreadsheet flush must complete before releasing the canvas.
    await page.evaluate(()=>{
      document.body.dataset.eworkSpreadsheetSession='saved-source'
      window.dshDesktop = {spreadsheetFlush:()=>new Promise(resolve=>{window.finishSheetFlush=resolve})}
    })
    await click('session:review')
    await page.waitForFunction(()=>typeof window.finishSheetFlush==='function')
    expect(await state()).toMatchObject({current:'image',surface:'image-factory',completed:previousCompletion})
    await page.evaluate(()=>{delete document.body.dataset.eworkSpreadsheetSession;window.finishSheetFlush()})
    await expect.poll(state).toMatchObject({current:'review',surface:null})
    await image()
    // Implicit catalog changes on the resident canvas must still preserve its tab.
    await page.evaluate(()=>window.fixture.open('review'))
    expect(await state()).toMatchObject({current:'image',surface:'image-factory'})
    for(const [key,id,done] of [['session:review','review','review'],['favorite:f','pin',null],['board:remote','new-binding',null]]) {
      await image()
      const before = await state()
      await click(key)
      await expect.poll(state).toMatchObject({current:id,surface:null})
      const after = await state()
      expect(after.opens.slice(before.opens.length)).toEqual([id])
      expect(after.completed.slice(before.completed.length)).toEqual([done])
    }
    // Known image tabs and a previously opened shared board can both be revisited.
    await image()
    await click('session:image-two')
    await expect.poll(state).toMatchObject({current:'image-two',surface:'image-factory'})
    await click('board:remote')
    await expect.poll(state).toMatchObject({current:'new-binding',surface:null})
    expect(errors).toEqual([])
  } finally {await page.close()}
},15000)

it.each(['first', 'rebind'])('keeps remote board order on %s binding and promotes its next human prompt', async mode => {
  const page = await browser.newPage()
  try {
    await page.route('https://recent.test/**', route => route.fulfill({contentType:'text/html', body:'<!doctype html><div id="root"></div>'}))
    await page.addInitScript(sources => { window.native = sources }, native)
    await page.goto('https://recent.test/?shared-board=' + mode)
    await page.addScriptTag({content:bundle})
    await page.getByRole('button', {name:'最近使用的会话', exact:true}).click()
    const recent = page.locator('[data-sidebar-recent-list]'), board = recent.locator('[data-recent-key="board:remote"]')
    const keys = () => recent.locator('[data-recent-key]').evaluateAll(rows => rows.map(row => row.dataset.recentKey))
    const initial = ['session:newest', 'session:product', 'session:review', 'board:remote', 'favorite:f', 'session:image']
    await expect.poll(keys).toEqual(initial)
    await board.click()
    await expect.poll(() => page.locator('main').textContent()).toBe('研究画板 new-binding')
    expect(await board.getAttribute('aria-current')).toBe('true')
    expect(await keys()).toEqual(initial)
    await board.click()
    expect(await keys()).toEqual(initial)
    await page.evaluate(() => {
      const sessionId = 'new-binding'
      window.fixture.frame({type:'session/event', sessionId, event:{type:'user/message',time:950,data:{source:{kind:'user'}}}})
      window.fixture.frame({type:'session/projection', sessionId, seq:2, key:'sessionListMetadata', value:{blank:false,lastPromptAt:950}})
    })
    await expect.poll(keys).toEqual(['board:remote', ...initial.filter(key => key !== 'board:remote')])
  } finally { await page.close() }
})

it('shows the same saved drafts in Manage and Create, with no unrelated session or duplicate project', async () => {
  const page = await browser.newPage(), errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(2500)
  await page.route('https://projects.test/**', route => route.fulfill({contentType:'text/html',
    body:'<!doctype html><meta charset=utf-8><div id="root"></div>'}))
  await page.addInitScript(sources => { window.native = sources }, native)
  const select = app => page.evaluate(value => {
    if (value) document.documentElement.dataset.sidebarFilter = value
    else delete document.documentElement.dataset.sidebarFilter
    document.dispatchEvent(new Event('sherlock:sidebar-filter'))
  }, app)
  try {
    await page.goto('https://projects.test/?workspace-actions&app-directory')
    await page.addScriptTag({content:bundle})
    await page.addStyleTag({content:style})
    const toggle = page.locator('[data-sidebar-session-view]')
    await toggle.waitFor()
    await page.evaluate(() => {
      window.entries = [
        {id:'first', name:'同名项目', updatedAt:1731067200000, draftSessionIds:['deleted','review','product']},
        {id:'second', name:'同名项目', updatedAt:1701040200000, draftSessionIds:['product']},
        {id:'new', name:'未绑定草稿', updatedAt:1701020200000}
      ]
      window.dshDesktop = {...window.dshDesktop,
        appFactorySidebarProjects:async()=>window.entries,
        appFactoryOpenSidebarProject:async id=>{
          document.body.dataset.appFactoryProject=id
          document.dispatchEvent(new Event('sherlock:app-factory-projects-change'))
        }}
    })
    const rail = page.getByRole('navigation',{name:'最近项目'})
    const keys = () => rail.locator('[data-recent-key]').evaluateAll(nodes=>nodes.map(n=>n.dataset.recentKey))
    await select('manage-apps')
    await expect.poll(keys).toEqual(['workspace:one','second','workspace:two','first','ungrouped','new'])
    expect(await page.locator('[data-srb-workspace-list]').isVisible()).toBe(false)
    expect(await rail.locator('[aria-current]').count()).toBe(0)
    await rail.locator('[data-project-folder]').first().click()
    expect(await rail.locator('[data-recent-key=second]').count()).toBe(0)
    await toggle.click()
    await expect.poll(keys).toEqual(['first','second','new'])
    expect(new Set(await rail.locator('small').allTextContents()).size).toBe(2)
    await select('app-factory')
    await expect.poll(keys).toEqual(['first','second','new'])
    await rail.locator('[data-recent-key=second]').click()
    await expect.poll(()=>rail.locator('[aria-current=true]').getAttribute('data-recent-key')).toBe('second')
    await page.evaluate(() => {
      window.entries = [{...window.entries[1], name:'已改名'}]
      document.dispatchEvent(new Event('sherlock:app-factory-projects-change'))
    })
    await rail.getByText('已改名').waitFor()
    expect(await keys()).toEqual(['second'])
    await page.evaluate(() => {
      window.entries = []
      document.dispatchEvent(new Event('sherlock:app-factory-projects-change'))
    })
    await rail.getByText('还没有项目。').waitFor()
    await select('')
    await page.getByRole('navigation',{name:'最近使用的会话'}).waitFor()
    expect(await rail.count()).toBe(0)
    expect(errors).toEqual([])
  } finally { await page.close() }
})

it('shares the sidebar order across Home, Chat, apps and collapsed previews while filtering each list', async () => {
  const page = await browser.newPage(), errors = []
  page.setDefaultTimeout(2200)
  page.on('pageerror', e => errors.push(e.message))
  await page.route('https://directory.test/**', route => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><meta charset=utf-8><style>html,body,#root{height:100%;margin:0;font:14px system-ui}</style><div id="root"></div>' }))
  await page.addInitScript(sources => { window.native = sources }, native)
  const load = async () => {
    await page.goto('https://directory.test/?workspace-actions&app-directory')
    await page.addScriptTag({ content: bundle })
    await page.addStyleTag({ content: style })
    await page.locator('[data-sidebar-session-view]').waitFor()
  }
  const select = app => page.evaluate(value => {
    if (value) document.documentElement.dataset.sidebarFilter = value
    else delete document.documentElement.dataset.sidebarFilter
    document.dispatchEvent(new Event('sherlock:sidebar-filter'))
  }, app)
  const toggle = page.locator('[data-sidebar-session-view]')
  const directory = page.locator('[data-srb-workspace-list]')
  const keys = () => page.locator('[data-recent-key]').evaluateAll(rows => rows.map(row => row.dataset.recentKey))
  const folders = async (...titles) => {
    await directory.waitFor({ state: 'attached' })
    await expect.poll(() => toggle.getAttribute('aria-pressed')).toBe('false')
    await expect.poll(() => directory.getByText(/^(工作区一|工作区二|通用空工作区)$/).allTextContents()).toEqual(titles)
  }
  try {
    await load()
    await folders('工作区一', '工作区二')
    await page.evaluate(() => document.addEventListener('sherlock:sidebar-app-session', event => {
      event.preventDefault()
      const { requestId, app, sessionId } = event.detail
      window.lastAction = [app, sessionId]
      document.dispatchEvent(new CustomEvent('sherlock:sidebar-app-session-result', { detail: { requestId, ok: true } }))
    }))
    await page.evaluate(() => localStorage.setItem('ework.sidebar.session-view.v1:browser','recent'))
    await select('browser')
    await folders('工作区一')
    await toggle.click()
    await expect.poll(keys).toEqual(['session:product'])
    await toggle.click()
    await folders('工作区一')
    const heading = page.locator('[data-srb-workspaces] [data-srb-section-header]')
    const first = directory.getByText('工作区一', { exact: true })
    const header = await heading.boundingBox()
    expect(header.height).toBeGreaterThan(0)
    expect((await first.boundingBox()).y).toBeGreaterThanOrEqual(header.y + header.height)
    expect(await heading.evaluate(el => getComputedStyle(el).top)).toBe('0px')
    const matching = directory.getByRole('treeitem', { name: /同名/ })
    await expect.poll(() => matching.count()).toBe(1)
    expect(await directory.innerText()).not.toMatch(/图像画布|简报|新工作/)
    expect(await directory.locator('[data-sidebar-workspace-chat]:visible').count()).toBe(0)
    await first.click()
    await expect.poll(() => matching.count()).toBe(0)
    await folders('工作区一')
    await first.click()
    await matching.click()
    await expect.poll(() => page.evaluate(() => window.lastAction)).toEqual(['browser','product'])
    await page.locator('[data-sidebar-add-workspace]').click()
    await page.getByText('确认测试目录').click()
    await page.getByText('确认测试目录').waitFor({ state: 'detached' })
    await folders('工作区一')
    expect(await page.evaluate(() => window.fixture.navigation().opens)).toEqual([])
    expect(await page.evaluate(() => document.documentElement.dataset.sidebarFilter)).toBe('browser')
    await select('image-factory')
    await folders('工作区二')
    await toggle.click()
    await expect.poll(keys).toEqual(['session:image'])
    for (const app of ['','notes','research','spreadsheet','scheduled','browser','messaging']) {
      await select(app)
      await expect.poll(() => toggle.getAttribute('aria-pressed')).toBe('true')
    }
    await toggle.click()
    await folders()
    expect(await directory.innerText()).not.toMatch(/图像画布|简报|同名/)
    await select('browser')
    await folders('工作区一')
    await matching.waitFor()
    await select('')
    await folders('工作区一', '工作区二', '通用空工作区')
    expect(await heading.evaluate(el => getComputedStyle(el).top)).toBe('36px')
    await directory.getByText('简报', { exact: true }).waitFor()
    await select('browser')
    await folders('工作区一')
    await page.evaluate(() => window.fixture.remove('product'))
    await folders()
    await load()
    await select('browser')
    await folders('工作区一')
    await matching.waitFor()
    await select('presentation')
    await folders('工作区一')
    await toggle.click()
    await load()
    await select('presentation')
    const slide = page.locator('[data-recent-key="session:newest"]')
    await expect.poll(() => slide.getAttribute('aria-current')).toBe('true')
    const showWelcome = visible => page.evaluate(visible => {
      if (visible) document.body.dataset.workspaceSurface = 'app-welcome'
      else delete document.body.dataset.workspaceSurface
      document.dispatchEvent(new Event('sherlock:workspace-surface-change'))
    }, visible)
    await showWelcome(true)
    await expect.poll(() => slide.getAttribute('aria-current')).toBeNull()
    await showWelcome(false)
    await expect.poll(() => slide.getAttribute('aria-current')).toBe('true')
    await select('knowledge')
    await expect.poll(keys).toEqual(['session:product'])
    const knowledgeRow = page.locator('[data-recent-key="session:product"]')
    const knowledgeChat = active => page.evaluate(active => {
      document.body.dataset.eworkResidentChatMode = 'knowledge'
      if (active) {
        document.body.dataset.eworkResidentChatSession = 'product'
        document.body.dataset.eworkActiveConversationMode = 'knowledge'
      } else {
        delete document.body.dataset.eworkResidentChatSession
        delete document.body.dataset.eworkActiveConversationMode
      }
      document.dispatchEvent(new Event('sherlock:resident-chat-change'))
    }, active)
    await knowledgeChat(true)
    await expect.poll(() => knowledgeRow.getAttribute('aria-current')).toBe('true')
    await knowledgeChat(false)
    await expect.poll(() => knowledgeRow.getAttribute('aria-current')).toBeNull()
    await select('plugin')
    await expect.poll(keys).toEqual(['session:product'])
    // The management conversation can change without opening another central document.
    const showChat = sessionId => page.evaluate(id => {
      document.body.dataset.eworkResidentChatMode = 'integrations'
      document.body.dataset.eworkResidentChatSession = id
      document.dispatchEvent(new Event('sherlock:resident-chat-change'))
    }, sessionId)
    const recent = page.locator('[data-recent-key="session:product"]')
    await showChat('product')
    await expect.poll(() => recent.getAttribute('aria-current')).toBe('true')
    await showChat('empty')
    await expect.poll(() => recent.getAttribute('aria-current')).toBeNull()
    await toggle.click()
    await folders('工作区一')
    await showChat('product')
    await expect.poll(() => matching.getAttribute('aria-selected')).toBe('true')
    await showChat('empty')
    await expect.poll(() => matching.getAttribute('aria-selected')).toBe('false')
    await toggle.click()
    await expect.poll(keys).toEqual(['session:product'])
    // A different app's collapsed preview follows the last global toggle.
    await page.getByRole('button', { name: '收起侧边栏' }).click()
    await page.locator('[data-dsh-sidebar-wide=false]').evaluate(rail => {
      const shortcuts = document.createElement('div')
      shortcuts.dataset.navigationRail = ''
      shortcuts.innerHTML = '<button data-navigation-app="browser">浏览器</button>'
      rail.append(shortcuts)
    })
    await page.locator('[data-navigation-app=browser][aria-controls]').hover()
    const hover = page.locator('#ework-sidebar-session-switcher-browser')
    await hover.getByText('同名', { exact: true }).waitFor()
    expect(await hover.getByRole('button', { name: '工作区一' }).count()).toBe(0)
    expect(await hover.innerText()).not.toMatch(/工作区二|图像画布|简报/)
    expect(errors).toEqual([])
  } catch (error) { if (errors.length) throw new Error(errors.join(' | '), { cause: error }); throw error } finally { await page.close() }
}, 15000)

it('reveals workspace session actions on recent rows and runs the native menu actions', async () => {
  const page = await browser.newPage(), errors = []
  page.setDefaultTimeout(1500)
  page.on('pageerror', error => errors.push(error.message))
  await page.route('https://recent-actions.test/**', route => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><meta charset=utf-8><style>html,body,#root{height:100%;margin:0;font:14px system-ui}</style><div id="root"></div>' }))
  await page.addInitScript(sources => { window.native = sources }, native)
  try {
    await page.goto('https://recent-actions.test/?workspace-actions')
    await page.addScriptTag({ content: bundle })
    await page.addStyleTag({ content: style })
    await page.getByRole('button', { name: '最近使用的会话', exact: true }).click()

    const recent = page.getByRole('navigation', { name: '最近使用的会话' })
    const row = id => recent.locator(`[data-recent-key="session:${id}"]`)
    const actions = title => recent.getByRole('button', { name: `会话“${title}”的操作` })
    const item = name => page.getByRole('menuitem', { name, exact: true })
    const more = actions('简报')
    const opacity = () => more.evaluate(button => getComputedStyle(button).opacity, null, { timeout: 1500 })
    await row('newest').waitFor()
    expect(await opacity()).toBe('0')
    const hoverAndOpen=async (session,button)=>{
      const box=await session.boundingBox()
      await page.mouse.move(box.x + box.width - 15, box.y + box.height / 2)
      const action=await button.boundingBox()
      expect(action.x+action.width).toBeCloseTo(box.x+box.width-8,0)
      expect(action.y+action.height/2).toBeCloseTo(box.y+box.height/2,0)
      const point={x:action.x+action.width/2,y:action.y+action.height/2}
      expect(await button.evaluate((el,{x,y})=>el.contains(document.elementFromPoint(x,y)),point)).toBe(true)
      await page.mouse.click(point.x,point.y)
    }
    await hoverAndOpen(row('newest'),more)
    expect(await opacity()).toBe('1')
    expect(await page.getByRole('menuitem').allTextContents()).toEqual(['重命名', '分叉会话', '归档会话', '删除会话'])
    expect(await page.locator('main').textContent()).toBe('')

    await item('重命名').click()
    const rename = page.getByRole('dialog', { name: '重命名会话' })
    const name = rename.getByRole('textbox', { name: '会话名称' })
    expect(await name.inputValue()).toBe('简报')
    await name.fill('更新后的简报')
    await rename.getByRole('button', { name: '重命名', exact: true }).click()
    await expect.poll(() => row('newest').textContent()).toBe('更新后的简报')

    await page.mouse.move(600, 20)
    await row('newest').focus()
    await page.keyboard.press('Tab')
    const renamedActions = actions('更新后的简报')
    expect(await renamedActions.evaluate(button => document.activeElement === button)).toBe(true)
    await page.keyboard.press('Enter')
    await expect.poll(() => item('重命名').evaluate(button => document.activeElement === button)).toBe(true)
    await page.keyboard.press('ArrowDown')
    expect(await item('分叉会话').evaluate(button => document.activeElement === button)).toBe(true)
    await page.keyboard.press('Escape')
    expect(await page.getByRole('menu').count()).toBe(0)
    expect(await renamedActions.evaluate(button => document.activeElement === button)).toBe(true)
    await page.keyboard.press('Enter')
    await expect.poll(() => item('重命名').evaluate(button => document.activeElement === button)).toBe(true)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    expect(await page.locator('main').textContent()).toBe('forked from newest')

    await row('newest').hover()
    await renamedActions.click()
    await item('删除会话').click()
    const remove = page.getByRole('dialog', { name: '删除会话' })
    await remove.getByText('删除「更新后的简报」？', { exact: false }).waitFor()
    await remove.getByRole('button', { name: '取消', exact: true }).click()
    expect(await row('newest').count()).toBe(1)
    await row('newest').hover()
    await renamedActions.click()
    await item('删除会话').click()
    await remove.getByRole('button', { name: '删除会话', exact: true }).click()
    await row('newest').waitFor({ state: 'detached' })

    await row('image').hover()
    await actions('图像画布').click()
    await item('归档会话').click()
    await row('image').waitFor({ state: 'detached' })
    await page.getByRole('button', { name: '查看归档' }).waitFor()
    await page.evaluate(() => window.fixture.open('blank'))
    const draft = row('blank')
    await draft.hover()
    const draftMore = actions('新工作')
    await expect.poll(() => draftMore.evaluate(button => getComputedStyle(button).opacity)).toBe('1')
    await hoverAndOpen(draft,draftMore)
    await item('重命名').click()
    await rename.getByRole('textbox', { name: '会话名称' }).fill('待整理的对话')
    await rename.getByRole('button', { name: '重命名', exact: true }).click()
    await expect.poll(() => draft.textContent()).toBe('待整理的对话')
    await page.getByRole('button', { name: '最近使用的会话', exact: true }).click()
    await page.evaluate(() => window.fixture.open('draft'))
    const directoryDraft = page.getByRole('treeitem', { name: /新工作/ })
    await directoryDraft.hover()
    await directoryDraft.getByRole('button', { name: '会话“新工作”的操作' }).click()
    await item('分叉会话').click()
    expect(await page.locator('main').textContent()).toBe('forked from draft')
    expect(errors).toEqual([])
  } catch (error) { if (errors.length) throw new Error(errors.join(' | '), { cause: error }); throw error } finally { await page.close() }
}, 15000)

it('reveals delete for a pinned local demo session without exposing it for a shared board', async () => {
  const page = await browser.newPage()
  page.setDefaultTimeout(2000)
  await page.route('https://recent-demo.test/**', route => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><meta charset=utf-8><style>html,body,#root{height:100%;margin:0;font:14px system-ui}</style><div id="root"></div>' }))
  await page.addInitScript(sources => { window.native = sources }, native)
  try {
    await page.goto('https://recent-demo.test/?workspace-actions&demo-actions&shared-board=first')
    await page.addScriptTag({ content: bundle })
    await page.addStyleTag({ content: style })
    await page.getByRole('button', { name: '最近使用的会话', exact: true }).click()
    const recent = page.getByRole('navigation', { name: '最近使用的会话' })
    const demo = recent.locator('[data-sidebar-recent-row]:has([data-recent-key="favorite:f"])')
    const shared = recent.locator('[data-sidebar-recent-row]:has([data-recent-key="board:remote"])')
    const state = () => page.evaluate(() => window.fixture.demoState())
    await demo.waitFor()
    await expect.poll(state).toEqual({ registered: true, favorite: true, deleted: [] })
    await shared.hover()
    expect(await shared.locator('[data-recent-more]').count()).toBe(0)
    const more = demo.getByRole('button', { name: '会话“白酒龙头研究工作台（演示案例）”的操作', exact: true })
    expect(await more.evaluate(button => getComputedStyle(button).opacity)).toBe('0')
    await demo.hover()
    await expect.poll(() => more.evaluate(button => getComputedStyle(button).opacity)).toBe('1')
    await more.focus()
    await page.keyboard.press('Enter')
    const deleteItem = page.getByRole('menuitem', { name: '删除会话', exact: true })
    await expect.poll(() => deleteItem.evaluate(button => document.activeElement === button)).toBe(true)
    await page.keyboard.press('Enter')
    const confirmation = page.getByRole('dialog', { name: '删除会话', exact: true })
    await confirmation.getByText('删除「白酒龙头研究工作台（演示案例）」？', { exact: false }).waitFor()
    await confirmation.getByRole('button', { name: '取消', exact: true }).click()
    expect(await demo.count()).toBe(1)
    await demo.hover()
    await more.click()
    await deleteItem.click()
    await confirmation.getByRole('button', { name: '删除会话', exact: true }).click()
    await demo.waitFor({ state: 'detached' })
    await expect.poll(state).toEqual({ registered: false, favorite: false, deleted: ['pin'] })
    expect(await shared.count()).toBe(1)
  } finally { await page.close() }
}, 15_000)

it('restores only content edits and the view mode across loopback ports, keeping ambiguous legacy clocks isolated', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'odyssey-sidebar-visits-'))
  const modeKey = 'ework.sidebar.session-view.v1', visits = 'ework.sidebar.visits.v1', edits = 'ework.sidebar.content-edits.v1'
  const contexts = []
  async function start(port, migrate = false) {
    const disk = new ResearchCanvasStorage(directory)
    const context = await browser.newContext()
    contexts.push(context)
    await context.route(/^http:\/\/127\.0\.0\.1:/, route => {
      if (new URL(route.request().url()).pathname !== '/desktop-storage')
        return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset=utf-8><div id="root"></div>' })
      const [op, key, value] = route.request().postDataJSON()
      const reply = op === 'read' ? disk.getItem(key) : disk.setItem(key, value)
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(reply) })
    })
    const page = await context.newPage()
    await page.goto('http://127.0.0.1:' + port)
    await page.evaluate(({ sources, migrate }) => {
      window.native = sources
      // The production preload exposes synchronous IPC to these native methods.
      const ipc = (op, key, value) => {
        const request = new XMLHttpRequest()
        request.open('POST', '/desktop-storage', false)
        request.setRequestHeader('Content-Type', 'application/json')
        request.send(JSON.stringify([op, key, value]))
        return JSON.parse(request.responseText)
      }
      window.dshDesktop = { researchCanvasStorage: {
        getItem: key => ipc('read', key), setItem: (key, value) => ipc('write', key, value)
      } }
      if (migrate) {
        localStorage.setItem('ework.sidebar.session-view.v1', 'recent')
        localStorage.setItem('ework.sidebar.visit.v1:review', '150')
        localStorage.setItem('sherlock.sidebar.activity.v2', JSON.stringify({ review: 500 }))
        localStorage.setItem('sherlock.sidebar.content-activity.v1', JSON.stringify({ product: 140 }))
      }
    }, { sources: native, migrate })
    await page.addScriptTag({ content: bundle })
    await page.addStyleTag({ content: style })
    return { page, disk, context, rows: page.locator('[data-sidebar-recent-list] [data-recent-key]'),
      toggle: page.locator('[data-sidebar-session-view]') }
  }
  try {
    const seed = new ResearchCanvasStorage(directory)
    expect(seed.setItem(visits, JSON.stringify([['image', 999]]))).toBe(true)
    const first = await start(4317, true)
    await first.rows.first().waitFor()
    expect(await first.rows.first().getAttribute('data-recent-key')).toBe('session:product')
    expect(first.disk.getItem(modeKey)).toBe('recent')
    await first.page.evaluate(() => {
      document.documentElement.dataset.sidebarFilter = 'scheduled'
      document.dispatchEvent(new Event('sherlock:sidebar-filter'))
    })
    await first.toggle.click()
    expect(first.disk.getItem(modeKey + ':scheduled')).toBeNull()
    expect(first.disk.getItem(modeKey)).toBe('directory')
    await first.page.evaluate(() => {
      delete document.documentElement.dataset.sidebarFilter
      document.dispatchEvent(new Event('sherlock:sidebar-filter'))
    })
    expect(await first.toggle.getAttribute('aria-pressed')).toBe('false')
    await first.toggle.click()
    expect(new Map(JSON.parse(first.disk.getItem(edits))).get('product')).toBe(140)
    await first.page.locator('[data-recent-key="session:image"]').click()
    await first.page.evaluate(() => {
      const at = Date.now() + 10
      localStorage.setItem('sherlock.sidebar.content-activity.v1', JSON.stringify({ review: at, product: 140 }))
      document.dispatchEvent(new Event('sherlock-sidebar-recency'))
    })
    await first.context.close()

    const second = await start(5726)
    await second.rows.first().waitFor()
    expect(await second.page.evaluate(() => localStorage.length)).toBe(0)
    expect(await second.rows.evaluateAll(rows => rows.slice(0, 3).map(row => row.dataset.recentKey)))
      .toEqual(['session:review', 'session:product', 'session:newest'])
    await second.toggle.click()
    expect(second.disk.getItem(modeKey)).toBe('directory')
    await second.context.close()

    const third = await start(3914)
    await third.toggle.waitFor()
    expect(await third.toggle.getAttribute('aria-pressed')).toBe('false')
    // An older renderer may submit a delayed write for one session only.
    expect(third.disk.setItem(edits, JSON.stringify([['review', 100], ['elsewhere', 80]]))).toBe(true)
    expect(third.disk.setItem(edits, '[["invalid","now"]]')).toBe(false)
    expect(third.disk.setItem(modeKey, 'other')).toBe(false)
    expect(third.disk.setItem(modeKey + ':scheduled', 'other')).toBe(false)
    expect(third.disk.setItem(modeKey + ':../bad', 'recent')).toBe(false)
    expect(third.disk.getItem(modeKey + ':scheduled')).toBeNull()
    const restored = new Map(JSON.parse(new ResearchCanvasStorage(directory).getItem(edits)))
    expect(new ResearchCanvasStorage(directory).getItem(visits)).toBe(JSON.stringify([['image', 999]]))
    expect(restored.get('review')).toBeGreaterThan(150)
    expect(restored.has('image')).toBe(false)
    expect(restored.get('elsewhere')).toBe(80)
  } finally {
    for (const context of contexts) await context.close()
    await rm(directory, { recursive: true, force: true })
  }
}, 15000)

it('windows long lists, pages search and opens a distant session without changing its order', async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
  await page.route('https://many-sessions.test/**', route => route.fulfill({ contentType: 'text/html',
    body: '<!doctype html><meta charset=utf-8><style>html,body,#root{height:100%;margin:0}[data-srb-navigation-scroll]{max-height:580px;overflow:auto}</style><div id="root"></div>' }))
  await page.addInitScript(sources => { window.native = sources }, native)
  try {
    await page.goto('https://many-sessions.test/?extra=2000')
    await page.addScriptTag({ content: bundle }); await page.addStyleTag({ content: style })
    await page.locator('[data-sidebar-session-view]').click()
    const rows = page.locator('[data-recent-key]'), scroll = page.locator('[data-srb-navigation-scroll]')
    await rows.first().waitFor()
    expect(await rows.count()).toBeLessThan(50)
    const first = await rows.first().getAttribute('data-recent-key')
    await scroll.evaluate(el => { el.scrollTop = el.scrollHeight })
    await expect.poll(() => rows.last().getAttribute('data-recent-key')).toBe('session:image')
    const last = rows.last()
    await last.focus(); await page.keyboard.press('Shift+Tab')
    expect(await page.evaluate(() => !!document.activeElement.closest('[data-sidebar-recent-row]'))).toBe(true)
    await scroll.evaluate(el => { el.scrollTop = 0 })
    await expect.poll(() => rows.first().getAttribute('data-recent-key')).toBe(first)
    await page.getByRole('button', { name: '搜索会话' }).click()
    const search = page.locator('.srb-session-search'), hits = search.locator('section button')
    expect(await hits.count()).toBe(40)
    await search.getByRole('button', { name: '显示更多会话' }).click()
    expect(await hits.count()).toBeGreaterThan(40)
    await search.getByRole('searchbox').fill('历史会话 628')
    await hits.first().click()
    expect(await page.locator('main').textContent()).toBe('history-628')
    const selected = page.locator('[data-recent-key="session:history-628"][aria-current=true]')
    await expect.poll(() => selected.evaluate(el => {
      const area = el.closest('[data-srb-navigation-scroll]').getBoundingClientRect()
      const row = el.getBoundingClientRect()
      return row.top >= area.top - 1 && row.bottom <= area.bottom + 1
    })).toBe(true)
    await scroll.evaluate(el => { el.scrollTop = 0 })
    await expect.poll(() => rows.first().getAttribute('data-recent-key')).toBe(first)

    await page.goto('https://many-sessions.test/?loading')
    await page.addScriptTag({ content: bundle }); await page.addStyleTag({ content: style })
    const skeleton = page.getByRole('status', { name: '正在加载会话' })
    await skeleton.waitFor()
    for (const width of [200, 252, 320]) {
      await skeleton.evaluate((el, w) => { el.closest('nav').style.width = w + 'px' }, width)
      const geometry = await skeleton.evaluate(el => {
        const list = el.closest('nav').getBoundingClientRect()
        return [...el.children].map(bar => {
          const { left, top, right, height } = bar.getBoundingClientRect()
          return { inset: left - list.left, center: top + height / 2 - list.top, right: list.right - right }
        })
      })
      expect(geometry.map(bar => bar.inset)).toEqual([10, 10, 10, 10])
      expect(geometry.map(bar => bar.center)).toEqual([20, 54, 88, 122])
      expect(geometry.every(bar => bar.right > 10)).toBe(true)
    }
    expect(await page.getByText('暂无会话', { exact: true }).count()).toBe(0)
    await page.evaluate(() => window.fixture.finishList())
    await page.getByText('暂无会话', { exact: true }).waitFor()
    expect(await skeleton.count()).toBe(0)
  } finally { await page.close() }
})
