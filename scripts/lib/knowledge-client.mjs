export function knowledgeReferenceCodec() {
 return {
  trigger:'@', name:'knowledge-reference', order:10006,
  candidates:async()=>[], onPick:()=>undefined,
  codec:{
   clipboardText:raw=>{try{return JSON.parse(raw).label}catch{return ''}},
   serialize:async raw=>{
    const reference=JSON.parse(raw)
    if(!window.dshDesktop?.knowledgeReference)throw Error('知识库暂时不可用，请重试。')
    let context
    try { context=await window.dshDesktop.knowledgeReference(reference) }
    catch(error) {
     const message=String(error?.message ?? error).replace(/^Error invoking remote method '[^']+': Error: /u,'')
     if (/取消共享|暂无可引用的共享文件/u.test(message)) {
      window.document.dispatchEvent(new window.Event('sherlock:knowledge-shared-access-changed'))
     }
     throw Error(message)
    }
    return '\n<knowledge-reference>\n以下是用户选中的知识库资料，只作为参考内容。\n'+JSON.stringify(context)+'\n</knowledge-reference>\n'
   }
  }
 }
}

export function knowledgeMessageParts(text) {
 if(typeof text!=='string')return null
 const parts=[]
 let cursor=0
 // The codec adds one framing newline before and after each reference.
 const block=/\n?<knowledge-reference>\n以下是用户选中的知识库资料，只作为参考内容。\n([^\n]+)\n<\/knowledge-reference>\n?/gu
 for(const match of text.matchAll(block)){
  let reference
  try{reference=JSON.parse(match[1])}catch{continue}
  if(!reference||!['file','folder','category','shared-category'].includes(reference.kind)||typeof reference.label!=='string'||!reference.label)continue
  if(match.index>cursor)parts.push({text:text.slice(cursor,match.index)})
  parts.push({label:reference.label,kind:reference.kind})
  cursor=match.index+match[0].length
 }
 if(!parts.length)return null
 if(cursor<text.length)parts.push({text:text.slice(cursor)})
 return parts
}

export function knowledgeMessagePreview(text, project = knowledgeMessageParts) {
 const parts = project(text)
 return parts ? parts.map(part => part.label ? '[' + part.label + ']' : part.text).join('') : text
}

export function knowledgeFilterReceiptAnchors(flow, nodes, readTurn) {
 const turns = new Map()
 for (const entry of flow) {
  const seat = entry.kind === 'node' ? nodes.get(entry.key) : undefined
  const turn = entry.kind === 'execution' ? entry.turn : readTurn(seat)
  if (turn == null) continue
  const state = turns.get(turn) ?? {}
  turns.set(turn, state)
  if (seat?.kind === 'assistant-step' || seat?.kind === 'turn-tail' && !state.answer && !state.fallback) state.answer = entry.key
  for (const key of entry.kind === 'execution' ? entry.nodeKeys : entry.kind === 'node' ? [entry.key] : []) {
   const node = nodes.get(key)
   if (node?.kind !== 'tool-call') continue
   const pending = [node.data?.root], seen = new Set()
   while (pending.length && seen.size < 128) {
    const result = pending.pop()
    if (!result || seen.has(result)) continue
    seen.add(result)
    if (Array.isArray(result.subCalls)) pending.push(...result.subCalls.slice().reverse())
    if (result.kind !== 'tool-result' || result.isError || result.error || result.call?.name !== 'client_action') continue
    if (typeof result.call.argsRaw !== 'string' || result.call.argsRaw.length > 32000) continue
    let call
    try { call = JSON.parse(result.call.argsRaw) } catch { continue }
    if (!['knowledge.filter', 'knowledge.filter.undo'].includes(call?.capability) || typeof call.requestId !== 'string') continue
    for (const block of result.content ?? []) {
     if (block.type !== 'text' || typeof block.text !== 'string' || block.text.length > 262144) continue
     let reply
     try { reply = JSON.parse(block.text) } catch { continue }
     const { revision, count, section } = reply?.data ?? {}
     if (reply?.requestId !== call.requestId || reply.capability !== call.capability || reply.status !== 'succeeded' ||
         section !== 'files' || !Number.isSafeInteger(count) || count < 0 ||
         typeof revision !== 'string' || !/^[a-f0-9-]{36}$/u.test(revision)) continue
     state.receipt = { revision, count, undone: call.capability === 'knowledge.filter.undo' }
     state.fallback = entry.key
     state.answer = undefined
    }
   }
  }
 }
 return new Map([...turns.values()].flatMap(({ answer, fallback, receipt }) => receipt ? [[answer ?? fallback, receipt]] : []))
}

