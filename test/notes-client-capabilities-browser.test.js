import {afterAll,beforeAll,expect,it} from 'vitest'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {esbuildRawSource} from './helpers/esbuild-raw-source.mjs'
const repo=process.cwd(),require=createRequire(import.meta.url),{build}=require('esbuild')
// Keep the Node-only patch pipeline outside the browser, as in the packaged client.
const {createNotesActivityStore}=require('../scripts/lib/notes-activity.mjs')
let browser,script,css
beforeAll(async()=>{
 const output=await build({stdin:{resolveDir:repo,loader:'tsx',contents:`
import React from 'react';import {createRoot} from 'react-dom/client';import {NotesApp} from './src/preload/notes/editor';
import '@blocknote/mantine/style.css';import './src/preload/notes/style.css';window.noteActivity=(${createNotesActivityStore.toString()})(document);
window.calls=[];window.receipts=[];window.reviewJobs=[];window.saved=null;window.effects=[];window.failCreate=false;window.stageEffects=[];window.saveAttempts=0;const pending=new Map(),dataPending=new Map();let dataSequence=0,dataRevision=1,dataEnabled=true,dataInterval=1;
window.autoRefresh=async(nodeId)=>{
 const send=(method,args)=>new Promise((resolve,reject)=>{const requestId='automatic-'+(++dataSequence);dataPending.set(requestId,{resolve,reject});document.dispatchEvent(new CustomEvent('sherlock:notes-component-data-action',{detail:{requestId,sessionId:'composed',method,args,selectedIds:[nodeId],expiresAt:Date.now()+35000}}))});
 const before=await send('inspect',{ids:[nodeId]}),spec={...before.nodes[0].content.containerSpec,rows:[[99]]};
 await send('apply',{requestId:'automatic-apply-'+dataSequence,revision:before.revision,changes:[{op:'update',id:nodeId,fields:{containerSpec:spec}}]});
};
const bridge={request:async(method,input)=>{window.calls.push({method,input});
 if(method==='capability-ready'){window.externalReady=input;return{ok:true}}
 if(method==='load')return {saved:window.restoreContent||{title:'组合验收',blocks:[{id:'p',type:'paragraph',content:[{type:'text',text:'保留我的富文本正文',styles:{bold:true}}]}],yjs:'',revision:0,updatedAt:0}};
 if(method==='save'){if(window.holdNextSave){window.holdNextSave=false;await new Promise(resolve=>window.completePendingSave=resolve)}if(window.saveFailure){window.saveAttempts++;const fail=()=>{if(window.saveFailure==='exception')throw Error('磁盘写入失败');return{status:'conflict'}};if(window.saveAttempts===1)return fail();return new Promise((resolve,reject)=>{window.completeSave=()=>{try{resolve(fail())}catch(error){reject(error)}}})}window.saved=input.content;return {status:'saved',saved:{...input.content,revision:input.revision+1}}}
 if(method==='challenge')return new Promise(resolve=>window.reviewJobs.push({input,resolve}));
 if(method==='component-data-reply'){const job=dataPending.get(input.requestId);if(job){dataPending.delete(input.requestId);input.error?job.reject(Error(input.error)):job.resolve(input.result)}return{ok:true}}
 if(method==='component-data-capability'){
  const send=(method,args)=>new Promise((resolve,reject)=>{const requestId='data-'+(++dataSequence);dataPending.set(requestId,{resolve,reject});document.dispatchEvent(new CustomEvent('sherlock:notes-component-data-action',{detail:{requestId,sessionId:input.sessionId,method,args,selectedIds:[input.nodeId],guardId:input.executionId,expiresAt:Date.now()+35000}}))});
  const before=await send('inspect',{ids:[input.nodeId]});
  if(input.action==='configure'){dataEnabled=input.settings.enabled;dataInterval=input.settings.intervalMinutes;dataRevision++}
  if(input.action==='refresh'){const spec={...before.nodes[0].content.containerSpec,rows:[[43]]};await send('apply',{requestId:'actual-refresh',revision:before.revision,changes:[{op:'update',id:input.nodeId,fields:{containerSpec:spec}}]})}
  return{bound:true,nodeId:input.nodeId,revision:dataRevision,enabled:dataEnabled,intervalMinutes:dataInterval,status:input.action==='refresh'?'success':dataEnabled?'idle':'paused',sourceNames:['合成测试来源'],...(input.action==='refresh'?{lastSuccess:123}:{} )}
 }
 if(method==='render')return{html:'<p>组件数据 42</p>',document:'<!doctype html><body><p>组件数据 42</p></body>'};
 if(method==='component-render')return{ok:true};
 if(method==='capability-reply'){if(input.effect){window.stageEffects.push(input.effect);return{ok:true}};const item=pending.get(input.requestId);if(item){pending.delete(input.requestId);input.error?item.reject(Error(input.error)):item.resolve(input.result)}return{ok:true}}
 if(method==='component-snapshots')return[];
 if(method==='export'){window.effects.push({kind:'export',content:input.content});return {status:'saved',path:'/tmp/native-composition.pdf'}}
 if(method==='generate'&&input.entryPoint==='component')return new Promise(resolve=>{window.completeCard=()=>resolve(window.failCreate?{kind:'conversation',markdown:'请提供数据。'}:{kind:'component',...(window.verified?{sourceResult:{status:'verified',recipe:{}}}:{}),node:{id:'generated',title:'新组件',generationStatus:'completed',containerSpec:{version:1,type:'table',title:'新组件',columns:['值'],rows:[[42]]}}})});
 if(method==='generate'){
  window.ordinaryInput=input;
  if(window.pauseBeforeCapabilities)await new Promise(resolve=>window.resumeCapabilities=resolve);
  const invoke=(action,args)=>new Promise((resolve,reject)=>{const requestId='cap-'+(window.receipts.length+1);pending.set(requestId,{resolve,reject});document.dispatchEvent(new CustomEvent('sherlock:notes-capability-action',{detail:{requestId,generationId:input.requestId,sessionId:input.sessionId,context:{...input.capabilityContext,owner:'alice',mode:'notes',editable:true},action,args}}))});
  const commands=window.capabilityCommands||[['notes.components.create',{prompt:'创建展示42的表格',requestContext:{images:input.images,context:input.context,title:input.title,markdown:input.markdown,selection:input.selection}}],['notes.components.style',{scope:'note',theme:'enterprise',titleBar:false,frame:false}],['notes.export',{format:'pdf'}]];for(const [action,args] of commands){let receipt;try{receipt=await invoke(action,typeof args==='function'?args(window.receipts):args)}catch(error){receipt={status:'failed',message:error.message}}window.receipts.push(receipt);if(receipt.status!=='succeeded')break;if(window.pauseAfterCommand===window.receipts.length)await new Promise(resolve=>window.resumeCapabilities=resolve)}
  if(window.holdOrdinaryFinal)await new Promise(resolve=>{window.finishOrdinaryFinal=resolve});
  return{kind:'conversation',markdown:'操作回执已确认'}
 }
 return{}},draft:async()=>{}};
window.externalGeneration='harness:external-fixture';let externalSequence=0;
window.externalInvoke=(action,args={})=>new Promise((resolve,reject)=>{const requestId='external-'+(++externalSequence),context=window.externalContext||{documentId:window.externalReady.documentId,owner:'alice',sessionId:'composed',mode:'notes',editable:true,selectedBlockIds:[],selectedParagraphIds:[]};pending.set(requestId,{resolve:result=>{if(action==='context.acquire')window.externalContext={...context,...result.context};resolve(result)},reject});document.dispatchEvent(new CustomEvent('sherlock:notes-capability-action',{detail:{requestId,generationId:window.externalGeneration,sessionId:'composed',context,action,args}}))});
window.acquireExternal=()=>window.externalInvoke('context.acquire');
window.mountNotes=()=>{window.root=createRoot(document.querySelector('#notes'));window.root.render(<NotesApp sessionId='composed' bridge={bridge} dark={false} navigate={()=>{}}/>)};window.mountNotes();
`},bundle:true,platform:'browser',format:'iife',write:false,outfile:'fixture.js',conditions:['browser','import','style'],define:{'process.env.NODE_ENV':'"production"'},loader:{'.woff':'dataurl','.woff2':'dataurl','.svg':'dataurl'},plugins:[esbuildRawSource(),{name:'expose-editor',setup(b){b.onLoad({filter:/preload\/notes\/editor\.tsx$/},async a=>({contents:(await readFile(a.path,'utf8')).replace('  const slashMenu = useMemo','  window.noteEditor=editor;window.noteChallenge=challenge; const slashMenu = useMemo'),loader:'tsx'}))}},{name:'svg',setup(b){b.onResolve({filter:/\.svg\?inline$/},a=>({path:require('node:path').resolve(a.resolveDir,a.path.slice(0,-7)),namespace:'svg'}));b.onLoad({filter:/.*/,namespace:'svg'},async a=>({contents:'export default '+JSON.stringify('data:image/svg+xml;base64,'+Buffer.from(await readFile(a.path)).toString('base64')),loader:'js'}))}}]})
 script=output.outputFiles.find(f=>f.path.endsWith('.js')).text;css=output.outputFiles.find(f=>f.path.endsWith('.css')).text
 const pw=await import(process.env.SHERLOCK_TEST_PLAYWRIGHT||'/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js');browser=await (pw.default||pw).chromium.launch({headless:true,executablePath:process.env.SHERLOCK_TEST_CHROMIUM||'/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'})
},30000)
afterAll(async()=>browser?.close())
async function fixture(){const context=await browser.newContext({viewport:{width:1100,height:900}}),page=await context.newPage(),errors=[];page.setDefaultTimeout(3500);page.on('pageerror',e=>errors.push(e.message));await page.route('http://127.0.0.1/note-capability',route=>route.fulfill({contentType:'text/html',body:'<body><section class="en-root" style="left:10px;right:10px"><div id="notes" class="en-editor-host"></div></section></body>'}));await page.goto('http://127.0.0.1/note-capability');await page.addStyleTag({content:css});await page.addScriptTag({content:script});await page.locator('.en-title').waitFor();await page.evaluate(()=>window.noteEditor.replaceBlocks(window.noteEditor.document,[{id:'p',type:'paragraph',content:[{type:'text',text:'保留我的富文本正文',styles:{bold:true}}]}]));return{context,page,errors}}
it.each([false,true])('waits for confirmation before styling or exporting a new note component (source bound: %s)',async verified=>{
 const {context,page,errors}=await fixture()
 try{
  await page.evaluate(verified=>{
   window.verified=verified
   window.capabilityCommands=[['notes.components.create',{prompt:'创建展示42的表格'}],['notes.export',{format:'pdf'}]]
   document.dispatchEvent(new CustomEvent('sherlock:notes-submit',{detail:{sessionId:'composed',prompt:'创建一个表格组件，然后导出 PDF。',images:[]}}))
  },verified)
  await page.waitForFunction(()=>typeof window.completeCard==='function')
  expect(await page.evaluate(()=>window.ordinaryInput.mode)).toBe('write')
  await page.evaluate(()=>window.completeCard())
  const apply=page.getByRole('button',{name:'应用修改',exact:true})
  await apply.waitFor()
  const pending=await page.evaluate(()=>({receipts:window.receipts,blocks:window.noteEditor.document,effects:window.effects,requestId:window.ordinaryInput.requestId}))
  expect(pending.receipts[0]).toMatchObject({status:'succeeded',data:{pendingPreview:true,actionId:pending.requestId}})
  expect(pending.receipts[1]).toMatchObject({status:'pending',message:expect.stringContaining('应用修改')})
  expect(pending.blocks.some(b=>b.type==='research')).toBe(false)
  expect(pending.effects).toEqual([])
  expect(await page.evaluate(()=>window.calls.some(c=>c.method==='component-data'&&c.input.action==='bind-generated'))).toBe(false)
  await apply.click()
  await page.waitForFunction(()=>window.saved?.blocks.some(b=>b.type==='research'))
  await apply.waitFor({state:'hidden'})
  expect(await page.evaluate(()=>window.calls.some(c=>c.method==='component-data'&&c.input.action==='bind-generated'))).toBe(verified)
  await page.evaluate(()=>{
   window.capabilityCommands=[['notes.components.style',{scope:'note',theme:'enterprise',titleBar:false,frame:false}],['notes.export',{format:'pdf'}]]
   document.dispatchEvent(new CustomEvent('sherlock:notes-submit',{detail:{sessionId:'composed',prompt:'设置易方达主题，隐藏顶栏和外框并导出 PDF。',images:[]}}))
  })
  await page.waitForFunction(()=>window.receipts.length===4)
  const result=await page.evaluate(()=>({receipts:window.receipts,saved:window.saved,effects:window.effects}));expect(result.receipts.map(r=>r.status)).toEqual(['succeeded','pending','succeeded','succeeded']);expect(result.effects).toHaveLength(1);expect(result.effects[0].content.blocks).toEqual(result.saved.blocks);expect(result.saved.blocks[0].content[0]).toMatchObject({text:'保留我的富文本正文',styles:{bold:true}})
  const research=result.saved.blocks.find(b=>b.type==='research');expect(JSON.parse(research.props.payload)).toMatchObject({notePresentation:{theme:'enterprise',titleBar:false,frame:false},containerSpec:{rows:[[42]]}})
  await expect.poll(()=>page.locator('[data-note-titlebar=hidden]>.en-research-header').isHidden()).toBe(true);expect(await page.locator('[data-note-presentation]').getAttribute('data-workbench-style')).toBe('enterprise')
  const original=await page.evaluate(()=>{window.originalEditor=window.noteEditor;return JSON.stringify(window.noteEditor.document)})
  for(const locale of ['en','zh','en']){
   await page.evaluate(locale=>document.documentElement.dataset.odysseyLocale=locale,locale)
   await page.getByRole('textbox',{name:locale==='en'?'Note title':'笔记标题',exact:true}).waitFor()
   const card=page.locator('[data-id="'+research.id+'"]'),guard=card.locator('.en-component-scroll-guard')
   await expect.poll(()=>card.locator('.en-component-scroll-guard,.en-component-presentation-controls').count()).toBeGreaterThan(0)
   if(await guard.count())await guard.click()
   if(verified){
    // Bound native components use the common Research menu and resize handles.
    await card.locator('.en-native-component[data-selected=true]').waitFor()
    expect(await card.locator('.en-component-presentation-controls').count()).toBe(0)
    expect(await page.evaluate(()=>window.originalEditor===window.noteEditor)).toBe(true)
    expect(await page.evaluate(()=>JSON.stringify(window.noteEditor.document))).toBe(original)
    continue
   }
   const controls=card.locator('.en-component-presentation-controls')
   await expect.poll(()=>controls.locator('summary').getAttribute('aria-label')).toBe(locale==='en'?'Component style':'组件样式')
   if(await controls.getAttribute('open')===null)await controls.locator('summary').click()
   expect(await controls.getByRole('combobox',{name:locale==='en'?'Component color theme':'组件配色'}).inputValue()).toBe('enterprise')
   expect(await controls.getByRole('checkbox',{name:locale==='en'?'Show component title bar':'显示组件顶栏'}).isChecked()).toBe(false)
   expect(await controls.getByRole('checkbox',{name:locale==='en'?'Show component frame':'显示组件外框'}).isChecked()).toBe(false)
   expect(await controls.locator('option[value=enterprise]').textContent()).toBe(locale==='en'?'EFund':'易方达')
   expect(await page.evaluate(()=>window.originalEditor===window.noteEditor)).toBe(true)
   expect(await page.evaluate(()=>JSON.stringify(window.noteEditor.document))).toBe(original)
  }
  if(verified){expect(errors).toEqual([]);return}
  const frame=page.getByRole('checkbox',{name:'Show component frame'}),readFrame=()=>page.evaluate(()=>JSON.parse(window.saved.blocks.find(b=>b.type==='research').props.payload).notePresentation.frame)
  await frame.check();await expect.poll(readFrame).toBe(true)
  await expect.poll(()=>page.locator('[data-note-frame=visible]').evaluate(el=>getComputedStyle(el).borderTopWidth)).toBe('1px')
  await frame.uncheck();await expect.poll(readFrame).toBe(false)
  await expect.poll(()=>page.locator('[data-note-frame=hidden]').evaluate(el=>getComputedStyle(el).borderTopWidth)).toBe('0px')
  expect(errors).toEqual([])
 }catch(error){console.log('CAPABILITY DEBUG',await page.evaluate(()=>({calls:window.calls,receipts:window.receipts,body:document.body.innerText})),errors);throw error}finally{await context.close()}
},15000)
it('relays a requested clarification without changing the note or exporting an incomplete result',async()=>{
 const {context,page,errors}=await fixture()
 try{await page.evaluate(()=>{window.failCreate=true;document.dispatchEvent(new CustomEvent('sherlock:notes-submit',{detail:{sessionId:'composed',prompt:'创建表格并导出PDF',images:[]}}))});await page.waitForFunction(()=>typeof window.completeCard==='function');await page.evaluate(()=>window.completeCard());await page.waitForFunction(()=>window.receipts.length===1);expect(await page.evaluate(()=>window.receipts[0])).toMatchObject({status:'pending',message:expect.stringContaining('请提供数据。')});expect(await page.evaluate(()=>window.effects)).toEqual([]);expect(await page.evaluate(()=>window.noteEditor.document.some(b=>b.type==='research'))).toBe(false);expect(await page.locator('.en-document').innerText()).toContain('保留我的富文本正文');expect(errors).toEqual([])}finally{await context.close()}
},15000)

