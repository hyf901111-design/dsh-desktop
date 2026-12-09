import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {expect, it} from 'vitest'
import {build} from 'esbuild'
import {patchResidentConversationClient} from '../scripts/lib/resident-conversation-client.mjs'
import {transferFactoryWorkspaceDraft} from '../scripts/lib/factory-workspace-draft.mjs'

it('uses the native work location and workspace menu for an unsent factory conversation and hides them on send', async () => {
  const native = name => readFileSync('node_modules/@deepseek-ai/'+name+'/lib/client.js','utf8')
  const expose = (source, code) => source.split('\n//# sourceMappingURL=')[0].replace('exports.apply = apply;',code+'\nexports.apply = apply;')
  const conversation = patchResidentConversationClient(native('dsh-client-ui-conversation'))
  const renderer = expose(conversation,(conversation.includes('function EWorkFactoryWelcome(')?'':'const EWorkFactoryWelcome=()=>null;\n')+
    'exports.fixture={ResidentConversation,InputBar,route:value=>eworkResidentChats=value};')
  const workspace = expose(native('dsh-client-ui-workspace'),'exports.Picker=WorkspacePicker;')
  const bootstrap = await build({stdin:{resolveDir:process.cwd(),contents:`
    import React from 'react'
    import * as jsx from 'react/jsx-runtime'
    import {createRoot} from 'react-dom/client'
    import {flushSync, createPortal} from 'react-dom'
    import * as primitives from '@deepseek-ai/dsh-client-ui-primitives'
    import {transferFactoryWorkspaceDraft} from './scripts/lib/factory-workspace-draft.mjs'
    const fake=new Proxy(function(){},{get:(_t,key)=>key===Symbol.toPrimitive?()=> 'unused':fake,apply:()=>fake,construct:()=>({})})
    const modules=[];let runtime
    window.__ModuleLoader__={load:({factory})=>modules.push(factory(name=>name==='react'?React:name==='react/jsx-runtime'?jsx:
      name==='react-dom'?{createPortal}:name==='@deepseek-ai/dsh-client-runtime/client'?runtime:
      name==='@deepseek-ai/dsh-client-ui-primitives'?primitives:name==='@deepseek-ai/cordis'?new Proxy({Context:{filter:Symbol()}},{get:(v,k)=>v[k]??fake}):fake))}
    window.setRuntime=()=>runtime=modules[0]
    window.mountPicker=()=>{
      const h=React.createElement,[,native,workspaces]=modules,root=createRoot(document.getElementById('timeline'))
      const shell=()=>new native.SessionInputShell({actx:{},defaultSink:()=>{}})
      const items=[{workspaceId:'A',path:'/qa/a',title:'研究 A',sessionIds:[]},{workspaceId:'B',path:'/qa/b',title:'项目 B',sessionIds:[]}]
      let id='source',current=shell(),sent=false,sequence=0
      const t=key=>({'hero.chooseWorkspace':'选择工作区','input.send':'发送消息','menu.addWorkspace':'添加工作区…'}[key]??key)
      const useWorkspaces=select=>select({phase:'ready',items}), useSessions=select=>select({byId:{[id]:{}}})
      const useInput=select=>select(React.useSyncExternalStore(current.state.subscribe,current.state.getSnapshot))
      const useSession=select=>select({sessionId:id,running:false,pending:[],queue:[],chat:sent?
        {order:['first'],nodes:new Map([['first',{kind:'user'}]])}:{order:[],nodes:new Map()}})
      const selectFactoryWorkspace=async(source,destination)=>{
        const next=shell(),target='session-'+(++sequence)
        const transfer=transferFactoryWorkspaceDraft(current,next,{doc:document,win:window,isCurrent:()=>id===target})
        window.picks.push([source,destination])
        items.find(row=>row.workspaceId===destination)?.sessionIds.push(target)
        id=target;current=next;flushSync(render);transfer.commit()
      }
      const renderSlot=(name,props)=>name==='conversation.hero.workspace'?h(workspaces.Picker,{
        ...props,useWorkspaces,useDirectoryFlow:select=>select(true),createWorkspace:async()=>{},renderSlot:()=>null,t}):
        name==='conversation.composer.bar'?h(native.fixture.InputBar,{...props,useInput,useSession,
          inputActions:current.actions,keyboard:current,useNotices:select=>select(null),useLexicon:select=>select(new Map()),
          useMenuLauncher:select=>select(null),useProjection:()=>undefined,sessionId:id,renderSlot:()=>null,t,resolveSubmitMode:()=> 'queue'}):null
      const render=()=>root.render(h(native.fixture.ResidentConversation,{sessionId:id,mode:'app-factory',
        useSessions,useWorkspaces,useSession,useInput,t,composerHost:document.getElementById('factory-composer'),
        renderSlot,renderSlotChain:(_slot,_props,options)=>options.fallback}))
      window.picks=[];native.fixture.route({selectFactoryWorkspace});window.submitPrompt=()=>{sent=true;render()}
      window.inspectDraft=()=>current.snapshot.draft
      render()
    }
  `},bundle:true,write:false,outfile:'factory-picker.js',format:'iife',define:{'process.env.NODE_ENV':'"production"'},
    loader:{'.woff':'dataurl','.woff2':'dataurl','.ttf':'dataurl'}})
  const pw=await import(process.env.PLAYWRIGHT_MODULE_PATH?pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href:'playwright')
  const browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try {
    const page=await browser.newPage({viewport:{width:1100,height:720}}), errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.location().url+' '+msg.text())})
    await page.route('https://factory-workspace.test/',route=>route.fulfill({contentType:'text/html;charset=utf-8',
      body:'<!doctype html><html data-odyssey-locale="zh"><title>创建新应用 · 原生对话</title><div id="timeline"></div><aside id="odyssey-right-workspace-panel"><div id="factory-composer" data-research-composer-host></div></aside></html>'}))
    await page.route('**/api/research/canvas-tasks',route=>route.fulfill({json:{tasks:[]}}))
    await page.goto('https://factory-workspace.test/')
    await page.addScriptTag({content:bootstrap.outputFiles.find(f=>f.path.endsWith('.js')).text})
    await page.addScriptTag({content:expose(native('dsh-client-runtime'),'')})
    await page.evaluate(()=>window.setRuntime())
    await page.addScriptTag({content:renderer});await page.addScriptTag({content:workspace})
    await page.evaluate(()=>window.mountPicker())
    const panel=page.locator('#factory-composer'), row=panel.locator('[data-odyssey-composer-workspace]')
    const folder=row.getByRole('button',{name:'选择工作区'}), editor=panel.locator('textarea')
    await row.getByRole('button',{name:'此计算机'}).click()
    expect(await page.getByRole('menuitem',{name:'云端业务系统'}).isDisabled()).toBe(true)
    await page.keyboard.press('Escape')
    await editor.fill('草稿保留在当前应用中')
    await editor.evaluate(el=>el.setSelectionRange(2,5))
    await folder.click()
    await page.getByRole('menuitem',{name:'研究 A',exact:true}).click()
    await folder.getByText('研究 A').waitFor()
    expect(await editor.inputValue()).toBe('草稿保留在当前应用中')
    await expect.poll(()=>editor.evaluate(el=>[el.selectionStart,el.selectionEnd])).toEqual([2,5])
    await page.setViewportSize({width:420,height:700})
    await folder.click()
    await page.getByRole('menuitem',{name:'不在项目中工作',exact:true}).click()
    await folder.getByText('选择工作区').waitFor()
    expect(await page.evaluate(()=>window.picks)).toEqual([['source','A'],['session-1',null]])
    expect(await page.evaluate(()=>window.inspectDraft())).toBe('草稿保留在当前应用中')
    expect(await row.evaluate(el=>el.parentElement.contains(el.closest('[data-research-composer-host]').querySelector('textarea')))).toBe(true)
    if(process.env.SHERLOCK_TEST_EVIDENCE_DIR) await page.screenshot({path:process.env.SHERLOCK_TEST_EVIDENCE_DIR+'/factory-workspace-picker.png'})
    await page.evaluate(()=>window.submitPrompt())
    await row.waitFor({state:'detached'})
    expect(await editor.isVisible()).toBe(true)
    expect(await page.title()).toBe('创建新应用 · 原生对话')
    expect(errors).toEqual([])
  } finally {await browser.close()}
},20000)

