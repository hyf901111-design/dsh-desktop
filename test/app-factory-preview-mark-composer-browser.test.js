import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import {stripComposerWorkspaceBar} from '../scripts/lib/patch-figma-final-shell.mjs'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { registerAppFactory } from '../packages/dsh-research-task-runtime/app-factory.js'

const require = createRequire(import.meta.url)
const file = name => readFileSync('node_modules/@deepseek-ai/'+name+'/lib/client.js','utf8')
const html = '<!doctype html><title>原稿</title><button id="confirm">提交</button><button id="other">提交</button>'
let browser,server,url,client,runtime,boot,dispose
const modelRequests=[], nativeMessages=[]

function conversationSource() {
  // Patch in memory. The checkout can share its installed packages with the running desktop client.
  const layers=[
    ['resident-conversation-client','ResidentConversationClient'], ['turn-client-mode','TurnModeConversation'],
    ['patch-figma-final-shell','ComposerWorkspaceBar'], ['knowledge-shared-research','KnowledgeSharedResearch'],
    ['spreadsheet-client','SpreadsheetClient'], ['conversation-permission-default','ConversationPermissionDefault'],
    ['research-board-header-client','ResearchBoardHeaderClient'], ['browser-app-native','BrowserAppNative'],
    ['knowledge-client','KnowledgeConversation']
  ]
  let source=file('dsh-client-ui-conversation')
  for(const [mod,name] of layers)source=name==='ComposerWorkspaceBar'?stripComposerWorkspaceBar(source):require('../scripts/lib/'+mod+'.mjs')['strip'+name](source)
  source=require('../scripts/lib/figma-inline-references-client.mjs').patchFigmaInlineReferences(source)
  for(const [mod,name] of layers.reverse()){
    if(name==='ComposerWorkspaceBar')continue
    source=require('../scripts/lib/'+mod+'.mjs')['patch'+name](source)
  }
  return source.split('\n//# sourceMappingURL=')[0].replace('exports.SessionInputShell = SessionInputShell;',
    'exports.InputBarForTest=InputBar;exports.useFactoryForTest=value=>eworkImageFactory=value;exports.historyForTest=projectUserText;exports.SessionInputShell = SessionInputShell;')
}

