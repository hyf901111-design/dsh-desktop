import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

if (process.platform === 'darwin') {
  const arch = { arm64: 'arm64', x64: 'x86_64' }[process.arch]
  if (!arch) throw new Error('Unsupported architecture for image subjects')
  const cwd = fileURLToPath(new URL('../', import.meta.url))
  mkdirSync(new URL('../build/native/', import.meta.url), { recursive: true })
  execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-target', arch + '-apple-macos12.0',
    'scripts/macos/image-subjects.swift', '-o', 'build/native/sherlock-image-subjects'], { cwd, stdio: 'inherit' })
}
