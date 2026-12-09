import { EventEmitter } from 'node:events'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { copyWindowsProfile } from '../src/main/windows-profile-copy'

vi.mock('node:child_process', async original => ({
  ...await original<typeof import('node:child_process')>(), spawn: vi.fn()
}))

let root: string
let source: string
let target: string
const input = 'offline plugin file'
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'windows-profile-copy-'))
  source = join(root, 'source path with spaces')
  target = join(root, 'new target')
  await mkdir(source)
  await writeFile(join(source, 'fixture'), input)
  vi.stubEnv('SystemRoot', 'C:\\Windows')
})
afterEach(async () => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
  await rm(root, { recursive: true, force: true })
})

function fakeProcess(started = true) {
  const pid = started ? 4242 : undefined
  const child = Object.assign(new EventEmitter(), {
    pid, kill: vi.fn(() => true), stdout: new EventEmitter(), stderr: new EventEmitter()
  })
  vi.mocked(spawn).mockReturnValue(child as unknown as ChildProcess)
  return child
}
const freshSignal = () => new AbortController().signal

it.each([0, 1])('recognizes clean Robocopy completion %i and uses literal paths and link-preserving flags', async code => {
  const child = fakeProcess()
  const done = copyWindowsProfile(source, target, freshSignal())
  const [tool, args, options] = vi.mocked(spawn).mock.calls[0]!
  expect(tool).toBe('C:\\Windows\\System32\\robocopy.exe')
  expect(args).toEqual([
    source, target, '/E', '/COPY:DAT', '/DCOPY:DAT', '/MT:8', '/R:1', '/W:1',
    '/SJ', '/SL', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'
  ])
  expect(options).toEqual({ windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  child.emit('close', code, null)
  await done
})

it.each([2, 4, 7, 8, 9, 16])('rejects unexpected staging contents or copy failure %i without a silent retry', async code => {
  const child = fakeProcess()
  const done = copyWindowsProfile(source, target, freshSignal())
  child.emit('close', code, null)
  await expect(done).rejects.toThrow(`status ${code}`)
  await expect(readFile(join(target, 'fixture'))).rejects.toMatchObject({ code: 'ENOENT' })
})

it('recognizes a localized disk-full error and waits for the writer to stop', async () => {
  const child = fakeProcess()
  const done = copyWindowsProfile(source, target, freshSignal())
  child.stdout.emit('data', Buffer.from('错误 112 (0x0000'))
  child.stdout.emit('data', Buffer.from('0070) 文件复制失败'))
  expect(child.kill).toHaveBeenCalledOnce()
  child.emit('close', null, 'SIGTERM')
  await expect(done).rejects.toMatchObject({ code: 'ENOSPC' })
})

it('holds cancellation until the native writer has closed, even after receiving an error', async () => {
  const child = fakeProcess()
  const controller = new AbortController()
  const done = copyWindowsProfile(source, target, controller.signal)
  let settled = false
  const observed = done.catch(() => { settled = true })
  controller.abort()
  expect(child.kill).toHaveBeenCalledOnce()
  child.emit('error', Object.assign(Error('stopping'), { code: 'ESRCH' }))
  await new Promise(resolve => setImmediate(resolve))
  expect(settled).toBe(false)
  child.emit('close', null, 'SIGTERM')
  await expect(done).rejects.toMatchObject({ name: 'AbortError' })
  await observed
})

it('falls back to Node file operations only when the system executable is absent', async () => {
  const child = fakeProcess(false)
  const done = copyWindowsProfile(source, target, freshSignal())
  child.emit('error', Object.assign(Error('not found'), { code: 'ENOENT' }))
  child.emit('close', -2, null)
  await done
  expect(await readFile(join(target, 'fixture'), 'utf8')).toBe(input)
})

it('propagates an explicit permission denial without retrying over the staged directory', async () => {
  const child = fakeProcess(false)
  const done = copyWindowsProfile(source, target, freshSignal())
  child.emit('error', Object.assign(Error('access denied'), { code: 'EACCES' }))
  child.emit('close', -1, null)
  await expect(done).rejects.toMatchObject({ code: 'EACCES' })
  await expect(readFile(join(target, 'fixture'))).rejects.toMatchObject({ code: 'ENOENT' })
})

it('avoids searching PATH when the Windows system directory is unavailable', async () => {
  vi.stubEnv('SystemRoot', 'relative')
  await copyWindowsProfile(source, target, freshSignal())
  expect(spawn).not.toHaveBeenCalled()
  expect(await readFile(join(target, 'fixture'), 'utf8')).toBe(input)
})
