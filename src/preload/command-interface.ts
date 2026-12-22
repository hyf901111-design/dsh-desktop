import { interfaceFields, safeInterfaceQuery, type InterfaceAttribute, type InterfaceChange, type InterfaceField, type InterfaceRequest,
  type InterfaceSnapshot } from '../shared/command-interface'
import { projectNames, lookupTask } from './command-row-inspection'
import { toggleHomeAppearance } from './home-theme-controls'
import { displayedUsage, displayedRingHint } from './explore-quota'
import { inspectCategory, inspectInventory, retainedSearchTabs, switchRememberingSearch } from './integrations/list-inspection'
import { allTaskCounts, inspectTaskGroup } from './scheduled/list-totals'
import { rememberCommandResults } from './command-navigation'
import { controlSetting } from './command-bound-control'
import { recordControl } from './command-record-guide'
import { commandActivation } from './command-activation'
import { commandNumbers } from './command-numbers'
import type { ClientControl } from '../shared/command-navigation'
import { commandGuide } from './command-guide'
import { nextControlRender } from './command-live'
import { pointAtCommand } from './command-pointer'
import { workspaceColorScheme, type WorkspaceSurfaceHost } from './workspace-surface-host'

const pages:Record<string,string> = {
  home:'工作首页', work:'工作', research:'研究看板', notes:'笔记', note:'笔记', presentation:'演示',
  spreadsheet:'表格', browser:'浏览器', knowledge:'知识库', scheduled:'定时任务', integrations:'插件中心',
  messaging:'聊天', 'image-factory':'图像', 'app-factory':'创建应用', 'manage-apps':'管理我的应用', 'shared-session':'共享会话'
}
const visible=(node:HTMLElement)=>!node.closest('[hidden],[inert],[aria-hidden=true]') &&
  node.checkVisibility({opacityProperty:true,visibilityProperty:true}) && node.getClientRects().length>0
function one(root:ParentNode|null,selector:string){
  const nodes=root?[...root.querySelectorAll<HTMLElement>(selector)].filter(visible):[]
  return nodes.length===1?nodes[0]:undefined
}
function label(node:Element|null|undefined){
  return node?.textContent?.replace(/[\p{C}\s]+/gu,' ').trim().slice(0,52)??''
}
function option(field:InterfaceField,value?:string){
  const items:Record<string,string>=interfaceFields[field]
  return value && Object.hasOwn(items,value) ? items[value] : undefined
}
function expand(value?:string|null){
  return value==='true'?'展开':value==='false'?'收起':undefined
}

type Handle = { node:HTMLElement; value:string; options:string[]; buttons?:HTMLElement[]; kind:'select'|'button'|'input' }
type State = Omit<InterfaceSnapshot,'token'> & {
  rowControls?: (Element|null)[]
  root?:HTMLElement; handles:Partial<Record<InterfaceChange['field'],Handle>>
}