it('keeps actual receipt progress bound to the active request without revealing private reasoning',async()=>{
 const {context,page,errors}=await fixture()
 try{
  await page.evaluate(()=>{
   window.holdOrdinaryFinal=true;window.capabilityCommands=[['notes.blocks.align',{scope:'note',target:'paragraphs',alignment:'center'}]]
   document.dispatchEvent(new CustomEvent('sherlock:notes-submit',{detail:{sessionId:'composed',prompt:'将笔记正文居中',images:[]}}))
  })
  await page.waitForFunction(()=>typeof window.finishOrdinaryFinal==='function')
  const row=await page.evaluate(()=>{
   const requestId=window.ordinaryInput.requestId
   const send=detail=>document.dispatchEvent(new CustomEvent('sherlock:notes-generation-progress',{detail}))
   send({sessionId:'composed',requestId,stage:'thinking',reasoning:'实际说明仍在生成',outputChars:0})
   send({sessionId:'composed',requestId,capabilityProgress:window.receipts.map(receipt=>({...receipt,capability:'notes.blocks.align'}))})
   send({sessionId:'another-note',requestId,capabilityProgress:[{status:'failed',message:'不属于当前笔记'}]})
   send({sessionId:'composed',requestId:'stale-request',reasoning:'不属于当前请求',capabilityProgress:[]})
   return window.noteActivity.snapshot('composed').find(row=>row.requestId===requestId)
  })
  expect(row).not.toHaveProperty('reasoning')
  expect(row).toMatchObject({phase:'generating',stage:'thinking',capabilityProgress:[{capability:'notes.blocks.align',status:'succeeded',effect:{state:'saved',kind:'alignment'}}]})
  expect(await page.evaluate(()=>window.noteActivity.snapshot('another-note'))).toEqual([])
  await page.evaluate(()=>window.finishOrdinaryFinal())
  await expect.poll(()=>page.evaluate(()=>window.noteActivity.snapshot('composed')[0]?.phase)).toBe('replied')
  const before=await page.evaluate(()=>JSON.stringify(window.noteActivity.snapshot('composed')))
  await page.evaluate(()=>document.dispatchEvent(new CustomEvent('sherlock:notes-generation-progress',{detail:{sessionId:'composed',requestId:window.ordinaryInput.requestId,capabilityProgress:[{status:'failed',message:'过期结果'}]}})))
  expect(await page.evaluate(()=>JSON.stringify(window.noteActivity.snapshot('composed')))).toBe(before)
  expect(errors).toEqual([])
 }finally{await context.close()}
},15000)

