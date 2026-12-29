import {beforeAll,afterAll,expect,it} from 'vitest'
import {build} from 'esbuild'
import {expectWorkspaceGlow} from './helpers/workspace-agent-glow-pixels.js'
import {readFile,readdir} from 'node:fs/promises'
import {dirname,join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
import {PNG} from 'pngjs'
const require=createRequire(import.meta.url)
const {stripTurnModeConversation}=require('../scripts/lib/turn-client-mode.mjs')
const {stripConversationMaintenanceStatus}=require('../scripts/lib/conversation-maintenance-status.mjs')
import {EWorkPendingInputBar} from '../scripts/lib/pending-conversation.mjs'
import {patchPendingConversationPanel} from '../scripts/lib/pending-conversation-panel.mjs'
import {patchBrowserAppNative,stripBrowserAppNative} from '../scripts/lib/browser-app-native.mjs'
import {patchBoardDirectoryWorkspace} from '../scripts/lib/board-directory-picker.mjs'
import {patchComposerWorkspaceBar,stripComposerWorkspaceBar} from '../scripts/lib/patch-figma-final-shell.mjs'
import {stripConversationPermissionDefault} from '../scripts/lib/conversation-permission-default.mjs'
import {patchSpreadsheetClient,stripSpreadsheetClient} from '../scripts/lib/spreadsheet-client.mjs'
import {stripKnowledgeSharedResearch} from '../scripts/lib/knowledge-shared-research.mjs'
import {patchResearchBoardCardLoading} from '../scripts/lib/research-board-card-loading.mjs'
import {stripSessionFeedbackConversation} from '../scripts/lib/session-feedback-export.mjs'
import {stripResearchBoardHeaderClient} from '../scripts/lib/research-board-header-client.mjs'
import {stripResidentConversationClient} from '../scripts/lib/resident-conversation-client.mjs'
let browser,script,input,css
const base='node_modules/@deepseek-ai/',expose=(source,names)=>source.replace('exports.apply = apply;',`exports.apply = apply;${names.map(name=>`exports.__test${name}=${name};`).join('')}`)
const imageAssets={name:'image-assets',setup(build){
 build.onLoad({filter:/image-factory\/(icons\.ts|gallery\.tsx)$/},async ({path})=>{
  const source=await readFile(path,'utf8');
  const glob=source.match(/import\.meta\.glob\('\.\/([\w-]+)\/\*\.(svg|jpg)', \{[^}]+\}\)/);
  const [,directory,extension]=glob;
  const folder=join(dirname(path),directory);
  const assets=await Promise.all((await readdir(folder)).filter(name=>name.endsWith('.'+extension)).map(async name=>[
   './'+directory+'/'+name,'data:'+(extension==='svg'?'image/svg+xml':'image/jpeg')+';base64,'+(await readFile(join(folder,name))).toString('base64')
  ]));
  return {contents:source.replace(glob[0],JSON.stringify(Object.fromEntries(assets))),loader:path.endsWith('.tsx')?'tsx':'ts'};
 });
}};
beforeAll(async()=>{
 const source=await readFile(base+'dsh-client-ui-conversation/lib/client.js','utf8')
 const baseConversation=[
  stripSessionFeedbackConversation, source=>patchResearchBoardCardLoading(source,true), stripConversationMaintenanceStatus,
  stripResidentConversationClient, stripTurnModeConversation, stripComposerWorkspaceBar, stripKnowledgeSharedResearch,
  stripSpreadsheetClient, stripConversationPermissionDefault, stripResearchBoardHeaderClient, stripBrowserAppNative,
 ].reduce((bundle,strip)=>strip(bundle),source)
 const raw=patchComposerWorkspaceBar(patchSpreadsheetClient(patchBrowserAppNative(baseConversation))),conversation=expose(raw,['SessionInputShell','InputBar','HomeGuideNativeOriginalConversationRoot','ResearchSidebarConversationTab','installModeWelcomeShortcuts']).replace('exports.apply = apply;','exports.apply = apply;exports.__testSetPending=value=>eworkPendingConversation=value;exports.__testSetRightProjects=value=>eworkRightProjects=value;exports.__testSetSidebarWorkspace=value=>eworkSidebarWorkspace=value;exports.__testSetImageFactory=value=>eworkImageFactory=value;')
 input={panel:expose(patchPendingConversationPanel(await readFile('build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js','utf8')),['Workbench','SidebarStore']),wrapper:EWorkPendingInputBar.toString(),runtime:await readFile(base+'dsh-client-runtime/lib/client.js','utf8'),conversation,workspace:expose(patchBoardDirectoryWorkspace(await readFile(base+'dsh-client-ui-workspace/lib/client.js','utf8')),['WorkspacePicker'])}
 input.triggers=expose(await readFile(base+'dsh-client-ui-input-trigger/lib/client.js','utf8'),['MenuView'])
 const optionsStart = raw.indexOf('const odysseyConversationOptions=')
 const optionsEnd = raw.indexOf('slots.register({...odysseyConversationOptions', optionsStart)
 input.conversationOptions = raw.slice(optionsStart, optionsEnd)
 const assets=base+'dsh-web-frontend/dist/assets',name=(await readdir(assets)).find(n=>/^index-.*\.css$/.test(n));css=await readFile(assets+'/'+name,'utf8')
 const result=await build({entryPoints:['test/fixtures/pending-conversation-browser.tsx'],bundle:true,platform:'browser',format:'iife',outfile:'pending.js',write:false,logLevel:'silent',define:{'process.env.NODE_ENV':'"production"'},loader:{'.woff':'dataurl','.woff2':'dataurl','.svg':'dataurl','.ttf':'dataurl'},plugins:[imageAssets,{name:'raw',setup(b){b.onResolve({filter:/\?raw$/},async args=>({path:(await b.resolve(args.path.slice(0,-4),{resolveDir:args.resolveDir,kind:args.kind})).path,namespace:'raw'}));b.onLoad({filter:/.*/,namespace:'raw'},async args=>({contents:await readFile(args.path,'utf8'),loader:'text'}))}}]});script=result.outputFiles.find(file=>file.path.endsWith('.js')).text;css+='\n'+(result.outputFiles.find(file=>file.path.endsWith('.css'))?.text||'')
 const pw=await import(pathToFileURL('/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js').href);browser=await pw.chromium.launch({headless:true,executablePath:'/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'})
},20000)
afterAll(async()=>browser?.close())
it('clips the mounted image editor activity glow to its visible rounded canvas', async () => {
 const page=await browser.newPage({viewport:{width:1000,height:660},reducedMotion:'reduce'})
 try {
  await page.route('http://127.0.0.1/glow-corners',route=>route.fulfill({contentType:'text/html',body:
   '<style>'+css+'body{margin:0;background:#171717}#app{position:fixed;left:30px;top:22px;width:65vw;height:590px}</style><body data-ds-dark-theme><main id="app" class="pI_x6G_centerCol"></main><aside id="right"><div id="right-body"></div></aside>'}))
  await page.goto('http://127.0.0.1/glow-corners')
  await page.evaluate(value=>{window.pendingInput={...value,recentWorkspaceId:'A',verifyRightProject:true,realImageTabs:true}},input)
  await page.addScriptTag({content:script})
  await page.evaluate(()=>window.pendingFixture.openSurface('image-factory'))
  const editor=page.locator('body > .image-factory[data-workspace-surface=image-factory] > .if-work')
  await editor.waitFor()
  expect(await editor.evaluate(el=>getComputedStyle(el).borderRadius)).toBe('16px')
  for (const source of ['tool','demo']) {
   if(source==='demo')await page.setViewportSize({width:780,height:660})
   await expectWorkspaceGlow(page,editor,on=>editor.evaluate((el,{on,source})=>{
    const demo=source==='demo', target=demo?el.parentElement:document.querySelector('#app .wSkVaW_root')
    const attr=demo?'data-ework-demo-agent':'data-ework-workspace-agent'
    if(on)target.setAttribute(attr,demo?'active':'image-factory')
    else target.removeAttribute(attr)
    if(!demo) {
     if(on)target.dataset.eworkWorkspaceAgentPhase='active'
     else delete target.dataset.eworkWorkspaceAgentPhase
    }
    if(on) {
     const more=el.querySelector('.if-more'),box=more.getBoundingClientRect()
     if(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)?.closest('button')!==more)
      throw Error('The image editor menu was covered by the activity glow')
    }
   },{source,on}))
  }
 } finally { await page.close() }
},15000)

