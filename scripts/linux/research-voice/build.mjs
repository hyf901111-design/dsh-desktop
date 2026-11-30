import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const directory = dirname(fileURLToPath(import.meta.url))
const execute = promisify(execFile)
const version = '1.8.2'
const archive = {
  name: 'whisper-v' + version + '.tar.gz',
  url: 'https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/refs/tags/v' + version,
  sha256: 'bcee25589bb8052d9e155369f6759a05729a2022d2a8085c1aa4345108523077'
}
const model = {
  name: 'ggml-base-q5_1.bin',
  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/f281eb45af861ab5e5297d23694b7d46e090c02c/ggml-base-q5_1.bin?download=true',
  sha256: '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898'
}

async function verified(path, expected) {
  try {
    const digest = createHash('sha256')
    for await (const bytes of createReadStream(path)) digest.update(bytes)
    return digest.digest('hex') === expected
  } catch { return false }
}

async function prepare(directory, asset) {
  const destination = join(directory, asset.name)
  if (await verified(destination, asset.sha256)) return destination
  const temporary = destination + '.' + process.pid + '.partial'
  try {
    const local = process.env.EWORK_LINUX_VOICE_SOURCE
    if (local) {
      await copyFile(join(local, asset.name), temporary)
    } else {
      const response = await fetch(asset.url, { signal: AbortSignal.timeout(180_000) })
      if (!response.ok || !response.body) throw new Error(`Linux voice: unable to download ${asset.name} (HTTP ${response.status}).`)
      await pipeline(Readable.fromWeb(response.body), createWriteStream(temporary))
    }
    if (!await verified(temporary, asset.sha256)) throw new Error('Linux voice: integrity check failed for ' + asset.name)
    await rename(temporary, destination)
    return destination
  } finally {
    await rm(temporary, { force: true })
  }
}

export async function buildLinuxResearchVoice(projectRoot) {
  if (!['arm64', 'x64'].includes(process.arch)) throw new Error('Unsupported Linux voice architecture: ' + process.arch)
  const cache = join(projectRoot, 'build', 'native', '.linux-research-voice-cache', process.arch)
  const output = join(projectRoot, 'build', 'native', 'linux-research-voice')
  await Promise.all([mkdir(cache, { recursive: true }), mkdir(output, { recursive: true })])
  const [sourceArchive] = await Promise.all([prepare(cache, archive), prepare(output, model)])
  const source = join(cache, 'whisper.cpp-' + version)
  const cmakeBuild = join(cache, 'cmake')
  const ready = join(source, '.sherlock-verified-source')
  if (await readFile(ready, 'utf8').catch(() => '') !== archive.sha256) {
    await rm(source, { recursive: true, force: true })
    await execute('tar', ['-xzf', sourceArchive, '-C', cache])
    await writeFile(ready, archive.sha256)
  }
  try {
    await execute('cmake', ['-S', directory, '-B', cmakeBuild, '-DCMAKE_BUILD_TYPE=Release', '-DWHISPER_SOURCE=' + source], { maxBuffer: 4 * 1024 * 1024 })
    await execute('cmake', ['--build', cmakeBuild, '--parallel', String(Math.min(6, availableParallelism())), '--target', 'sherlock-research-voice'], { maxBuffer: 4 * 1024 * 1024 })
  } catch (error) {
    throw new Error(['Linux voice build requires CMake and a native C/C++ toolchain.', error.message, error.stderr].filter(Boolean).join('\n'), { cause: error })
  }
  const whisperLicense = await readFile(join(source, 'LICENSE'), 'utf8')
  const miniaudioSource = await readFile(join(source, 'examples', 'miniaudio.h'), 'utf8')
  const miniaudioLicense = miniaudioSource.slice(miniaudioSource.lastIndexOf('ALTERNATIVE 2 - MIT No Attribution')).split('*/')[0]
  const voiceExecutable = join(output, 'sherlock-research-voice')
  const temporaryExecutable = voiceExecutable + '.' + process.pid + '.partial'
  try {
    await copyFile(join(cmakeBuild, 'sherlock-research-voice'), temporaryExecutable)
    await rename(temporaryExecutable, voiceExecutable)
  } finally {
    await rm(temporaryExecutable, { force: true })
  }
  await Promise.all([
    writeFile(join(output, 'whisper-cpp-LICENSE.txt'), whisperLicense),
    copyFile(join(directory, 'whisper-model-LICENSE.txt'), join(output, 'whisper-model-LICENSE.txt')),
    writeFile(join(output, 'miniaudio-LICENSE.txt'), miniaudioLicense)
  ])
  return { output: voiceExecutable, arch: process.arch }
}
