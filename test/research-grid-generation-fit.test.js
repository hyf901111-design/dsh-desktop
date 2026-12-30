import {createRequire} from 'node:module'
import {runInNewContext} from 'node:vm'
import {expect,it} from 'vitest'
import {createResearchGrid} from '../packages/dsh-research-task-runtime/research-grid.js'
import {createWorkbenchGridState} from '../scripts/lib/research-grid-state.mjs'
import {researchOptimalDimensions} from '../packages/dsh-research-task-runtime/bento-layout.js'
const {measureWorkbenchContents}=createRequire(import.meta.url)('../scripts/lib/research-grid-ui.mjs')
it('shows completed results before tall failed workbench cards without changing saved frames',()=>{
 const state=createWorkbenchGridState(null,'workbench-result-order');state.enable(1120)
 const panel=(id,status,options={})=>({id,kind:'generated-container',workbenchId:'workbench',workbenchIndex:0,width:1080,height:600,generationStatus:status,...options})
 const chart=panel('chart','completed',{workbenchIndex:1,containerSpec:{type:'chart',title:'趋势图'}})
 const fail=panel('main','running')
 let original={files:[],artifacts:[fail,chart],viewport:{y:0}}
 const first=state.reconcile(original), before=state.document(first)
 const ended=state.reconcile({...first,artifacts:first.artifacts.map(n=>n.id===fail.id?{...n,generationStatus:'failed'}:n)})
 const [failure,result]=ended.artifacts
 expect(result.y).toBeLessThan(failure.y)
 expect(failure.height).toBeLessThanOrEqual(185)
 expect(state.document(ended).artifacts.map(({id,x,y,width,height})=>({id,x,y,width,height})))
  .toEqual(before.artifacts.map(({id,x,y,width,height})=>({id,x,y,width,height})))
})

it('never measures a generation placeholder as content while arranging repeatedly',()=>{
 const measure=runInNewContext('('+measureWorkbenchContents.toString()+')',{researchOptimalDimensions,researchCandleTemplate:()=>false,CSS:{escape:id=>id}})
 const root={querySelector(){throw Error('placeholder DOM must not participate in content measurement')}}
 const grid=createResearchGrid(),width=1000
 let node={id:'pending',kind:'generated-container',generationStatus:'running',width:480,height:1300}
 let cells=[{id:node.id,x:0,y:0,w:40,h:54}]
 let previous
 for(let i=0;i<5;i++){
  const measured=measure(root,[node]);cells=grid.arrange([{...node,preferred:measured.get(node.id)}],cells,width,700,'standard')
  node=grid.project([node],cells,width)[0]
  if(previous)expect(cells).toEqual(previous)
  previous=structuredClone(cells)
 }
 expect(node.height).toBeLessThan(500)
})

it('keeps an auto-fitted native baseline through disclosure open and close instead of restoring the old placeholder',()=>{
 const state=createWorkbenchGridState(null,'completion-disclosure');state.enable(1000)
 const spec={version:1,type:'chart',title:'真实数据',labels:['A'],series:[{name:'值',values:[1]}]}
 let snap=state.reconcile({files:[],artifacts:[{id:'done',kind:'generated-container',containerSpec:spec,width:980,height:1300,generationStatus:'completed'}],viewport:{y:0}})
 const saved=state.document(snap),width=snap.artifacts[0].width,key=JSON.stringify(spec)
 const fit=value=>state.contentHeight('done',{native:true,contentKey:key,width,...value})
 fit({height:320,layoutFit:true});snap=state.reconcile(snap);const base=snap.artifacts[0].height
 expect(base).toBeLessThan(400)
 fit({height:0,extraHeight:0,disclosureOpen:false});snap=state.reconcile(snap);expect(snap.artifacts[0].height).toBe(base)
 fit({height:100,extraHeight:100,disclosureOpen:true});snap=state.reconcile(snap);expect(snap.artifacts[0].height).toBeGreaterThanOrEqual(base+80)
 fit({height:0,extraHeight:0,disclosureOpen:false});snap=state.reconcile(snap);expect(snap.artifacts[0].height).toBe(base)
 expect(state.document(snap)).toEqual(saved)
})

it('keeps a resized mind map in its own scroll area and reserves just the newly opened note across width changes',()=>{
 const state=createWorkbenchGridState(null,'mind-map-disclosure')
 state.enable(1060)
 const spec={version:1,type:'mind-map',content:'# 职责\n- 甲\n- 乙',note:'两行\n说明'}
 let snap=state.reconcile({files:[],artifacts:[{id:'map',kind:'generated-container',containerSpec:spec,width:960,height:780,generationStatus:'completed'}],viewport:{y:0}})
 const render=()=>{snap=state.reconcile(snap);return snap.artifacts[0].height}
 const fit=(open,full)=>{
  state.contentHeight('map',{native:true,contentKey:JSON.stringify(spec),width:snap.artifacts[0].width,height:full,extraHeight:open?66:0,disclosureOpen:open,layoutFit:true})
  return render()
 }
 state.set(state.get().map(cell=>({...cell,h:18})))
 const closed=render(),saved=state.get()
 for(const width of [1060,920,1060]){
  state.enable(width)
  const base=render()
  const expanded=fit(true,2400)
  expect(expanded-base).toBeGreaterThanOrEqual(66)
  expect(expanded-base).toBeLessThan(66+createResearchGrid().metrics(width).rowStep)
  expect(fit(true,2400)).toBe(expanded)
  expect(fit(false,2334)).toBe(base)
 }
 expect(render()).toBe(closed)
 expect(state.get()).toEqual(saved)
 state.clearContentOverrides()
 expect(fit(false,910)).toBeGreaterThanOrEqual(910)
})

it('holds automatic workbench heights only until the rest of the same plan settles',()=>{
 const state=createWorkbenchGridState(null,'completion-batch');state.enable(1000)
 const spec={version:1,type:'chart',title:'进度',labels:['A'],series:[{name:'值',values:[1]}]}
 const node=(id,workbenchId,workbenchIndex)=>({id,kind:'generated-container',workbenchId,workbenchIndex,width:460,height:620,generationStatus:'running'})
 let snap=state.reconcile({files:[],artifacts:[node('first','plan',0),node('second','plan',1),node('other','independent',0)],viewport:{y:0}})
 const finish=id=>{snap=state.reconcile({...snap,artifacts:snap.artifacts.map(n=>n.id===id?{...n,generationStatus:'completed',containerSpec:spec}:n)})}
 const frame=()=>snap.artifacts.find(n=>n.id==='first')
 const initial=frame().height
 finish('first')
 state.contentHeight('first',{native:true,contentKey:JSON.stringify(spec),width:frame().width,height:210,layoutFit:true})
 snap=state.reconcile(snap)
 expect(frame().height).toBe(initial)
 finish('second')
 expect(frame().height).toBeLessThan(initial)
 expect(snap.artifacts.find(n=>n.id==='other').generationStatus).toBe('running')
})
