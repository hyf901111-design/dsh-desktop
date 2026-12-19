import type {ConnectionDraft, IntegrationTab, MarketKind, SkillPreview} from './integration-ui'
import type {Schedule, TaskInput} from './scheduled-tasks'

export type TaskFields = Partial<Pick<TaskInput,'prompt'|'title'|'workspaceId'|'notification'>> &
  Partial<Omit<Schedule,'timezone'>>
export type TaskWorkspaceCommand = TaskFields & {
  action:'inspect'|'filter'|'select'|'new'|'fill'|'result'
  id?:string
  revision?:string
  state?:'all'|'enabled'|'paused'|'completed'
  taskType?:'all'|'global'|'component'
  query?:string
}
export type TaskBindingSelection = {
  entityId:string
  kind:'plugin'|'connection'|'skill'
  revision:number
  toolIds:string[]
  allowWrite?:boolean
}
export type TaskWorkspaceState = {
  revision:string
  selectedId?:string
  query:string
  state:string
  taskType:string
  dirty:boolean
  draft?:Pick<TaskInput,'prompt'|'title'|'workspaceId'|'notification'|'schedule'> & {bindings:TaskBindingSelection[]}
}

export type ConnectionFields = Partial<Pick<ConnectionDraft,'type'|'name'|'url'|'clientId'|'command'|'cwd'|'authType'|'headerName'|'toolsJson'|'openApiDocument'|'allowPrivateNetwork'>> & {
  args?:string[]
  envNames?:string[]
  workspaceIds?:string[]
}
export type IntegrationWorkspaceInput = {
  action:'inspect'|'list'|'detail'|'market'|'connection'|'plugin'|'source'|'skill-import'|'fill'
  tab?:IntegrationTab
  query?:string
  id?:string
  revision?:string
  entryId?:string
  fields?:ConnectionFields
  manifest?:string
  sourceUrl?:string
  showTools?:boolean
}
export type IntegrationWorkspaceCommand = Omit<IntegrationWorkspaceInput,'fields'|'action'> & {
  action:IntegrationWorkspaceInput['action']|'submit'
  draft?:Partial<Omit<ConnectionDraft,'secret'>>
  preview?:SkillPreview
  mode?:'copy'|'replace'
  entityRevision?:number
}
export type IntegrationWorkspaceState = {
  page:string
  tab?:IntegrationTab
  selectedId?:string
  query:string
  dirty:boolean
  revision:string
  snapshotRevision:number
  operationId?:string
  marketKind?:MarketKind
  draft?:ReturnType<typeof connectionOutline>
  selectedToolIds?:string[]
  pluginName?:string
  packageId?:string
  sourceOrigin?:string
  preview?:Pick<SkillPreview,'name'|'description'|'warnings'>
}
export function publicOrigin(url:string) {
  try {
    const parsed=new URL(url)
    if (['http:','https:'].includes(parsed.protocol)) return parsed.origin
  } catch {}
  return undefined
}
// Only a projection crosses back to the right-hand conversation. Paths, raw
// URLs, process arguments, variable values, OpenAPI examples and keys stay local.
export function connectionOutline(draft:ConnectionDraft){
  const {type,name,authType,allowPrivateNetwork}=draft
  return {
    type,name,authType,allowPrivateNetwork,origin:publicOrigin(draft.url),
    secretEntered:!!draft.secret,clientIdEntered:!!draft.clientId,
    commandEntered:!!draft.command,hasArguments:!!draft.args && draft.args!=='[]',
    envNames:draft.env.split(/\r?\n/u).flatMap(line=>/^[A-Za-z_][A-Za-z0-9_]*=/u.test(line)?[line.split('=')[0]!]:[]),
    workspaceIds:draft.workspaceIds.split(/[\s,，]+/u).filter(Boolean),
    toolsEntered:!!draft.toolsJson && draft.toolsJson!=='[]',hasOpenApi:!!draft.openApiDocument
  }
}
export type ManagementWorkspaceCommand = (TaskWorkspaceCommand & {app:'scheduled'}) | (IntegrationWorkspaceCommand & {app:'integrations'})
export type ManagementWorkspaceState = TaskWorkspaceState | IntegrationWorkspaceState
export type ManagementReview = {title:string; detail:string; accept:string; danger?:boolean}
