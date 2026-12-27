import {Window} from 'happy-dom'
import {it,expect,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {Script} from 'node:vm'
import {installKnowledgeSidebar} from '../scripts/lib/knowledge-client.mjs'
import {createResidentConversations} from '../scripts/lib/resident-conversations.mjs'
import {patchResidentConversationClient,stripResidentConversationClient,patchResidentConversationMenu} from '../scripts/lib/resident-conversation-client.mjs'
import {createPendingConversation} from '../scripts/lib/pending-conversation.mjs'
import {installImageHistoryNavigation} from '../scripts/lib/image-history-navigation.mjs'

const uuid = n => 'session-00000000-0000-4000-8000-' + String(n).padStart(12,'0')
const docOwner = uuid(1), previous = uuid(2), hidden = uuid(3)
const modes = ['research','notes','spreadsheet','presentation','browser','knowledge','image-factory']
const observed = value => {
  const listeners = new Set()
  return {getSnapshot:() => value, subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn)}, notify:()=>listeners.forEach(f=>f())}
}
function shell() {
  const snapshot = {draft:'',draftRev:0,occurrences:[],imageIds:[],phase:'plain'}
  return {snapshot,setResearchContextPreparing:vi.fn(),setDraft(draft){Object.assign(snapshot,{draft,draftRev:snapshot.draftRev+1})},
    commitSend(){this.setDraft('')},restoreDraftState(state){this.setDraft(state.draft)},submit:vi.fn(),notify:vi.fn(),dispose:vi.fn()}
}
function fixture() {
  const win = new Window(), doc = win.document
  const list={current:docOwner,ids:[],byId:{},phase:'ready'}, records = new Map(), shells = new Map()
  const workspace={phase:'ready',items:[{workspaceId:'work',path:'/document',sessionIds:[docOwner]}],archivedSessionIds:[]}
  function add(id, filled=false) {
    const chat={order:[],nodes:new Map()}
    if(filled){chat.order.push('first');chat.nodes.set('first',{kind:'user'})}
    const state={openState:'open',running:false,chat,queue:[]}
    list.byId[id]={id,title:id,blank:!filled,updatedAt:4};list.ids.push(id)
    records.set(id,{session:{open:vi.fn(async()=>{}),rename:vi.fn(async title=>{list.byId[id].title=title;return {ok:true}}),getSnapshot:()=>state}})
    shells.set(id,shell())
    return id
  }
  add(docOwner,true);add(previous,true);add(hidden,true);workspace.archivedSessionIds.push(hidden)
  const sessions={list:observed(list),binding:id=>records.get(id),open:vi.fn(id=>{list.current=id;sessions.list.notify()}),clear:vi.fn(),
    create:vi.fn(async o=>{add(o.sessionId);workspace.items.find(item=>item.workspaceId===o.workspaceId)?.sessionIds.push(o.sessionId);return o.sessionId})}
  const workspaces={list:observed(workspace),refresh:vi.fn(),archiveSession:vi.fn(async id=>workspace.archivedSessionIds.push(id))}
  const error=vi.fn(), prepare=vi.fn(async()=>{}), standalone=vi.fn(async()=>'/standalone')
  const store=new Map(),bind=vi.fn(async(project,id)=>(store.get(project)??store.set(project,[]).get(project)).unshift(id))
  win.dshDesktop={appFactoryBindConversation:bind,appFactoryConversations:vi.fn(async(project,visible)=> (store.get(project)??[]).filter(id=>visible.includes(id)))}
  win.fetch=vi.fn(async(url,init)=>{
    const {sessionId,op}=JSON.parse(init.body)
    expect([url,op]).toEqual(['/sherlock/app-factory/turn','seed-title'])
    list.byId[sessionId].title='新应用'
    return Response.json({ok:true})
  })
  const move=vi.fn((from,to)=>{to.setDraft(from.snapshot.draft);return {commit(){from.setDraft('');return true},rollback(){to.setDraft('')}}})
  const route=createResidentConversations({sessions,workspaces,prepare,standalone,error,doc,win,isPrivate:()=>true,transferFactoryWorkspaceDraft:move,
    inputFor:id=>shells.get(id),makeDraft:(entry,local,detached)=>createPendingConversation({makeShell:shell,sessions:local,
      initialWorkspace:entry.workspaceId,workspaces,getInput:id=>shells.get(id),onCreated:()=>{},setView:()=>{},
      currentSurface:()=>doc.body.dataset.workspaceSurface,standaloneDirectory:standalone,detached})})
  const present=(mode,overrides={})=>{doc.body.dataset.workspaceSurface=mode;route.present({mode,owner:list.current,workspaceId:'work',vacant:false,...overrides})}
  const emit=(name,detail)=>doc.dispatchEvent(new win.CustomEvent('sherlock:'+name,{detail,cancelable:true}))
  const project=(projectId,flags={})=>{if(projectId)doc.body.dataset.appFactoryProject=projectId;else delete doc.body.dataset.appFactoryProject;
    emit('app-factory-chat-scope',{projectId,existing:true,...flags})}
  return {route,records,sessions,shells,standalone,prepare,error,workspace,list,workspaces,doc,win,present,project,emit,bind,store,move}
}
it('carries the visible right conversation and its draft into the welcome and bound editor', async () => {
 const h = fixture()
 const project = { sessionId: docOwner }
 try {
  h.present('research')
  await h.route.start()
  const rightChat = h.route.active('research')
  expect(h.route.researchCanvasBinding(rightChat)).toEqual({sessionId:docOwner,conversationId:rightChat})
  h.list.byId[rightChat].removed=true
  expect(()=>h.route.researchCanvasBinding(rightChat)).toThrow()
  delete h.list.byId[rightChat].removed
  expect(h.route.researchCanvasBinding(docOwner)).toEqual({sessionId:docOwner})
  h.shells.get(rightChat).setDraft('原右侧草稿')
  for (const mode of ['chat', 'spreadsheet']) {
   h.emit('workspace-project-chat-handoff', { ...project, mode })
   h.present(mode)
   expect(h.route.active(mode)).toBe(rightChat)
   expect(h.route.input(mode).snapshot.draft).toBe('原右侧草稿')
   expect(h.route.ownerFor(rightChat, mode)).toBe(docOwner)
  }
  expect(h.sessions.create).toHaveBeenCalledOnce()
  expect(h.sessions.open).not.toHaveBeenCalled()
  expect(h.list.current).toBe(docOwner)
 } finally { h.route.dispose(); await h.win.happyDOM.abort() }
})
it('selects and titles the new project’s real session in the current left workspace before the first prompt',async()=>{
 const h=fixture()
 h.project('factory',{existing:false,createSession:true})
 h.present('app-factory',{workspaceId:'unused-picker'})
 await vi.waitFor(()=>expect(h.list.current).not.toBe(docOwner))
 const id=h.list.current
 expect(h.sessions.create).toHaveBeenCalledExactlyOnceWith({sessionId:id,workspaceId:'work'})
 expect(h.workspace.items[0].sessionIds).toContain(id);expect(h.list.byId[id].title).toBe('新应用')
 expect(h.doc.body.dataset.appFactoryChatSession).toBe(id);expect(h.bind).toHaveBeenCalledWith('factory',id)
 h.present('app-factory',{owner:id});h.project('factory',{existing:false,createSession:true})
 await h.route.start()
 h.route.input('app-factory').setDraft('第一条消息');h.route.input('app-factory').submit()
 expect(h.shells.get(id).submit).toHaveBeenCalledOnce();expect(h.sessions.create).toHaveBeenCalledTimes(1)
 h.route.dispose()
})
it('starts new app preparation together and hands off the pane before selecting the attached session',async()=>{
 const h=fixture(),create=h.sessions.create.getMockImplementation()
 const history=Promise.withResolvers(),title=Promise.withResolvers(),membership=Promise.withResolvers(),preferences=Promise.withResolvers()
 const handoffs=[]
 let allocated
 h.sessions.create.mockImplementationOnce(async options=>{
   allocated=await create(options)
   h.workspace.items[0].sessionIds.pop()
   h.records.get(allocated).session.open.mockReturnValue(history.promise)
   return allocated
 })
 h.win.fetch.mockReturnValueOnce(title.promise)
 h.prepare.mockReturnValueOnce(preferences.promise)
 h.workspaces.refresh.mockImplementationOnce(async()=>{
   await membership.promise
   h.workspace.items[0].sessionIds.push(allocated)
 })
 h.doc.addEventListener('sherlock:workspace-session-panel-handoff',event=>handoffs.push({
   ...event.detail,selected:h.list.current
 }))
 try {
   h.project('factory',{existing:false,createSession:true});h.present('app-factory')
   await vi.waitFor(()=>{
     expect(h.win.fetch).toHaveBeenCalledOnce()
     expect(h.prepare).toHaveBeenCalledWith(allocated)
     expect(h.workspaces.refresh).toHaveBeenCalledOnce()
     expect(h.records.get(allocated).session.open).toHaveBeenCalledOnce()
   })
   expect(h.list.current).toBe(docOwner)
   expect(h.bind).not.toHaveBeenCalled()
   history.resolve();title.resolve(Response.json({ok:true}));preferences.resolve();membership.resolve()
   await vi.waitFor(()=>expect(h.route.active('app-factory')).toBe(allocated))
   expect(handoffs).toEqual([{from:docOwner,to:allocated,selected:docOwner}])
   expect(h.workspace.items[0].sessionIds).toContain(allocated)
 } finally {h.route.dispose();await h.win.happyDOM.abort()}
})
it('opens a session history selection in its saved app view and keeps the exact selected conversation',async()=>{
 const h=fixture(), location={projectId:'factory',view:'run'}
 h.store.set('factory',[docOwner,previous])
 h.win.dshDesktop.appFactoryConversationLocation=vi.fn(async id=>id===previous?location:undefined)
 h.win.dshDesktop.appFactoryRestoreConversation=vi.fn(async id=>{
   h.doc.body.dataset.appFactoryConversationScope='published'
   h.project('factory',{scope:'published',restoreSession:id})
   h.present('app-factory')
 })
 h.sessions.open(previous)
 h.emit('history-session-selected',{sessionId:previous})
 await vi.waitFor(()=>expect(h.route.active('app-factory')).toBe(previous))
 expect(h.win.dshDesktop.appFactoryRestoreConversation).toHaveBeenCalledExactlyOnceWith(previous,location)
 expect(h.win.dshDesktop.appFactoryConversations).toHaveBeenCalledWith('factory',[previous])
 expect(h.list.current).toBe(previous)
 expect(h.sessions.create).not.toHaveBeenCalled()
 h.route.dispose()
})
it.each(['restored','missing','revoked'])('uses the single preflight project binding during resident history restoration (%s)',async outcome=>{
 const h=fixture(), location={projectId:'bound-project',view:'preview'}
 const lookup=vi.fn(async()=>location), restore=vi.fn(async()=>{
   if(outcome==='restored'){h.doc.body.dataset.workspaceSurface='app-factory'; h.doc.body.dataset.appFactoryProject=location.projectId;return true}
   return false
 })
 Object.assign(h.win.dshDesktop,{appFactoryConversationLocation:lookup,appFactoryRestoreConversation:restore})
 const image=installImageHistoryNavigation({doc:h.doc,win:h.win,sessions:h.sessions,isBoardOnly:()=>false,viewFor:()=> 'chat'})
 const fallback=vi.fn()
 h.doc.addEventListener('sherlock:history-opening-settled',e=>fallback(e.detail))
 try {
   let resolved;h.emit('resolve-history-opening-mode',{sessionId:previous,resolve:value=>{resolved=value}})
   expect(await resolved).toBe('app-factory')
   h.sessions.open(previous);h.emit('history-session-selected',{sessionId:previous})
   if(outcome==='revoked')h.emit('knowledge-identity-changed')
   if(outcome==='missing')h.doc.body.dataset.workspaceSurface='app-factory'
   await new Promise(resolve=>setTimeout(resolve,5))
   expect(lookup).toHaveBeenCalledExactlyOnceWith(previous)
   if(outcome==='revoked')expect(restore).not.toHaveBeenCalled()
   else expect(restore).toHaveBeenCalledExactlyOnceWith(previous,location)
   if(outcome==='missing')expect(fallback).toHaveBeenCalledExactlyOnceWith({sessionId:previous,mode:'chat'})
   else expect(fallback).not.toHaveBeenCalled()
   let next;const preview=vi.fn()
   h.emit('resolve-history-opening-mode',{sessionId:previous,preview,resolve:value=>{next=value}})
   expect(preview).not.toHaveBeenCalled()
   expect(await next).toBe('app-factory')
   expect(lookup).toHaveBeenCalledTimes(2)
 } finally {image();h.route.dispose();await h.win.happyDOM.abort()}
})
it('waits for the catalog, coalesces a double launch and reuses the allocated id after a transient naming failure',async()=>{
 const h=fixture();h.list.phase='pending';h.list.current=undefined
 h.win.fetch.mockResolvedValueOnce(Response.json({error:'命名失败'},{status:503}))
 h.project('factory',{existing:false,createSession:true});h.present('app-factory',{owner:undefined,workspaceId:null})
 h.project('factory',{existing:false,createSession:true})
 expect(h.sessions.create).not.toHaveBeenCalled()
 h.list.phase='ready';h.sessions.list.notify()
 await vi.waitFor(()=>expect(h.error).toHaveBeenCalled())
 expect(h.sessions.open).not.toHaveBeenCalled()
 await h.route.start();await vi.waitFor(()=>expect(h.list.current).toBeTruthy())
 expect(h.sessions.create).toHaveBeenCalledExactlyOnceWith({sessionId:h.list.current,cwd:'/standalone'})
 expect(h.list.byId[h.list.current].title).toBe('新应用')
 h.route.dispose()
})
async function openTown() {
 const h=fixture()
 const header=h.doc.createElement('header')
 header.dataset.officeSessions='office'
 h.doc.body.append(header)
 h.doc.body.dataset.appFactoryConversationScope='published'
 h.project('office',{scope:'published'})
 h.present('app-factory')
 await vi.waitFor(()=>expect(h.doc.body.dataset.appFactoryChatSession).toBeTruthy())
 const first=h.list.current
 const unused=h.win.dshDesktop.appFactoryOfficeSessionUnused=vi.fn(async (_project,id)=>id!==first)
 return {...h,first,unused}
}

