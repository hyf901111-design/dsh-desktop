import { expect, it } from 'vitest'
import { HistorySearch } from '../src/main/history/search'
import type { Rpc } from '../src/main/scheduled/task-runner'

const id = (n: number) => 'session-00000000-0000-0000-0000-' + String(n).padStart(12, '0')

it('retrieves actual original messages from allowed sessions and enforces project and source boundaries', async () => {
  const calls: string[] = []
  const rpc = (async (method: string, args: { sessionId?: string }) => {
    if (method === 'session.search') return {
      hasMore: false, items: [1, 2, 3, 4, 5].map(n => ({ sessionId: id(n), seq: 36, snippet: '工具协议' }))
    }
    if (method === 'workspace.list') return { items: [{ sessionIds: [id(8), id(1), id(2), id(3), id(4)] }], archivedSessionIds: [id(3)] }
    if (method === 'session.list') return { items: [1, 2, 3, 4, 5].map(n => ({ sessionId: id(n),
      ...(n === 4 ? { origin: 'subagent', parentSessionId: id(1) } : {}) })) }
    calls.push(args.sessionId!)
    return { events: [{ event: { seq: 36, type: 'user/message', data: {
      message: { source: { kind: 'user' }, content: [{ type: 'text', text: '决定用工具协议交付演示文稿' }] }
    } } }] }
  }) as Rpc
  const service = new HistorySearch({ rpc, allowed: session => session !== id(2), identity: () => 'a' })
  const result = await service.search('工具协议', { currentId: id(8), projectOnly: true, limit: 5 })
  expect(calls).toEqual([id(1)])
  expect(result.items).toEqual([{ sessionId: id(1), seq: 36, role: 'user', excerpt: '决定用工具协议交付演示文稿',
    citation: 'sherlock-history://session/' + id(1) + '/36' }])
  await expect(service.open(id(2), 36)).rejects.toThrow('会话来源不可用')
  await expect(service.open(id(3), 36)).rejects.toThrow('会话来源不可用')
  await expect(service.open(id(4), 36)).rejects.toThrow('会话来源不可用')
  await expect(service.open(id(1), 36)).resolves.toMatchObject({ seq: 36, role: 'user' })
})