it.each(['conflict','exception'])('retains only applied creation after a real editor %s save failure and cancellation',async(saveFailure)=>{
 const {context,page,errors}=await fixture()
 try{
  // The external editor lease writes directly. The right composer instead
  // requires confirmation before it can save a new component.
  await page.evaluate(async saveFailure=>{
   await window.acquireExternal()
   window.saveFailure=saveFailure
   window.verified=true
   window.externalInvoke('notes.components.create',{prompt:'创建展示42的表格',requestContext:{sourceInstruction:'创建展示42的表格',context:{scope:'note',components:[]},images:[]}}).then(value=>window.receipts.push(value))
  },saveFailure)
  await page.waitForFunction(()=>typeof window.completeCard==='function');await page.evaluate(()=>window.completeCard())
  // The first, inner save has failed. Hold the outer save until cancellation,
  // exercising the real editor queue and both callers of its persistence API.
  await page.waitForFunction(()=>typeof window.completeSave==='function')
  await page.evaluate(()=>{document.dispatchEvent(new CustomEvent('sherlock:notes-capability-action',{detail:{sessionId:'composed',requestId:'external-2',cancel:true}}));window.completeSave()})
  await page.waitForFunction(()=>window.receipts.length===1)
  const result=await page.evaluate(()=>({receipt:window.receipts[0],stages:window.stageEffects,saved:window.saved,blocks:window.noteEditor.document,exports:window.effects,calls:window.calls}))
  expect(result.saved).toBeNull();expect(result.exports).toEqual([])
  expect(result.receipt).toMatchObject({status:'cancelled',effect:{state:'applied'}})
  expect(result.stages.every(effect=>effect.state!=='saved')).toBe(true)
  expect(result.receipt.message).toContain('尚未确认保存');expect(result.receipt.message).not.toContain('已生成并保存')
  const created=result.blocks.find(block=>block.id===result.receipt.blockId)
  expect(JSON.parse(created.props.payload).containerSpec.rows).toEqual([[42]])
  expect(result.blocks[0].content[0]).toMatchObject({text:'保留我的富文本正文',styles:{bold:true}})
  expect(result.calls.some(call=>call.method==='component-data'&&call.input.action==='bind-generated')).toBe(false)
  expect(await page.locator('.en-error').innerText()).toContain(saveFailure==='conflict'?'已有较新保存版本':'磁盘写入失败')
  expect(errors).toEqual([])
 }finally{await context.close()}
},15000)

