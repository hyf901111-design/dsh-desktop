import {Window} from 'happy-dom'
import {readFileSync} from 'node:fs'
import {Script,runInNewContext} from 'node:vm'
import {afterEach,expect,it,vi} from 'vitest'
import {menuBarRecency,recordSidebarDirectoryUse,recordSidebarSessionUse,sidebarContentTimes,sidebarUsageTimes,patchCanvasSessionActivity,patchSidebarSessionExperience} from '../scripts/lib/sidebar-session-recency.mjs'
import {patchSessionViewPreferences} from '../scripts/lib/session-view-preferences.mjs'
import {promoteSidebarOrder} from '../src/preload/sidebar-manual-order'
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks()})
it('counts each actual edit even within the same session and ignores legacy navigation timestamps',()=>{
 const w=new Window();vi.stubGlobal('document',w.document);vi.stubGlobal('localStorage',w.localStorage);vi.stubGlobal('Event',w.Event)
 vi.spyOn(Date,'now').mockReturnValue(1000)
 w.localStorage.setItem('sherlock.sidebar.used.v1',JSON.stringify({visited:9000}));expect(sidebarUsageTimes()).toEqual({})
 recordSidebarSessionUse('old');const first=sidebarUsageTimes().old
 expect(sidebarContentTimes().old).toBe(first)
 recordSidebarDirectoryUse('reused-draft')
 expect(sidebarUsageTimes()['reused-draft']).toBeGreaterThan(first!)
 expect(sidebarContentTimes()['reused-draft']).toBeUndefined()
 recordSidebarSessionUse('old');expect(sidebarUsageTimes().old).toBeGreaterThan(first!)
 recordSidebarSessionUse('other');recordSidebarSessionUse('old')
 expect(sidebarUsageTimes().old).toBeGreaterThan(sidebarUsageTimes().other!)
 expect(promoteSidebarOrder([{key:'old',time:sidebarUsageTimes().old!},{key:'other',time:sidebarUsageTimes().other!}],[],{}).order).toEqual(['old','other'])
 w.localStorage.setItem('sherlock.sidebar.activity.v2','invalid');expect(sidebarUsageTimes()).toEqual({})
})
it('does not let a menu bar visit promote a board in either sidebar, even after reload',()=>{
 const w=new Window()
 vi.stubGlobal('document',w.document);vi.stubGlobal('localStorage',w.localStorage);vi.stubGlobal('Event',w.Event)
 vi.spyOn(Date,'now').mockReturnValue(1000)
 recordSidebarSessionUse('board')
 recordSidebarSessionUse('recent')
 const events=vi.fn()
 w.document.addEventListener('sherlock-sidebar-recency',events)
 const original=sidebarUsageTimes(), content=sidebarContentTimes()
 const order=['recent','board']
 const visit=menuBarRecency('board')
 expect(visit.map(([id])=>id)).toEqual(['board','recent'])
 expect(menuBarRecency()).toEqual(visit)
 expect(sidebarUsageTimes()).toEqual(original)
 expect(sidebarContentTimes()).toEqual(content)
 expect(events).not.toHaveBeenCalled()
 const entries=()=>Object.entries(sidebarUsageTimes()).map(([key,time])=>({key,time}))
 expect(promoteSidebarOrder(entries(),order,original)).toMatchObject({order,changed:false})
 for(let i=0;i<70;i++) menuBarRecency('opened-'+i)
 expect(menuBarRecency()).toHaveLength(60)
 expect(menuBarRecency()[0]?.[0]).toBe('opened-69')
 expect(sidebarUsageTimes()).toEqual(original)
 expect(events).not.toHaveBeenCalled()
 vi.spyOn(Date,'now').mockReturnValue(2000)
 recordSidebarSessionUse('board')
 expect(menuBarRecency()[0]?.[0]).toBe('board')
 expect(promoteSidebarOrder(entries(),order,original).order).toEqual(['board','recent'])
 expect(events).toHaveBeenCalledTimes(1)
})
it('uses the persisted human prompt time for private chats across reopen and ignores assistant and background activity',()=>{
 const source=readFileSync('node_modules/@deepseek-ai/dsh-host-apiproxy/lib/index.js','utf8')
 const start=source.indexOf('function foldOfficeScope('),end=source.indexOf('/** Shared Session-header projection',start)
 expect(start).toBeGreaterThan(0);expect(end).toBeGreaterThan(start)
 const read=runInNewContext(source.slice(start,end)+'; (events)=>sessionListUpdatedAt({createdAt:50},sessionListMetadata(events))')
 const user={type:'user/message',time:100,data:{source:{kind:'user'}}}
 const activity=[{type:'turn/start',time:150},{type:'assistant/message',time:200},{type:'user/message',time:225,data:{source:{kind:'agent'}}},{type:'session/title',time:260}]
 expect(read(activity)).toBe(50)
 expect(read([user,...activity])).toBe(100)
 expect(read([user,...activity,{...user,time:500}])).toBe(500)
})
it('upgrades the actual native workspace tree once without changing its grouping or drag infrastructure',()=>{
 const source=readFileSync('node_modules/@deepseek-ai/dsh-client-ui-workspace/lib/client.js','utf8'),next=patchSidebarSessionExperience(source)
 expect(()=>new Script(next)).not.toThrow();expect(patchSidebarSessionExperience(next)).toBe(next)
 expect(next).toContain('revealedSidebarSession.current===key')
 expect(next).toContain('useSidebarRecencyList(useSessions');expect(next).not.toContain('recordSidebarSessionUse(list.current)')
})

