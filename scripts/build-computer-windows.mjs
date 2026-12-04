import { execFileSync } from 'node:child_process'
import { mkdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.platform === 'win32') {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const framework = join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319')
  const compiler = join(framework, 'csc.exe')
  const source = join(root, 'scripts', 'windows')
  const output = join(root, 'build', 'native', 'ework-computer-use-win.exe')
  const temporary = join(dirname(output), `ework-computer-use-win-${process.pid}.exe`)
  mkdirSync(dirname(output), { recursive: true })
  try {
    execFileSync(compiler, [
      '/nologo', '/target:exe', '/platform:x64', '/optimize+', '/warnaserror+', '/codepage:65001',
      `/out:${temporary}`, `/win32manifest:${join(source, 'computer-use.manifest')}`,
      '/reference:System.Drawing.dll', '/reference:System.Web.Extensions.dll',
      `/reference:${join(framework, 'WPF', 'UIAutomationClient.dll')}`,
      `/reference:${join(framework, 'WPF', 'UIAutomationTypes.dll')}`,
      join(source, 'ComputerUse.cs'), join(source, 'ComputerUseNative.cs')
    ], { stdio: 'inherit', windowsHide: true })
    renameSync(temporary, output)
  } finally {
    rmSync(temporary, { force: true })
  }
}
