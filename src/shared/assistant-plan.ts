import { ATHENA_PERSONA_LIMIT, type AthenaProfile } from './athena-profile'

export type AssistantBrief = { role: string; capabilities: string }

// A proposal carries no model credentials, skill text, group notes or memory records.
export type AssistantPlanDraft = Omit<AthenaProfile, 'model' | 'instructionSkills' | 'groupSharedMemory' | 'persona'>
export type AssistantPlan = {
  source: 'ai' | 'local'
  settings: AssistantPlanDraft & { persona: string }
  memory: { enabled?: boolean; count?: number; change?: boolean }
  knowledge: string
  skills: { id: string; name: string; available: boolean }[]
  notices: string[]
  reviewRequired: boolean
}

export function assistantPlanDraft({ character, name, skillIds, knowledgeFolderId, cloudKnowledge, shareGroupKnowledge,
  shareContactCloudKnowledge, groupMentionEnabled, groupPermissions }: AssistantPlanDraft): AssistantPlanDraft {
  return { character, name, skillIds, knowledgeFolderId, cloudKnowledge, shareGroupKnowledge,
    shareContactCloudKnowledge, groupMentionEnabled, groupPermissions }
}

// Store the two fields as a single ordinary persona, readable and editable on older clients.
const divider = '\n\n工作要求\n'
export function assistantBrief(persona: string): AssistantBrief {
  const split = persona.indexOf(divider)
  return split < 0 ? { role: persona, capabilities: '' }
    : { role: persona.slice(0, split), capabilities: persona.slice(split + divider.length) }
}

export function assistantPersona(brief: AssistantBrief) {
  const role = brief?.role, capabilities = brief?.capabilities
  if (typeof role !== 'string' || typeof capabilities !== 'string' || !role.trim() || !capabilities.trim())
    throw Error('请填写角色设定和希望它具备的能力。')
  const value = role.trim() + divider + capabilities.trim()
  if (value.length > ATHENA_PERSONA_LIMIT || value.includes('\0')) throw Error('请精简角色设定和能力描述，两项合计最多 ' + (ATHENA_PERSONA_LIMIT - divider.length) + ' 个字符。')
  return value
}