async function prepareLayout(page){
 await page.evaluate(()=>{
  const node=id=>({id:'node-'+id,title:'尺寸 '+id,noteSize:{width:400,height:300},notePresentation:{theme:'enterprise'},extra:{keep:id},containerSpec:{version:1,type:'table',title:id,columns:['值'],rows:[[0],[-2]]}})
  window.noteEditor.replaceBlocks(window.noteEditor.document,[{id:'p',type:'paragraph',content:[{type:'text',text:'尺寸修改保留粗体',styles:{bold:true}}]},{id:'r1',type:'research',props:{textAlignment:'right',payload:JSON.stringify(node('one'))}},{id:'r2',type:'research',props:{textAlignment:'center',payload:JSON.stringify(node('two'))}}]);window.beforeLayout=structuredClone(window.noteEditor.document)
 })
 await page.locator('[data-note-research-block="r2"]').waitFor()
}
async function layoutCommand(page,args){
 await page.evaluate(args=>{window.receipts=[];window.capabilityCommands=[['notes.components.layout',args]];document.dispatchEvent(new CustomEvent('sherlock:notes-submit',{detail:{sessionId:'composed',prompt:'按明确范围调整研究组件尺寸',images:[]}}))},args)
 await page.waitForFunction(()=>window.receipts.length===1)
}
it('uses the real editor for whole-note and multi-selected layout, shared resize bounds and saved Yjs restoration',async()=>{
 const {context,page,errors}=await fixture()
 try{
  await prepareLayout(page)
  await layoutCommand(page,{scope:'note',width:'full',height:'auto'})
  expect(await page.evaluate(()=>window.receipts[0])).toMatchObject({status:'succeeded',effect:{kind:'layout',state:'saved',changedBlockIds:['r1','r2']}})
  let sizes=await page.evaluate(()=>window.saved.blocks.filter(b=>b.type==='research').map(b=>JSON.parse(b.props.payload).noteSize));expect(sizes).toEqual([{},{}])
  await page.locator('.bn-block-outer[data-id="r2"]').evaluate(el=>el.style.display='none')
  await layoutCommand(page,{scope:'note',width:700})
  expect(await page.evaluate(()=>JSON.parse(window.saved.blocks.find(b=>b.id==='r2').props.payload).noteSize.width)).toBe(700)
  await page.locator('.bn-block-outer[data-id="r2"]').evaluate(el=>el.style.display='')
  await page.evaluate(()=>{window.noteEditor._tiptapEditor.commands.blur();for(const [i,id]of ['r1','r2'].entries())document.dispatchEvent(new CustomEvent('sherlock:notes-reference-component',{detail:{sessionId:'composed',blockId:id,append:i>0}}))})
  await layoutCommand(page,{scope:'selected',width:460.4,height:221.8})
  expect(await page.evaluate(()=>window.ordinaryInput.capabilityContext.selectedBlockIds)).toEqual(['r1','r2'])
  expect(await page.evaluate(()=>window.receipts[0].status)).toBe('succeeded')
  sizes=await page.evaluate(()=>window.saved.blocks.filter(b=>b.type==='research').map(b=>JSON.parse(b.props.payload).noteSize));expect(sizes).toEqual([{width:460,height:222},{width:460,height:222}])
  for(const id of ['r1','r2'])expect(await page.locator('[data-note-research-block="'+id+'"]').evaluate(el=>el.getBoundingClientRect().width)).toBeCloseTo(460,0)
  await layoutCommand(page,{scope:'note',width:99999,height:1})
  const bounded=await page.evaluate(()=>window.saved.blocks.filter(b=>b.type==='research').map(b=>({size:JSON.parse(b.props.payload).noteSize,blockId:b.id})))
  for(const item of bounded){const root=page.locator('[data-note-research-block="'+item.blockId+'"]'),max=await root.evaluate(el=>{const p=el.parentElement,s=getComputedStyle(p);return Math.floor(p.clientWidth-parseFloat(s.paddingLeft||0)-parseFloat(s.paddingRight||0))});expect(item.size).toEqual({width:max,height:180})}
  await page.evaluate(()=>document.dispatchEvent(new CustomEvent('sherlock:notes-reference-component',{detail:{sessionId:'composed',blockId:'r1'}})))
  await page.locator('[data-note-research-block="r1"] .en-component-resize-width').press('Home')
  await expect.poll(()=>page.evaluate(()=>JSON.parse(window.saved.blocks.find(b=>b.id==='r1').props.payload).noteSize.width)).toBe(320)
  await page.locator('[data-note-research-block="r1"] .en-component-resize-height').press('End')
  await expect.poll(()=>page.evaluate(()=>JSON.parse(window.saved.blocks.find(b=>b.id==='r1').props.payload).noteSize.height)).toBe(2400)
  const preserved=await page.evaluate(()=>({before:window.beforeLayout,after:window.noteEditor.document}))
  expect(preserved.after[0]).toEqual(preserved.before[0])
  for(const id of ['r1','r2']){const a=preserved.after.find(b=>b.id===id),b=preserved.before.find(b=>b.id===id),an=JSON.parse(a.props.payload),bn=JSON.parse(b.props.payload);delete an.noteSize;delete bn.noteSize;expect(an).toEqual(bn);expect({...a.props,payload:''}).toEqual({...b.props,payload:''})}
  const serialized=await page.evaluate(()=>{window.restoreContent={...window.saved,revision:50,updatedAt:0};return JSON.stringify(window.restoreContent.blocks)})
  await page.evaluate(()=>{window.root.unmount();window.noteEditor=null;window.mountNotes()});await page.waitForFunction(()=>window.noteEditor&&window.noteEditor.document.some(b=>b.id==='r2'))
  expect(await page.evaluate(()=>JSON.stringify(window.noteEditor.document))).toBe(serialized)
  for(const locale of ['en','zh']){await page.evaluate(locale=>document.documentElement.dataset.odysseyLocale=locale,locale);await page.evaluate(()=>document.dispatchEvent(new CustomEvent('sherlock:notes-reference-component',{detail:{sessionId:'composed',blockId:'r1'}})));await page.getByRole('separator',{name:locale==='en'?'Resize component width':'调整组件宽度',exact:true}).first().waitFor()}
  expect(errors).toEqual([])
 }finally{await context.close()}
},20000)
it.each(['selection','document'])('rejects a captured layout after the real editor %s changes before execution',async kind=>{
 const {context,page,errors}=await fixture()
 try{
  await prepareLayout(page)
  await page.evaluate(()=>{window.noteEditor._tiptapEditor.commands.blur();for(const [i,id]of ['r1','r2'].entries())document.dispatchEvent(new CustomEvent('sherlock:notes-reference-component',{detail:{sessionId:'composed',blockId:id,append:i>0}}));window.pauseBeforeCapabilities=true})
  const pending=layoutCommand(page,{scope:'selected',width:500,height:600});await page.waitForFunction(()=>typeof window.resumeCapabilities==='function')
  await page.evaluate(kind=>{if(kind==='selection')document.dispatchEvent(new CustomEvent('sherlock:notes-reference-component',{detail:{sessionId:'composed',blockId:'r2'}}));else window.noteEditor.updateBlock('p',{content:'用户较新输入'});window.resumeCapabilities()},kind);await pending
  const result=await page.evaluate(()=>({receipt:window.receipts[0],blocks:window.noteEditor.document}));expect(result.receipt.status).toBe('failed');expect(result.receipt.message).toContain(kind==='selection'?'选中组件已变化':'内容已变化')
  expect(result.blocks.filter(b=>b.type==='research').map(b=>JSON.parse(b.props.payload).noteSize)).toEqual([{width:400,height:300},{width:400,height:300}]);expect(errors).toEqual([])
 }finally{await context.close()}
},15000)

