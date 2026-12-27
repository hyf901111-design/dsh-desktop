import { mkdtemp, mkdir, writeFile, readFile, rm, symlink, lstat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { renderTroy } from '../scripts/build-odyssey-troy.mjs'
import afterPack from '../scripts/restore-packaged-runtime-patches.mjs'

vi.mock('../scripts/lib/research-runtime-parity.mjs', () => ({ verifyResearchRuntimeParity: vi.fn() }))
vi.mock('../scripts/lib/profile-runtime-patches.mjs', () => ({
  syncProfileRuntimePatches: vi.fn(), verifyProfileRuntimePatches: vi.fn()
}))
vi.mock('../scripts/lib/bundled-task-python.mjs', () => ({ installBundledTaskPython: vi.fn() }))

let temp
beforeEach(async () => {
  temp = await mkdtemp(path.join(os.tmpdir(), 'mac-prebuilds-'))
  await mkdir(path.join(temp, 'node_modules/npm'), { recursive: true })
})
afterEach(async () => { await rm(temp, { recursive: true, force: true }) })

async function target(directory = 'mac-arm64', platform = 'darwin', arch = 3) {
  const appOutDir = path.join(temp, directory)
  const resources = path.join(appOutDir, platform === 'darwin' ? 'Fixture.app/Contents/Resources' : 'resources')
  await file(resources, 'app/out/main/odyssey-troy.html', renderTroy())
  return {
    resources,
    context: { arch, appOutDir, electronPlatformName: platform, packager: { projectDir: temp, appInfo: { productFilename: 'Fixture' } } }
  }
}

async function file(root, relative, contents = relative) {
  const location = path.join(root, relative)
  await mkdir(path.dirname(location), { recursive: true })
  await writeFile(location, contents)
  return location
}

it('removes confirmed foreign files in both offline roots and preserves unknowns, local binaries and the profile receipt', async () => {
  const { resources, context } = await target()
  const removed = [], kept = []
  for (const modules of ['app/node_modules', 'sherlock-plugin-profile/modules']) {
    for (const [name, version, foreign, local] of [
      ['onnxruntime-node', '1.31.1', 'bin/napi-v6/linux/x64/libonnxruntime.so.1', 'bin/napi-v6/darwin/arm64/onnxruntime_binding.node'],
      ['node-pty', '1.1.0', 'prebuilds/win32-x64/conpty/conpty.dll', 'prebuilds/darwin-arm64/pty.node']
    ]) {
      const pkg = path.join(resources, modules, name)
      await file(pkg, 'package.json', JSON.stringify({ name, version }))
      removed.push(await file(pkg, foreign))
      for (const relative of [local, foreign + '.unknown']) {
        kept.push([await file(pkg, relative), relative])
      }
    }
  }
  const stamp = await file(resources, 'sherlock-plugin-profile/sherlock-profile-content.sha256', 'packaged-content')
  await afterPack(context)
  await afterPack(context)
  for (const location of removed) await expect(lstat(location)).rejects.toMatchObject({ code: 'ENOENT' })
  for (const [location, bytes] of kept) expect(await readFile(location, 'utf8')).toBe(bytes)
  expect(await readFile(stamp, 'utf8')).toBe('packaged-content')
})

it('preserves changed dependency versions and never follows a package or prebuild directory symlink', async () => {
  const { resources, context } = await target()
  const main = path.join(resources, 'app/node_modules')
  const profile = path.join(resources, 'sherlock-plugin-profile/modules')
  const external = path.join(temp, 'source')
  const foreign = 'bin/napi-v6/linux/x64/libonnxruntime.so.1'
  const ptyFile = 'prebuilds/darwin-x64/pty.node'
  const kept = await file(main, 'node-pty/' + ptyFile)
  await file(main, 'node-pty/package.json', JSON.stringify({ name: 'node-pty', version: '2.0.0' }))
  await file(external, 'package.json', JSON.stringify({ name: 'onnxruntime-node', version: '1.31.1' }))
  await file(external, 'bin/napi-v6/darwin/arm64/onnxruntime_binding.node')
  await file(main, 'node-pty/prebuilds/darwin-arm64/pty.node')
  const outside = await file(external, foreign)
  await symlink(external, path.join(main, 'onnxruntime-node'), 'dir')
  await file(profile, 'onnxruntime-node/package.json', JSON.stringify({ name: 'onnxruntime-node', version: '1.31.1' }))
  await symlink(path.join(external, 'bin'), path.join(profile, 'onnxruntime-node/bin'), 'dir')
  await afterPack(context)
  expect(await readFile(kept, 'utf8')).toBe('node-pty/' + ptyFile)
  expect(await readFile(outside, 'utf8')).toBe(foreign)
})

it.each([
  ['mac-universal-arm64-temp', 'darwin', 3], ['mac-universal', 'darwin', 4],
  ['mac', 'darwin', 1], ['linux-unpacked', 'linux', 3], ['win-unpacked', 'win32', 1]
])('keeps foreign prebuilds in %s', async (directory, platform, arch) => {
  const { resources, context } = await target(directory, platform, arch)
  const pkg = path.join(resources, 'app/node_modules/node-pty')
  await file(pkg, 'package.json', JSON.stringify({ name: 'node-pty', version: '1.1.0' }))
  await file(pkg, 'prebuilds/darwin-arm64/pty.node')
  const keep = await file(pkg, 'prebuilds/win32-x64/conpty.node', 'foreign')
  await afterPack(context)
  expect(await readFile(keep, 'utf8')).toBe('foreign')
})