it('reclaims only unused new town sessions after a successful switch, including another +',async()=>{
 const h=await openTown()
 try {
  await h.route.start()
  const second=h.list.current
  h.sessions.list.notify()
  h.workspaces.list.notify()
  expect(h.workspaces.archiveSession).not.toHaveBeenCalled()
  expect(h.unused).toHaveBeenCalledExactlyOnceWith('office',h.first)
  await h.route.start()
  const third=h.list.current
  await vi.waitFor(()=>expect(h.workspaces.archiveSession).toHaveBeenCalledExactlyOnceWith(second))
  h.emit('app-factory-open-chat',{projectId:'office',sessionId:h.first})
  await vi.waitFor(()=>expect(h.workspaces.archiveSession.mock.calls).toEqual([[second],[third]]))
  expect(h.list.current).toBe(h.first)
  h.emit('app-factory-open-chat',{projectId:'office',sessionId:third})
  expect(h.list.current).toBe(h.first)
 } finally {h.route.dispose();h.win.close()}
})

it('keeps town drafts, custom names and pending work, and never collects on a failed switch',async()=>{
 const h=await openTown()
 try {
  for (const protect of [
    id=>h.shells.get(id).setDraft('尚未发送'),
    id=>{h.list.byId[id].title='手动命名'},
    id=>{h.records.get(id).session.getSnapshot().queue.push('pending')},
    id=>{h.records.get(id).session.getSnapshot().running=true},
    id=>{h.shells.get(id).snapshot.imageIds.push('image')}
  ]) {
    await h.route.start()
    protect(h.list.current)
  }
  await h.route.start()
  const current=h.list.current
  h.sessions.open.mockImplementationOnce(()=>{})
  await expect(h.route.start()).rejects.toThrow('未能选中')
  expect(h.list.current).toBe(current)
  expect(h.unused).toHaveBeenCalledExactlyOnceWith('office',h.first)
  h.unused.mockRejectedValueOnce(Error('unavailable'))
  await h.route.start()
  expect(h.workspaces.archiveSession).not.toHaveBeenCalled()
 } finally {h.route.dispose();h.win.close()}
})

