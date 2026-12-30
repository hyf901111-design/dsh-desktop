// Older clients saved tables and narrated charts without their view.
// Reattach only inert settings and only if the result matches the receipt
// byte for byte. User edits, changed source data and newer views win.
export function uncomposedWorkbenchTable(node){
 if(!node?.workbenchId||!node.generationTaskId||node.generationStatus!=='completed'||
    node.kind!=='generated-container'||node.containerSpec?.type!=='html')return
 const html=node.containerSpec.html
 if(typeof html!=='string'||html.length>1000000)return
 const encoded=html.match(/<script id="sherlock-template-data" type="application\/json">([^<]+)<\/script>/u)?.[1]
 if(!encoded||encoded.length>256000)return
 try{
  const model=JSON.parse(encoded)
  if(model?.reading===undefined&&(model?.data?.type==='table'||model?.data?.type==='market'&&model.data.variant==='table'||
     model?.data?.type==='chart'&&typeof model.data.body==='string'&&model.data.body.trim()))return {model,encoded}
 }catch{}
}

export async function restoredWorkbenchTable(node,receipt,subtle){
 if(!subtle||node?.workbenchId!==receipt?.id)return
 const {id,generationTaskId,containerSpec}=node
 const saved=receipt.readings.find(r=>r.nodeId===id&&r.taskId===generationTaskId)
 if(!saved?.reading||containerSpec?.title!==saved.title||node.title!==saved.title)return
 const found=uncomposedWorkbenchTable(node)
 if(!found)return
 const encoded=JSON.stringify({...found.model,reading:saved.reading}).replace(/</gu,'\\u003c').replace(/\u2028/gu,'\\u2028').replace(/\u2029/gu,'\\u2029')
 const html=containerSpec.html.replace(found.encoded,()=>encoded)
 const bytes=await subtle.digest('SHA-256',new TextEncoder().encode(html))
 const digest=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
 if(digest===saved.sha256||digest===saved.legacySha256)return {...containerSpec,html}
}