// Only read label slots rendered by Odyssey, never message bodies, text in
// editors, remote webviews, descriptions, prompts, paths or form values.
function list(facts:State['facts'],nodes:Element[],selector:string,unit='项'){
  facts.count='当前列表共 '+nodes.length+' '+unit
  const names=nodes.slice(0,6).map(n=>label(selector?n.querySelector(selector):n)).filter(Boolean)
  if(names.length)facts.names=(nodes.length>6?'前 6 项为':'名称为')+names.join('、')
}
function group(state:State,key:string,rows:Element[],selector:string){
  const groups=state.groups??={}
  // An untitled row still occupies its position. Never shift the next
  // title into an empty slot in an ordinal answer.
  const preview = rows.slice(0, 6)
  if(key==='results'&&(state.surface==='scheduled'||state.surface==='integrations'))
    state.rowControls=preview.map(row=>row.querySelector(state.surface==='scheduled'?':scope > button.st-quick-toggle':'button.ig-toggle[data-mutation]'))
  const names = preview.map(row => label(row.querySelector(selector)))
  if (state.surface !== 'scheduled' && state.surface !== 'integrations') {
    groups[key] = { count: rows.length, names }
    return
  }
  const attributes = preview.map((row): InterfaceAttribute[] => {
    if (state.surface === 'scheduled') {
      const status = row.getAttribute('data-state')
      const type = row.getAttribute('data-task-type')
      if ((status === 'enabled' || status === 'completed' || status === 'paused') &&
          (type === 'global' || type === 'component')) return [type, status]
    } else {
      const badges = row.querySelectorAll('.ig-row-meta [data-enabled]')
      const enabled = badges.length === 1 && badges[0]!.getAttribute('data-enabled')
      if (enabled === 'true' || enabled === 'false') return [enabled === 'true' ? 'on' : 'off']
    }
    return []
  })
  groups[key] = { count: rows.length, names, attributes }
}
function observe(doc:Document,host:InterfaceHost):State{
  const route=host.current()?.route
  const body=doc.body.dataset
  const data:State={surface:'',facts:{},fields:{},handles:{}}
  const {facts,fields,handles}=data
  const search=one(doc,'dialog.srb-session-search[open]')
  const explore=one(doc,'dialog[data-explore-menu][open]')
  if(doc.querySelector('.VOzbGW_overlay'))return {...data,surface:'settings',facts:{page:'设置'}}
  if(doc.querySelector('dialog[open]:not(.srb-session-search,[data-explore-menu])'))
    return {...data,surface:'dialog',facts:{page:'当前有对话框，请先手动处理'}}
  if(search){
    const results=one(search,'.srb-session-search-results')
    facts.page='会话搜索'
    const next={...data,surface:'session-search',root:search}
    if(!results||results.getAttribute('aria-busy')!=='false')return {...next,busy:true}
    const rows=[...results.querySelectorAll('button[data-session-result]')]
    const total=Number(results.dataset.resultCount)
    if(!Number.isSafeInteger(total)||total<rows.length)return next
    list(facts,rows,':scope > span[data-ui-preserve]')
    facts.count=(results.hasAttribute('data-partial-results')?'当前已加载':'搜索结果共 ')+total+' 项'
    group(next,'results',rows,':scope > span[data-ui-preserve]')
    next.groups!.results!.count=total
    return next
  }
  if(explore){
    const tabs=[...explore.querySelectorAll<HTMLElement>('.odyssey-explore-tabs button')].filter(visible)
    const current=tabs.find(node=>node.getAttribute('aria-selected')==='true')
    facts.page='探索'+(current?' · '+label(current):'')
    if(tabs.length)facts.choices='探索分类有'+tabs.map(label).join('、')
    const panel=current?.id==='odyssey-explore-usage-tab' && one(explore,'#odyssey-explore-usage[role=tabpanel]')
    return {...data,surface:'explore',root:explore,...(panel?{usageVisible:true}:{} )}
  }
  const surface=body.workspaceSurface
  const header=one(doc,'[data-srb-session-header]')
  const page=header?.querySelector<HTMLElement>('[data-conversation-view-id][aria-selected=true]')?.dataset.conversationViewId ??
    header?.closest<HTMLElement>('[data-odyssey-page]')?.dataset.odysseyPage
  data.surface=surface==='app-welcome'?body.workspaceWelcomeApp??surface:
    surface==='app-factory'&&route==='manage-apps'?route:surface??page??
    (one(doc,'[data-sidebar-home][aria-pressed=true]')?'home':'work')
  facts.page=(Object.hasOwn(pages,data.surface)?pages[data.surface]:'工作区')+(surface==='app-welcome'?'首页':'')
  if(data.surface==='messaging')data.busy=!!doc.activeElement?.closest('.im-composer')
  data.appearance=workspaceColorScheme(doc)
  facts.theme=data.appearance==='dark'?'深色主题':'浅色主题'
  const rail=one(doc,'[data-dsh-sidebar-root]')
  const left=expand(rail?.dataset.dshSidebarWide)
  const shell:NonNullable<InterfaceSnapshot['shell']>={}
  data.shell=shell
  if(left){
    shell.left=left==='展开'
    facts.left='左侧栏已'+left
  }
  const order=one(rail??null,'[data-sidebar-session-view]')?.getAttribute('aria-pressed')
  if(order==='true'||order==='false'){
    shell.recent=order==='true'
    facts.order=shell.recent?'会话按最近使用显示':'会话按工作区分组'
  }
  for(const [key,name] of [['right','右侧屏'],['bottom','底部面板']] as const){
    const state=expand(one(doc,'[data-odyssey-panel-entry="'+key+'"]')?.getAttribute('aria-expanded'))
    if(state){
      shell[key]=state==='展开'
      facts[key]=name+'已'+state
    }
  }
  const panel=one(doc,'.t8lSSG_panel:not(.t8lSSG_panelHidden)')
  if(panel && !facts.right?.includes('收起')){
    const tabs=[...panel.querySelectorAll<HTMLElement>('[data-odyssey-resident-conversation-tab],[data-odyssey-resident-files-tab],[data-odyssey-panel-tab-id]')].filter(visible)
    const kind=(tab:HTMLElement)=>tab.hasAttribute('data-odyssey-resident-files-tab')?'files':
      tab.hasAttribute('data-odyssey-resident-conversation-tab')?'work':
      tab.dataset.odysseyPanelTabId==='sherlock-knowledge-library'?'knowledge':'other'
    const title=(tab:HTMLElement)=>({files:'文件',work:'工作',knowledge:'知识库',other:'其他页签'})[kind(tab)]
    const selected=tabs.filter(t=>t.getAttribute('aria-selected')==='true')
    if(selected.length===1){
      const tab=selected[0]!
      shell.tab=kind(tab)
      facts.tab='右侧当前页签为'+title(tab)
    }
    if (tabs.length) {
      shell.tabs = tabs.map(kind)
      facts.tabs = '右侧已打开' + tabs.map(title).join('、')
    }
  }
  const welcome=surface==='app-welcome'?host.currentElement():undefined
  const projects=welcome?.matches('.ew-app-welcome[data-project-list]')&&visible(welcome)?one(welcome,'#ew-app-welcome-recent'):undefined
  if(projects){
    facts.page+=' · 最近项目'
    if(projects.getAttribute('aria-busy')!=='false'||welcome?.getAttribute('aria-busy')==='true')return {...data,busy:true}
    const rows=[...projects.querySelectorAll('button[data-workspace-app-project]')]
    const title='.af-directory-identity strong'
    list(facts,rows,title,'个最近项目')
    group(data,'results',rows,title)
  }
  const root=surface==='scheduled'?one(doc,'.st-root[data-workspace-surface=scheduled]'):
    surface==='integrations'?one(doc,'.ig-root[data-workspace-surface=integrations]'):
    surface==='knowledge'?one(doc,'.knowledge-workspace[data-workspace-surface=knowledge]'):projects?welcome:undefined
  if(!root || host.currentElement()!==root || root.querySelector('[aria-modal=true],.st-detail,.ig-connection-form,[role=menu]:not([hidden])'))return data
  data.root=root
  function buttons(field:InterfaceField,selector:string,property:string){
    const nodes=[...root!.querySelectorAll<HTMLElement>(selector)].filter(visible)
    const current=nodes.filter(node=>node.getAttribute('aria-selected')==='true'||node.getAttribute('aria-current')==='page')
    const values=nodes.map(node=>node.dataset[property]??'')
    if(current.length!==1||!values.every(v=>option(field,v))||new Set(values).size!==nodes.length)return
    const node=current[0]!
    fields[field]=values
    handles[field]={node:root!,value:node.dataset[property]!,kind:'button',buttons:nodes,options:values}
    return nodes
  }
  function searchField(selector:string){
    const node=one(root!,selector) as HTMLInputElement|undefined
    if(!node||node.disabled||node.readOnly||!['text','search'].includes(node.type))return
    fields.search=[]
    handles.search={node,kind:'input',value:node.value,options:[]}
    facts.search=node.value?'已输入搜索词':'搜索框为空'
  }
  if(projects){
    searchField('#ew-app-welcome-recent input[type=search]')
  }else if(surface==='scheduled' && one(root,'.st-list')){
    const states=buttons('status','.st-center button[role=tab][data-filter]','filter')
    const type=one(root,'.st-type-filter select') as HTMLSelectElement|undefined
    const types=type?[...type.options].filter(o=>!o.disabled).map(o=>o.value):[]
    if(type&&!type.disabled&&types.includes(type.value)&&types.every(v=>option('type',v))){
      handles.type={node:type,kind:'select',value:type.value,options:types}
      fields.type=types
    }
    if(states&&handles.type)facts.choices='状态可选'+states.map(label).join('、')+'，类型可选'+types.map(v=>option('type',v)).join('、')
    searchField('.st-search input')
    const rows=[...root.querySelectorAll<HTMLElement>('.st-list .st-row[data-state]')]
    if(!label(root.querySelector('.st-error'))&&(rows.length||root.querySelector('.st-list .st-empty'))){
      const title='.st-task-title strong'
      data.taskTotals=allTaskCounts(one(root,'.st-list')!)
      list(facts,rows,title,'条任务')
      group(data,'results',rows,title)
      for(const status of ['enabled','paused','completed']){
        const filtered=rows.filter(row=>row.dataset.state===status)
        group(data,status,filtered,title)
        for(const value of ['global','component'])group(data,status+'.'+value,filtered.filter(row=>row.dataset.taskType===value),title)
      }
      for(const value of ['global','component'])group(data,value,rows.filter(row=>row.dataset.taskType===value),title)
      facts.breakdown=['enabled','paused','completed'].map(s=>option('status',s)+' '+rows.filter(row=>row.dataset.state===s).length+' 条').join('，')
    }
  }else if(surface==='integrations'&&one(root,'.ig-list')&&!root.querySelector('.ig-list [role=status]')){
    const tabs=buttons('category','.ig-tabs button[role=tab][data-tab]','tab')
    if(tabs)facts.choices=tabs.map(t=>option('category',t.dataset.tab)+' '+label(t.querySelector('small'))+' 项').join('，')
    searchField('.ig-search input[name=query]')
    if (tabs) data.retainedSearchTabs = retainedSearchTabs(one(root,'.ig-tabs'))
    const rows=[...root.querySelectorAll('.ig-list .ig-row')]
    list(facts,rows,'.ig-row-main strong')
    group(data,'results',rows,'.ig-row-main strong')
    for(const tab of tabs??[]){
      const count=label(tab.querySelector('small'))
      if(/^\d{1,8}$/u.test(count))data.groups!['category.'+tab.dataset.tab]={count:Number(count),names:[]}
    }
    const enabled=rows.filter(r=>r.querySelector('.ig-row-meta [data-enabled=true]')).length
    const off=rows.filter(r=>r.querySelector('.ig-row-meta [data-enabled=false]')).length
    if(enabled+off===rows.length){
      facts.breakdown='已启用 '+enabled+' 项，未启用 '+off+' 项'
      for(const [key,value] of [['on','true'],['off','false']] as const)
        group(data,key,rows.filter(row=>row.querySelector('.ig-row-meta [data-enabled='+value+']')),'.ig-row-main strong')
    }
  }else if(surface==='knowledge'){
    const choices=buttons('library','button[data-knowledge-section]','knowledgeSection')
    if(choices)facts.choices='知识库有'+choices.map(label).join('、')
    searchField('.knowledge-file-list .knowledge-search input[aria-label="搜索文件"]')
    const items=[...root.querySelectorAll('.knowledge-file-list .knowledge-file-title')]
    if(items.length)list(facts,items,':scope > span:first-child')
  }
  const active=(Object.keys(handles) as (keyof typeof handles)[]).filter(f=>f!=='search')
  data.selected=Object.fromEntries(active.map(field=>[field,handles[field]!.value]))
  const selected=active.map(field=>option(field,handles[field]!.value))
  if(selected.length)facts.filters='当前选择'+selected.join('、')
  return data
}