it.each(['notes','spreadsheet','research','image-factory'])('hides the right project picker after editing %s', async mode => {
 const page = await browser.newPage({viewport:{width:1180,height:800}})
 page.setDefaultTimeout(4500)
 try {
  await page.route('http://workspace.test/', route=>route.fulfill({contentType:'text/html',body:
   '<style>'+css+'body{margin:0}#app{height:100vh;width:790px}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>'}))
  await page.goto('http://workspace.test/')
  await page.evaluate(({input,mode})=>{window.pendingInput={...input,recentWorkspaceId:'A',verifyRightProject:true,realImageTabs:mode==='image-factory',initialView:mode==='image-factory'?'chat':mode}}, {input,mode})
  await page.addScriptTag({content:script})
  const image=mode==='image-factory'
  if(image)await page.evaluate(()=>window.pendingFixture.openSurface('image-factory'))
  const picker=page.locator('#right [data-odyssey-composer-workspace]')
  if(image){
   await picker.getByText('研究项目 A',{exact:true}).waitFor()
  }else{
   await picker.getByText('研究项目 A',{exact:true}).click()
   await page.getByText('研究项目 B',{exact:true}).click()
   // Selecting a project prepares a draft. Return to the existing session's project before editing it.
   await picker.getByText('研究项目 B',{exact:true}).click()
   await page.getByText('研究项目 A',{exact:true}).click()
   await picker.getByText('研究项目 A',{exact:true}).waitFor()
   expect(await page.evaluate(()=>window.pendingFixture.current.current)).toBe('existing-canvas')
  }
  const owner=await page.evaluate(()=>window.pendingFixture.current.current)
  await page.evaluate(()=>{
   const sessionId=window.pendingFixture.current.current;
   localStorage.setItem('sherlock.research.directory-locked.v1:'+sessionId,'true')
   document.dispatchEvent(new CustomEvent('sherlock:workspace-project-edited',{detail:{sessionId}}))
  })
  await picker.waitFor({state:'detached'})
  expect(await page.locator('#right [data-right-project-draft-hint]').count()).toBe(0)
  expect(await page.locator('#right textarea').count()).toBe(1)
  expect(await page.evaluate(()=>window.pendingFixture.current.current)).toBe(owner)
 } finally { await page.close() }
})
it.each([true, false])('shows the local work location on home and right composers and keeps the folder picker independent (dark: %s)', async dark => {
 const page = await browser.newPage({ viewport: { width: 1180, height: 800 } })
 try {
  await page.setContent('<style>'+css+'body{margin:0}#app{height:100vh;width:790px}#right{position:fixed;right:10px;top:10px;bottom:10px;width:'+ (dark ? 340 : 280) +'px}#right>.t8lSSG_workbench{height:100%}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>')
  await page.evaluate(({ input, dark }) => { window.pendingInput = {...input,recentWorkspaceId:'A'}; document.body.toggleAttribute('data-ds-dark-theme', dark) }, { input, dark })
  await page.addStyleTag({ content: await readFile('src/preload/desktop-menu-material.css', 'utf8') })
  await page.addScriptTag({ content: script })
  for (const surface of ['home', 'right']) {
   if (surface === 'right') await page.evaluate(() => window.pendingFixture.openSurface('browser'))
   const bar = page.locator((surface === 'home' ? '#app' : '#right') + ' [data-odyssey-composer-workspace]')
   const location = bar.getByRole('button', { name: '此计算机' })
   const folder = bar.locator('.pXSMma_workspace')
   await location.waitFor()
   const layout = await bar.evaluate(row => {
    const card = row.parentElement.querySelector('[data-composer-card]')
    const a = row.getBoundingClientRect(), b = card.getBoundingClientRect()
    const style = getComputedStyle(row), cardStyle = getComputedStyle(card)
    return { height: a.height, join: a.bottom - b.top, inset: a.left - b.left, blur: style.backdropFilter,
      barFill: style.backgroundColor, cardFill: cardStyle.backgroundColor, cardOutline: cardStyle.boxShadow,
      borderWidth: cardStyle.borderTopWidth,
      overflow: row.scrollWidth - row.clientWidth }
   })
   expect(layout.height).toBe(surface === 'home' ? 37 : 42)
   expect(layout.join).toBeGreaterThanOrEqual(0)
   expect(layout.join).toBeLessThanOrEqual(7)
   expect(layout.inset).toBeCloseTo(surface === 'home' ? 0 : 7)
   expect(layout.overflow).toBe(0)
   expect(layout.cardOutline).toBe('none')
   expect(layout.borderWidth).toBe('0px')
   if (surface === 'home') {
    expect(layout.blur).toBe('none')
    expect(layout.barFill).toBe('rgba(0, 0, 0, 0)')
    expect(await page.locator('#app [data-srb-session-header] .wSkVaW_crumbs').isVisible()).toBe(false)
    const headline = page.locator('#app .pXSMma_headline')
    expect(await headline.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m42)).toBe(-10)
   } else {
    expect(layout.blur).toBe('none')
    expect(layout.barFill).toBe(dark ? 'rgb(29, 29, 29)' : 'rgb(232, 232, 232)')
    expect(layout.cardFill).toBe(dark ? 'rgb(54, 54, 54)' : 'rgb(255, 255, 255)')
   }
   for (const [hovered, idle] of [[location, folder], [folder, location]]) {
    await hovered.hover()
    const style = await hovered.evaluate(button => {
     const css = getComputedStyle(button)
     return { height: css.height, radius: css.borderRadius, fill: css.backgroundColor }
    })
    expect(style).toMatchObject({ height: '30px', radius: '999px' })
    expect(style.fill).not.toBe('rgba(0, 0, 0, 0)')
    expect(await idle.evaluate(button => getComputedStyle(button).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
   }
   const glyphShape = locator => locator.evaluate(svg => {
    const {width,height} = svg.getBoundingClientRect()
    const style = getComputedStyle(svg.querySelector('path'))
    return {width,height,fill:style.fill,stroke:style.stroke,strokeWidth:style.strokeWidth}
   })
   const computerIcon = await glyphShape(location.locator(':scope > svg'))
   expect(computerIcon).toMatchObject({width:16,height:16,fill:'none',strokeWidth:'1.15px'})
   expect(await glyphShape(folder.locator(':scope > svg.pXSMma_folder'))).toEqual(computerIcon)
   const clear = bar.getByRole('button',{name:'不在项目中工作',exact:true})
   const fill = () => clear.locator('svg').evaluate(svg => getComputedStyle(svg).backgroundColor)
   await folder.getByText('研究项目 A',{exact:true}).hover()
   expect(await clear.evaluate(el => getComputedStyle(el).opacity)).toBe('1')
   const restingFill = await fill()
   await clear.hover()
   expect(await fill()).not.toBe(restingFill)
   await location.hover()
   expect(await clear.evaluate(el => getComputedStyle(el).opacity)).toBe('0')
   await location.focus()
   await page.keyboard.press('ArrowDown')
   const menu = page.locator('[role=menu]:has([data-odyssey-work-location-option])')
   await menu.waitFor()
   const local = menu.getByRole('menuitem', { name: '此计算机' })
   expect(await local.locator(':scope > svg').count()).toBe(1)
   expect(await menu.getByRole('menuitem', { name: '云端业务系统' }).isDisabled()).toBe(true)
   expect(await menu.locator('input').count()).toBe(0)
   await expect.poll(() => local.evaluate(button => document.activeElement === button)).toBe(true)
   await page.keyboard.press('Escape')
   await menu.waitFor({state:'detached'})
   expect(await location.evaluate(button => document.activeElement === button)).toBe(true)
   await folder.click()
   await page.getByRole('menuitem', { name: '研究项目 B', exact: true }).waitFor()
   await page.keyboard.press('Escape')
  }
 } finally { await page.close() }
}, 15000)
it.each([false, true])('keeps a borderless frosted Work composer with an inset translucent panel and clean project label (dark: %s)', async dark => {
 const page = await browser.newPage({ viewport: { width: 960, height: 740 } })
 try {
  await page.setContent('<style>'+css+'body{margin:0}#app{height:100vh;width:100%;background:linear-gradient(90deg,#67efff 50%,#ffba83 50%)!important}</style><main id="app" class="pI_x6G_centerCol"></main><aside id="right"><div id="right-body"></div></aside>')
  await page.evaluate(({ input, dark }) => { window.pendingInput = {...input,recentWorkspaceId:'A'}; document.body.toggleAttribute('data-ds-dark-theme', dark) }, { input, dark })
  await page.addScriptTag({ content: script })
  const wrapper = page.locator('#app [data-odyssey-composer-project]')
  const row = wrapper.locator('[data-odyssey-composer-workspace]')
  const card = wrapper.locator('.uV2eYG_card')
  const picker = row.locator('.pXSMma_workspace[data-odyssey-project-selected]')
  await picker.waitFor()
  const inputField = card.locator('textarea')
  await inputField.fill('核对这组数据')
  expect(await inputField.inputValue()).toBe('核对这组数据')
  await card.evaluate(el => {
   // Mount the controls supplied by stand-alone plugins using their production markup.
   const attachments = el.ownerDocument.createElement('div')
   attachments.className = 'dsh-paperclip-wrap'
   const upload = el.ownerDocument.createElement('button')
   upload.type = 'button'
   upload.className = 'dsh-paperclip'
   upload.setAttribute('aria-label', '上传文件')
   attachments.append(upload)
   const leftSlot = el.ownerDocument.createElement('div')
   leftSlot.dataset.slot = 'conversation.input.left'
   leftSlot.style.display = 'contents'
   leftSlot.append(attachments)
   el.querySelector('.uV2eYG_modes').before(leftSlot)
   const seats = [
    ['.uV2eYG_modes', 'Sh0Q9G_trigger', '完全访问'],
    ['.uV2eYG_trailing', '_7KE1Ra_trigger', 'DeepSeek V4.1']
   ]
   for (const [parent, className, title] of seats) {
    const button = el.ownerDocument.createElement('button')
    button.type = 'button'
    button.className = className
    button.textContent = title
    el.querySelector(parent).prepend(button)
   }
  })
  const readPaint = target => target.evaluate(el => {
   const own = getComputedStyle(el), paint = getComputedStyle(el, '::before')
   return { own: own.backdropFilter, fill: own.backgroundColor, blur: paint.backdropFilter, glassShadow: paint.boxShadow, borderWidth: paint.borderTopWidth,
     glassFill: paint.backgroundColor, panelCorner: own.borderRadius, corner: paint.borderRadius,
     hit: paint.pointerEvents, overflow: own.overflow }
  })
  const opacity = color => Number(color.match(/[\d.]+/g)[3] ?? 1)
  for (const width of [960, 390]) {
   await page.setViewportSize({ width, height: 740 })
   const surface = await readPaint(wrapper)
   expect(surface).toMatchObject({ own: 'none', fill: 'rgba(0, 0, 0, 0)', corner: '30px', hit: 'none', overflow: 'visible', glassShadow: 'none', borderWidth: '0px' })
   expect(surface.blur).toBe('blur(18px) saturate(1.12)')
   const panel = await readPaint(card)
   expect(panel).toMatchObject({ own: 'none', blur: 'none', panelCorner: '20px' })
   expect(opacity(surface.glassFill)).toBeLessThan(0.45)
   expect(opacity(panel.fill)).toBeGreaterThan(0.7)
   expect(opacity(panel.fill)).toBeLessThan(0.8)
   expect(await row.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
   expect(await picker.evaluate(el => getComputedStyle(el, '::after').content)).toBe('none')
   const picture = PNG.sync.read(await page.screenshot())
   const box = await card.boundingBox()
   const outerBox = await wrapper.boundingBox()
   expect(box.x - outerBox.x).toBeCloseTo(10)
   expect(outerBox.x + outerBox.width - box.x - box.width).toBeCloseTo(10)
   expect(outerBox.y + outerBox.height - box.y - box.height).toBeCloseTo(10)
   const command = await card.locator('[data-odyssey-command-launcher]').boundingBox()
   const attachment = await card.getByRole('button', { name: '上传文件' }).boundingBox()
   const toolGap = attachment.x - command.x - command.width
   expect(toolGap).toBeGreaterThanOrEqual(4)
   expect(toolGap).toBeLessThanOrEqual(8)
   expect(attachment.width).toBeCloseTo(command.width)
   const center = Math.round(width / 2), y = Math.round(box.y + 72)
   const glassY = Math.round(outerBox.y + 6)
   const pixel = (x, row) => picture.data.slice((row * picture.width + x) * 4, (row * picture.width + x) * 4 + 3)
   const redDifference = (distance, row) => pixel(center + distance, row)[0] - pixel(center - distance, row)[0]
   const glassWallpaper = redDifference(65, glassY)
   expect(glassWallpaper).toBeGreaterThan(45)
   expect(redDifference(2, glassY)).toBeLessThan(glassWallpaper / 3)
   expect(redDifference(65, y)).toBeGreaterThan(glassWallpaper / 6)
   expect(redDifference(65, y)).toBeLessThan(glassWallpaper / 3)
   const luminance = rgb => [...rgb].reduce((total, value, channel) => {
    const srgb = value / 255
    return total + [0.2126, 0.7152, 0.0722][channel] * (srgb <= .04045 ? srgb / 12.92 : ((srgb + .055) / 1.055) ** 2.4)
   }, 0)
   const footer = await card.locator('.uV2eYG_row').boundingBox()
   const backdrop = luminance(pixel(center - 65, y))
   const toolbar = luminance(pixel(center - 65, Math.round(footer.y + footer.height - 6)))
   expect(toolbar).toBeCloseTo(backdrop, 2)
   const contrast = (ink, background) => (Math.max(ink, background) + .05) / (Math.min(ink, background) + .05)
   const placeholder = await inputField.evaluate(el => getComputedStyle(el, '::placeholder').color.match(/\d+/g).slice(0, 3).map(Number))
   expect(contrast(luminance(placeholder), backdrop)).toBeGreaterThan(4.5)
   for (const name of ['完全访问', 'DeepSeek V4.1']) {
    const button = card.getByRole('button', { name })
    expect(await button.isVisible()).toBe(true)
    const ink = await button.evaluate(el => {
     const style = getComputedStyle(el)
     return { opacity: style.opacity, color: style.color }
    })
    expect(ink.opacity).toBe('1')
    expect(ink.color).toMatch(/^rgb\(/)
    expect(contrast(luminance(ink.color.match(/\d+/g).map(Number)), toolbar)).toBeGreaterThan(4.5)
   }
   if (process.env.SHERLOCK_TEST_EVIDENCE_DIR)
    await page.screenshot({ path: join(process.env.SHERLOCK_TEST_EVIDENCE_DIR, `work-home-${dark?'dark':'light'}-${width}.png`) })
  }
  await picker.locator('.pXSMma_workspaceLabel').evaluate(el => { el.textContent = '超长项目名称'.repeat(20) })
  expect(await picker.locator('.pXSMma_workspaceLabel').evaluate(el => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis')).toBe(true)
  await picker.click()
  await page.getByRole('menuitem', { name: '研究项目 B', exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await picker.hover()
  expect(await row.getByRole('button', { name: '不在项目中工作', exact: true }).evaluate(el => getComputedStyle(el).opacity)).toBe('1')
  await card.evaluate(el => el.closest('[data-odyssey-composer-project]').replaceWith(el))
  expect((await readPaint(page.locator('#app .uV2eYG_card'))).blur).toBe('blur(18px) saturate(1.12)')
 } finally { await page.close() }
}, 15000)
it('provides a home drag region before the session header is mounted', async () => {
 const page = await browser.newPage()
 try {
  const homeCss = await readFile('src/preload/figma-home.css', 'utf8')
  await page.setContent('<style>'+homeCss+'</style><main class="pI_x6G_centerCol"><div class="wSkVaW_root" data-odyssey-page="home"></div></main>')
  const home = page.locator('[data-odyssey-page=home]')
  const drag = () => home.evaluate(el => {
   const style = getComputedStyle(el, '::before')
   return { content: style.content, height: style.height, region: style.getPropertyValue('-webkit-app-region') }
  })
  expect(await drag()).toEqual({ content: '""', height: '44px', region: 'drag' })
  await home.evaluate(el => el.insertAdjacentHTML('afterbegin', '<header class="wSkVaW_header"></header>'))
  expect((await drag()).content).toBe('none')
 } finally { await page.close() }
})
it.each(['home','right','app-factory'])('works without a project through the %s composer', async surface => {
 const page=await browser.newPage({viewport:{width:1180,height:800}})
 page.setDefaultTimeout(4000)
 try {
  await page.setContent('<style>'+css+'body{margin:0}#app{height:100vh;width:790px}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}#right>.t8lSSG_workbench{height:100%}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>')
  await page.evaluate(value=>window.pendingInput={...value,recentWorkspaceId:'A'},input)
  await page.addScriptTag({content:script})
  if(surface!=='home')await page.evaluate(mode=>window.pendingFixture.openSurface(mode==='right'?'browser':'app-factory'),surface)
  const bar=page.locator((surface==='home'?'#app':'#right')+' [data-odyssey-composer-workspace]')
  const field=bar.locator('..').locator('textarea')
  const folder=bar.locator('.pXSMma_workspace')
  const clear=bar.getByRole('button',{name:'不在项目中工作',exact:true})
  await folder.getByText('研究项目 A',{exact:true}).waitFor()
  await field.fill('保留草稿并在新目录工作')
  if(surface==='home'){
   expect(await clear.evaluate(button=>getComputedStyle(button).opacity)).toBe('0')
   await folder.hover()
   expect(await clear.evaluate(button=>getComputedStyle(button).opacity)).toBe('1')
   await clear.hover()
   await page.getByRole('tooltip').filter({hasText:'不在项目中工作'}).waitFor()
   await clear.click()
  }else{
   await folder.click()
   await page.getByRole('menuitem',{name:'不在项目中工作',exact:true}).click()
  }
  await folder.getByText('选择项目',{exact:true}).waitFor()
  expect(await field.isEnabled()).toBe(true)
  expect(await field.inputValue()).toBe('保留草稿并在新目录工作')
  expect(await page.evaluate(()=>window.pendingFixture.events)).toEqual([])
  await bar.locator('..').getByRole('button',{name:'发送消息',exact:true}).click()
  await expect.poll(()=>page.evaluate(()=>window.pendingFixture.events)).toContainEqual({type:'create',cwd:'/tmp/standalone/outputs'})
  await expect.poll(()=>page.evaluate(()=>window.pendingFixture.events)).toContainEqual({type:'send',text:'保留草稿并在新目录工作',images:[]})
 } finally {await page.close()}
},15000)
it.each(['empty button','button with draft','typed slash','research tab'])('handles the first home %s without submitting',async action=>{
 const page=await browser.newPage({viewport:{width:1200,height:760}});
 page.setDefaultTimeout(4500);
 try{
  await page.setContent('<style>'+css+'</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right"><div id="right-body"></div></aside>');
  await page.evaluate(data=>window.pendingInput={...data,recentWorkspaceId:'B',verifyHandoff:true},input);
  await page.addScriptTag({content:script});
  const home=page.locator('#app [data-odyssey-page=home]');
  await home.getByText('研究项目 B',{exact:true}).waitFor();
  expect(await home.getByRole('tab').allTextContents()).toEqual(['工作','研究','笔记','表格']);
  expect(await home.getByRole('button',{name:'命令',exact:true}).isEnabled()).toBe(true);
  expect(await page.evaluate(()=>window.pendingFixture.events)).toEqual([]);
  if(action==='research tab'){
   await page.evaluate(()=>document.addEventListener('sherlock:workspace-app-welcome',event=>{
    window.pendingFixture.welcomeApp=event.detail;
   },{once:true}));
   await home.getByRole('tab',{name:'研究',exact:true}).click();
   expect(await page.evaluate(()=>window.pendingFixture.welcomeApp)).toBe('research');
   expect(await page.evaluate(()=>window.pendingFixture.events)).toEqual([]);
   return;
  }
  const field=home.locator('textarea');
  const text=action==='typed slash'?'/':action==='empty button'?'':'保留草稿';
  if(action==='typed slash'){
   await field.pressSequentially('/');
  }else{
   if(text)await field.fill(text);
   if(text)await field.evaluate(el=>el.setSelectionRange(2,2));
   await home.getByRole('button',{name:'命令',exact:true}).click();
  }
  const project=page.locator('[data-mounted-project=new-session]');
  await project.waitFor();
  expect(await project.locator('textarea').inputValue()).toBe(text);
  expect(await page.getByRole('listbox').count()).toBe(0);
  await page.evaluate(()=>window.pendingFixture.readySession());
  await project.getByRole('listbox').getByRole('option').first().waitFor({state:'visible'});
  const range=action==='typed slash'?[0,1]:text?[2,2]:[0,0];
  expect(await page.evaluate(()=>{const {start,end,draftRev}=window.pendingFixture.controller.menu.getSnapshot().hit.span;return {range:[start,end],current:draftRev===window.pendingFixture.real.snapshot.draftRev}})).toEqual({range,current:true});
  expect(await page.evaluate(()=>window.pendingFixture.events)).toEqual([
   {type:'create',workspaceId:'B'},{type:'open',id:'new-session'},
  ]);
 }finally{await page.close()}
},15000)
it('keeps the selected right project local until the first send',async()=>{
 const page=await browser.newPage({viewport:{width:600,height:800}}),errors=[];page.setDefaultTimeout(4500);page.on('pageerror',error=>errors.push(error.stack));try{
  await page.route('http://127.0.0.1/right-project-first',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}))
  await page.goto('http://127.0.0.1/right-project-first')
  await page.setContent('<html><head><style>'+css+'body{margin:0;background:#eee}#app{height:100vh}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}#right>.t8lSSG_workbench{height:100%}</style></head><body><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside></body></html>');await page.evaluate(input=>window.pendingInput=input,input);await page.addScriptTag({content:script});await page.evaluate(()=>window.pendingFixture.openSurface('browser'));
  await page.locator('#right [data-mode-welcome=browser]').getByRole('button',{name:'总结当前页面',exact:true}).waitFor({timeout:5000}).catch(error=>{console.log('pending errors',errors);throw error})
  expect(await page.locator('.sRp_composer .uV2eYG_accessory').count()).toBe(0);await page.evaluate(()=>{const root=document.createElement('section');root.className='eb-root';Object.assign(root.dataset,{currentPageUrl:'https://example.com/',currentPageTitle:'Example Domain'});document.body.append(root)});expect(await page.getByText('参考当前网页',{exact:false}).count()).toBe(0);expect(await page.locator('.sRp_composer .uV2eYG_accessory').count()).toBe(0);await page.getByRole('tab',{name:'工作',exact:true}).waitFor({state:'visible'});await page.getByRole('tab',{name:'文件',exact:true}).waitFor({state:'visible'});await page.screenshot({path:'/tmp/browser-pending-native-empty.png'});expect(await page.locator('[data-research-conversation-panel]').evaluate(el=>el.getBoundingClientRect().width)).toBe(340)
  const project=page.locator('.sRp_composer .wSkVaW_heroWorkspaceRow .pXSMma_workspace');await project.click();await page.getByText('研究项目 B',{exact:true}).click();await project.getByText('研究项目 B',{exact:true}).waitFor()
  expect(await page.evaluate(()=>window.pendingFixture.events)).toEqual([])
  const textbox=page.locator('.sRp_composer textarea');await textbox.fill('请总结当前网页').catch(async error=>{throw Error(JSON.stringify({errors,right:await page.locator('#right').innerText(),center:(await page.locator('#app').innerText()).slice(0,240)}),{cause:error})});await page.getByRole('button',{name:'发送消息',exact:true}).click();await expect.poll(()=>page.evaluate(()=>window.pendingFixture.events)).toContainEqual({type:'create',workspaceId:'B'});await expect.poll(()=>page.evaluate(()=>window.pendingFixture.events)).toContainEqual({type:'send',text:'请总结当前网页',images:[]});expect(errors).toEqual([])
  await page.screenshot({path:'/tmp/browser-pending-native-input.png'})
 }finally{await page.close()}
},15000)

it('keeps the native draft editable when the first send fails to create a session',async()=>{
 const page=await browser.newPage({viewport:{width:1180,height:800}});
 page.setDefaultTimeout(4500);
 try{
  await page.route('http://127.0.0.1/right-project-first',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}))
  await page.goto('http://127.0.0.1/right-project-first')
  await page.setContent('<style>'+css+'#app{height:100vh;width:66%}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>');
  await page.evaluate(input=>window.pendingInput={...input,recentWorkspaceId:'A'},input);
  await page.addScriptTag({content:script});
  await page.evaluate(()=>window.pendingFixture.openSurface('browser'));
  const right=page.locator('#right'), inputBox=right.locator('textarea'), picker=right.locator('.pXSMma_workspace');
  await inputBox.fill('保留这个问题');
  await page.evaluate(()=>window.pendingFixture.failOnce());
  await picker.click();
  await page.getByText('研究项目 B',{exact:true}).click();
  await picker.getByText('研究项目 B',{exact:true}).waitFor();
  expect(await page.evaluate(()=>window.pendingFixture.events)).toEqual([]);
  const send=right.getByRole('button',{name:'发送消息',exact:true});
  await send.click();
  await page.getByText('测试创建失败，输入保留',{exact:true}).waitFor();
  expect(await inputBox.inputValue()).toBe('保留这个问题');
  expect(await inputBox.isEditable()).toBe(true);
  await send.click();
  await expect.poll(()=>page.evaluate(()=>window.pendingFixture.current.current)).toBe('new-session');
  await expect.poll(()=>page.evaluate(()=>window.pendingFixture.events)).toContainEqual({type:'send',text:'保留这个问题',images:[]});
 }finally{await page.close()}
},15000)

it.each(['back', 'home'])('restores the conversation homepage with the right pane still open on %s', async action => {
 const page=await browser.newPage({viewport:{width:1100,height:800}}), errors=[];
 page.setDefaultTimeout(4500);
 page.on('pageerror',error=>errors.push(error.message));
 try {
  await page.route('http://workspace.test/',route=>route.fulfill({contentType:'text/html',body:'<meta charset="utf-8">'}))
  await page.goto('http://workspace.test/')
  await page.setContent('<html><head><style>'+css+'body{margin:0}#app{height:100vh;width:740px}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}</style></head><body><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside></body></html>');
  await page.evaluate(input=>window.pendingInput={...input,recentWorkspaceId:'B'},input);
  await page.addScriptTag({content:script});
  const home=page.locator('#app [data-odyssey-page=home]');
  const center=home.locator('textarea');
  await center.waitFor({state:'visible'});
  const chatTab=page.locator('#right').getByRole('tab',{name:'工作',exact:true});
  const knowledgeTab=page.locator('#right [data-odyssey-panel-tab-id="sherlock-knowledge-library"]');
  const filesTab=page.locator('#right [role=tab]').filter({hasText:'文件'});
  await page.evaluate(()=>window.pendingFixture.setPaneOpen(false));
  await page.evaluate(()=>window.pendingFixture.setPaneOpen(true));
  await filesTab.waitFor({state:'visible'});
  expect(await knowledgeTab.getAttribute('aria-selected')).toBe('true');
  expect(await chatTab.count()).toBe(0);
  expect(await center.isVisible()).toBe(true);
  await home.getByText('研究项目 B',{exact:true}).waitFor()
  await page.evaluate(()=>window.pendingFixture.openSurface('browser'))
  await chatTab.waitFor({state:'visible'});
  const right=page.locator('#right textarea');
  await right.waitFor({state:'visible'});
  await right.fill('切换应用后回到首页');
  await page.evaluate(()=>window.pendingFixture.openSurface('image-factory'));
  await page.evaluate(()=>window.pendingFixture.openSurface('knowledge'));
  if(action==='back')await page.getByRole('button',{name:'返回工作区'}).click();
  else await page.evaluate(()=>document.dispatchEvent(new CustomEvent('sherlock:sidebar-home-opened')));
  await home.waitFor({state:'visible',timeout:3000}).catch(async error=>{
   const center=await page.locator('#app').evaluate(node=>({phase:node.firstElementChild?.dataset.phase,outer:node.outerHTML.slice(0,500),surface:document.body.dataset.workspaceSurface}));
   throw new Error(JSON.stringify({center,errors}),{cause:error});
  });
  await center.waitFor({state:'visible'});
  expect(await center.inputValue()).toBe('切换应用后回到首页');
  expect(await center.isEditable()).toBe(true);
  expect(await home.getByText('研究项目 B',{exact:true}).count()).toBe(1);
  expect(await right.count()).toBe(0);
  expect(await chatTab.count()).toBe(0);
  expect(await filesTab.isVisible()).toBe(true);
  expect(await page.evaluate(()=>document.body.dataset.odysseyGlobalRightOpen)).toBe('true');
  expect(await page.evaluate(()=>window.pendingFixture.events)).toEqual([]);
  await home.getByRole('button',{name:'发送消息',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.pendingFixture.events)).toEqual([
   {type:'create',workspaceId:'B'},{type:'open',id:'new-session'},{type:'send',text:'切换应用后回到首页',images:[]},
  ]);
  expect(errors).toEqual([]);
 } finally { await page.close() }
},15000)

it('keeps Work drafts while automatic file tab activation hides the focused composer from accessibility clients', async () => {
 const page=await browser.newPage({viewport:{width:1380,height:900}})
 try {
  page.setDefaultTimeout(4500)
  await page.route('http://workspace.test/focused-work',route=>route.fulfill({
   contentType:'text/html',
   body:'<style>'+css+'body{margin:0}#app{height:100vh;width:1000px}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>'
  }))
  await page.goto('http://workspace.test/focused-work')
  await page.evaluate(value=>window.pendingInput={...value,recentWorkspaceId:'A',verifyRightProject:true,verifyHistory:true},input)
  await page.addScriptTag({content:script})
  const right=page.locator('#right'),files=right.locator('[role=tab]').filter({hasText:'文件'}),work=right.getByRole('tab',{name:'工作',exact:true})
  await files.waitFor()
  await page.evaluate(()=>window.pendingFixture.openSurface('browser'))
  await work.click()
  const panel=right.locator('[data-research-conversation-panel]'),field=panel.locator('textarea')
  const draft='切换面板保留待发送内容'
  const cdp=await page.context().newCDPSession(page),warnings=[]
  cdp.on('Log.entryAdded',({entry})=>{if(/Blocked aria-hidden/.test(entry.text))warnings.push(entry.text)})
  await cdp.send('Log.enable')
  await cdp.send('Accessibility.enable')
  const exposed=async()=>(await cdp.send('Accessibility.getFullAXTree')).nodes.some(node=>
   !node.ignored&&node.role?.value==='textbox'&&node.value?.value===draft)
  await field.fill(draft)
  expect(await field.evaluate(el=>el===document.activeElement)).toBe(true)
  await expect.poll(exposed).toBe(true)
  // Chromium can warn only once per root. Observe the actual transition as well.
  await panel.evaluate(el=>{
   window.hidFocusedComposer=false
   const observer=new MutationObserver(()=>{
    if (el.getAttribute('aria-hidden')==='true' && el.contains(document.activeElement))
      window.hidFocusedComposer=true
   })
   observer.observe(el,{attributes:true,attributeFilter:['aria-hidden']})
  })
  // Automatic steps activate tabs without a preceding pointerdown to move focus.
  await files.evaluate(el=>el.click())
  await expect.poll(()=>panel.evaluate(el=>el.inert&&!el.contains(document.activeElement))).toBe(true)
  await expect.poll(exposed).toBe(false)
  expect(await page.evaluate(()=>window.hidFocusedComposer)).toBe(false)
  expect(await field.inputValue()).toBe(draft)
  await work.click()
  await expect.poll(exposed).toBe(true)
  expect(await field.inputValue()).toBe(draft)
  expect(await page.evaluate(()=>window.pendingFixture.events)).toEqual([])
  expect(warnings).toEqual([])
 } finally { await page.close() }
},15000)

it.each(['browser','scheduled','integrations'])('shows the right-hand Work tab in %s and hides it when an opened session returns to ordinary chat', async surface => {
 const page = await browser.newPage({ viewport: { width: 1380, height: 900 } });
 try {
  page.setDefaultTimeout(4500)
  await page.route('http://workspace.test/chat-panel', route => route.fulfill({
   contentType: 'text/html',
   body: '<style>' + css + 'body{margin:0}#app{height:100vh;width:1000px}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>'
  }));
  await page.goto('http://workspace.test/chat-panel');
  await page.evaluate(input => window.pendingInput = { ...input, recentWorkspaceId: 'A', verifyRightProject: true, verifyHistory: true }, input);
  await page.addScriptTag({ content: script });
  const right = page.locator('#right');
  const chatTab = right.getByRole('tab', { name: '工作', exact: true });
  const filesTab = right.locator('[role=tab]').filter({ hasText: '文件' });
  await filesTab.waitFor();
  expect(await chatTab.count()).toBe(0);
  await page.evaluate(surface => window.pendingFixture.openSurface(surface),surface);
  await chatTab.waitFor();
  await filesTab.click();
  await page.getByRole('button', { name: '返回工作区' }).click();
  await chatTab.waitFor({ state: 'detached' });
  expect(await filesTab.getAttribute('aria-selected')).toBe('true');
  expect(await page.locator('#app textarea').count()).toBe(1);
 } finally { await page.close(); }
}, 15000);

it('opens the native command menu for a selected browser project without sending the draft', async () => {
 const page=await browser.newPage({viewport:{width:1180,height:800}});
 page.setDefaultTimeout(5000);
 try {
  await page.route('http://127.0.0.1/right-project-command',route=>route.fulfill({contentType:'text/html',body:'<meta charset="utf-8">'}));
  await page.goto('http://127.0.0.1/right-project-command');
  await page.setContent('<style>'+css+'#app{height:100vh;width:790px}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>');
  await page.evaluate(value=>{window.pendingInput={...value,recentWorkspaceId:'A',verifyRightProject:true,verifyRightCommand:true}},input);
  await page.addScriptTag({content:script});
  await page.evaluate(()=>{document.body.dataset.browserActiveTab='tab-1';window.pendingFixture.openSurface('browser')});
  const right=page.locator('#right');
  await right.locator('.pXSMma_workspace').click();
  await page.getByText('研究项目 B',{exact:true}).click();
  const pending=right.locator('.sRp_composer textarea');
  await pending.fill('保留浏览器草稿');
  const events=()=>page.evaluate(()=>window.pendingFixture.events);
  expect(await events()).toEqual([]);
  await right.getByRole('button',{name:'命令',exact:true}).click();
  const project=right.locator('[data-mounted-project=new-session]');
  await project.waitFor();
  expect(await page.evaluate(()=>window.pendingFixture.right.getSnapshot())).toBeUndefined();
  const opened=[{type:'create',workspaceId:'B'},{type:'view',id:'new-session',view:'chat'},{type:'open',id:'new-session'}];
  expect(await events()).toEqual(opened);
  await page.evaluate(()=>window.pendingFixture.readySession());
  await project.getByRole('listbox').getByRole('option').first().waitFor({state:'visible'});
  expect(await project.locator('textarea').inputValue()).toBe('保留浏览器草稿');
  expect(await events()).toEqual(opened);
  expect(await page.evaluate(()=>document.body.dataset.workspaceSurface)).toBe('browser');
 } finally { await page.close() }
},15000);

it('acknowledges Enter immediately while the first image chat is still creating its session', async () => {
 const page=await browser.newPage({viewport:{width:1180,height:800}})
 try {
  await page.route('http://127.0.0.1/image-first', route=>route.fulfill({contentType:'text/html',body:
   '<style>'+css+'#app{height:100vh;width:66%}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>'}))
  await page.goto('http://127.0.0.1/image-first')
  await page.evaluate(value=>{window.pendingInput={...value,recentWorkspaceId:'A',
   beforeCreate:()=>new Promise(resolve=>{window.releaseFirstImageSession=resolve})}},input)
  await page.addScriptTag({content:script})
  await page.evaluate(()=>window.pendingFixture.openSurface('image-factory'))
  const composer=page.locator('#right textarea')
  await composer.fill('第一张自定义海报')
  await composer.press('Enter')
  const receipt=page.locator('#right [data-image-submission-status]')
  await receipt.waitFor()
  expect(await page.evaluate(()=>window.pendingFixture.current.current)).toBeUndefined()
  await page.evaluate(()=>window.releaseFirstImageSession())
  await expect.poll(()=>page.evaluate(()=>window.pendingFixture.events.filter(event=>event.type==='send'))).toEqual([
   {type:'send',text:'第一张自定义海报',images:[]}
  ])
  await receipt.waitFor({state:'hidden'})
 } finally {await page.close()}
},12000)

it('shows image chat admission, restores a custom canvas ratio and outlines only the base pixels', async () => {
 const page = await browser.newPage({viewport:{width:1680,height:920}})
 const errors = []
 page.on('pageerror', error => errors.push(error.message))
 page.setDefaultTimeout(5000)
 try {
  await page.route('http://127.0.0.1/image-feedback', route => route.fulfill({contentType:'text/html', body:
   '<style>'+css+'body{margin:0}#app{height:100vh;width:1200px}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>'}))
  await page.goto('http://127.0.0.1/image-feedback')
  await page.evaluate(value => {window.pendingInput={...value,recentWorkspaceId:'A',verifyRightProject:true,realImageTabs:true}},input)
  await page.addScriptTag({content:script})
  await page.evaluate(() => window.pendingFixture.openSurface('image-factory'))
  const surface = page.locator('.image-factory')
  await surface.locator('.if-top .if-task-add:enabled').waitFor()
  expect(await surface.locator('.if-top [role=tab], .if-top [role=tablist]').count()).toBe(0)
  // Keep native admission pending while the mounted right composer paints.
  await page.evaluate(() => {
   const {current, imageFactory}=window.pendingFixture
   const session={sessionId:current.current, prompt:()=>new Promise(resolve=>{window.admitImageMessage=()=>resolve({ok:true})})}
   window.imageMessage=imageFactory.prompt(session,[{type:'text',text:'只讨论构图，不要出图。'}],'queue')
  })
  const receipt=page.locator('#right [data-image-submission-status]')
  await receipt.waitFor()
  expect(await receipt.innerText()).toContain('正在发送')
  await page.evaluate(() => {window.admitImageMessage();return window.imageMessage})
  await receipt.waitFor({state:'hidden'})
  const png=await page.evaluate(() => {
   const canvas=document.createElement('canvas');canvas.width=257;canvas.height=389
   canvas.getContext('2d').fillRect(0,0,257,389)
   return canvas.toDataURL().split(',')[1]
  })
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),
   surface.getByRole('button',{name:'导入图片',exact:true}).click()])
  await chooser.setFiles({name:'自定义海报.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')})
  const readout=surface.locator('.if-canvas-readout')
  await expect.poll(()=>readout.textContent()).toContain('257 × 389')
  const ratio=surface.getByRole('button',{name:'画布比例',exact:true})
  await ratio.click()
  await page.getByRole('menu',{name:'画布比例'}).getByText('16:9',{exact:true}).click()
  await expect.poll(()=>readout.textContent()).toContain('1600 × 900')
  const image=surface.locator('.if-image-layer')
  await image.click()
  const outline=surface.locator('[data-selected-layer-outline]')
  expect(await outline.boundingBox()).toEqual(await image.boundingBox())
  expect((await outline.boundingBox()).width).toBeLessThan((await surface.locator('.if-raster').boundingBox()).width)
  await surface.locator('.if-stage-scroll').click({position:{x:4,y:4}})
  await outline.waitFor({state:'hidden'})
  await surface.locator('[data-drawer-tab=layers]').click()
  await surface.locator('.if-layer-name').filter({hasText:'图片'}).click()
  expect(await outline.boundingBox()).toEqual(await image.boundingBox())
  await ratio.click()
  await page.getByRole('menu',{name:'画布比例'}).getByText('原比例',{exact:true}).click()
  await expect.poll(()=>readout.textContent()).toContain('257 × 389')
  await page.evaluate(()=>document.dispatchEvent(new CustomEvent('sherlock:image-factory-task-error',{detail:{message:'示例提示'}})))
  const notice=await surface.locator('.if-toast').boundingBox(),header=await surface.locator('.if-top').boundingBox()
  expect(Math.abs(notice.x+notice.width/2-header.x-header.width/2)).toBeLessThan(1)
  expect(notice.y-header.y-header.height).toBeCloseTo(8,0)
  expect(errors).toEqual([])
 } finally {await page.close()}
},16000)

