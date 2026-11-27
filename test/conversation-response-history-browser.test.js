import {readFile,mkdir,readdir} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {beforeAll,afterAll,it,expect} from 'vitest'
import {patchFigmaReadingConversation} from '../scripts/lib/figma-reading-client.mjs'
let browser,source,bundle,css,runtimeSource,toolSource,declaredChatSlots
const liveSelector='[data-conversation-live-activity]'
const evidence=process.env.SHERLOCK_LIVE_ACTIVITY_EVIDENCE||'/tmp/conversation-response-history-20261106',require=createRequire(import.meta.url)
const {patchConversationLiveActivity,stripConversationLiveActivity}=require('../scripts/lib/conversation-live-activity.mjs')
beforeAll(async()=>{
 runtimeSource=await readFile('node_modules/@deepseek-ai/dsh-client-runtime/lib/client.js','utf8')
 toolSource=await readFile('node_modules/@deepseek-ai/dsh-client-ui-tool/lib/client.js','utf8')
 toolSource=toolSource.replace('\n\t\treturn module.exports;', '\n\t\texports.__responseToolCallTree=ToolCallTree;return module.exports;')
 let native=stripConversationLiveActivity(await readFile('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8'))
 native=require('../scripts/lib/conversation-response-history.mjs').patchConversationResponseHistory(patchConversationLiveActivity(patchFigmaReadingConversation(native)))
 const chatRegistration=native.match(/name: "conversation.view",\s+id: "chat",[\s\S]*?children: \{([\s\S]*?)\},\s*store: chatStore/u)
 declaredChatSlots=[...chatRegistration[1].matchAll(/"([^"]+)": \{/gu)].map(([,name])=>name)
 expect(declaredChatSlots).not.toContain('conversation.details.tool')
 source=native.replace(/^\s*exports\.\w+ = [^;\n]+;$/gm,'').replace('\n\t\treturn module.exports;','\n\t\texports.__registerActualNodes=registerConversationNodes;exports.__responseChat=ChatView;exports.__responseAssistant=AssistantNodeView;exports.__responseTail=TurnTailNodeView;exports.__responseExecution=ExecutionStatusGroup;exports.__responseUseProgress=useConversationResponseProgress;exports.__responseShared=SharedResearchRequest;exports.__responseDictionaries={zh,en};exports.__responseBind=()=>{sherlockBoardsPage.PersonalResearchHistory=()=>null;sherlockBoardsAdapter=null};return module.exports;')
 bundle=(await build({entryPoints:['test/fixtures/conversation-response-progress-browser.tsx'],bundle:true,platform:'browser',format:'iife',write:false,loader:{'.svg':'dataurl','.css':'empty'},define:{'process.env.NODE_ENV':'"development"'}})).outputFiles[0].text
 const assets='node_modules/@deepseek-ai/dsh-web-frontend/dist/assets',names=(await readdir(assets)).filter(name=>/^index-.*\.css$/.test(name));css=(await Promise.all(names.map(name=>readFile(assets+'/'+name,'utf8')))).join('\n')+'\n'+await readFile('src/preload/figma-reading.css','utf8')
 const pw=await import(pathToFileURL('/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js').href);browser=await(pw.default??pw).chromium.launch({headless:true,executablePath:'/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'})
 await mkdir(evidence,{recursive:true})
})
afterAll(async()=>browser?.close())
async function fixture(locale='zh',width=980){
 const page=await browser.newPage({viewport:{width,height:720},reducedMotion:'reduce'}),errors=[];page.on('pageerror',error=>errors.push(error.stack||error.message))
 await page.setContent('<html lang="'+locale+'"><div class="sRp_root"><div class="sRp_messages" data-conversation-scroll><div id="app"></div></div><div data-odyssey-reading-status></div></div></html>')
 await page.evaluate(({locale,declaredChatSlots})=>{window.responseLocale=locale;window.responseDeclaredChatSlots=declaredChatSlots;document.documentElement.dataset.odysseyLocale=locale;if(locale==='en')document.body.dataset.dsDarkTheme='';window.__ModuleLoader__={load:descriptor=>window.responseDescriptor=descriptor}},{locale,declaredChatSlots})
 await page.addScriptTag({content:runtimeSource});await page.evaluate(()=>{window.goalRuntimeDescriptor=window.responseDescriptor});
 await page.addScriptTag({content:toolSource});await page.evaluate(()=>{window.historyToolDescriptor=window.responseDescriptor});
 await page.addScriptTag({content:source});await page.addStyleTag({content:css+'\nbody{margin:0;font-family:system-ui;background:'+(locale==='en'?'#1f1f1f':'#fafafa')+'}.sRp_root{position:relative;width:100%;height:700px}.sRp_messages{height:600px;overflow:auto;display:block}#app{max-width:760px;margin:auto}.Md3f7G_scroll{overflow:visible}.Md3f7G_column{min-height:0}[data-odyssey-reading-status]{position:absolute;bottom:10px;left:45%}'});await page.addScriptTag({content:bundle})
 await expect.poll(()=>page.locator(liveSelector).count()).toBe(1);expect(errors).toEqual([]);page.setDefaultTimeout(3000);return{page,errors}
}

