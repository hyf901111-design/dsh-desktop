import {randomUUID} from 'node:crypto'
import type {CapabilityHandler} from '../../../packages/dsh-research-task-runtime/client-capabilities'
import {canChange,requireTarget,type ManagementDependencies} from './management-helpers'
import {scheduledCapabilities} from './scheduled-capabilities'

export {taskRevision} from './scheduled-capabilities'
export type {TaskRequest} from './management-helpers'
type Handlers = ReturnType<typeof scheduledCapabilities> & {
  listIntegrations: CapabilityHandler<'integrations.list'>
  toggleIntegration: CapabilityHandler<'integrations.set_enabled'>
}
export function managementCapabilities(deps: ManagementDependencies, instruction: string, current: () => boolean): Handlers {
  const check = (signal?: AbortSignal) => {
    signal?.throwIfAborted()
    if (!current()) throw Error('应用或会话已切换，请重新选择。')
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
    ...scheduledCapabilities(deps,instruction,current),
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
