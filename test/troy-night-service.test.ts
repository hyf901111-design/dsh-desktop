import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import type { BrowserWindow } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { allowsTroyMicrophone, createTroyService } from '../src/main/troy-night'

const api = vi.hoisted(() => ({
  troyCredential: vi.fn(),
  troyInference: vi.fn(),
  troyTranscribe: vi.fn(),
  troySpeech: vi.fn()
}))
vi.mock('../src/main/troy-inference', () => api)

function harness() {
  const state = { owner: 'play', focused: true, closed: false }
  const events = new EventEmitter()
  const window = {
    webContents: events, isFocused: () => state.focused, isDestroyed: () => state.closed
  } as unknown as BrowserWindow
  const request = createTroyService('unused', () => state.owner, () => window)
  return { state, events, window, request }
}

const order = () => ({ kind: 'text' as const, id: randomUUID(), body: '{"玩家":"收弓"}' })
beforeEach(() => {
  vi.resetAllMocks()
  api.troyCredential.mockResolvedValue('only-main-knows-this')
})
afterEach(() => { vi.useRealTimers() })

describe('Troy chapter II desktop bridge', () => {
  it('returns only readiness to the active account, keeps captured audio and speech in separate channels', async () => {
    const { request } = harness()
    expect(await request('elsewhere', { kind: 'ready' })).toEqual({ status: 403 })
    expect(await request('play', { kind: 'ready' })).toEqual({ status: 200 })
    const pcm = Uint8Array.of(26, 14)
    api.troyTranscribe.mockResolvedValue('到我身边')
    expect(await request('play', { kind:'listen', id:randomUUID(), pcm })).toEqual({
      status: 200, body: JSON.stringify({ text:'到我身边' })
    })
    const audio = Uint8Array.of(13, 9, 5)
    api.troySpeech.mockResolvedValue(audio)
    expect(await request('play', { ...order(), kind:'line' })).toEqual({ status:200, body:audio })
    expect(api.troyInference).not.toHaveBeenCalled()
    expect((await request('play', { kind:'listen', id:randomUUID(), pcm:Uint8Array.of(1) })).status).toBe(413)
    expect(api.troyTranscribe).toHaveBeenCalledTimes(1)
    api.troyCredential.mockResolvedValue(undefined)
    expect(await request('play', order())).toEqual({ status:503 })
  })

  it('limits the microphone lease to the active focused window and expires it even if a frame disappears', async () => {
    vi.useFakeTimers()
    const { request, state, window } = harness()
    const lease = { kind:'lease' as const, id:randomUUID() }
    state.focused = false
    expect((await request('play', lease)).status).toBe(403)
    state.focused = true
    expect((await request('play', lease)).status).toBe(200)
    expect(allowsTroyMicrophone(window, 'play')).toBe(true)
    expect(allowsTroyMicrophone(window, 'other')).toBe(false)
    expect(allowsTroyMicrophone(harness().window, 'play')).toBe(false)
    expect((await request('play', lease)).status).toBe(409)
    await request('other', { ...lease, kind:'release' })
    expect(allowsTroyMicrophone(window, 'play')).toBe(true)
    vi.advanceTimersByTime(10001)
    expect(allowsTroyMicrophone(window, 'play')).toBe(false)
    expect((await request('play', lease)).status).toBe(200)
    await request('play', { ...lease, kind:'release' })
    expect(allowsTroyMicrophone(window, 'play')).toBe(false)
  })

  it('does not return late voice or planner results to another player', async () => {
    const { request, state, events } = harness()
    api.troyInference.mockImplementation(async () => {
      state.owner = 'switched'
      return { plan: { action: 'obsolete' } }
    })
    expect(await request('play', order())).toEqual({ status:409 })
    expect(events.listenerCount('destroyed')).toBe(0)
    api.troySpeech.mockRejectedValue(new Error('private provider response'))
    expect(await request('switched', { ...order(), kind:'line' })).toEqual({ status:503 })
  })

  it('cancels only matching work and frees the queue on restart and window close', async () => {
    const { request, state, events } = harness()
    api.troyInference.mockImplementation((_key: string, _body: unknown, signal: AbortSignal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once:true })
      }))
    const jobs = Array.from({ length:8 }, order)
    const pending = jobs.map(job => request('play', job))
    expect((await request('play', order())).status).toBe(429)
    const cancel = { kind:'cancel' as const, id:jobs[0]!.id }
    await request('other', cancel)
    expect(events.listenerCount('destroyed')).toBe(8)
    await request('play', cancel)
    expect(await pending[0]).toEqual({ status:408 })
    expect(events.listenerCount('destroyed')).toBe(7)
    api.troyInference.mockResolvedValueOnce({ plan: {} })
    expect((await request('play', order())).status).toBe(200)
    state.closed = true
    events.emit('destroyed')
    expect((await Promise.all(pending)).every(r => r.status===408)).toBe(true)
    expect(events.listenerCount('destroyed')).toBe(0)
  })
})
