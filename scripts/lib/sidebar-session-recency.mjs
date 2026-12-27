export function sidebarUsageSnapshot(key = 'sherlock.sidebar.activity.v2') {
  try { return localStorage.getItem(key) || '{}' } catch { return '{}' }
}
export function sidebarUsageTimes(key) {
  try {
    const saved=JSON.parse(sidebarUsageSnapshot(key))
    return Object.fromEntries(Object.entries(saved).filter(([key,time])=>key.length<512&&typeof time==='number'&&Number.isFinite(time)&&time>0))
  }catch{return {}}
}
export function sidebarContentTimes() {
  return sidebarUsageTimes('sherlock.sidebar.content-activity.v1')
}
export function recordSidebarSessionUse(id, content = true) {
  if(!id||typeof document==='undefined')return
  const times=sidebarUsageTimes()
  times[id]=Object.values(times).reduce((time,value)=>Math.max(time,value),Date.now())+1
  try{localStorage.setItem('sherlock.sidebar.activity.v2',JSON.stringify(times))}catch{/* Editing stays usable when persistence is unavailable. */}
  if(content){
    const key='sherlock.sidebar.content-activity.v1', edits=sidebarUsageTimes(key)
    edits[id]=times[id]
    try{localStorage.setItem(key,JSON.stringify(edits))}catch{}
  }
  document.dispatchEvent(new Event('sherlock-sidebar-recency'))
}
export function recordSidebarDirectoryUse(id) {
  recordSidebarSessionUse(id, false)
}
// The macOS menu can remember a successful visit. Its history must not
// trigger a sidebar activity event or overwrite a board's edit time.
export function menuBarRecency(openedId) {
  const key='sherlock.menu-bar.visits.v1'
  const entries=times=>Object.entries(times).filter(([id,time])=>id&&id.length<=128&&Number.isSafeInteger(time))
  const visits=new Map(entries(sidebarUsageTimes(key)))
  const recent=new Map(entries(sidebarUsageTimes()))
  const latest=items=>[...items].sort((a,b)=>b[1]-a[1]).slice(0,60)
  for(const [id,time] of visits)recent.set(id,Math.max(recent.get(id)??0,time))
  if(typeof openedId==='string'&&openedId&&openedId.length<=128){
    let next=Date.now()
    for(const time of recent.values())if(time>=next&&time<Number.MAX_SAFE_INTEGER)next=time+1
    visits.set(openedId,next)
    recent.set(openedId,next)
    try{localStorage.setItem(key,JSON.stringify(Object.fromEntries(latest(visits))))}catch{}
  }
  return latest(recent)
}
export function subscribeSidebarUsage(listener) {
  document.addEventListener('sherlock-sidebar-recency',listener)
  return ()=>document.removeEventListener('sherlock-sidebar-recency',listener)
}

function canvasContentChanged(before, after) {
  // Pointer focus can raise stackOrder. A new reference alone can also be a grid projection.
  const changed = (previous, next) => previous !== next && (
    previous.length !== next.length || previous.some((oldNode, index) => {
      const node = next[index]
      if (oldNode === node) return false
      if (oldNode.id !== node.id) return true
      const fields = new Set([...Object.keys(oldNode), ...Object.keys(node)])
      fields.delete('stackOrder')
      for (const key of fields) {
        if (oldNode[key] === node[key]) continue
        if (!oldNode[key] || !node[key] || typeof oldNode[key] !== 'object' || typeof node[key] !== 'object' ||
            JSON.stringify(oldNode[key]) !== JSON.stringify(node[key])) return true
      }
      return false
    })
  )
  return changed(before.files, after.files) || changed(before.artifacts, after.artifacts)
}

export function flushSpreadsheetBeforeSessionChange(doc, destination) {
  const current = doc.body.dataset.eworkSpreadsheetSession
  if (current && current !== destination) return doc.defaultView?.dshDesktop?.spreadsheetFlush?.(current)
}

