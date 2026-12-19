import type { IntegrationCommand, IntegrationReply } from '../../shared/integration-ui'
import type { TaskInput } from '../../shared/scheduled-tasks'
import type { ManagementReview, ManagementWorkspaceCommand, ManagementWorkspaceState } from '../../shared/management-workspace'

export type TaskRequest = (method:'list'|'workspaces'|'save'|'pause'|'resume'|'run'|'delete', payload?: {id?: string;input?: TaskInput;expectedRevision?: string}, current?: () => boolean) => Promise<unknown>
export type ManagementDependencies = {
  tasks: TaskRequest
  integrations(command: IntegrationCommand): Promise<IntegrationReply>
  workspace?(command:ManagementWorkspaceCommand,signal?:AbortSignal):Promise<ManagementWorkspaceState>
  review?(request:ManagementReview):Promise<boolean>
  changed(app: 'scheduled' | 'integrations', saved?: {id:string;draftRevision?:string}): void
}
export async function reviewAction(deps:ManagementDependencies,current:()=>boolean,signal:AbortSignal|undefined,request:ManagementReview) {
  if(!deps.review || !current())throw Error('当前工作区无法确认操作，请重新打开。')
  signal?.throwIfAborted()
  const accepted=await deps.review(request)
  signal?.throwIfAborted()
  if(!current())throw Error('应用或会话已切换，操作未执行。')
  return accepted
}
export const canChange = (text: string, action: RegExp) =>
  !/别(?:动|改|开|关|停|启|删|执行|运行|安装|添加|建)|暂不|先不|取消操作|不许|不可以|不想|勿|禁止|哪些|几个|多少|为什么|是否|有没有|怎么|如何|能否介绍|仅查看|只读|只看|不[要用需修改开关启停]|先问|先询问|(?:了吗|了没|有吗)[？?]?$|\b(?:what|which|why|how|do not|don't|read.only|just list|ask me first)\b/iu.test(text) && action.test(text)
// A request to leave the form unsaved may authorize a draft, never a commit.
export const canFill = (text:string, action:RegExp) => canChange(text.replace(
  /(?:先不要|暂时不|先不|不要|不必|无需|暂不|别)(?:直接)?(?:保存|提交|发布|连接|执行|运行)|\b(?:without saving|don'?t save|do not save|without submitting)\b/giu,''),action)
const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/gu,'')
export function requireTarget(text: string, id: string, items: {id:string; title:string}[],selectedId?:string) {
  const instruction = normalize(text)
  const matches = items.filter(item => !!item.title && instruction.includes(normalize(item.title)))
  if ((selectedId===id && !matches.length) || instruction.includes(normalize(id)) || (matches.length === 1 && matches[0]?.id === id) ||
      (items.length === 1 && /这[个项条]|唯一|仅有|the only/iu.test(text))) return
  throw Error('请明确指定目标名称或标识，再进行修改。')
}