it('saves the visible workbook before opening the latest sidebar session', async () => {
 const source = readFileSync('node_modules/@deepseek-ai/dsh-client-ui-workspace/lib/client.js', 'utf8')
 const installed = patchSidebarSessionExperience(source)
 const setup = installed.slice(installed.indexOf('const browserFlowSource ='), installed.indexOf('const browserInjected ='))
 const start = installed.indexOf('\n\t\t\t\topen:', installed.indexOf('const browserInjected ='))
 const method = installed.slice(start, installed.indexOf('openWorkspacePath:', start))
 const createOpen = new Function('ctx', 'document', 'CustomEvent', 'flowSource', setup + 'return ({' + method + '}).open')
 const w = new Window()
 w.document.body.dataset.eworkSpreadsheetSession = 'book'
 let finishSave = () => {}
 const workbookSave = new Promise<void>(resolve => { finishSave = resolve })
 const spreadsheetFlush = vi.fn(() => workbookSave)
 const open = vi.fn()
 const selected = vi.fn()
 w.document.addEventListener('sherlock:history-session-selected', selected)
 Object.assign(w, {dshDesktop: {spreadsheetFlush}})
 const activate = createOpen({sessions: {open, list: {getSnapshot: () => ({current:'book'})}}}, w.document, w.CustomEvent, () => {})
 activate('first-note')
 activate('second-note')
 expect(open).not.toHaveBeenCalled()
 expect(spreadsheetFlush).toHaveBeenLastCalledWith('book')
 finishSave()
 await vi.waitFor(() => expect(open).toHaveBeenCalledExactlyOnceWith('second-note'))
 expect(selected).toHaveBeenCalledOnce()
 await w.happyDOM.abort()
})

