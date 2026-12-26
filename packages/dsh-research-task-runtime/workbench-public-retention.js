// Public-source workbench cards can finish before the first canvas is
// opened. Keep their validated data with the plan, independently of the
// bounded list of research jobs. Never retain executable markup or tools.
import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {acceptArtifactOutput} from './artifact-output.js'
import {readTemplateModel} from './component-template-registry.js'
import {composeOutput,panelComposition} from './workbench-composition.js'
import {validatePublicDataPanel} from './workbench-public-data.js'

function eligible(plan,panel){
 return plan.ready===true&&!plan.canvasSessionId&&plan.dataMode!=='simulated'&&
  typeof plan.parentSessionId==='string'&&plan.parentSessionId.length>0&&
  panel.publicData&&panel.taskId&&!panel.error&&!panel.prepared&&!panel.artifact
}

function identity(plan,panel,model,partial){
 return createHash('sha256').update(JSON.stringify([plan.id,plan.parentSessionId,panel.nodeId,
  panel.taskId,panel.title,panel.type,panel.prompt,panel.publicData,model,partial])).digest('hex')
}

function capture(plan,panel,task){
 if(!task||task.state!=='completed'||task.kind!=='container'||!task.publicData||
    task.taskId!==panel.taskId||task.parentSessionId!==plan.parentSessionId||
    task.canvasNodeId!==panel.nodeId||task.title!==panel.title||task.type!==panel.type||
    task.publicDataPrompt!==panel.prompt||!isDeepStrictEqual(task.publicData,panel.publicData))return
 try{
  const spec=JSON.parse(task.finalOutput)
  if(spec.type!=='html')return
  const parsed=readTemplateModel(spec)
  if(!parsed?.data||!['market','reports','news','table','chart','kpi'].includes(parsed.data.type))return
  const model={templateId:parsed.templateId,data:parsed.data,...(parsed.reading&&{reading:parsed.reading})}
  if(JSON.stringify(model).length>512000)return
  const partial=task.deliveryStatus==='partial'?{deliveryStatus:'partial',recoveryMode:task.recoveryMode,
   unmetRequirements:task.unmetRequirements}:undefined
  return {digest:identity(plan,panel,model,partial),model,...(partial&&{partial})}
 }catch{/* Older HTML without a usable model cannot be replayed. */}
}

export function retainPublicResults(plans,tasks){
 if(!tasks)return false
 let changed=false
 for(const plan of plans){
  for(const panel of plan.panels){
   if(!eligible(plan,panel)||plan.publicResults?.[panel.nodeId])continue
   const saved=capture(plan,panel,tasks.get(panel.taskId))
   if(!saved)continue
   plan.publicResults??={}
   plan.publicResults[panel.nodeId]=saved
   changed=true
  }
 }
 return changed
}

export function savedPublicResult(plan,panel){
 const saved=plan.publicResults?.[panel.nodeId]
 if(!saved||!eligible(plan,panel))return
 try{
  const {model,partial,digest}=saved
  if(digest!==identity(plan,panel,model,partial))return
  const output=acceptArtifactOutput(JSON.stringify(model.data))
  if(!output)return
  const preparedOutput=composeOutput(output,model.reading)
  const checked=readTemplateModel(JSON.parse(preparedOutput))
  if(checked?.templateId!==model.templateId||!isDeepStrictEqual(checked.data,model.data)||
     !isDeepStrictEqual(checked.reading,model.reading))return
  return {preparedOutput,...(partial&&{preparedDelivery:partial})}
 }catch{/* Keep the explicit retry route if a renderer no longer supports this model. */}
}

// Only a user retry with the unchanged original instruction can restart a
// missing source task. Merely listing plans must never fetch or bind data.
export function expiredPublicRequest(plans,tasks,sessionId,nodeId,requirement){
 if(!tasks||typeof nodeId!=='string'||!requirement)return
 const id=nodeId.slice(0,nodeId.lastIndexOf('-'))
 const matches=plans.filter(p=>p.id===id&&p.parentSessionId===sessionId)
 if(matches.length!==1)return
 const plan=matches[0],panels=plan.panels.filter(p=>p.nodeId===nodeId)
 if(!plan.applied||panels.length!==1)return
 const panel=panels[0]
 if(!eligible(plan,panel)||panel.prompt!==requirement||tasks.has(panel.taskId))return
 for(const task of tasks.values())
  if(task.parentSessionId===sessionId&&task.canvasNodeId===nodeId)return
 const publicData=validatePublicDataPanel(panel.publicData,panel.type)
 return {title:panel.title,type:panel.type,publicData,publicDataPrompt:panel.prompt,prompt:panel.prompt,
  reading:panelComposition(panel,plan.originalRequest,plan.panels)}
}