it('applies whole-note research alignment using the real editor and preserves text, widths and other block types',async()=>{
 const {context,page,errors}=await fixture()
 try{
  await page.evaluate(()=>{
   const payload=JSON.stringify({id:'one',title:'保留数据',noteSize:{width:330,height:210},containerSpec:{version:1,type:'table',title:'数据',columns:['值'],rows:[[42]]}})
   window.noteEditor.replaceBlocks(window.noteEditor.document,[{id:'p',type:'paragraph',props:{textAlignment:'left'},content:[{type:'text',text:'保留富文本',styles:{bold:true}}]},{id:'r',type:'research',props:{payload,textAlignment:'left'}},{id:'r2',type:'research',props:{payload:payload.replace('"one"','"two"'),textAlignment:'left'}}]);window.beforeAlignment=JSON.stringify(window.noteEditor.document);
   window.capabilityCommands=[['notes.blocks.align',{scope:'note',target:'researchComponents',alignment:'right'}]];document.dispatchEvent(new CustomEvent('sherlock:notes-submit',{detail:{sessionId:'composed',prompt:'把这篇笔记里的所有研究组件右对齐，保持现有宽度。',images:[]}}))
  })
  await page.waitForFunction(()=>window.receipts.length===1)
  const result=await page.evaluate(()=>({blocks:window.noteEditor.document,before:JSON.parse(window.beforeAlignment),saved:window.saved,receipt:window.receipts[0]}))
  expect(result.receipt).toMatchObject({status:'succeeded',effect:{kind:'alignment',state:'saved'}});expect(result.blocks[0]).toEqual(result.before[0]);for(const id of ['r','r2']){const block=result.blocks.find(b=>b.id===id),before=result.before.find(b=>b.id===id);expect(block.props).toEqual({...before.props,textAlignment:'right'});expect(result.saved.blocks.find(b=>b.id===id).props).toEqual(block.props)}
  const geometry=await page.locator('[data-id="r"] .en-research').evaluate(el=>({width:el.getBoundingClientRect().width,left:getComputedStyle(el).marginLeft,right:getComputedStyle(el).marginRight}))
  expect(geometry.width).toBeCloseTo(330,0);expect(geometry.right).toBe('0px');expect(errors).toEqual([])
 }finally{await context.close()}
})

