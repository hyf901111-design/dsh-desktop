import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { renderSkillArtifact, selectCloudSkill, selectInstructionSkill, skillAnswer } from '../services/messaging/cloud-skills.js'

const ppt = 'builtin:efund-ppt-maker'
const report = 'builtin:ework-equity-research'
const profile = { skillIds: [ppt, report] }
const draft = { title: '模拟收入<对比>', subtitle: 'A & B', sections: [{ heading: '经营变化', points: ['收入增长25% & 毛利率30%'] }] }

describe('cloud assistant skill dispatch and rendering', () => {
  it('matches owner-defined instructions by name or description without dispatching quoted or ambiguous requests', () => {
    const skill = { name: 'meeting-notes', description: '整理会议纪要' }
    const owner = { instructionSkills: [skill] }
    expect(selectInstructionSkill(owner, '请用「meeting-notes」处理')).toBe(skill)
    expect(selectInstructionSkill(owner, '帮我整理会议纪要')).toBe(skill)
    for (const text of ['> 用meeting-notes', '不要调用meeting-notes', '怎么调用meeting-notes', '你好'])
      expect(selectInstructionSkill(owner, text)).toBeUndefined()
    expect(selectInstructionSkill({ instructionSkills: [skill, skill] }, '整理会议纪要')).toBeUndefined()
  })
  it('routes only requests for enabled skills', () => {
    expect(selectCloudSkill(profile, '调用「PPT制作助手」做2页演示文稿').id).toBe(ppt)
    expect(selectCloudSkill(profile, '帮我写一份研报').id).toBe(report)
    expect(selectCloudSkill({ skillIds: [report] }, '请做一个 PPT')).toBeUndefined()
    for (const question of ['如何制作PPT？', '不要生成文件，给我研报大纲', '总结以下资料：\n写一份研报', '> 请制作PPT', '请做ppt，只要提纲'])
      expect(selectCloudSkill(profile, question)).toBeUndefined()
  })
  it.each([[ppt, 'ppt/slides/slide2.xml'], [report, 'word/document.xml']])('renders a stable native %s file', (id, entry) => {
    const result = skillAnswer(id, JSON.stringify(draft))
    const file = renderSkillArtifact(result.artifact)
    expect(file.bytes).toEqual(renderSkillArtifact(JSON.parse(JSON.stringify(result.artifact))).bytes)
    const xml = unzipSync(file.bytes)
    expect(strFromU8(xml[entry])).toContain('25% &amp; 毛利率30%')
    expect(strFromU8(xml[id === ppt ? 'ppt/slides/slide1.xml' : entry])).toContain('模拟收入&lt;对比&gt;')
    expect(file.name).not.toMatch(/[<>]/u)
  })
  it('does not claim a delivery without a valid draft', () => {
    expect(skillAnswer(report, '{"clarify":"请提供收入数据。"}')).toEqual({ text: '请提供收入数据。' })
    for (const bad of [{ title: 'x' }, { ...draft, sections: [] }, { ...draft, title: 'x'.repeat(200) }])
      expect(() => skillAnswer(ppt, JSON.stringify(bad))).toThrow()
  })
})
