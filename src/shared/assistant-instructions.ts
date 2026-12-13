import { isSkillId } from './integration-ui'

// A published instruction is a text snapshot, never an installable package or a tool grant.
export type InstructionSkill = { id: string; name: string; description: string; instructions: string }

export function readInstructionSkills(value: unknown): InstructionSkill[] {
  if (!Array.isArray(value) || value.length > 32) throw Error('每个智能体最多同步 32 个指令技能。')
  const seen = new Set<string>()
  const skills = value.map(item => {
    if (!item || !isSkillId(item.id) || item.id.startsWith('builtin:') || seen.has(item.id) ||
        Object.keys(item).some(k => !['id', 'name', 'description', 'instructions'].includes(k)) ||
        typeof item.name !== 'string' || !item.name.trim() || item.name.length > 100 ||
        typeof item.description !== 'string' || item.description.length > 2000 ||
        typeof item.instructions !== 'string' || !item.instructions.trim() || item.instructions.length > 16000)
      throw Error('技能格式无效或正文超过 16000 字，请精简后重试，或仅在本机使用。')
    const { id, name, description, instructions } = item
    const text = [id, name, description, instructions].join('\n')
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text) ||
        /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-|gh[pousr]_|github_pat_|AKIA)[\w-]{12,}|\bBearer\s+[\w.-]{12,}|(?:api[_-]?key|secret|password|token|密码|密钥)["']?\s*[:=]\s*["']?[\w.-]{6,}|\/(?:Users|home)\/[^\s/]+\/|[a-z]:\\Users\\/iu.test(text))
      throw Error('技能含疑似凭据或本机路径，请移除敏感信息，或仅在本机使用。')
    seen.add(id)
    return { id, name, description, instructions }
  })
  if (new TextEncoder().encode(JSON.stringify(skills)).length > 65536)
    throw Error('云端技能合计超过 64 KB，请减少同步项。')
  return skills
}
