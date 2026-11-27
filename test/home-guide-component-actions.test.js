import {afterEach,beforeAll,expect,it,vi} from 'vitest'
import {HOME_WORKBENCH_PANELS,homeWorkbenchNodeId} from '../packages/dsh-research-task-runtime/home-workbench-contract.js'
import {homeWorkbenchPreparedArtifact} from '../packages/dsh-research-task-runtime/home-workbench-runtime.js'
import {HOME_BOARD_SMART_ARTIFACT,HOME_BOARD_SMART_PROMPT} from '../packages/dsh-research-task-runtime/home-board-smart-contract.js'
import {starterWatchlistDocument} from '../packages/dsh-research-task-runtime/watchlist-board.js'
import {financialWidgetDefaults} from '../packages/dsh-research-task-runtime/financial-widget-contract.js'
import {financialClientFixture} from './helpers/financial-widget-client-fixture.js'
import {workbenchPreviewProductionSource} from './fixtures/workbench-preview-production-source.mjs'

let source,fixture
beforeAll(()=>{source=workbenchPreviewProductionSource()},30000)
afterEach(async()=>{await fixture?.dispose();fixture=undefined})

function legacyCard(id,spec,prompt,workbenchId,workbenchIndex){
 return {id,messageId:id,kind:'generated-container',title:spec.title,excerpt:spec.title,containerSpec:spec,containerPrompt:prompt,
  workbenchId,workbenchIndex,workbenchLayoutVersion:1,generationStatus:'completed',generationLastSeq:1,refreshMinutes:0,
  x:250,y:220,width:480,height:400,sizeMode:'manual'}
}
function studyCard(sessionId,panel,prompt=panel.title+' · 白酒龙头研究'){
 return legacyCard(homeWorkbenchNodeId(sessionId,panel.tab,panel.role),homeWorkbenchPreparedArtifact(sessionId,panel),prompt,'hwb:'+sessionId+':'+panel.tab,HOME_WORKBENCH_PANELS.filter(p=>p.tab===panel.tab).indexOf(panel))
}
async function openSaved(sessionId,nodes){
 let menu
 const closed=vi.fn(),native={showComponentContextMenu:items=>new Promise(resolve=>{menu={items:items.items,resolve}}),closeComponentContextMenu:closed}
 fixture=await financialClientFixture(native,{sourceTransform:()=>source})
 fixture.win.localStorage.setItem('sherlock.research.canvas.artifacts.v1:'+sessionId,JSON.stringify(nodes))
 const workspace=fixture.registry.for(sessionId)
 workspace.setCanvasSize({width:1000,height:700,availableWidth:1000});workspace.setWorkbenchWidth(1000)
 await fixture.render(sessionId)
 const choose=async(nodeId,path)=>{
  menu=undefined
  await fixture.event('click',fixture.host.querySelector('[data-workbench-more="'+nodeId+'"]'))
  await vi.waitFor(()=>expect(menu).toBeDefined())
  let rows=menu.items,item
  for(const label of path){item=rows.find(row=>row.label===label);expect(item,label).toBeDefined();expect(item.disabled).toBe(false);rows=item.children}
  await fixture.act(async()=>menu.resolve(item.id))
 }
 return {workspace,choose}
}

it('freezes the facts of a saved research study through More → Mind map → Detailed and renders its result',async()=>{
 const sessionId='saved-mind',panel=HOME_WORKBENCH_PANELS.find(p=>p.role==='analysis'),directory=HOME_WORKBENCH_PANELS.find(p=>p.role==='directory'),watch=HOME_WORKBENCH_PANELS.find(p=>p.tab==='documents'&&p.role==='watchlist')
 const nodes=[watch,directory,panel].map(p=>studyCard(sessionId,p))
 nodes[0].containerSpec.selectedSymbol='SZ:000858'
 for(const node of nodes.slice(1))Object.assign(node.containerSpec,{security:'000858',reportKind:'quarter'})
 const {workspace,choose}=await openSaved(sessionId,nodes),id=nodes[2].id
 await choose(id,['思维导图','详细'])
 expect(()=>fixture.bundle.researchGenerationSources(workspace.getSnapshot(),[id])).not.toThrow()
 expect(fixture.document.body.textContent).not.toContain("Cannot read properties of undefined (reading 'map')")
 expect(fixture.generation.generate).toHaveBeenCalledWith(expect.objectContaining({kind:'mind-map',detail:'detailed',selectedNodeIds:[id]}))
 const target=workspace.getSnapshot().artifacts.find(n=>n.kind==='generated-mind-map')
 expect(target.generationSources).toHaveLength(1)
 expect(target.generationSources[0]).toMatchObject({id,text:expect.stringContaining('五粮液 · 2026年第一季度报告')})
 expect(target.generationSources[0].text).toContain('2026-04-30')
 expect(target.generationSources[0].text).toContain('#page=')
 await fixture.act(()=>{
  workspace.attachGenerationTask(target.id,{taskId:'map-task',canvasNodeId:target.id,state:'running',lastSeq:0})
  workspace.applyGenerationInspection(target.id,{taskId:'map-task',canvasNodeId:target.id,state:'completed',lastSeq:1,events:[],finalOutput:'# 五粮液一季报\n- 披露事实\n  - 比较基期已更正'})
 })
 expect(fixture.host.querySelector('[data-research-mind-map]')?.textContent).toContain('比较基期已更正')
},20000)