export function createBoardTabsWorkspace(adapter) {
 const read=adapter.read,grid=adapter.grid,retained=new Map()
 const removedPanels=new Map(),removedReceipts=new Map(),removalsKey='ework.research.workbench.removed.v1:'+adapter.sessionId
 const cutoff=()=>Date.now()-30*24*60*60*1000
 if(!adapter.shared){
  try{
   for(const [id,planId,at] of JSON.parse(adapter.storage?.getItem(removalsKey)||'[]')){
    if(typeof id==='string'&&typeof planId==='string'&&Number.isFinite(at)&&at>cutoff())removedPanels.set(id,{planId,at})
   }
  }catch{}
 }
 // An intentional clear persists [] or a removal marker. A blank active
 // tab is not evidence of a missing canvas. Check again at button press.
 let checkedHistory=false,prior=null,restoreError=false
 const empty=()=>!adapter.shared&&!read().artifacts.length&&!read().files.length&&!retained.size&&!removedPanels.size&&!grid.planningNodes?.().length
 const privateCanvas=()=>!adapter.shared&&adapter.canWrite()&&typeof window!=='undefined'&&!!window.dshDesktop?.researchCanvasStorage
 const repairReadings=async plan=>{
  if(!privateCanvas()||!plan.readings.length)return
  const patches=new Map()
  for(const node of read().artifacts){
   const spec=await restoredWorkbenchTable(node,plan,window.crypto?.subtle)
   if(spec)patches.set(node.id,{node,spec})
  }
  if(!patches.size||!privateCanvas())return
  // Re-read after digesting. Do not revert a resize, rename or new data
  // received while the private workspace was being checked.
  let changed=false
  const artifacts=read().artifacts.map(node=>{
   const p=patches.get(node.id),old=p?.node
   if(!old||node.workbenchId!==old.workbenchId||node.generationTaskId!==old.generationTaskId||
      node.generationStatus!==old.generationStatus||node.title!==old.title||node.containerSpec!==old.containerSpec)return node
   changed=true
   return {...node,containerSpec:p.spec}
  })
  if(changed)adapter.publish({artifacts},true)
 }
 const missingArchive=()=>{
  if(!empty()||!privateCanvas()||!adapter.storage)return false
  try{
   return ['sherlock.research.canvas.artifacts.v1:','sherlock.research.canvas.files.v1:',
    'sherlock.research.session-engaged.v1:','ework.research.workbench.removed.v1:'].every(prefix=>
     adapter.storage.getItem(prefix+adapter.sessionId)===null)
  }catch{return false}
 }
 let duplicateNotice=null,duplicateToken=0,widthPreview=null,previewSource=null,previewSnapshot=null
 return {
  checkMissingWorkbench(){
   if(checkedHistory||!privateCanvas())return false
   if(read().artifacts.some(uncomposedWorkbenchTable))return 'readings'
   // Don't turn a normal empty board into a repeating synchronous disk read.
   if(missingArchive())return true
   checkedHistory=true
   return false
  },
  offerMissingWorkbench(plan){
   if(checkedHistory)return
   checkedHistory=true
   if(Array.isArray(plan?.readings)){void repairReadings(plan).catch(()=>{});return}
   if(!plan?.ready||!plan.panels?.length||!missingArchive())return
   prior=plan
   adapter.publish({})
  },
  missingWorkbench(){
   return prior&&empty()?{count:prior.panels.length,error:restoreError}:null
  },
  restoreMissingWorkbench(){
   if(!prior||!missingArchive())return false
   try{
    if(this.applyWorkbench(prior)){prior=null;return true}
   }catch{}
   restoreError=true
   adapter.publish({})
   return false
  },
  dismissMissingWorkbench(){prior=null;adapter.publish({})},
  recordRemovedWorkbenchPanel(node){
   if(adapter.shared||!node.workbenchId)return false
   removedPanels.set(node.id,{planId:node.workbenchId,at:Date.now()})
   if(removedPanels.size>1000){
    const oldest=removedPanels.keys().next().value
    removedPanels.delete(oldest);removedReceipts.delete(oldest)
   }
   try{adapter.storage?.setItem(removalsKey,JSON.stringify([...removedPanels].map(([id,{planId,at}])=>[id,planId,at])))}catch{}
   return true
  },
  isWorkbenchPanelRemoved(planId,nodeId){
   const removed=removedPanels.get(nodeId)
   return removed?.planId===planId&&removed.at>cutoff()&&!read().artifacts.some(node=>node.id===nodeId)
  },
  rememberRemovedWorkbenchPanel(plan,panel){
   if(panel.taskId||panel.error)removedReceipts.set(panel.nodeId,{id:plan.id,createdAt:plan.createdAt,panels:[panel]})
  },
  restoreRemovedWorkbenchPanels(workspace){
   for(const node of read().artifacts){
    const plan=removedReceipts.get(node.id)
    if(plan?.id===node.workbenchId&&workspace.applyWorkbench(plan))removedReceipts.delete(node.id)
   }
  },
  captureBoardTabTarget(){grid.sync(read());return {navId:boardTabsNode(read())?.id??null,tabId:grid.active()}},
  withBoardTabTarget(target,run){const nav=boardTabsNode(read());if(target?.navId&&(!nav||nav.id!==target.navId||!nav.containerSpec.tabs.some(t=>t.id===target.tabId)))throw Error('目标页签已删除，请重新放置生成结果。');return grid.withTarget(target,run)},
  canApplyBoardTabTarget(target){const nav=boardTabsNode(read());return !target?.navId||Boolean(nav&&nav.id===target.navId&&nav.containerSpec.tabs.some(t=>t.id===target.tabId))},
  retainBoardTabPlan(plan){const fingerprint=JSON.stringify(plan);if(retained.get(plan.id)?.fingerprint===fingerprint)return;retained.set(plan.id,{plan,fingerprint});adapter.publish({})},
  retainedBoardTabPlanCount(){return retained.size},
  placeRetainedBoardTabPlans(){if(!adapter.canWrite())return false;const target=this.captureBoardTabTarget();let changed=false;for(const [id,{plan}] of [...retained])if(grid.withTarget(target,()=>this.applyWorkbench(plan))){retained.delete(id);changed=true}if(changed)adapter.publish({});return changed},
  getActiveBoardTab(){grid.sync(read());return grid.active()},
  isBoardPlanningVisible:id=>grid.isPlanningVisible(id),
  getBoardTabsDuplicateNotice:()=>duplicateNotice,
  dismissBoardTabsDuplicateNotice(token){if(duplicateNotice?.token===token)duplicateNotice=null},
  getVisibleBoardSnapshot(){const snapshot=read();grid.sync(snapshot);return boardTabsVisible(snapshot,grid.active())},
  getBoardTabsRenderSnapshot(){
   const snapshot=read()
   if(!widthPreview||boardTabsNode(snapshot)?.id!==widthPreview.id)return snapshot
   if(previewSource!==snapshot){previewSnapshot=grid.previewWidth(snapshot,widthPreview.width);previewSource=snapshot}
   return previewSnapshot
  },
  previewBoardTabsWidth(id,width){
   const nav=boardTabsNode(read())
   if(!adapter.canWrite()||nav?.id!==id||nav.containerSpec.orientation!=='vertical'||widthPreview?.id===id&&widthPreview.width===width)return
   widthPreview={id,width};previewSource=null;adapter.notify()
  },
  finishBoardTabsWidth(id,width){
   const hadPreview=widthPreview?.id===id
   if(hadPreview){widthPreview=null;previewSource=null;previewSnapshot=null}
   const nav=boardTabsNode(read())
   const saved=width!==undefined&&nav?.id===id&&nav.containerSpec.orientation==='vertical'&&this.setBoardTabsPresentation('vertical',width)
   if(hadPreview&&!saved)adapter.notify()
  },
  isBoardNodeVisible(id){const s=this.getVisibleBoardSnapshot();return [...s.files,...s.artifacts].some(n=>n.id===id)},
  selectBoardTab(id){const snapshot=read(),viewport=grid.switch(id,snapshot);if(!viewport)return false;adapter.publish({viewport,selection:{selectedNodeIds:[],orderedFileIds:[]}});return true},
  createBoardTabs(){
   if(!adapter.canWrite())return null
   const snapshot=read(),old=boardTabsNode(snapshot);if(old){duplicateNotice={token:++duplicateToken,message:'每个看板只能添加一个页签组件'};adapter.publish({});return old}
   const id=adapter.createId(),spec=boardTabsInitial([...snapshot.files,...snapshot.artifacts].map(n=>n.id),adapter.createId)
   const node=adapter.canonical({id,messageId:id,kind:'generated-container',title:'页签',excerpt:'页签',containerPrompt:'看板页签导航',containerSpec:spec,generationStatus:'completed',generationLastSeq:0,refreshMinutes:0,sizeMode:'manual',x:500,y:29,width:976,height:34})
   if(!node)return null
   const artifacts=adapter.bound([...snapshot.artifacts,node]);if(artifacts.length!==snapshot.artifacts.length+1)return null
   if(!adapter.transact({artifacts,selection:{selectedNodeIds:[],orderedFileIds:[]}}))return null
   return boardTabsNode(read())
  },
  setBoardTabsPresentation(orientation,verticalWidth){
   if(!adapter.canWrite())return false
   const snapshot=read(),nav=boardTabsNode(snapshot),current=nav?.containerSpec
   if(!current)return false
   const spec=boardTabsSpec({...current,orientation,...(verticalWidth===undefined?{}:{verticalWidth}),revision:current.revision+1})
   if(!spec||spec.orientation===(current.orientation??'horizontal')&&spec.verticalWidth===current.verticalWidth)return false
   if(grid.saveSharedPresentation(nav.id,spec)) {
    adapter.publish({artifacts:snapshot.artifacts.map(node=>node.id===nav.id?{...node,containerSpec:{...spec,revision:current.revision}}:node)})
    return true
   }
   return adapter.transact({artifacts:snapshot.artifacts.map(node=>node.id===nav.id?{...node,containerSpec:spec}:node)})
  },
  saveBoardTabs(revision,draft){
   if(!adapter.canWrite())return false
   const snapshot=read(),nav=boardTabsNode(snapshot),saved=nav&&boardTabsSave(nav.containerSpec,revision,draft);if(!saved)return false
   const removed=new Set(saved.removedIds),clean=adapter.remove(snapshot.files,snapshot.artifacts,saved.removedIds),active=grid.active(),prior=nav.containerSpec.tabs.findIndex(t=>t.id===active)
   const surviving=new Set(saved.spec.tabs.map(t=>t.id)),next=surviving.has(active)?active:nav.containerSpec.tabs.slice(prior+1).find(t=>surviving.has(t.id))?.id??nav.containerSpec.tabs.slice(0,prior).reverse().find(t=>surviving.has(t.id))?.id??saved.spec.tabs[0].id
   return adapter.transact({...clean,artifacts:clean.artifacts.map(n=>n.id===nav.id?{...n,containerSpec:saved.spec}:n),selection:{selectedNodeIds:snapshot.selection.selectedNodeIds.filter(id=>!removed.has(id)),orderedFileIds:snapshot.selection.orderedFileIds.filter(id=>!removed.has(id))}},()=>next!==active?{viewport:grid.switch(next,snapshot)}:{})
  },
  moveToBoardTab(ids,target){
   if(!adapter.canWrite())return false
   const snapshot=read(),nav=boardTabsNode(snapshot),current=grid.active(),members=nav?.containerSpec.tabs.find(t=>t.id===current)?.nodeIds
   if(!members||target===current||ids.some(id=>!members.includes(id)))return false
   const spec=boardTabsMove(nav.containerSpec,ids,target);if(!spec)return false
   const width=snapshot.canvasSize.availableWidth||snapshot.canvasSize.width
   if([...snapshot.files,...snapshot.artifacts].some(n=>ids.includes(n.id)&&n.width>width-24))return false
   // Moving changes ownership and layout; navigating to that page is explicit.
   const moved=adapter.transact({artifacts:snapshot.artifacts.map(n=>n.id===nav.id?{...n,containerSpec:spec}:n),selection:{selectedNodeIds:snapshot.selection.selectedNodeIds.filter(id=>!ids.includes(id)),orderedFileIds:snapshot.selection.orderedFileIds.filter(id=>!ids.includes(id))}},()=>{if(!grid.move(ids,target,snapshot))throw Error('目标页签已不可用')})
   if(moved)this.protectWorkbenchLayout?.()
   return moved
  },
  removeBoardTabs(){const snapshot=read(),nav=boardTabsNode(snapshot);if(!nav||!adapter.canWrite())return false;return adapter.transact({artifacts:snapshot.artifacts.filter(n=>n.id!==nav.id),selection:{selectedNodeIds:[],orderedFileIds:[]}},()=>grid.flatten(snapshot))}
 }
}

