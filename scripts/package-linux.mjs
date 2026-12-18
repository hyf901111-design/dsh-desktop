import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

const [arch] = process.argv.slice(2)
if (!['x64', 'arm64'].includes(arch)) throw new Error('Expected a Linux package architecture of x64 or arm64.')

const options = { stdio: 'inherit' }
execFileSync(process.execPath, ['scripts/verify-target.mjs', 'linux', arch], options)

const uosSysroot = process.env.EWORK_LINUX_VOICE_UOS_SYSROOT
if (arch === 'arm64' || uosSysroot) {
  const distfiles = process.env.EWORK_LINUX_BUBBLEWRAP_DISTFILES
  execFileSync('/bin/sh', [
    'scripts/linux/bubblewrap/build.sh', arch === 'arm64' ? 'arm64' : uosSysroot, 'build/native/linux-bubblewrap',
    ...(distfiles ? [distfiles] : [])
  ], options)
}

const npm = process.env.npm_execpath
for (const task of ['prepare:bundled-plugin-profile', 'build']) {
  const args = ['run', task]
  if (npm) execFileSync(process.execPath, [npm, ...args], options)
  else execFileSync('npm', args, options)
}

const builder = resolve('node_modules/electron-builder/cli.js')
for (const target of ['AppImage', 'deb']) {
  execFileSync(process.execPath, [
    builder, '--linux', target, '--' + arch, '--publish', 'never', '--config', 'electron-builder.linux.cjs'
  ], { ...options, env: { ...process.env, EWORK_LINUX_PACKAGE_FORMAT: target } })
}
