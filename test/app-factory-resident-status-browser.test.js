import {afterAll,beforeAll,expect,it} from 'vitest'
import {build} from 'esbuild'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import * as composerBar from '../scripts/lib/patch-figma-final-shell.mjs'

const require=createRequire(import.meta.url)
const bundle=name=>readFileSync('node_modules/@deepseek-ai/'+name+'/lib/client.js','utf8')
let browser,scripts,styles
beforeAll(async()=>{
  const layers=[['resident-conversation-client','ResidentConversationClient'],['turn-client-mode','TurnModeConversation'],
    ['patch-figma-final-shell','ComposerWorkspaceBar'],['knowledge-shared-research','KnowledgeSharedResearch'],
    ['spreadsheet-client','SpreadsheetClient'],['conversation-permission-default','ConversationPermissionDefault'],
    ['research-board-header-client','ResearchBoardHeaderClient'],['browser-app-native','BrowserAppNative'],['knowledge-client','KnowledgeConversation']]
  let source=bundle('dsh-client-ui-conversation')
  const patcher=file=>file==='patch-figma-final-shell'?composerBar:require('../scripts/lib/'+file+'.mjs')
  for(const [file,name] of layers)source=patcher(file)['strip'+name](source)
  source=require('../scripts/lib/figma-inline-references-client.mjs').patchFigmaInlineReferences(source)
  for(const [file,name] of layers.reverse())source=patcher(file)['patch'+name](source)
  source=source.replace('exports.apply = apply;',`exports.statusFixture={HomeGuideNativeOriginalConversationRoot,ResearchSidebarConversationTab,
    ResidentConversation,ResidentMessages,InputBar,ChatView,UserMessageNodeView,registerConversationNodes,zh,setRoute:value=>eworkResidentChats=value};exports.apply = apply;`)
  const app=await build({entryPoints:['test/fixtures/app-factory-resident-status.jsx'],bundle:true,write:false,format:'iife',platform:'browser',
    outfile:'resident.js',define:{'process.env.NODE_ENV':'"production"'},loader:{'.woff2':'dataurl','.woff':'dataurl','.ttf':'dataurl','.svg':'dataurl'}})
  scripts=[bundle('dsh-client-runtime'),source].map(code=>code.split('\n//# sourceMappingURL=')[0]).concat(app.outputFiles.find(file=>file.path.endsWith('.js')).text)
  styles=[require.resolve('@deepseek-ai/dsh-client-ui-theme/styles/design-platform.css'),
    ...['figma-final-shell','figma-panels','figma-refinements','figma-reading','spreadsheet/view'].map(file=>'src/preload/'+file+'.css')].map(file=>readFileSync(file,'utf8')).join('\n')
  const pw=await import(process.env.PLAYWRIGHT_MODULE_PATH?pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href:'playwright')
  browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
},30000)
afterAll(()=>browser?.close())

