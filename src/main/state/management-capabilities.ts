import { createHash, randomUUID } from 'node:crypto'
import type { CapabilityHandler } from '../../../packages/dsh-research-task-runtime/client-capabilities'
import type { IntegrationCommand, IntegrationReply } from '../../shared/integration-ui'
import type { ScheduledTask, TaskInput, WorkspaceChoice } from '../../shared/scheduled-tasks'

export type TaskRequest = (method: 'list' | 'workspaces' | 'save' | 'pause' | 'resume', payload?: {id?: string;input?: TaskInput;expectedRevision?: string}, current?: () => boolean) => Promise<unknown>
type Dependencies = {
  tasks: TaskRequest
  integrations(command: IntegrationCommand): Promise<IntegrationReply>
  changed(app: 'scheduled' | 'integrations'): void
}
type Handlers = {
  listSchedule: CapabilityHandler<'scheduled.list'>
  saveSchedule: CapabilityHandler<'scheduled.save'>
  toggleSchedule: CapabilityHandler<'scheduled.set_enabled'>
  listIntegrations: CapabilityHandler<'integrations.list'>
  toggleIntegration: CapabilityHandler<'integrations.set_enabled'>
}
export function taskRevision(task: ScheduledTask) {
  return createHash('sha256').update(JSON.stringify(task)).digest('hex').slice(0,24)
}
const ordinary = (task: ScheduledTask) => !task.watch && !task.component && !task.messagingDelivery && !task.cloudGroupReminder && !task.groupOrigin
const canChange = (text: string, action: RegExp) =>
  !/别(?:动|改|开|关|停|启)|勿|禁止|哪些|几个|多少|为什么|是否|有没有|怎么|如何|能否介绍|仅查看|只读|只看|不[要用需修改开关启停]|先问|先询问|(?:了吗|了没|有吗)[？?]?$|\b(?:what|which|why|how|do not|don't|read.only|just list|ask me first)\b/iu.test(text) && action.test(text)
const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/gu,'')
function requireTarget(text: string, id: string, items: {id:string; title:string}[]) {
  const instruction = normalize(text)
  const matches = items.filter(item => !!item.title && instruction.includes(normalize(item.title)))
  if (instruction.includes(normalize(id)) || (matches.length === 1 && matches[0]?.id === id) ||
      (items.length === 1 && /这[个项条]|唯一|仅有|the only/iu.test(text))) return
  throw Error('请明确指定目标名称或标识，再进行修改。')
}

