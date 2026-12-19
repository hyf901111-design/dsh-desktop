import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TwinSummaries } from '../src/main/messaging/twin-summary'
import { DEFAULT_ATHENA_PROFILE } from '../src/shared/athena-profile'
import type { AssistantMemoryDocument } from '../src/shared/messaging'

const day = 24 * 60 * 60_000
const draft = {
  profile: '我会先概括研究结论，再说明依据。',
  memory: '我记得你喜欢用中文读周报。',
  capabilities: '我能从调研笔记中提炼要点，整理成演示文稿。'
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-15T09:05:00Z'))
})
afterEach(() => vi.useRealTimers())

function setup() {
  const cancel = new AbortController()
  const profile = { ...DEFAULT_ATHENA_PROFILE, name: 'Paris', persona: '做调研时先给结论。\nAPI_KEY=synthetic-credential',
    knowledgeFolderId: 'selected', skillIds: ['ppt', 'disabled'], groupSharedMemory: '不应采用的群备注',
    instructionSkills: [{ id: 'guide', name: '校对', description: '检查用词', instructions: '不应传送的技能指令' }] }
  const memory: AssistantMemoryDocument = { enabled: true, content: '不应传送的原文', hash: 'private-revision',
    rows: [{ id: 'first', title: '周报', kind: 'preference', content: '用中文写周报。', lastConfirmedAt: 5 },
      { id: 'other', title: '保密', kind: 'background', content: '密码：never-share-this', lastConfirmedAt: 1 }] }
  const sources = { profile, memory, cloudAvailable: true,
    skills: [{ id: 'ppt', name: '制作演示', description: '将资料整理成幻灯片', enabled: true },
      { id: 'disabled', name: '停用的技能', description: '', enabled: false },
      { id: 'unused', name: '未选的技能', description: '', enabled: true }],
    folders: [{ id: 'selected', name: '调研笔记' }, { id: 'other', name: '无关文件夹' }] }
  let ciphertext: string | undefined
  const store = {
    twinSummaryCache: () => ciphertext,
    saveTwinSummaryCache: vi.fn((value?: string) => { ciphertext = value })
  }
  const encryption = {
    isEncryptionAvailable: () => true,
    encryptString: vi.fn((value: string) => Buffer.from(value)),
    decryptString: vi.fn((value: Buffer) => value.toString())
  }
  const complete = vi.fn(async (_prompt: string, _signal: AbortSignal) => JSON.stringify(draft))
  const changed = vi.fn()
  const options = { signal: cancel.signal, load: async () => sources, store, encryption, complete, changed }
  return { twin: new TwinSummaries(options), options, sources, complete, store, changed, cancel }
}

it('summarizes all three sections in one call and sends only relevant safe excerpts', async () => {
  const { twin, complete, store, options } = setup()
  const values = await Promise.all([twin.get('zh'), twin.get('zh')])
  expect(values[0]).toEqual({ ...draft, updatedAt: Date.now() })
  expect(values[1]).toEqual(values[0])
  expect(complete).toHaveBeenCalledTimes(1)
  const prompt = complete.mock.calls[0]![0]
  for (const part of ['做调研时先给结论', '用中文写周报', '制作演示', '检查用词', '调研笔记']) expect(prompt).toContain(part)
  expect(prompt).not.toMatch(/不应|无关文件夹|未选的技能|停用的技能|synthetic-credential|never-share|private-revision/u)
  expect(options.encryption.encryptString).toHaveBeenCalledOnce()
  expect(store.twinSummaryCache()).not.toContain(draft.memory)
  await twin.get('zh')
  expect(complete).toHaveBeenCalledOnce()
})

it('restores an encrypted cache after restart and refreshes daily with no page open', async () => {
  const { twin, complete, cancel, options, changed } = setup()
  await twin.get('zh')
  cancel.abort()
  const lifetime = new AbortController()
  const restored = new TwinSummaries({ ...options, signal: lifetime.signal })
  expect(await restored.get('zh')).toMatchObject(draft)
  await vi.advanceTimersByTimeAsync(day - 1)
  expect(complete).toHaveBeenCalledOnce()
  complete.mockResolvedValueOnce(JSON.stringify({ ...draft, profile: '今天的模型总结' }))
  await vi.advanceTimersByTimeAsync(1)
  expect(complete).toHaveBeenCalledTimes(2)
  expect(changed).toHaveBeenCalledOnce()
  expect((await restored.get('zh'))?.profile).toBe('今天的模型总结')
  lifetime.abort()
  await vi.advanceTimersByTimeAsync(day * 2)
  expect(complete).toHaveBeenCalledTimes(2)
})