const actions='[data-conversation-actions]'
const forbidden=/目标第|Goal rounds? \d|最近.?15.?秒|上次更新距今|Last update|model updated|[0-9] 轮 ·|[0-9] turns ·|private/i
it.each(['zh','en'])('keeps each public message before and after tools, live and reopened, in %s',async locale=>{
 const {page,errors}=await fixture(locale,locale==='en'?390:980)
 try{
  await page.evaluate(()=>window.responseFixture.historyReports(true))
  const rows=page.locator('[data-chat-flow-kind=assistant-step],'+actions)
  await expect.poll(()=>rows.evaluateAll(nodes=>nodes.map(node=>node.dataset.chatFlowKey))).toEqual(['report-1','execution:5','report-2','execution:5:1'])
  expect(await page.locator('[data-conversation-live-operation]').innerText()).toBe(locale==='en'?'Reading relevant content':'正在读取相关内容')
  expect(await page.locator(liveSelector).count()).toBe(0)
  expect(await page.locator('[data-activity-record]').count()).toBe(0)
  await page.evaluate(()=>window.responseFixture.historyReports(false))
  const total=page.locator('button[data-response-total-time]')
  await expect.poll(()=>total.count()).toBe(1)
  expect(await total.innerText()).toMatch(/20/)
  expect(await total.getAttribute('aria-expanded')).toBe('false')
  expect(await rows.evaluateAll(nodes=>nodes.map(node=>node.dataset.chatFlowKey))).toEqual(['history-final'])
  expect(await page.locator('[data-response-time-divider]').count()).toBe(0)
  await page.screenshot({path:evidence+'/history-collapsed-'+locale+'.png'})
  await total.click()
  await expect.poll(()=>rows.evaluateAll(nodes=>nodes.map(node=>node.dataset.chatFlowKey))).toEqual(['report-1','execution:5','report-2','execution:5:1','history-final'])
  await expect.poll(()=>page.locator(actions+'>button').allTextContents()).toEqual(locale==='en'
   ?['Completed: search the web','Completed: read files']:['已检索网页','已读取文件'])
  const labels=['我先核对两张预算表。','采购金额一致，差额出在运费。','两张表相差 320 元，第二张表重复计入了一笔运费。']
  for(const label of labels)expect(await page.getByText(label,{exact:true}).isVisible()).toBe(true)
  await page.screenshot({path:evidence+'/public-messages-'+locale+'.png'})
  const buttons=page.locator(actions+'> button')
  const arrow=buttons.first().locator('[data-conversation-disclosure-arrow]')
  expect(await arrow.evaluate(node=>getComputedStyle(node).opacity)).toBe('0')
  const box=await buttons.first().boundingBox()
  await buttons.first().hover()
  expect(await arrow.evaluate(node=>getComputedStyle(node).opacity)).toBe('1')
  expect(await buttons.first().boundingBox()).toEqual(box)
  await buttons.first().focus();await page.keyboard.press('Enter')
  expect(await buttons.first().getAttribute('aria-expanded')).toBe('true')
  expect(await page.locator('[data-activity-record]').getAttribute('data-activity-record')).toBe('history-search')
  await page.locator('[data-activity-record] summary').click()
  expect(await page.locator('[data-response-original-detail=history-search]').isVisible()).toBe(true)
  await buttons.last().click()
  expect(await page.locator('[data-activity-record]').evaluateAll(nodes=>nodes.map(node=>node.dataset.activityRecord))).toEqual(['history-search','history-read'])
  for(const label of labels)expect(await page.getByText(label,{exact:true}).count()).toBe(1)
  expect(await page.locator('body').innerText()).not.toMatch(forbidden)
  expect(await page.locator('[data-conversation-live-activity],[data-chat-progress-evidence]').count()).toBe(0)
  expect(await total.count()).toBe(1)
  expect((await total.boundingBox()).y).toBeLessThan((await rows.first().boundingBox()).y)
  expect(errors).toEqual([])
 }finally{await page.close()}
})
it('shows elapsed time above a simple answer and lets a streaming first sentence stand on its own',async()=>{
 const {page}=await fixture()
 try{
  await page.evaluate(()=>window.responseFixture.simpleAnswer())
  expect(await page.getByText('你好！有什么我可以帮你的吗？',{exact:true}).isVisible()).toBe(true)
  expect(await page.locator(actions+',[data-conversation-live-activity]').count()).toBe(0)
  const total=page.locator('[data-response-total-time]')
  expect(await total.innerText()).toBe('用时 6秒')
  expect(await total.getAttribute('aria-expanded')).toBeNull()
  await page.evaluate(()=>window.responseFixture.statusSequence('initial'))
  expect(await page.locator('[data-conversation-live-activity]').innerText()).toBe('正在思考')
  await page.evaluate(()=>window.responseFixture.statusSequence('partial'))
  await expect.poll(()=>page.getByText('我先',{exact:true}).isVisible()).toBe(true)
  expect(await page.locator('[data-conversation-live-activity]').count()).toBe(0)
  await page.evaluate(()=>window.responseFixture.firstReplyWithTools())
  const reply=page.getByText('我先查京津冀三地的数据。',{exact:true})
  expect(await reply.isVisible()).toBe(true)
  expect(await page.locator('[data-conversation-live-activity]').count()).toBe(0)
  expect(await page.locator('[data-conversation-live-operation]').innerText()).toBe('正在检索网页资料')
  expect((await reply.boundingBox()).y).toBeLessThan((await page.locator(actions).boundingBox()).y)
  expect(await page.locator('body').innerText()).not.toMatch(forbidden)
 }finally{await page.close()}
})
it('preserves each failed webpage read in execution details',async()=>{
 const {page,errors}=await fixture()
 try{
  await page.evaluate(()=>window.responseFixture.workbenchPhase('done'))
  const total=page.locator('button[data-response-total-time]')
  if(await total.count())await total.click()
  expect(await page.locator(actions+'>button').first().innerText()).toContain('未完成：读取网页 ×2')
  await page.locator(actions+'>button').first().click()
  const failed=page.locator('[data-activity-read-failures]')
  await expect.poll(()=>failed.locator(':scope > summary').textContent()).toContain('2 次网页读取未成功')
  await failed.locator(':scope > summary').click()
  const records=failed.locator('[data-activity-record]')
  expect(await records.evaluateAll(nodes=>nodes.map(node=>node.dataset.activityRecord))).toEqual(['workbench-failure1','workbench-failure2'])
  for(const item of await records.all()){
   await item.locator('summary').click()
   expect(await item.locator('[data-response-original-detail]').isVisible()).toBe(true)
  }
  expect(errors).toEqual([])
 }finally{await page.close()}
})
it('folds silent goal history into actual actions with no turn labels, including after paging and resync',async()=>{
 const {page,errors}=await fixture()
 try{
  await page.evaluate(()=>window.responseFixture.goalRoundHistory())
  const goal=page.locator('[data-goal-progress]'),button=goal.locator(':scope > button')
  await expect.poll(()=>goal.count()).toBe(1)
  expect(await button.innerText()).toContain('未完成：读取文件')
  await button.click()
  expect(await goal.locator('[data-activity-record][data-error]').count()).toBe(1)
  await page.getByRole('button',{name:'加载更早'}).click()
  await expect.poll(()=>page.locator('button[data-response-total-time]').count()).toBe(2)
  for(const header of await page.locator('button[data-response-total-time]').all())await header.click()
  expect(await page.locator(actions).count()).toBe(3)
  if(await button.getAttribute('aria-expanded')!=='true')await button.click()
  expect(await goal.locator('[data-activity-record]').count()).toBe(2)
  expect(await page.locator('body').innerText()).not.toMatch(forbidden)
  expect(await goal.getAttribute('aria-label')).toBeNull()
  await goal.screenshot({path:evidence+'/goal-actions.png'})
  await page.evaluate(()=>window.responseFixture.goalRoundHistory('resync'))
  await expect.poll(()=>page.locator(actions).count()).toBe(1)
  expect(await page.locator('[data-conversation-live-activity]').count()).toBe(1)
  expect(errors).toEqual([])
 }finally{await page.close()}
})