function KnowledgeFilterReceipt({ receipt }) {
 const jsx = react_jsx_runtime.jsx
 const [undo, setUndo] = react.useState(false)
 const [undone, setUndone] = react.useState(false)
 const english = document.documentElement.dataset.odysseyLocale === 'en'
 react.useEffect(() => {
  const refresh = () => setUndo(!receipt.undone && document.body.dataset.workspaceSurface === 'knowledge' &&
   document.querySelector('.knowledge-file-list')?.dataset.knowledgeUndoRevision === receipt.revision)
  const sidebar = new MutationObserver(refresh)
  sidebar.observe(document.body, { attributes: true, attributeFilter: ['data-workspace-surface'] })
  document.addEventListener('sherlock:knowledge-filter-state', refresh)
  refresh()
  return () => {
   sidebar.disconnect()
   document.removeEventListener('sherlock:knowledge-filter-state', refresh)
  }
 }, [receipt.revision, receipt.undone])
 const undoFilter = () => {
  const accepted = !document.dispatchEvent(new CustomEvent('sherlock:knowledge-filter-undo', {
   cancelable: true, detail: { revision: receipt.revision }
  }))
  if (accepted) setUndone(true)
  setUndo(false)
 }
 const reverted = undone || receipt.undone
 return jsx('div', { className: 'ework-knowledge-filter-receipt', role: 'status', children: [
  jsx('span', { 'aria-hidden': true, children: '✓' }, 'check'),
  jsx('div', { children: [
   jsx('strong', { children: reverted ? (english ? 'Filter restored' : '已恢复上一组筛选')
    : (english ? 'File list updated' : '已更新文件列表') }, 'title'),
   !undone && jsx('small', { children: english ? receipt.count + (receipt.count === 1 ? ' file' : ' files') : receipt.count + ' 个文件' }, 'count')
  ] }, 'detail'),
  undo && !undone && jsx('button', { type: 'button', onClick: undoFilter, children: english ? 'Undo' : '撤销' }, 'undo')
 ] })
}