it('rechecks live settings before accepting a reply and never reuses disabled memories', async () => {
  const { twin, sources, complete, store } = setup()
  complete.mockImplementationOnce(async () => {
    sources.memory.enabled = false
    return JSON.stringify(draft)
  })
  expect(await twin.get('zh')).toBeNull()
  expect(store.twinSummaryCache()).toBeUndefined()
  const off = { ...draft, memory: '记忆已关闭，你可以开启后告诉我常用的写作偏好。' }
  complete.mockResolvedValue(JSON.stringify(off))
  await vi.advanceTimersByTimeAsync(1500)
  expect((await twin.get('zh'))?.memory).toBe(off.memory)
  expect(complete.mock.calls[1]![0]).not.toContain('用中文写周报')
  sources.profile.skillIds = []
  await twin.get('zh')
  expect(complete.mock.calls[2]![0]).not.toContain('制作演示')
  await twin.get('en')
  expect(complete.mock.calls[3]![0]).toContain('natural English')
  await twin.get('zh')
  expect(complete).toHaveBeenCalledTimes(4)
})

it('catches up once after sleep without charging for every focus event', async () => {
  const { twin, complete, changed } = setup()
  twin.checkNow()
  expect(complete).not.toHaveBeenCalled()
  await twin.get('zh')
  vi.setSystemTime(Date.now() + 2 * day)
  twin.checkNow()
  twin.checkNow()
  await vi.advanceTimersByTimeAsync(1)
  expect(complete).toHaveBeenCalledTimes(2)
  expect(changed).toHaveBeenCalledOnce()
  twin.checkNow()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(complete).toHaveBeenCalledTimes(2)
})

it('falls back only to a matching summary, backs off malformed replies, and retries', async () => {
  const { twin, complete, sources, store } = setup()
  await twin.get('zh')
  complete.mockRejectedValueOnce(Error('offline'))
  await vi.advanceTimersByTimeAsync(day)
  expect(await twin.get('zh')).toMatchObject(draft)
  expect(complete).toHaveBeenCalledTimes(2)
  sources.profile.persona = '新设定'
  complete.mockResolvedValueOnce(JSON.stringify({ profile: '只有一项' }))
  expect(await twin.get('zh')).toBeNull()
  expect(store.twinSummaryCache()).toBeUndefined()
  expect(await twin.get('zh')).toBeNull()
  expect(complete).toHaveBeenCalledTimes(3)
  await vi.advanceTimersByTimeAsync(30 * 60_000)
  expect(complete).toHaveBeenCalledTimes(4)
  expect(await twin.get('zh')).toMatchObject(draft)
})

it('cancels old work on edit, coalesces saves and can operate without persistent encryption', async () => {
  const { twin, complete, options, sources, store } = setup()
  options.encryption.isEncryptionAvailable = () => false
  complete.mockImplementationOnce(async (_prompt, signal) => {
    sources.profile.persona = '负责财务分析'
    twin.invalidate()
    twin.invalidate()
    expect(signal.aborted).toBe(true)
    return JSON.stringify(draft)
  })
  expect(await twin.get('zh')).toBeNull()
  await vi.advanceTimersByTimeAsync(1500)
  expect(complete).toHaveBeenCalledTimes(2)
  expect(complete.mock.calls[1]![0]).toContain('负责财务分析')
  expect(await twin.get('zh')).toMatchObject(draft)
  expect(store.twinSummaryCache()).toBeUndefined()
})

it('recovers if the initial read fails and does not send unreadable memory or unselected folders', async () => {
  const { twin, sources, complete, options } = setup()
  options.load = vi.fn(options.load).mockRejectedValueOnce(Error('unavailable'))
  sources.memory.error = 'could not read memory'
  sources.profile.knowledgeFolderId = 'no-longer-here'
  expect(await twin.get('zh')).toBeNull()
  expect(complete).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(30 * 60_000)
  expect(complete).toHaveBeenCalledOnce()
  const prompt = complete.mock.calls[0]![0]
  expect(prompt).not.toMatch(/用中文写周报|调研笔记|无关文件夹|could not read memory/u)
  const data = JSON.parse(prompt.split('\n').at(-1)!)
  expect(data.memory).toEqual({ state: 'unavailable', entries: [] })
  expect(data.knowledge).toEqual({ scope: 'folder', available: false, topics: [] })
})