it('captures referenced paragraph IDs for selected-text alignment without touching the next paragraph',async()=>{
 const {context,page,errors}=await fixture()
 try{
  await page.evaluate(()=>{
   window.noteEditor.replaceBlocks(window.noteEditor.document,[{id:'p',type:'paragraph',content:[{type:'text',text:'选择这一段',styles:{bold:true}}]},{id:'p2',type:'paragraph',content:'不要调整这段'}])
   let from,to;window.noteEditor._tiptapEditor.state.doc.descendants((node,pos)=>{if(node.type.name==='blockContainer'&&node.attrs.id==='p'){from=pos+2;to=from+node.firstChild.content.size}})
   window.noteEditor.focus();window.noteEditor._tiptapEditor.commands.setTextSelection({from,to})
  })
  await page.evaluate(()=>{window.capabilityCommands=[['notes.blocks.align',{scope:'selected',target:'paragraphs',alignment:'center'}]];document.dispatchEvent(new CustomEvent('sherlock:notes-submit',{detail:{sessionId:'composed',prompt:'把选中的正文段落居中。',images:[]}}))})
  await page.waitForFunction(()=>window.receipts.length===1)
  const result=await page.evaluate(()=>({blocks:window.noteEditor.document,input:window.ordinaryInput,receipt:window.receipts[0]}))
  expect(result.input.capabilityContext.selectedParagraphIds).toEqual(['p']);expect(result.input.capabilityContext.selectedBlockIds).toEqual([]);expect(result.receipt.status).toBe('succeeded');expect(result.blocks[0].props.textAlignment).toBe('center');expect(result.blocks[0].content[0]).toMatchObject({text:'选择这一段',styles:{bold:true}});expect(result.blocks[1].props.textAlignment).toBe('left');expect(errors).toEqual([])
 }finally{await context.close()}
})

it('saves conversational challenge settings through the real editor and starts the resident review after the conversation',async()=>{
 const {context,page,errors}=await fixture()
 try{
  await page.evaluate(()=>{window.noteEditor._tiptapEditor.commands.blur();window.beforeChallenge=JSON.stringify(window.noteEditor.document);window.capabilityCommands=[['notes.challenge.configure',{level:3,commentsExpanded:true}]];document.dispatchEvent(new CustomEvent('sherlock:notes-submit',{detail:{sessionId:'composed',prompt:'把AI挑战切到严格，并展开评论',images:[]}}))})
  await page.waitForFunction(()=>window.receipts.length===1)
  const result=await page.evaluate(()=>({receipt:window.receipts[0],configuration:window.noteChallenge.getConfiguration(),saved:window.saved,blocks:JSON.stringify(window.noteEditor.document),before:window.beforeChallenge}))
  expect(result.receipt).toMatchObject({status:'succeeded',effect:{kind:'challenge',state:'saved',settings:{level:3,commentsExpanded:true}}})
  expect(result.receipt.message).toContain('设置已保存');expect(result.receipt.message).not.toContain('校验已完成');expect(result.configuration).toMatchObject({level:3,commentsExpanded:true})
  expect(result.saved.yjs.length).toBeGreaterThan(0);expect(result.blocks).toBe(result.before)
  await expect.poll(()=>page.evaluate(()=>window.reviewJobs.length)).toBe(1)
  expect(await page.evaluate(()=>window.reviewJobs[0].input)).toMatchObject({action:'review',level:3})
  await page.evaluate(()=>window.reviewJobs[0].resolve({version:1,issues:[],coveredBlockIds:['p'],completeBlockIds:['p'],checks:[]}))
  await expect.poll(()=>page.locator('.en-challenge-trigger').getAttribute('aria-busy')).toBe('false');expect(errors).toEqual([])
 }finally{await context.close()}
},15000)

it('uses the real editor reference and guarded data sink for one selected component without touching other note content',async()=>{
 const {context,page,errors}=await fixture()
 try{
  await page.evaluate(()=>{
   const payload=JSON.stringify({id:'source-node',kind:'generated-container',title:'已绑定数据',generationStatus:'completed',noteDataBound:true,noteSize:{width:330,height:210},containerSpec:{version:1,type:'table',title:'保留表格',columns:['值'],rows:[[42]]}})
   window.noteEditor.replaceBlocks(window.noteEditor.document,[{id:'p',type:'paragraph',content:'保留笔记正文'},{id:'source-block',type:'research',props:{payload}},{id:'other-block',type:'research',props:{payload:payload.replace('source-node','other-node')}}])
   window.noteEditor._tiptapEditor.commands.blur();window.otherPayload=window.noteEditor.getBlock('other-block').props.payload
   document.dispatchEvent(new CustomEvent('sherlock:notes-reference-component',{detail:{sessionId:'composed',blockId:'source-block'}}))
   window.capabilityCommands=[['notes.components.data',{action:'inspect'}],['notes.components.data',{action:'configure',revision:1,settings:{enabled:false,intervalMinutes:5}}],['notes.components.data',{action:'refresh',revision:2}]]
   document.dispatchEvent(new CustomEvent('sherlock:notes-submit',{detail:{sessionId:'composed',prompt:'关闭这个组件的自动刷新并改成每五分钟，然后手动刷新一次',images:[]}}))
  })
  await page.waitForFunction(()=>window.receipts.length===3)
  const result=await page.evaluate(()=>({receipts:window.receipts,input:window.ordinaryInput,blocks:window.noteEditor.document,saved:window.saved,otherPayload:window.otherPayload,calls:window.calls}))
  expect(result.input.capabilityContext.selectedBlockIds).toEqual(['source-block']);expect(result.receipts.map(row=>row.status)).toEqual(['succeeded','succeeded','succeeded'])
  expect(result.receipts[1]).toMatchObject({effect:{kind:'data',operation:'configure',state:'saved',enabled:false,intervalMinutes:5}});expect(result.receipts[2]).toMatchObject({effect:{kind:'data',operation:'refresh',state:'saved',lastSuccess:123}})
  expect(result.blocks[0].content[0].text).toBe('保留笔记正文');expect(result.blocks.find(b=>b.id==='other-block').props.payload).toBe(result.otherPayload)
  const changed=JSON.parse(result.saved.blocks.find(b=>b.id==='source-block').props.payload);expect(changed).toMatchObject({noteSize:{width:330,height:210},containerSpec:{rows:[[43]]}})
  expect(result.calls.filter(call=>call.method==='component-data-capability').every(call=>call.input.nodeId==='source-node')).toBe(true);expect(errors).toEqual([])
 }finally{await context.close()}
},15000)