it('names the saved app operations and nested Code Mode calls in the collapsed row',async()=>{
 const {page,errors}=await fixture('zh',390)
 try{
  await page.evaluate(()=>window.responseFixture.factoryActionHistory())
  await page.locator('button[data-response-total-time]').click()
  const buttons=page.locator(actions+'>button')
  await expect.poll(()=>buttons.allTextContents()).toEqual([
   '已读取文件 · 已读取应用源码 · 已修改应用源码','已保存应用草稿 · 未完成：检查应用预览'
  ])
  expect(await buttons.first().locator('svg').count()).toBe(2)
  expect(await buttons.first().evaluate(node=>node.scrollWidth<=node.parentElement.clientWidth)).toBe(true)
  await buttons.first().click()
  expect(await buttons.first().getAttribute('aria-expanded')).toBe('true')
  expect(await page.locator('[data-activity-record]').count()).toBe(2)
  expect(await page.locator('body').innerText()).not.toMatch(forbidden)
  expect(errors).toEqual([])
 }finally{await page.close()}
})

it('streams real public deltas across goal tool calls and keeps the complete messages after reopening history',async()=>{
 const {page,errors}=await fixture()
 try{
  const step=action=>page.evaluate(action=>window.responseFixture.goalRoundHistory(action),action)
  await step('initial');await step('first')
  await expect.poll(()=>page.getByText('先核对原始表格',{exact:true}).isVisible()).toBe(true)
  await step('tool')
  await expect.poll(()=>page.getByText('先核对原始表格。',{exact:true}).isVisible()).toBe(true)
  await step('next')
  await expect.poll(()=>page.getByText('原表中有两处金额',{exact:true}).isVisible()).toBe(true)
  await step('finish')
  for(const action of ['settled','resync']){
   if(action==='resync')await step(action)
   await expect.poll(()=>page.locator('[data-conversation-live-activity]').count()).toBe(0)
   const closed=page.locator('button[data-response-total-time][aria-expanded=false]')
   for(let remaining=await closed.count();remaining>0;remaining--)await closed.first().click()
   for(const text of ['先核对原始表格。','原表中有两处金额不同。'])
    expect(await page.getByText(text,{exact:true}).isVisible()).toBe(true)
   expect(await page.locator('body').innerText()).not.toMatch(forbidden)
  }
  expect(errors).toEqual([])
 }finally{await page.close()}
})

