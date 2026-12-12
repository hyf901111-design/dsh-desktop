import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { HarnessRuntime, harnessStartupTimeout } from '../src/main/runtime/harness-runtime'

let runtime: HarnessRuntime
let root: string
afterEach(async () => {
  await runtime?.stop()
  if (root) await rm(root, { recursive: true, force: true })
})

async function startFixture(mode: 'retry' | 'stall' | 'failure') {
  root = await mkdtemp(join(tmpdir(), 'ework-startup-retry-'))
  const entry = join(root, 'fixture.cjs')
  await writeFile(entry, `
    const port = Number(process.argv.at(-1))
    if (process.argv[2] === 'failure') {
      console.error('[harness-node] DSH entry failed: broken plugin')
      process.exit(1)
    } else if (process.argv[2] === 'stall') {
      console.error('Warning: startup in progress')
      setInterval(() => {}, 1000)
    } else {
      require('node:http').createServer((req, res) => {
        if (req.method === 'GET') {
          res.setHeader('Content-Type', 'text/html')
          return res.end('<html></html>')
        }
        let request = ''
        req.on('data', chunk => { request += chunk })
        req.on('end', () => {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({
            type: 'server-response', rpcId: JSON.parse(request).rpcId,
            result: { ok: true, value: { version: '1' } }
          }))
        })
      }).listen(port, '127.0.0.1')
    }
  `)
  const children: ChildProcessWithoutNullStreams[] = []
  const ports: string[] = []
  const phases: string[] = []
  runtime = new HarnessRuntime({
    dshHome: root, dshEntryPath: entry, nodeEntryPath: entry, dshPatchPath: entry,
    nodeExecutablePath: process.execPath, logPath: join(root, 'harness.log'),
    bundledSkillDirectory: root, bundledWebSearchEntry: '', bundledMarketInstallerEntry: '',
    bundledResearchTaskEntry: '', localSearchToken: '', localSearchUrl: '',
    startupTimeoutMs: 1500,
    launchProcess(executable, args) {
      const port = args.at(-1)!
      const behavior = mode === 'retry' && !children.length ? 'stall' : mode
      const child = spawn(executable, [entry, behavior, port])
      children.push(child)
      ports.push(port)
      return child
    },
    onChanged: snapshot => phases.push(snapshot.phase)
  })
  const operation = runtime.start(root)
  return { operation, children, ports, phases }
}

it('extends the initial Mac upgrade deadline only', () => {
  expect(harnessStartupTimeout('darwin', true)).toBe(90_000)
  expect(harnessStartupTimeout('darwin', false)).toBe(45_000)
  expect(harnessStartupTimeout('linux', true)).toBe(45_000)
  expect(harnessStartupTimeout('win32', true)).toBe(120_000)
})

it('waits for exit and retries a timed-out startup once without showing recovery', async () => {
  const { operation, children, ports, phases } = await startFixture('retry')
  await operation
  expect(new Set(ports).size).toBe(2)
  expect(children[0]!.signalCode ?? children[0]!.exitCode).not.toBeNull()
  expect(phases).not.toContain('failed')
  expect(runtime.snapshot().phase).toBe('ready')
  expect(runtime.snapshot().logs.join('\n')).toContain('host.describe ready')
})

it('reports just one failure after two unresponsive attempts', async () => {
  const { operation, children, phases } = await startFixture('stall')
  await operation
  expect(children).toHaveLength(2)
  expect(phases.filter(phase => phase === 'failed')).toHaveLength(1)
  expect(runtime.snapshot().message).toContain('did not become ready')
})

it('preserves the original plugin failure without a timeout retry', async () => {
  const { operation, children } = await startFixture('failure')
  await operation
  expect(children).toHaveLength(1)
  expect(runtime.snapshot().message).toContain('broken plugin')
})

it('does not respawn after quit during startup', async () => {
  const { operation, children, phases } = await startFixture('stall')
  await vi.waitFor(() => expect(children).toHaveLength(1))
  await runtime.stop()
  await operation
  expect(children).toHaveLength(1)
  expect(phases).not.toContain('failed')
  expect(runtime.snapshot().phase).toBe('idle')
})
