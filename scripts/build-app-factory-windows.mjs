import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

if (process.platform === 'win32') {
  if (process.arch !== 'x64') throw new Error('The App Factory sandbox build requires a Windows x64 runtime.')
  execFileSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
    fileURLToPath(new URL('./build-app-factory-windows.ps1', import.meta.url))
  ], { stdio: 'inherit' })
}