it('switches image tasks through sidebar history without a tab strip and restores each project and draft', async () => {
 const page=await browser.newPage({viewport:{width:1180,height:800}}), errors=[];
 page.setDefaultTimeout(5000);
 page.on('pageerror',error=>errors.push(error.message));
 try {
  await page.route('http://127.0.0.1/right-project',route=>route.fulfill({contentType:'text/html',body:'<meta charset="utf-8"><body></body>'}));
  await page.goto('http://127.0.0.1/right-project');
  await page.setContent('<style>'+css+'body{margin:0}#app{height:100vh;width:790px}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>');
  await page.evaluate(value=>{window.pendingInput={...value,recentWorkspaceId:'A',verifyRightProject:true,realImageTabs:true}},input);
  await page.addScriptTag({content:script});
  expect(errors).toEqual([]);
  const composer=page.locator('#right [data-odyssey-composer-project]');
  const picker=composer.locator('.pXSMma_workspace');
  await page.evaluate(()=>window.pendingFixture.openSurface('image-factory'));
  await picker.getByText('研究项目 A',{exact:true}).waitFor().catch(async error=>{
   throw Error(JSON.stringify({errors,center:(await page.locator('#app').innerText()).slice(0,500),right:(await page.locator('#right').innerText()).slice(0,500)}),{cause:error})
  });
  const surface=page.locator('.image-factory');
  const header=surface.locator('.if-top');
  const add=header.getByRole('button',{name:'新建图片任务',exact:true});
  const stage=surface.locator('[data-image-canvas-session]');
  const owner=()=>stage.getAttribute('data-image-canvas-session');
  const noTabs=async()=>{
   expect(await header.locator('[role=tab], [role=tablist], .eb-tab-switcher, .eb-tab-scroll').count()).toBe(0);
   expect(await add.isVisible()).toBe(true);
   expect(await header.locator('.if-more').isVisible()).toBe(true);
  };
  const restore=async id=>{
   await page.evaluate(sessionId=>{
    window.pendingFixture.openExisting(sessionId);
    document.dispatchEvent(new CustomEvent('sherlock:image-factory-restore-history',{detail:{sessionId}}));
   },id);
   await expect.poll(owner).toBe(id);
  };
  await add.waitFor();
  await noTabs();
  const pick=async project=>{
   await picker.click();
   const option=page.getByRole('menuitem',{name:project,exact:true});
   await option.press('Enter');
   await picker.getByText(project,{exact:true}).waitFor();
  };
  await composer.locator('textarea').fill('第一张图的草稿');
  await pick('研究项目 B');
  const first=await owner();
  await noTabs();
  expect(await composer.locator('textarea').inputValue()).toBe('第一张图的草稿');

  await add.click();
  await expect.poll(owner).not.toBe(first);
  await pick('研究项目 A');
  const second=await owner();
  expect(second).not.toBe(first);
  await noTabs();
  await composer.locator('textarea').fill('第二张图的草稿');
  await restore(first);
  await picker.getByText('研究项目 B',{exact:true}).waitFor();
  expect(await composer.locator('textarea').inputValue()).toBe('第一张图的草稿');
  await restore(second);
  await picker.getByText('研究项目 A',{exact:true}).waitFor();
  expect(await composer.locator('textarea').inputValue()).toBe('第二张图的草稿');
  await noTabs();
  await header.evaluate(bar=>{
   const panel=document.createElement('button');
   panel.dataset.odysseyPanelEntry='right';
   panel.setAttribute('aria-expanded','false');
   const rect=bar.getBoundingClientRect();
   panel.style.cssText='position:fixed;width:32px;height:32px;top:'+rect.top+'px;left:'+(rect.right-42)+'px';
   document.body.append(panel);
   window.dispatchEvent(new Event('sherlock:global-right-panel-state'));
  });
  await expect.poll(()=>header.evaluate(bar=>{
   const create=bar.querySelector('.if-task-add').getBoundingClientRect();
   const more=bar.querySelector('.if-more').getBoundingClientRect();
   const panel=document.querySelector('[data-odyssey-panel-entry=right][aria-expanded=false]').getBoundingClientRect();
   return create.right<=more.left && more.right<=panel.left;
  })).toBe(true);
  expect(await page.evaluate(()=>document.body.dataset.workspaceSurface)).toBe('image-factory');
  expect(errors).toEqual([]);
 } finally { await page.close() }
},16000);

