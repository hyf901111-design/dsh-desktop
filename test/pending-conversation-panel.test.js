import {expect,it,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {patchBetterSidebarClient} from '../scripts/lib/patch-sherlock-better-sidebar.mjs'
import {patchPendingConversationPanel,stripPendingConversationPanel} from '../scripts/lib/pending-conversation-panel.mjs'
const allLeaves = node => node.children?.flatMap(allLeaves) ?? [node]
const mapLeaf = (node, id, visit) => {
 if(node.children)return {...node,children:node.children.map(child=>mapLeaf(child,id,visit))}
 if(node.id!==id)return node
 const leaf={...node,tabs:[...node.tabs]}
 visit(leaf)
 return leaf
}
it('preserves native pane behavior, removes eager creation, and keeps compact first-send handoff expanded',()=>{
 const raw=readFileSync('build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js','utf8'),patched=patchPendingConversationPanel(raw)
 expect(stripPendingConversationPanel(patched)).toBe(stripPendingConversationPanel(raw));expect(patchPendingConversationPanel(patched)).toBe(patched);expect(()=>new Function(patched)).not.toThrow()
 const start=patched.indexOf('function Sidebar(props)'),end=patched.indexOf('\n\t\t//#endregion',start),body=patched.slice(start,end);expect(body).not.toContain('ctx.workspaces.startSession')
 expect(body).not.toContain('sRp_pendingFrame');expect(body).not.toContain('data-pending-conversation-host');expect(body).toContain('(Workbench, {')
 expect(patched).toContain('pendingState = makePendingPanelState()');expect(patched).toContain('adoptPending(sessionId)')
 const from=body.indexOf('const pendingCompactHandoff='),to=body.indexOf('const summaryCwd',from),fragment=body.slice(from,to)
 const refs=[{current:false},{current:undefined}],values=[]
 let nextRef=0,sessionId,showChat
 const react={useRef:()=>refs[nextRef++],useLayoutEffect:fn=>fn()}
 const root={dataset:{},hasAttribute(name){
  const key={'data-home-guide-transition':'homeGuideTransition','data-home-guide-transition-sidebar':'homeGuideTransitionSidebar'}[name]
  return key in this.dataset
 }}
 const document={documentElement:root,addEventListener:(name,handler)=>{if(name==='sherlock:knowledge-session-chat')showChat=handler}}
 const window={addEventListener:()=>{}}
 const store={getSnapshot:()=>({sessionId})}
 const render=new Function('react','document','window','store','ctx','current','sessionId','state','setCompactPanelOpen',fragment)
 const select=(id)=>{
  nextRef=0;sessionId=id
  render(react,document,window,store,{},id,id,{panelOpen:true},value=>values.push(value))
 }
 select(undefined);select('first');expect(values.at(-1)).toBe(true)
 select('other');expect(values).toEqual([false,true])
 showChat({detail:{sessionId:'from-knowledge'}})
 select('from-knowledge');expect(values.at(-1)).toBe(true)
 select('unrelated');expect(values).toEqual([false,true,true])
 select('from-knowledge');expect(values).toEqual([false,true,true])
 showChat({detail:{sessionId:'from-knowledge'}});expect(values.at(-1)).toBe(true)
 select(undefined)
 root.dataset={homeGuideTransition:'entry',homeGuideTransitionSession:'ppt'}
 select('ppt');expect(values.at(-1)).toBe(false)
 root.dataset={homeGuideTransition:'entry',homeGuideTransitionSession:'research',homeGuideTransitionSidebar:''}
 select('research');expect(values.at(-1)).toBe(true)
})
it('uses the global sidebar store without persisting a fake session, then hands its tabs to the created session',()=>{
 const source=patchPendingConversationPanel(readFileSync('build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js','utf8')),start=source.indexOf('function seedRightTab'),end=source.indexOf('\n\t\t//#endregion',start);
 const makeDefaultState=(width,panelOpen)=>({width,panelOpen,splits:{id:'main',kind:'leaf',tabs:[{id:'files',type:'editor'}],active:'files'}}),values=new Map(),storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
 const scrubTabs=source.slice(source.indexOf('function persistableSidebarState'),source.indexOf('function readSessionPanelState'))
 const closeTab=(state,paneId,id)=>({...state,splits:mapLeaf(state.splits,paneId,leaf=>{
  leaf.tabs=leaf.tabs.filter(tab=>tab.id!==id)
  if(leaf.active===id)leaf.active=leaf.tabs.at(-1)?.id??null
 })})
 const Store=new Function('makeDefaultState','SIDEBAR_PREFS_DEFAULTS','localStorage','loadState','maxCounterId','allLeaves','mapLeaf','findPaneIdOf','closeTab',
  'let nextIdCounter=0;'+source.slice(start,end)+scrubTabs+';return SidebarStore')(
  makeDefaultState,{},storage,()=>makeDefaultState(340,false),()=>0,allLeaves,mapLeaf,()=> 'main',closeTab)
 const store=new Store(),persist=vi.fn();store.schedulePersist=persist;
 store.reduce(state=>({...state,panelOpen:true,width:400}));expect(store.getSnapshot().sessionId).toBeUndefined();expect(store.getSnapshot().state.splits.tabs[0].type).toBe('sherlock-research-conversation');expect(store.bySession.has(undefined)).toBe(false);expect(persist).not.toHaveBeenCalled();
 const knowledge={id:'knowledge-file:1234',type:'editor',title:'知识库原文件'}
 const attachment={id:'knowledge-file:messaging:example',type:'editor',title:'聊天附件'}
 store.reduce(state=>({...state,splits:{...state.splits,tabs:[...state.splits.tabs,knowledge,attachment],active:attachment.id}}))
 store.adoptPending('first');store.setSession('first')
 expect(store.getSnapshot().state.splits.active).toBe('sherlock-research-conversation')
 expect(store.getSnapshot().state.splits.tabs).toContainEqual(knowledge)
 expect(store.getSnapshot().state.splits.tabs).not.toContainEqual(attachment)
 expect(store.pendingState.splits.active).toBe(attachment.id)
 const workState=store.getSnapshot().state
 store.reduceFor(undefined,state=>closeTab(state,'main',attachment.id))
 expect(store.getSnapshot().state).toBe(workState)
 expect(store.bySession.has(undefined)).toBe(false)
 expect(store.getSnapshot().state.width).toBe(400);expect(store.getSnapshot().state.panelOpen).toBe(true);expect(persist).toHaveBeenCalledExactlyOnceWith('first',expect.any(Object));store.setSession(undefined);expect(store.getSnapshot().state.width).toBe(400);
 const library='sherlock-knowledge-library'
 expect(store.getSnapshot().state.splits.tabs.map(tab=>tab.id)).toEqual(['sherlock-research-conversation',library,'files',knowledge.id])
 expect(store.getSnapshot().state.splits.tabs[1].meta?.sherlockClosable).not.toBe(false)
 store.setSession('project');expect(store.getSnapshot().state.splits.active).toBe('files')
 expect(store.getSnapshot().state.splits.tabs.map(tab=>tab.id)).toEqual([library,'files'])
})

it('migrates the old default but preserves explicit close and reopen order when loading the panel again',()=>{
 const source=patchPendingConversationPanel(readFileSync('build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js','utf8'))
 const extract=(name,end)=>source.slice(source.indexOf(name),source.indexOf(end,source.indexOf(name)))
 const sanitize=new Function('sanitizeNode','odysseyClampPanelWidth',
  extract('function sanitizeState(parsed)', '\n\t\t/**')+';return sanitizeState')((node)=>node,value=>value)
 const library={id:'sherlock-knowledge-library',type:'sherlock-knowledge-library'}
 const files={id:'files',type:'editor'}
 const chat={id:'sherlock-research-conversation',type:'sherlock-research-conversation'}
 const make=(tabs=[files],active='files')=>({width:340,panelOpen:true,activePane:'main',nextTerminal:1,expanded:[],
  splits:{id:'main',kind:'leaf',tabs,active},bottomSplits:{id:'bottom',kind:'leaf',tabs:[],active:null}})
 const stored=new Map([
  ['legacy',make([chat,files,{...library,meta:{sherlockPinned:true,sherlockClosable:false,sherlockPanel:'right'}}],library.id)],
  ['manual',{ ...make([chat,files,library]), rightFilesSelectedByUser: true }]
 ])
 const Store=new Function('makeDefaultState','SIDEBAR_PREFS_DEFAULTS','localStorage','loadState','maxCounterId','allLeaves','mapLeaf',
  'let nextIdCounter=0;'+extract('function seedRightTab','\n\t\t//#endregion')+';return SidebarStore')(
  ()=>make(),{},{getItem:()=>null,setItem:()=>{}},id=>sanitize(stored.get(id)),()=>0,allLeaves,mapLeaf)
 const open=id=>{
  const store=new Store()
  store.schedulePersist=(key,state)=>stored.set(key,JSON.parse(JSON.stringify(state)))
  store.setSession(id)
  return store
 }
 const tabs=store=>store.getSnapshot().state.splits.tabs
 const migrated=open('legacy')
 expect(tabs(migrated)).toEqual([chat,{...library,meta:{sherlockPanel:'right'}},files])
 expect(migrated.getSnapshot().state.splits.active).toBe(library.id)
 expect(migrated.getSnapshot().state.rightFilesSelectedByUser).toBe(false)
 const manual=open('manual')
 expect(tabs(manual)).toEqual([chat,files,library])
 expect(manual.getSnapshot().state.rightFilesSelectedByUser).toBe(true)
 const setTabs=(store,next)=>store.reduce(state=>({...state,splits:{...state.splits,tabs:next,active:next.at(-1).id}}))
 setTabs(migrated,[chat,files])
 const restored=open('legacy')
 expect(tabs(restored)).toEqual([chat,files])
 setTabs(restored,[chat,files,library])
 expect(tabs(open('legacy'))).toEqual([chat,files,library])
})

it('restores open and closed session tabs across renderer origins and promotes valid legacy state', () => {
 const source=patchPendingConversationPanel(readFileSync('build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js','utf8'))
 const extract=(name,end)=>source.slice(source.indexOf(name),source.indexOf(end,source.indexOf(name)))
 const MapStorage=()=>{const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>{values.set(key,value);return true}}}
 const desktop=MapStorage(), previousOrigin=MapStorage(), newOrigin=MapStorage();
 let flush
 const window={innerWidth:1500,dshDesktop:{researchCanvasStorage:desktop},setTimeout:fn=>{flush=fn;return 1}}
 const reduceTab=(state,_paneId,id)=>({...state,splits:{...state.splits,tabs:state.splits.tabs.filter(tab=>tab.id!==id),active:'files'}})
 const evaluate=origin=>new Function('window','localStorage','sanitizeState','maxCounterId','allLeaves','findPaneIdOf','closeTab',
  'const STORAGE_PREFIX="dsh-sidebar:v1";let nextIdCounter=0;'+extract('function persistableSidebarState','\n\t\t/**')+
  ';const persist='+extract('schedulePersist(sessionId, state) {','\n\t\t\tnotify()').replace('schedulePersist','function')+
  ';return {loadState,persist}')(
  window,origin,state=>typeof state?.panelOpen==='boolean'?state:undefined,()=>0,node=>[node],()=> 'main',reduceTab)
 const first=evaluate(previousOrigin), reopened=evaluate(newOrigin)
 const open={panelOpen:true,width:385,splits:{active:'sherlock-research-conversation'}}
 const closed={panelOpen:false,width:340,splits:{active:'sherlock-knowledge-library'}}
 first.persist.call({persistTimers:new Map()},'image',open)
 flush()
 previousOrigin.setItem('dsh-sidebar:v1:application',JSON.stringify(closed))
 expect(first.loadState('application')).toEqual(closed)
 expect(reopened.loadState('image')).toEqual(open)
 expect(reopened.loadState('application')).toEqual(closed)
 const transient={id:'knowledge-file:messaging:private',title:'私有评审文件'}
 const native={...open,splits:{kind:'leaf',id:'main',tabs:[{id:'files'},transient],active:transient.id}}
 first.persist.call({persistTimers:new Map()},'messaging',native)
 flush()
 expect(desktop.getItem('dsh-sidebar:v1:messaging')).not.toContain('私有评审文件')
 expect(reopened.loadState('messaging').splits.tabs).toEqual([{id:'files'}])
})