async function prepareLiveData(page,commands,options={}){
 await page.evaluate(({commands,options})=>{
  const payload=JSON.stringify({id:'source-node',kind:'generated-container',title:'已绑定数据',generationStatus:'completed',noteDataBound:true,noteSize:{width:330,height:210},containerSpec:{version:1,type:'table',title:'保留表格',columns:['值'],rows:[[42]]}})
  window.noteEditor.replaceBlocks(window.noteEditor.document,[{id:'p',type:'paragraph',content:'保留笔记正文'},{id:'source-block',type:'research',props:{payload}},{id:'other-block',type:'research',props:{payload:payload.replace('source-node','other-node')}}])
  window.noteEditor._tiptapEditor.commands.blur();document.dispatchEvent(new CustomEvent('sherlock:notes-reference-component',{detail:{sessionId:'composed',blockId:'source-block'}}))
  window.capabilityCommands=commands;Object.assign(window,options)
  document.dispatchEvent(new CustomEvent('sherlock:notes-submit',{detail:{sessionId:'composed',prompt:'读取所选数据绑定并调整刷新',images:[]}}))
 },{commands,options})
}
const dataCommands=[['notes.components.data',{action:'inspect'}],['notes.components.data',{action:'configure',revision:1,settings:{enabled:false,intervalMinutes:2}}]]
it.each(['source-node','other-node'])('keeps real data commands valid after %s auto refresh before their first callback',async nodeId=>{
 const {context,page,errors}=await fixture()
 try{
  await prepareLiveData(page,dataCommands,{pauseBeforeCapabilities:true})
  await page.waitForFunction(()=>typeof window.resumeCapabilities==='function');await page.evaluate(nodeId=>window.autoRefresh(nodeId),nodeId);await page.evaluate(()=>window.resumeCapabilities())
  await page.waitForFunction(()=>window.receipts.length===2)
  const result=await page.evaluate(()=>({receipts:window.receipts,saved:window.saved,blocks:window.noteEditor.document}))
  expect(result.receipts.map(row=>row.status)).toEqual(['succeeded','succeeded'])
  expect(result.receipts[1]).toMatchObject({effect:{state:'saved',operation:'configure',intervalMinutes:2}})
  const block=result.blocks.find(block=>JSON.parse(block.props?.payload||'{}').id===nodeId);expect(JSON.parse(block.props.payload).containerSpec.rows).toEqual([[99]])
  expect(result.saved.blocks).toEqual(result.blocks);expect(result.blocks[0].content[0].text).toBe('保留笔记正文');expect(errors).toEqual([])
 }finally{await context.close()}
},15000)
it.each([false,true])('rebases a pending real save only while there is no human edit (human edit=%s)',async humanEdit=>{
 const {context,page,errors}=await fixture()
 try{
  await prepareLiveData(page,dataCommands,{holdNextSave:true})
  await page.waitForFunction(()=>typeof window.completePendingSave==='function');await page.evaluate(()=>window.autoRefresh('source-node'))
  await page.evaluate(humanEdit=>{if(humanEdit)window.noteEditor.updateBlock('p',{content:'并发正文要保留'});window.completePendingSave()},humanEdit)
  await page.waitForFunction(()=>window.receipts.length===2||window.receipts.some(row=>row.status!=='succeeded'))
  expect(await page.evaluate(()=>window.receipts.map(row=>row.status))).toEqual(humanEdit?['cancelled']:['succeeded','succeeded'])
  if(humanEdit){expect(await page.evaluate(()=>window.noteEditor.getBlock('p').content[0].text)).toBe('并发正文要保留');expect(await page.evaluate(()=>window.calls.filter(call=>call.method==='component-data-capability').length)).toBe(0)}
  else expect(await page.evaluate(()=>JSON.parse(window.saved.blocks.find(b=>b.id==='source-block').props.payload).containerSpec.rows)).toEqual([[99]])
  expect(errors).toEqual([])
 }finally{await context.close()}
},15000)
it('keeps a human edit protected after a later trusted update in the real editor',async()=>{
 const {context,page,errors}=await fixture()
 try{
  await prepareLiveData(page,dataCommands,{pauseBeforeCapabilities:true});await page.waitForFunction(()=>typeof window.resumeCapabilities==='function')
  await page.evaluate(async()=>{window.noteEditor.updateBlock('p',{content:'新正文要保留'});await window.autoRefresh('other-node');window.resumeCapabilities()})
  await page.waitForFunction(()=>window.receipts.length===1)
  expect(await page.evaluate(()=>window.receipts[0])).toMatchObject({status:'failed',message:'笔记内容已变化，请重新发送请求，较新修改已保留。'})
  expect(await page.evaluate(()=>window.calls.filter(call=>call.method==='component-data-capability').length)).toBe(0)
  expect(await page.evaluate(()=>window.noteEditor.getBlock('p').content[0].text)).toBe('新正文要保留');expect(errors).toEqual([])
 }finally{await context.close()}
},15000)


