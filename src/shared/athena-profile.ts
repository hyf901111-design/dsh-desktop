import { readAppearance, type Appearance } from '../../packages/digital-efund/tools/appearance.mjs'
import { voicePreference, type TwinVoice } from './twin-voice'
import { readInstructionSkills, type InstructionSkill } from './assistant-instructions'
import { isSkillId } from './integration-ui'
import avatarManifest from '../../build/brand/subagent-avatars/manifest.json'
import { readAthenaModel, type AthenaModel } from '../../packages/dsh-research-task-runtime/athena-model.js'
import { isKnowledgeFileId } from './knowledge-drag'

export const ATHENA_CHARACTERS = avatarManifest.characters
export const ATHENA_NAME_LIMIT = 48
export const ATHENA_PERSONA_LIMIT = 3000
export const ATHENA_GROUP_MEMORY_LIMIT = 2000
export const athenaKnowledgeFields = ['knowledgeFolderId', 'cloudKnowledge', 'shareGroupKnowledge', 'shareContactCloudKnowledge'] as const

export type AthenaIdentity = { character: string; name: string; appearance?: Appearance }
export type AthenaGroupPermissions = { readFiles: boolean; device: boolean; share: boolean; screenshot: boolean }
export type AssistantSkill = { id: string; name: string; description: string; enabled: boolean; portableInstructions?: boolean }
export type AthenaProfile = AthenaIdentity & {
  voice?: TwinVoice
  persona: string; model?: AthenaModel; knowledgeFolderId?: string; cloudKnowledge?: boolean; shareGroupKnowledge?: boolean
  skillIds?: string[]
  instructionSkills?: InstructionSkill[]
  shareContactCloudKnowledge?: boolean
  groupPermissions?: AthenaGroupPermissions; groupMentionEnabled?: boolean; groupSharedMemory?: string
}
export type PortableAthenaProfile = Omit<AthenaProfile, 'groupPermissions'>

const defaultGroupPermissions: AthenaGroupPermissions = { readFiles: true, device: true, share: true, screenshot: true }
export function assistantGroupPermissions(profile: AthenaProfile): AthenaGroupPermissions {
  return profile.groupPermissions ?? defaultGroupPermissions
}

export const DEFAULT_ATHENA_PROFILE: AthenaProfile = { character: 'athena', name: 'Athena', persona: '' }

export function portableAthenaProfile({
  character, name, persona, appearance, voice, skillIds, instructionSkills, model, knowledgeFolderId, cloudKnowledge, shareGroupKnowledge, shareContactCloudKnowledge, groupMentionEnabled, groupSharedMemory
}: AthenaProfile): PortableAthenaProfile {
  return { character, name, persona, ...(appearance && { appearance }), ...(voice && { voice }), ...(instructionSkills?.length && { instructionSkills }),
    ...(skillIds?.length && { skillIds }), ...(model && { model }), ...(knowledgeFolderId && { knowledgeFolderId }),
    ...(cloudKnowledge !== undefined && { cloudKnowledge }), ...(shareGroupKnowledge !== undefined && { shareGroupKnowledge }),
    ...(shareContactCloudKnowledge !== undefined && { shareContactCloudKnowledge }),
    ...(groupMentionEnabled !== undefined && { groupMentionEnabled }), ...(groupSharedMemory !== undefined && { groupSharedMemory }) }
}

export function athenaCharacter(key: string) {
  return ATHENA_CHARACTERS.find(role => role.key === key)
}

export function normalizeAthenaProfile(value: unknown): AthenaProfile {
  const profile = value as Partial<AthenaProfile> | null | undefined
  const role = typeof profile?.character === 'string' ? athenaCharacter(profile.character) : undefined
  if (!role || typeof profile?.name !== 'string' || profile.name.length > ATHENA_NAME_LIMIT || /[\u0000-\u001f\u007f]/u.test(profile.name) ||
      typeof profile.persona !== 'string' || profile.persona.length > ATHENA_PERSONA_LIMIT || profile.persona.includes('\0'))
    throw new Error('助手设置无效，请检查名称和角色设定。')
  const appearance = readAppearance(profile.appearance)
  if (profile.voice !== undefined && voicePreference(profile.voice) !== profile.voice) throw Error('分身音色无效，请重新选择。')
  if (profile.appearance !== undefined && !appearance) throw new Error('角色形象无效，请重新选择。')
  const { skillIds } = profile
  const instructionSkills = profile.instructionSkills === undefined ? undefined : readInstructionSkills(profile.instructionSkills)
  if (skillIds !== undefined && (!Array.isArray(skillIds) || skillIds.length > 128 ||
      skillIds.some(id => !isSkillId(id))))
    throw Error('所选技能无效，请重新选择。')
  const model = readAthenaModel(profile.model)
  const { knowledgeFolderId, cloudKnowledge, shareGroupKnowledge, shareContactCloudKnowledge, groupPermissions, groupMentionEnabled, groupSharedMemory } = profile
  if ((knowledgeFolderId !== undefined && !isKnowledgeFileId(knowledgeFolderId)) ||
      (cloudKnowledge !== undefined && typeof cloudKnowledge !== 'boolean') || (cloudKnowledge && knowledgeFolderId))
    throw Error('所选知识库无效。')
  if (shareGroupKnowledge !== undefined && typeof shareGroupKnowledge !== 'boolean') throw Error('群聊知识库授权无效。')
  if (shareContactCloudKnowledge !== undefined && (typeof shareContactCloudKnowledge !== 'boolean' || (shareContactCloudKnowledge && !cloudKnowledge)))
    throw Error('联系人私聊查库需要选择云端知识库。')
  if (groupMentionEnabled !== undefined && typeof groupMentionEnabled !== 'boolean') throw Error('群聊提及设置无效。')
  if (groupSharedMemory !== undefined && (typeof groupSharedMemory !== 'string' ||
      groupSharedMemory.length > ATHENA_GROUP_MEMORY_LIMIT || groupSharedMemory.includes('\0')))
    throw Error('群聊共享记忆无效。')
  if (groupPermissions !== undefined && (!groupPermissions || typeof groupPermissions !== 'object' ||
      Object.keys(defaultGroupPermissions).some(key => typeof groupPermissions[key as keyof AthenaGroupPermissions] !== 'boolean')))
    throw Error('群聊能力设置无效。')
  return { character: role.key, name: profile.name.trim() || role.englishName, persona: profile.persona.trim(), ...(appearance && { appearance }),
    ...(profile.voice && { voice: profile.voice }),
    ...(instructionSkills?.length && { instructionSkills }),
    ...(skillIds?.length && { skillIds: [...new Set(skillIds)] }),
    ...(model && { model }), ...(knowledgeFolderId && { knowledgeFolderId }),
    ...(cloudKnowledge !== undefined && { cloudKnowledge }), ...(shareGroupKnowledge !== undefined && { shareGroupKnowledge }),
    ...(shareContactCloudKnowledge !== undefined && { shareContactCloudKnowledge }),
    ...(groupSharedMemory !== undefined && { groupSharedMemory: groupSharedMemory.trim() }),
    ...(groupMentionEnabled !== undefined && { groupMentionEnabled }), ...(groupPermissions && { groupPermissions: {
      readFiles: groupPermissions.readFiles, device: groupPermissions.device, share: groupPermissions.share, screenshot: groupPermissions.screenshot
    } }) }
}
