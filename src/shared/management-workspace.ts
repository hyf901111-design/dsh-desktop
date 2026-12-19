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

export type ManagementWorkspaceCommand = TaskWorkspaceCommand & {app:'scheduled'}
export type ManagementWorkspaceState = TaskWorkspaceState
export type ManagementReview = {title:string; detail:string; accept:string; danger?:boolean}
