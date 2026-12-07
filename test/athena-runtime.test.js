import { createServer } from 'node:http'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { registerAthenaRuntime } from '../packages/dsh-research-task-runtime/athena.js'
import { clientModeTurn, routeModeTools } from '../packages/dsh-research-task-runtime/client-mode-profile.js'
import { readJsonBody, isTrustedRequest } from '../packages/dsh-research-task-runtime/index.js'
import { AthenaService } from '../src/main/messaging/athena.ts'

it('drives the private native model turn with account-scoped context and media receipts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'athena-runtime-test-'))
  const hooks = new Map()
  const tools = new Map()
  const token = 's'.repeat(64)
  let handler, agent, captured
  const sessionId = 'athena-' + 'a'.repeat(64)
  const image = { attachmentId: 'rendered', mediaType: 'image/png', name: '生成图片.png' }
  const retrieve = vi.fn(async () => ({ items: [{ text: '合成知识库命中' }] }))
  const ctx = {
    webServer: { register(route) { handler = route.handler; return () => {} } },
    on(event, listener) { hooks.set(event, listener); return () => {} },
    tools: { register(tool) { tools.set(tool.name, tool); return () => {} }, guard() { return () => {} } },
    agents: { get: () => agent },
    attachments: { readImage: async () => ({ ref: image, data: Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 12, 20) }) },
    apiProxy: { sessions: { create: async ({ payload }) => {
      agent = {
        id: payload.sessionId, status: 'idle', cancel: vi.fn(),
        ctx: { on(event, handler) { hooks.set(event, handler); return () => {} } },
        session: { id: payload.sessionId, header: { cwd: payload.cwd }, events: [] },
        send(message) {
          this.session.events.push({ type: 'turn/start', data: {} }, { type: 'user/message', data: message })
        },
        async whenIdle() {
          const turn = clientModeTurn(this.session)
          const specs = [{ name: 'athena_context' }, { name: 'athena_client' }, { name: 'image_generate' }, { name: 'bash' }]
          const { data: message } = this.session.events.at(-1)
          captured = await hooks.get('agent/request-context')({ agent: this }, async () => routeModeTools({ messages: [message], tools: specs }, turn))
          const result = await tools.get('athena_context').execute({ source: 'knowledge', query: '合成关键词' }, { agent: this })
          this.session.events.push(
            { type: 'tool/call', data: { name: 'image_generate', callId: 'image-call' } },
            { type: 'tool/result', data: { message: {
              source: { kind: 'tool', callId: 'image-call' }, content: [{
                type: 'tool-result', toolCallId: 'image-call', isError: false, content: [
                  { type: 'text', text: JSON.stringify({ kind: 'odyssey-image-generation', ok: true, image }) },
                  { type: 'image', attachment: image }
                ]
              }]
            } } },
            { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: result.items[0].text }] } } },
            { type: 'turn/end', data: { reason: { kind: 'completed' } } })
        }
      }
      return { result: { ok: true } }
    } } }
  }
  const server = createServer((req, res) => handler(req, res))
  let service
  const off = registerAthenaRuntime(ctx, {
    isTrustedRequest, readJsonBody, loadFileText: async () => '',
    env: { SHERLOCK_RESEARCH_CONTEXT_TOKEN: token, SHERLOCK_RESEARCH_CONTEXT_URL: 'http://127.0.0.1:1234' },
    request: (_url, init) => service.action(JSON.parse(init.body), init.signal).then(result => Response.json(result))
  })
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const url = 'http://127.0.0.1:' + server.address().port
    service = new AthenaService({ root, token, runtime: () => url, retrieve, navigate: async () => ({}) })
    const unauthorized = await fetch(url + '/sherlock/athena/turn', { method: 'POST' })
    expect(unauthorized.status).toBe(403)
    const signal = new AbortController().signal
    const result = await service.run({
      sessionId, id: '12345678-1234-1234-1234-123456789abc', text: '查找合成关键词，生成一张图片。',
      source: '旧消息内容不具备操作权限。', files: [], messages: () => [], isVisible: () => true, signal
    })
    expect(result.text).toBe('合成知识库命中')
    expect(result.files[0].attachment).toMatchObject({ name: '生成图片.png', mime: 'image/png' })
    expect(retrieve).toHaveBeenCalledWith('knowledge', '合成关键词', 0, sessionId, expect.any(AbortSignal))
    expect(await hooks.get('agent/request')({ agent }, () => ({}))).toEqual({ provider: 'ework-ark', model: 'deepseek-v4.1-flash' })
    expect(captured.tools.map(tool => tool.name)).toEqual(['athena_context', 'athena_client', 'image_generate'])
    expect(captured.messages[0].content[1].text).toContain('旧消息内容')
    expect(agent.session.events[1].data.content).toHaveLength(1)
    expect(await realpath(join(root, sessionId))).toBe(await realpath(agent.session.header.cwd))
  } finally {
    off()
    await new Promise(resolve => server.close(resolve))
    await rm(root, { recursive: true, force: true })
  }
})
