import { describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { readFactoryAiStream } from '../src/main/app-factory-ai-stream'
import { registerFactoryAi } from '../src/main/app-factory-ai'

const projectId = 'factory-app-11111111-1111-4111-8111-111111111111'
const jobId = '22222222-2222-4222-8222-222222222222'

function host(owner = 'current-owner', signedIn = true) {
  const handlers = new Map<string, (...args: unknown[]) => unknown>()
  const ipc = { handle: (channel: string, callback: (...args: unknown[]) => unknown) => handlers.set(channel, callback) }
  const frame = { processId: 1, routingId: 2 }
  const contents = Object.assign(new EventEmitter(), { mainFrame: frame })
  const window = { isDestroyed: () => false, webContents: contents }
  const model = { id: 'doubao-seed-2.0-mini', name: 'Doubao Seed 2.0 Mini' }
  const result = { text: '确认结果', model: model.name, requestId: 'request' }
  const account = {
    accountId: signedIn ? 'current-user' : undefined,
    subscribeSessionChanged: vi.fn(() => () => {}),
    factoryAiModel: vi.fn(async () => model),
    completeFactoryAi: vi.fn(async () => result)
  }
  registerFactoryAi(ipc as never, () => window as never, () => account as never,
    request => request.owner === owner)
  const request = { owner, projectId, jobId, prompt: '请解读差异' }
  return { account, model, result,
    complete: (overrides = {}, senderFrame = frame) =>
      Promise.resolve().then(() => handlers.get('app-factory:ai-complete')!({ sender: contents, senderFrame }, { ...request, ...overrides }))
  }
}

describe('app factory AI authorization', () => {
  it('dispatches bounded text directly using the current project and session', async () => {
    const fixture = host()
    await expect(fixture.complete()).resolves.toEqual(fixture.result)
    expect(fixture.account.completeFactoryAi).toHaveBeenCalledWith('请解读差异', fixture.model, expect.any(AbortSignal))
  })

  it('does not submit on invalid input, stale owner, unsigned-in account, or a child frame', async () => {
    const fixture = host()
    await expect(fixture.complete({ prompt: '  ' })).rejects.toThrow('请求无效')
    await expect(fixture.complete({ owner: 'previous-owner' })).rejects.toThrow('账号已切换')
    await expect(fixture.complete({}, { processId: 5, routingId: 1 })).rejects.toThrow('main EWork Odyssey window')
    await expect(host('current-owner', false).complete()).rejects.toThrow('请登录')
    expect(fixture.account.completeFactoryAi).not.toHaveBeenCalled()
  })

  it('reads a split UTF-8 SSE reply, excluding reasoning and usage records', async () => {
    const encoder = new TextEncoder()
    const encoded = encoder.encode('data: {"choices":[{"delta":{"reasoning_content":"内部","content":"结果"}}]}\r\n\r\ndata: {"usage":{"total_tokens":30}}\n\ndata: [DONE]\n\n')
    const body = new ReadableStream({
      start(controller) {
        for (const byte of encoded) controller.enqueue(Uint8Array.of(byte))
        controller.close()
      }
    })
    await expect(readFactoryAiStream(new Response(body))).resolves.toBe('结果')
    await expect(readFactoryAiStream(new Response('data: {"choices":[{"delta":{"content":"部分"}}]}\n\n'))).rejects.toThrow('完整')
  })
})
