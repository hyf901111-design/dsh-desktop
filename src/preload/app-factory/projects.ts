import { ipcRenderer } from 'electron'
import type { ProjectDraft, ProjectInfo, FactoryReleaseInfo, ProjectVersion, VersionInfo, AppDataScope } from '../../shared/app-factory-projects'
import type { AppFactoryStorageChange } from '../../shared/app-factory-storage'
export type { ProjectDraft, ProjectVersion } from '../../shared/app-factory-projects'

const request = <T>(method: string, owner: string, id?: string, value?: unknown): Promise<T> =>
  ipcRenderer.invoke('app-factory:project', method, owner, id, value)
export const factoryProjects = {
  release: (owner:string,id:string,versionId?:string) => request<FactoryReleaseInfo | undefined>('release',owner,id,versionId),
  remove: (owner:string,id:string,revision:number) => request<void>('remove',owner,id,revision),
  list: (owner:string) => request<ProjectInfo[]>('list',owner),
  load: (owner:string,id:string) => request<ProjectDraft | undefined>('load',owner,id),
  versions: (owner:string,id:string) => request<VersionInfo[]>('versions',owner,id),
  version: (owner:string,id:string,versionId:string) => request<ProjectVersion | undefined>('version',owner,id,versionId),
  save: (project:ProjectDraft,expected:number,snapshot?:ProjectVersion,publish=false) =>
    request<number>('save',project.owner,project.id,{project,expected,snapshot:snapshot && {label:snapshot.label,versionId:snapshot.versionId,createdAt:snapshot.createdAt,publish}}),
  readData: (owner:string,id:string,scope:AppDataScope) => request<Record<string,string>>('readData',owner,id,{scope}),
  updateData: (owner:string,id:string,scope:AppDataScope,change:AppFactoryStorageChange) => request<void>('updateData',owner,id,{scope,change})
}
