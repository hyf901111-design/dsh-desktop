import { beforeAll, afterAll, expect, it } from 'vitest'
import { build } from 'esbuild'
import { patchResearchBoardWorkspace } from '../scripts/lib/patch-research-board-client.mjs'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { digitalEfundAppId } from '../src/shared/builtin-workspace-apps'

const { PNG } = createRequire(import.meta.url)('pngjs') as {
  PNG: { sync: { read(buffer: Buffer): { width: number; data: Buffer } } }
}

let browser: any, script: string, sidebarSource: string, layoutSource: string, workspaceSource: string, runtimeSource: string, style: string
beforeAll(async () => {
  const runtime = await import(/* @vite-ignore */ pathToFileURL(process.env.SHERLOCK_TEST_PLAYWRIGHT ||
    '/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js').href)
  browser = await runtime.chromium.launch({ headless: true, executablePath: process.env.SHERLOCK_TEST_CHROMIUM ||
    '/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' })
  sidebarSource = (await readFile('node_modules/@deepseek-ai/dsh-client-ui-sidebar/lib/client.js', 'utf8'))
    .replace('exports.apply = apply;', 'exports.Root = SidebarRoot; exports.zh = zh; exports.apply = apply;')
  layoutSource = await readFile('node_modules/@deepseek-ai/dsh-client-ui-layout/lib/client.js', 'utf8')
  workspaceSource = patchResearchBoardWorkspace(await readFile('node_modules/@deepseek-ai/dsh-client-ui-workspace/lib/client.js', 'utf8'))
  runtimeSource = await readFile('node_modules/@deepseek-ai/dsh-client-runtime/lib/client.js', 'utf8')
  style = (await Promise.all(['figma-final-shell.css', 'figma-panels.css', 'figma-b-icons.css', 'navigation-shortcuts.css']
    .map(file => readFile('src/preload/' + file, 'utf8')))).join('\n')
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import React from 'react'
      import * as jsx from 'react/jsx-runtime'
      import {createRoot} from 'react-dom/client'
      import * as reactDOM from 'react-dom'
      import * as primitives from '@deepseek-ai/dsh-client-ui-primitives'
      import {NativeBrowserMenuProjection} from './src/preload/browser/native-menus'
      import {mountSidebarSessionSwitcher} from './src/preload/sidebar-session-switcher'
      import {SidebarSessionSearch,sidebarSwitcherGroups} from './src/preload/research-boards-ui'
      import {sidebarSearchResults} from './src/preload/sidebar-session-search'
      const plugins={}
      const modules={'react':React,'react/jsx-runtime':jsx,'react-dom':reactDOM,'@deepseek-ai/dsh-client-ui-primitives':primitives}
      window.__ModuleLoader__={load:({id,factory})=>{plugins[id]=factory(name=>modules[name]??{})}}
      modules['@deepseek-ai/cordis']={Service:class {}}
      new Function(window.runtimeSource)()
      modules['@deepseek-ai/dsh-client-runtime/client']=plugins['@deepseek-ai/dsh-client-runtime']
      new Function(window.workspaceSource)()
      new Function(window.layoutSource)()
      new Function(window.sidebarSource)()
      const sidebar=plugins['@deepseek-ai/dsh-client-ui-sidebar'], layout=plugins['@deepseek-ai/dsh-client-ui-layout']
      const records=Object.fromEntries(Array.from({length:8},(_,i)=>['s'+i,{title:'会话 '+i,updatedAt:20-i}]))
      records.orphan={title:'独立会话'}; records.other={title:'回顾会话'}; records.archived={title:'已归档'}; records.sub={title:'子代理',origin:'subagent'}
      const boards={favorites:[{favoriteId:'f',sessionId:'personal',title:'个人研究项目',createdAt:90}],boards:[{boardId:'team',localSessionId:'shared',title:'共享看板',sharingState:'shared',pinned:true,createdAt:100}]}
      for (const [id, row] of Object.entries(records)) Object.assign(row,{id,displayTitle:row.title})
      const artifacts = new Set()
      let current='s1',collapsed=true,empty=false
      const events=[],listeners=new Set()
      const workspace={workspaceId:'a',title:'产品研究',path:'/product',sessionIds:Object.keys(records).filter(id=>id!=='orphan'&&id!=='other')}
      const page={recentSessions:()=>sidebarSearchResults(boards,records,['archived'],'').reverse().map(row=>row.sessionId==='s7'?{...row,status:{state:'ongoing'}}:row),current:()=>current,searchSessions:q=>empty?[]:sidebarSearchResults(boards,records,['archived'],q),
        switcherGroups:en=>empty?[]:sidebarSwitcherGroups(boards,{byId:records,ids:Object.keys(records),current},{items:[workspace,{workspaceId:'b',title:'阶段回顾',path:'/review',sessionIds:['other']}],archivedSessionIds:['archived']},en),
        isRunning:id=>artifacts.has(id),subscribeActivity:(id,f)=>{listeners.add(f);return()=>listeners.delete(f)},
        subscribeSearch:f=>{listeners.add(f);return()=>listeners.delete(f)},
        openSearchSession:id=>{current=id;events.push(['session',id])},openBoard:id=>events.push(['board',id]),openPersonal:id=>events.push(['favorite',id]),
        showError:e=>{throw e}}
      document.addEventListener('sherlock:search-session-opened',e=>events.push(['opened',e.detail.sessionId??null]))
      const root=createRoot(document.querySelector('#root'))
      const actions={setNarrow:()=>{},toggleSidebar:()=>{collapsed=!collapsed;render()}}
      const renderSlot=(slot,props)=>{
        if(slot==='conversation') return React.createElement('button',{style:{alignSelf:'flex-end'}},'其他')
        if(slot==='sidebar') return React.createElement(sidebar.Root,{...props,openHome:()=>events.push(['home']),
          startSession:()=>{},startResearchSession:()=>{},toggleSidebar:actions.toggleSidebar,t:k=>sidebar.zh[k]??k,
          renderSlot:(name,owner)=>name==='sidebar.sessionSearch'?React.createElement(SidebarSessionSearch,{page,...owner}):null})
        return null
      }
      const render=()=>root.render(React.createElement(layout.AppFrame,{actions,renderSlot,
        useStore:select=>select({sidebar:collapsed?0:240,narrowExpanded:!collapsed}),useSessions:select=>select({})}))
      render()
      window.mountMessagingSwitcher=()=>{
        const rail=document.querySelector('[data-dsh-sidebar-root]')
        const trigger=document.createElement('button');trigger.dataset.messagingEntry='';trigger.textContent='聊天'
        Object.assign(trigger.style,{position:'absolute',left:'20px',top:'110px',width:'40px',height:'38px'})
        rail.append(trigger)
        return mountSidebarSessionSwitcher(rail,{recentRows:()=>[{key:'chat',title:'测试聊天',sessionId:'chat'}],current:()=>null,subscribe:()=>()=>{},open:async()=>{}},'messaging')
      }
      window.fixture={events,listeners,boards,mountApp:app=>{
        const root=document.querySelector('[data-dsh-sidebar-root]')
        const rail=document.createElement('div')
        rail.dataset.navigationRail=''
        rail.style.cssText='position:fixed;display:flex;left:15px;top:236px;z-index:100'
        rail.innerHTML='<button data-navigation-app="'+app+'">应用</button>'
        root.append(rail)
        const all=page.recentSessions
        page.recentSessions=(en,filter)=>all(en).filter(row=>!filter || filter===app&&row.sessionId==='s2')
        document.addEventListener('sherlock:sidebar-app-session',event=>{
          event.preventDefault()
          const {app,sessionId,requestId}=structuredClone(event.detail)
          events.push([app,sessionId])
          document.dispatchEvent(new CustomEvent('sherlock:sidebar-app-session-result',{detail:{requestId,ok:true}}))
        })
      },project:()=>{
        const host=document.createElement('div');host.className='eb-root';host.dataset.nativePage='true';host.dataset.nativeMenus='true';
        const viewport=document.createElement('div');viewport.setAttribute('data-browser-viewport','');viewport.style.cssText='position:fixed;inset:60px 20px 10px 110px;pointer-events:none'
        host.append(viewport);document.body.append(host)
        return new NativeBrowserMenuProjection(document,{subscribeAction:()=>()=>{},request:async(method,data)=>{if(method==='menu')window.fixture.projection=data;return true}})
      },select:id=>{current=id;listeners.forEach(f=>f())},records,artifacts,notify:()=>listeners.forEach(f=>f()),clear:()=>{empty=true;listeners.forEach(f=>f())},rename:()=>{records.s1.title='更新后的标题';listeners.forEach(f=>f())},expand:()=>{collapsed=false;render()}}
    ` },
    bundle: true, platform: 'browser', format: 'iife', write: false, logLevel: 'silent', loader: { '.css': 'empty' },
    define: { 'process.env.NODE_ENV': '"production"' }
  })
  script = bundle.outputFiles[0]!.text
})
afterAll(() => browser?.close())
async function fixture() {
  const page = await browser.newPage({ viewport: { width: 780, height: 480 } })
  const errors: string[] = []
  page.on('pageerror', (error: Error) => errors.push(error.message))
  page.setDefaultTimeout(2000)
  await page.route('https://sidebar.test/**', (route: any) => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><meta charset=utf-8><title>Sidebar</title><style>html,body,#root{height:100%;margin:0;font:14px system-ui}</style><div id="root"></div>'
  }))
  await page.goto('https://sidebar.test')
  await page.evaluate((sources: Record<string, string>) => { Object.assign(window, sources) }, { sidebarSource, layoutSource, workspaceSource, runtimeSource })
  await page.addScriptTag({ content: script })
  await page.addStyleTag({ content: style })
  const home = page.locator('[data-sidebar-home]'), panel = page.getByRole('navigation', { name: '切换会话' })
  await expect.poll(async () => (errors.length ? errors.join(' | ') : await home.count() ? home.getAttribute('aria-controls') : 'initializing'), { timeout: 2000 }).toBe('ework-sidebar-session-switcher')
  return { page, home, panel }
}

const settleSwitcher = (panel: any) => panel.evaluate(async (nav: HTMLElement) => {
  await Promise.allSettled(nav.getAnimations().map(animation => animation.finished))
})

it('keeps the room clear when leaving a computer uncovers the town pin under a stationary pointer', async () => {
  const { page } = await fixture()
  try {
    await page.evaluate((id: string) => {
      document.body.dataset.appFactoryProject = id
      ;(window as any).fixture.mountApp(id)
      const cover = document.createElement('button')
      cover.id = 'town-computer-film'
      cover.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:2147483501'
      cover.onclick = () => cover.remove()
      document.body.append(cover)
    }, digitalEfundAppId)
    const pin = page.locator('[data-navigation-app="' + digitalEfundAppId + '"][aria-controls]')
    const box = await pin.boundingBox()
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.click(x, y)
    await page.waitForFunction(() => document.querySelector('[data-navigation-app]:hover'))
    // Hold beyond the switcher's 170 ms intent threshold without moving.
    await page.waitForTimeout(320)
    expect(await pin.getAttribute('aria-expanded')).toBe('false')
    await page.mouse.move(x + 3, y)
    await expect.poll(() => pin.getAttribute('aria-expanded')).toBe('true')
    await page.mouse.move(700, 300)
    await expect.poll(() => pin.getAttribute('aria-expanded')).toBe('false')
    await pin.hover()
    await expect.poll(() => pin.getAttribute('aria-expanded')).toBe('true')
  } finally { await page.close() }
})

it('closes Chat history while holding the icon to drag and when it folds into More', async () => {
  const {page} = await fixture()
  try {
    await page.evaluate(() => (window as any).mountMessagingSwitcher())
    const trigger = page.locator('[data-messaging-entry]')
    const panel = page.locator('#ework-messaging-session-switcher')
    await trigger.hover()
    await panel.locator('nav').waitFor()
    await page.mouse.down()
    await expect.poll(() => panel.count(), {timeout:1000}).toBe(0)
    await page.mouse.up()
    await page.mouse.move(730, 300)
    await trigger.hover()
    await panel.locator('nav').waitFor()
    await trigger.evaluate((button: HTMLElement) => { button.hidden = true })
    await expect.poll(() => panel.count()).toBe(0)
  } finally { await page.close() }
})

it.each(['home', 'messaging'])('slides and fades the %s hover panel in and out', async kind => {
  const { page, home } = await fixture()
  try {
    if (kind === 'messaging') await page.evaluate(() => (window as any).mountMessagingSwitcher())
    const trigger = kind === 'home' ? home : page.locator('[data-messaging-entry]')
    const panel = page.locator(kind === 'home' ? '#ework-sidebar-session-switcher' : '#ework-messaging-session-switcher')
    await trigger.hover()
    const entry = await panel.locator('nav').evaluate((nav: HTMLElement) => nav.getAnimations().map(animation => {
      const frames = (animation.effect as KeyframeEffect).getKeyframes()
      return [frames[0], frames.at(-1)]
    }))
    expect(entry.some((frames: any[]) => Number(frames[0].opacity) === 0 && Number(frames[1].opacity) === 1)).toBe(true)
    expect(entry.some((frames: any[]) => frames[0].translate?.startsWith('-') && !frames[1].translate?.startsWith('-'))).toBe(true)
    await settleSwitcher(panel.locator('nav'))
    await page.mouse.move(730, 300)
    const exit = await panel.evaluate(async (element: HTMLElement) => {
      const nav = element.querySelector('nav')!
      const leaving = await new Promise<boolean>(resolve => {
        const observer = new MutationObserver(() => {
          if (element.hasAttribute('data-switcher-closing')) { observer.disconnect(); resolve(element.inert) }
        })
        observer.observe(element, { attributes: true })
        setTimeout(() => { observer.disconnect(); resolve(false) }, 700)
      })
      return { leaving, opacity: getComputedStyle(nav).opacity, animations: nav.getAnimations().length }
    })
    expect(exit.leaving).toBe(true)
    expect(Number(exit.opacity)).toBeGreaterThan(0)
    expect(exit.animations).toBe(2)
    await panel.waitFor({ state: 'detached' })
    expect(await trigger.getAttribute('aria-expanded')).toBe('false')
  } finally { await page.close() }
})
it('reverses a hover dismissal when the pointer returns and skips motion when reduced', async () => {
  const { page, home, panel } = await fixture()
  const root = page.locator('#ework-sidebar-session-switcher')
  try {
    await home.hover()
    await settleSwitcher(panel)
    const original = await root.elementHandle()
    await page.mouse.move(730, 300)
    await page.locator('#ework-sidebar-session-switcher[data-switcher-closing]').waitFor({ state: 'attached' })
    const button = await home.boundingBox()
    await page.mouse.move(button.x + button.width / 2, button.y + button.height / 2)
    await settleSwitcher(panel)
    expect(await original.evaluate((element: HTMLElement) => element.isConnected && !element.inert)).toBe(true)
    expect(await home.getAttribute('aria-expanded')).toBe('true')

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.mouse.move(730, 300)
    await root.waitFor({ state: 'detached' })
    await home.hover()
    expect(await panel.evaluate((nav: HTMLElement) => [getComputedStyle(nav).translate, nav.getAnimations().length])).toEqual(['none', 0])
  } finally { await page.close() }
})

it('switches in live board and workspace groups while the native sidebar stays folded', async () => {
  const { page, home, panel } = await fixture()
  try {
    await page.setViewportSize({ width: 780, height: 340 })
    await home.hover()
    await settleSwitcher(panel)
    const box = await home.boundingBox(), list = await panel.boundingBox()
    const pane = await page.locator('[data-dsh-frame] > [data-pane="conversation"]').boundingBox()
    const rail = await page.locator('.pI_x6G_sidebarCol').boundingBox()
    expect(pane.y).toBeGreaterThan(0)
    expect(list.y).toBe(pane.y)
    expect(list.x).toBe(rail.x + rail.width)
    expect(list.x).toBe(pane.x)
    expect(await panel.evaluate((el: HTMLElement) => ({
      border: getComputedStyle(el).borderWidth,
      radius: getComputedStyle(el).borderRadius,
      scrollbar: getComputedStyle(el).scrollbarWidth,
      blur: getComputedStyle(el).backdropFilter
    }))).toEqual({ border: '0px', radius: '12px', scrollbar: 'none', blur: 'blur(32px)' })
    const homeRight = box.x + box.width, crossingY = box.y + box.height / 2
    expect(homeRight).toBeLessThan(list.x)
    await page.mouse.move(homeRight + 1, crossingY, { steps: 8 })
    await page.mouse.move((homeRight + list.x) / 2, crossingY + box.height, { steps: 8 })
    await page.waitForTimeout(240)
    expect(await panel.isVisible()).toBe(true)
    await page.mouse.move(list.x + 4, crossingY + box.height, { steps: 4 })
    await panel.hover()
    await page.mouse.wheel(0, 250)
    await expect.poll(() => panel.evaluate((el: HTMLElement) => el.scrollTop)).toBeGreaterThan(0)
    await page.mouse.wheel(0, -600)
    await expect.poll(() => panel.evaluate((el: HTMLElement) => el.scrollTop)).toBe(0)
    expect(list.y + list.height).toBe(332)
    expect(await panel.getByRole('heading').allTextContents()).toEqual(['个人看板', '协作看板', '产品研究', '阶段回顾', '未分组'])
    expect(await panel.getByRole('button', { name: '会话 7' }).count()).toBe(0)
    expect(await panel.getByRole('button', { name: /已归档|子代理/ }).count()).toBe(0)
    expect(await panel.locator('[aria-current=true]').textContent()).toBe('会话 1')
    await page.evaluate(() => (window as any).fixture.rename())
    await panel.getByRole('button', { name: '更新后的标题' }).waitFor()
    await panel.getByRole('button', { name: '展开显示' }).click()
    await panel.getByRole('button', { name: '会话 7' }).click()
    await panel.waitFor({ state: 'detached' })
    expect(await page.locator('[data-dsh-sidebar-root]').getAttribute('data-dsh-sidebar-wide')).toBe('false')
    expect(await page.evaluate(() => (window as any).fixture.events)).toEqual([['session','s7'], ['opened','s7']])
    await home.hover(); await panel.getByRole('button', { name: '共享看板' }).click()
    await home.hover(); await panel.getByRole('button', { name: '个人研究项目' }).click()
    expect(await page.evaluate(() => (window as any).fixture.events.slice(-4))).toEqual([['board','team'],['opened',null],['favorite','personal'],['opened',null]])
  } finally { await page.close() }
})
it('collapses each group independently and keeps the active group reachable from the keyboard', async () => {
  const { page, home, panel } = await fixture()
  try {
    await home.hover()
    const boards = panel.getByRole('button', { name: '协作看板' })
    const product = panel.getByRole('button', { name: '产品研究' })
    const review = panel.getByRole('button', { name: '阶段回顾' })
    const ungrouped = panel.getByRole('button', { name: '未分组' })
    await panel.getByRole('button', { name: '展开显示' }).click()
    await product.click()
    await boards.click()
    await ungrouped.click()
    expect(await product.getAttribute('aria-expanded')).toBe('false')
    expect(await review.getAttribute('aria-expanded')).toBe('true')
    expect(await panel.getByRole('button', { name: '会话 7' }).count()).toBe(0)
    expect(await panel.getByRole('button', { name: '共享看板' }).count()).toBe(0)
    expect(await panel.getByRole('button', { name: '独立会话' }).count()).toBe(0)
    await panel.getByRole('button', { name: '回顾会话' }).waitFor()

    await product.focus()
    await page.keyboard.press('Space')
    expect(await page.locator(':focus').textContent()).toBe('产品研究')
    await panel.getByRole('button', { name: '会话 7' }).waitFor()
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowDown')
    expect(await page.locator(':focus').textContent()).toBe('阶段回顾')

    await page.keyboard.press('Escape')
    await page.keyboard.press('ArrowDown')
    expect(await page.locator(':focus').textContent()).toBe('产品研究')
    expect(await product.getAttribute('aria-expanded')).toBe('false')
    await page.evaluate(() => (window as any).fixture.rename())
    expect(await product.getAttribute('aria-expanded')).toBe('false')
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    expect(await page.locator(':focus').textContent()).toBe('更新后的标题')
    await page.keyboard.press('Enter')
    expect(await page.evaluate(() => (window as any).fixture.events)).toEqual([['session','s1'], ['opened','s1']])
  } finally { await page.close() }
})

it('keeps the selected session in the preview and follows the expanded sidebar ordering and visibility', async () => {
  const { page, home, panel } = await fixture()
  try {
    await page.evaluate(() => {
      const f = (window as any).fixture
      const ids = Object.keys(f.records)
      localStorage.setItem('dsh.workspace.view.v5', JSON.stringify({
        sessionOrderByAccount: { a: ['s3', 's1', 's2', 's0', 's4', 's5', 's6', 's7'] },
        sessionUpdatedAtByAccount: { a: Object.fromEntries(ids.map(id => [id, f.records[id].updatedAt || 0])) }
      }))
      Object.assign(f.records.s7, { title: undefined, displayTitle: 'New Session', blank: true })
      Object.assign(f.records.s1, { title: '新演示', blank: true })
      f.select('s7')
    })
    await home.hover()
    await panel.waitFor()
    const group = panel.locator('section').filter({ has: page.getByRole('heading', { name: '产品研究' }) })
    expect(await group.locator('button[data-key^="session:"]').allTextContents()).toEqual(['会话 3', '会话 2', '会话 0', '会话 4', '新工作'])
    expect(await group.locator('[aria-current=true]').getAttribute('data-key')).toBe('session:s7')
    await page.evaluate(() => {
      const f = (window as any).fixture
      Object.assign(f.records.s7,{title:'信创汇报材料',blank:false,running:true,updatedAt:100})
      f.notify()
    })
    const selected = group.locator('[aria-current=true]')
    await selected.getByRole('img', { name: '任务运行中' }).waitFor()
    expect(await group.locator('button[data-key^="session:"]').first().getAttribute('data-key')).toBe('session:s7')
    expect(await selected.locator('svg').evaluate((ring: SVGElement) => getComputedStyle(ring).animationName)).toBe('dsh-state-ring-spin')
    await page.evaluate(() => {
      const f = (window as any).fixture
      f.records.s7.running=false
      Object.assign(f.records.sub,{parentId:'s7',running:true})
      f.notify()
    })
    await selected.locator('svg').waitFor()
    await page.evaluate(() => { const f = (window as any).fixture; f.records.sub.running=false; f.notify() })
    await selected.locator('svg').waitFor({ state:'detached' })
  } finally { await page.close() }
})

it('uses separate board folders with live task icons above a browser page', async () => {
  const { page, home, panel } = await fixture()
  const overlay = await browser.newPage()
  try {
    await page.evaluate(() => {
      const f = (window as any).fixture
      f.boards.boards.push({boardId:'p',localSessionId:'private-cloud',title:'云端个人项目',sharingState:'private',pinned:true,createdAt:30})
      localStorage.setItem('sherlock.boards.view.v3', JSON.stringify({order:['shared:p','private:f','shared:team']}))
      f.artifacts.add('shared')
      f.project()
    })
    await home.hover()
    const personal = panel.getByRole('button', { name:'个人看板', exact:true })
    const shared = panel.getByRole('button', { name:'协作看板', exact:true })
    await personal.waitFor({state:'attached'})
    expect(await personal.evaluate((el: HTMLElement) => getComputedStyle(el,'::before').maskImage)).toContain('odyssey-board-folder-open-18.svg')
    expect(await personal.locator('xpath=../..').getByRole('button').allTextContents()).toEqual(['个人看板','云端个人项目','个人研究项目'])
    await personal.evaluate((el: HTMLElement) => el.click())
    expect(await personal.evaluate((el: HTMLElement) => getComputedStyle(el,'::before').maskImage)).toContain('odyssey-board-folder-closed-18.svg')
    expect(await shared.getAttribute('aria-expanded')).toBe('true')
    await expect.poll(() => page.evaluate(() => (window as any).fixture.projection?.html.includes('dsh-state-ring'))).toBe(true)
    const projected = await page.evaluate(() => (window as any).fixture.projection)
    await overlay.setContent('<style>'+projected.css+'</style>'+projected.html)
    const ring = overlay.locator('button[data-key="board:team"] svg.dsh-state-ring')
    expect(await ring.evaluate((el: SVGElement) => getComputedStyle(el).animationName)).toBe('dsh-state-ring-spin')
    await overlay.emulateMedia({reducedMotion:'reduce'})
    expect(await ring.evaluate((el: SVGElement) => getComputedStyle(el).animationName)).toBe('none')
    await page.evaluate(() => { const f = (window as any).fixture; f.artifacts.clear(); f.notify() })
    await expect.poll(() => page.evaluate(() => (window as any).fixture.projection?.html.includes('dsh-state-ring'))).toBe(false)
  } finally { await overlay.close(); await page.close() }
})

it('softens fine background detail while transmitting a muted background color through the native popover', async () => {
  const { page, home, panel } = await fixture()
  try {
    await page.locator('[data-pane="conversation"]').evaluate((pane: HTMLElement) => {
      document.body.setAttribute('data-ds-dark-theme','')
      pane.style.position = 'relative'
      pane.style.setProperty('background', 'linear-gradient(90deg,rgb(32,78,130) 154px,rgb(228,180,42) 154px)', 'important')
      const grid = document.createElement('div')
      grid.id = 'switcher-texture'
      grid.style.cssText = 'position:absolute;inset:50% 0 0;background:repeating-conic-gradient(black 0 25%,white 0 50%) 0/8px 8px'
      pane.append(grid)
      ;(window as any).fixture.clear()
    })
    await home.hover()
    await panel.getByText('暂无会话').waitFor()
    await settleSwitcher(panel)
    const bounds = await panel.boundingBox()
    const picture = PNG.sync.read(await page.screenshot({ clip: bounds, scale: 'css' }))
    const red = (x: number, y: number) => picture.data[(y * picture.width + x) * 4]!
    const transmitted = red(256, 110) - red(52, 110)
    expect(transmitted).toBeGreaterThan(13)
    expect(transmitted).toBeLessThan(22)
    expect(red(52, 110)).toBeGreaterThan(13)
    expect(red(52, 110)).toBeLessThan(25)
    const fine = Array.from({ length: 20 }, (_, x) => red(80 + x, 320))
    expect(Math.max(...fine) - Math.min(...fine)).toBeLessThan(3)
    await page.locator('[data-pane="conversation"]').evaluate((pane: HTMLElement) => {
      pane.style.setProperty('background','white','important')
      pane.style.borderRadius = '0'
      pane.closest<HTMLElement>('[data-dsh-frame]')!.style.setProperty('background','white','important')
      pane.querySelector('#switcher-texture')!.remove()
    })
    const corners = PNG.sync.read(await page.screenshot({ clip: bounds, scale: 'css' }))
    for (const x of [1, bounds.width - 2]) {
      for (const y of [1, bounds.height - 2]) {
        expect(corners.data[(y * corners.width + x) * 4]).toBeGreaterThan(180)
        const insetX = x === 1 ? x + 14 : x - 14
        expect(corners.data[(y * corners.width + insetX) * 4]).toBeLessThan(70)
      }
    }
    expect(await panel.evaluate((el: HTMLElement) => getComputedStyle(el.parentElement!, '::backdrop').backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  } finally { await page.close() }
})

it('follows the rounded workspace while the panel is open across window sizes and frame insets', async () => {
  const { page, home, panel } = await fixture()
  try {
    await home.focus()
    await page.keyboard.press('ArrowDown')
    await settleSwitcher(panel)
    const pane = page.locator('[data-dsh-frame] > [data-pane="conversation"]')
    const viewports = [[1440, 900], [780, 480], [360, 400]] as const
    for (const [width, height] of viewports) {
      await page.setViewportSize({ width, height })
      const bounds = await pane.boundingBox(), list = await panel.boundingBox()
      expect([list.x, list.y, list.width, list.y + list.height]).toEqual([
        bounds.x, bounds.y, Math.min(308, width - bounds.x - 8), height - 8
      ])
      expect(await panel.locator('[aria-current=true]').evaluate((el: HTMLElement) => el === document.activeElement)).toBe(true)
    }
    await page.locator('[data-dsh-frame]').evaluate((frame: HTMLElement) => {
      frame.style.gridTemplateColumns = '96px minmax(0, 1fr) 0px'
      frame.querySelector<HTMLElement>('[data-pane="conversation"]')!.style.marginTop = '22px'
    })
    const moved = await panel.boundingBox()
    expect([moved.x, moved.y]).toEqual([96, 22])
    await page.keyboard.press('Escape')
    expect(await home.evaluate((el: HTMLElement) => el === document.activeElement)).toBe(true)
  } finally { await page.close() }
})
it('preserves Home activation and releases the floating panel on leave, Escape, outside click and expansion', async () => {
  const { page, home, panel } = await fixture()
  try {
    await home.focus(); await page.keyboard.press('ArrowDown')
    expect(await page.locator(':focus').textContent()).toBe('会话 1')
    await page.keyboard.press('ArrowDown')
    expect(await page.locator(':focus').textContent()).toBe('会话 2')
    await page.keyboard.press('Escape')
    expect(await home.evaluate((el: HTMLElement) => el === document.activeElement)).toBe(true)
    expect(await home.getAttribute('aria-expanded')).toBe('false')
    await page.keyboard.press('Enter')
    expect(await page.evaluate(() => (window as any).fixture.events)).toEqual([['home']])
    await home.hover(); await panel.waitFor()
    await page.mouse.move(730,300); await panel.waitFor({ state: 'detached' })
    await home.hover(); await panel.waitFor()
    await page.getByRole('button', { name: '其他' }).click(); await panel.waitFor({ state: 'detached' })
    await home.hover(); await panel.waitFor()
    await page.evaluate(() => (window as any).fixture.expand())
    await home.waitFor({ state: 'visible' }); await panel.waitFor({ state: 'detached' })
    expect(await home.getAttribute('aria-controls')).toBeNull()
    expect(await page.evaluate(() => (window as any).fixture.listeners.size)).toBe(0)
  } finally { await page.close() }
})

it('keeps the empty panel usable in English and dark appearance', async () => {
  const { page, home, panel } = await fixture()
  try {
    await home.hover(); await panel.waitFor()
    await page.evaluate(() => {
      document.body.setAttribute('data-ds-dark-theme', '')
      document.documentElement.dataset.odysseyLocale = 'en'
      ;(window as any).fixture.clear()
    })
    const empty = page.getByRole('navigation', { name: 'Switch conversation' })
    await empty.getByText('No conversations yet').waitFor()
    for (const dark of [true, false, true]) {
      const colors = await empty.evaluate((el: HTMLElement, dark: boolean) => {
        document.body.toggleAttribute('data-ds-dark-theme', dark)
        const nav = getComputedStyle(el), frame = getComputedStyle(document.querySelector('[data-dsh-frame]')!)
        const canvas = document.createElement('canvas').getContext('2d')!
        const pixel = (color: string) => {
          canvas.clearRect(0, 0, 1, 1)
          canvas.fillStyle = color
          canvas.fillRect(0, 0, 1, 1)
          return Array.from(canvas.getImageData(0, 0, 1, 1).data)
        }
        return { rail: pixel(frame.backgroundColor), panel: pixel(nav.backgroundColor), text: pixel(nav.color) }
      }, dark)
      expect(colors.panel[3]).toBeCloseTo(232, 0)
      expect(colors.panel[0] - colors.rail[0]).toBeGreaterThanOrEqual(5)
      expect(colors.panel[0] - colors.rail[0]).toBeLessThanOrEqual(9)
      expect(dark ? colors.text[0] - colors.panel[0] : colors.panel[0] - colors.text[0]).toBeGreaterThan(160)
    }
    await home.focus(); await page.keyboard.press('ArrowDown')
    expect(await empty.evaluate((el: HTMLElement) => el === document.activeElement)).toBe(true)
    await page.keyboard.press('Escape')
    expect(await home.getAttribute('aria-expanded')).toBe('false')
  } finally { await page.close() }
})

it('shows the shared recent order as a flat list on Home hover, including sessions beyond the directory preview', async () => {
  const { page, home, panel } = await fixture()
  try {
    await page.locator('[data-dsh-sidebar-root]').evaluate((root: HTMLElement) => { root.dataset.sidebarSessionOrder = 'recent' })
    await home.hover()
    await panel.waitFor()
    expect(await panel.getByRole('heading').count()).toBe(0)
    const rows = await panel.locator('button').allTextContents()
    expect(rows.length).toBeGreaterThan(5)
    expect(rows.indexOf('会话 7')).toBeLessThan(rows.indexOf('会话 0'))
    expect(rows).not.toContain('展开显示')
    const seventh = panel.locator('[data-key="session:s7"]')
    await seventh.getByRole('img', { name: '任务运行中' }).waitFor()
    await seventh.click()
    expect(await page.evaluate(() => (window as any).fixture.events)).toEqual([['session','s7'], ['opened','s7']])
  } finally { await page.close() }
})

it.each(['browser','note','research','presentation','image-factory','spreadsheet','plugin','scheduled','knowledge'])(
  'shows only the hovered %s sessions on the collapsed rail and preserves the app when opened',async app=>{
    const {page,home}=await fixture()
    try {
      await page.evaluate((kind:string)=>(window as any).fixture.mountApp(kind),app)
      const trigger=page.locator('[data-navigation-rail] button[data-navigation-app="'+app+'"]')
      const panel=page.locator('#ework-sidebar-session-switcher-'+app)
      await trigger.hover()
      await panel.locator('nav').waitFor()
      await settleSwitcher(panel.locator('nav'))
      expect(await panel.getByRole('heading').allTextContents()).toEqual(['产品研究'])
      expect(await panel.locator('nav [data-key^="session:"]').allTextContents()).toEqual(['会话 2'])
      await home.hover()
      await panel.waitFor({state:'detached'})
      await page.locator('[data-dsh-sidebar-root]').evaluate((root: HTMLElement) => { root.dataset.sidebarSessionOrder = 'recent' })
      await trigger.hover()
      await expect.poll(() => panel.locator('nav button').allTextContents()).toEqual(['会话 2'])
      await panel.locator('nav button').click()
      expect(await page.evaluate(()=>(window as any).fixture.events)).toEqual([[app,'s2']])
      await home.hover()
      const homePanel=page.locator('#ework-sidebar-session-switcher nav')
      await homePanel.waitFor()
      expect(await homePanel.locator('button').count()).toBeGreaterThan(1)
    } finally {await page.close()}
  })
