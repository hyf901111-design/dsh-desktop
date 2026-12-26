import {readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import {validateWorkbench} from '../packages/dsh-research-task-runtime/workbench-plan.js'
import {captureWorkbenchObservedSources} from '../packages/dsh-research-task-runtime/workbench-observed-sources.js'
import {preserveWorkbenchRefreshPreference} from '../packages/dsh-research-task-runtime/component-refresh-policy.js'
import {expandWorkbenchBindings} from '../packages/dsh-research-task-runtime/workbench-bindings.js'

// Unedited submissions and source receipts stay on the machine that ran
// the private board. Don't substitute a generated series or a fake tool.
function readReceipt(file){
 const {events,request,schemas,submitted}=JSON.parse(readFileSync(file,'utf8'))
 const messageId=events.find(e=>e.type==='user/message').data.id
 const observed=captureWorkbenchObservedSources({session:{events},messageId,schemas})
 const reader=schemas.find(t=>t.name==='public_data_query')
 const expand=(value=submitted)=>({...expandWorkbenchBindings(value,request,observed,reader),originalRequest:request})
 return {submitted,request,observed,reader,schemas,events,expand}
}
const annual=process.env.EWORK_VERIFY_ANNUAL_HANDOFF
it.runIf(annual)('keeps the complete reported annual commentary with three bound panels and never starts a child for prose',()=>{
 const {submitted,request,observed,expand}=readReceipt(annual)
 expect(observed).toHaveLength(1)
 const index=submitted.panels.findIndex(p=>p.type==='markdown')
 const source=submitted.panels[index]
 const text=source.content.text
 const input=preserveWorkbenchRefreshPreference(expand(),request)
 const plan=validateWorkbench(input,{recoverPreparedArtifacts:true})
 expect(plan.panels.filter(p=>p.publicData)).toHaveLength(3)
 expect(plan.panels[index].artifact).toMatchObject({type:'markdown',content:text})
 expect(plan.panels[index].prompt).toContain(source.title)
 expect(plan.panels[index].prompt).not.toContain('undefined')
 const {content,...empty}=source
 const withoutBody=preserveWorkbenchRefreshPreference({...input,panels:[empty]},request)
 expect(()=>validateWorkbench(withoutBody)).toThrow(/prompt/u)
 expect(text.match(/^\|\s*20\d{2}\s*\|/gmu)).toHaveLength(13)
 const compile=content=>validateWorkbench({...input,panels:input.panels.map((p,i)=>i===index?{...p,content}:p)}).panels[index].artifact
 for(const alias of ['body','markdown','text'])expect(compile({[alias]:text}).content).toBe(text)
 for(const other of ['body','markdown','rows','metrics','visualization','unrecognized']){
  expect(()=>compile({text,[other]:text})).toThrow()
 }
 expect(()=>compile({text:'  '})).toThrow()
})
