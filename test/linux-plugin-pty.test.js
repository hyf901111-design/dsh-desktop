import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { prepareLinuxPluginPty } from '../scripts/linux/plugin-pty/build.mjs'

let profile
beforeEach(async () => { profile = await mkdtemp(path.join(tmpdir(), 'linux-plugin-pty-test-')) })
afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(profile, { recursive: true, force: true })
})

it('leaves all other platform profiles untouched', async () => {
  for (const [platform, arch] of [['darwin', 'arm64'], ['win32', 'x64'], ['linux', 'ia32']]) {
    expect(await prepareLinuxPluginPty(profile, platform, arch)).toBe('')
  }
})

it('rejects a missing native binding for an unreviewed package source', async () => {
  const pty = path.join(profile, 'node_modules/node-pty')
  await mkdir(pty, { recursive: true })
  await writeFile(path.join(pty, 'package.json'), JSON.stringify({ name: 'node-pty', version: '9.9.9' }))
  await expect(prepareLinuxPluginPty(profile, 'linux', 'x64')).rejects.toThrow('node-pty@9.9.9')
})

it.each(['x64', 'arm64'])('verifies the Linux %s binding and rejects a broken loader', async arch => {
  vi.stubEnv('EWORK_LINUX_VOICE_UOS_SYSROOT', '')
  const pty = path.join(profile, 'node_modules/node-pty')
  await mkdir(path.join(pty, 'prebuilds', 'linux-' + arch), { recursive: true })
  await writeFile(path.join(pty, 'package.json'), JSON.stringify({ name: 'node-pty', version: '1.1.0' }))
  const binary = path.join(pty, 'prebuilds', 'linux-' + arch, 'pty.node')
  await writeFile(binary, 'linux-binding')
  await writeFile(path.join(pty, 'index.js'), "throw Error('cannot load native PTY')")
  await expect(prepareLinuxPluginPty(profile, 'linux', arch)).rejects.toThrow('cannot load native PTY')
  await writeFile(path.join(pty, 'index.js'), `exports.spawn = () => {
    let data, exit
    return { onData(fn) { data = fn }, onExit(fn) { exit = fn }, write(text) { data('verified-' + text.trim()); exit({ exitCode: 0 }) } }
  }`)
  expect(await prepareLinuxPluginPty(profile, 'linux', arch)).toBe(createHash('sha256').update('linux-binding').digest('hex'))
})
