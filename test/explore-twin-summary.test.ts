import { expect, it } from 'vitest'
import { DEFAULT_ATHENA_PROFILE } from '../src/shared/athena-profile'
import { knowledgeSharing, knowledgeSummary, memorySummary, previewMemory, skillSummary } from '../src/preload/explore-twin/summary'
import type { AssistantMemoryDocument } from '../src/shared/messaging'

const privateMemory: AssistantMemoryDocument = {
  enabled: true, content: '原始文档', hash: 'revision',
  rows: [
    { id: 'one', kind: 'preference', title: '偏好', content: '# 偏好\n- 先给结论。第二句无须展示。', lastConfirmedAt: 12 },
    { id: 'two', kind: 'preference', title: '', content: '偏好中文回复。', lastConfirmedAt: 11 },
    { id: 'three', kind: 'decision', title: '', content: '按周整理。', lastConfirmedAt: 10 }
  ]
}

it('summarizes recent memories by category without exposing disabled content or the source document', () => {
  const preview = previewMemory(privateMemory)
  expect(preview?.excerpts).toEqual(['先给结论。', '按周整理。'])
  expect(memorySummary(preview, false)).toBe('偏好 2 · 约定 1\n先给结论。')
  expect(memorySummary(preview, true)).toContain('Preferences 2 · Decisions 1')
  const disabled = previewMemory({ ...privateMemory, enabled: false })
  expect(disabled?.excerpts).toEqual([])
  expect(disabled?.categories.size).toBe(0)
  expect(memorySummary(disabled, false)).toContain('已关闭')
  expect(previewMemory({ ...privateMemory, error: 'broken' })).toBeNull()
  expect(memorySummary(previewMemory({ ...privateMemory, rows: [] }), false)).toContain('还没有记忆')
})

it('reports actual knowledge scope and distinguishes offline, unavailable and synced capabilities', () => {
  const base = { ...DEFAULT_ATHENA_PROFILE, shareGroupKnowledge: true }
  expect(knowledgeSharing(base, false)).toBe('仅自己')
  expect(knowledgeSummary(base, [], true, false)).toContain('仅限本人私聊')
  const cloud = { ...base, cloudKnowledge: true, shareContactCloudKnowledge: true }
  expect(knowledgeSummary(cloud, [], true, false)).toContain('群成员和联系人')
  expect(knowledgeSharing({ ...cloud, groupMentionEnabled: false }, false)).toBe('仅自己')
  expect(knowledgeSummary(cloud, [], false, false)).toContain('暂不可用')
  expect(knowledgeSummary({ ...base, knowledgeFolderId: 'notes' }, [], true, false)).toContain('本机不可用')
  const profile = { ...base, skillIds: ['custom:one', 'custom:two', 'custom:old'],
    instructionSkills: [{ id: 'custom:one', name: '摘要', description: '', instructions: '不展示技能指令' }] }
  expect(skillSummary(profile, [
    { id: 'custom:two', name: '表格', enabled: true, description: '' },
    { id: 'custom:old', name: '已删除', enabled: false, description: '' }
  ], false)).toBe('摘要（云端指令）、表格 · 1 项技能在本机不可用')
})