it('cancels a pending town archive when the user switches back or starts typing',async()=>{
 const h=await openTown()
 try {
  await h.route.start()
  const second=h.list.current
  let finish
  h.unused.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
  h.emit('app-factory-open-chat',{projectId:'office',sessionId:h.first})
  await vi.waitFor(()=>expect(finish).toBeDefined())
  h.emit('app-factory-open-chat',{projectId:'office',sessionId:second})
  await vi.waitFor(()=>expect(h.list.current).toBe(second))
  finish(true)
  await Promise.resolve()
  expect(h.workspaces.archiveSession).not.toHaveBeenCalled()
  h.unused.mockImplementationOnce(async()=>{h.shells.get(second).setDraft('保留');return true})
  await h.route.start()
  expect(h.unused.mock.calls.at(-1)).toEqual(['office',second])
  expect(h.workspaces.archiveSession).not.toHaveBeenCalled()
 } finally {h.route.dispose();h.win.close()}
})

it('allocates native office sessions even with an empty generic chat, deduplicating the same click',async()=>{
 const h=fixture()
 try {
  const header=h.doc.createElement('header')
  header.dataset.officeSessions='office'
  h.doc.body.append(header)
  h.doc.body.dataset.appFactoryConversationScope='published'
  h.project('office',{scope:'published'})
  h.present('app-factory')
  await vi.waitFor(()=>expect(h.doc.body.dataset.appFactoryChatSession).toBeTruthy())
  const first=h.doc.body.dataset.appFactoryChatSession
  expect(h.list.byId[first].blank).toBe(true)
  h.emit('workspace-new-session','app-factory')
  h.emit('workspace-new-session','app-factory')
  await vi.waitFor(()=>expect(h.list.current).not.toBe(first))
  const second=h.list.current
  expect(h.doc.body.dataset.appFactoryChatSession).toBe(second)
  expect(h.store.get('office')).toEqual([second,first])
  h.emit('app-factory-open-chat',{projectId:'office',sessionId:first})
  await vi.waitFor(()=>expect(h.list.current).toBe(first))
  header.remove()
  await h.route.start()
  expect(h.list.current).toBe(first)
  expect(h.sessions.create).toHaveBeenCalledTimes(2)
  expect(h.error).not.toHaveBeenCalled()
 } finally {h.route.dispose();h.win.close()}
})
it('moves a blank factory draft to another workspace and selects the replacement session only once',async()=>{
 const h=fixture();h.workspace.items.push({workspaceId:'two',path:'/two',sessionIds:[]})
 h.project('factory',{existing:false,createSession:true});h.present('app-factory')
 await vi.waitFor(()=>expect(h.list.current).not.toBe(docOwner))
 const first=h.list.current;h.shells.get(first).setDraft('保留我的草稿')
 const ids=await Promise.all([h.route.selectFactoryWorkspace(first,'two'),h.route.selectFactoryWorkspace(first,'two')])
 const id=ids[0];expect(ids).toEqual([id,id]);expect(h.list.current).toBe(id);expect(h.route.active('app-factory')).toBe(id)
 expect(h.workspace.items[1].sessionIds).toEqual([id]);expect(h.shells.get(id).snapshot.draft).toBe('保留我的草稿')
 expect(h.move).toHaveBeenCalledOnce();expect(h.list.byId[id].title).toBe('新应用');expect(h.workspaces.archiveSession).toHaveBeenCalledExactlyOnceWith(first)
 expect(await h.route.selectFactoryWorkspace(id,'two')).toBe(id);expect(h.sessions.create).toHaveBeenCalledTimes(2)
 h.route.dispose()
})
it('reattaches a partially created factory row under the same native id when the entry button is retried',async()=>{
 const h=fixture(),create=h.sessions.create.getMockImplementation()
 let allocated
 h.sessions.create.mockImplementationOnce(async options=>{
   allocated=await create(options)
   h.workspace.items[0].sessionIds.pop()
   throw Error('工作区写入中断')
 }).mockImplementation(async options=>{h.workspace.items[0].sessionIds.push(options.sessionId);return options.sessionId})
 h.project('factory',{existing:false,createSession:true});h.present('app-factory')
 await vi.waitFor(()=>expect(h.error).toHaveBeenCalledOnce())
 expect(h.list.current).toBe(docOwner)
 h.project('factory',{existing:false,createSession:true})
 await vi.waitFor(()=>expect(h.list.current).toBe(allocated))
 expect(h.sessions.create.mock.calls.map(([options])=>options.sessionId)).toEqual([allocated,allocated])
 expect(h.workspace.items[0].sessionIds).toContain(allocated);h.route.dispose()
})
it('keeps a factory draft in its selected session if binding the replacement fails and reuses the destination on retry',async()=>{
 const h=fixture();h.workspace.items.push({workspaceId:'two',path:'/two',sessionIds:[]})
 h.project('factory',{existing:false,createSession:true});h.present('app-factory')
 await vi.waitFor(()=>expect(h.list.current).not.toBe(docOwner))
 const source=h.list.current;h.shells.get(source).setDraft('继续编辑')
 h.bind.mockRejectedValueOnce(Error('绑定失败'))
 await expect(h.route.selectFactoryWorkspace(source,'two')).rejects.toThrow('绑定失败')
 expect(h.list.current).toBe(source);expect(h.shells.get(source).snapshot.draft).toBe('继续编辑')
 expect(h.workspaces.archiveSession).not.toHaveBeenCalled()
 const target=await h.route.selectFactoryWorkspace(source,'two')
 expect(h.sessions.create).toHaveBeenCalledTimes(2);expect(h.list.current).toBe(target)
 expect(h.shells.get(target).snapshot.draft).toBe('继续编辑');h.route.dispose()
})
it('keeps the restored project selected when creation finishes after leaving the welcome page',async()=>{
 const h=fixture(),create=h.sessions.create.getMockImplementation()
 let finish
 h.sessions.create.mockImplementation(options=>new Promise(resolve=>{finish=async()=>resolve(await create(options))}))
 h.project('first',{existing:false,createSession:true});h.present('app-factory')
 await vi.waitFor(()=>expect(finish).toBeTypeOf('function'))
 h.store.set('previous',[previous]);h.project('previous')
 await vi.waitFor(()=>expect(h.route.active('app-factory')).toBe(previous))
 await finish();await Promise.resolve()
 expect(h.list.current).toBe(previous);expect(h.sessions.open).toHaveBeenCalledExactlyOnceWith(previous)
 expect(h.doc.body.dataset.appFactoryChatSession).toBe(previous);expect(h.bind).not.toHaveBeenCalled()
 h.route.dispose()
})
it.each(modes)('starts a workspace chat in the resident %s panel while the current document and old history stay selected',async mode=>{
  const h=fixture();h.present(mode)
  await Promise.all([h.route.start(),h.route.start()])
  const id=h.route.active(mode)
  expect(id).toMatch(/^session-[0-9a-f-]{36}$/)
  expect(h.sessions.create).toHaveBeenCalledExactlyOnceWith({sessionId:id,workspaceId:'work'})
  expect(h.route.modeFor(id)).toBe(mode);expect(h.route.ownerFor(id,mode)).toBe(docOwner)
  expect(h.route.input(mode)).toBe(h.shells.get(id));expect(h.list.current).toBe(docOwner);expect(h.sessions.open).not.toHaveBeenCalled()
  h.shells.get(id).setDraft('未发送的内容');await h.route.start()
  expect(h.sessions.create).toHaveBeenCalledTimes(1);expect(h.shells.get(id).snapshot.draft).toBe('未发送的内容')
  const timeline=h.records.get(id).session.getSnapshot().chat;timeline.order.push('message');timeline.nodes.set('message',{kind:'user'})
  await h.route.start();expect(h.route.active(mode)).not.toBe(id);expect(h.records.get(id).session.getSnapshot().chat.nodes.has('message')).toBe(true)
  h.route.present(undefined);expect(h.doc.body.hasAttribute('data-ework-resident-chat-mode')).toBe(false)
  await h.route.start();expect(h.sessions.create).toHaveBeenCalledTimes(2)
  h.route.dispose()
})
it('opens Work on the selected draft session even if its own panel was collapsed and the panel store is one selection behind',async()=>{
 const h=fixture(), panels=[]
 const service={registerTab:()=>()=>{},getSnapshot:()=>({sessionId:docOwner}),openTab:vi.fn(),activateTab:vi.fn(),
   setPanelState:(state,target)=>panels.push([state.open,target.sessionId,h.list.current])}
 const dispose=installKnowledgeSidebar({service,document:h.doc})
 try {
   h.store.set('a',[previous]);h.store.set('b',[docOwner])
   h.project('a');h.present('app-factory')
   await vi.waitFor(()=>expect(h.route.active('app-factory')).toBe(previous))
   expect(panels).toEqual([[true,previous,previous]])
   expect(service.activateTab).toHaveBeenCalledWith('sherlock-research-conversation',{sessionId:previous})
   h.project('b')
   await vi.waitFor(()=>expect(h.route.active('app-factory')).toBe(docOwner))
   expect(panels).toEqual([[true,previous,previous],[true,docOwner,docOwner]])
   expect(h.sessions.create).not.toHaveBeenCalled()
 } finally {dispose();h.route.dispose();await h.win.close()}
})
it('restores visible factory sessions and switches history inside the same editor',async()=>{
 const h=fixture();h.workspace.items.push({workspaceId:'two',path:'/two',sessionIds:[previous]})
 h.store.set('a',[hidden,previous]);h.project('a');h.present('app-factory')
 await vi.waitFor(()=>expect(h.doc.body.dataset.appFactoryChatSession).toBe(previous))
 expect(h.win.dshDesktop.appFactoryConversations).toHaveBeenCalledWith('a',[docOwner,previous])
 expect(h.list.current).toBe(previous)
 await h.route.start();const fresh=h.route.active('app-factory')
 expect(h.list.current).toBe(fresh);expect(h.workspace.items[1].sessionIds).toContain(fresh)
 expect(h.bind).toHaveBeenCalledWith('a',fresh);expect(h.doc.body.dataset.appFactoryProject).toBe('a')
 await h.bind('a',previous)
 h.emit('app-factory-open-chat',{projectId:'a',sessionId:previous})
 await vi.waitFor(()=>expect(h.doc.body.dataset.appFactoryChatSession).toBe(previous))
 h.emit('app-factory-open-chat',{projectId:'a',sessionId:docOwner})
 await Promise.resolve();expect(h.route.active('app-factory')).toBe(previous);expect(h.list.current).toBe(previous)
 h.store.set('b',[docOwner]);h.project('b')
 await vi.waitFor(()=>expect(h.list.current).toBe(docOwner))
 expect(h.route.active('app-factory')).toBe(docOwner)
 h.project('a')
 await vi.waitFor(()=>expect(h.list.current).toBe(previous))
 expect(h.route.active('app-factory')).toBe(previous)
 expect(h.sessions.open.mock.calls.flat()).toEqual([previous,fresh,previous,docOwner,previous])
 expect(h.sessions.create).toHaveBeenCalledTimes(1)
 let catalog
 h.doc.addEventListener('sherlock:app-factory-chat-catalog',e=>{catalog=e.detail})
 expect(h.emit('app-factory-chat-catalog-request',{requestId:'sync'})).toBe(false)
 expect(catalog.requestId).toBe('sync');expect(catalog.entries.map(item=>item.id)).not.toContain(hidden)
 h.route.dispose()
})
it('does not leak the previous factory history during a delayed project switch or before the native catalog is ready',async()=>{
 const h=fixture();let later
 h.list.phase='pending'
 h.win.dshDesktop.appFactoryConversations.mockImplementation((id)=>id==='a'?new Promise(r=>{later=r}):Promise.resolve([]))
 h.project('a');h.present('app-factory');expect(h.win.dshDesktop.appFactoryConversations).not.toHaveBeenCalled()
 h.list.phase='ready';h.sessions.list.notify();expect(later).toBeTypeOf('function')
 h.project('b');await vi.waitFor(()=>expect(h.route.active('app-factory')).toBeTruthy())
 const id=h.list.current
 later([previous]);await Promise.resolve()
 expect(h.doc.body.dataset.appFactoryChatSession).toBe(id);expect(h.sessions.open).toHaveBeenCalledExactlyOnceWith(id)
 expect(h.list.byId[id].title).toBe('新应用');expect(h.sessions.create).toHaveBeenCalledTimes(1)
 const input=h.route.input('app-factory')
 input.setDraft('创建应用');await input.submit('queue')
 expect(h.bind).toHaveBeenCalledWith('b',id);expect(h.shells.get(id).submit).toHaveBeenCalled()
 expect(h.list.current).toBe(id);expect(h.shells.get(docOwner).submit).not.toHaveBeenCalled()
 h.route.dispose()
})
it('keeps only the latest history switch pending and restores the committed chat and draft on failure',async()=>{
 const h=fixture()
 h.store.set('a',[docOwner,previous]);h.project('a');h.present('app-factory')
 await vi.waitFor(()=>expect(h.route.active('app-factory')).toBe(docOwner))
 h.shells.get(docOwner).setDraft('在原会话继续')
 const first=Promise.withResolvers(),second=Promise.withResolvers()
 h.win.dshDesktop.appFactoryConversations.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
 h.emit('app-factory-open-chat',{projectId:'a',sessionId:previous})
 expect(h.route.read('app-factory',docOwner).loading).toBe(true)
 expect(h.doc.body.dataset.appFactoryChatSession).toBeUndefined()
 h.emit('app-factory-open-chat',{projectId:'a',sessionId:docOwner})
 first.resolve([previous]);await first.promise
 expect(h.route.read('app-factory',docOwner).loading).toBe(true)
 second.reject(Error('连接中断'))
 await vi.waitFor(()=>expect(h.route.active('app-factory')).toBe(docOwner))
 expect(h.doc.body.dataset.appFactoryChatSession).toBe(docOwner)
 expect(h.route.input('app-factory').snapshot.draft).toBe('在原会话继续')
 expect(h.sessions.open).not.toHaveBeenCalled()
 h.route.dispose()
})
it('selects a fresh chat on returning to a project whose only chat was archived',async()=>{
 const h=fixture()
 h.project('a');h.present('app-factory')
 await vi.waitFor(()=>expect(h.route.active('app-factory')).toBeTruthy())
 const archived=h.list.current
 h.store.set('b',[previous]);h.project('b')
 await vi.waitFor(()=>expect(h.list.current).toBe(previous))
 h.workspace.archivedSessionIds.push(archived);h.project('a')
 await vi.waitFor(()=>expect(h.list.current).not.toBe(previous))
 const replacement=h.list.current
 expect(replacement).not.toBe(archived);expect(h.route.active('app-factory')).toBe(replacement)
 expect(h.list.byId[replacement].title).toBe('新应用')
 expect(h.sessions.create).toHaveBeenCalledTimes(2);expect(h.error).not.toHaveBeenCalled()
 h.route.dispose()
})
it('retries the same project chat if its first binding fails, keeping the previous session and draft',async()=>{
 const h=fixture();h.shells.get(docOwner).setDraft('保留这段内容')
 h.bind.mockRejectedValueOnce(Error('断线'));h.project('a');h.present('app-factory')
 await vi.waitFor(()=>expect(h.error).toHaveBeenCalled())
 expect(h.list.current).toBe(docOwner);expect(h.doc.body.dataset.appFactoryChatSession).toBeUndefined()
 expect(h.shells.get(docOwner).snapshot.draft).toBe('保留这段内容')
 await h.route.start();await vi.waitFor(()=>expect(h.route.active('app-factory')).toBeTruthy())
 expect(h.sessions.create).toHaveBeenCalledTimes(1);expect(h.bind).toHaveBeenCalledTimes(2)
 const id=h.route.active('app-factory');h.records.get(id).session.getSnapshot().queue.push('working')
 h.sessions.create.mockRejectedValueOnce(Error('创建失败'))
 await expect(h.route.start()).rejects.toThrow('创建失败');expect(h.route.active('app-factory')).toBe(id)
 await h.route.start();expect(h.route.active('app-factory')).not.toBe(id)
 h.route.dispose()
})
it('reuses a sessionless standalone chat, keeps it when a draft acquires its project and separates browser tab ownership',async()=>{
 const h=fixture();h.project(null,{existing:false});h.present('app-factory',{workspaceId:null})
 const draft=h.route.read('app-factory',docOwner).pending
 await h.route.start();expect(h.sessions.create).not.toHaveBeenCalled()
 draft.shell.setDraft('第一条');await draft.shell.submit()
 const id=h.route.active('app-factory');expect(h.sessions.create).toHaveBeenCalledExactlyOnceWith({sessionId:id,cwd:'/standalone'})
 h.project('created',{existing:false,keepCurrent:true});expect(h.route.active('app-factory')).toBe(id)
 h.present('browser',{tabId:'first'});await h.route.start();const first=h.route.active('browser')
 h.present('browser',{tabId:'second'});expect(h.route.active('browser')).toBeUndefined()
 h.present('browser',{tabId:'first'});expect(h.route.active('browser')).toBe(first)
 h.route.dispose()
})
it('isolates each messaging thread in the fixed native AI pane and revokes capabilities on tab and conversation changes', async () => {
 const h=fixture(), bind=vi.fn(async()=>({ok:true}))
 h.win.dshDesktop.clientCapabilities={bind}
 function select(thread,visible=true) {
   h.doc.body.dataset.workspaceSurface='messaging'
   h.doc.body.dataset.eworkMessagingConversation=thread
   h.doc.body.dataset.eworkMessagingAiVisible=String(visible)
   h.emit('messaging-context-change')
   h.present('messaging',{tabId:thread,workspaceId:null})
 }
 try {
   select('direct:alice')
   expect(h.sessions.create).not.toHaveBeenCalled()
   expect(h.route.read('messaging',docOwner,'direct:bob')).toBeUndefined()
   const first=h.route.read('messaging',docOwner,'direct:alice').pending
   first.shell.setDraft('总结这段对话')
   await first.shell.submit()
   const alice=h.route.active('messaging')
   expect(alice).toBeTruthy()
   expect(h.sessions.open).not.toHaveBeenCalled()
   expect(h.list.current).toBe(docOwner)
   expect(bind).toHaveBeenLastCalledWith({active:true,mode:'messaging',sessionId:docOwner,conversationId:alice,messagingConversationId:'direct:alice'})

   h.doc.body.dataset.eworkMessagingAiVisible='false'
   h.emit('messaging-ai-visibility')
   expect(bind).toHaveBeenLastCalledWith({active:false,mode:'messaging',sessionId:docOwner,conversationId:alice,messagingConversationId:'direct:alice'})
   select('direct:bob')
   expect(h.route.active('messaging')).toBeUndefined()
   const second=h.route.read('messaging',docOwner,'direct:bob').pending
   second.shell.setDraft('这里有自己的草稿')
   expect(second).not.toBe(first)
   select('direct:alice')
   expect(h.route.active('messaging')).toBe(alice)
   expect(bind).toHaveBeenLastCalledWith({active:true,mode:'messaging',sessionId:docOwner,conversationId:alice,messagingConversationId:'direct:alice'})
   h.present('browser')
   h.emit('workspace-surface-change')
   expect(bind).toHaveBeenLastCalledWith({active:false,mode:'messaging',sessionId:docOwner,conversationId:alice,messagingConversationId:'direct:alice'})
 } finally { h.route.dispose(); await h.win.happyDOM.abort() }
})