it('moves a reused blank board to the front of its workspace only on explicit creation', () => {
 const w = new Window()
 vi.stubGlobal('document', w.document)
 vi.stubGlobal('localStorage', w.localStorage)
 vi.stubGlobal('Event', w.Event)
 vi.spyOn(Date, 'now').mockReturnValue(1000)

 const byId = { note: { updatedAt: 700 }, research: { updatedAt: 650 }, blank: { updatedAt: 100 } }
 const sessionIds = Object.keys(byId)
 const sessions = { list: { getSnapshot: () => ({ ids: sessionIds, byId }) } }
 const initializeWorkbenchResponsiveArrange = vi.fn()
 const conversation = patchSessionViewPreferences(readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8'))
 const intentStart = conversation.indexOf('function installInitialChatViewIntent(')
 const intentEnd = conversation.indexOf('function useInitialChatSessionView(', intentStart)
 const install = runInNewContext(conversation.slice(intentStart, intentEnd) + '; installInitialChatViewIntent', {
   window: w, explicitHomeViewSessions: new Set()
 })
 const off = install({}, sessions, { for: () => ({ initializeWorkbenchResponsiveArrange }) }, recordSidebarDirectoryUse)
 try {
   const source = readFileSync('node_modules/@deepseek-ai/dsh-client-ui-workspace/lib/client.js', 'utf8')
   const start = source.indexOf('function reconciledSessionOrder(')
   const end = source.indexOf('function ViewOptionsMenu(', start)
   const nextOrder = runInNewContext(source.slice(start, end) + '; nextSessionOrderAccount')
   const entries = Object.entries(byId)
   const order = () => {
     const activity = sidebarUsageTimes()
     return nextOrder({
       sessionIds, previousOrder: sessionIds,
       previousUpdatedAt: Object.fromEntries(entries.map(([id, session]) => [id, session.updatedAt])),
       list: { byId: Object.fromEntries(entries.map(([id, session]) => [id, {
         updatedAt: Math.max(session.updatedAt, activity[id] ?? 0)
       }])) },
       orderBy: 'manual', sortByRecency: false
     }).order
   }
   const intent = (detail: { sessionId: string; newResearch?: boolean }) =>
     w.dispatchEvent(new w.CustomEvent('sherlock:conversation-initial-research', { detail }))

   intent({ sessionId: 'research' })
   expect(order()).toEqual(['note', 'research', 'blank'])
   intent({ sessionId: 'blank', newResearch: true })
   expect(order()).toEqual(['blank', 'note', 'research'])
   expect(initializeWorkbenchResponsiveArrange).toHaveBeenCalledTimes(1)
   expect(sidebarContentTimes()).toEqual({})
 } finally {
   off()
 }
})

function installedCanvasFixture() {
 const w=new Window();let descriptor:any
 const source=patchCanvasSessionActivity(readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8'))
 expect(patchCanvasSessionActivity(source)===source).toBe(true)
 const fake:any=new Proxy(function(){},{get:()=>fake,apply:()=>fake})
 ;(w as any).__ModuleLoader__={load:(value:any)=>descriptor=value}
 const instrumented=source.replace('exports.ResearchCanvas = ResearchCanvas;',
   'exports.__autoArrange=installWorkbenchAutoArrange;exports.__refreshToken=researchPreviewDataRefreshToken;exports.ResearchCanvas = ResearchCanvas;')
 runInNewContext(instrumented,{window:w,document:w.document,localStorage:w.localStorage,Event:w.Event,CSS:w.CSS,crypto,structuredClone,URL,TextEncoder,TextDecoder,AbortController,setTimeout,clearTimeout})
 const bundle=descriptor.factory(()=>fake),values=new Map(),storage={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);return true}}
 return {w,bundle,storage}
}

function savedDocument() {
 return {id:'report',messageId:'report',kind:'generated-container',title:'文档',workbenchId:'plan',workbenchIndex:0,
  x:200,y:240,width:500,height:280,sizeMode:'manual',generationStatus:'completed',containerPrompt:'文档',refreshMinutes:0,
  containerSpec:{version:1,type:'markdown',title:'文档',content:'正文'},excerpt:'正文'}
}

it('keeps a pending first fit out of recency when a board is reopened, but records an explicit rearrangement',async()=>{
 const {w,bundle,storage}=installedCanvasFixture()
 const id='first-fit'
 const saved=bundle.createResearchWorkspaceSession(storage,id)
 saved.setArtifacts([savedDocument()])
 storage.setItem('sherlock.workbench.auto-arrange.v1:'+id,JSON.stringify({pending:[{id:'plan',ids:['report']}],done:[]}))
 const clock=()=>w.localStorage.getItem('sherlock.sidebar.content-activity.v1'), before=clock()
 const workspace=bundle.createResearchWorkspaceSession(storage,id)
 workspace.setWorkbenchWidth(610)
 workspace.setCanvasSize({width:610,height:680})
 expect(workspace.pendingWorkbenchArrange()).toEqual(['plan'])
 const root=w.document.createElement('div')
 w.document.body.append(root)
 vi.spyOn(root,'getBoundingClientRect').mockReturnValue(new w.DOMRect(0,0,610,680))
 const cells=workspace.getWorkbenchCells()
 const stop=bundle.__autoArrange(root,workspace,false)
 try{
   await vi.waitFor(()=>expect(workspace.pendingWorkbenchArrange()).toEqual([]),{timeout:3000})
   expect(workspace.getWorkbenchCells()).not.toEqual(cells)
   const reopened=bundle.createResearchWorkspaceSession(storage,id)
   reopened.setWorkbenchWidth(610)
   expect(reopened.pendingWorkbenchArrange()).toEqual([])
   expect(reopened.getWorkbenchCells()).toEqual(workspace.getWorkbenchCells())
   expect(clock()).toBe(before)
   expect(workspace.applyWorkbenchCells(cells,true)).toBe(true)
   const afterMove=clock()
   expect(afterMove).not.toBe(before)
   expect(workspace.organizeCanvas(new Map(),'standard')).toBe(true)
   expect(clock()).not.toBe(afterMove)
 } finally {stop();await w.happyDOM.abort()}
})

