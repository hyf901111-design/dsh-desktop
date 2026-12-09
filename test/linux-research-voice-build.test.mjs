import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'vitest'
import { buildLinuxResearchVoice } from '../scripts/linux/research-voice/build.mjs'

const supportedHost = process.platform === 'linux' && process.arch === 'x64'

it.skipIf(!supportedHost)('rejects a non-UOS glibc baseline before preparing voice assets', async ({ onTestFinished }) => {
  const root = await mkdtemp(join(tmpdir(), 'ework-uos-voice-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  // Keep a skipped validation from accessing the network.
  const originalSource = process.env.EWORK_LINUX_VOICE_SOURCE
  process.env.EWORK_LINUX_VOICE_SOURCE = root
  onTestFinished(() => {
    if (originalSource === undefined) delete process.env.EWORK_LINUX_VOICE_SOURCE
    else process.env.EWORK_LINUX_VOICE_SOURCE = originalSource
  })
  const sysroot = join(root, 'sysroot')
  const include = join(sysroot, 'usr', 'include')
  await mkdir(include, { recursive: true })
  await writeFile(join(include, 'features.h'), '#define __GLIBC__ 2\n#define __GLIBC_MINOR__ 36\n')
  await assert.rejects(buildLinuxResearchVoice(root, { uosSysroot: sysroot }), /requires.*glibc 2\.28/i)
})
