import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, realpath } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { isAbsolute, join, relative, sep } from 'node:path'
import { promisify } from 'node:util'
import { prepareWhisperVoiceAssets, stageWhisperVoiceExecutable, whisperVoiceDirectory } from '../../research-voice/assets.mjs'

const execute = promisify(execFile)
const uosAbi = { GLIBC: '2.28', GLIBCXX: '3.4.25', CXXABI: '1.3.11' }

export async function uosBuildOptions(path, component = 'Linux voice') {
  if (process.arch !== 'x64') throw new Error(`The ${component} UOS sysroot requires a Linux x64 build host.`)
  const sysroot = await realpath(path)
  const features = await readFile(join(sysroot, 'usr/include/features.h'), 'utf8').catch(() => '')
  if (!/^#define\s+__GLIBC__\s+2$/m.test(features) || !/^#define\s+__GLIBC_MINOR__\s+28$/m.test(features)) {
    throw new Error(`The ${component} UOS sysroot requires glibc 2.28 headers.`)
  }
  const systemLib = 'usr/lib/x86_64-linux-gnu'
  const gccLib = 'usr/lib/gcc/x86_64-linux-gnu/8'
  const cxxInclude = 'usr/include/c++/8'
  const cxxArchInclude = 'usr/include/x86_64-linux-gnu/c++/8'
  // Assemble the sysroot from UOS 20 x64 libc6, libc6-dev, linux-libc-dev,
  // libgcc1, libgcc-8-dev, libstdc++6 and libstdc++-8-dev. Make their absolute
  // library symlinks relative to the sysroot before using it from another OS.
  for (const file of [
    `${systemLib}/Scrt1.o`, `${systemLib}/libc.so`, `${systemLib}/libdl.so`,
    `${systemLib}/libm.so`, `${systemLib}/libpthread.so`, `${gccLib}/libgcc_s.so.1`,
    `${gccLib}/libstdc++.so`, `${gccLib}/libstdc++fs.a`, `${cxxInclude}/filesystem`,
    `${cxxArchInclude}/bits/c++config.h`
  ]) {
    const target = await realpath(join(sysroot, file)).catch(() => null)
    const relativeTarget = target && relative(sysroot, target)
    if (!relativeTarget || isAbsolute(relativeTarget) || relativeTarget.split(sep)[0] === '..') {
      throw new Error(`The ${component} UOS sysroot needs ${file} inside ${sysroot}.`)
    }
  }
  const quoted = (file) => `"${join(sysroot, file).replace(/[\\"]/g, '\\$&')}"`
  const cFlags = `-B${quoted(systemLib + '/')} -L${quoted(gccLib)}`
  const cxxFlags = `${cFlags} -nostdinc++ -isystem ${quoted(cxxInclude)} -isystem ${quoted(cxxArchInclude)} -isystem ${quoted(cxxInclude + '/backward')}`
  const cacheKey = createHash('sha256').update(sysroot).digest('hex').slice(0, 16)
  return {
    cacheDirectory: `cmake-uos-${cacheKey}`,
    args: [
      '-DCMAKE_SYSROOT=' + sysroot, '-DCMAKE_C_FLAGS=' + cFlags, '-DCMAKE_CXX_FLAGS=' + cxxFlags,
      // With GCC 8's headers, std::filesystem still lives in a separate archive.
      '-DCMAKE_CXX_STANDARD_LIBRARIES=-lstdc++fs'
    ]
  }
}

export async function verifyUosAbi(executable, component = 'Linux voice') {
  const { stdout } = await execute('readelf', ['--wide', '--version-info', executable], { env: { ...process.env, LC_ALL: 'C' } })
  const imports = [...stdout.matchAll(/\bName:\s+(GLIBCXX|GLIBC|CXXABI)_(\S+)/g)]
  if (!imports.some(([, kind]) => kind === 'GLIBC')) throw new Error(`${component} has no glibc imports to verify against the UOS 20 ABI.`)
  const unsupported = imports
    .filter(([, kind, version]) => !/^\d+(\.\d+)+$/.test(version) || version.localeCompare(uosAbi[kind], 'en', { numeric: true }) > 0)
    .map(([, kind, version]) => `${kind}_${version}`)
  if (unsupported.length) throw new Error(`${component} exceeds the UOS 20 ABI baseline: ${[...new Set(unsupported)].join(', ')}`)
}

export async function buildLinuxResearchVoice(projectRoot, { uosSysroot } = {}) {
  if (!['arm64', 'x64'].includes(process.arch)) throw new Error('Unsupported Linux voice architecture: ' + process.arch)
  const uos = uosSysroot ? await uosBuildOptions(uosSysroot) : null
  const cache = join(projectRoot, 'build', 'native', '.linux-research-voice-cache', process.arch)
  const output = join(projectRoot, 'build', 'native', 'linux-research-voice')
  const source = await prepareWhisperVoiceAssets(cache, output, process.env.EWORK_LINUX_VOICE_SOURCE)
  // The previous build cache is bound to the former Linux-only source directory.
  const cmakeBuild = join(cache, (uos?.cacheDirectory ?? 'cmake') + '-shared')
  try {
    await execute('cmake', ['-S', whisperVoiceDirectory, '-B', cmakeBuild, '-DCMAKE_BUILD_TYPE=Release', '-DWHISPER_SOURCE=' + source, ...(uos?.args ?? [])], { maxBuffer: 4 * 1024 * 1024 })
    await execute('cmake', ['--build', cmakeBuild, '--parallel', String(Math.min(6, availableParallelism())), '--target', 'sherlock-research-voice'], { maxBuffer: 4 * 1024 * 1024 })
  } catch (error) {
    throw new Error(['Linux voice build requires CMake and a native C/C++ toolchain.', error.message, error.stderr].filter(Boolean).join('\n'), { cause: error })
  }
  const builtExecutable = join(cmakeBuild, 'sherlock-research-voice')
  if (uos) await verifyUosAbi(builtExecutable)
  const voiceExecutable = await stageWhisperVoiceExecutable(source, builtExecutable, output, 'sherlock-research-voice')
  return { output: voiceExecutable, arch: process.arch }
}