it('persists a trusted data refresh without changing recent order, and counts an ordinary edit even if its receipt is silent',async()=>{
 const {w,bundle,storage}=installedCanvasFixture()
 const workspace=bundle.createResearchWorkspaceSession(storage,'refresh')
 workspace.setArtifacts([savedDocument()])
 const clock=()=>w.localStorage.getItem('sherlock.sidebar.content-activity.v1'), before=clock()
 const spec=savedDocument().containerSpec
 const replace=async(content:string,options:object)=>{
   const {revision}=await workspace.canvasAction('inspect',{ids:['report']},options)
   return workspace.canvasAction('apply',{revision,requestId:content,changes:[{op:'update',id:'report',fields:{containerSpec:{...spec,content}}}]},options)
 }
 await replace('已刷新',{silent:true,previewToken:bundle.__refreshToken})
 expect(bundle.createResearchWorkspaceSession(storage,'refresh').getSnapshot().artifacts[0].containerSpec.content).toBe('已刷新')
 expect(clock()).toBe(before)
 await replace('用户编辑',{silent:true})
 expect(clock()).not.toBe(before)
})

it('promotes actual canvas edits, while loading, reopening, selection and viewport persistence leave order unchanged',()=>{
 const {w,bundle,storage}=installedCanvasFixture()
 let updates=0;w.document.addEventListener('sherlock-sidebar-recency',()=>updates++)
 let workspace=bundle.createResearchWorkspaceSession(storage,'board')
 workspace.setCanvasSize({width:900,height:700});workspace.persist();expect(updates).toBe(0)
 workspace.setArtifacts([{id:'p',kind:'pasted-text',title:'编辑验收',messageId:'m',excerpt:'正文',x:330,y:250,width:500,height:260,sizeMode:'manual'}]);expect(updates).toBeGreaterThan(0)
 const afterEdit=updates
 workspace.updateSelection(['p'],'replace');workspace.persist();expect(updates).toBe(afterEdit)
 workspace=bundle.createResearchWorkspaceSession(storage,'board');workspace.setCanvasSize({width:900,height:700});workspace.persist();expect(updates).toBe(afterEdit)
 workspace.applyDirectoryCanvas({files:[],artifacts:[{...workspace.getSnapshot().artifacts[0],excerpt:'打开目录时加载的内容'}]});workspace.persist();expect(updates).toBe(afterEdit)
 workspace.setArtifacts(workspace.getSnapshot().artifacts.map((node:any)=>({...node,excerpt:'用户修改正文'})));expect(updates).toBeGreaterThan(afterEdit)
 const contentTime=()=>JSON.parse(w.localStorage.getItem('sherlock.sidebar.content-activity.v1')??'{}').board
 const afterBody=contentTime()
 expect(workspace.updateArtifactContent('p','用户确认了文字卡修改')).toBe(true)
 expect(contentTime()).toBeGreaterThan(afterBody)
 const firstNode=workspace.getSnapshot().artifacts[0], second={...firstNode,id:'q',messageId:'q',x:620,y:350}
 workspace.setArtifacts([firstNode,second])
 const afterAdd=contentTime()
 workspace.bringNodeToFront('p',false);workspace.updateSelection(['p'],'replace');workspace.persist()
 expect(contentTime()).toBe(afterAdd)
 workspace.moveNodes(['p'],{x:60,y:40},1,false)
 expect(contentTime()).toBe(afterAdd)
 workspace.persist()
 expect(contentTime()).toBeGreaterThan(afterAdd)
 const afterMove=contentTime()
 expect(workspace.organizeCanvas()).toBe(true)
 expect(contentTime()).toBeGreaterThan(afterMove)
 const afterArrange=contentTime()
 workspace.removeNodes(['q'])
 expect(contentTime()).toBeGreaterThan(afterArrange)
 const afterRemove=contentTime()
 workspace.setArtifacts([...workspace.getSnapshot().artifacts]);expect(contentTime()).toBe(afterRemove)
 const write=vi.spyOn(storage,'setItem').mockImplementation(()=>false)
 workspace.setArtifacts(workspace.getSnapshot().artifacts.map((node:any)=>({...node,excerpt:'写入失败'})))
 expect(contentTime()).toBe(afterRemove)
 write.mockRestore()
})


