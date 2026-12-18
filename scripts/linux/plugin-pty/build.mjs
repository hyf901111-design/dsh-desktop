import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findNodeApiHeaders } from '../../build-research-voice.mjs'
import { uosBuildOptions, verifyUosAbi } from '../research-voice/build.mjs'

const cmakeSource = fileURLToPath(new URL('.', import.meta.url))

export async function prepareLinuxPluginPty(profile, platform = process.platform, arch = process.arch) {
  if (platform !== 'linux' || !['x64', 'arm64'].includes(arch)) return ''
  const sidebar = createRequire(path.join(profile, 'node_modules', 'dsh-better-sidebar', 'package.json'))
  const manifest = sidebar.resolve('node-pty/package.json')
  const pkg = JSON.parse(await readFile(manifest, 'utf8'))
  const root = path.dirname(manifest)
  const binary = path.join(root, 'prebuilds', 'linux-' + arch, 'pty.node')
  const sysroot = process.env.EWORK_LINUX_VOICE_UOS_SYSROOT
  if (!existsSync(binary)) {
    if (pkg.name !== 'node-pty' || pkg.version !== '1.1.0') {
      throw new Error(`Missing Linux ${arch} PTY binding for ${pkg.name}@${pkg.version}. Review the pinned package's native build.`)
    }
    const addon = path.dirname(createRequire(manifest).resolve('node-addon-api/package.json'))
    const build = await mkdtemp(path.join(tmpdir(), 'sherlock-plugin-pty-'))
    try {
      const uos = sysroot && await uosBuildOptions(sysroot, 'Linux plugin PTY')
      execFileSync('cmake', ['-S', cmakeSource, '-B', build, '-DCMAKE_BUILD_TYPE=Release',
        '-DPTY_PACKAGE=' + root, '-DADDON_HEADERS=' + addon, '-DNODE_HEADERS=' + await findNodeApiHeaders(),
        ...(uos?.args ?? [])], { stdio: 'inherit' })
      execFileSync('cmake', ['--build', build, '--target', 'pty'], { stdio: 'inherit' })
      await mkdir(path.dirname(binary), { recursive: true })
      await copyFile(path.join(build, 'pty.node'), binary)
    } finally {
      await rm(build, { recursive: true, force: true })
    }
  }
  if (sysroot) await verifyUosAbi(binary, 'Linux plugin PTY')
  // Exercise the package's own loader and both directions of the terminal.
  const pty = sidebar('node-pty')
  await new Promise((resolve, reject) => {
    const terminal = pty.spawn('/bin/sh', ['-c', 'read -r word && echo verified-"$word"'], { env: { PATH: '/usr/bin:/bin' } })
    let text = ''
    const deadline = setTimeout(() => {
      terminal.kill()
      reject(new Error('Timed out verifying the Linux plugin PTY.'))
    }, 10000)
    terminal.onData(chunk => { text += chunk })
    terminal.onExit(({ exitCode }) => {
      clearTimeout(deadline)
      if (exitCode === 0 && text.includes('verified-pty')) resolve()
      else reject(new Error('The Linux plugin PTY failed its input/output test.'))
    })
    terminal.write('pty\r')
  })
  return createHash('sha256').update(await readFile(binary)).digest('hex')
}