type InterfaceHost = Pick<WorkspaceSurfaceHost,'current'|'currentElement'>
function matches(a:State,b:State){
  if (JSON.stringify(a.retainedSearchTabs)!==JSON.stringify(b.retainedSearchTabs)) return false
  if(JSON.stringify(a.shell)!==JSON.stringify(b.shell)||a.busy!==b.busy||a.usageVisible!==b.usageVisible||a.surface!==b.surface||a.root!==b.root||JSON.stringify(a.taskTotals)!==JSON.stringify(b.taskTotals)||JSON.stringify(a.groups)!==JSON.stringify(b.groups)||JSON.stringify(a.facts)!==JSON.stringify(b.facts)||
      JSON.stringify(a.fields)!==JSON.stringify(b.fields))return false
  return (Object.keys(a.handles) as (keyof State['handles'])[]).every(key=>{
    const x=a.handles[key]!,y=b.handles[key]
    return x.node===y?.node && x.value===y.value && !x.buttons?.some((node,i)=>node!==y.buttons?.[i])
  })
}

// A token is bound to this renderer, the top surface object and its live
// controls. Invalidate on manual input, remount or any different observation.
export function commandInterface(doc:Document,host:InterfaceHost,flush?:()=>void,numbers=commandNumbers(doc)) {
  const win=doc.defaultView!
  const guide=commandGuide(doc,()=>host.current())
  let last:{token:string;listRevision?:string;state:State;owner:ReturnType<InterfaceHost['current']>;anchors?:ReturnType<typeof guide.inspect>;reference?:ReturnType<typeof guide.references.bind>}|undefined
  const activation = commandActivation(doc, guide, numbers)
  function invalidate(){last=undefined;activation.reset();guide.clear();numbers.clear()}
  function control(action: Extract<ClientControl, {kind:'numbers'|'visible'}>, signal: AbortSignal) {
    flush?.()
    signal.throwIfAborted()
    const owner = host.current()
    const state = observe(doc,host)
    last = undefined
    const target = activation.take(action, state.handles, () => owner === host.current() && matches(state,observe(doc,host)))
    guide.clear()
    if (typeof target !== 'object' || target.kind !== 'choice') return target
    if (state.busy || owner !== host.current()) return false
    // Use exactly the same guarded, read-back-verified path as a direct
    // filter change. Neither a row nor an arbitrary button can be invoked.
    const token = win.crypto.randomUUID()
    last = { token, state, owner }
    const change = target.change
    return inspect({ token, change }, signal).then(after =>
      after?.surface === state.surface && after.selected?.[change.field] === change.value)
  }
  async function inspect(request:InterfaceRequest,signal:AbortSignal):Promise<InterfaceSnapshot|undefined>{
    signal.throwIfAborted()
    const owner=host.current()
    let state=observe(doc,host)
    const expected=last
    last=undefined
    activation.reset()
    if (request.resolveControl !== undefined) {
      if (!request.resolveControl || Object.keys(request).length !== 1 || state.busy) return
      return activation.resolve(request.resolveControl, state, () => owner === host.current() && matches(state, observe(doc, host)))
    }
    const { change, token, readCategory, readTaskGroup, matchSearch, readName } = request
    // Cross-filter previews are token-bound and mutually exclusive with
    // both writes and other non-default projections.
    if (
      [
        change,
        request.appearance!==undefined,
        readCategory,
        request.readUsage,
        readTaskGroup,
        matchSearch !== undefined,
        readName !== undefined,
        request.readInventory!==undefined,
        request.readTargets,
        request.indicate !== undefined,
        request.indicateRow !== undefined,
      ].filter(Boolean).length > 1
    )
      return
    // Compare locally against the same visible, enabled control. Only the
    // boolean result can leave the view, never the private input.
    if (
      matchSearch !== undefined &&
      (!token ||
        !safeInterfaceQuery(matchSearch) ||
        state.busy ||
        !state.handles.search ||
        !['scheduled', 'integrations'].includes(state.surface))
    )
      return
    if(request.reference&&!request.readTargets)return
    if(request.requirePoint&&(!change||!token||!Number.isSafeInteger(request.requirePoint.heardAt)))return
    if(token&&(request.readTargets||expected?.anchors&&request.indicate===undefined))return
    if(request.indicate!==undefined&&(!token||!Number.isInteger(request.indicate)||!expected?.anchors))return
    if (readCategory && !Object.hasOwn(interfaceFields.category, readCategory)) return
    if (
      readTaskGroup &&
      (typeof readTaskGroup !== 'string' ||
        !token ||
        !expected ||
        expected.state.taskTotals !== state.taskTotals ||
        state.surface !== 'scheduled' ||
        !state.root ||
        state.busy)
    )
      return
    if((token||change)&&(!expected||token!==expected.token||owner!==expected.owner||!matches(state,expected.state)))return
    const inventoryQuery = request.readInventory
    let inventory: InterfaceSnapshot['inventory']
    if (inventoryQuery !== undefined) {
      if (!token || !expected || !inventoryQuery || !state.root || state.busy || !state.handles.search) return
      if (
        inventoryQuery.kind !== 'counts' &&
        inventoryQuery.kind !== 'members' &&
        (!safeInterfaceQuery(inventoryQuery.name) ||
          inventoryQuery.name.trim().length < (inventoryQuery.kind === 'matchingTools' ? 1 : 2) ||
          inventoryQuery.name.length > 52)
      )
        return
      if (inventoryQuery.kind === 'task') {
        if (state.surface !== 'scheduled' || !state.taskTotals || state.taskTotals !== expected.state.taskTotals) return
        inventory = lookupTask(one(state.root, '.st-list'), inventoryQuery.name)
      } else {
        if (state.surface !== 'integrations') return
        inventory = inspectInventory(
          one(state.root, '.ig-tabs'),
          inventoryQuery,
          (id) => state.groups?.['category.' + id]?.count,
        )
      }
      if (!inventory) return
    }
    if (request.indicateRow !== undefined) {
      if (!token || !expected || expected.anchors || request.requirePoint || request.reference || !request.indicateRow)
        return
      flush?.()
      signal.throwIfAborted()
      const hint = request.indicateRow
      const slot = recordControl(doc, state, hint)
      if (!slot || expected.state.rowControls?.[hint.index] !== slot.node || !guide.indicateRow(slot)) return
      flush?.()
      if (signal.aborted || owner !== host.current() || !slot.valid() || !matches(state, observe(doc, host))) {
        guide.clear()
        return
      }
      return {
        token: win.crypto.randomUUID(),
        surface: state.surface,
        fields: {},
        facts: {},
        indicatedRow: { index: hint.index, operation: hint.operation },
      }
    }
    if (request.indicate !== undefined && expected?.anchors) {
      flush?.()
      signal.throwIfAborted()
      if(expected.reference&&(request.indicate!==expected.reference.index||!expected.reference.valid()))return
      const indicated = guide.indicate(expected.anchors, request.indicate)
      flush?.()
      if (!indicated || signal.aborted || owner !== host.current() || !matches(state, observe(doc, host))) {
        guide.clear()
        return
      }
      // A hint consumes the observation, it does not create an action handle.
      const control=controlSetting(expected.anchors[request.indicate],state.handles)
      return { token: win.crypto.randomUUID(), surface: state.surface, facts: {}, fields: {}, indicated, ...(control?{control}:{}) }
    }
    if (request.appearance !== undefined) {
      const wanted = request.appearance
      if (
        !token ||
        !state.appearance ||
        !state.shell ||
        state.busy ||
        (wanted !== 'light' && wanted !== 'dark') ||
        expected?.anchors ||
        request.indicate !== undefined
      )
        return
      if (state.appearance !== wanted) {
        flush?.()
        signal.throwIfAborted()
        if (owner !== host.current() || !matches(state, observe(doc, host))) return
        // The existing native owner is the only theme writer. Dispatch
        // once, synchronously after comparing the still-bound state. Its
        // acknowledgement alone is not proof the renderer changed.
        await toggleHomeAppearance(doc)
        const deadline = Date.now() + 1000
        for (;;) {
          flush?.()
          signal.throwIfAborted()
          const next = observe(doc, host)
          if (
            host.current() !== owner ||
            next.surface !== state.surface ||
            next.root !== state.root ||
            next.busy ||
            !next.appearance
          )
            return
          if (next.appearance === wanted) {
            state = next
            break
          }
          if (Date.now() >= deadline) return
          await nextControlRender(doc.documentElement, deadline, signal)
        }
      }
    }
    if(request.describeName!==undefined&&(request.describeName!==true||typeof readName!=='string'||readName.trim().length<2||readName.length>52))return
    const project = (term: string) => {
      if (!token || !state.root || state.busy || !state.handles.search || !term.trim() || !safeInterfaceQuery(term))
        return
      const anchor =
        state.surface === 'integrations'
          ? one(state.root, '.ig-tabs')
          : state.surface === 'scheduled'
            ? one(state.root, '.st-list')
            : undefined
      return projectNames(anchor, term, state.handles.search.value, state.groups?.results?.count, request.describeName)
    }
    const named = readName !== undefined && typeof readName === 'string' ? project(readName) : undefined
    if (readName !== undefined && !named) return
    if(change){
      // A guide token can never write. A new command needs a fresh
      // ordinary view token and a second, live check at the control.
      const anchors = request.requirePoint ? guide.inspect() : []
      const link = request.requirePoint && guide.references.bind(request.requirePoint, anchors)
      if (request.requirePoint && (!link || !controlSetting(anchors[link.index], state.handles, change))) return
      if (!link) guide.clear()
      const { field, value } = change
      const handle = state.handles[field]
      if (!handle || (field === 'search' ? !safeInterfaceQuery(value) : !handle.options.includes(value))) return
      const proof = field === 'search' ? change.matchedNames : undefined
      const verified = () => {
        if (proof === undefined) return true
        const result = project(value)
        return proof > 0 && !!result?.equivalent && result.count === proof
      }
      if (!verified()) return
      if (handle.value !== value) {
        const { node, kind, buttons, options } = handle
        const target = buttons ? buttons[options.indexOf(value)] : node
        const valid = () => {
          flush?.()
          return (
            !signal.aborted && (!link || link.valid()) && owner === host.current() && matches(state, observe(doc, host)) && verified()
          )
        }
        if (!target) return
        const activate = () => pointAtCommand(target, kind === 'button', valid)
        if (field === 'category' && change.rememberSearch) {
          if (!state.retainedSearchTabs || !state.handles.search?.value || !switchRememberingSearch(target, activate))
            return
        } else if (!activate()) return
        if (kind !== 'button') {
          if (!valid()) return
          // Use the native setter so React also sees the change. Do not
          // focus, select, synthesize keys, submit forms or use the clipboard.
          const proto = kind === 'input' ? win.HTMLInputElement.prototype : win.HTMLSelectElement.prototype
          const set = Object.getOwnPropertyDescriptor(proto, 'value')?.set
          if (!set) return
          set.call(node, value)
          node.dispatchEvent(new win.Event(kind === 'input' ? 'input' : 'change', { bubbles: true }))
        }
        const until = Date.now() + 1300
        await Promise.resolve()
        for (;;) {
          flush?.()
          signal.throwIfAborted()
          if (owner !== host.current()) return
          const result = observe(doc, host)
          if (result.root !== state.root || result.surface !== state.surface) return
          // A task search must not reset its filter chips (or vice
          // versa). Fail closed if a view re-render changes the scope.
          if (
            state.surface === 'scheduled' &&
            (['status', 'type', 'search'] as const).some(
              (f) => f !== field && state.handles[f]?.value !== result.handles[f]?.value,
            )
          )
            return
          if (result.handles[field]?.value === value) {
            state = result
            break
          }
          if (!state.root || Date.now() >= until) return
          await nextControlRender(state.root, until, signal)
        }
      }
    }
    if(request.requirePoint)guide.clear()
    if(change&&state.root?.matches('.ew-app-welcome[data-project-list]')){
      const projects=one(state.root,'#ew-app-welcome-recent')
      if(!projects||state.busy)return
      rememberCommandResults(projects)
    }
    const categoryPreview=readCategory && state.surface==='integrations' && state.root && !state.busy &&
      state.selected?.category!==readCategory && state.fields.category?.includes(readCategory)
        ? inspectCategory(one(state.root,'.ig-tabs'),readCategory,state.groups?.['category.'+readCategory]?.count)
        : undefined
    const taskPreview = readTaskGroup
      ? inspectTaskGroup(one(state.root ?? null, '.st-list'), state.taskTotals, readTaskGroup)
      : undefined
    if (readTaskGroup && !taskPreview) return
    const card =
      request.readUsage &&
      state.usageVisible &&
      state.root &&
      one(state.root, '#odyssey-explore-usage .odyssey-explore-quota-details > .odyssey-explore-quota-card')
    const usage = card ? displayedUsage(card) : undefined
    const trigger =
      request.readUsage &&
      !doc.querySelector('dialog[open],.VOzbGW_overlay') &&
      one(doc, '[data-dsh-sidebar-root] button[data-explore-trigger][data-quota-available]')
    const fiveHourHint = trigger ? displayedRingHint(trigger) : undefined
    // Rotate the write token on every read. An unchanged list may keep
    // its conversation identity through a read about the same rows.
    const next=win.crypto.randomUUID()
    const listRevision =
      (state.surface === 'scheduled' || state.surface === 'integrations') && !state.busy && state.handles.search
        ? expected?.listRevision &&
          expected.owner === owner &&
          !change &&
          !request.appearance &&
          matches(state, expected.state)
          ? expected.listRevision
          : win.crypto.randomUUID()
        : undefined
    const anchors=request.readTargets?guide.inspect():undefined
    const reference=request.reference&&anchors?guide.references.bind(request.reference,anchors):undefined
    if(!request.reference||reference)last={token:next,listRevision,state,owner,anchors,reference}
    if(anchors)return {token:next,...(reference?{referent:reference.index}:{}),targets:anchors.map(item=>item.slot),surface:state.surface,busy:state.busy,facts:{},fields:{}}
    return {token:next,...(state.retainedSearchTabs ? {retainedSearchTabs:state.retainedSearchTabs}:{}),...(inventory?{inventory}:{}),...(named?{matchedNames:named}:{}),...(listRevision?{listRevision}:{}),...(matchSearch!==undefined?{searchMatches:state.handles.search?.value===matchSearch}:{}),...(taskPreview?{taskPreview}:{}),...(fiveHourHint?{fiveHourHint}:{}),...(state.usageVisible?{usageVisible:true as const}:{}),...(usage?{usage}:{}),...(categoryPreview?{categoryPreview}:{}),surface:state.surface,busy:state.busy,appearance:state.appearance,shell:state.shell,fields:state.fields,selected:state.selected,facts:state.facts,groups:state.groups,taskTotals:state.taskTotals}
  }
  return {inspect,control,invalidate,clearGuide:invalidate,references:guide.references.listen,targets:()=>guide.inspect().map(entry=>entry.slot)}
}
