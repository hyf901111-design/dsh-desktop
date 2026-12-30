import { spawn, type ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { resolve } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { tryCopyMacProfile } from '../src/main/macos-profile-copy'

vi.mock('node:child_process', () => ({ spawn: vi.fn() }))

afterEach(() => { vi.resetAllMocks() })

const source = '- 测试插件 & resources'
const destination = 'private staging/web'

function writer(started = true) {
  const child = Object.assign(new EventEmitter(), {
    pid: started ? 42 : undefined, kill: vi.fn(() => true)
  })
  vi.mocked(spawn).mockReturnValue(child as unknown as ChildProcess)
  return child
}

it('copies literal absolute paths with the system clone tool and keeps symbolic links intact', async () => {
  const child = writer()
  const done = tryCopyMacProfile(source, destination)
  expect(spawn).toHaveBeenCalledExactlyOnceWith(
    '/bin/cp', ['-cRpP', resolve(source), resolve(destination)], { stdio: 'ignore' }
  )
  child.emit('close', 0, null)
  await expect(done).resolves.toBe(true)
})

it('does not start a writer for an already cancelled installation', async () => {
  const signal = AbortSignal.abort(new Error('stopped'))
  await expect(tryCopyMacProfile(source, destination, signal)).rejects.toBe(signal.reason)
  expect(spawn).not.toHaveBeenCalled()
})

it('does not release the profile lock or staging directory before the cancelled writer closes', async () => {
  const child = writer()
  const control = new AbortController()
  const done = tryCopyMacProfile(source, destination, control.signal)
  const settled = vi.fn()
  const observed = done.then(settled, settled)
  control.abort(new Error('stopped'))
  expect(child.kill).toHaveBeenCalledOnce()
  child.emit('error', Object.assign(new Error('stopping'), { code: 'ESRCH' }))
  await new Promise(resolve => setImmediate(resolve))
  expect(settled).not.toHaveBeenCalled()
  child.emit('close', null, 'SIGTERM')
  await observed
  expect(settled).toHaveBeenCalledWith(control.signal.reason)
  await expect(done).rejects.toBe(control.signal.reason)
})

it('does not publish or retry a partially copied profile, even when the writer was signalled', async () => {
  for (const [code, signal] of [[1, null], [null, 'SIGTERM']] as const) {
    const child = writer()
    const done = tryCopyMacProfile(source, destination)
    child.emit('close', code, signal)
    await expect(done).rejects.toThrow('status ' + (code ?? signal))
  }
})

it('falls back only when the system tool is absent before the copy starts', async () => {
  for (const [code, started] of [['ENOENT', false], ['EACCES', false], ['ENOENT', true]] as const) {
    const child = writer(started)
    const done = tryCopyMacProfile(source, destination)
    const failure = Object.assign(new Error('spawn'), { code })
    child.emit('error', failure)
    child.emit('close', -1, null)
    if (code === 'ENOENT' && !started) await expect(done).resolves.toBe(false)
    else await expect(done).rejects.toBe(failure)
  }
})