it('shows the resident chat tab only when the current workspace places its conversation in the right pane', () => {
 const source = patchPendingConversationPanel(readFileSync('build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js', 'utf8'))
 const start = source.indexOf('const { state, tree, newTabOptions, actions, onNewTab, renderTab, getTabIcon, getTabBadge, conversationPlacement')
 const end = source.indexOf('\n\t\t\treturn', start)
 let topBarNavigation = false
 let opening
 const document = {
  body: { dataset: { workspaceSurface: 'app-welcome' } },
  querySelector: () => opening,
  documentElement: { hasAttribute: key => topBarNavigation && key === 'data-workspace-mode-navigation' },
 }
 const react = { useSyncExternalStore: (_subscribe, snapshot) => snapshot() }
 const allLeaves = tree => tree.children ?? [tree]
 const mapLeaf = (tree, id, update) => ({ ...tree, children: tree.children.map(pane => {
  if (pane.id !== id) return pane
  const copy = { ...pane }
  update(copy)
  return copy
 }) })
 const project = new Function('props', 'react', 'document', 'subscribePendingPanelSurface', 'subscribeAbsentConversationPlacement', 'allLeaves', 'mapLeaf',
  source.slice(start, end) + '\nreturn visibleTree;')
 const chat = { id: 'sherlock-research-conversation' }
 const knowledge = { id: 'sherlock-knowledge-library' }
 const files = { id: 'files' }
 const pane = { id: 'pane', tabs: [chat, knowledge, files], active: chat.id }
 const openFile = { id: 'other', tabs: [{ id: 'opened-file' }], active: 'opened-file' }
 const splits = { children: [pane, openFile] }
 let active = true
 const conversationPlacement = { subscribe: () => () => {}, getSnapshot: () => ({ binding: active === undefined ? null : { active } }) }
 const render = (placement = conversationPlacement) => project({ state: { splits }, sessionId: 'existing-session', conversationPlacement: placement }, react, document, () => {}, () => {}, allLeaves, mapLeaf)
 expect(render().children).toEqual([{ ...pane, tabs: [knowledge, files], active: knowledge.id }, openFile])
 expect(pane.active).toBe(chat.id)
 topBarNavigation = true
 expect(render()).toBe(splits)
 topBarNavigation = false
 document.body.dataset.workspaceWelcomeSession = 'existing-session'
 expect(render()).toBe(splits)
 delete document.body.dataset.workspaceSurface
 delete document.body.dataset.workspaceWelcomeSession
 expect(render(null).children[0].active).toBe(knowledge.id)
 for (const mode of [undefined, false]) {
  active = mode
  expect(render().children).toEqual([{ ...pane, tabs: [knowledge, files], active: knowledge.id }, openFile])
  expect(pane.active).toBe(chat.id)
 }
 opening = { dataset: { sessionOpeningId: 'another-session', sessionOpeningMode: 'app-factory' } }
 expect(render().children[0].active).toBe(knowledge.id)
 opening.dataset.sessionOpeningId = 'existing-session'
 for (const mode of ['app-factory', 'image', 'spreadsheet', 'presentation', 'research', 'notes']) {
  opening.dataset.sessionOpeningMode = mode
  expect(render()).toBe(splits)
 }
 opening.dataset.sessionOpeningMode = 'chat'
 expect(render().children[0].active).toBe(knowledge.id)
 active = true
 expect(render()).toBe(splits)
})

