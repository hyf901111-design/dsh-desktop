import { describe, expect, it } from 'vitest'
import { normalizeAthenaProfile, DEFAULT_ATHENA_PROFILE, assistantGroupPermissions } from '../src/shared/athena-profile'
import { groupContextMode, groupEvidence, requestsGroupKnowledge } from '../src/main/messaging/group-context'
import type { MessagingMessage } from '../src/shared/messaging'

const message = (fields: Partial<MessagingMessage> = {}): MessagingMessage => ({
  id: 'fixture', conversationId: 'group:room', senderName: '测试智能体', senderId: 'agent',
  text: '演示文稿已生成。', mentions: [], attachments: [], createdAt: 10, status: 'sent', ...fields
})

describe('group assistant delivery boundaries', () => {
  it('opens a greeting as a fresh turn and ignores an unrelated quote for a knowledge request', () => {
    const unrelated = message({ text: '继续讨论 Cloudflare R2 存储方案。' })
    expect(groupContextMode('@我的智能体 hi', unrelated)).toBe('current')
    expect(groupContextMode('能帮我看下我的知识库嘛', unrelated)).toBe('current')
    expect(requestsGroupKnowledge('能帮我看下我的知识库嘛')).toBe(true)
    expect(requestsGroupKnowledge('@我的智能体 hi')).toBe(false)
  })

  it('keeps a verified attachment linked to its source message and omits private previews', () => {
    const item = message({ attachments: [{ id: 'file', name: '上一轮.pptx', mime: 'application/pptx', size: 123 }] })
    expect(groupContextMode('这份 PPT 有几页？', item)).toBe('reference')
    expect(groupEvidence(item, 100)).toMatchObject({ messageId: 'fixture',
      attachments: [{ id: 'file', name: '上一轮.pptx', mime: 'application/pptx', size: 123 }] })
    expect(groupEvidence({ ...item, status: 'queued' }, 100).attachments).toEqual([])
  })

  it('allows the owner to revoke each permission without changing existing assistant defaults', () => {
    expect(assistantGroupPermissions(DEFAULT_ATHENA_PROFILE)).toMatchObject({ readFiles: true, share: true, screenshot: false })
    const profile = normalizeAthenaProfile({ ...DEFAULT_ATHENA_PROFILE,
      groupPermissions: { readFiles: false, device: true, share: false, screenshot: true } })
    expect(assistantGroupPermissions(profile)).toEqual({ readFiles: false, device: true, share: false, screenshot: true })
    expect(() => normalizeAthenaProfile({ ...DEFAULT_ATHENA_PROFILE, groupPermissions: { share: 'yes' } })).toThrow()
  })
})
