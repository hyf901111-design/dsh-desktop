import avatarManifest from '../../build/brand/subagent-avatars/manifest.json'
import { readAthenaModel, type AthenaModel } from '../../packages/dsh-research-task-runtime/athena-model.js'

export const ATHENA_CHARACTERS = avatarManifest.characters
export const ATHENA_NAME_LIMIT = 48
export const ATHENA_PERSONA_LIMIT = 3000

export type AthenaIdentity = { character: string; name: string }
export type AthenaProfile = AthenaIdentity & { persona: string; model?: AthenaModel }

export const DEFAULT_ATHENA_PROFILE: AthenaProfile = { character: 'athena', name: 'Athena', persona: '' }

export function athenaCharacter(key: string) {
  return ATHENA_CHARACTERS.find(role => role.key === key)
}

export function normalizeAthenaProfile(value: unknown): AthenaProfile {
  const profile = value as Partial<AthenaProfile> | null | undefined
  const role = typeof profile?.character === 'string' ? athenaCharacter(profile.character) : undefined
  if (!role || typeof profile?.name !== 'string' || profile.name.length > ATHENA_NAME_LIMIT || /[\u0000-\u001f\u007f]/u.test(profile.name) ||
      typeof profile.persona !== 'string' || profile.persona.length > ATHENA_PERSONA_LIMIT || profile.persona.includes('\0'))
    throw new Error('助手设置无效，请检查名称和角色设定。')
  const model = readAthenaModel(profile.model)
  return { character: role.key, name: profile.name.trim() || role.englishName, persona: profile.persona.trim(), ...(model && { model }) }
}