it('collapses Home and New Chat panes while retaining tabs, widths and other sessions',()=>{
 const source=patchPendingConversationPanel(readFileSync('build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js','utf8'))
 const start=source.indexOf('function seedRightTab'),end=source.indexOf('\n\t\t//#endregion',start)
 const makeDefaultState=(width,panelOpen)=>({width,panelOpen,splits:{id:'main',kind:'leaf',tabs:[{id:'files',type:'editor'}],active:'files'}})
 const storage={getItem:()=>null,setItem:()=>{}}
 const Store=new Function('makeDefaultState','SIDEBAR_PREFS_DEFAULTS','localStorage','loadState','maxCounterId','allLeaves','mapLeaf','let nextIdCounter=0;'+source.slice(start,end)+';return SidebarStore')(makeDefaultState,{},storage,()=>makeDefaultState(420,true),()=>0,allLeaves,mapLeaf)
 const store=new Store()
 store.schedulePersist=vi.fn()
 const listenerStart=source.indexOf('react.useLayoutEffect(()=>{\n  const collapseHomePanel=')
 const listenerEnd=source.indexOf('\n },[store]);',listenerStart)
 expect(listenerStart).toBeGreaterThan(0)
 const fragment=source.slice(listenerStart,listenerEnd+'\n },[store]);'.length)
 const documentHandlers=new Map(),windowHandlers=new Map(),compact=[]
 const document={addEventListener:(name,fn)=>documentHandlers.set(name,fn),removeEventListener:name=>documentHandlers.delete(name)}
 const window={addEventListener:(name,fn)=>windowHandlers.set(name,fn),removeEventListener:name=>windowHandlers.delete(name)}
 let dispose
 new Function('react','document','window','store','setCompactPanelOpen','pendingCompactHandoff',fragment)(
  {useLayoutEffect:fn=>{dispose=fn()}},document,window,store,value=>compact.push(value),{current:true})
 const home=()=>documentHandlers.get('sherlock:sidebar-home-opened')({})
 const newChat=id=>windowHandlers.get('sherlock:conversation-initial-chat')({detail:{sessionId:id}})
 store.reduce(value=>({...value,panelOpen:true,width:400}))
 const tabs=store.getSnapshot().state.splits
 home()
 expect(store.getSnapshot().state).toMatchObject({panelOpen:false,width:400,splits:tabs})
 store.reduce(value=>({...value,panelOpen:true}))
 home()
 expect(store.getSnapshot().state.panelOpen).toBe(false)
 store.setSession('existing')
 const existing=store.getSnapshot().state
 home()
 expect(store.getSnapshot().state).toBe(existing)
 expect(existing.panelOpen).toBe(true)
 newChat('fresh-chat')
 expect(store.bySession.get('fresh-chat').panelOpen).toBe(false)
 expect(store.getSnapshot().state).toBe(existing)
 store.setSession('fresh-chat')
 store.reduce(value=>({...value,panelOpen:true}))
 newChat('fresh-chat')
 expect(store.getSnapshot().state.panelOpen).toBe(false)
 expect(compact.at(-1)).toBe(false)
 dispose()
 expect(documentHandlers.size+windowHandlers.size).toBe(0)
})