it('moves ordered images and inline references, carries late edits, and preserves the source when a workspace binding fails', () => {
  const shell=()=>({
    snapshot:{phase:'plain',draft:'',draftRev:0,imageIds:[],occurrences:[]},
    restoreDraftState(s){this.snapshot={...this.snapshot,draft:s.draft,occurrences:s.occurrences,draftRev:this.snapshot.draftRev+1}},
    addImages(ids){this.snapshot={...this.snapshot,imageIds:[...this.snapshot.imageIds,...ids]};return true},
    commitSend(){this.snapshot={...this.snapshot,draft:'',occurrences:[],imageIds:[],draftRev:this.snapshot.draftRev+1}}
  })
  const from=shell(),to=shell(),occurrences=[{offset:1,source:'file',ref:'/qa/example'}]
  from.restoreDraftState({draft:'读\uFFFC',occurrences});from.addImages(['one','two'])
  const first=transferFactoryWorkspaceDraft(from,to)
  expect(to.snapshot).toMatchObject({draft:'读\uFFFC',occurrences,imageIds:['one','two']})
  first.rollback()
  expect(from.snapshot).toMatchObject({draft:'读\uFFFC',occurrences,imageIds:['one','two']})
  expect(to.snapshot).toMatchObject({draft:'',imageIds:[]})
  const second=transferFactoryWorkspaceDraft(from,to)
  from.restoreDraftState({draft:'读\uFFFC的最新版本',occurrences});from.addImages(['three'])
  expect(second.commit()).toBe(true)
  expect(to.snapshot).toMatchObject({draft:'读\uFFFC的最新版本',occurrences,imageIds:['one','two','three']})
  expect(from.snapshot).toMatchObject({draft:'',imageIds:[]})
})
