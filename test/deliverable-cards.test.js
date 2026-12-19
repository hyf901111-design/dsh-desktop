import {afterAll, afterEach, beforeAll, expect, it, vi} from 'vitest'
import {buildNativeFileMenu} from '../src/main/native-file-menu'
import {JSDOM} from 'jsdom'
import * as React from 'react'
import * as jsx from 'react/jsx-runtime'
import {createRoot} from 'react-dom/client'
import {act} from 'react'
import {readFileSync} from 'node:fs'
import {patchDeliverableCards, patchDeliveryConversation} from '../scripts/lib/deliverable-cards.mjs'

let plugin, selector, root, mount, definition
let dom
const previousGlobals=new Map()
let copied=true
const writeClipboard=vi.fn(async()=>copied)
const source=()=>readFileSync('node_modules/@deepseek-ai/dsh-client-ui-deliverables/lib/client.js','utf8')
beforeAll(()=>{
 dom=new JSDOM('<!doctype html><html><head></head><body></body></html>',{url:'http://localhost/'})
 for(const key of ['window','document','navigator','MouseEvent','KeyboardEvent']){previousGlobals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key]})}
 globalThis.IS_REACT_ACT_ENVIRONMENT=true
 let descriptor
 window.__ModuleLoader__={load:value=>descriptor=value}
 new Function('window','document',patchDeliverableCards(source()))(window,document)
 plugin=descriptor.factory(id=>id==='react'?React:id==='react/jsx-runtime'?jsx:id.includes('primitives')?new Proxy({writeClipboard},{get:(target,key)=>target[key]??(()=>React.createElement('svg',{'aria-hidden':true}))}):{isAppendSurfaceEvent:()=>true})
 const ctx={get:()=>({isLoopback:true,hostDescription:{},openPath:()=>{}}),conversationEvents:{register:value=>{definition=value}},locale:{register:()=>{},bind:()=>()=>''},effect:fn=>fn(),provide:()=>{},slots:{inject:(_key,fn)=>fn(),register:value=>{selector=value.select}}}
 plugin.apply(ctx)
})
afterAll(()=>{dom?.window.close();for(const [key,value] of previousGlobals){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key]}})
afterEach(async()=>{if(root)await act(()=>root.unmount());root=null;mount?.remove();delete window.dshDesktop;copied=true;vi.clearAllMocks()})
async function render(props){mount=document.createElement('div');document.body.append(mount);root=createRoot(mount);await act(()=>root.render(React.createElement(plugin.ProducedFiles,{matched:[],openFile:()=>{},isLoopback:true,useHostDescription:()=>true,...props})));return mount}
const click=async el=>{await act(()=>el.dispatchEvent(new MouseEvent('click',{bubbles:true})))}
it.each(['report.html','tool.HTM','package.json','readme.txt','thing.package.json'])('opens the local app review only for supported %s deliveries',async name=>{
 const path='/work/'+name, publishChatApp=vi.fn(), showFileContextMenu=vi.fn(async items=>items.find(action=>action.id==='publish-app')?.id??null)
 window.dshDesktop={showFileContextMenu,publishChatApp}
 const el=await render({matched:[path],sessionId:'origin',cwd:'/work'})
 const details=el.querySelector('details')
 if(details)await act(()=>{details.open=true;details.dispatchEvent(new window.Event('toggle'))})
 await click(el.querySelector('.ew-delivery-options'))
 expect(showFileContextMenu).toHaveBeenCalledOnce()
 if(name==='readme.txt'||name==='thing.package.json')expect(publishChatApp).not.toHaveBeenCalled()
 else expect(publishChatApp).toHaveBeenCalledExactlyOnceWith('origin',{kind:'file',value:path})
})
it('selects only completed turn files and merges explicit final links without losing seq isolation',()=>{
 const owner={cwd:'/work',seq:10,text:'[正式 PDF](<outputs/研究（完整版）.pdf>) [PPT](outputs/演示.pptx)',turn:{status:'closed',data:new Map([['deliverables',{produced:[{seq:9,path:'/work/outputs/研究（完整版）.pdf'},{seq:11,path:'later.pdf'}]}]])}}
 expect(selector(owner)).toEqual(['/work/outputs/研究（完整版）.pdf','/work/outputs/演示.pptx'])
 expect(selector({...owner,turn:{...owner.turn,status:'open'}})).toBeNull()
})
it('only promotes clear inline-code deliveries in the actual closed turn tail',()=>{
 const owner={cwd:'/work',seq:10,text:'已完成，交付文件如下：\n- PPTX：`outputs/final.pptx`',turn:{status:'closed',data:new Map()}}
 expect(selector(owner)).toEqual(['/work/outputs/final.pptx'])
 expect(selector({...owner,turn:{...owner.turn,status:'open'}})).toBeNull()
 expect(selector({...owner,text:'当前候选文件：`outputs/final.pptx`，尚未通过原生验收，不正式交付。'})).toBeNull()
})
it('restores both original PPT 1.1.6 cards from the saved closing while keeping the QA review note unchanged',async()=>{
 const text=readFileSync(new URL('./fixtures/ppt-116-missing-delivery-closing.txt',import.meta.url),'utf8'),owner={cwd:'/work',seq:154505,text,turn:{status:'closed',data:new Map()}}
 const matched=selector(owner)
 expect(matched).toEqual(['/work/outputs/宁德时代2025年报深度点评.pptx','/work/outputs/宁德时代2025年报深度点评.pdf'])
 expect(selector({...owner,turn:{...owner.turn,status:'open'}})).toBeNull()
 const el=await render({matched,text,cwd:'/work'})
 expect(el.querySelectorAll('.ew-delivery-card')).toHaveLength(2);expect(el.querySelector('.ew-delivery-auxiliary')).toBeNull()
 expect(text).toContain('待原生兼容性复核')
})
it('keeps the existing final-link fallback for Goal automatic rounds and older hosts without a publication tool',()=>{
 const owner={cwd:'/work',seq:10,text:'文件已保存。\n[PPTX](<outputs/final deck.pptx>)\n[PDF](<outputs/final deck.pdf>)\n\n原生验收仍待完成。',turn:{status:'closed',data:new Map()}}
 expect(selector(owner)).toEqual(['/work/outputs/final deck.pptx','/work/outputs/final deck.pdf'])
 expect(selector({...owner,turn:{...owner.turn,status:'open'}})).toBeNull()
})
it('keeps an explicitly delivered custom inline-code format prominent',async()=>{
 const el=await render({matched:['/work/outputs/final.custom'],text:'交付文件：`outputs/final.custom`',cwd:'/work'})
 expect(el.querySelectorAll('.ew-delivery-list .ew-delivery-card')).toHaveLength(1)
 expect(el.querySelector('.ew-delivery-auxiliary')).toBeNull()
})
it('displays the original name of a verified conversation attachment without a final-text link',async()=>{
 const path='/work/附件-1111111111111111/2222222222222222-font.otf'
 const el=await render({matched:[path],text:'已保存。',cwd:'/work'})
 expect(el.querySelector('.ew-delivery-name')?.textContent).toBe('font.otf')
 expect(el.querySelector('.ew-delivery-auxiliary')).toBeNull()
})
it('replays genuine native and SDK file receipts into the closing turn without accepting an unrelated tool or another turn',()=>{
 const sha256='a'.repeat(64),path='/work/附件-1111111111111111/'+sha256.slice(0,16)+'-font.otf'
 const packet={kind:'workspace-attachment',saved:true,name:'font.otf',path,bytes:21,sha256,sessionId:'s',turnId:'5',callId:'download'}
 const open=()=>definition.start({}, {event:{type:'turn/start',data:{turn:5}}})
 const call=(name,callId)=>definition.update({state:open()},{event:{type:'tool/call',seq:1,data:{turn:5,name,callId}}})
 const content=value=>[{type:'text',text:JSON.stringify(value)}]
 const native=(name,value)=>definition.update({state:call(name,'download')},{event:{type:'tool/result',seq:2,data:{message:{source:{kind:'tool',callId:'download'},content:[{type:'tool-result',toolCallId:'download',isError:false,content:content(value)}]}}}})
 const select=state=>selector({cwd:'/work',seq:3,text:'已完成。',turn:{status:'closed',data:new Map([['deliverables',definition.buildLocationData({state},'turn').value]])}})
 expect(select(native('web_download',packet))).toEqual([path])
 expect(select(native('run_code',packet))).toBeNull()
 expect(select(native('web_download',{...packet,turnId:'4'}))).toBeNull()
 expect(select(native('web_download',{...packet,name:'other.ttf'}))).toBeNull()
 const event={type:'tool/code-dispatch',seq:2,data:{name:'web_download',rootCallId:'outer',parentCallId:'outer',subCallId:'download',isError:false,content:content(packet)}}
 expect(definition.match(event)).toEqual({id:'5',role:'update'})
 expect(select(definition.update({state:call('run_code','outer')},{event}))).toEqual([path])
 expect(select(definition.update({state:call('run_code','other')},{event}))).toBeNull()
})
it('renders prominent named cards, custom final formats, and collapsed auxiliary files',async()=>{
 const long='贵州茅台（600519.SH）2026中报公司深度研究与DCF情景估值报告_2026-10-23.pdf'
 const el=await render({matched:['/work/'+long,'/work/演示.pptx','/work/交付.custom','/work/evidence.json'],text:'[指定文件](/work/交付.custom)',cwd:'/work'})
 expect(el.querySelectorAll('.ew-delivery-card')).toHaveLength(3)
 expect(el.querySelector('.ew-delivery-name').textContent).toBe(long)
 expect(el.querySelector('.ew-delivery-type').textContent).toContain('PDF')
 expect(el.querySelector('[aria-label="打开方式：'+long+'"]')).not.toBeNull()
 expect(el.querySelectorAll('.ew-delivery-auxiliary details:not([open])')).toHaveLength(1)
 expect(el.textContent).not.toContain('MB')
})
it.each([
 ['/work/研究笔记.markdown', '在笔记中打开', 'notes'],
 ['/work/成本.xlsx', '在表格中打开', 'spreadsheet'],
 ['/work/会议.pptx', '在演示中打开', 'presentation'],
 ['季度 100% 报告.pptx', '在演示中打开', 'presentation'],
 ['/work/旧演示.PPT', '在演示中打开', 'presentation'],
 ['/work/附件.zip', undefined, undefined]
])('offers the compatible editor for %s on the OS menu', async (path, label, mode) => {
 const openFileInEditor=vi.fn(async()=>{})
 let offered
 const showFileContextMenu=vi.fn(async items=>{
  let selected=null
  offered=buildNativeFileMenu(items,id=>{selected=id}).find(item=>item.id==='open-editor')
  offered?.click()
  return selected
 })
 window.dshDesktop={openFileInEditor,showFileContextMenu}
 const el=await render({matched:[path],sessionId:'origin',cwd:'/work'})
 await click(el.querySelector('.ew-delivery-options'))
 expect(offered?.label).toBe(label)
 if(mode)expect(openFileInEditor).toHaveBeenCalledExactlyOnceWith(path.startsWith('/')?path:'/work/'+path,'origin',mode)
 else expect(openFileInEditor).not.toHaveBeenCalled()
})
it('opens the exact selected file and supports keyboard-dismissed open choices',async()=>{
 const open=vi.fn(),system=vi.fn()
 const el=await render({matched:['/work/report.pdf'],openFile:open,openSystemFile:system,cwd:'/work'})
 await click(el.querySelector('.ew-delivery-open'))
 expect(open).toHaveBeenCalledExactlyOnceWith('/work/report.pdf')
 await click(el.querySelector('.ew-delivery-options'))
 expect(el.querySelector('[role=menu]')).not.toBeNull()
 await act(()=>el.querySelector('[role=menu]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})))
 expect(el.querySelector('[role=menu]')).toBeNull()
 expect(document.activeElement).toBe(el.querySelector('.ew-delivery-options'))
 await click(el.querySelector('.ew-delivery-options'))
 await click(Array.from(el.querySelectorAll('[role=menuitem]')).find(e=>e.textContent.includes('默认应用')))
 expect(system).toHaveBeenCalledExactlyOnceWith('/work/report.pdf')
})
it.each([['zh','finder'],['zh','default-app'],['en','finder'],['en','default-app']])('opens via %s %s without an inline success notice',async(locale,action)=>{
 document.documentElement.dataset.odysseyLocale=locale
 try{
  const finder=vi.fn(async()=>{}),system=vi.fn(async()=>{})
  window.dshDesktop={showItemInFolder:finder,showFileContextMenu:vi.fn(async()=>action)}
  const el=await render({matched:['/work/report.pdf'],openSystemFile:system,cwd:'/work'})
  await click(el.querySelector('.ew-delivery-options'))
  expect(action==='finder'?finder:system).toHaveBeenCalledExactlyOnceWith('/work/report.pdf')
  expect(el.querySelector('.ew-delivery-status')).toBeNull();expect(el.querySelector('[role=menu]')).toBeNull();expect(el.querySelector('.ew-delivery-options').disabled).toBe(false)
 }finally{delete document.documentElement.dataset.odysseyLocale}
})
it.each(['finder','default-app'])('retains an actionable %s failure after removing successful-open notices',async action=>{
 const finder=vi.fn(async()=>{throw Error('文件暂时无法打开，请重试。')}),system=vi.fn(async()=>{throw Error('文件暂时无法打开，请重试。')})
 window.dshDesktop={showItemInFolder:finder,showFileContextMenu:vi.fn(async()=>action)}
 const el=await render({matched:['/work/report.pdf'],openSystemFile:system,cwd:'/work'})
 await click(el.querySelector('.ew-delivery-options'))
 expect(el.querySelector('[role=alert]')?.textContent).toContain('文件暂时无法打开');expect(el.querySelector('.ew-delivery-options').disabled).toBe(false)
})
it('opens from the whole file-card region while keeping the options button independent',async()=>{
 const open=vi.fn()
 const el=await render({matched:['/work/report.pdf'],openFile:open})
 await click(el.querySelector('.ew-delivery-card'))
 expect(open).toHaveBeenCalledExactlyOnceWith('/work/report.pdf')
 await click(el.querySelector('.ew-delivery-options'))
 expect(open).toHaveBeenCalledTimes(1)
 expect(el.querySelector('[role=menu]')).not.toBeNull()
})
it('reports a missing file in place instead of silently opening or claiming success',async()=>{
 window.dshDesktop={researchFilesAvailable:vi.fn(async()=>[false])}
 const open=vi.fn()
 const el=await render({matched:['/work/missing.pdf'],openFile:open,cwd:'/work'})
 await click(el.querySelector('.ew-delivery-open'))
 expect(open).not.toHaveBeenCalled()
 expect(el.textContent).toContain('文件已移动或不存在')
})
it('previews remote-host files without checking the same path on the desktop filesystem',async()=>{
 const exists=vi.fn(async()=>[false]),open=vi.fn()
 window.dshDesktop={researchFilesAvailable:exists,showItemInFolder:vi.fn()}
 const el=await render({matched:['/remote-host/report.pdf'],openFile:open,isLoopback:false,cwd:'/remote-host'})
 await click(el.querySelector('.ew-delivery-open'))
 expect(exists).not.toHaveBeenCalled()
 expect(open).toHaveBeenCalledExactlyOnceWith('/remote-host/report.pdf')
 await click(el.querySelector('.ew-delivery-options'))
 expect(el.textContent).not.toContain('文件管理器中显示')
 expect(el.textContent).not.toContain('默认应用')
})
it('does not claim copy succeeded when the real clipboard contract returns false',async()=>{
 copied=false
 const el=await render({matched:['/work/report.pdf']})
 await click(el.querySelector('.ew-delivery-options'))
 await click(Array.from(el.querySelectorAll('[role=menuitem]')).find(e=>e.textContent.includes('复制')))
 expect(writeClipboard).toHaveBeenCalledExactlyOnceWith('/work/report.pdf')
 expect(el.textContent).not.toContain('路径已复制')
 expect(el.querySelector('[role=alert]')).not.toBeNull()
})
it('uses native path copying after the OS menu returns instead of losing clipboard activation',async()=>{
 copied=false
 const nativeCopy=vi.fn(async()=>({ok:true}))
 window.dshDesktop={copyFilePath:nativeCopy,showFileContextMenu:vi.fn(async()=> 'absolute')}
 const el=await render({matched:['/work/正式报告（完整版）.pdf']})
 await click(el.querySelector('.ew-delivery-options'))
 expect(nativeCopy).toHaveBeenCalledExactlyOnceWith('/work/正式报告（完整版）.pdf')
 expect(writeClipboard).not.toHaveBeenCalled()
 expect(el.textContent).toContain('路径已复制')
})
it('does not use the legacy 512-character stat API to reject longer valid preview paths',async()=>{
 const path='/work/'+('nested/'.repeat(80))+'report.pdf',exists=vi.fn(async()=>[false]),open=vi.fn()
 window.dshDesktop={researchFilesAvailable:exists}
 const el=await render({matched:[path],openFile:open})
 await click(el.querySelector('.ew-delivery-open'))
 expect(exists).not.toHaveBeenCalled()
 expect(open).toHaveBeenCalledExactlyOnceWith(path)
})
it('patches installed conversation anchors once and fails safely on source drift',()=>{
 const conversation=readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8')
 const out=patchDeliveryConversation(conversation)
 expect(out).toContain('text: closing ? assistantText(closing.blocks) : ""')
 expect(out).toContain('sessionId, cwd,')
 expect(patchDeliveryConversation(out)).toBe(out)
 const patched=patchDeliverableCards(source())
 expect(patchDeliverableCards(patched)).toBe(patched)
 expect(()=>patchDeliverableCards('changed upstream')).toThrow(/anchor/i)
 new Function(patched);new Function(out)
})

it('keeps private demo files durable without a presenter and admits nothing before a successful result and closed turn',()=>{
 const packet={kind:'ework-home-guide-delivery',version:1,tool:'home_report_publish',ok:true,status:'completed',files:[{format:'html',path:'/work/报告 (中文).html'},{format:'pdf',path:'/work/报告 (中文).pdf'}]}
 const initial=()=>definition.start({}, {event:{type:'turn/start',data:{turn:1}}})
 const call=(state,name='home_report_publish',view)=>definition.update({state},{event:{type:'tool/call',seq:1,data:{turn:1,callId:'publish',name}},view})
 const finish=(state,error=false,status='completed')=>definition.update({state},{event:{type:'tool/result',seq:2,data:{message:{source:{kind:'tool',callId:'publish'},content:[{type:'tool-result',toolCallId:'publish',isError:error,content:[{type:'text',text:JSON.stringify({...packet,status})}]}]}}}})
 const paths=(state,status='closed')=>selector({seq:3,text:'已保存研究报告。',cwd:'/work',turn:{status,data:new Map([['deliverables',{produced:state.produced}]])}})
 const pending=call(initial());expect(paths(pending)).toBeNull()
 expect(paths(finish(pending,true))).toBeNull()
 const announced=call(initial(),'home_report_publish',{for:'call',view:{card:'generic',kind:'edit',locations:[{path:'/work/early.html'},{path:'/work/early.pdf'}]}})
 expect(paths(finish(announced,false,'cancelled'))).toBeNull();expect(paths(finish(announced,false,'failed'))).toBeNull()
 expect(paths(finish(pending),'open')).toBeNull()
 expect(paths(finish(call(initial(),'ordinary_tool')))).toBeNull()
 expect(paths(finish(pending))).toEqual(['/work/报告 (中文).html','/work/报告 (中文).pdf'])
 const ordinary=call(initial(),'str_replace_editor',{for:'call',view:{card:'generic',kind:'edit',locations:[{path:'/work/ordinary.md'}]}})
 expect(paths(finish(ordinary))).toEqual(['/work/ordinary.md'])
})

it('durably collects verified native and Code Mode presentation publications without promoting stdout or other turns',()=>{
 const packet={kind:'ework-presentation-files',version:1,tool:'presentation_files',ok:true,status:'available',sessionId:'session',turnId:'1',callId:'publish',qualityVerification:'not-evaluated',files:[{format:'pptx',path:'/work/final.pptx',bytes:100,sha256:'a'.repeat(64)},{format:'pdf',path:'/work/final.pdf',bytes:100,sha256:'b'.repeat(64)}]}
 const initial=()=>definition.start({}, {event:{type:'turn/start',data:{turn:1}}})
 const call=(state,name,id='publish')=>definition.update({state},{event:{type:'tool/call',seq:1,data:{turn:1,callId:id,name}}})
 const native=(state,name='presentation_files',value=packet)=>definition.update({state:call(state,name)},{event:{type:'tool/result',seq:2,data:{message:{source:{kind:'tool',callId:'publish'},content:[{type:'tool-result',toolCallId:'publish',isError:false,content:[{type:'text',text:JSON.stringify(value)}]}]}}}})
 const paths=(state,status='closed',seq=10)=>selector({cwd:'/work',seq,text:'文件可在卡片中打开；质量仍待原生复核。',turn:{status,data:new Map([['deliverables',definition.buildLocationData({state},'turn').value]])}})
 expect(paths(native(initial()))).toEqual(['/work/final.pptx','/work/final.pdf'])
 expect(paths(native(initial()),'open')).toBeNull();expect(paths(native(initial()),'closed',1)).toBeNull()
 const terminal=native(initial(),'presentation_files',{...packet,complete:true})
 expect(paths(terminal,'closed',1)).toEqual(['/work/final.pptx','/work/final.pdf'])
 expect(paths(terminal,'open',1)).toBeNull()
 expect(paths(native(initial(),'bash'))).toBeNull();expect(paths(native(initial(),'presentation_files',{...packet,turnId:'2'}))).toBeNull()
 const event={type:'tool/code-dispatch',seq:2,data:{name:'presentation_files',rootCallId:'root',parentCallId:'root',subCallId:'publish',isError:false,content:[{type:'text',text:JSON.stringify(packet)}]}}
 expect(definition.match(event)).toEqual({id:'1',role:'update'})
 const coded=(state,event2=event)=>definition.update({state},{event:event2})
 const state=call(initial(),'run_code','root')
 expect(paths(coded(state))).toEqual(['/work/final.pptx','/work/final.pdf'])
 const terminalEvent={...event,data:{...event.data,content:[{type:'text',text:JSON.stringify({...packet,complete:true})}]}}
 expect(paths(coded(state,terminalEvent),'closed',1)).toEqual(['/work/final.pptx','/work/final.pdf'])
 expect(paths(coded(initial()))).toBeNull();expect(paths(coded(call(initial(),'bash','root')))).toBeNull()
 expect(paths(coded(state,{...event,data:{...event.data,isError:true}}))).toBeNull()
})
it('upgrades the exact legacy delivery accumulator once and rejects unknown or duplicate new hooks',()=>{
 const patched=patchDeliverableCards(source()),marker='/* ework:home-guide-delivery-accumulator:v1 */'
 expect(patched.split(marker)).toHaveLength(2);expect(patchDeliverableCards(patched)).toBe(patched)
 expect(()=>patchDeliverableCards(patched.replace(marker,marker+marker))).toThrow(/drifted/)
 expect(()=>patchDeliverableCards(patched.replace('name:match.event.data.name','name:"pretend-tool"'))).toThrow(/drifted/)
})

it('reports only successful explicit delivery opens to recent files', async () => {
 const path = '/work/报告.pdf'
 const opened = vi.fn(event => event.detail)
 document.addEventListener('sherlock:delivery-file-opened', opened)
 try {
  window.dshDesktop = {
   collectKnowledgeFile: async () => ({ id: 'row' }), researchFilesAvailable: async () => [true],
   showFileContextMenu: async () => 'default-app'
  }
  const openFile = vi.fn().mockRejectedValueOnce(Error('暂不可用')).mockResolvedValue(undefined)
  const el = await render({ matched:[path], cwd:'/work', sessionId:'s1', openFile, openSystemFile:vi.fn() })
  expect(opened).not.toHaveBeenCalled()
  await click(el.querySelector('.ew-delivery-open'))
  expect(opened).not.toHaveBeenCalled()
  await click(el.querySelector('.ew-delivery-open'))
  expect(opened).toHaveReturnedWith({sessionId:'s1',path})
  await click(el.querySelector('.ew-delivery-options'))
  expect(opened).toHaveBeenCalledTimes(2)
 } finally { document.removeEventListener('sherlock:delivery-file-opened', opened) }
})

it('automatically collects a primary deliverable and offers the explicit Knowledge Base favorite action', async () => {
 const report = '/work/outputs/行业研究.md'
 const collectKnowledgeFile = vi.fn(async (_sessionId, _path, saved) => ({ id: 'row', saved }))
 window.dshDesktop = {
  collectKnowledgeFile, researchFilesAvailable: async () => [true],
  showFileContextMenu: vi.fn(async () => 'save-knowledge')
 }
 const el = await render({ matched: [report, '/work/outputs/辅助.py'], cwd: '/work', sessionId: 's1',
   getSessionTitle: () => '行业研究' })
 expect(collectKnowledgeFile.mock.calls).toEqual([['s1', report, false, '行业研究']])
 expect(el.textContent).toContain('已自动收录')
 await click(el.querySelector('.ew-delivery-options'))
 expect(window.dshDesktop.showFileContextMenu.mock.calls[0][0]).toContainEqual({ id: 'save-knowledge', label: '收藏至知识库' })
 expect(collectKnowledgeFile).toHaveBeenLastCalledWith('s1', report, true, '行业研究')
 expect(el.textContent).toContain('已收藏至知识库')
})