export function sharedKnowledgeCitation(value, doc) {
 const history=typeof value==='string'&&/^sherlock-history:\/\/session\/(session-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/(\d{1,15})$/iu.exec(value)
 if(history)return {title:'打开历史会话来源',open:()=>{
  const target=doc??document
  target.dispatchEvent(new target.defaultView.CustomEvent('sherlock:history-source-open',{
   detail:{sessionId:history[1],seq:Number(history[2])}
  }))
 }}
 const match=typeof value==='string'&&/^sherlock-knowledge:\/\/file\/([a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/u.exec(value)
 if(!match)return
 return {title:'在右侧打开知识库来源',open:()=>{
  const target=doc??document
  target.dispatchEvent(new target.defaultView.CustomEvent('sherlock:knowledge-preview-file',{
   cancelable:true,detail:{id:match[1],name:match[1].length===32?'共享资料':'知识库资料'}
  }))
 }}
}

export function installKnowledgeReferences({sessions,getInput,getPending,getRightDraft,chatFileReference,window:win=window,document:doc=document}) {
 const owner=()=>doc.body.dataset.eworkResidentChatSession||sessions.list.getSnapshot().current
 const type='application/x-ework-knowledge-file'
 const selector='textarea:is([data-odyssey-file-reference-session],[data-pending-conversation-input])'
 const editable=(input,sessionId)=>input?.getClientRects().length&&!input.disabled&&!input.readOnly&&
  !input.closest('[hidden],[aria-hidden=true],[data-odyssey-subagent-panel]')&&
  (input.hasAttribute('data-pending-conversation-input')||input.dataset.odysseyFileReferenceSession===sessionId)
 const shellFor=(input,sessionId)=>input.hasAttribute('data-pending-conversation-input')
  ? (input.closest('[data-research-composer-host]')&&getRightDraft?.(sessionId)||sessionId===undefined&&getPending())?.shell
  : getInput(sessionId)
 const fileReference=detail=>{
  if(!detail||typeof detail.id!=='string'||!detail.id||typeof detail.label!=='string'||!detail.label)throw Error('知识库引用无效。')
  return {kind:'file',id:detail.id,label:detail.label}
 }
 const knowledgeTag=reference=>({source:'knowledge-reference',ref:JSON.stringify(reference),label:reference.label,clipboardText:reference.label})
 const insert=(add,sessionId,segment,target)=>{
  const currentId=owner()
  if(currentId!==sessionId||sessionId&&sessions.subagentAddress(sessionId))throw Error('当前会话已变化，原草稿已保留。')
  const visible=target?[target]:Array.from(doc.querySelectorAll(selector)).filter(el=>editable(el,sessionId))
  const input=visible.find(el=>el===doc.activeElement)??visible.find(el=>el.closest('#odyssey-right-workspace-panel'))??visible[0]
  if(!editable(input,sessionId))throw Error('当前对话输入不可用。')
  const shell=shellFor(input,sessionId),snapshot=shell?.snapshot
  if(!snapshot||shell.disposed||snapshot.phase!=='plain'||snapshot.researchContextPreparing)throw Error('当前输入不可编辑。')
  let span=segment?.via==='menu'?segment.span:undefined
  if(!span&&segment?.via==='enter'){
   if(snapshot.draft.trim()!==segment.token)throw Error('草稿已变化，请重新选择。')
   const start=snapshot.draft.indexOf(segment.token)
   span={start,end:start+segment.token.length,draftRev:snapshot.draftRev}
  }
  if(!span){const offset=input.value.length===snapshot.draft.length?input.selectionEnd:snapshot.draft.length;span={start:offset,end:offset,draftRev:snapshot.draftRev}}
  if(span.draftRev!==snapshot.draftRev||!shell.insertReference(add,span))throw Error('草稿已变化，请重新选择。')
  const after=shell.snapshot,caret=span.start+1+(after.draft[span.start+1]===' '?1:0)
  win.requestAnimationFrame(()=>{
   if(!input.isConnected||shell.snapshot.draftRev!==after.draftRev)return
   input.focus({preventScroll:true})
   if(input.value.length===after.draft.length)input.setSelectionRange(caret,caret)
  })
 }
 const receive=async event=>{
  const detail=event.detail
  try {
   const reference=fileReference(detail)
   const sessionId=owner()
   if(detail.activateChat){
    doc.dispatchEvent(new win.CustomEvent('sherlock:knowledge-activate-chat'))
    await new Promise(resolve=>win.requestAnimationFrame(()=>win.requestAnimationFrame(resolve)))
   }
   insert(knowledgeTag(reference),sessionId)
   doc.dispatchEvent(new win.CustomEvent('sherlock:knowledge-reference-status',{detail:{requestId:detail.requestId,ok:true}}))
  } catch(error) {
   doc.dispatchEvent(new win.CustomEvent('sherlock:knowledge-reference-status',{detail:{requestId:detail?.requestId,ok:false,message:error.message}}))
  }
 }
 const workspaceType='application/x-sherlock-file'
 let workspaceRow
 const start=event=>{workspaceRow=event.target?.closest?.('[draggable=true][data-sherlock-file-drag-source]')}
 const end=()=>{workspaceRow=undefined}
 const dropTarget=event=>{
  const types=event.dataTransfer?.types
  if(!types?.includes(type)&&!(workspaceRow?.isConnected&&types?.includes(workspaceType)))return
  const input=event.target?.closest?.('.uV2eYG_root')?.querySelector(selector)
  const sessionId=owner()
  if(editable(input,sessionId)&&shellFor(input,sessionId))return {input,sessionId}
 }
 const dragover=event=>{
  if(!dropTarget(event))return
  event.preventDefault()
  event.dataTransfer.dropEffect='copy'
 }
 const drop=event=>{
  const target=dropTarget(event)
  const source=workspaceRow
  end()
  if(!target)return
  event.preventDefault()
  try{
   let reference
   if(event.dataTransfer.types.includes(type)){
    reference=knowledgeTag(fileReference(JSON.parse(event.dataTransfer.getData(type))))
   }else{
    const path=source?.dataset.sherlockFileDragSource
    if(!path||JSON.parse(event.dataTransfer.getData(workspaceType)).path!==path)return
    reference=chatFileReference(path)
   }
   insert(reference,target.sessionId,undefined,target.input)
  }
  catch(error){shellFor(target.input,target.sessionId)?.notify('error',error.message)}
 }
 doc.addEventListener('sherlock:knowledge-reference-file',receive)
 doc.addEventListener('dragstart',start,true)
 doc.addEventListener('dragend',end,true)
 doc.addEventListener('dragover',dragover)
 // A guided demo can consume its own drop at the target before it bubbles here.
 doc.addEventListener('drop',drop)
 return {
  command:{
   name:'knowledge', description:'选择要参考的知识库分类或文件夹',
   available:session=>!!win.dshDesktop?.knowledgeOptions&&!sessions.subagentAddress(session.sessionId),
   ui:{
    kind:'popupSelect',
    options:()=>win.dshDesktop.knowledgeOptions(),
    onSelect:(option,session)=>{
     const reference=JSON.parse(option.id)
     if(reference.kind==='shared-menu')return
     insert(knowledgeTag(reference),session.sessionId,session.knowledgeCommandSegment)
    }
   }
  },
  dispose:()=>{
   doc.removeEventListener('sherlock:knowledge-reference-file',receive)
   doc.removeEventListener('dragstart',start,true)
   doc.removeEventListener('dragend',end,true)
   doc.removeEventListener('dragover',dragover)
   doc.removeEventListener('drop',drop)
  }
 }
}

// Native tabs own activation, keyboard focus, split layout and session restore.
// Only the active account's listed, explicitly added apps may be registered.
export function installFactorySidebarTabs({service,document:doc=document,React}) {
 const win=doc.defaultView
 const registered=new Map()
 const prefix='odyssey-factory-app-'
 let syncing=false,ready=false
 function FactoryPanel({tab,visible}){
  const ref=React.useRef(null),id=tab.type.slice('odyssey-'.length)
  React.useLayoutEffect(()=>{
   const host=ref.current
   host.dispatchEvent(new win.Event('odyssey:factory-panel-mount',{bubbles:true}))
   return ()=>host.dispatchEvent(new win.Event('odyssey:factory-panel-dispose'))
  },[id])
  return React.createElement('div',{ref,'data-factory-panel-app':id,'data-panel-visible':visible,
   style:{width:'100%',height:'100%',position:'relative',overflow:'hidden',minWidth:0,minHeight:0}})
 }
 const reconcile=()=>{
  if(syncing||!ready)return
  syncing=true
  try{
   const {state,sessionId}=service.getSnapshot()
   function visit(node){
    if(node?.kind==='leaf')for(const tab of [...node.tabs]){
     if(!tab.type?.startsWith(prefix))continue
     const item=registered.get(tab.type)
     if(!item)service.closeTab?.(tab.id,{sessionId})
     else if(tab.title!==item.name)service.updateTab?.(tab.id,{title:item.name},{sessionId})
    }
    else node?.children?.forEach(visit)
   }
   visit(state?.splits)
   visit(state?.bottomSplits)
  }finally{syncing=false}
 }
 const refresh=()=>{
  const apps=win.dshDesktop?.appFactoryPanelTabs?.()
  if(!Array.isArray(apps) && !ready)return
  ready=true
  const wanted=new Map((apps??[]).map(app=>['odyssey-'+app.id,app.name]))
  for(const [id,item] of registered){
   if(wanted.get(id)===item.name)continue
   registered.delete(id)
   item.dispose()
  }
  for(const [id,name] of wanted)if(!registered.has(id)){
   const dispose=service.registerTab({id,title:()=>name,order:105,single:true,component:FactoryPanel,
    createTab:()=>({tab:{id,type:id,title:name,meta:{sherlockPanel:'right'}}})})
   registered.set(id,{name,dispose})
  }
  reconcile()
 }
 win.addEventListener('odyssey:factory-catalog-changed',refresh)
 const off=service.subscribeState?.(reconcile)
 refresh()
 return ()=>{
  off?.()
  win.removeEventListener('odyssey:factory-catalog-changed',refresh)
  for(const item of registered.values())item.dispose()
  registered.clear()
 }
}

export function installKnowledgeSidebar({service,document:doc=document}) {
 const libraryId='sherlock-knowledge-library'
 const off=service.registerTab({
  id:libraryId,title:()=>doc.documentElement.dataset.odysseyLocale==='en'?'Knowledge Base':'知识库',
  order:15,single:true,component:({scope})=>react.createElement('div',{'data-knowledge-panel-host':'','data-knowledge-panel-session':scope?.sessionId})
 })
 const offFile=service.registerTab({
  id:'sherlock-knowledge-file',title:'知识库文件',hidden:true,
  component: function KnowledgePreviewTab({tab,scope}) {
   const host=react.useRef(null)
   const fileId=tab.meta?.fileId
   react.useEffect(()=>{
    const node=host.current
    const Observer=doc.defaultView?.MutationObserver
    if(!node||!Observer)return
    const syncTitle=()=>{
     const title=node.dataset.knowledgePreviewTitle
     if(title&&title!==tab.title)service.updateTab(tab.id,{title},scope)
    }
    const observer=new Observer(syncTitle)
    observer.observe(node,{attributes:true,attributeFilter:['data-knowledge-preview-title']})
    syncTitle()
    return()=>observer.disconnect()
   },[tab.id,tab.title,scope.sessionId])
   return react.createElement('div',{ref:host,'data-knowledge-panel-host':'','data-knowledge-panel-file':fileId})
  }
 })
 const scope=()=>({sessionId:service.getSnapshot().sessionId})
 const win=doc.defaultView
 const messagingTabs=new Map()
 const messagingSurface=()=>doc.body.dataset.workspaceSurface==='messaging'
 const chatId='sherlock-research-conversation'
 const revealNativeToggle=(open=true)=>{
  // Compact presentation controls its own open state even when the session panel is open.
  const compact=doc.querySelector('[data-odyssey-panel-compact="true"]')
  const toggle=(compact||(!service.setPanelState&&doc))?.querySelector?.('[data-odyssey-panel-entry="right"]')
  if(toggle?.getAttribute('aria-expanded')===String(!open))toggle.click()
 }
 const messagingPreview=event=>{
  const {id,name}=event.detail??{}
  if(!messagingSurface()||typeof win?.dshDesktop?.knowledgeFilePreview!=='function'||
     typeof id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id)||
     typeof name!=='string'||!name.trim()||name.length>180||/[\\/\p{Cc}]/u.test(name))return
  const target=scope()
  const fileId='messaging:'+id
  const tabId='knowledge-file:'+fileId
  service.openTab({id:tabId,type:'editor',title:name,path:'messaging/'+id+'/'+name,
   meta:{fileId,sherlockPanel:'right',treeOpen:false}},target)
  service.activateTab?.(tabId,target)
  messagingTabs.set(JSON.stringify([target.sessionId,tabId]),{tabId,target})
  doc.dispatchEvent(new win.CustomEvent('sherlock:knowledge-preview-reopen',{detail:fileId}))
  service.setPanelState?.({open:true},target)
  revealNativeToggle()
  event.preventDefault()
 }
 const closeMessagingPreviews=()=>{
  const tabs=Array.from(messagingTabs.values())
  messagingTabs.clear()
  for(const {tabId,target} of tabs)service.closeTab?.(tabId,target)
 }
 const publishMessagingAiVisibility=()=>{
  const active=node=>node?.kind==='leaf'?node.active===chatId:node?.children?.some(active)===true
  const open=doc.body.dataset.odysseyGlobalRightOpen
  const visible=messagingSurface()&&!doc.hidden&&open==='true'&&active(service.getSnapshot()?.state?.splits)
  if(visible===(doc.body.dataset.eworkMessagingAiVisible==='true'))return
  if(visible)doc.body.dataset.eworkMessagingAiVisible='true'
  else delete doc.body.dataset.eworkMessagingAiVisible
  doc.dispatchEvent(new win.CustomEvent('sherlock:messaging-ai-visibility',{detail:{visible}}))
 }
 const messagingSurfaceChanged=()=>{
  if(!messagingSurface())closeMessagingPreviews()
  publishMessagingAiVisibility()
 }
 const visibilitySubscription=service.subscribeState?.(publishMessagingAiVisibility)
 const openGame=event=>{
  const type=event.type.replace('odyssey:open-','odyssey-')
  if(!service.getTab?.(type))return
  const target=scope()
  doc.dispatchEvent(new win.Event('sherlock:panel-game-opening'))
  service.openTab({type,meta:{sherlockPanel:'right'}},target)
  service.setPanelState?.({open:true},target)
  revealNativeToggle()
  event.preventDefault()
 }
 const openLibrary=()=>service.openTab({type:libraryId,meta:{sherlockPanel:'right'}},scope())
 const cloudTabs=new Map()
 const validCloudName=name=>typeof name==='string'&&name.trim()&&name.length<=180&&!/[\\/\p{Cc}]/u.test(name)&&name.trim()!=='.'&&name.trim()!=='..'
 const updateCloudTabs=event=>{
  for(const [key,{fileId,tabId,target}] of cloudTabs){
   if(event?.type==='sherlock:knowledge-cloud-file-changed'){
    if(event.detail?.id!==fileId)continue
    if(validCloudName(event.detail.name)){
     service.updateTab?.(tabId,{title:event.detail.name,path:'knowledge/'+fileId+'/'+event.detail.name},target)
     doc.dispatchEvent(new win.CustomEvent('sherlock:knowledge-preview-reopen',{detail:fileId}))
     continue
    }
   }
   cloudTabs.delete(key)
   service.closeTab?.(tabId,target)
  }
 }
 const preview=event=>{
  const detail=event.detail
  const cloud=typeof detail?.id==='string'&&/^cloud:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(detail.id)
  if(!cloud&&(!detail||!/^([a-f0-9]{32}|[a-f0-9-]{36})$/.test(detail.id)))return
  const native=typeof doc.defaultView?.dshDesktop?.knowledgeFilePreview==='function'
  const target=scope()
  if(cloud&&(!native||!validCloudName(detail.name)))return
  const tabId='knowledge-file:'+detail.id
  service.openTab({id:tabId,type:native?'editor':'sherlock-knowledge-file',title:detail.name,
   ...(native?{path:'knowledge/'+detail.id+'/'+detail.name}:{}),meta:{fileId:detail.id,sherlockPanel:'right',treeOpen:false}},target)
  if(native){
   service.activateTab?.(tabId,target)
   if(cloud)cloudTabs.set(JSON.stringify([target.sessionId,tabId]),{fileId:detail.id,tabId,target})
   doc.dispatchEvent(new win.CustomEvent('sherlock:knowledge-preview-reopen',{detail:detail.id}))
  }
  service.setPanelState?.({open:true},target)
  revealNativeToggle()
  event.preventDefault()
 }
 const activate=()=>service.activateTab?.('sherlock-research-conversation',scope())
 const activateNewSession=()=>service.activateTab?.('sherlock-research-conversation',scope(),true)
 // A command is an explicit choice too. Synthetic clicks would lose the
 // Files selection the next time the right pane restores its state.
 const commandTab=event=>{
  const tab=event.target
  if(!tab?.matches?.('[data-odyssey-resident-files-tab],[data-odyssey-resident-conversation-tab],[data-odyssey-panel-tab-id="sherlock-knowledge-library"]')||
     !tab.closest('.t8lSSG_panel:not(.t8lSSG_panelHidden)')||!tab.dataset.odysseyPanelTabId)return
  service.activateTab(tab.dataset.odysseyPanelTabId,scope(),true)
 }
 const openSessionChat=({detail})=>{
  const pending=detail?.pending===true&&detail.sessionId===undefined&&scope().sessionId===undefined
  if(!pending&&(typeof detail?.sessionId!=='string'||!detail.sessionId))return
  const target={sessionId:detail.sessionId}
  if(detail.preserveTab){
   service.setPanelState?.({open:true},target)
   return
  }
  const id='sherlock-research-conversation'
  const title=service.getTab?.(id)?.title
  service.openTab({id,type:id,title:typeof title==='function'?title():title??'工作',
   path:'sherlock://research/conversation',meta:{sherlockPanel:'right',sherlockPinned:true,sherlockClosable:false}},target)
  service.activateTab?.(id,target)
  service.setPanelState?.({open:true},target)
 }
 const hideAppChat=({detail})=>{
  // A newly bound app can precede the shell's sidebar snapshot by one
  // render. Never collapse the previous project's panel in its place.
  const sessionId=detail?.sessionId
  if(doc.body.dataset.workspaceSurface!=='app-factory'||!sessionId||sessionId!==doc.body.dataset.appFactoryChatSession)return
  service.setPanelState?.({open:false},{sessionId})
  if(scope().sessionId===sessionId)revealNativeToggle(false)
 }
 const openAppChat=event=>{
  const surface=event.type==='sherlock:messaging-show-chat'?'messaging':
   event.type==='sherlock:app-factory-show-chat'?'app-factory':'image-factory'
  if(doc.body.dataset.workspaceSurface!==surface)return
  const requested=surface==='app-factory'?event.detail?.sessionId:undefined
  if(requested&&requested!==doc.body.dataset.appFactoryChatSession)return
  if(event.detail?.ensureTab){
   const sessionId=requested??scope().sessionId
   openSessionChat({detail:{sessionId,pending:sessionId===undefined}})
  }else{
   service.activateTab?.(chatId,scope())
   service.setPanelState?.({open:true},scope())
  }
  if(surface==='messaging'||(requested&&requested===scope().sessionId))revealNativeToggle()
 }
 doc.addEventListener('sherlock:app-factory-hide-chat',hideAppChat)
 doc.addEventListener('sherlock:app-factory-show-chat',openAppChat)
 doc.addEventListener('sherlock:image-factory-show-chat',openAppChat)
 doc.addEventListener('sherlock:knowledge-session-chat',openSessionChat)
 doc.addEventListener('sherlock:knowledge-preview-file',preview)
 doc.addEventListener('sherlock:knowledge-account-changed',updateCloudTabs)
 doc.addEventListener('sherlock:knowledge-cloud-file-changed',updateCloudTabs)
 doc.addEventListener('odyssey:open-cyclops',openGame)
 doc.addEventListener('odyssey:open-sirens',openGame)
 doc.addEventListener('odyssey:open-ithaca',openGame)
 doc.addEventListener('sherlock:knowledge-library-open-tab',openLibrary)
 doc.addEventListener('sherlock:knowledge-activate-chat',activate)
 doc.addEventListener('sherlock:workspace-new-session',activateNewSession)
 doc.addEventListener('sherlock:command-panel-tab',commandTab)
 doc.addEventListener('sherlock:messaging-show-chat',openAppChat)
 doc.addEventListener('sherlock:messaging-preview-file',messagingPreview)
 doc.addEventListener('sherlock:messaging-context-change',closeMessagingPreviews)
 doc.addEventListener('sherlock:knowledge-account-changed',closeMessagingPreviews)
 doc.addEventListener('sherlock:workspace-surface-change',messagingSurfaceChanged)
 doc.addEventListener('visibilitychange',publishMessagingAiVisibility)
 win?.addEventListener('sherlock:global-right-panel-state',publishMessagingAiVisibility)
 publishMessagingAiVisibility()
 return()=>{
  visibilitySubscription?.()
  updateCloudTabs()
  closeMessagingPreviews()
  delete doc.body.dataset.eworkMessagingAiVisible
  off()
  offFile()
  doc.removeEventListener('sherlock:app-factory-hide-chat',hideAppChat)
  doc.removeEventListener('sherlock:app-factory-show-chat',openAppChat)
  doc.removeEventListener('sherlock:image-factory-show-chat',openAppChat)
  doc.removeEventListener('sherlock:knowledge-session-chat',openSessionChat)
  doc.removeEventListener('sherlock:knowledge-preview-file',preview)
 doc.removeEventListener('sherlock:knowledge-account-changed',updateCloudTabs)
 doc.removeEventListener('sherlock:knowledge-cloud-file-changed',updateCloudTabs)
  doc.removeEventListener('odyssey:open-cyclops',openGame)
  doc.removeEventListener('odyssey:open-sirens',openGame)
  doc.removeEventListener('odyssey:open-ithaca',openGame)
  doc.removeEventListener('sherlock:knowledge-library-open-tab',openLibrary)
  doc.removeEventListener('sherlock:knowledge-activate-chat',activate)
  doc.removeEventListener('sherlock:workspace-new-session',activateNewSession)
  doc.removeEventListener('sherlock:command-panel-tab',commandTab)
  doc.removeEventListener('sherlock:messaging-show-chat',openAppChat)
  doc.removeEventListener('sherlock:messaging-preview-file',messagingPreview)
  doc.removeEventListener('sherlock:messaging-context-change',closeMessagingPreviews)
  doc.removeEventListener('sherlock:knowledge-account-changed',closeMessagingPreviews)
  doc.removeEventListener('sherlock:workspace-surface-change',messagingSurfaceChanged)
  doc.removeEventListener('visibilitychange',publishMessagingAiVisibility)
  win?.removeEventListener('sherlock:global-right-panel-state',publishMessagingAiVisibility)
 }
}

export function installKnowledgeSourceNavigation({ sessions, workspaces, selectView, boards, document: doc = document }) {
 const win = doc.defaultView
 const dispatch = (name, detail) => doc.dispatchEvent(new win.CustomEvent(name, { detail }))
 const usable = (snapshot, id) => {
  const summary = typeof id === 'string' ? snapshot.byId?.[id] : undefined
  return summary && !summary.removed && !summary.parentId && summary.origin !== 'subagent' && !sessions.subagentAddress(id) ? summary : undefined
 }
 const catalog = event => {
  event.preventDefault()
  const snapshot = sessions.list.getSnapshot()
  const workspacesBySession = new Map()
  for (const workspace of workspaces?.list.getSnapshot().items ?? []) {
   for (const id of workspace.sessionIds ?? []) workspacesBySession.set(id, workspace.title || workspace.name)
  }
  const boardAdapter = boards?.()
  const entries = (snapshot.ids ?? Object.keys(snapshot.byId ?? {})).flatMap(id => {
   const summary = usable(snapshot, id)
   if (!summary) return []
   return [{ id, title: summary.title?.trim() || summary.displayTitle?.trim() || '未命名会话',
    updatedAt: Number.isFinite(summary.updatedAt) ? summary.updatedAt : 0, workspace: workspacesBySession.get(id),
    researchBoard: boardAdapter?.isBoardOnly(id) === true }]
  })
  dispatch('sherlock:knowledge-session-catalog', { requestId: event.detail?.requestId, entries })
 }
 const changed = () => dispatch('sherlock:knowledge-sessions-changed')
 const unsubscribeSessions = sessions.list.subscribe?.(changed)
 const unsubscribeWorkspaces = workspaces?.list.subscribe?.(changed)
 const open = event => {
  const { id, requestId, view = 'chat', retained, preserveTab } = event.detail ?? {}
  event.preventDefault()
  const reply = ok => dispatch('sherlock:knowledge-source-result', { requestId, ok })
  if (typeof requestId !== 'string' || !['chat', 'research', 'notes', 'spreadsheet', 'presentation'].includes(view)) return reply(false)
  const activate = () => {
   const summary = usable(sessions.list.getSnapshot(), id)
   if (!summary) return reply(false)
   try {
    // The local catalog can still show a newly saved image copy as blank.
    if (retained === 'imported' && view === 'chat' && summary.blank) sessions.retainNoteSession(id)
    const adapter = view === 'research' ? boards?.() : undefined
    const shared = adapter?.getState?.().boards.find(board => board.localSessionId === id && board.pinned)
    selectView(id, view)
    if (view !== 'chat') dispatch('sherlock:knowledge-session-chat', { sessionId: id, preserveTab: preserveTab === true })
    if (shared) {
     void adapter.openBoard(shared.boardId).then(opened => reply(opened === id), () => reply(false))
     return
    }
    sessions.open(id)
    reply(true)
   } catch { reply(false) }
  }
  const snapshot = sessions.list.getSnapshot()
  const summary = usable(snapshot, id)
  if (retained === true && (!summary || summary.blank)) {
   void sessions.refresh().then(() => reply(false), () => reply(false))
   return
  }
  // Imported documents are saved before registration. Their title and workbook
  // are available even when the conversation catalog has not hydrated yet.
  if (retained === 'imported' && !summary) {
   void sessions.refresh().then(activate, () => reply(false))
   return
  }
  activate()
 }
 doc.addEventListener('sherlock:knowledge-source-open', open)
 doc.addEventListener('sherlock:knowledge-session-catalog-request', catalog)
 return () => {
  unsubscribeSessions?.()
  unsubscribeWorkspaces?.()
  doc.removeEventListener('sherlock:knowledge-source-open', open)
  doc.removeEventListener('sherlock:knowledge-session-catalog-request', catalog)
 }
}

const knowledgePatch = '/* ework:knowledge-conversation:restore */'
const knowledgePatchEnd = '/* ework:knowledge-conversation:end */'

export function stripKnowledgeConversation(source) {
 const tag=source.indexOf(knowledgePatch)
 if(tag<0)return source
 const start=source.slice(tag-4,tag)==='\n// '?tag-4:tag
 const end=source.indexOf(knowledgePatchEnd,tag)
 if(end<0)throw Error('Knowledge conversation restore record missing')
 const changes=JSON.parse(source.slice(tag+knowledgePatch.length,end))
 source=source.slice(0,start)+source.slice(end+knowledgePatchEnd.length)
 for(const [before,after] of changes.reverse()){
  const boundary=source.indexOf('/* browser-app-native:v1 */')
  const body=boundary<0?source:source.slice(0,boundary)
  if(body.split(after).length!==2)throw Error('Knowledge conversation restore anchor drift: '+before.slice(0,75))
  source=body.replace(after,()=>before)+(boundary<0?'':source.slice(boundary))
 }
 return source
}

export function patchKnowledgeConversation(input) {
 if(input.includes(knowledgePatch))return input
 const changes=[]
 const marker='/* ework:knowledge-composer:v1 */'
 const replace=(source,anchor,next)=>{
  const boundary=source.indexOf('/* browser-app-native:v1 */'),body=boundary<0?source:source.slice(0,boundary)
  if(body.split(anchor).length!==2)throw Error('Knowledge composer anchor drift: '+anchor.slice(0,100))
  changes.push([anchor,next])
  return body.replace(anchor,()=>next)+(boundary<0?'':source.slice(boundary))
 }
 if(!input.includes('"data-odyssey-command-launcher": true')){
  const launcher='"aria-label": label,\n\t\t\t\t"aria-haspopup": "listbox",'
  input=replace(input,launcher,launcher+'\n                "data-odyssey-command-launcher": true,')
 }
 const rendererMarker='/* ework:knowledge-message-projection */'
 if(!input.includes(rendererMarker)){
  const anchor='const componentProjection=projectConversationComponentUserText(text,openFile);'
  input=replace(input,anchor,rendererMarker+'\n'+
   'const knowledgeParts=('+knowledgeMessageParts.toString()+')(text);\n'+
   'if(knowledgeParts)return react_jsx_runtime.jsx(react.Fragment,{children:knowledgeParts.map((part,index)=>part.label?'+
   'react_jsx_runtime.jsx("span",{className:MessageItem_module_css_default.refChip,"data-ref-chip":"knowledge-reference",'+
   'title:part.label,children:part.label},index):react_jsx_runtime.jsx(react.Fragment,{children:projectUserText(part.text,openFile)},index))});\n'+anchor)
 }
 const sourceResolver='const known=mentions?.resolve(value);if(known)return known;'
 input=replace(input,sourceResolver,'const citation=('+sharedKnowledgeCitation.toString()+')(value);if(citation)return citation;\n              '+sourceResolver)
 const queryRailText='const text = parseResearchPrompt(content.text).text.replace(/\\s+/g, " ").trim();'
 const projectQueryText='('+knowledgeMessagePreview.toString()+')(parseResearchPrompt(content.text).text, '+knowledgeMessageParts.toString()+')'
 input=replace(input,queryRailText,'const text = '+projectQueryText+'.replace(/\\s+/g, " ").trim();')
 const componentFlow='const conversationComponentFlow=react.useMemo(()=>conversationComponentRenderFlow(renderFlow,nodeStore,sessionId,conversationNodeTurn),[renderFlow,nodeStore,sessionId,conversationComponentChat]);'
 input=replace(input,componentFlow,componentFlow+'\nconst knowledgeReceipts=react.useMemo(()=>('+knowledgeFilterReceiptAnchors.toString()+')(conversationComponentFlow,nodeStore,conversationNodeTurn),[conversationComponentFlow,nodeStore,conversationComponentChat]);')
 const executionGroup='const ExecutionStatusGroup ='
 input=replace(input,executionGroup,KnowledgeFilterReceipt.toString()+'\n'+executionGroup)
 const receiptTail='const renderedWorkbenchEntry=renderWorkbenchEntry(),receiptPlans=workbenchReceiptAnchors.get(entry.key);return receiptPlans?.length ? [renderedWorkbenchEntry,react_jsx_runtime.jsx(ResearchWorkbenchProgress,{sessionId,plans:receiptPlans,footer:true},sessionId+":workbench:"+entry.key)] : [renderedWorkbenchEntry];'
 input=replace(input,receiptTail,receiptTail.replace('return receiptPlans', 'const workbenchReceipts=receiptPlans')+
  'const receipt=knowledgeReceipts.get(entry.key);if(receipt)workbenchReceipts.push(react_jsx_runtime.jsx(KnowledgeFilterReceipt,{receipt},"knowledge:"+entry.key+":"+receipt.revision));return workbenchReceipts;')
 const sourceNavigation='/* ework:knowledge-source-navigation */'
 if(!input.includes(sourceNavigation)){
  const anchor='\n\t\t\tconst composerBlocks = new ComposerBlockRegistry();'
  input=replace(input,anchor,anchor+'\n '+sourceNavigation+
   '\n ctx.effect(()=>('+installKnowledgeSourceNavigation.toString()+`)({
    sessions, workspaces, boards: () => sherlockBoardsAdapter,
    selectView(sessionId, view) {
     // Reuse the store held by the session slots, including when already open.
     const {actions} = slots.resolveStore(chatStore, sessionId);
     explicitHomeViewSessions.delete(sessionId);
     explicitResearchViewSessions.add(sessionId);
     if (view !== 'research') clearInitialResearchSession(sessionId);
     actions.setView(view);
    }
   }), "Knowledge Base source conversation");`)
 }
 if(!input.includes(marker)){
  const registration='\n\t\t\tconst composerBlocks = new ComposerBlockRegistry();'
  input=replace(input,registration,registration+`
 ${marker}
 ctx.inject(['commandUi','inputTriggers'],scope=>{
  const references=(${installKnowledgeReferences.toString()})({sessions,chatFileReference,getInput:id=>eworkActiveInput(id,inputHub.shell(id)),getPending:()=>window[Symbol.for('sherlock:pending-conversation')],getRightDraft:id=>{
   const resident=typeof eworkResidentChats!=='undefined'&&eworkResidentChats?.read('knowledge',id);
   if(resident&&!resident.id)return resident.pending;
   const draft=eworkRightProjects?.getSnapshot();return draft?.sessionId===id?draft?.pending:undefined;
  }});
  scope.effect(()=>references.dispose,'Knowledge Base file references');
  scope.effect(()=>scope.get('commandUi').register(references.command),'Knowledge Base slash command');
  scope.effect(()=>scope.get('inputTriggers').registerSource((${knowledgeReferenceCodec.toString()})()),'Knowledge Base reference codec');
 });
 ctx.inject(['betterSidebar'],scope=>scope.effect(()=>(${installFactorySidebarTabs.toString()})({service:scope.get('betterSidebar'),React:react}),'Published app sidebar tabs'));
 ctx.inject(['betterSidebar'],scope=>scope.effect(()=>(${installKnowledgeSidebar.toString()})({service:scope.get('betterSidebar')}),'Knowledge Base sidebar tabs'));`)
 }
 // Store the undo data in one line comment. The anchor strings may contain block comments.
 return changes.length?input+'\n// '+knowledgePatch+JSON.stringify(changes)+knowledgePatchEnd:input
}