beforeAll(async()=>{
  const hooks={}, tools=[]
  let route
  dispose=registerAppFactory({
    webServer:{register({handler}){route=handler;return()=>{}}},
    on(name,fn){hooks[name]=fn;return()=>{}},
    tools:{register(def){tools.push(def);return()=>{}},guard:()=>()=>{},schemas:()=>[{name:'app_factory'}]}
  },{isTrustedRequest:()=>true,checkPrivate:()=>{}})
  server=createServer(async(req,res)=>{
    if(req.url==='/sherlock/app-factory/turn')return route(req,res)
    if(req.url!=='/native'){
      res.setHeader('content-type','text/html;charset=utf-8')
      return res.end('<main id="odyssey-right-workspace-panel"><div id="composer"></div></main><button id="preview-editor">预览</button><div id="history"></div>')
    }
    try {
      const chunks=[];for await(const chunk of req)chunks.push(chunk)
      const {sessionId,content}=JSON.parse(Buffer.concat(chunks).toString())
      nativeMessages.push({sessionId,content})
      const message={id:'user-'+nativeMessages.length,role:'user',source:{kind:'user'},content}
      const agent={session:{id:sessionId,header:{},events:[{type:'user/message',data:message}]}}
      const request=await hooks['agent/request-context']({agent,turn:1,step:1},async()=>({messages:[message]}))
      modelRequests.push(request)
      const context=JSON.parse(request.messages[0].content.at(-1).text.split('【当前应用资料】')[1])
      // A deterministic model response uses the actual target in the delivered request.
      const target=context.previewMarks.marks[0].target.elements[0].selector
      const find='id="'+target.slice(1)+'">提交'
      await tools[0].execute({op:'patch',edits:[{find,replace:find.replace('提交','确认发送')}]},{agent,signal:new AbortController().signal})
      hooks['session/event'](agent.session,{type:'turn/end',data:{turn:1,reason:{kind:'completed'}}})
      res.end(JSON.stringify({ok:true,value:{accepted:true}}))
    }catch(error){res.statusCode=400;res.end(JSON.stringify({ok:false,error:{message:error.message}}))}
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  url='http://127.0.0.1:'+server.address().port
  client=conversationSource()
  runtime=file('dsh-client-runtime')
  boot=(await build({stdin:{resolveDir:process.cwd(),contents:`
    import * as React from 'react';import * as jsx from 'react/jsx-runtime';import * as dom from 'react-dom';import {createRoot} from 'react-dom/client';
    import {installImageFactoryContext} from './scripts/lib/image-factory-native.mjs';
    import {factoryMarkReferenceCodec} from './scripts/lib/app-factory-preview-marks.mjs';
    import {bindAppFactoryAgent} from './src/preload/app-factory/agent';
    import {factoryPreviewKey} from './src/shared/app-factory-preview-marks';
    import {mountAppFactoryPreview} from './src/preload/app-factory/runtime';
    import {factoryMarkButton,mountFactoryPreviewMarks} from './src/preload/app-factory/preview-marks';
    import markStyles from './src/preload/app-factory/preview-marks.css?raw';
    const fake=new Proxy(function(){},{get:()=>fake,apply:()=>fake,construct:()=>({})});
    const primitives=new Proxy({Tooltip:({children})=>children,useAnchoredMaxHeight:()=>1000},{get:(target,key)=>target[key]??fake});
    const mods=id=>id==='react'?React:id==='react/jsx-runtime'?jsx:id==='react-dom'?dom:id==='react-dom/client'?{createRoot}:id==='@deepseek-ai/dsh-client-ui-primitives'?primitives:fake;
    const rt=window.desc[0].factory(mods), client=window.desc[1].factory(id=>id==='@deepseek-ai/dsh-client-runtime/client'?rt:mods(id));
    window.mount=async html=>{
      const state={current:'session-A'}, shells=new Map(), notes=[],parent=document.body.dataset;
      const sessions={list:{getSnapshot:()=>state,subscribe:()=>()=>{}},binding:()=>undefined};
      const context={id:'project-A',title:'当前应用',mode:'author',description:'',html};
      const agent=bindAppFactoryAgent(document,{getContext:()=>context,onArtifact:(_id,artifact)=>{context.html=artifact.html},onControl:()=>{}});
      const getInput=id=>shells.get(id);
      const factory=installImageFactoryContext({doc:document,win:window,sessions,getInput,getPending:()=>undefined});
      client.useFactoryForTest(factory);
      const codec=factoryMarkReferenceCodec(()=>factory.previewMarks);
      const shell=new client.SessionInputShell({actx:{},inputTriggers:()=>({adjudicate:async()=>undefined,track(){},arbitrate:()=>'pass',serializeReference:(_source,raw)=>codec.codec.serialize(raw)}),
        defaultSink:async(text,images,mode,admission)=>{
          const session={sessionId:state.current,prompt:async content=>{
            const reply=await fetch('/native',{method:'POST',body:JSON.stringify({sessionId:state.current,content})}).then(r=>r.json());
            if(reply.ok)createRoot(document.querySelector('#history')).render(client.historyForTest(content[0].text.split('\\n<odyssey-app-turn')[0]));
            return reply;
          }};
          shell.commitSend(images,admission.draft);
          try{const result=await factory.prompt(session,[{type:'text',text}],mode);if(!result.ok)throw Error(result.error.message)}
          catch(error){window.failed=error.message;shell.restoreDraftState(admission)}
        }});
      shells.set('session-A',shell);
      const other=new client.SessionInputShell({actx:{},defaultSink:()=>{}});shells.set('session-B',other);
      parent.workspaceSurface='app-factory';parent.appFactoryProject=context.id;parent.appFactoryChatSession=state.current;
      const previewKey=await factoryPreviewKey(context.html),scope={projectId:context.id,sessionId:state.current,previewKey};
      const event=(command,otherScope=scope)=>document.dispatchEvent(new CustomEvent('sherlock:app-factory-preview-mark',{detail:{...otherScope,...command}}));
      document.addEventListener('sherlock:app-factory-preview-marks',e=>notes.push(e.detail));
      const first=crypto.randomUUID(),second=crypto.randomUUID();
      const add=id=>event({op:'add',id,target:{kind:'point',region:{x:.4,y:.2},viewport:{width:960,height:640,scrollX:0,scrollY:80},path:'index.html',elements:[{tag:'button',selector:id===first?'#confirm':'#other',text:'提交'}]}});
      const useInput=selector=>selector(React.useSyncExternalStore(shell.state.subscribe,shell.state.getSnapshot));
      const root=createRoot(document.querySelector('#composer'));
      root.render(React.createElement(client.InputBarForTest,{useInput,useSession:sel=>sel({subagent:null,running:false,removed:false}),inputActions:shell.actions,keyboard:shell,useNotices:sel=>sel(null),useLexicon:sel=>sel(new Map()),useMenuLauncher:sel=>sel(null),useProjection:()=>undefined,sessionId:'session-A',variant:'hero',renderSlot:()=>null,t:key=>key,resolveSubmitMode:()=> 'queue',researchArtifactReferences:[],eworkNotes:true}));
      window.dshDesktop={appFactoryPrepare:(id,prompt,marks)=>agent.prepare(id,prompt,undefined,marks),appFactoryCancel:agent.cancel};
      window.probe={context,scope,notes,first,second,shell,other,add,event,select(project,session){parent.appFactoryProject=project;parent.appFactoryChatSession=state.current=session;document.dispatchEvent(new CustomEvent('sherlock:app-factory-session-change',{detail:{sessionId:session}}));}};
      window.probe.openPreview=()=>{
        const pane=document.createElement('section'),stage=document.createElement('div'),frameHost=document.createElement('div');
        pane.className='af-author-preview';stage.className='af-preview-stage';frameHost.className='af-preview-frame';
        pane.style.cssText='position:absolute;left:12px;top:55px;width:560px;height:400px';
        document.querySelector('#odyssey-right-workspace-panel').style.cssText='position:absolute;right:12px;top:30px;width:550px';
        const style=document.createElement('style');style.textContent=markStyles;document.head.append(style);
        stage.append(frameHost);pane.append(stage);document.body.append(pane);
        const button=factoryMarkButton(document);document.querySelector('#preview-editor').replaceWith(button);
        const preview=mountAppFactoryPreview(frameHost,context.html);
        const controls=mountFactoryPreviewMarks(stage,button,preview.marks,{...scope,current:()=>true,showPreview:()=>{},report:message=>{window.previewError=message}});
        controls.show(true);
        window.probe.reopenSaved=()=>{controls.dispose();preview.dispose();mountAppFactoryPreview(frameHost,context.html)};
      };
      event({op:'read'});
    };
  `},bundle:true,write:false,format:'iife',platform:'browser',loader:{'.css':'text','.svg':'dataurl'},plugins:[{name:'isolated-electron',setup(plugin){
    plugin.onResolve({filter:/^electron$/},()=>({path:'electron',namespace:'test'}))
    plugin.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export const ipcRenderer={}' }))
  }}]})).outputFiles[0].text
  const modulePath=process.env.PLAYWRIGHT_MODULE_PATH||'/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js'
  const {chromium}=await import(/* @vite-ignore */ pathToFileURL(modulePath).href)
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||'/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'})
},30000)
afterAll(async()=>{dispose?.();await browser?.close();if(server)await new Promise(resolve=>server.close(resolve))})