const authoredCommitHeader='const commitUpdate = (patch, persist = true, authored = true) => {'
// The grid, shared knowledge and home studies wrap this function at different
// stages of installation. Accept a clean vendor file and an already patched one.
export function canvasCommitHeader(source) {
  return source.includes(authoredCommitHeader)?authoredCommitHeader:'const commitUpdate = (patch, persist = true) => {'
}

/** Count successful content transactions and completed gestures. Mere persistence also saves viewport and responsive layout. */
export function patchCanvasSessionActivity(source) {
  const start=source.indexOf('function createResearchWorkspaceSession('),end=source.indexOf('class ResearchWorkspaceRegistry',start)
  if(start<0||end<0)throw Error('无法定位画板编辑模块。')
  const prefix=source.slice(0,start),suffix=source.slice(end);source=source.slice(start,end)
  const marker='/* ework:canvas-session-activity:v4 */'
  if(source.includes(marker))return prefix+source+suffix
  const replace=(before,after)=>{
    if(source.split(before).length!==2)throw Error('Canvas edit commit anchor drifted: '+before.slice(0,90))
    source=source.replace(before,after)
  }
  const header=canvasCommitHeader(source)
  if(header!==authoredCommitHeader)replace(header,authoredCommitHeader)
  const authoredHistory='recordHistory(before,true,result && authored)'
  const v3='/* ework:canvas-session-activity:v3 */'
  if(source.includes(v3)){
    replace(v3,marker)
    replace('recordHistory(before,true,result)',authoredHistory)
    return prefix+source+suffix
  }
  const oldRecorder='const recordCanvasActivity=before=>{if(before && canvasContentChanged(before,snapshot))recordSidebarSessionUse(sessionId)};'
  const recorder=`const recordCanvasActivity=before=>{
  const editedPrompt=typeof takeSavedSmartCreatePrompts==="function"&&takeSavedSmartCreatePrompts();
  if(editedPrompt||before&&canvasContentChanged(before,snapshot))recordSidebarSessionUse(sessionId);
};`
  const oldMarker='/* ework:canvas-session-activity:v2 */'
  if(source.includes(oldMarker)){
    replace(oldMarker,marker)
    replace('recordHistory(before,true,result)',authoredHistory)
    replace(oldRecorder,recorder)
    return prefix+source+suffix
  }
  const persist='const persistSnapshot = () => {'
  const previous=source.indexOf('/* ework:canvas-session-activity:v1 */')
  if(previous!==-1){
    const saved=source.indexOf(persist,previous)
    if(saved===-1)throw Error('无法定位旧画板编辑排序时钟。')
    source=source.slice(0,previous)+source.slice(saved)
    source=source.replaceAll('/* ework:canvas-hydration-baseline:v1 */ eworkLastCanvasContent=JSON.stringify([snapshot.files,snapshot.artifacts]);','')
    replace('if (sherlockShared(sessionId)) {if(collaborationWritable)recordCanvasActivity();return collaborationWritable;}','if (sherlockShared(sessionId)) return collaborationWritable;')
    replace('if(filesDurable && artifactsDurable)recordCanvasActivity();','')
  }
  const helpers=[sidebarUsageSnapshot,sidebarUsageTimes,recordSidebarSessionUse,canvasContentChanged].map(fn=>fn.toString()).join('\n')
  replace(persist,`${marker}\n${helpers}
${recorder}
${persist}`)
  const recordHistory='const recordHistory = (before, clearRedo = true) => {'
  replace(recordHistory,'const recordHistory = (before, clearRedo = true, authored = true) => {\n                if(authored)recordCanvasActivity(before);')
  replace('pendingHistoryTransaction = null;\n\t\t\t\treturn recordHistory(before);','pendingHistoryTransaction = null;\n\t\t\t\treturn recordHistory(before,true,false);')
  const commit='const result = update(patch, persist);\n\t\t\t\trecordHistory(before);'
  replace(commit,commit.replace('recordHistory(before)',authoredHistory))
  const restore=/publish\(\{ \.\.\.snapshot, files: entry\.files, artifacts: artifacts2,[^\n]+?, true, true\);/
  const restores=[...source.matchAll(new RegExp(restore,'g'))]
  if(restores.length!==1)throw Error('无法定位画板撤销的持久化确认。')
  replace(restores[0][0],'const beforeRestore=snapshot;const restored='+restores[0][0]+' if(restored)recordCanvasActivity(beforeRestore);')
  return prefix+source+suffix
}
export function patchSidebarSessionExperience(source) {
  const openRow = 'open: (sessionId) => {\n\t\t\t\t\tctx.sessions.open(sessionId);'
  const historyEvent = 'document.dispatchEvent(new CustomEvent("sherlock:history-session-selected", { detail: { sessionId } }));'
  if (!source.includes(historyEvent) && source.includes(openRow)) source = source.replace(openRow, openRow + '\n' + historyEvent)
  const historyOpen = openRow + '\n' + historyEvent + '\n\t\t\t\t},'
  if (source.includes(historyOpen)) {
    const browserInjected = 'const browserInjected = () => ({'
    if (source.split(historyOpen).length !== 2 || source.split(browserInjected).length !== 2)
      throw Error('Workspace history navigation anchor drifted')
    source = source.replace(historyOpen, 'open: openWorkspaceHistory,').replace(browserInjected, `${flushSpreadsheetBeforeSessionChange.toString()}
let workspaceHistoryRequest = 0;
const openWorkspaceHistory = sessionId => {
  const request = ++workspaceHistoryRequest;
  const open = () => {
    ctx.sessions.open(sessionId);
    ${historyEvent}
  };
  const save = flushSpreadsheetBeforeSessionChange(document, sessionId);
  if (!save) return open();
  const selection = () => ctx.sessions.selectionIntent?.() ?? ctx.sessions.list.getSnapshot().current;
  const selected = selection();
  void save.then(() => { if (request === workspaceHistoryRequest && selected === selection()) open(); }).catch(() => {});
};
${browserInjected}`)
  }
  // Upgrade already patched vendor bundles too. Announce the verified row before native selection renders.
  const workspaceCommit = 'const openWorkspaceHistory = sessionId => {\n  const request = ++workspaceHistoryRequest;\n  const open = () => {\n    '
  const willSelect = 'document.dispatchEvent(new CustomEvent("sherlock:history-session-will-select", {detail: {sessionId}}));'
  if (source.includes(workspaceCommit + 'ctx.sessions.open(sessionId);'))
    source = source.replace(workspaceCommit, workspaceCommit + willSelect + '\n    ')
  const marker='/* ework:sidebar-session-experience:v2 */'
  // Upgrade the previous click-based clock without disturbing saved manual order.
  if(source.includes(marker))return source
    .replace("'sherlock.sidebar.used.v1'", "'sherlock.sidebar.activity.v2'")
    .replace("  if(!id||document.documentElement.dataset.eworkLastSidebarSession===id)return\n  document.documentElement.dataset.eworkLastSidebarSession=id", "  if(!id)return")
    .replace(' (0,react.useEffect)(()=>{recordSidebarSessionUse(list.current)},[list.current]);\n','')
  const oldAreaGuard='if(!sidebarActiveId||sidebarHidden.has(sidebarActiveId)||workspacePhase!=="ready"||revealedSidebarArea.current===sidebarActiveId)return;\n revealedSidebarArea.current=sidebarActiveId;'
  const areaGuard='if(!sidebarActiveId||workspacePhase!=="ready")return;\n const key=sidebarActiveId+":"+(sidebarHidden.has(sidebarActiveId)?"board":"workspace");\n if(revealedSidebarArea.current===key)return;revealedSidebarArea.current=key;\n if(sidebarHidden.has(sidebarActiveId))return;'
  if(source.includes('/* ework:sidebar-session-experience:v1 */')){
    if(source.split(oldAreaGuard).length!==2)throw Error('Sidebar area reveal upgrade anchor drifted')
    return source.replace('/* ework:sidebar-session-experience:v1 */',marker).replace(oldAreaGuard,areaGuard)
  }
  if(source.includes(marker))return source
  const once=(before,after,count=1)=>{
    if(source.split(before).length!==count+1)throw Error('Sidebar session experience anchor drifted: '+before.slice(0,90))
    source=source.replaceAll(before,after)
  }
  const helpers=[sidebarUsageSnapshot,sidebarUsageTimes,recordSidebarSessionUse,subscribeSidebarUsage].map(f=>f.toString()).join('\n')
  once('function createWorkspaceViewStore() {',`${marker}\n${helpers}\nfunction useSidebarRecencyList(list) {
 const usage=(0,react.useSyncExternalStore)(subscribeSidebarUsage,sidebarUsageSnapshot);
 return (0,react.useMemo)(()=>{const times=sidebarUsageTimes();return {...list,byId:Object.fromEntries(Object.entries(list.byId).map(([id,s])=>[id,{...s,updatedAt:Math.max(s.updatedAt||s.createdAt||0,times[id]||0)}]))}},[list,usage]);
}\nfunction createWorkspaceViewStore() {`)
  const listAnchor='const list = useBoardWorkspaceList(useSessions((s) => s));'
  if(!source.includes(listAnchor))throw Error('Sidebar session list projection missing')
  source=source.replaceAll(listAnchor,'const list = useBoardWorkspaceList(useSidebarRecencyList(useSessions((s) => s)));')
  once('const previousOrderBy = (0, react.useRef)(orderBy);','const previousOrderBy = (0, react.useRef)(orderBy); const sidebarOrderInitialized=(0,react.useRef)(false);',2)
  once('const switchedToUpdated = previousOrderBy.current !== "updated" && orderBy === "updated";','const switchedToUpdated = !sidebarOrderInitialized.current || previousOrderBy.current !== "updated" && orderBy === "updated"; sidebarOrderInitialized.current=true;',2)
  once('sortByRecency: orderBy === "updated" && (previousOrder === void 0 || switchedToUpdated)','sortByRecency: previousOrder === void 0 || switchedToUpdated',2)
  once('const currentGroup = current === void 0 ? void 0 : workspaces.find((w) => w.sessionIds.includes(current))?.workspaceId ?? "";', 'const currentGroup = current === void 0 ? void 0 : workspaces.find((w) => w.sessionIds.includes(current))?.workspaceId ?? ""; const revealedSidebarSession=(0,react.useRef)(null);')
  once('if (current === void 0 || currentGroup === void 0 || Object.hasOwn(groupExpansion, currentGroup)) return;', 'if (current === void 0 || currentGroup === void 0) return; const key=current+":"+currentGroup; if(revealedSidebarSession.current===key)return; revealedSidebarSession.current=key;')
  const section='const [sectionCollapsed, setSectionCollapsed] = (0, react.useState)(()=>{try{return localStorage.getItem("sherlock.workspaces.collapsed")==="true"}catch{return false}});'
  once(section,`${section}
const sidebarActiveId=useSessions(s=>s.current),sidebarHidden=useBoardHiddenSessions(),revealedSidebarArea=(0,react.useRef)(null);
(0,react.useEffect)(()=>{
 ${areaGuard}setSectionCollapsed(false);try{localStorage.setItem("sherlock.workspaces.collapsed","false")}catch{}
},[sidebarActiveId,sidebarHidden,workspacePhase]);`)
  source=source.replace('const selected = result.id === currentId && boardSelection !== result.id;','const selected = result.id === currentId;').replace('const selected = node.id === currentId && boardSelection !== node.id;','const selected = node.id === currentId;')
  return source
}