async function centered(hint){
  await hint.waitFor()
  const layout=await hint.evaluate(el=>{
    const range=document.createRange();range.selectNodeContents(el)
    const label=range.getBoundingClientRect(), host=el.closest('[data-research-conversation-host]'), area=host.getBoundingClientRect()
    const panel=host.closest('aside'),composer=panel.querySelector('[data-research-composer-host]').getBoundingClientRect()
    return {x:Math.abs(label.left+label.width/2-area.left-area.width/2),y:Math.abs(label.top+label.height/2-area.top-area.height/2),
      inside:label.left>=area.left&&label.right<=area.right&&label.top>=panel.querySelector('header').getBoundingClientRect().bottom&&label.bottom<=composer.top,
      overflow:host.scrollHeight-host.clientHeight}
  })
  expect(layout.inside).toBe(true)
  expect(layout.x).toBeLessThanOrEqual(2)
  expect(layout.y).toBeLessThanOrEqual(2)
  expect(layout.overflow).toBeLessThanOrEqual(1)
}
it('centers new app, session switch and native history statuses in the available right pane, then restores the composer and messages',async()=>{
  const page=await browser.newPage({viewport:{width:1140,height:760},reducedMotion:'reduce'})
  page.setDefaultTimeout(4000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.stack??e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  try{
    await page.route('https://factory-status.test/**',route=>{
      if(new URL(route.request().url()).pathname!=='/')return route.fulfill({json:{ok:true,tasks:[],plans:[]}})
      return route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><html lang="zh" data-odyssey-locale="zh"><title>创建新应用对话</title><body><nav><button id="create">创建新应用</button><button id="switch">切换项目对话</button></nav><div id="fixture"></div></body></html>'})
    })
    await page.goto('https://factory-status.test/')
    await page.evaluate(()=>{window.descriptors=[];window.__ModuleLoader__={load:descriptor=>window.descriptors.push(descriptor)}})
    for(const script of scripts)await page.addScriptTag({content:script})
    await page.addStyleTag({content:styles+`
      body{margin:0;font-family:system-ui,sans-serif} nav{position:relative;z-index:8;width:max-content}
      #fixture main{width:50vw;height:70vh}
      #odyssey-right-workspace-panel{position:fixed;inset:10px 10px 10px auto;width:min(420px,56vw);display:flex;flex-direction:column;background:#eee;border-radius:16px;overflow:hidden}
      #odyssey-right-workspace-panel>header{box-sizing:border-box;flex:0 0 44px;padding:12px 18px;border-bottom:1px solid #ddd;font-size:13px}
      .panel-body{flex:1;min-height:0}`})
    const pane=page.locator('#odyssey-right-workspace-panel'),status=pane.locator('[data-resident-conversation-status]'),input=pane.locator('textarea')
    const finish=(name,failure)=>page.evaluate(([name,failure])=>window.statusProbe.finish(name,failure),[name,failure])
    const evidence=async name=>{if(process.env.SHERLOCK_TEST_EVIDENCE_DIR)await pane.screenshot({path:process.env.SHERLOCK_TEST_EVIDENCE_DIR+'/'+name+'.png'})}
    await page.getByRole('button',{name:'创建新应用'}).click()
    await centered(pane.getByText('正在创建新应用会话…',{exact:true}))
    await evidence('factory-session-creating')
    await page.setViewportSize({width:480,height:520})
    await centered(status)
    await finish('create','创建服务暂时不可用')
    await centered(pane.getByText('新应用会话创建失败，请在加号菜单重试。'))
    await page.evaluate(()=>window.statusProbe.retry())
    await input.waitFor()
    expect(await status.count()).toBe(0)
    await input.fill('当前会话的草稿')

    // Exercise the native session renderer while its separate composer is visible.
    await page.evaluate(()=>window.statusProbe.reload())
    await centered(pane.getByText('载入历史…'))
    expect(await input.inputValue()).toBe('当前会话的草稿')
    await evidence('factory-native-history-narrow')
    await finish('history','暂时无法连接')
    await centered(pane.getByText(/历史加载失败/))
    await page.evaluate(()=>window.statusProbe.reload())
    await finish('history')
    await pane.locator('[data-mode-welcome="app-factory"]').waitFor()
    await page.setViewportSize({width:1140,height:760})

    await page.getByRole('button',{name:'切换项目对话'}).click()
    await centered(pane.getByText('正在读取项目对话…',{exact:true}))
    await evidence('factory-session-switching')
    await finish('switch','连接中断')
    await input.waitFor()
    expect(await input.inputValue()).toBe('当前会话的草稿')
    await page.getByRole('button',{name:'切换项目对话'}).click()
    await centered(status)
    await finish('switch')
    await pane.getByText('原有项目对话',{exact:true}).waitFor()
    expect(await status.count()).toBe(0)
    expect(await input.inputValue()).toBe('')
    await input.fill('在选中的会话继续')
    expect(await input.inputValue()).toBe('在选中的会话继续')
    expect(await page.title()).toBe('创建新应用对话')
    expect(await page.evaluate(()=>document.body.dataset.appFactoryChatSession)).toBe('history')
    expect(errors).toEqual([])
  }catch(error){throw Error([error.message,...errors,await page.locator('body').innerText()].join('\n'),{cause:error})}
  finally{await page.close()}
},25000)
