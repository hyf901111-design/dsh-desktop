import type { FactoryBoardData } from '../preload/app-factory/board'

export type ProjectDraft = {
  id: string
  owner: string
  name: string
  description: string
  icon: string
  html: string
  /** Published games with their own title screen can omit the host back arrow. */
  hideBackButton?: boolean
  board: FactoryBoardData
  revision: number
  updatedAt: number
}
export type ProjectVersion = Omit<ProjectDraft, 'revision' | 'updatedAt'> & {
  versionId: string
  createdAt: number
  label: string
  releaseNumber?: number
}
export type VersionInfo = Pick<ProjectVersion, 'versionId' | 'createdAt' | 'label' | 'releaseNumber'>


export type AppDataScope = 'draft' | 'published'
export type ProjectInfo = Pick<ProjectDraft,'id'|'updatedAt'|'name'|'description'|'icon'> & {hasRelease: boolean; draftSessionIds?: string[]}
export type FactorySidebarProject = Pick<ProjectInfo,'id'|'name'|'updatedAt'|'draftSessionIds'>

export type FactoryReleaseInfo = Pick<ProjectVersion,'versionId'|'name'|'description'|'icon'> & {
  releaseNumber: number
}

export type FactoryConversationScope = 'draft' | 'published'
export type FactoryConversationView = 'home' | 'board' | 'preview' | 'run'
export type FactoryConversationLocation = { projectId:string; view:FactoryConversationView }