export function managementCapabilities(deps: Dependencies, instruction: string, current: () => boolean): Handlers {
  const check = (signal?: AbortSignal) => {
    signal?.throwIfAborted()
    if (!current()) throw Error('应用或会话已切换，请重新选择。')
  }
  const taskList = async (signal?: AbortSignal) => {
    check(signal)
    const tasks = await deps.tasks('list') as ScheduledTask[]
    check(signal)
    return tasks
  }
  const target = async (id: string, version?: string, signal?: AbortSignal) => {
    const tasks = await taskList(signal)
    const task = tasks.find(item => item.id === id)
    if (!task || version !== taskRevision(task)) throw Error('任务已发生变化，请重新读取列表。')
    requireTarget(instruction, id, tasks)
    return task
  }
  const plugins = async (signal?: AbortSignal) => {
    check(signal)
    const reply = await deps.integrations({type:'snapshot'})
    check(signal)
    if (reply.type !== 'snapshot') throw Error('插件列表暂不可用。')
    return reply.snapshot.rows
  }
  const requireToggle = (enabled: boolean) => {
    if (!canChange(instruction, enabled ? /启用|开启|打开|恢复|继续执行|\b(?:enable|resume|turn on)\b/iu
      : /停用|禁用|暂停|关闭|关掉|\b(?:disable|pause|turn off)\b/iu)) throw Error('请明确要启用或暂停的项目。')
  }
  return {
    async listSchedule({id}, _context, signal) {
      const tasks = await taskList(signal)
      const workspaces = id ? [] : await deps.tasks('workspaces') as WorkspaceChoice[]
      check(signal)
      return {status:'succeeded', data:{
        tasks:tasks.filter(item => !id || item.id === id).map(task => ({
          id:task.id, title:task.title, state:task.state, nextRun:task.nextRun, schedule:task.schedule,
          notification:task.notification, workspaceId:task.workspaceId, revision:taskRevision(task), editable:ordinary(task),
          ...(id && {prompt:task.prompt})
        })),
        workspaces:workspaces.map(({workspaceId,title}) => ({workspaceId,title})),
        now:new Date().toISOString(), timezone:Intl.DateTimeFormat().resolvedOptions().timeZone
      }}
    },
    async toggleSchedule({id,revision:version,enabled}, _context, signal) {
      requireToggle(enabled)
      const task = await target(id,version,signal)
      if (task.cloudGroupReminder) throw Error('群聊提醒请在对应会话中修改。')
      if (task.state === 'completed') throw Error('已完成的任务需要先修改执行时间。')
      check(signal)
      if ((task.state === 'enabled') !== enabled) await deps.tasks(enabled ? 'resume' : 'pause',{id,expectedRevision:version},current)
      const saved = (await taskList(signal)).find(item => item.id === id)
      if (!saved || saved.state !== (enabled ? 'enabled' : 'paused')) throw Error('任务状态未确认，请刷新列表。')
      deps.changed('scheduled')
      return {status:'succeeded',data:{id,title:saved.title,state:saved.state,revision:taskRevision(saved)}}
    },
    async saveSchedule(args, _context, signal) {
      const {id,revision:version,title,prompt,workspaceId,notification,...schedule} = args
      if (!canChange(instruction, id ? /改|修改|调整|更新|重命名|\b(?:change|rename|update|edit)\b/iu
        : /创建|新建|新增|添加|设[置定]|安排|提醒我|\b(?:create|schedule|add|set up)\b/iu))
        throw Error('请先明确要创建或修改的任务。')
      const previous = id ? await target(id,version,signal) : undefined
      if (previous && !ordinary(previous)) throw Error('此任务含专用绑定，请在对应应用中修改。')
      const frequency = schedule.frequency ?? previous?.schedule.frequency
      const fresh = !previous || frequency !== previous.schedule.frequency
      if ((!id && version) || !frequency || (!previous && (!title || !prompt || !workspaceId)) ||
          (fresh && ((frequency !== 'interval' && !schedule.time && !previous?.schedule.time) ||
           (frequency === 'once' && !schedule.date) || (frequency === 'weekly' && schedule.weekday === undefined) ||
           (frequency === 'interval' && !schedule.intervalMinutes)))) throw Error('请补充任务内容、工作区和明确的执行时间。')
      const input: TaskInput = {
        title:title ?? previous!.title, prompt:prompt ?? previous!.prompt, workspaceId:workspaceId ?? previous!.workspaceId,
        notification:notification ?? previous?.notification ?? 'always',
        integrationBindings:previous?.integrationBindings ?? [],
        schedule:{time:'09:00',weekday:1,date:new Date().toISOString().slice(0,10),
          timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,...previous?.schedule,...schedule,frequency}
      }
      check(signal)
      const saved = await deps.tasks('save',{id,input,expectedRevision:version},current) as ScheduledTask
      check(signal)
      if (!saved?.id) throw Error('未确认任务保存结果。')
      deps.changed('scheduled')
      return {status:'succeeded',data:{id:saved.id,title:saved.title,state:saved.state,schedule:saved.schedule,revision:taskRevision(saved)}}
    },
    async listIntegrations({kind}, _context, signal) {
      const rows = await plugins(signal)
      return {status:'succeeded',data:rows.filter(row => !kind || row.kind === kind)
        .map(({id,kind,name,status,enabled,toggleable,revision}) => ({id,kind,name,status,enabled,toggleable,revision}))}
    },
    async toggleIntegration({id,kind,revision,enabled}, _context, signal) {
      requireToggle(enabled)
      const rows = await plugins(signal)
      const item = rows.find(row => row.id === id && row.kind === kind)
      if (!item || item.revision !== revision || item.toggleable === false) throw Error('该项目已变化或不可切换，请刷新列表。')
      requireTarget(instruction, id, rows.filter(row=>row.kind===kind).map(row=>({id:row.id,title:row.name})))
      if (item.enabled !== enabled) {
        check(signal)
        let reply = await deps.integrations({type:'set-enabled',kind,id,enabled,meta:{expectedRevision:revision,requestId:randomUUID()}})
        for (let i=0; i<40 && reply.type==='operation' && ['pending','running'].includes(reply.operation.status); i++) {
          await new Promise(resolve => setTimeout(resolve,100))
          check(signal)
          reply = await deps.integrations({type:'operation',id:reply.operation.id})
        }
        if (reply.type !== 'operation' || reply.operation.status !== 'succeeded') throw Error('未确认开关状态，请查看插件页面。')
      }
      const saved = (await plugins(signal)).find(row => row.id === id && row.kind === kind)
      if (saved?.enabled !== enabled) throw Error('插件开关未生效，请刷新列表。')
      deps.changed('integrations')
      return {status:'succeeded',data:{id,kind,name:saved.name,enabled,revision:saved.revision}}
    }
  }
}
