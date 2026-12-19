import {createHash} from 'node:crypto'
import type {CapabilityHandler} from '../../../packages/dsh-research-task-runtime/client-capabilities'
import type {ScheduledTask,TaskInput,WorkspaceChoice} from '../../shared/scheduled-tasks'
import type {TaskBindingSelection,TaskWorkspaceCommand,TaskWorkspaceState} from '../../shared/management-workspace'
import {canChange,canFill,requireTarget,reviewAction, type ManagementDependencies} from './management-helpers'

export function taskRevision(task:ScheduledTask) {
  return createHash('sha256').update(JSON.stringify(task)).digest('hex').slice(0,24)
}
type Handlers={
  listSchedule:CapabilityHandler<'scheduled.list'>
  saveSchedule:CapabilityHandler<'scheduled.save'>
  toggleSchedule:CapabilityHandler<'scheduled.set_enabled'>
  scheduleWorkspace:CapabilityHandler<'scheduled.workspace'>
  scheduleAction:CapabilityHandler<'scheduled.action'>
}
const kind=(task:ScheduledTask)=>task.cloudGroupReminder?'group-reminder':task.watch?'watch':task.component?'component':
  task.messagingDelivery?'messaging':task.groupOrigin?'group':'task'
const selection=(task?:TaskInput)=>task?.integrationBindings?.map(({entityId,kind,bindingRevision,toolIds,allowWrite})=>
  ({entityId,kind,revision:bindingRevision,toolIds,allowWrite}))??[]