export function workbenchPlanWithoutRemovedPanels(plan,workspace) {
 const targetIndexes=new Map()
 const panels=plan.panels.filter((panel,index)=>{
  if(workspace.isWorkbenchPanelRemoved(plan.id,panel.nodeId)){
   workspace.rememberRemovedWorkbenchPanel(plan,panel)
   return false
  }
  targetIndexes.set(index,targetIndexes.size)
  return true
 })
 if(panels.length===plan.panels.length)return plan
 const tabs=plan.tabs?.map(tab=>({...tab,panelIndexes:tab.panelIndexes.flatMap(index=>targetIndexes.has(index)?[targetIndexes.get(index)]:[])}))
 return {...plan,panels,...(tabs?{tabs}:{})}
}

// History records the user's mutation. Keep later generation progress and
// panels created since that mutation while applying its inverse.
export function restoreWorkbenchHistory(current,target,previous){
 const liveById=new Map(current.map(node=>[node.id,node]))
 const previousById=new Map(previous.map(node=>[node.id,node]))
 const targetIds=new Set(target.map(node=>node.id))
 const fields=['title','manualGeneratedTitle','x','y','width','height','sizeMode','workbenchPositionEdited','preserveGenerationSize','stackOrder','containerSpec','excerpt','refreshMinutes','config']
 const same=(a,b)=>a===b||Boolean(a&&b&&typeof a==='object'&&typeof b==='object'&&JSON.stringify(a)===JSON.stringify(b))
 const restored=target.flatMap(node=>{
  if(!node.workbenchId)return [node]
  const live=liveById.get(node.id),old=previousById.get(node.id)
  if(!live)return old?[]:[node]
  if(!old)return [live]
  const merged={...live}
  for(const field of fields){
   if(same(node[field],old[field])||!same(live[field],old[field]))continue
   if(field in node)merged[field]=node[field]
   else delete merged[field]
  }
  return [merged]
 })
 return [...restored,...current.filter(node=>node.workbenchId&&!targetIds.has(node.id)&&!previousById.has(node.id))]
}