it('restores each of the 15 saved component requirements, exposes the original settings editor and preserves custom text and other boards',async()=>{
 const sessionId='saved-prompts',nodes=HOME_WORKBENCH_PANELS.map(p=>studyCard(sessionId,p)),own='先看我选择的经营指标，再比较现金流。'
 nodes[2].containerPrompt=own
 delete nodes[3].containerPrompt
 nodes[4].containerPrompt=''
 nodes[5].containerPrompt='   \n\t'
 nodes[6].containerPrompt='白酒龙头 · '+HOME_WORKBENCH_PANELS[6].title
 const other=studyCard('unrelated',HOME_WORKBENCH_PANELS[2])
 nodes.push(other)
 const {workspace,choose}=await openSaved(sessionId,nodes)
 const live=workspace.getSnapshot().artifacts,content=id=>live.find(node=>node.id===id)?.containerPrompt
 expect(live).toHaveLength(16)
 expect(content(other.id)).toBe(other.containerPrompt)
 expect(content(nodes[2].id)).toBe(own)
 for(const [index,panel] of HOME_WORKBENCH_PANELS.entries()){
  expect(panel.prompt?.length??0,panel.role).toBeGreaterThan(25)
  expect(content(nodes[index].id)).toBe(index===2?own:panel.prompt)
 }
 expect(new Set(HOME_WORKBENCH_PANELS.map(p=>p.prompt)).size).toBe(15)
 for(const index of [1,2,3]){
  await choose(nodes[index].id,['组件设置','编辑需求'])
  const dialog=fixture.host.querySelector('[role=dialog][aria-label="编辑需求"]')
  expect(dialog.querySelector('textarea').value).toBe(content(nodes[index].id))
  expect(dialog.querySelector('[data-home-guide-prompt-source]')?.textContent).toBe(index===2?undefined:'依据演示规格编写')
  await fixture.event('click',dialog.querySelector('[data-research-container-cancel]'))
 }
 await choose(nodes[3].id,['组件设置','编辑需求'])
 const editor=fixture.host.querySelector('[role=dialog] textarea'),edited='展示我选择的年度营业收入和归母净利润。'
 Object.getOwnPropertyDescriptor(fixture.win.HTMLTextAreaElement.prototype,'value').set.call(editor,edited)
 await fixture.event('input',editor)
 expect(fixture.host.querySelector('[data-home-guide-prompt-source]')).toBeNull()
 await fixture.event('click',fixture.host.querySelector('[role=dialog] [data-research-container-submit]'))
 expect(fixture.generation.generate).toHaveBeenCalledWith(expect.objectContaining({targetNodeId:nodes[3].id,prompt:edited}))
 expect(workspace.persist()).toBe(true)
 expect(new fixture.bundle.ResearchWorkspaceRegistry(fixture.win.localStorage).for(sessionId).getSnapshot().artifacts.map(n=>n.containerPrompt)).toEqual(live.map(n=>n.id===nodes[3].id?edited:n.containerPrompt))
},45000)

it('keeps the actual watchlist-guide smart prompt and recovers only the guide-owned component library cards',async()=>{
 const session='saved-watchlist',owner='home-guide:'+session,roles=['indices','watchlist','quote','news','announcements','calendar','smart']
 const nodes=roles.map((role,i)=>legacyCard('guide-'+i,i===5?{type:'calendar-tool',version:1,title:'日历'}:i===6?HOME_BOARD_SMART_ARTIFACT:financialWidgetDefaults(role),i===5?'个人日历工具':i===6?'':'固定金融组件',owner,i))
 nodes.push(legacyCard('own-quote',financialWidgetDefaults('quote'),'固定金融组件','unrelated',2))
 const starter=starterWatchlistDocument(session).artifacts.find(n=>n.containerSpec.widget==='quote')
 nodes.push(starter)
 const {workspace,choose}=await openSaved(session,nodes),restored=workspace.getSnapshot().artifacts
 expect(restored[6].containerPrompt).toBe(HOME_BOARD_SMART_PROMPT)
 expect(restored[7].containerPrompt).toBe('固定金融组件')
 expect(restored.find(n=>n.id===starter.id).containerPrompt).toBe(starter.containerPrompt)
 for(const node of restored.slice(0,6))expect(node.containerPrompt.length).toBeGreaterThan(20)
 await choose(nodes[1].id,['组件设置','编辑需求'])
 expect(fixture.host.querySelector('[role=dialog] textarea').value).toBe(restored[1].containerPrompt)
 await fixture.event('click',fixture.host.querySelector('[role=dialog] [data-research-container-cancel]'))
 await choose(nodes[6].id,['组件设置','编辑需求'])
 expect(fixture.host.querySelector('[data-home-guide-prompt-source]')?.textContent).toBe('演示中输入的原始需求')
},20000)