it('keeps the native loading markers safe while the home composer has no session',()=>{
 const installed=readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8')
 const updated=patchResidentConversationClient(installed)
 const marker=updated.match(/^\s*"data-ework-session-opening": ([^\n]+),$/m)?.[1]
 const welcome=updated.match(/^\s*const loadingRightWelcome=([^\n]+);$/m)?.[1]
 expect(marker).toBeTruthy()
 expect(welcome).toBeTruthy()
 const loading=new Script(`[${marker}, ${welcome}]`)
 const state={residentEligible:true,scopedResident:undefined,subagentPanel:false}
 expect(loading.runInNewContext({...state,session:undefined,openState:undefined})).toEqual([undefined,false])
 expect(loading.runInNewContext({...state,session:{openState:'loading',chat:{order:[]}},openState:'loading'})).toEqual([true,true])
})

it('replays the native resident menu and renderer patches against the installed bundles',()=>{
 const installed=readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8')
 const raw=stripResidentConversationClient(installed),updated=patchResidentConversationClient(installed)
 expect(stripResidentConversationClient(updated)===raw).toBe(true);expect(patchResidentConversationClient(updated)===updated).toBe(true)
 expect(()=>new Script(updated)).not.toThrow()
 const sidebar=patchResidentConversationMenu(readFileSync('build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js','utf8'))
 expect(patchResidentConversationMenu(sidebar)===sidebar).toBe(true);expect(()=>new Script(sidebar)).not.toThrow()
 const menuIcon='icon:researchTabIcon(residentChat,react_jsx_runtime.jsx)'
 expect(sidebar).toContain(menuIcon)
 const previousMenu=sidebar.replace(menuIcon,'icon:getTabIcon(residentChat)')
 expect(patchResidentConversationMenu(previousMenu)===sidebar).toBe(true)
 expect(sidebar).toContain('onActivate(residentChat.id,true)')
 expect(sidebar).not.toContain('data-odyssey-new-app-session')
 expect(sidebar).toContain('sherlock-new-resident-conversation')
})