it('retains the session project for top-bar mode changes and still follows the manual default via the app rail', async () => {
 const page=await browser.newPage({viewport:{width:1280,height:830}}),errors=[]
 page.on('pageerror',error=>errors.push(error.message))
 try {
  await page.route('http://127.0.0.1/topbar-project',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8>'}))
  await page.goto('http://127.0.0.1/topbar-project')
  await page.setContent('<style>'+css+'#app{height:100vh;width:66%}#right{position:fixed;right:10px;top:10px;bottom:10px;width:32%;max-width:340px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>')
  await page.evaluate(input=>{window.pendingInput={...input,recentWorkspaceId:'A',verifyRightProject:true}},input)
  await page.addScriptTag({content:script})
  await page.evaluate(()=>window.pendingFixture.openSurface('browser'))
  const chip=page.locator('#right [data-odyssey-composer-project] .pXSMma_workspace')
  await chip.getByText('研究项目 A',{exact:true}).waitFor()
  await page.evaluate(()=>window.pendingFixture.record.selectWorkspace('B'))
  for(const mode of ['image-factory','knowledge','browser']) {
   await page.evaluate(mode=>{
    document.body.dataset.sessionWorkspaceSwitch=window.pendingFixture.current.current
    window.pendingFixture.openSurface(mode)
   },mode)
   await chip.getByText('研究项目 A',{exact:true}).waitFor()
   expect(await page.evaluate(()=>window.pendingFixture.current.current)).toBe('existing-canvas')
  }
  await page.evaluate(()=>{
   delete document.body.dataset.sessionWorkspaceSwitch
   window.pendingFixture.openSurface('image-factory')
  })
  await chip.getByText('研究项目 A',{exact:true}).waitFor()
  await page.evaluate(()=>window.pendingFixture.openSurface('knowledge'))
  await chip.getByText('研究项目 B',{exact:true}).waitFor()
  expect(await page.evaluate(()=>window.pendingFixture.events)).toEqual([])
  expect(errors).toEqual([])
 } finally { await page.close() }
},15000)

it('keeps the research welcome and shows the chosen right project in the picker', async () => {
 const page=await browser.newPage({viewport:{width:1180,height:800}})
 page.setDefaultTimeout(4500)
 try {
  await page.route('http://127.0.0.1/research-project-destination',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}))
  await page.goto('http://127.0.0.1/research-project-destination')
  await page.setContent('<style>'+css+'#app{height:100vh;width:66%}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>')
  await page.evaluate(input=>{window.pendingInput={...input,recentWorkspaceId:'A',verifyRightProject:true,initialView:'research'}},input)
  await page.addScriptTag({content:script})
  const right=page.locator('#right')
  const welcome=right.locator('[data-mode-welcome=research]')
  await welcome.waitFor()
  await right.locator('.pXSMma_workspace').click()
  await page.getByText('研究项目 B',{exact:true}).click()
  await right.locator('.pXSMma_workspace').getByText('研究项目 B',{exact:true}).waitFor()
  expect(await welcome.isVisible()).toBe(true)
  expect(await page.evaluate(()=>window.pendingFixture.current.current)).toBe('existing-canvas')
  expect(await page.evaluate(()=>window.pendingFixture.initialized)).toEqual([])
 } finally { await page.close() }
})

