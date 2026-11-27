import {readFile,mkdir,readdir,writeFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {beforeAll,afterAll,it,expect} from 'vitest'
import {patchFigmaReadingConversation} from '../scripts/lib/figma-reading-client.mjs'
let browser,source,bundle,css
const liveSelector='[data-conversation-live-activity]'
const evidence=process.env.SHERLOCK_LIVE_ACTIVITY_EVIDENCE||'/tmp/conversation-live-activity-20261104',require=createRequire(import.meta.url)
const {patchConversationLiveActivity,stripConversationLiveActivity}=require('../scripts/lib/conversation-live-activity.mjs')
beforeAll(async()=>{
 let native=stripConversationLiveActivity(await readFile('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8'))
 native=require('../scripts/lib/conversation-response-history.mjs').patchConversationResponseHistory(patchConversationLiveActivity(patchFigmaReadingConversation(native)))
 source=native.replace(/^\s*exports\.\w+ = [^;\n]+;$/gm,'').replace('\n\t\treturn module.exports;','\n\t\texports.__responseChat=ChatView;exports.__responseAssistant=AssistantNodeView;exports.__responseExecution=ExecutionStatusGroup;exports.__responseUseProgress=useConversationResponseProgress;exports.__responseShared=SharedResearchRequest;exports.__responseDictionaries={zh,en};exports.__responseBind=()=>{sherlockBoardsPage.PersonalResearchHistory=()=>null;sherlockBoardsAdapter=null};exports.__watchSubmissions=deps=>NativeConversationSubmissions.watch(deps);return module.exports;')
 bundle=(await build({entryPoints:['test/fixtures/conversation-response-progress-browser.tsx'],bundle:true,platform:'browser',format:'iife',write:false,loader:{'.svg':'dataurl','.css':'empty'},define:{'process.env.NODE_ENV':'"development"'}})).outputFiles[0].text
 const assets='node_modules/@deepseek-ai/dsh-web-frontend/dist/assets',names=(await readdir(assets)).filter(name=>/^index-.*\.css$/.test(name));css=(await Promise.all(names.map(name=>readFile(assets+'/'+name,'utf8')))).join('\n')+'\n'+await readFile('src/preload/figma-reading.css','utf8')
 const pw=await import(pathToFileURL('/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js').href);browser=await(pw.default??pw).chromium.launch({headless:true,executablePath:'/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'})
 await mkdir(evidence,{recursive:true})
})
afterAll(async()=>browser?.close())
async function fixture(locale='zh',width=980){
 const page=await browser.newPage({viewport:{width,height:720},reducedMotion:'reduce'}),errors=[];page.on('pageerror',error=>errors.push(error.stack||error.message))
 await page.setContent('<html lang="'+locale+'"><div class="sRp_root"><div class="sRp_messages" data-conversation-scroll><div id="app"></div></div><div data-odyssey-reading-status></div></div></html>')
 await page.evaluate(locale=>{window.responseLocale=locale;document.documentElement.dataset.odysseyLocale=locale;if(locale==='en')document.body.dataset.dsDarkTheme='';window.__ModuleLoader__={load:descriptor=>window.responseDescriptor=descriptor}},locale)
 await page.addScriptTag({content:source});await page.addStyleTag({content:css+'\nbody{margin:0;font-family:system-ui;background:'+(locale==='en'?'#1f1f1f':'#fafafa')+'}.sRp_root{position:relative;width:100%;height:700px}.sRp_messages{height:600px;overflow:auto;display:block}#app{max-width:760px;margin:auto}.Md3f7G_scroll{overflow:visible}.Md3f7G_column{min-height:0}[data-odyssey-reading-status]{position:absolute;bottom:10px;left:45%}'});await page.addScriptTag({content:bundle})
 await expect.poll(()=>page.locator(liveSelector).count()).toBe(1);expect(errors).toEqual([]);return{page,errors}
}
it.each([{locale:'zh',width:980},{locale:'en',width:380}])('uses one brief indicator while waiting, preserving explicit user questions in $locale',async({locale,width})=>{
 const {page,errors}=await fixture(locale,width)
 try{
  const line=page.locator(liveSelector)
  for(const phase of ['read','thinking','compact','retry']){
   await page.evaluate(phase=>window.responseFixture.activity(phase),phase)
   await expect.poll(()=>line.locator('[data-activity-prefix]').innerText()).toBe(locale==='en'?'Working…':'处理中…')
   const match={read:/读|read/i,thinking:/推理|reasoning/i,compact:/压缩|compacting/i,retry:/重试|retry/i}[phase]
   await expect.poll(()=>line.locator('[data-activity-copy]').innerText()).toMatch(match)
  }
  await page.evaluate(()=>window.responseFixture.activity('reply'))
  await expect.poll(()=>line.count()).toBe(0)
  expect(await page.getByText('正在整理可用的结果。',{exact:true}).isVisible()).toBe(true)
  await page.evaluate(()=>window.responseFixture.activity('waiting'))
  await expect.poll(()=>line.innerText()).toBe(locale==='en'?'Waiting for your answer':'等待你的回答')
  await page.evaluate(()=>window.responseFixture.activity('done'))
  await expect.poll(()=>line.count()).toBe(0)
  expect(await page.locator('body').innerText()).not.toContain('private')
  expect(errors).toEqual([])
 }finally{await page.close()}
})
it('keeps pre-tool and post-tool public replies in the native shared right panel after settlement',async()=>{
 const {page,errors}=await fixture()
 try{
  await page.evaluate(()=>{window.responseFixture.historyReports(true);window.responseFixture.shared()})
  const panel=page.locator('[data-shared-native-task]')
  await expect.poll(()=>panel.locator(liveSelector).count()).toBe(1)
  expect(await panel.getByText('我先核对两张预算表。',{exact:true}).isVisible()).toBe(true)
  expect(await panel.getByText('采购金额一致，差额出在运费。',{exact:true}).isVisible()).toBe(true)
  await page.evaluate(()=>window.responseFixture.historyReports(false))
  await expect.poll(()=>panel.locator(liveSelector).count()).toBe(0)
  for(const value of ['我先核对两张预算表。','采购金额一致，差额出在运费。','两张表相差 320 元，第二张表重复计入了一笔运费。'])
   expect(await panel.getByText(value,{exact:true}).isVisible()).toBe(true)
  expect(await panel.locator('[data-conversation-actions]>button[aria-expanded=false]').count()).toBe(2)
  expect(errors).toEqual([])
 }finally{await page.close()}
})
it('shows no locally authored workbench narration while tools run or settle',async()=>{
 const {page,errors}=await fixture()
 try{
  for(const phase of ['checking','checked','prepared','accepted','done','final']){
   await page.evaluate(phase=>window.responseFixture.workbenchPhase(phase),phase)
   expect(await page.locator('[data-workbench-conversation-progress]').count()).toBe(0)
   expect(await page.locator('body').innerText()).not.toMatch(/private|正在查找和核对|来源查询已结束|模型更新/)
  }
  expect(errors).toEqual([])
 }finally{await page.close()}
})
it('shows the pending status between native admission and the first token',async()=>{
 const{page,errors}=await fixture();try{
  const update=page.locator('[data-workbench-conversation-progress]')
  await page.evaluate(()=>window.responseFixture.workbenchSubmit('queued'))
  await expect.poll(()=>update.count()).toBe(0)
  const measured=await page.evaluate(async()=>{
   const before=performance.now()
   window.responseFixture.workbenchSubmit('request')
   while(!document.querySelector('[data-conversation-live-activity=sending]')&&performance.now()-before<1200)await new Promise(requestAnimationFrame)
   return {elapsedMs:Math.round(performance.now()-before),visible:!!document.querySelector('[data-conversation-live-activity=sending]')}
  })
  expect(measured.visible).toBe(true)
  expect(measured.elapsedMs).toBeLessThan(1000)
  await writeFile(evidence+'/ordinary-receipt.json',JSON.stringify(measured))
  await page.screenshot({path:evidence+'/ordinary-sending.png'})
  await expect.poll(()=>page.locator('[data-native-submitted-user]').count()).toBe(1)
  expect(await update.count()).toBe(0)
  await page.evaluate(()=>window.responseFixture.workbenchSubmit('accepted'))
  await expect.poll(()=>page.locator('[data-conversation-live-activity=pending][role=status] [data-activity-copy]').textContent()).toBe('消息已收到，等待模型响应 · 请创建一个行情工作台，展示行情与公告')
  expect(await update.count()).toBe(0)
  await page.evaluate(()=>window.responseFixture.workbenchPhase('initial'))
  await expect.poll(()=>page.locator('[data-native-submitted-user]').count()).toBe(0)
  expect(await update.count()).toBe(0)
  expect(await page.locator('[data-conversation-live-activity=pending]').count()).toBe(0)
  expect(errors).toEqual([])
 }finally{await page.close()}
})
it('shows Back to latest only for real content below and hides after content collapse, resize, removal or scrolling down',async()=>{
 const{page,errors}=await fixture();try{
  await page.evaluate(()=>window.responseFixture.activity('done'))
  await page.evaluate(()=>{
   const column=document.querySelector('[data-chat-flow]'),s=document.querySelector('.sRp_messages');
   // Bottom clearance remains scrollable even when every message is visible.
   column.style.paddingBottom='700px';column.insertAdjacentHTML('beforeend','<article id="reading-test"><div style="height:80px">最后一条消息</div><details id="long-detail"><summary>执行详情</summary><p style="height:900px">可展开的真实执行过程</p></details></article>');s.scrollTop=20;s.dispatchEvent(new Event('scroll'))
  })
  const button=page.getByRole('button',{name:'回到最新',exact:true});await expect.poll(()=>button.count()).toBe(0)
  await page.locator('#long-detail').evaluate(node=>node.open=true);await expect.poll(()=>button.count()).toBe(1)
  await page.locator('.sRp_messages').evaluate(node=>{node.style.height='1600px';node.style.flex='none';node.style.maxHeight='none';node.parentElement.style.height='1800px'});await expect.poll(()=>button.count()).toBe(0)
  await page.locator('.sRp_messages').evaluate(node=>node.style.height='600px');await expect.poll(()=>button.count()).toBe(1)
  await button.click();await expect.poll(()=>button.count()).toBe(0)
  await page.locator('.sRp_messages').evaluate(node=>{node.scrollTop=0;node.dispatchEvent(new Event('scroll'))});await expect.poll(()=>button.count()).toBe(1)
  await page.locator('#long-detail').evaluate(node=>node.open=false);await expect.poll(()=>button.count()).toBe(0)
  await page.locator('#long-detail').evaluate(node=>node.open=true);await expect.poll(()=>button.count()).toBe(1)
  await page.locator('#reading-test').evaluate(node=>node.remove());await expect.poll(()=>button.count()).toBe(0);expect(errors).toEqual([])
 }finally{await page.close()}
})

it('streams the actual first words across native modes without adding private reasoning or a heartbeat',async()=>{
 const {page,errors}=await fixture()
 try{
  for(const mode of ['conversation','research','notes','spreadsheet','presentation','app-factory','image','knowledge','browser','trajectory']){
   await page.evaluate(mode=>window.responseFixture.receiptStream('thinking',mode),mode)
   await expect.poll(()=>page.locator(liveSelector+' [data-activity-copy]').innerText()).toContain('处理这份资料')
   expect(await page.locator('[data-chat-progress-evidence],[data-response-total-time]').count()).toBe(0)
   await page.evaluate(mode=>window.responseFixture.statusSequence('partial',mode),mode)
   await expect.poll(()=>page.locator('[data-chat-flow-kind=assistant-step]').getByText('我先',{exact:true}).count()).toBe(1)
   expect(await page.locator(liveSelector).count()).toBe(0)
   expect(await page.locator('body').innerText()).not.toMatch(/最近.{0,7}秒|上次更新|private/)
  }
  await page.screenshot({path:evidence+'/actual-stream.png'})
  expect(errors).toEqual([])
 }finally{await page.close()}
})

it('rolls the current public task inside one narrow line and respects reduced motion',async()=>{
 const {page,errors}=await fixture('zh',340)
 try{
  const subject='复查两名角色在擂台灯光下的脸色和击倒后红衣的显示，再到小窗口点开操作说明并确认底部按钮能够正常点击。'
  const source=subject+'\n<browser-source>hidden-page-receipt</browser-source>\n<odyssey-app-turn id="hidden-turn-id"/>'
  const line=page.locator(liveSelector), copy=line.locator('[data-activity-copy]')
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.evaluate(text=>window.responseFixture.receiptStream('fresh','app-factory',text),source)
  await expect.poll(()=>copy.innerText()).toContain('模型正在推理 · '+subject)
  await expect.poll(()=>copy.evaluate(n=>getComputedStyle(n).animationName)).toBe('ework-activity-scroll')
  expect(await line.innerText()).not.toMatch(/private|hidden-page|hidden-turn/)
  const viewport=line.locator('[data-activity-viewport]')
  const left=await copy.boundingBox()
  await expect.poll(async()=>Math.abs((await copy.boundingBox()).x-left.x)).toBeGreaterThan(4)
  expect((await viewport.boundingBox()).height).toBeLessThan(26)
  await page.evaluate(text=>window.responseFixture.receiptStream('fresh','app-factory',text),subject)
  await page.screenshot({path:evidence+'/public-activity-ticker.png'})
  await page.emulateMedia({reducedMotion:'reduce'})
  await expect.poll(()=>copy.evaluate(n=>getComputedStyle(n).animationName)).toBe('none')
  await page.evaluate(()=>window.responseFixture.receiptStream('tool','app-factory','修改游戏'))
  await expect.poll(()=>copy.innerText()).toBe('正在生成应用草稿 · 修改游戏')
  await page.evaluate(()=>window.responseFixture.activity('done'))
  expect(await line.count()).toBe(0)
  expect(errors).toEqual([])
 }finally{await page.close()}
})

it('preserves a remote collaborator’s genuine progress and final answer once, with only tools collapsed',async()=>{
 const {page,errors}=await fixture()
 try{
  await page.evaluate(()=>{window.responseFixture.historyReports(true);window.responseFixture.shared(true)})
  const panel=page.locator('[data-shared-native-task]'),actions=panel.locator('[data-shared-action-details]')
  await expect.poll(()=>panel.getByText('我先核对第二张表。',{exact:true}).isVisible()).toBe(true)
  expect(await panel.getByText('两份数字已经核对。',{exact:true}).isVisible()).toBe(true)
  expect(await actions.getAttribute('open')).toBeNull()
  expect(await panel.innerText()).not.toMatch(/正在整理已取得的信息|type.*component|等待执行者同步/)
  await actions.locator('summary').click()
  expect(await panel.getByText('读取表格',{exact:true}).isVisible()).toBe(true)
  await page.evaluate(()=>window.responseFixture.historyReports(false))
  await expect.poll(()=>panel.locator('[data-conversation-live-activity]').count()).toBe(0)
  expect(await panel.getByText('我先核对第二张表。',{exact:true}).isVisible()).toBe(true)
  expect(await panel.getByText('两份数字已经核对。',{exact:true}).count()).toBe(1)
  expect(errors).toEqual([])
 }finally{await page.close()}
})