it('keeps the exact knowledge conversation, its draft and its owner after native navigation to an editor',async()=>{
 const h=fixture()
 try {
  h.present('knowledge')
  await h.route.start()
  const actor=h.route.active('knowledge')
  h.shells.get(actor).setDraft('原有对话草稿')
  h.emit('workspace-project-chat-handoff',{sessionId:docOwner,conversationId:actor,mode:'presentation'})
  h.present('presentation')
  expect(h.route.active('presentation')).toBe(actor)
  expect(h.route.ownerFor(actor,'presentation')).toBe(docOwner)
  expect(h.route.input('presentation')).toBe(h.shells.get(actor))
  expect(h.route.input('presentation').snapshot.draft).toBe('原有对话草稿')
  h.present('notes')
  expect(h.route.active('notes')).toBeUndefined()
  expect(h.sessions.create).toHaveBeenCalledOnce()
 }finally{h.route.dispose();await h.win.happyDOM.abort()}
})

it.each(['scheduled','integrations'])('starts a separate %s conversation from history and reuses its empty composer', async mode=>{
  const h=fixture(), bind=vi.fn(async()=>({ok:true}))
  h.win.dshDesktop.clientCapabilities={bind}
  try {
    h.present(mode)
    h.emit('resident-new-chat')
    expect(h.sessions.create).not.toHaveBeenCalled()
    h.emit('workspace-project-chat-handoff',{sessionId:docOwner,conversationId:docOwner,mode})
    h.emit('resident-new-chat')
    h.emit('resident-new-chat')
    await vi.waitFor(()=>expect(h.route.active(mode)).toBeTruthy())
    const id=h.route.active(mode)
    expect(bind).toHaveBeenLastCalledWith({sessionId:id,mode,active:true})
    expect(h.list.current).toBe(docOwner)
    expect(h.records.get(docOwner).session.getSnapshot().chat.order).toEqual(['first'])
    expect(h.shells.get(id).snapshot.draft).toBe('')
    expect(h.doc.body.dataset.eworkManagedChatTitle).toBeUndefined()
    await h.route.start()
    expect(h.sessions.create).toHaveBeenCalledExactlyOnceWith({workspaceId:'work',sessionId:id})
    expect(h.error).not.toHaveBeenCalled()
  } finally {h.route.dispose();await h.win.close()}
})

