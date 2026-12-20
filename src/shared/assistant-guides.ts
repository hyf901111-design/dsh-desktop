import finance from '../../skills/ework-finance-analysis/_meta.json'
import sources from '../../skills/ework-free-data-sources/_meta.json'
import components from '../../skills/ework-workbench-components/_meta.json'
import financeGuide from '../../skills/ework-finance-analysis/cloud.json'
import sourceGuide from '../../skills/ework-free-data-sources/cloud.json'
import componentGuide from '../../skills/ework-workbench-components/cloud.json'
import { readInstructionSkills, type InstructionSkill } from './assistant-instructions'
import type { PortableAthenaProfile } from './athena-profile'

// These skills are entirely textual. A server with instruction support can
// run the same reviewed method before it has a built-in entry for that skill.
// Never convert a local skill package or a file generator into a text skill.
function guide(meta: { slug: string; cnName: string }, body: { instructions: string[] }, description: string) {
  return {
    id: 'builtin:' + meta.slug,
    snapshot: {
      id: 'ework-guide-v1:' + meta.slug, name: meta.cnName,
      description, instructions: body.instructions.join('\n')
    } satisfies InstructionSkill
  }
}

const guides = [
  guide(finance, financeGuide, '财务分析、金融分析、财报分析、分析这份财报、分析毛利率、分析现金流、估值分析。'),
  guide(sources, sourceGuide, '核对数据来源、查找数据源、公开数据库、取数口径、数据从哪里来。'),
  guide(components, componentGuide, '设计工作台组件、看板组件、生成看板、设计一个看板、设计一张交互看板、工作台面板。')
]
export const assistantGuideIds = guides.map(item => item.id)

export function skillsForCatalog(profile: PortableAthenaProfile, native: string[]) {
  const ids = profile.skillIds ?? []
  const instructionSkills = [...(profile.instructionSkills ?? [])]
  for (const id of ids) {
    if (native.includes(id)) continue
    const item = guides.find(entry => entry.id === id)
    if (item) instructionSkills.push(item.snapshot)
  }
  return { skillIds: ids.filter(id => native.includes(id)), instructionSkills: readInstructionSkills(instructionSkills) }
}

export function restoreGuideSelections(profile: PortableAthenaProfile, native: string[]) {
  const ids = new Set(profile.skillIds)
  let upgrade = false
  const instructionSkills = profile.instructionSkills?.filter(skill => {
    // A user instruction with a similar name or an edited body is still
    // just an instruction. Only an exact copy of the shipped text maps back.
    const match = guides.find(({ snapshot }) => snapshot.id === skill.id && snapshot.name === skill.name &&
      snapshot.description === skill.description && snapshot.instructions === skill.instructions)
    if (!match) return true
    ids.add(match.id)
    if (native.includes(match.id)) upgrade = true
    return false
  })
  return { profile: { ...profile, skillIds: [...ids], instructionSkills }, upgrade }
}