it('runs a captured external Harness lease through the real Editor create/style/layout/align/export without starting its composer planner',async()=>{
 const {context,page,errors}=await fixture()
 try{
  await page.evaluate(()=>window.acquireExternal())
  const creating=page.evaluate(()=>window.externalInvoke('notes.components.create',{prompt:'创建实际42表格',requestContext:{sourceInstruction:'明确用户创建要求',context:{scope:'note',components:[]},images:[]}}))
  await page.waitForFunction(()=>typeof window.completeCard==='function');await page.evaluate(()=>window.completeCard());expect((await creating).effect.state).toBe('saved')
  const result=await page.evaluate(async()=>{
   const style=await window.externalInvoke('notes.components.style',{scope:'note',theme:'enterprise',titleBar:false,frame:false})
   const layout=await window.externalInvoke('notes.components.layout',{scope:'note',width:'full',height:420})
   const align=await window.externalInvoke('notes.blocks.align',{scope:'note',target:'paragraphs',alignment:'center'})
   const exported=await window.externalInvoke('notes.export',{format:'md'})
   return{receipts:[style,layout,align,exported],saved:window.saved,calls:window.calls,planner:window.ordinaryInput}
  })
  expect(result.receipts.every(r=>r.status==='succeeded')).toBe(true);expect(result.planner).toBeUndefined()
  expect(result.calls.filter(c=>c.method==='generate').every(c=>c.input.entryPoint==='component')).toBe(true)
  expect(result.saved.blocks[0].content[0]).toMatchObject({text:'保留我的富文本正文',styles:{bold:true}})
  const node=JSON.parse(result.saved.blocks.find(b=>b.type==='research').props.payload);expect(node).toMatchObject({noteSize:{height:420},notePresentation:{theme:'enterprise',titleBar:false,frame:false},containerSpec:{rows:[[42]]}})
  expect(errors).toEqual([])
 }finally{await context.close()}
},15000)

it('uses the external generation for the actual guarded data sink and keeps later ordinary mutations valid after its own refresh',async()=>{
 const {context,page,errors}=await fixture()
 try{
  await page.evaluate(()=>{
   const payload=JSON.stringify({id:'source-node',kind:'generated-container',noteDataBound:true,generationStatus:'completed',containerSpec:{version:1,type:'table',title:'Actual data',columns:['Value'],rows:[[42]]}})
   window.noteEditor.replaceBlocks(window.noteEditor.document,[{id:'p',type:'paragraph',content:'正文保持'},{id:'source-block',type:'research',props:{payload}}]);window.noteEditor._tiptapEditor.commands.blur();document.dispatchEvent(new CustomEvent('sherlock:notes-reference-component',{detail:{sessionId:'composed',blockId:'source-block'}}))
  })
  const result=await page.evaluate(async()=>{
   const captured=await window.acquireExternal(),inspect=await window.externalInvoke('notes.components.data',{action:'inspect'}),configure=await window.externalInvoke('notes.components.data',{action:'configure',revision:1,settings:{enabled:false,intervalMinutes:5}}),refresh=await window.externalInvoke('notes.components.data',{action:'refresh',revision:2}),style=await window.externalInvoke('notes.components.style',{scope:'selected',theme:'enterprise'})
   return{captured,receipts:[inspect,configure,refresh,style],saved:window.saved}
  })
  expect(result.captured.context.selectedBlockIds).toEqual(['source-block']);expect(result.receipts.map(r=>r.status)).toEqual(['succeeded','succeeded','succeeded','succeeded'])
  expect(JSON.parse(result.saved.blocks.find(b=>b.type==='research').props.payload)).toMatchObject({containerSpec:{rows:[[43]]},notePresentation:{theme:'enterprise'}});expect(errors).toEqual([])
 }finally{await context.close()}
},15000)

it('rejects newer human edits and a concurrent local writer for external document leases',async()=>{
 const {context,page,errors}=await fixture()
 try{
  await page.evaluate(()=>window.acquireExternal())
  await page.evaluate(()=>window.noteEditor.updateBlock('p',{content:'较新正文'}))
  await expect(page.evaluate(()=>window.externalInvoke('notes.blocks.align',{scope:'note',target:'paragraphs',alignment:'center'}))).rejects.toThrow('笔记内容已变化')
  expect(await page.evaluate(()=>window.noteEditor.getBlock('p').content[0].text)).toBe('较新正文')
  await page.evaluate(()=>{window.pauseBeforeCapabilities=true;document.dispatchEvent(new CustomEvent('sherlock:notes-submit',{detail:{sessionId:'composed',prompt:'本地请求先占用',images:[]}}))})
  await page.waitForFunction(()=>!!window.ordinaryInput)
  await expect(page.evaluate(()=>window.acquireExternal())).rejects.toThrow('其它请求')
  expect(errors).toEqual([])
 }finally{await context.close()}
},15000)


it('keeps a concurrent composer draft unaccepted and reports busy while an external save is pending',async()=>{
 const {context,page,errors}=await fixture()
 try{
  await prepareLayout(page);await page.evaluate(()=>window.acquireExternal());await page.evaluate(()=>window.holdNextSave=true)
  const operation=page.evaluate(()=>window.externalInvoke('notes.components.style',{scope:'note',theme:'enterprise'}))
  await page.waitForFunction(()=>typeof window.completePendingSave==='function')
  const state=await page.evaluate(()=>{
   let accepted=0,latest;const accept=()=>accepted++,observe=e=>latest=e.detail
   document.addEventListener('sherlock:notes-submit-accepted',accept);document.addEventListener('sherlock:notes-composer-state',observe)
   document.dispatchEvent(new CustomEvent('sherlock:notes-composer-request-state',{detail:{sessionId:'composed'}}))
   document.dispatchEvent(new CustomEvent('sherlock:notes-submit',{detail:{sessionId:'composed',submissionId:101,prompt:'用户尚未被接受的草稿',images:[]}}))
   document.removeEventListener('sherlock:notes-submit-accepted',accept);document.removeEventListener('sherlock:notes-composer-state',observe)
   return{accepted,state:latest,generated:window.calls.some(c=>c.method==='generate')}
  })
  expect(state).toMatchObject({accepted:0,generated:false,state:{running:true,ready:true}})
  await page.evaluate(()=>window.completePendingSave());expect((await operation).effect.state).toBe('saved');expect(errors).toEqual([])
 }finally{await context.close()}
},15000)
