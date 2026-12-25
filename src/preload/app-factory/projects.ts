import { ipcRenderer } from 'electron'
import type { OfficePages, OfficeReply } from '../../shared/digital-office'
import type { TroyJob, TroyReply } from '../../shared/troy-night'
import type {ChatAppLink, ChatAppOrigin} from '../../shared/chat-app-publication'
import type { ProjectDraft, ProjectInfo, FactoryReleaseInfo, ProjectVersion, VersionInfo, AppDataScope, FactoryConversationScope, FactoryConversationView, FactoryConversationLocation } from '../../shared/app-factory-projects'
import type { FactoryAssetSummary,FactoryModelSummary } from '../../shared/app-factory-models'
import type { AppFactoryStorageChange } from '../../shared/app-factory-storage'
import { isFactoryAppId } from '../../shared/navigation-shortcuts'
import { getFactoryAppListing, getFactoryProfile } from './catalog'
export type { ProjectDraft, ProjectVersion } from '../../shared/app-factory-projects'

const request = <T>(method: string, owner: string, id?: string, value?: unknown): Promise<T> =>
  ipcRenderer.invoke('app-factory:project', method, owner, id, value)
const readProject = <T>(method: string, owner: string, id: string, value?: unknown): Promise<T> => {
  const releaseId = getFactoryProfile() === owner && isFactoryAppId(id) ? getFactoryAppListing(id)?.releaseId : undefined
  return ipcRenderer.invoke('app-factory:project', method, owner, id, value, releaseId)
}
export const factoryProjects = {
  troyNight: (owner:string,job:TroyJob):Promise<TroyReply> => ipcRenderer.invoke('app-factory:troy-night',owner,job),
  readOffice: (): Promise<OfficePages> => ipcRenderer.invoke('app-factory:digital-office'),
  office: (owner: string, data: object): Promise<OfficeReply> =>
    ipcRenderer.invoke('app-factory:digital-office-request', owner, data),
  readTroy: (): Promise<string> => ipcRenderer.invoke('app-factory:troy'),
  listAssets: (owner:string,id:string) => request<FactoryAssetSummary[]>('listAssets',owner,id),
  readAsset: async(owner:string,id:string,assetId:string,releaseId?:string) => {
    const result=await readProject<{mimeType:string;name:string;bytes:Uint8Array}>('readAsset',owner,id,{id:assetId,releaseId})
    return {mimeType:result.mimeType,name:result.name,bytes:new Uint8Array(result.bytes).buffer}
  },
  listModels: (owner:string,id:string) => request<FactoryModelSummary[]>('listModels',owner,id),
  readModel: async(owner:string,id:string,modelId:string,releaseId?:string) => {
    const bytes=await readProject<Uint8Array>('readModel',owner,id,{id:modelId,releaseId})
    return new Uint8Array(bytes).buffer
  },
  conversations: (owner: string, id: string, visibleIds: string[], scope: FactoryConversationScope) =>
    request<string[]>('conversations', owner, id, {visibleIds,scope}),
  bindConversation: (owner: string, id: string, sessionId: string, scope: FactoryConversationScope) =>
    request<void>('bindConversation', owner, id, {sessionId,scope}),
  conversationLocation: (owner:string,sessionId:string) => request<FactoryConversationLocation|undefined>('conversationLocation',owner,sessionId),
  rememberConversationView: (owner:string,id:string,sessionId:string,view:FactoryConversationView) =>
    request<void>('rememberConversationView',owner,id,{sessionId,view}),
  release: (owner:string,id:string,versionId?:string) => readProject<FactoryReleaseInfo | undefined>('release',owner,id,versionId),
  remove: (owner:string,id:string,revision:number) => request<void>('remove',owner,id,revision),
  list: (owner:string) => request<ProjectInfo[]>('list',owner),
  load: (owner:string,id:string) => readProject<ProjectDraft | undefined>('load',owner,id),
  versions: (owner:string,id:string) => readProject<VersionInfo[]>('versions',owner,id),
  version: (owner:string,id:string,versionId:string) => readProject<ProjectVersion | undefined>('version',owner,id,versionId),
  save: (project:ProjectDraft,expected:number,snapshot?:ProjectVersion,publish=false) =>
    request<number>('save',project.owner,project.id,{project,expected,snapshot:snapshot && {label:snapshot.label,versionId:snapshot.versionId,createdAt:snapshot.createdAt,publish}}),
  chatLinks: (owner:string, sessionId:string, pending=false) =>
    request<ChatAppLink[]>(pending?'pendingChatLinks':'chatLinks',owner,sessionId),
  stageRelease: (project:ProjectDraft, expected:number, versionId:string, details:Pick<ProjectDraft,'name'|'description'|'icon'>,
    chat?:{chatSource:ChatAppOrigin;previewId:string}) =>
    request<number>('save',project.owner,project.id,{project,expected,snapshot:{versionId,details,createdAt:project.updatedAt,label:'发布 · '+details.name,publish:'pending',...chat}}),
  confirmRelease: (owner:string,id:string,versionId:string) => request<void>('confirmRelease',owner,id,versionId),
  discardRelease: (owner:string,id:string,versionId:string) => request<void>('discardRelease',owner,id,versionId),
  readData: (owner:string,id:string,scope:AppDataScope) => request<Record<string,string>>('readData',owner,id,{scope}),
  updateData: (owner:string,id:string,scope:AppDataScope,change:AppFactoryStorageChange) => request<void>('updateData',owner,id,{scope,change})
}