it('records persisted smart-create drafts and source edits only once, and ignores rejected writes',()=>{
 const {w,bundle,storage}=installedCanvasFixture()
 const workspace=bundle.createResearchWorkspaceSession(storage,'smart-create')
 const clock=()=>JSON.parse(w.localStorage.getItem('sherlock.sidebar.content-activity.v1')??'{}')['smart-create']
 const source=(id:string)=>({id,messageId:id,kind:'pasted-text',title:id,excerpt:'来源正文',x:240,y:180,width:400,height:250,sizeMode:'manual'})
 workspace.setCanvasSize({width:1000,height:700})
 workspace.setArtifacts([source('a'),source('b')])
 const setup=clock()
 const draft=workspace.beginSelectedCreateDraft(['a'])
 expect(draft.sourceNodeIds).toEqual(['a'])
 const created=clock();expect(created).toBeGreaterThan(setup)
 expect(workspace.beginSelectedCreateDraft(['a']).id).toBe(draft.id)
 expect(clock()).toBe(created)
 expect(workspace.connectSmartCreateSource(draft.id,'b')).toBe(true)
 const linked=clock();expect(linked).toBeGreaterThan(created)
 const reload=()=>bundle.createResearchWorkspaceSession(storage,'smart-create').getSnapshot().artifacts
 expect(reload().find((node:any)=>node.id===draft.id).sourceNodeIds).toEqual(['a','b'])
 expect(workspace.updateSelectedCreateDraft(draft.id,'第一次修改')).toBe(true)
 expect(workspace.updateSelectedCreateDraft(draft.id,'保存时的需求')).toBe(true)
 expect(clock()).toBe(linked)
 expect(workspace.persist()).toBe(true)
 const edited=clock();expect(edited).toBeGreaterThan(linked)
 expect(reload().find((node:any)=>node.id===draft.id).containerPrompt).toBe('保存时的需求')
 workspace.updateSmartCreateDraftPrompt(draft.id,'临时改写')
 workspace.updateSmartCreateDraftPrompt(draft.id,'保存时的需求',true)
 expect(clock()).toBe(edited)
 const denied=vi.spyOn(storage,'setItem').mockImplementation(()=>false)
 workspace.updateSmartCreateDraftPrompt(draft.id,'存储拒绝的内容',true)
 workspace.connectSmartCreateSource(draft.id,null)
 workspace.beginSelectedCreateDraft(['b'])
 expect(clock()).toBe(edited)
 denied.mockRestore()
 const stored=reload()
 expect(stored.find((node:any)=>node.id===draft.id).sourceNodeIds).toEqual(['a','b'])
 expect(stored.filter((node:any)=>node.generationStatus==='draft')).toHaveLength(1)
 expect(stored.find((node:any)=>node.id===draft.id).containerPrompt).toBe('保存时的需求')
 const reopened=bundle.createResearchWorkspaceSession(storage,'smart-create')
 reopened.updateSmartCreateDraftPrompt(draft.id,'确认普通智能容器编辑',true)
 const persisted=clock();expect(persisted).toBeGreaterThan(edited)
 expect(reload().find((node:any)=>node.id===draft.id).containerPrompt).toBe('确认普通智能容器编辑')
 reopened.updateSelectedCreateDraft(draft.id,'尚未保存的输入')
 reopened.applyDirectoryCanvas({files:[],artifacts:reopened.getSnapshot().artifacts.map((node:any)=>node.id===draft.id?{...node,containerPrompt:'外部重新载入的内容'}:node)})
 reopened.persist();expect(clock()).toBe(persisted)
})
