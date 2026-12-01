import {afterEach,expect,it,vi} from 'vitest'
import {financialClientFixture} from './helpers/financial-widget-client-fixture.js'

let fixture
afterEach(async()=>{await fixture?.dispose();fixture=undefined})

function panels(...ids){
 return ids.map((nodeId,index)=>({nodeId,title:nodeId,prompt:'固收数据',x:0,y:index*280,width:400,height:240,pending:true}))
}

function completed(panel){
 return {...panel,taskId:'task-'+panel.nodeId,preparedOutput:JSON.stringify({version:1,type:'markdown',title:'生成结果',content:'固收结果'})}
}

it('lets the rest of a workbench finish after removing and editing cards, then restores a removed result on undo',async()=>{
 fixture=await financialClientFixture()
 const {workspace:w,act}=fixture
 const plan={id:'fixed-income-concurrent',createdAt:Date.now(),panels:panels('delete-card','edit-card','other-card')}
 plan.panels[0].taskId='task-delete-card'
 const cancel=vi.fn()
 const node=id=>w.getSnapshot().artifacts.find(item=>item.id===id)
 let positionBefore
 await act(()=>{
  w.setGenerationCancelSink(cancel)
  expect(w.applyWorkbench(plan)).toBe(true)
  expect(w.renameNode('edit-card','用户标题')).toBe(true)
  positionBefore=[node('edit-card').x,node('edit-card').y]
  const cells=w.getWorkbenchCells()
  const bottom=Math.max(...cells.map(cell=>cell.y+cell.h))
  expect(w.applyWorkbenchCells(cells.map(cell=>cell.id==='edit-card'?{...cell,y:bottom+2}:cell),true)).toBe(true)
  w.removeNodes(['delete-card'])
 })
 expect(cancel).not.toHaveBeenCalled()
 const {x,y}=node('edit-card')
 expect([x,y]).not.toEqual(positionBefore)
 const ready={...plan,ready:true,panels:plan.panels.map(completed)}
 await act(()=>expect(w.applyWorkbench(ready)).toBe(true))
 expect(node('delete-card')).toBeUndefined()
 expect(node('edit-card')).toMatchObject({title:'用户标题',x,y,generationStatus:'completed'})
 expect(node('other-card')).toMatchObject({generationStatus:'completed'})
 const reopened=new fixture.bundle.ResearchWorkspaceRegistry(fixture.win.localStorage).for('financial-test')
 expect(reopened.applyWorkbench(ready)).toBe(true)
 expect(reopened.getSnapshot().artifacts.some(item=>item.id==='delete-card')).toBe(false)
 await act(()=>expect(w.undo()).toBe(true))
 expect(node('delete-card')).toMatchObject({generationStatus:'completed',generationTaskId:'task-delete-card'})
 expect(node('edit-card')).toMatchObject({title:'用户标题',generationStatus:'completed'})
 expect(node('other-card')).toMatchObject({generationStatus:'completed'})
 await act(()=>expect(w.redo()).toBe(true))
 expect(node('delete-card')).toBeUndefined()
 expect(cancel).not.toHaveBeenCalled()
})

it('applies new results while honoring deleted queued panels in the same plan',async()=>{
 fixture=await financialClientFixture()
 const {workspace:w,act}=fixture
 const plan={id:'fixed-income-late',createdAt:Date.now(),panels:panels('pending-delete','pending-keep')}
 const newPanel=panels('late-arrival')[0]
 await act(()=>{
  expect(w.applyWorkbench(plan)).toBe(true)
  w.removeNodes(['pending-delete'])
  expect(w.applyWorkbench({...plan,ready:true,panels:[...plan.panels,newPanel].map(completed)})).toBe(true)
 })
 expect(w.getSnapshot().artifacts.map(node=>[node.id,node.generationStatus])).toEqual([
  ['pending-keep','completed'],['late-arrival','completed']
 ])
})
