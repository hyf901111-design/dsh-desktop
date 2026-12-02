import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createResearchVoiceHelper } from '../src/main/state/research-voice-helper'
import type { ResearchVoiceNativeEvent } from '../src/shared/research-voice'

const cleanups: Array<() => Promise<void> | void> = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), 'sherlock voice '))
  cleanups.push(() => rm(directory, { recursive: true, force: true }))
  await writeFile(join(directory, 'ggml-base-q5_1.bin'), '')
  const executable = join(directory, 'sherlock-research-voice')
  await writeFile(executable, `#!/usr/bin/env node
const [model, language] = process.argv.slice(2)
process.stdout.write("state\\tlistener-internal-state\\n")
if (!model.endsWith("ggml-base-q5_1.bin") || language !== "zh") {
  process.stdout.write("error\\tmodel-unavailable\\n")
  process.exit(1)
}
process.stdout.write("state\\tlistening\\nlevel\\t0.25\\n")
process.stdin.once("data", (data) => {
  if (String(data) !== "s") process.exit(2)
  process.stdout.write("state\\ttranscribing\\nfina")
  setImmediate(() => process.stdout.write("l\\t市场分析\\n"))
})`, { mode: 0o755 })
  const voice = createResearchVoiceHelper(directory, 'linux')
  const events: ResearchVoiceNativeEvent[] = []
  voice.init(event => events.push(event))
  cleanups.push(() => voice.dispose())
  return { voice, events }
}

describe.skipIf(process.platform === 'win32')('Linux speech helper protocol', () => {
  it('relays the actual child’s output and finishes only the current request', async () => {
    const { voice, events } = await fixture()
    voice.start('capture', 'zh-CN')
    await vi.waitFor(() => expect(events).toContainEqual({ requestId: 'capture', type: 'level', level: 0.25 }), { timeout: 3000 })
    voice.stop('stale-request')
    voice.stop('capture')
    voice.stop('capture')
    await vi.waitFor(() => expect(events.at(-1)).toEqual({ requestId: 'capture', type: 'final', text: '市场分析' }), { timeout: 3000 })
    expect(events).toEqual([
      { requestId: 'capture', type: 'state', state: 'listening' },
      { requestId: 'capture', type: 'level', level: 0.25 },
      { requestId: 'capture', type: 'state', state: 'transcribing' },
      { requestId: 'capture', type: 'final', text: '市场分析' }
    ])
  })

  it('cancels an early stop before a new capture and suppresses late output from both revoked children', async () => {
    const { voice, events } = await fixture()
    voice.start('opening', 'zh-CN')
    voice.stop('opening')
    voice.start('revoked', 'zh-CN')
    voice.cancel('revoked')
    voice.start('current', 'zh-CN')
    await vi.waitFor(() => expect(events.at(-1)).toEqual({ requestId: 'current', type: 'level', level: 0.25 }), { timeout: 3000 })
    expect(events).toEqual([
      { requestId: 'opening', type: 'cancelled' },
      { requestId: 'current', type: 'state', state: 'listening' },
      { requestId: 'current', type: 'level', level: 0.25 }
    ])
  })
})
