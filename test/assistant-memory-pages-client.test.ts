import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import type { AssistantMemorySyncValue } from '../src/shared/assistant-memory-sync'
import type { AssistantMemories } from '../src/main/memory/assistant-memories'
import { syncAccountAssistants } from '../src/main/messaging/assistant-sync'
import { MessagingCloud } from '../src/main/messaging/cloud'
import { MessagingStore } from '../src/main/messaging/store'
import { MESSAGING_ATHENA } from '../src/shared/messaging'

it('resumes a multi-megabyte upload and downloads only pages from the committed revision', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ework-memory-page-client-'))
  const owner = 'paged-owner'
  const records = Array.from({ length: 1250 }, (_, index) => ({
    id: randomUUID(), title: `记忆 ${index}`, content: '验'.repeat(600), kind: 'preference' as const, status: 'active' as const,
    manualLocked: true, pinned: false, createdAt: 1, updatedAt: 1, lastConfirmedAt: 1
  })).sort((a, b) => a.id.localeCompare(b.id))
  const value: AssistantMemorySyncValue = { enabled: false, records }
  const staged = new Map<number, AssistantMemorySyncValue>()
  const uploaded: Array<{ id: string; part: number }> = []
  const reads: URLSearchParams[] = []
  let profile: unknown
  let rateLimited = false, published = false
  const cloud = new MessagingCloud(async (route, init) => {
    const url = new URL(route, 'https://ework.test')
    if (route === '/assistant-sync') return Response.json({ items:
      [profile && 'profile', published && 'memory'].filter(Boolean).map(kind =>
        ({ assistantId: MESSAGING_ATHENA, kind, revision: 1, deleted: false })) })
    if (url.pathname.startsWith('/assistant-sync/profile/')) {
      if (init.method === 'PUT') {
        expect(profile).toBeUndefined()
        profile = JSON.parse(String(init.body)).value
        expect(profile).toEqual({ name: 'Athena', character: 'athena', persona: '' })
        return Response.json({ revision: 1 })
      }
      return Response.json({ revision: 1, value: profile })
    }
    if (url.pathname.endsWith('/commit')) {
      const body = JSON.parse(String(init.body))
      expect(body.parts).toBe(staged.size)
      expect(body.uploadId).toBe(uploaded[0]!.id)
      expect(staged.size).toBeGreaterThan(4)
      published = true
      return Response.json({ revision: 1 })
    }
    const match = /\/parts\/([^/]+)\/(\d+)$/u.exec(url.pathname)
    if (match) {
      const part = Number(match[2])
      uploaded.push({ id: match[1]!, part })
      if (part === 1 && !rateLimited) {
        rateLimited = true
        return Response.json({ error: { code: 'MESSAGING_SERVICE_BUSY' } }, { status: 429 })
      }
      expect(Buffer.byteLength(String(init.body))).toBeLessThan(256 * 1024)
      const body = JSON.parse(String(init.body))
      staged.set(part, body.value)
      return Response.json({ part })
    }
    if (published && url.searchParams.has('part')) {
      reads.push(url.searchParams)
      const part = Number(url.searchParams.get('part'))
      return Response.json({ revision: 1, value: staged.get(part), nextPart: staged.has(part + 1) ? part + 1 : null })
    }
    throw Error('Unexpected sync transport call')
  })
  const source = new MessagingStore(join(root, 'source'), owner)
  const destination = new MessagingStore(join(root, 'destination'), owner)
  const signal = new AbortController().signal
  const options = { owner, cloud, signal, memoryPages: true as const, current() {}, changed() {}, memoryAvailable: () => true, deleteAssistant() {} }
  const memory = (initial: AssistantMemorySyncValue) => {
    let data = initial
    return { readForSync: async () => data, applyFromSync: async (_owner: string, _id: string, _available: unknown,
      expected: AssistantMemorySyncValue, next: AssistantMemorySyncValue) => {
      expect(data).toEqual(expected)
      data = next
      return true
    } }
  }
  try {
    const writer = memory(value) as unknown as AssistantMemories
    await expect(syncAccountAssistants({ ...options, store: source, memories: writer })).rejects.toMatchObject({ status: 429 })
    expect(source.assistantMemoryUpload(MESSAGING_ATHENA)?.nextPart).toBe(1)
    expect(published).toBe(false)
    await expect(syncAccountAssistants({ ...options, store: source, memories: writer })).resolves.toBe(true)
    expect(uploaded.filter(page => page.part === 0)).toHaveLength(1)
    expect(new Set(uploaded.map(page => page.id)).size).toBe(1)
    expect(source.assistantMemoryUpload(MESSAGING_ATHENA)).toBeUndefined()

    const reader = memory({ enabled: true, records: [] })
    await expect(syncAccountAssistants({ ...options, store: destination, memories: reader as unknown as AssistantMemories })).resolves.toBe(true)
    expect(await reader.readForSync()).toEqual(value)
    expect(reads).toHaveLength(staged.size)
    expect(reads[0]!.has('revision')).toBe(false)
    expect(reads.slice(1).every(query => query.get('revision') === '1')).toBe(true)
  } finally {
    source.close()
    destination.close()
    await rm(root, { recursive: true, force: true })
  }
})