async function fixture(){
  const page=await browser.newPage()
  page.setDefaultTimeout(2200)
  await page.goto(url)
  await page.evaluate(()=>{window.desc=[];window.__ModuleLoader__={load:def=>window.desc.push(def)}})
  for(const script of [runtime,client,boot])await page.addScriptTag({content:script})
  const css=[...client.matchAll(/const css(?:\$\d+)? = ("(?:[^"\\]|\\.)*");/g)].map(match=>JSON.parse(match[1])).filter(s=>s.includes('.uV2eYG_chip')).join('\n')
  await page.addStyleTag({content:css+'\n'+readFileSync('src/preload/figma-inline-references.css','utf8')+'\n#composer{width:550px}'})
  await page.evaluate(html=>window.mount(html),html)
  await page.locator('textarea').waitFor()
  return page
}

it('marks one of two identical buttons in the live preview and sends its native composer reference to a real app_factory patch',async()=>{
 const page=await fixture()
 try{
  const input=page.locator('#odyssey-right-workspace-panel textarea'), chip=page.locator('[data-reference-source="app-factory-mark"]')
  await page.evaluate(()=>window.probe.openPreview())
  await input.fill('请修改，保留另一个按钮')
  await input.evaluate(el=>el.setSelectionRange(3,3))
  await page.getByRole('button',{name:'标注应用预览'}).click()
  await page.getByRole('button',{name:'点选',exact:true}).click()
  const app=page.frameLocator('iframe'),target=app.locator('#confirm')
  const point=await target.boundingBox()
  const expected=await target.evaluate(el=>{const r=el.getBoundingClientRect();return{x:(r.left+r.width/2)/innerWidth,y:(r.top+r.height/2)/innerHeight,width:innerWidth,height:innerHeight}})
  await page.mouse.click(point.x+point.width/2,point.y+point.height/2)
  const comment=page.getByRole('textbox',{name:'标注备注'})
  await comment.fill('只修改这一个')
  await chip.waitFor()
  const markId=await page.evaluate(()=>window.probe.notes.at(-1).marks[0].id)
  expect(await chip.locator('[data-app-factory-mark-pin]').innerText()).toBe('1')
  expect(await chip.innerText()).toContain('提交')
  expect(await comment.evaluate(el=>el===document.activeElement)).toBe(true)
  expect(await page.evaluate(()=>window.probe.shell.snapshot.draft)).toBe('请修改 \uFFFC 只修改这一个 ，保留另一个按钮')
  expect(modelRequests).toHaveLength(0)
  await chip.click()
  await expect.poll(()=>page.evaluate(()=>window.probe.notes.at(-1).revealId)).toBe(markId)
  await input.evaluate(el=>el.setSelectionRange(el.value.length,el.value.length))
  await input.press('Enter')
  await expect.poll(()=>modelRequests.length).toBe(1)
  const request=modelRequests[0]
  expect(request.tools.map(t=>t.name)).toEqual(['app_factory'])
  const data=JSON.parse(request.messages[0].content.at(-1).text.split('【当前应用资料】')[1])
  expect(data.previewMarks).toMatchObject({projectId:'project-A',sessionId:'session-A',marks:[{id:markId,ordinal:1,comment:'只修改这一个',target:{kind:'point',path:'index.html',viewport:{width:expected.width,height:expected.height},elements:[{selector:'#confirm',text:'提交'}]}}]})
  const location=data.previewMarks.marks[0].target.region
  expect(location.x).toBeCloseTo(expected.x,2);expect(location.y).toBeCloseTo(expected.y,2)
  expect(nativeMessages[0].content[0].text).toContain('〔应用标记 #1 "提交"〕 只修改这一个')
  expect(nativeMessages[0].content[0].text).not.toContain('odyssey-app-mark:')
  await expect.poll(()=>page.evaluate(()=>window.probe.context.html)).toBe(html.replace('id="confirm">提交','id="confirm">确认发送'))
  await expect.poll(()=>page.locator('#history [data-ref-chip="app-factory-mark"]').innerText()).toContain('提交')
  expect(await page.evaluate(id=>window.probe.notes.some(s=>s.submittedIds?.includes(id)),markId)).toBe(true)
  expect(await page.evaluate(()=>window.probe.notes.at(-1).marks[0].referenced)).toBe(false)
  await page.evaluate(()=>window.probe.reopenSaved())
  await app.getByRole('button',{name:'确认发送',exact:true}).waitFor()
  expect(await app.locator('#other').textContent()).toBe('提交')
 }finally{await page.close()}
})

it('isolates projects and sessions, removes and restores native references, and retains preview pins after chip deletion',async()=>{
 const page=await fixture()
 try{
  const input=page.locator('textarea')
  await input.fill('原草稿')
  await page.evaluate(()=>{const p=window.probe;p.add(p.first);p.event({op:'comment',id:p.first,comment:'第一个'});p.add(p.second);p.event({op:'comment',id:p.second,comment:'第二个'})})
  const chips=page.locator('[data-reference-source="app-factory-mark"]')
  await expect.poll(()=>chips.count()).toBe(2)
  await chips.first().click()
  await chips.first().locator('button[aria-label="移除引用"]').click()
  await expect.poll(()=>chips.count()).toBe(1)
  expect(await page.evaluate(()=>window.probe.notes.at(-1).marks.map(m=>m.referenced))).toEqual([false,true])
  expect(await page.evaluate(()=>window.probe.shell.snapshot.draft)).not.toContain('第一个')
  await page.evaluate(()=>{const p=window.probe;p.event({op:'reference',id:p.first});p.event({op:'remove',id:p.first})})
  await expect.poll(()=>chips.count()).toBe(1)
  expect(await chips.locator('[data-app-factory-mark-pin]').innerText()).toBe('1')
  await page.evaluate(()=>{const p=window.probe;p.event({op:'undo'});p.select('project-A','session-B');p.event({op:'comment',id:p.first,comment:'串会话'});p.event({op:'read'},{...p.scope,sessionId:'session-B'})})
  expect(await page.evaluate(()=>window.probe.notes.at(-1).marks)).toEqual([])
  expect(await page.evaluate(()=>window.probe.other.snapshot.draft)).toBe('')
  await page.evaluate(()=>{const p=window.probe;p.select('project-B','session-A');p.event({op:'remove',id:p.first});p.select('project-A','session-A');p.event({op:'read'})})
  expect(await page.evaluate(()=>window.probe.notes.at(-1).marks.map(m=>[m.ordinal,m.comment,m.referenced]))).toEqual([[1,'第一个',true],[2,'第二个',true]])
 }finally{await page.close()}
})

it('keeps the complete native draft and blocks a marked turn when its preview revision changed',async()=>{
 const page=await fixture(), admitted=nativeMessages.length
 try{
  const input=page.locator('textarea')
  await input.fill('保留文字')
  await page.evaluate(()=>{const p=window.probe;p.add(p.first);p.event({op:'comment',id:p.first,comment:'改旧按钮'});p.context.html=p.context.html.replace('原稿','另一个版本')})
  const before=await page.evaluate(()=>window.probe.shell.snapshot.draft)
  await input.press('Enter')
  await expect.poll(()=>page.evaluate(()=>window.failed)).toContain('预览或会话已变化')
  expect(nativeMessages.length).toBe(admitted)
  expect(await page.evaluate(()=>window.probe.shell.snapshot.draft)).toBe(before)
  expect(await page.locator('[data-reference-source="app-factory-mark"]').count()).toBe(1)
 }finally{await page.close()}
})