export function scheduledCapabilities(deps:ManagementDependencies,instruction:string,current:()=>boolean):Handlers {
  const check=(signal?:AbortSignal)=>{
    signal?.throwIfAborted()
    if(!current())throw Error('应用或会话已切换，请重新选择。')
  }
  const workspace=async(command:TaskWorkspaceCommand,signal?:AbortSignal)=>{
    check(signal)
    if(!deps.workspace)throw Error('定时任务工作区暂不可用。')
    const state=await deps.workspace({...command,app:'scheduled'},signal) as TaskWorkspaceState
    check(signal)
    return state
  }
  const taskList=async(signal?:AbortSignal)=>{
    check(signal)
    const tasks=await deps.tasks('list') as ScheduledTask[]
    check(signal)
    return tasks
  }
  const target=async(id:string,version:string|undefined,signal?:AbortSignal,selectedDraftId?:string)=>{
    const tasks=await taskList(signal)
    const task=tasks.find(t=>t.id===id)
    if(!task||taskRevision(task)!==version)throw Error('任务已发生变化，请重新读取列表。')
    const selected=deps.workspace && /当前|选中|这个|这项|此任务|\b(?:selected|current|this)\b/iu.test(instruction)
      ? (await workspace({action:'inspect'},signal)).selectedId:undefined
    requireTarget(instruction,id,tasks,selectedDraftId??selected)
    return task
  }
  const capabilities=async(signal?:AbortSignal)=>{
    check(signal)
    const reply=await deps.integrations({type:'snapshot'})
    check(signal)
    if(reply.type!=='snapshot'||!reply.snapshot.taskCapabilities)throw Error('任务授权信息暂不可用。')
    return reply.snapshot.taskCapabilities
  }
  const approvedBindings=async(requests:TaskBindingSelection[],workspaceId:string,signal?:AbortSignal)=>{
    const available=await capabilities(signal)
    const summary:string[]=[]
    const bindings=requests.map(request=>{
      const cap=available.find(c=>c.entityId===request.entityId && c.kind===request.kind)
      if(!cap?.available || cap.revision!==request.revision || cap.workspaceIds && !cap.workspaceIds.includes(workspaceId))
        throw Error('任务能力版本或工作区授权已变化，请重新查看。')
      const tools=request.toolIds.map(id=>{
        const tool=cap.tools.find(t=>t.id===id)
        if(!tool?.allowed||tool.unavailableReason)throw Error('所选工具不可用或未授权。')
        return tool
      })
      const write=tools.some(t=>t.effect!=='read')
      if(write && request.allowWrite!==true)throw Error('涉及写入的工具需要明确批准。')
      summary.push(cap.name+(tools.length?' · '+tools.map(t=>t.name+' ('+t.effect+')').join('、'):''))
      return {entityId:cap.entityId,kind:cap.kind,bindingRevision:cap.revision,toolIds:request.toolIds,
        schemaDigests:Object.fromEntries(tools.map(tool=>[tool.id,tool.schemaDigest])),allowWrite:write}
    })
    return {bindings,summary}
  }
  return {
    async listSchedule({id,includeCapabilities},_context,signal) {
      const tasks=await taskList(signal)
      const workspaces=id?[]:await deps.tasks('workspaces') as WorkspaceChoice[]
      const caps=includeCapabilities?await capabilities(signal):undefined
      check(signal)
      return {status:'succeeded',data:{
        tasks:tasks.filter(task=>!id||task.id===id).map(task=>({
          id:task.id,title:task.title,state:task.state,nextRun:task.nextRun,schedule:task.schedule,kind:kind(task),
          notification:task.notification,workspaceId:task.workspaceId,revision:taskRevision(task),editable:true,
          ...(id && {prompt:task.prompt,bindings:selection(task),target:task.messagingDelivery?.targetName??task.component?.title,
            watch:task.watch&&{symbols:task.watch.symbols,thresholdPercent:task.watch.thresholdPercent},
            hasResult:!!task.sessionId,runs:task.runs.slice(0,30).map(({id,startedAt,finishedAt,status,error,watchResult})=>
              ({id,startedAt,finishedAt,status,error:error?.slice(0,300),summary:watchResult?.summary?.slice(0,400)}))})
        })),
        ...(caps && {capabilities:caps.map(({entityId,kind,name,revision,workspaceIds,available,tools})=>
          ({entityId,kind,name,revision,workspaceIds,available,tools:tools.map(({id,name,allowed,effect})=>({id,name,allowed,effect}))}))}),
        workspaces:workspaces.map(({workspaceId,title})=>({workspaceId,title})),
        now:new Date().toISOString(),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone
      }}
    },
    async scheduleWorkspace(args,_context,signal){
      if(['new','fill'].includes(args.action)&&!canFill(instruction,/建|填|改|设|调|编辑|草稿|安排|\b(?:new|draft|change|set|edit|fill|create)\b/iu))
        throw Error('请明确要填写的任务内容。')
      if(args.action==='result'&&!canChange(instruction,/打开|查看|跳转|转到|\b(?:show|open|view)\b/iu))
        throw Error('请明确要打开的任务结果。')
      return {status:'succeeded',data:await workspace(args,signal)}
    },
    async toggleSchedule({id,revision,enabled},_context,signal) {
      if(!canChange(instruction,enabled?/启用|开启|打开|恢复|继续执行|\b(?:enable|resume|turn on)\b/iu:
        /停用|禁用|暂停|关闭|关掉|\b(?:disable|pause|turn off)\b/iu))throw Error('请明确要启用或暂停的任务。')
      const task=await target(id,revision,signal)
      if(task.state==='completed')throw Error('已完成的任务需要先修改执行时间。')
      check(signal)
      if((task.state==='enabled')!==enabled)await deps.tasks(enabled?'resume':'pause',{id,expectedRevision:revision},current)
      const saved=(await taskList(signal)).find(item=>item.id===id)
      if(!saved||saved.state!==(enabled?'enabled':'paused'))throw Error('任务状态未确认，请刷新列表。')
      deps.changed('scheduled')
      return {status:'succeeded',data:{id,title:saved.title,state:saved.state,revision:taskRevision(saved)}}
    },
    async scheduleAction({id,revision,action},_context,signal){
      const run=action==='run'
      if(!canChange(instruction,run?/(?:立即|现在|马上|手动).{0,20}(?:运行|执行|跑)|执行一次|运行一次|跑一[遍次]|重试|\b(?:run|retry|execute)\b/iu:
        /删除|删掉|移除|\b(?:delete|remove)\b/iu))throw Error('请明确要执行的任务操作。')
      const task=await target(id,revision,signal)
      const detail=task.title+(task.messagingDelivery?'\n将向「'+task.messagingDelivery.targetName+'」发送消息。':
        task.cloudGroupReminder?'\n这是群聊提醒。':'')+'\n'+task.prompt.slice(0,500)
      if(!await reviewAction(deps,current,signal,{title:run?'立即运行此任务？':'永久删除此任务？',detail,
        accept:run?'立即运行':'删除任务',danger:!run}))return {status:'cancelled'}
      const verified=await target(id,revision,signal)
      check(signal)
      await deps.tasks(action,{id,expectedRevision:revision},current)
      check(signal)
      deps.changed('scheduled')
      const after=(await taskList(signal)).find(t=>t.id===id)
      if(!run && after)throw Error('未确认任务删除结果，请刷新列表。')
      return {status:'succeeded',data:{id,title:verified.title,action,...(run&&{status:after?.runs[0]?.status??'submitted'})}}
    },
    async saveSchedule(args,_context,signal) {
      const {id,revision:version,draftRevision,bindings,title,prompt,workspaceId,notification,...changes}=args
      if(!canChange(instruction,id?/改|调整|更新|重命名|保存|授权|绑定|取消授权|\b(?:change|rename|update|edit|save|bind)\b/iu:
        /创建|新建|新增|添加|设[置定]|安排|提醒我|保存|\b(?:create|schedule|add|set up|save)\b/iu))
        throw Error('请先明确要创建或修改的任务。')
      const form=deps.workspace?await workspace({action:'inspect'},signal):undefined
      if(draftRevision && (!form?.draft||form.revision!==draftRevision||form.selectedId!==id))throw Error('任务草稿已变化，请重新查看。')
      if(!draftRevision && form?.dirty && form.selectedId===id)throw Error('当前任务有未保存的输入，请读取表单并使用 draftRevision。')
      const previous=id?await target(id,version,signal,draftRevision?form?.selectedId:undefined):undefined
      const draft=draftRevision?form!.draft:undefined
      const schedule={...draft?.schedule,...changes}
      const frequency=schedule.frequency??previous?.schedule.frequency
      const fresh=!previous||frequency!==previous.schedule.frequency
      const resolvedTitle=title??draft?.title??previous?.title
      const resolvedPrompt=prompt??draft?.prompt??previous?.prompt
      const space=workspaceId??draft?.workspaceId??previous?.workspaceId
      if((!id && version)||!frequency||!resolvedTitle||!resolvedPrompt||space===undefined||(!previous&&!space)||
        (fresh && ((frequency!=='interval'&&!schedule.time&&!previous?.schedule.time)||
          (frequency==='once'&&!schedule.date)||(frequency==='weekly'&&schedule.weekday===undefined)||
          (frequency==='interval'&&!schedule.intervalMinutes))))throw Error('请补充任务内容、工作区和明确的执行时间。')
      const special=previous && kind(previous)!=='task' && kind(previous)!=='group'
      if(previous && ((special && space!==previous.workspaceId) || (previous.watch && resolvedPrompt!==previous.prompt) ||
        (previous.messagingDelivery && resolvedPrompt!==previous.prompt) || (previous.cloudGroupReminder && notification!==undefined)))
        throw Error('此任务的执行对象或专用规则不能在这里更改。')
      const input:TaskInput={
        title:resolvedTitle,prompt:resolvedPrompt,workspaceId:space,
        notification:notification??draft?.notification??previous?.notification??'always',
        integrationBindings:previous?.integrationBindings??[],
        schedule:{time:'09:00',weekday:1,date:new Date().toISOString().slice(0,10),
          timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,...previous?.schedule,...schedule,frequency},
        ...(previous?.component&&{component:previous.component}),...(previous?.watch&&{watch:previous.watch}),
        ...(previous?.messagingDelivery&&{messagingDelivery:previous.messagingDelivery}),
        ...(previous?.groupOrigin&&{groupOrigin:previous.groupOrigin}),...(previous?.cloudGroupReminder&&{cloudGroupReminder:true})
      }
      const grants=bindings??draft?.bindings
      if(grants && JSON.stringify(grants)!==JSON.stringify(selection(previous))){
        if(special)throw Error('该类任务不支持更改工具授权。')
        const {bindings:approved,summary}=await approvedBindings(grants,space,signal)
        if(!await reviewAction(deps,current,signal,{title:'确认定时任务的工具权限？',
          detail:input.title+'\n'+(summary.join('\n')||'移除全部任务工具授权'),accept:'保存任务和授权'}))return {status:'cancelled'}
        input.integrationBindings=approved
      }
      if(previous?.cloudGroupReminder || previous?.messagingDelivery){
        if(!await reviewAction(deps,current,signal,{title:'确认更新消息任务？',detail:input.title+'\n'+input.prompt.slice(0,500),accept:'确认更新'}))
          return {status:'cancelled'}
      }
      if(draftRevision && (await workspace({action:'inspect'},signal)).revision!==draftRevision)throw Error('任务草稿已变化。')
      check(signal)
      const saved=await deps.tasks('save',{id,input,expectedRevision:version},current) as ScheduledTask
      check(signal)
      if(!saved?.id)throw Error('未确认任务保存结果。')
      deps.changed('scheduled',{id:saved.id,draftRevision})
      return {status:'succeeded',data:{id:saved.id,title:saved.title,state:saved.state,schedule:saved.schedule,revision:taskRevision(saved)}}
    }
  }
}
