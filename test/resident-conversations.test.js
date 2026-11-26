import {Window} from 'happy-dom'
import {it,expect,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {Script} from 'node:vm'
import {createResidentConversations} from '../scripts/lib/resident-conversations.mjs'
import {patchResidentConversationClient,stripResidentConversationClient,patchResidentConversationMenu} from '../scripts/lib/resident-conversation-client.mjs'
import {createPendingConversation} from '../scripts/lib/pending-conversation.mjs'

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
    records.set(id,{session:{open:vi.fn(async()=>{}),getSnapshot:()=>state}})
    shells.set(id,shell())
    return id
  }
  add(docOwner,true);add(previous,true);add(hidden,true);workspace.archivedSessionIds.push(hidden)
  const sessions={list:observed(list),binding:id=>records.get(id),open:vi.fn(),clear:vi.fn(),
    create:vi.fn(async o=>{add(o.sessionId);return o.sessionId})}, workspaces={list:observed(workspace)}
  const error=vi.fn(), prepare=vi.fn(async()=>{}), standalone=vi.fn(async()=>'/standalone')
  const store=new Map(),bind=vi.fn(async(project,id)=>(store.get(project)??store.set(project,[]).get(project)).unshift(id))
  win.dshDesktop={appFactoryBindConversation:bind,appFactoryConversations:vi.fn(async(project,visible)=> (store.get(project)??[]).filter(id=>visible.includes(id)))}
  const route=createResidentConversations({sessions,workspaces,prepare,standalone,error,doc,win,isPrivate:()=>true,
    inputFor:id=>shells.get(id),makeDraft:(entry,local,detached)=>createPendingConversation({makeShell:shell,sessions:local,
      initialWorkspace:entry.workspaceId,workspaces,getInput:id=>shells.get(id),onCreated:()=>{},setView:()=>{},
      currentSurface:()=>doc.body.dataset.workspaceSurface,standaloneDirectory:standalone,detached})})
  const present=(mode,overrides={})=>{doc.body.dataset.workspaceSurface=mode;route.present({mode,owner:docOwner,workspaceId:'work',vacant:false,...overrides})}
  const emit=(name,detail)=>doc.dispatchEvent(new win.CustomEvent('sherlock:'+name,{detail,cancelable:true}))
  const project=(projectId,flags={})=>{if(projectId)doc.body.dataset.appFactoryProject=projectId;else delete doc.body.dataset.appFactoryProject;
    emit('app-factory-chat-scope',{projectId,existing:true,...flags})}
  return {route,records,sessions,shells,standalone,prepare,error,workspace,list,workspaces,doc,win,present,project,emit,bind,store}
}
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
it('restores visible factory sessions and switches history inside the same editor',async()=>{
 const h=fixture();h.store.set('a',[hidden,previous]);h.project('a');h.present('app-factory')
 await vi.waitFor(()=>expect(h.doc.body.dataset.appFactoryChatSession).toBe(previous))
 expect(h.win.dshDesktop.appFactoryConversations).toHaveBeenCalledWith('a',[docOwner,previous])
 await h.route.start();const fresh=h.route.active('app-factory')
 expect(h.bind).toHaveBeenCalledWith('a',fresh);expect(h.doc.body.dataset.appFactoryProject).toBe('a')
 h.emit('app-factory-open-chat',{projectId:'a',sessionId:previous})
 await vi.waitFor(()=>expect(h.doc.body.dataset.appFactoryChatSession).toBe(previous))
 h.emit('app-factory-open-chat',{projectId:'a',sessionId:docOwner})
 await Promise.resolve();expect(h.route.active('app-factory')).toBe(previous);expect(h.sessions.open).not.toHaveBeenCalled()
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
 h.project('b');await vi.waitFor(()=>expect(h.route.read('app-factory',docOwner).pending).toBeDefined())
 later([previous]);await Promise.resolve()
 expect(h.doc.body.dataset.appFactoryChatSession).toBeUndefined();expect(h.sessions.create).not.toHaveBeenCalled()
 const draft=h.route.read('app-factory',docOwner).pending
 draft.shell.setDraft('创建应用');await draft.shell.submit('queue')
 const id=h.doc.body.dataset.appFactoryChatSession
 expect(h.bind).toHaveBeenCalledWith('b',id);expect(h.shells.get(id).submit).toHaveBeenCalled()
 expect(h.list.current).toBe(docOwner);expect(h.shells.get(docOwner).submit).not.toHaveBeenCalled()
 h.route.dispose()
})
it('keeps both the old chat and an unsent draft recoverable if creating, opening or binding fails',async()=>{
 const h=fixture();h.project('a');h.present('app-factory');await vi.waitFor(()=>expect(h.route.input('app-factory')).toBeDefined())
 const draft=h.route.read('app-factory',docOwner).pending;draft.shell.setDraft('保留这段内容')
 h.bind.mockRejectedValueOnce(Error('断线'));await draft.shell.submit()
 expect(draft.shell.snapshot.draft).toBe('保留这段内容');expect(h.doc.body.dataset.appFactoryChatSession).toBeUndefined()
 await draft.shell.submit()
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
it('replays the native resident menu and renderer patches against the installed bundles',()=>{
 const raw=readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8'),updated=patchResidentConversationClient(raw)
 expect(stripResidentConversationClient(updated)===raw).toBe(true);expect(patchResidentConversationClient(updated)===updated).toBe(true)
 expect(()=>new Script(updated)).not.toThrow()
 const sidebar=patchResidentConversationMenu(readFileSync('build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js','utf8'))
 expect(patchResidentConversationMenu(sidebar)===sidebar).toBe(true);expect(()=>new Script(sidebar)).not.toThrow()
 expect(sidebar).toContain('onActivate(residentChat.id)')
})