it('restores the chosen project and unsent text separately for each browser tab', async () => {
 const page=await browser.newPage({viewport:{width:1180,height:800}})
 page.setDefaultTimeout(4500)
 try {
  await page.route('http://127.0.0.1/browser-tab-project',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}))
  await page.goto('http://127.0.0.1/browser-tab-project')
  await page.setContent('<style>'+css+'#app{height:100vh;width:66%}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>')
  await page.evaluate(input=>{window.pendingInput={...input,recentWorkspaceId:'A',verifyRightProject:true}},input)
  await page.addScriptTag({content:script})
  const switchTab=id=>page.evaluate(tabId=>{
   document.body.dataset.browserActiveTab=tabId
   document.dispatchEvent(new CustomEvent('sherlock:browser-active-tab-change',{detail:{tabIds:['one','two']}}))
   window.pendingFixture.openSurface('browser')
  },id)
  const right=page.locator('#right')
  const picker=right.locator('.pXSMma_workspace')
  const field=right.locator('textarea')
  await switchTab('one')
  await picker.getByText('研究项目 A',{exact:true}).waitFor()
  await expect.poll(()=>page.evaluate(()=>({
   tab:window.pendingFixture.right.getSnapshot()?.tabId,
   workspace:window.pendingFixture.right.getSnapshot()?.workspaceId
  }))).toEqual({tab:'one',workspace:'A'})
  await field.fill('第一个网页的草稿')
  await switchTab('two')
  await expect.poll(()=>field.inputValue()).toBe('')
  await picker.click()
  await page.getByText('研究项目 B',{exact:true}).click()
  await picker.getByText('研究项目 B',{exact:true}).waitFor()
  expect(await page.evaluate(()=>window.pendingFixture.current.current)).toBe('existing-canvas')
  await switchTab('one')
  await picker.getByText('研究项目 A',{exact:true}).waitFor()
  await expect.poll(()=>field.inputValue()).toBe('第一个网页的草稿')
  await switchTab('two')
  await picker.getByText('研究项目 B',{exact:true}).waitFor()
  await expect.poll(()=>field.inputValue()).toBe('')
  expect(await page.evaluate(()=>window.pendingFixture.events)).toEqual([])
  await field.fill('第二个网页的消息')
  await right.getByRole('button',{name:'发送消息',exact:true}).click()
  await expect.poll(()=>page.evaluate(()=>window.pendingFixture.events)).toEqual([
   {type:'create',workspaceId:'B'},{type:'view',id:'new-session',view:'chat'},
   {type:'open',id:'new-session'},{type:'send',text:'第二个网页的消息',images:[]}
  ])
 } finally { await page.close() }
},15000)