it.each(['scheduled','integrations'])('binds %s only to the submitted draft or the requested history conversation',async mode=>{
  const h=fixture(), bind=vi.fn(async()=>({ok:true}))
  h.win.dshDesktop.clientCapabilities={bind}
  try {
    h.present(mode)
    expect(h.sessions.create).not.toHaveBeenCalled()
    const {dataset}=h.doc.body
    expect(dataset.eworkManagedChatTitle).toBeUndefined()
    const draft=h.route.read(mode,docOwner).pending
    draft.shell.setDraft('查看状态')
    await draft.shell.submit()
    const id=h.route.active(mode)
    expect(id).toBeTruthy()
    expect(bind).toHaveBeenLastCalledWith({sessionId:id,mode,active:true})
    Object.assign(h.list.byId[id],{title:'已提交的会话',blank:false})
    h.sessions.list.notify()
    expect(dataset.eworkManagedChatTitle).toBe('已提交的会话')
    h.list.byId[docOwner].title='原有的会话'
    h.emit('workspace-project-chat-handoff',{sessionId:docOwner,conversationId:docOwner,mode})
    await Promise.resolve()
    expect(h.route.active(mode)).toBeUndefined()
    expect(bind).toHaveBeenLastCalledWith({sessionId:docOwner,mode,active:true})
    expect(dataset.eworkManagedChatTitle).toBe('原有的会话')
    expect(dataset.eworkResidentChatSession).toBe(docOwner)
    h.list.byId[docOwner].title='重命名后的会话'
    h.sessions.list.notify()
    expect(dataset.eworkManagedChatTitle).toBe('重命名后的会话')
    h.present('research')
    expect(dataset.eworkResidentChatSession).toBeUndefined()
    expect(dataset.eworkManagedChatTitle).toBeUndefined()
    expect(bind).toHaveBeenLastCalledWith({sessionId:docOwner,mode,active:false})
  } finally {h.route.dispose();await h.win.close()}
})

