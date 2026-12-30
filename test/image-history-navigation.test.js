import { Window } from 'happy-dom'
import { expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { installImageHistoryNavigation } from '../scripts/lib/image-history-navigation.mjs'
import { imageHistoryMode, registerImageHistoryMode } from '../packages/dsh-research-task-runtime/image-history-mode.js'
import { patchSidebarSessionExperience } from '../scripts/lib/sidebar-session-recency.mjs'

const id = 'image-task-73b2319b-d774-413b-af4b-344a50cee0eb'
const human = mode => ({type:'user/message', data:{source:{kind:'user',clientMode:mode}}})
const board = {type:'workspace-research/title-context', data:{}}

it('uses actual human and document activity even when later tool messages dominate the history', () => {
  expect(imageHistoryMode([])).toBe('unused')
  expect(imageHistoryMode([human('image'), ...Array.from({length:100},()=>({type:'user/message',data:{source:{kind:'plugin'}}}))])).toBe('image')
  expect(imageHistoryMode([human('image'), board, human('research'), board])).toBe('other')
  expect(imageHistoryMode([human('image'), human('conversation')])).toBe('other')
  expect(imageHistoryMode([board,human('image')])).toBe('image')
  expect(imageHistoryMode([{type:'workspace-spreadsheet/edited', data:{}}])).toBe('other')
  expect(imageHistoryMode([{type:'user/message', data:{source:{kind:'user'},content:[{type:'text',text:'题目\n<odyssey-image-workspace-v1>\n{}'}]}}])).toBe('legacy')
  expect(imageHistoryMode([human(undefined),{type:'tool/call',data:{name:'image_generate'}}])).toBe('legacy-image')
})

it('returns only the mode, supports persisted history after restart and rejects subagents', async () => {
  const readFrom=vi.fn(async()=>({meta:{id},events:[human('image')]}))
  const live=vi.fn()
  let route
  const ctx={webServer:{register:r=>{route=r}},sessions:{get:live},sessionPersistence:{readFrom}}
  registerImageHistoryMode(ctx,{isTrustedRequest:()=>true,readJsonBody:async()=>({sessionId:id}),checkPrivate:async()=>{}})
  const res={writeHead:vi.fn(),end:vi.fn()}
  await route.handler({method:'POST'},res)
  expect(readFrom).toHaveBeenCalledWith(id,0)
  expect(JSON.parse(res.end.mock.lastCall[0])).toEqual({mode:'image'})
  live.mockReturnValue({header:{parentSession:'parent'},events:[]})
  await route.handler({method:'POST'},res)
  expect(res.writeHead.mock.lastCall[0]).toBe(404)
})

function fixture({mode='unused',canvas=true,tab={scope:id,title:'主动有章法'},view='chat'}={}) {
  const win=new Window(),doc=win.document
  let current=id
  const sessions={list:{getSnapshot:()=>({current})},create:vi.fn(),open:vi.fn()}
  const storage={read:vi.fn(async()=>({epoch:12,tabs:tab?[tab]:[]})),hasCanvas:vi.fn(async()=>canvas)}
  const fetch=vi.spyOn(win,'fetch').mockResolvedValue({ok:true,json:async()=>({mode})})
  const restored=vi.fn();doc.addEventListener('sherlock:image-factory-restore-history',e=>restored(e.detail.sessionId))
  const off=installImageHistoryNavigation({doc,win,storage,sessions,isBoardOnly:()=>false,viewFor:()=>view})
  const pick=(event='sherlock:search-session-opened')=>doc.dispatchEvent(new win.CustomEvent(event,{detail:{sessionId:id}}))
  return {win,doc,pick,restored,storage,fetch,sessions,change:()=>{current='other'},close:async()=>{off();await win.happyDOM.abort()}}
}
it.each([
 ['sherlock:search-session-opened','unused',true],
 ['sherlock:history-session-selected','image',false],
])('restores the exact selected session on %s without creating or reselecting a new task',async(event,mode,canvas)=>{
 const f=fixture({mode,canvas})
 try {
  f.pick(event)
  await vi.waitFor(()=>expect(f.restored).toHaveBeenCalledExactlyOnceWith(id))
  expect(f.sessions.create).not.toHaveBeenCalled()
  expect(f.sessions.open).not.toHaveBeenCalled()
 } finally {await f.close()}
})
it.each([{mode:'other'},{view:'research'},{tab:{scope:id,temporary:true}}])('preserves the current view of repurposed or temporary tasks',async options=>{
 const f=fixture(options)
 try {f.pick();await new Promise(resolve=>setTimeout(resolve,5));expect(f.restored).not.toHaveBeenCalled()}finally{await f.close()}
})
it('ignores stale responses after another sidebar selection or workspace application opens',async()=>{
 const f=fixture()
 try {
  let done;f.fetch.mockImplementation(()=>new Promise(resolve=>{done=resolve}))
  f.pick()
  await vi.waitFor(()=>expect(done).toBeTypeOf('function'))
  f.doc.dispatchEvent(new f.win.CustomEvent('sherlock:workspace-surface-change'))
  done({ok:true,json:async()=>({mode:'image'})})
  await Promise.resolve();await Promise.resolve()
  expect(f.restored).not.toHaveBeenCalled()
 }finally{await f.close()}
})
it('patches the real SDK workspace row without changing programmatic opens or adding duplicate listeners',()=>{
 const source=readFileSync('node_modules/@deepseek-ai/dsh-client-ui-workspace/lib/client.js','utf8')
 const installed=patchSidebarSessionExperience(source)
 expect(installed).toContain('open: openWorkspaceHistory,')
 expect(installed).toContain('ctx.sessions.open(sessionId);\n    document.dispatchEvent(new CustomEvent("sherlock:history-session-selected"')
 expect(patchSidebarSessionExperience(installed)).toBe(installed)
})

it('shares only permission to sync the requested current title of a personal image tab',async()=>{
 const events=[{seq:4,type:'session/title',data:{title:'主动有章法',messageSeqs:[],source:{kind:'fallback'}}},
  {...human('conversation'),seq:10},{seq:22,type:'session/title',data:{title:'讨论实际主题',messageSeqs:[10],source:{kind:'fallback'}}}]
 let handler,expectedTitle='讨论实际主题';const end=vi.fn()
 registerImageHistoryMode({sessions:{get:()=>({events,header:{}})},webServer:{register:r=>{handler=r.handler}}},
  {isTrustedRequest:()=>true,readJsonBody:async()=>({sessionId:id,expectedTitle}),checkPrivate:async()=>{}})
 const read=async()=>{await handler({method:'POST'},{writeHead:vi.fn(),end});return JSON.parse(end.mock.lastCall[0])}
 expect(await read()).toEqual({syncTitle:false})
 events.at(-1).data.source.kind='provider';expect(await read()).toEqual({syncTitle:false})
 events[1].data.source.clientMode='image';expect(await read()).toEqual({syncTitle:true})
 events[1].data.source.clientMode='conversation';events.at(-1).data.source.kind='user';expect(await read()).toEqual({syncTitle:true})
 events.push({seq:37,type:'workspace-research/title-context',data:{components:[]}},
  {seq:38,type:'session/title',data:{title:'讨论实际主题',messageSeqs:[37],source:{kind:'fallback'}}})
 expect(await read()).toEqual({syncTitle:false})
 expectedTitle='过期的已显示标题';expect(await read()).toEqual({syncTitle:false})
})

it.each(['image', 'app-factory', 'notes'])('skips repeated synchronous %s history checks only after a successful save', async mode => {
  const win = new Window(), doc = win.document
  const sessions = {list:{getSnapshot:()=>({current:id, byId:{[id]:{}}})}, officeSessionHidden:vi.fn(()=>false)}
  const isBoardOnly = vi.fn(()=>false)
  const rememberHistoryWorkspaceMode = vi.fn(()=>true).mockReturnValueOnce(false)
  win.dshDesktop = {rememberHistoryWorkspaceMode}
  doc.body.dataset.workspaceSurface = mode === 'image' ? 'image-factory' : mode
  doc.body.dataset.appFactoryChatSession = id
  doc.body.innerHTML = `<div class="image-factory"><div data-image-canvas-session="${id}"></div></div>
    <div class="od-app-factory"></div>
    <div data-note-editor-active="true" data-note-editor-session="${id}"><div class="en-shell"></div></div>`
  const off = installImageHistoryNavigation({doc,win,sessions,isBoardOnly})
  const emit = (type,detail) => doc.dispatchEvent(new win.CustomEvent('sherlock:'+type,{detail}))
  const capture = () => emit('workspace-surface-will-close')
  try {
    capture()
    capture()
    expect(rememberHistoryWorkspaceMode).toHaveBeenCalledTimes(2)
    expect(rememberHistoryWorkspaceMode).toHaveBeenLastCalledWith(id,mode)
    isBoardOnly.mockClear()
    sessions.officeSessionHidden.mockClear()
    for(let n=0;n<10;n++)capture()
    expect(isBoardOnly).not.toHaveBeenCalled()
    expect(sessions.officeSessionHidden).not.toHaveBeenCalled()
    isBoardOnly.mockReturnValue(true)
    const resolve = vi.fn()
    emit('resolve-history-opening-mode',{sessionId:id,resolve})
    expect(resolve).toHaveBeenCalledWith('research')
    emit('knowledge-account-changed')
    capture()
    expect(rememberHistoryWorkspaceMode).toHaveBeenCalledTimes(2)
    isBoardOnly.mockReturnValue(false)
    capture()
    expect(rememberHistoryWorkspaceMode).toHaveBeenCalledTimes(3)
  } finally {off();await win.happyDOM.abort()}
})

function preflightFixture({target=id, mode='image', native='chat', shared=false, blank=false, count=1}={}) {
  const win=new Window(),doc=win.document
  const list={current:'before',byId:Object.fromEntries(Array.from({length:count},(_,i)=>['other-'+i,{}]))}
  list.byId[target]={blank,updatedAt:34,projectionValues:{sessionListMetadata:{lastPromptAt:34}}}
  const sessions={list:{getSnapshot:()=>list},officeSessionHidden:vi.fn(()=>false)}
  const storage={read:vi.fn(async()=>({epoch:3,tabs:[]})),hasCanvas:vi.fn(async()=>true)}
  const viewFor=vi.fn(()=>native),historyTab=vi.fn(()=>({epoch:3}))
  const lookup=vi.fn(async()=>undefined)
  win.dshDesktop={appFactoryConversationLocation:lookup}
  win.fetch=vi.fn(async()=>({ok:true,json:async()=>({mode})}))
  const off=installImageHistoryNavigation({doc,win,sessions,storage,historyTab,isBoardOnly:()=>shared,viewFor})
  const emit=(name,detail)=>doc.dispatchEvent(new win.CustomEvent('sherlock:'+name,{detail}))
  const restored=vi.fn(),settled=vi.fn(),preview=vi.fn()
  doc.addEventListener('sherlock:image-factory-restore-history',e=>restored(e.detail))
  doc.addEventListener('sherlock:history-opening-settled',e=>settled(e.detail))
  const resolve=(sessionId=target,beforeRestore)=>{let value;emit('resolve-history-opening-mode',{sessionId,resolve:x=>{value=x},preview,beforeRestore});return value}
  const open=()=>{list.current=target;emit('history-session-selected',{sessionId:target})}
  return {win,doc,list,sessions,storage,viewFor,historyTab,lookup,emit,restored,settled,preview,resolve,open,close:async()=>{off();await win.happyDOM.abort()}}
}

it.each(['research','notes','spreadsheet','presentation','trajectory'])('resolves the selected native %s view synchronously and leaves private stores untouched',async native=>{
  const f=preflightFixture({native,shared:native==='research',count:1200})
  try {
    expect(f.resolve()).toBe(native==='trajectory'?'spreadsheet':native)
    f.open()
    await Promise.resolve()
    if(native==='research')expect(f.viewFor).not.toHaveBeenCalled()
    else expect(f.viewFor).toHaveBeenCalledExactlyOnceWith(id)
    expect(f.lookup).not.toHaveBeenCalled();expect(f.storage.hasCanvas).not.toHaveBeenCalled()
    expect(f.win.fetch).not.toHaveBeenCalled()
  } finally {await f.close()}
})

it.each(['image','other','legacy-image'])('classifies the actual mixed session once for both preview and restore (%s)',async mode=>{
  const f=preflightFixture({mode,count:1200})
  try {
    const result=f.resolve()
    f.open()
    expect(await result).toBe(mode==='other'?'chat':'image')
    await vi.waitFor(()=>expect(mode==='other'?f.settled:f.restored).toHaveBeenCalledOnce())
    expect(f.preview).not.toHaveBeenCalled()
    expect(f.historyTab).toHaveBeenCalledExactlyOnceWith(id)
    expect(f.storage.hasCanvas).toHaveBeenCalledExactlyOnceWith(id,3)
    expect(f.win.fetch).toHaveBeenCalledOnce()
  } finally {await f.close()}
})

it('uses the resolved mode for a blank dedicated image task',async()=>{
  const f=preflightFixture({blank:true})
  try {const result=f.resolve();expect(f.preview).not.toHaveBeenCalled();expect(await result).toBe('image')}
  finally {await f.close()}
})

it('ignores stale image answers after identity, selection and access changes',async()=>{
  for(const change of ['identity','selection','permission']){
    const f=preflightFixture()
    try {
      let finish; f.win.fetch.mockImplementation(()=>new Promise(resolve=>{finish=resolve}))
      const result=f.resolve()
      f.open()
      await vi.waitFor(()=>expect(finish).toBeTypeOf('function'))
      if(change==='identity')f.emit('knowledge-identity-changed')
      if(change==='selection')f.resolve('other-0')
      if(change==='permission')f.sessions.officeSessionHidden.mockReturnValue(true)
      finish({ok:true,json:async()=>({mode:'image'})})
      expect(await result).toBe('chat')
      expect(f.restored).not.toHaveBeenCalled()
    } finally {await f.close()}
  }
})

it('does not probe a hidden, absent or removed session, subagent or personal state for a shared session',async()=>{
  const f=preflightFixture({shared:true, native:'research',count:1500})
  try {
    f.sessions.officeSessionHidden.mockReturnValue(true)
    expect(f.resolve()).toBe('chat')
    f.sessions.officeSessionHidden.mockReturnValue(false)
    expect(f.resolve('unlisted')).toBe('chat')
    f.list.byId[id].removed=true;expect(f.resolve()).toBe('chat')
    f.list.byId[id]={origin:'subagent'};expect(f.resolve()).toBe('chat')
    f.list.byId[id]={};expect(f.resolve()).toBe('research')
    expect(f.viewFor).not.toHaveBeenCalled()
    expect(f.storage.read).not.toHaveBeenCalled();expect(f.win.fetch).not.toHaveBeenCalled();expect(f.lookup).not.toHaveBeenCalled()
  } finally {await f.close()}
})

it('rechecks private authority after a persisted history read and withholds metadata when sharing changes',async()=>{
  let complete, route, allowed=true
  const checkPrivate=vi.fn(async()=>{if(!allowed)throw Error('shared')})
  const ctx={webServer:{register:r=>{route=r}},sessions:{get:()=>undefined},sessionPersistence:{readFrom:()=>new Promise(resolve=>{complete=resolve})}}
  registerImageHistoryMode(ctx,{isTrustedRequest:()=>true,checkPrivate,readJsonBody:async()=>({sessionId:id})})
  const res={writeHead:vi.fn(),end:vi.fn()}
  const pending=route.handler({method:'POST'},res)
  await vi.waitFor(()=>expect(complete).toBeTypeOf('function'))
  allowed=false
  complete({meta:{id},events:[human('image')]})
  await pending
  expect(checkPrivate).toHaveBeenCalledTimes(2)
  expect(res.writeHead.mock.lastCall[0]).toBe(404)
  expect(JSON.parse(res.end.mock.lastCall[0])).not.toHaveProperty('mode')
})

it.each(['same','native','identity','revoked','non-image'])('rechecks the current mode and owner when reopening an image session (%s)',async change=>{
  const f=preflightFixture({blank:false})
  f.storage.hasCanvas.mockResolvedValue(false)
  f.doc.addEventListener('sherlock:image-factory-restore-history',()=>{f.doc.body.dataset.workspaceSurface='image-factory'})
  try {
    const cold=f.resolve();f.open();expect(await cold).toBe('image')
    await vi.waitFor(()=>expect(f.restored).toHaveBeenCalledOnce())
    expect(f.preview).not.toHaveBeenCalled()
    delete f.doc.body.dataset.workspaceSurface;f.list.current='before'
    if(change==='native')f.viewFor.mockReturnValue('notes')
    if(change==='identity')f.emit('knowledge-identity-changed')
    if(change==='revoked')f.sessions.officeSessionHidden.mockReturnValue(true)
    if(change==='non-image')f.win.fetch.mockResolvedValue(Response.json({mode:'other'}))
    const warm=f.resolve()
    expect(f.preview).not.toHaveBeenCalled()
    f.open()
    expect(await warm).toBe(change==='native'?'notes':['non-image','revoked'].includes(change)?'chat':'image')
    if(change==='non-image'){expect(f.win.fetch).toHaveBeenCalledTimes(2);expect(f.restored).toHaveBeenCalledTimes(1)}
  } finally {await f.close()}
})

it('uses the locked research board mode when the native store still carries the default chat view',async()=>{
 const f=preflightFixture({native:'chat',shared:true})
 try {expect(f.resolve()).toBe('research');expect(f.win.fetch).not.toHaveBeenCalled();expect(f.lookup).not.toHaveBeenCalled()}
 finally {await f.close()}
})

function deferred(){
  let resolve
  const promise=new Promise(done=>{resolve=done})
  return {promise,resolve}
}

it.each(['loaded tab','cold closed tab','old canvas'])('waits for the current mode with older image evidence from a %s',async evidence=>{
  const f=preflightFixture({blank:false})
  const gate=deferred(),tabs=deferred(),canvas=deferred()
  f.win.fetch.mockImplementation(()=>gate.promise)
  if(evidence==='loaded tab')f.historyTab.mockReturnValue({epoch:3,tab:{scope:id,title:'画板'}})
  else if(evidence==='cold closed tab'){f.historyTab.mockReturnValue({});f.storage.read.mockImplementation(()=>tabs.promise)}
  f.storage.hasCanvas.mockImplementation(()=>canvas.promise)
  try{
    const result=f.resolve();f.open()
    expect(f.preview).not.toHaveBeenCalled()
    if(evidence==='cold closed tab'){
      tabs.resolve({epoch:3,tabs:[],closed:[{scope:id,title:'已关闭的图像页签'}]})
      await vi.waitFor(()=>expect(f.storage.hasCanvas).toHaveBeenCalledExactlyOnceWith(id,3))
    }
    expect(f.win.fetch).not.toHaveBeenCalled()
    canvas.resolve(true)
    await vi.waitFor(()=>expect(f.win.fetch).toHaveBeenCalledOnce())
    expect(f.preview).not.toHaveBeenCalled()
    expect(f.restored).not.toHaveBeenCalled()
    gate.resolve(Response.json({mode:'other'}))
    expect(await result).toBe('chat')
    expect(f.restored).not.toHaveBeenCalled()
  }finally{await f.close()}
})

it.each(['temporary','reused native view','revoked while reading tabs','different selection'])('does not restore an image from a stale lookup for %s',async condition=>{
  const target=id
  const f=preflightFixture({target,count:2}),tabs=deferred()
  f.historyTab.mockReturnValue({});f.storage.read.mockImplementation(()=>tabs.promise)
  try{
    const result=f.resolve(target);f.open()
    if(condition==='revoked while reading tabs')f.sessions.officeSessionHidden.mockReturnValue(true)
    if(condition==='different selection')f.list.current='other-0'
    if(condition==='reused native view')f.viewFor.mockReturnValue('notes')
    tabs.resolve({epoch:3,tabs:[{scope:target,title:'图像',temporary:condition==='temporary'}]})
    await result
    expect(f.preview).not.toHaveBeenCalled()
    expect(f.restored).not.toHaveBeenCalled()
  }finally{await f.close()}
})

it.each(['image','app-factory'])('waits for the target %s preview to paint before returning authority to its restoring listener',async mode=>{
  const target=mode==='image'?id:'session-00000000-0000-4000-8000-000000000123'
  const f=preflightFixture({target}),paint=deferred(),beforeRestore=vi.fn(()=>paint.promise)
  if(mode==='app-factory')f.lookup.mockResolvedValue({projectId:'fixture',view:'board'})
  try{
    let completed=false
    const result=f.resolve(target,beforeRestore).then(value=>{completed=true;return value})
    f.open()
    await vi.waitFor(()=>expect(beforeRestore).toHaveBeenCalledExactlyOnceWith(mode))
    expect(completed).toBe(false);expect(f.restored).not.toHaveBeenCalled()
    paint.resolve()
    expect(await result).toBe(mode)
    if(mode==='image')await vi.waitFor(()=>expect(f.restored).toHaveBeenCalledOnce())
  }finally{await f.close()}
})

it('resolves a confirmed app preview while an unrelated image lookup is still pending',async()=>{
  const id='session-00000000-0000-4000-8000-000000000123'
  const f=preflightFixture({target:id}),artwork=deferred()
  f.storage.hasCanvas.mockImplementation(()=>artwork.promise)
  f.lookup.mockResolvedValue({projectId:'fixture',view:'board'})
  try {
    const beforeRestore=vi.fn()
    const result=f.resolve(id,beforeRestore)
    f.open()
    await vi.waitFor(()=>expect(beforeRestore).toHaveBeenCalledExactlyOnceWith('app-factory'))
    expect(await result).toBe('app-factory')
    expect(f.restored).not.toHaveBeenCalled()
  }finally{await f.close();artwork.resolve(false)}
})

it.each(['account','permission','selection','native view','explicit Chat navigation'])('does not return stale restoration authority when %s changes during the paint handshake',async change=>{
  const f=preflightFixture({count:2}),paint=deferred(),beforeRestore=vi.fn(()=>paint.promise)
  try{
    const result=f.resolve(id,beforeRestore);f.open()
    await vi.waitFor(()=>expect(beforeRestore).toHaveBeenCalledOnce())
    if(change==='account')f.emit('knowledge-account-changed')
    if(change==='permission')f.sessions.officeSessionHidden.mockReturnValue(true)
    if(change==='selection')f.list.current='other-0'
    if(change==='native view')f.viewFor.mockReturnValue('presentation')
    if(change==='explicit Chat navigation')f.emit('sidebar-document-will-open',{sessionId:id,view:'chat'})
    paint.resolve()
    expect(await result).toBe(change==='native view'?'presentation':'chat')
    expect(f.restored).not.toHaveBeenCalled()
  }finally{await f.close()}
})