it('inherits the visible workspace from the app rail even when the last manual project differs', async () => {
 const page=await browser.newPage({viewport:{width:1380,height:900}})
 try {
  await page.route('http://127.0.0.1/sidebar-project',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8>'}))
  await page.goto('http://127.0.0.1/sidebar-project')
  await page.setContent('<style>'+css+'#app{height:100vh;width:66%}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>')
  await page.evaluate(input=>{
   window.pendingInput={...input,recentWorkspaceId:'B',verifyRightProject:true}
  },input)
  await page.addScriptTag({content:script})
  await page.evaluate(()=>window.pendingFixture.record.selectWorkspace('B'))
  expect(await page.evaluate(()=>window.pendingFixture.sidebarWorkspace.current())).toBe('A')
  const picker=page.locator('#right .pXSMma_workspace')
  await page.evaluate(()=>window.pendingFixture.openViaRail('browser'))
  await picker.getByText('研究项目 A',{exact:true}).waitFor()
  await page.evaluate(()=>window.pendingFixture.openViaRail('image-factory'))
  await picker.getByText('研究项目 A',{exact:true}).waitFor()
  expect(await page.evaluate(()=>window.pendingFixture.current.current)).toBe('existing-canvas')
  expect(await page.evaluate(()=>window.pendingFixture.events)).toEqual([])
 } finally { await page.close() }
},15000)

it('shows the app factory welcome in the native empty chat when the workspace opens and changes mode',async()=>{
 const page=await browser.newPage({viewport:{width:1180,height:800}})
 try{
  await page.route('http://workspace.test/',route=>route.fulfill({contentType:'text/html',body:'<style>'+css+'#app{height:100vh;width:64%}#right{position:fixed;right:10px;top:10px;bottom:10px;width:320px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body"></div></aside>'}))
  await page.goto('http://workspace.test/')
  await page.evaluate(value=>{window.pendingInput={...value,recentWorkspaceId:'A',verifyModeWelcome:true}},input)
  await page.addScriptTag({content:script})
  await page.evaluate(()=>window.pendingFixture.openSurface('app-factory'))
  const right=page.locator('#right')
  await right.getByRole('button',{name:'创建打砖块游戏'}).waitFor()
  expect(await right.locator('[data-mode-welcome] button').count()).toBe(3)
  const field=right.locator('textarea')
  await field.fill('已有需求')
  const roll=prompt=>page.evaluate(prompt=>window.dispatchEvent(new CustomEvent('sherlock:mode-quick-prompt',{
   detail:{mode:'app-factory',action:'random-inspiration',pending:true,prompt}
  })),prompt)
  await roll('请做一个会议计时器。')
  await expect.poll(()=>field.inputValue()).toBe('已有需求\n请做一个会议计时器。')
  await roll('请做一个旅行分账本。')
  await expect.poll(()=>field.inputValue()).toBe('已有需求\n请做一个旅行分账本。')
  await expect.poll(()=>field.evaluate(node=>node===document.activeElement&&node.selectionStart===node.value.length)).toBe(true)
  await field.pressSequentially('123')
  await roll('请做一个习惯日历。')
  await expect.poll(()=>field.inputValue()).toBe('已有需求\n请做一个旅行分账本。123\n请做一个习惯日历。')
  expect(await page.evaluate(()=>window.pendingFixture.events.filter(event=>event.type==='send'))).toEqual([])
  await page.evaluate(()=>{document.body.dataset.appFactoryAppId='factory-app-published'})
  await right.getByRole('button',{name:'介绍这个应用'}).waitFor()
  await page.evaluate(()=>window.pendingFixture.openSurface('browser'))
  await right.locator('[data-mode-welcome="app-factory-run"]').waitFor({state:'detached'})
 }finally{await page.close()}
},15000)

it.each([true,false])('edits browser and knowledge suggestions in the visible right composer (has an existing session: %s)',async hasOwner=>{
 const page=await browser.newPage({viewport:{width:1180,height:800}})
 const errors=[]
 page.on('pageerror',error=>errors.push(error.message))
 page.setDefaultTimeout(4000)
 try{
  await page.route('http://workspace.test/welcome',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><title>工作区对话</title><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>'}))
  await page.goto('http://workspace.test/welcome')
  await page.addStyleTag({content:css+'#app{height:100vh;width:66%}#right{position:fixed;right:10px;top:10px;bottom:10px;width:360px}'})
  await page.addStyleTag({content:await readFile('src/preload/spreadsheet/view.css','utf8')})
  await page.evaluate(({input,hasOwner})=>{
   window.pendingInput={...input,recentWorkspaceId:'A',verifyModeWelcome:true,verifyRightProject:hasOwner}
   window.addEventListener('sherlock:mode-quick-prompt',event=>{window.lastWelcomePrompt=event.detail})
  },{input,hasOwner})
  await page.addScriptTag({content:script})
  const right=page.locator('#right'),field=right.locator('textarea')
  const open=(mode,tab)=>page.evaluate(({mode,tab})=>{
   if(tab){
    document.body.dataset.browserActiveTab=tab
    document.dispatchEvent(new CustomEvent('sherlock:browser-active-tab-change',{detail:{tabIds:['first','second']}}))
   }
   window.pendingFixture.openSurface(mode)
  },{mode,tab})
  const shortcuts={
   browser:[['总结当前页面','概括主要内容'],['帮我填写表单','留给我核对'],['提取页面表格','保留表头、单位和行列顺序']],
   knowledge:[['查找主题资料','主题相关的资料'],['比较两份资料','共同点、主要差异'],['汇总要点与来源','注明对应的文件和出处']]
  }
  const fillExamples=async mode=>{
   const welcome=right.locator('[data-mode-welcome="'+mode+'"]')
   await welcome.waitFor()
   expect(await right.locator('[data-mode-welcome]').count()).toBe(1)
   expect(await welcome.getByRole('button').allTextContents()).toEqual(shortcuts[mode].map(([label])=>label))
   for(const [label,fragment] of shortcuts[mode]){
    await field.fill('我的草稿')
    await welcome.getByRole('button',{name:label,exact:true}).click()
    await expect.poll(()=>field.inputValue()).toContain('我的草稿\n请')
    expect(await field.inputValue()).toContain(fragment)
    await expect.poll(()=>field.evaluate(node=>node===document.activeElement)).toBe(true)
    await page.keyboard.insertText('（补充）')
    expect(await field.inputValue()).toContain('（补充）')
   }
   return field.inputValue()
  }
  await open('browser','first')
  const browserDraft=await fillExamples('browser')
  const stale=await page.evaluate(()=>window.lastWelcomePrompt)
  await open('browser','second')
  await expect.poll(()=>page.evaluate(()=>window.pendingFixture.right.getSnapshot()?.tabId)).toBe('second')
  await page.evaluate(detail=>window.dispatchEvent(new CustomEvent('sherlock:mode-quick-prompt',{detail})),stale)
  expect(await field.inputValue()).toBe('')
  await open('knowledge')
  const knowledgeDraft=await fillExamples('knowledge')
  await page.evaluate(detail=>window.dispatchEvent(new CustomEvent('sherlock:mode-quick-prompt',{detail})),stale)
  expect(await field.inputValue()).toBe(knowledgeDraft)
  await page.evaluate(()=>{document.documentElement.dataset.odysseyLocale='en'})
  await right.getByRole('button',{name:'Compare two documents'}).click()
  expect(await field.inputValue()).toContain('Compare two documents in my knowledge base.')
  await open('browser','first')
  await right.getByRole('button',{name:'Summarize this page'}).waitFor()
  expect(await field.inputValue()).toBe(browserDraft)
  await right.getByRole('button',{name:'Extract a table'}).click()
  expect(await field.inputValue()).toContain('Keep the headings, units, and row and column order.')
  expect(await page.evaluate(()=>window.pendingFixture.events)).toEqual([])
  expect(await page.title()).toBe('工作区对话')
  expect(errors).toEqual([])
 }finally{await page.close()}
},20000)

it.each([true,false])('switches the new chat right welcome with top-bar project modes (has an existing blank session: %s)', async hasOwner => {
 const page=await browser.newPage({viewport:{width:1380,height:900}}),errors=[]
 page.setDefaultTimeout(3500)
 page.on('pageerror',error=>errors.push(error.message))
 try {
  await page.route('http://workspace.test/project-welcome',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8>'}))
  await page.goto('http://workspace.test/project-welcome')
  await page.setContent('<style>'+css+'#app{height:100vh;width:66%}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>')
  await page.addStyleTag({content:await readFile('src/preload/spreadsheet/view.css','utf8')})
  await page.evaluate(({input,hasOwner})=>{window.pendingInput={...input,recentWorkspaceId:'A',verifyRightProject:hasOwner,verifyModeWelcome:true}}, {input,hasOwner})
  await page.addScriptTag({content:script})
  const right=page.locator('#right'),field=right.locator('textarea')
  for(const [app,mode,label,content] of [
   ['research','research','搭建行业研究看板','请围绕我指定的行业搭建研究看板'],
   ['note','notes','整理会议纪要','请根据我提供的会议记录'],
   ['spreadsheet','spreadsheet','制作消费行业可比估值表','消费'],
   ['presentation','presentation','起草季度经营汇报','起草一份季度经营汇报']
  ]){
   await page.evaluate(app=>window.pendingFixture.openSurface('app-welcome',app),app)
   const welcome=right.locator('[data-mode-welcome="'+mode+'"]')
   await welcome.waitFor()
   expect(await right.locator('[data-mode-welcome]').count()).toBe(1)
   expect(await right.locator('.pXSMma_headline').count()).toBe(0)
   expect(await field.count()).toBe(1)
   const gap=await right.locator('[data-composer-card]').evaluate(card=>card.closest('#right').getBoundingClientRect().bottom-card.getBoundingClientRect().bottom)
   expect(gap).toBeGreaterThanOrEqual(0)
   expect(gap).toBeLessThan(24)
   await welcome.getByRole('button',{name:label,exact:true}).click()
   await expect.poll(()=>field.inputValue()).toMatch(new RegExp(content))
   await field.fill('')
   expect(await page.evaluate(()=>window.pendingFixture.current.current)).toBe(hasOwner?'existing-canvas':undefined)
  }
  expect(errors).toEqual([])
 } finally { await page.close() }
},15000)

it.each(['research','browser','knowledge','app-factory','app-welcome'])('continues the saved right-hand conversation in %s without a project selector', async mode => {
 const page=await browser.newPage({viewport:{width:1380,height:900}}),errors=[]
 page.setDefaultTimeout(3500)
 page.on('pageerror',error=>errors.push(error.message))
 try {
  await page.route('http://127.0.0.1/right-history',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8>'}))
  await page.goto('http://127.0.0.1/right-history')
  await page.setContent('<style>'+css+'#app{height:100vh;width:66%}#right{position:fixed;right:10px;top:10px;bottom:10px;width:340px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>')
  const surface=mode!=='research'
  await page.evaluate(({input,mode,surface})=>{window.pendingInput={...input,recentWorkspaceId:'B',verifyRightProject:true,verifyHistory:true,initialView:surface?'chat':mode}}, {input,mode,surface})
  await page.addScriptTag({content:script})
  if(surface) await page.evaluate(mode=>window.pendingFixture.openSurface(mode,mode==='app-welcome'?'research':undefined),mode)
  const right=page.locator('#right')
  const composer=right.locator('textarea')
  await composer.waitFor().catch(async error=>{
   throw Error(JSON.stringify({errors,center:(await page.locator('#app').innerText()).slice(0,500),right:(await right.innerText()).slice(0,500)}),{cause:error})
  })
  await right.getByText('已有消息',{exact:true}).waitFor()
  expect(await right.locator('[data-odyssey-composer-workspace]').count()).toBe(0)
  expect(await right.locator('[data-mode-welcome]').count()).toBe(0)
  expect(await page.evaluate(()=>window.pendingFixture.right.getSnapshot())).toBeUndefined()
  await composer.fill('继续补充之前的内容')
  await right.getByRole('button',{name:'发送消息',exact:true}).click()
  expect(await page.evaluate(()=>window.pendingFixture.events)).toEqual([
   {type:'continue',id:'existing-canvas',text:'继续补充之前的内容'}
  ])
  expect(await page.evaluate(()=>window.pendingFixture.current.current)).toBe('existing-canvas')
  expect(errors).toEqual([])
 } finally { await page.close() }
},15000)

const projectModes = ['image-factory','browser','knowledge','notes','spreadsheet','research'];
it.each(projectModes.flatMap(mode=>[false,true].map(dark=>({mode,dark}))))(
 'keeps the active $mode page when changing or clearing the right project (dark: $dark)',
 async ({mode,dark}) => {
  const page=await browser.newPage({viewport:{width:dark?1380:1040,height:830}}),errors=[];
  page.setDefaultTimeout(4500);
  page.on('pageerror',error=>errors.push(error.message));
  try {
   await page.route('http://127.0.0.1/right-project-mode',route=>route.fulfill({contentType:'text/html',body:'<meta charset="utf-8"><body></body>'}));
   await page.goto('http://127.0.0.1/right-project-mode');
   await page.setContent('<style>'+css+'body{margin:0}#app{height:100vh;width:66%}#right{position:fixed;right:10px;top:10px;bottom:10px;width:32%;max-width:340px}</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right" class="t8lSSG_panel"><div id="right-body" class="t8lSSG_panelBody"></div></aside>');
   const image=mode==='image-factory';
   const app=['image-factory','browser','knowledge'].includes(mode);
   await page.evaluate(({input,mode,dark,app})=>{
    document.body.toggleAttribute('data-ds-dark-theme',dark);
    window.pendingInput={...input,recentWorkspaceId:'A',verifyRightProject:true,realImageTabs:mode==='image-factory',initialView:app?'chat':mode};
   },{input,mode,dark,app});
   await page.addScriptTag({content:script});
   if(app)await page.evaluate(mode=>window.pendingFixture.openSurface(mode),mode);

   const seat=page.locator('#right [data-odyssey-composer-project]');
   const chip=seat.locator('.pXSMma_workspace');
   await chip.getByText('研究项目 A',{exact:true}).waitFor();
   const center=()=>page.evaluate(()=>({
    owner:window.pendingFixture.current.current,
    application:document.body.dataset.workspaceSurface,
    page:document.querySelector('#app [data-odyssey-page]')?.dataset.odysseyPage
   }));
   if(image)await expect.poll(async()=>(await center()).owner).toMatch(/^image-task-/);
   const original=await center();
   await chip.click();
   const project=page.getByRole('menuitem',{name:'研究项目 B',exact:true});
   if(image)await project.press('Enter');else await project.click();
   await chip.getByText('研究项目 B',{exact:true}).waitFor();
   expect(await seat.locator('[data-right-project-draft-hint]').count()).toBe(0);
   await expect.poll(center).toEqual({...original,owner:image?expect.stringMatching(/^image-task-/):original.owner});
   const firstOwner=(await center()).owner;
   expect(await seat.locator('textarea').isEditable()).toBe(true);
   expect(await seat.locator('[data-note-context-anchor]').count()).toBe(0);
   expect(await seat.evaluate(el=>{
    const bounds=el.getBoundingClientRect(),pane=el.closest('#right').getBoundingClientRect();
    return bounds.left>=pane.left&&bounds.right<=pane.right+1&&el.scrollWidth<=el.clientWidth+1;
   })).toBe(true);
   await chip.click();
   const standalone=page.getByRole('menuitem',{name:'不在项目中工作',exact:true});
   if(image)await standalone.press('Enter');else await standalone.click();
   await chip.getByText('选择项目',{exact:true}).waitFor();
   expect(await seat.locator('[data-right-project-draft-hint]').count()).toBe(0);
   const events=await page.evaluate(()=>window.pendingFixture.events);
   if(image){
    const nextOwner=(await center()).owner;
    expect(nextOwner).not.toBe(firstOwner);
    expect(await center()).toEqual({...original,owner:nextOwner});
    expect(await page.locator('.image-factory .if-top [role=tab]').count()).toBe(0);
    expect(await page.locator('.image-factory [data-image-canvas-session]').getAttribute('data-image-canvas-session')).toBe(nextOwner);
    expect(events.filter(event=>event.type==='create')).toEqual([
     {type:'create',sessionId:original.owner,workspaceId:'A'},
     {type:'create',sessionId:firstOwner,workspaceId:'B'},{type:'create',sessionId:nextOwner,cwd:'/tmp/standalone/outputs'},
    ]);
    expect(errors).toEqual([]);
    return;
   }
   await expect.poll(center).toEqual(original);
   expect(await page.evaluate(()=>window.pendingFixture.record.getManualWorkspace())).toBeNull();
   expect(events).toEqual([]);
   expect(await page.evaluate(()=>window.pendingFixture.initialized)).toEqual([]);
   expect(errors).toEqual([]);
  } finally {await page.close()}
 },
 15000
);


it('creates the selected workspace Chat when the original draft is submitted',async()=>{
 const page=await browser.newPage({viewport:{width:1100,height:800}})
 try{
  await page.route('http://workspace.test/',r=>r.fulfill({contentType:'text/html',body:'<meta charset="utf-8">'}))
  await page.goto('http://workspace.test/')
  await page.setContent('<style>'+css+'</style><div id="app" class="pI_x6G_centerCol"></div><aside id="right"><div id="right-body"></div></aside>')
  await page.evaluate(value=>window.pendingInput={...value,verifyHandoff:true},input)
  await page.addScriptTag({content:script})
  const home=page.locator('#app [data-odyssey-page=home]')
  await home.locator('textarea').fill('保留原文，发到工作区 B')
  expect(await page.evaluate(()=>window.pendingFixture.events)).toEqual([])
  await home.locator('.pXSMma_workspace').click()
  await page.getByRole('menuitem',{name:'研究项目 B',exact:true}).click()
  await home.getByText('研究项目 B',{exact:true}).waitFor()
  expect(await home.locator('textarea').inputValue()).toBe('保留原文，发到工作区 B')
  expect(await page.evaluate(()=>window.pendingFixture.events)).toEqual([])
  await page.evaluate(()=>window.pendingFixture.readySession())
  await home.getByRole('button',{name:'发送消息',exact:true}).click()
  await expect.poll(()=>page.evaluate(()=>window.pendingFixture.events.filter(e=>e.type==='send'))).toEqual([{type:'send',text:'保留原文，发到工作区 B',images:[]}])
  expect(await page.evaluate(()=>window.pendingFixture.events.filter(e=>e.type==='create').length)).toBe(1)
 }finally{await page.close()}
},15000)