it('shows thinking, then the actual running command, and opens its native terminal from the saved history',async()=>{
 const {page,errors}=await fixture('zh',420)
 try{
  await page.evaluate(()=>window.responseFixture.commandHistory('initial'))
  expect(await page.locator(liveSelector).innerText()).toBe('正在思考')
  await page.evaluate(()=>window.responseFixture.commandHistory('running'))
  const live=page.locator('[data-conversation-live-operation]')
  expect(await live.innerText()).toBe('正在运行 git status --short --branch')
  expect(await live.locator('svg').count()).toBe(1)
  expect(await page.locator(liveSelector).count()).toBe(0)
  await page.screenshot({path:evidence+'/history-running-command.png'})
  await page.evaluate(()=>window.responseFixture.commandHistory('done'))
  const header=page.locator('button[data-response-total-time]')
  await header.click()
  await page.locator(actions+'>button').click()
  const command=page.locator('[data-activity-record="command-execution"] summary')
  expect(await command.innerText()).toBe('git status --short --branch')
  expect(await page.getByText('## codex/feature-tail',{exact:true}).isVisible()).toBe(false)
  await command.click()
  expect(await page.getByText('## codex/feature-tail',{exact:true}).isVisible()).toBe(true)
  const terminal=page.locator('[data-conversation-terminal]')
  expect(await terminal.evaluate(node=>node.getBoundingClientRect().right<=node.closest('[data-conversation-scroll]').getBoundingClientRect().right)).toBe(true)
  await page.screenshot({path:evidence+'/history-terminal-expanded.png'})
  expect(errors).toEqual([])
 }finally{await page.close()}
},10000)

it('keeps the generated image and its dimensions above the native message buttons after folding the run',async()=>{
 const {page,errors}=await fixture()
 try{
  await page.evaluate(()=>window.responseFixture.imageResultHistory(true))
  expect(await page.locator('[data-image-call-id="poster"]').getAttribute('data-state')).toBe('running')
  await page.evaluate(()=>window.responseFixture.imageResultHistory(false))
  const image=page.locator('[data-image-call-id="poster"][data-state="completed"]')
  const buttons=page.locator('[data-turn-tail="27"] button')
  expect(await image.locator('figcaption').textContent()).toBe('832 × 1248 像素 · 2:3')
  expect(await buttons.count()).toBeGreaterThan(0)
  expect((await image.boundingBox()).y).toBeLessThan((await buttons.first().boundingBox()).y)
  const header=page.locator('button[data-response-total-time]')
  await header.click()
  const actionIcon=page.locator(actions+' [data-conversation-action-icon]')
  const assistant=page.locator('[data-chat-flow-key="image-answer"]')
  const leftEdges=await Promise.all([header,actionIcon,assistant,image].map(async locator=>(await locator.boundingBox()).x))
  expect(Math.max(...leftEdges)-Math.min(...leftEdges)).toBeLessThan(1)
  await page.locator(actions+'>button').click()
  await page.locator('[data-activity-record] summary').click()
  expect(await image.count()).toBe(1)
  expect((await image.boundingBox()).y).toBeLessThan((await buttons.first().boundingBox()).y)
  expect(errors).toEqual([])
 }finally{await page.close()}
},10000)
