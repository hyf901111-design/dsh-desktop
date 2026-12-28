#!/usr/bin/env node

import { execFile } from 'node:child_process'
import { access, mkdir, readdir, realpath, rename, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { buildLinuxResearchVoice } from './linux/research-voice/build.mjs'
import { buildWindowsResearchVoice } from './windows/research-voice/build.mjs'

const execute = promisify(execFile)
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

async function exists(file) {
  try { await access(file); return true } catch { return false }
}

export async function findNodeApiHeaders() {
  const explicit = process.env.SHERLOCK_NODE_API_INCLUDE
  if (explicit) {
    const directory = path.resolve(explicit)
    if (!await exists(path.join(directory, 'node_api.h'))) throw new Error('SHERLOCK_NODE_API_INCLUDE does not contain node_api.h.')
    return directory
  }
  for (const cache of [
    path.join(os.homedir(), 'Library', 'Caches', 'node-gyp'),
    path.join(os.homedir(), '.cache', 'node-gyp')
  ]) {
    const versions = await readdir(cache).catch(() => [])
    versions.sort((left, right) => right.localeCompare(left, undefined, { numeric: true }))
    for (const version of versions.filter((value) => /^\d+\.\d+\.\d+$/.test(value))) {
      const directory = path.join(cache, version, 'include', 'node')
      if (await exists(path.join(directory, 'node_api.h'))) return directory
    }
  }
  for (const directory of ['/opt/homebrew/include/node', '/usr/local/include/node']) {
    if (await exists(path.join(directory, 'node_api.h'))) return directory
  }
  throw new Error('Node-API headers were not found. Install Node headers with node-gyp, or set SHERLOCK_NODE_API_INCLUDE to their include/node directory.')
}

export async function buildResearchVoice(options = {}) {
  // The audio-file diagnostic is built only by the isolated test client.
  // It has no CLI switch or route to the packaged native output.
  if (options.pcmLab) {
    const dir = path.dirname(path.resolve(options.output ?? '.'))
    const relative = path.relative(projectRoot, dir)
    if (process.platform !== 'darwin' || options.platform || options.testing ||
        !/^output\/siren-pcm-[a-z0-9-]+\/tools$/u.test(relative) ||
        path.basename(options.output ?? '') !== 'research-voice.node' || await realpath(dir) !== dir)
      throw Error('PCM diagnostics require their own physical macOS test directory.')
  }
  if (options.platform && options.platform !== 'win32') {
    throw new Error('Use --platform win32 for a Windows voice cross-build. Build other voice targets natively.')
  }
  if (process.platform === 'win32' || options.platform === 'win32') {
    if (options.testing || options.output) throw new Error('The Windows voice build uses the packaged output directory.')
    return buildWindowsResearchVoice(projectRoot, { arch: options.arch, toolchain: process.env.EWORK_WINDOWS_VOICE_LLVM_MINGW })
  }
  if (process.platform === 'linux') {
    if (options.testing || options.output || options.arch && options.arch !== process.arch) {
      throw new Error('Build Linux research voice on the target architecture without macOS test/output options.')
    }
    return buildLinuxResearchVoice(projectRoot, { uosSysroot: process.env.EWORK_LINUX_VOICE_UOS_SYSROOT })
  }
  if (process.platform !== 'darwin') {
    await mkdir(path.join(projectRoot, 'build', 'native'), { recursive: true })
    return { skipped: true, reason: 'unsupported platform' }
  }
  const arch = options.arch ?? process.arch
  if (!['arm64', 'x64'].includes(arch)) throw new Error(`Unsupported macOS voice architecture: ${arch}`)
  const output = path.resolve(options.output ?? path.join(projectRoot, 'build', 'native', 'research-voice.node'))
  if (options.testing && output === path.join(projectRoot, 'build', 'native', 'research-voice.node')) {
    throw new Error('The native test build must use a separate output path.')
  }
  const headers = await findNodeApiHeaders()
  const temporary = `${output}.${process.pid}.tmp`
  const analyzer = temporary + '.o'
  const cpu = arch === 'x64' ? 'x86_64' : 'arm64'
  await mkdir(path.dirname(output), { recursive: true })
  try {
    // Older SDKs still build the streaming-only recognizer. On modern SDKs
    // weak availability checks keep the same binary usable on macOS 12+.
    const sdk = await execute('/usr/bin/xcrun', ['--sdk','macosx','--show-sdk-version'])
    const extra = []
    if (Number.parseInt(sdk.stdout, 10) >= 26) {
      await execute('/usr/bin/xcrun', ['swiftc','-O','-parse-as-library','-emit-object',
        '-target', cpu + '-apple-macos12.0', path.join(projectRoot, 'scripts', 'macos', 'command-analyzer.swift'), '-o', analyzer])
      const swift = await execute('/usr/bin/xcrun', ['--find','swiftc'])
      const root = path.resolve(path.dirname(swift.stdout.trim()), '../lib/swift/macosx')
      extra.push('-DSV_ANALYZER=1', analyzer, '-L' + root, '-Wl,-rpath,/usr/lib/swift')
    }
    await execute('/usr/bin/xcrun', [
      'clang++', '-std=c++17', '-O2', '-Wall', '-Wextra', '-Werror',
      '-bundle', '-undefined', 'dynamic_lookup', '-fobjc-arc',
      '-mmacosx-version-min=12.0', '-arch', cpu, ...extra,
      '-DNAPI_VERSION=8', ...(options.testing ? ['-DSHERLOCK_VOICE_TESTING=1'] : []),
      ...(options.pcmLab ? ['-DSHERLOCK_VOICE_PCM_LAB=1'] : []),
      '-I', headers,
      '-framework', 'Carbon', '-framework', 'AppKit', '-framework', 'AVFoundation', '-framework', 'Speech',
      path.join(projectRoot, 'scripts', 'macos', 'research-voice.mm'), '-o', temporary
    ], { maxBuffer: 4 * 1024 * 1024 })
    await rename(temporary, output)
  } finally {
    await rm(temporary, { force: true })
    await rm(analyzer, { force: true })
  }
  return { output, arch, testing: options.testing === true }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const options = {}
    for (let index = 2; index < process.argv.length; index++) {
      const key = process.argv[index]
      if (key === '--testing') options.testing = true
      else if (['--arch', '--output', '--platform'].includes(key) && process.argv[index + 1]) options[key.slice(2)] = process.argv[++index]
      else throw new Error(`Unknown native voice build argument: ${key}`)
    }
    const result = await buildResearchVoice(options)
    console.log(result.skipped ? 'Research voice build skipped (unsupported platform).' : `Research voice built: ${result.output} (${result.arch}${result.testing ? ', test-only' : ''})`)
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