it.each(['knowledge','integrations','scheduled'])('returns %s to a draft without creating an empty history row or clearing the original',async mode=>{
  const h=fixture()
  try {
    h.present(mode)
    if(mode!=='knowledge')h.emit('workspace-project-chat-handoff',{sessionId:docOwner,conversationId:docOwner,mode})
    const {dataset}=h.doc.body
    expect(dataset.eworkActiveConversationMode).toBe(mode)
    h.emit('workspace-new-session','other')
    expect(dataset.eworkActiveConversationMode).toBe(mode)
    h.emit('workspace-new-session',mode)
    expect(dataset.eworkActiveConversationMode).toBeUndefined()
    expect(dataset.eworkManagedChatTitle).toBeUndefined()
    expect(h.sessions.create).not.toHaveBeenCalled()
    const draft=h.route.read(mode,docOwner).pending
    draft.shell.setDraft('本次新问题')
    await draft.shell.submit()
    const id=h.route.active(mode)
    expect(id).toBeTruthy()
    expect(id).not.toBe(docOwner)
    expect(h.sessions.create).toHaveBeenCalledExactlyOnceWith({workspaceId:'work',sessionId:id})
    expect(h.records.get(docOwner).session.getSnapshot().chat.order).toEqual(['first'])
    h.list.byId[id].blank=false
    h.sessions.list.notify()
    expect(dataset.eworkActiveConversationMode).toBe(mode)
    h.emit('workspace-project-chat-handoff',{sessionId:docOwner,conversationId:docOwner,mode})
    expect(h.route.active(mode)).toBeUndefined()
    expect(h.list.current).toBe(docOwner)
  } finally {h.route.dispose();await h.win.close()}
})