it('selects the first tab on a fresh session and keeps a subsequent selection when the resident Chat tab is installed again',()=>{
 const raw=readFileSync('build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js','utf8')
 const source=patchPendingConversationPanel(raw)
 const extract=(from,to)=>source.slice(source.indexOf(from),source.indexOf(to,source.indexOf(from)))
 const leafWithTab=(node,id)=>allLeaves(node).find(leaf=>leaf.tabs.some(tab=>tab.id===id))
 const insert=(state,tab)=>({...state,splits:mapLeaf(state.splits,'main',leaf=>{
  leaf.tabs.unshift(tab);leaf.active=tab.id
 })})
 const update=(state,id,patch)=>({...state,splits:mapLeaf(state.splits,'main',leaf=>{
  leaf.tabs=leaf.tabs.map(tab=>tab.id===id?{...tab,...patch}:tab)
 })})
 const { seedRightTab, withKnowledgeLibrary, activateTab, applyDedupe } = new Function(
  'allLeaves','mapLeaf','leafWithTab','openTabInActivePane','patchTab','treeOf',
  extract('function seedRightTab','var SidebarStore = class')+
  extract('function activateTab(state, paneId, tabId,','/** Update the display')+
  extract('function applyDedupe','/** Find which pane')+
  ';return {seedRightTab,withKnowledgeLibrary,activateTab,applyDedupe};'
 )(allLeaves,mapLeaf,leafWithTab,insert,update,()=> 'splits')
 const files={id:'files',type:'editor'}
 const chat={id:'sherlock-research-conversation',meta:{sherlockPinned:true}}
 const first=seedRightTab(withKnowledgeLibrary({splits:{id:'main',tabs:[files],active:files.id}}))
 expect(first.splits.active).toBe('sherlock-knowledge-library')
 const withChat=applyDedupe(first,chat,{})
 expect(withChat.splits.active).toBe(chat.id)
 const selected=activateTab(withChat,'main',files.id,true)
 expect(selected.rightTabDefault).toBe(false)
 expect(selected.rightFilesSelectedByUser).toBe(true)
 expect(applyDedupe(selected,chat,{}).splits.active).toBe(files.id)
 // A previously saved choice also survives bringing the Chat tab back from a different mode.
 const restored=applyDedupe({...selected,splits:{...selected.splits,tabs:first.splits.tabs}},chat,{})
 expect(restored.splits.active).toBe(files.id)
})

it('upgrades profiles whose pane was changed after journaling, and still rejects other changes',()=>{
 const current=patchBetterSidebarClient(readFileSync('build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js','utf8'))
 const at=current.indexOf('/* pending-conversation-panel:start:v1 */')
 expect(at).toBeGreaterThan(0)
 const before=stripPendingConversationPanel(current)
 const from=before.indexOf('/* sherlock:management-pane:v1 */')
 const to=before.indexOf('const [scheduledPanel, setScheduledPanel]',from)
 expect(to).toBeGreaterThan(from)
 const previous=before.slice(0,from)+'const [workspacePanel, setWorkspacePanel] = react.useState({active:false});\n      '+before.slice(to)
 const legacy=patchPendingConversationPanel(previous)
 const installed=current.slice(0,at)+legacy.slice(legacy.indexOf('/* pending-conversation-panel:start:v1 */'))
 expect(patchBetterSidebarClient(installed)).toBe(current)
 expect(()=>patchBetterSidebarClient(installed.replace('const managedSurface =','const changedSurface ='))).toThrow(/anchor drift/)
})
