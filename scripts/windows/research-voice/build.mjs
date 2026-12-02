import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { access, copyFile, open, realpath, rm } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { prepareWhisperVoiceAssets, stageWhisperVoiceExecutable, whisperVoiceDirectory } from '../../research-voice/assets.mjs'

const execute = promisify(execFile)
const executableName = 'sherlock-research-voice.exe'
const toolchainNotices = {
  'llvm-mingw-LICENSE.txt': 'LICENSE.TXT',
  'mingw-w64-runtime-LICENSE.txt': 'x86_64-w64-mingw32/share/mingw32/COPYING.MinGW-w64-runtime.txt'
}

async function assertWindowsX64(executable) {
  const file = await open(executable)
  try {
    const header = Buffer.alloc(64)
    const { bytesRead } = await file.read(header, 0, header.length, 0)
    if (bytesRead !== header.length || header.readUInt16LE() !== 0x5a4d) {
      throw new Error('The Windows voice helper has no DOS executable header.')
    }
    const pe = Buffer.alloc(6)
    const result = await file.read(pe, 0, pe.length, header.readUInt32LE(60))
    if (result.bytesRead !== pe.length || pe.readUInt32LE() !== 0x4550 || pe.readUInt16LE(4) !== 0x8664) {
      throw new Error('The Windows voice helper must be a Windows x64 PE executable.')
    }
  } finally {
    await file.close()
  }
}

export async function buildWindowsResearchVoice(projectRoot, { arch = 'x64', toolchain } = {}) {
  if (arch !== 'x64') throw new Error(`Unsupported Windows voice architecture: ${arch}`)
  if (process.platform !== 'win32' && !toolchain) {
    throw new Error('Set EWORK_WINDOWS_VOICE_LLVM_MINGW to the llvm-mingw toolchain directory for a cross-build.')
  }
  const cache = join(projectRoot, 'build', 'native', '.windows-research-voice-cache', arch)
  const output = join(projectRoot, 'build', 'native', 'windows-research-voice')
  let cmakeBuild = join(cache, 'cmake-msvc')
  let compilerArguments = ['-A', 'x64']
  let executable = join(cmakeBuild, 'Release', executableName)
  let toolchainRoot
  if (toolchain) {
    toolchainRoot = await realpath(toolchain)
    const key = createHash('sha256').update(toolchainRoot).digest('hex').slice(0, 16)
    const prefix = join(toolchainRoot, 'bin', 'x86_64-w64-mingw32-')
    const extension = process.platform === 'win32' ? '.exe' : ''
    const c = prefix + 'clang' + extension
    const cxx = prefix + 'clang++' + extension
    await Promise.all([access(c), access(cxx)])
    cmakeBuild = join(cache, 'cmake-llvm-mingw-' + key)
    compilerArguments = [
      '-G', 'Unix Makefiles', '-DCMAKE_SYSTEM_NAME=Windows', '-DCMAKE_SYSTEM_PROCESSOR=x86_64',
      '-DCMAKE_C_COMPILER=' + c, '-DCMAKE_CXX_COMPILER=' + cxx
    ]
    executable = join(cmakeBuild, executableName)
  }
  const source = await prepareWhisperVoiceAssets(cache, output, process.env.EWORK_WINDOWS_VOICE_SOURCE)
  try {
    await execute('cmake', [
      '-S', whisperVoiceDirectory, '-B', cmakeBuild, '-DCMAKE_BUILD_TYPE=Release', '-DWHISPER_SOURCE=' + source,
      ...compilerArguments
    ], { maxBuffer: 4 * 1024 * 1024 })
    await execute('cmake', [
      '--build', cmakeBuild, '--config', 'Release', '--parallel', String(Math.min(6, availableParallelism())),
      '--target', 'sherlock-research-voice'
    ], { maxBuffer: 4 * 1024 * 1024 })
  } catch (error) {
    throw new Error(['Windows voice build requires CMake and Visual Studio C++ tools or an LLVM-MinGW toolchain.', error.message, error.stderr, error.stdout].filter(Boolean).join('\n'), { cause: error })
  }
  await assertWindowsX64(executable)
  await Promise.all(Object.entries(toolchainNotices).map(([name, file]) => {
    const target = join(output, name)
    return toolchainRoot ? copyFile(join(toolchainRoot, file), target) : rm(target, { force: true })
  }))
  const voice = await stageWhisperVoiceExecutable(source, executable, output, executableName)
  return { output: voice, arch }
}