it.each(['knowledge','browser'])('opens %s from the launcher without writing a turn into the previous document',async mode=>{
  const h=fixture()
  const tabId=mode==='browser'?'first':undefined
  try {
    const reveal=vi.fn()
    h.doc.addEventListener('sherlock:knowledge-session-chat',event=>reveal(event.detail))
    h.present(mode,{tabId,independentLaunch:true})
    const {dataset}=h.doc.body
    expect(dataset.eworkActiveConversationMode).toBeUndefined()
    expect(h.sessions.create).not.toHaveBeenCalled()
    const draft=h.route.read(mode,docOwner).pending
    draft.shell.setDraft('独立提问')
    await draft.shell.submit()
    const id=h.route.active(mode)
    expect(id).not.toBe(docOwner)
    expect(h.sessions.create).toHaveBeenCalledExactlyOnceWith({workspaceId:'work',sessionId:id})
    h.list.byId[id].blank=false
    h.sessions.list.notify()
    expect(dataset.eworkResidentChatSession).toBe(id)
    expect(dataset.eworkActiveConversationMode).toBe(mode)
    expect(h.records.get(docOwner).session.getSnapshot().chat.order).toEqual(['first'])
    if(tabId){
      h.present(mode,{tabId:'second',independentLaunch:true})
      expect(h.route.active(mode)).toBeUndefined()
      h.present(mode,{tabId,independentLaunch:true})
      expect(h.route.active(mode)).toBe(id)
    }
    expect(reveal).not.toHaveBeenCalled()
    h.emit('workspace-project-chat-handoff',{sessionId:docOwner,conversationId:docOwner,mode})
    expect(reveal).toHaveBeenCalledExactlyOnceWith({sessionId:docOwner})
    expect(h.route.active(mode)).toBeUndefined()
    expect(h.list.current).toBe(docOwner)
  } finally {h.route.dispose();await h.win.close()}
})

it('limits a reopened browser conversation to its tab and restores both chats when switching tabs',async()=>{
  const h=fixture()
  try {
    const {dataset}=h.doc.body
    const tab=tabId=>h.present('browser',{tabId})
    tab('original')
    h.emit('workspace-project-chat-handoff',{sessionId:docOwner,conversationId:docOwner,mode:'browser'})
    expect(dataset.eworkManagedChatTitle).toBe(docOwner)
    tab('new')
    expect(dataset.eworkActiveConversationMode).toBeUndefined()
    expect(dataset.eworkManagedChatTitle).toBeUndefined()
    expect(h.sessions.create).not.toHaveBeenCalled()
    const draft=h.route.read('browser',docOwner).pending
    draft.shell.setDraft('第二个标签里的提问')
    await draft.shell.submit()
    const id=h.route.active('browser')
    expect(id).not.toBe(docOwner)
    h.list.byId[id].blank=false
    h.list.byId[id].title='第二个标签'
    h.sessions.list.notify()
    expect(dataset.eworkManagedChatTitle).toBe('第二个标签')
    tab('original')
    expect(dataset.eworkManagedChatTitle).toBe(docOwner)
    expect(h.route.read('browser',docOwner)).toBeUndefined()
    tab('new')
    expect(h.route.active('browser')).toBe(id)
    expect(h.sessions.create).toHaveBeenCalledTimes(1)
    h.present('notes')
    tab('another')
    expect(h.route.read('browser',docOwner)).toBeUndefined()
  } finally {h.route.dispose();await h.win.close()}
})
