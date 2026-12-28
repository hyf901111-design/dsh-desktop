import { mkdtemp, mkdir, readFile, writeFile, copyFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { expect, it, vi } from 'vitest'
import { installBundledTaskPython } from '../scripts/lib/bundled-task-python.mjs'

// Keep the fixture to the runtime dependencies being restored.
vi.mock('../scripts/lib/bundled-task-python.mjs', () => ({installBundledTaskPython: vi.fn()}))
import { renderTroy } from '../scripts/build-odyssey-troy.mjs'
import afterPack from '../scripts/restore-packaged-runtime-patches.mjs'
import { verifyProfileRuntimePatches } from '../scripts/lib/profile-runtime-patches.mjs'

it.each(['darwin', 'linux', 'win32'])('restores runtime patches after dependency deduplication on %s and rejects version drift', async platform => {
  const output = await mkdtemp(path.join(os.tmpdir(), 'packaged-runtime-'))
  const runtime = platform === 'darwin' ? path.join(output, 'Fixture.app/Contents/Resources/app') : path.join(output, 'resources/app')
  const context = { arch: 3, appOutDir: output, electronPlatformName: platform, packager: { projectDir: process.cwd(), appInfo: { productFilename: 'Fixture' } } }
  try {
    const game = path.join(runtime, 'out/main/odyssey-troy.html')
    await mkdir(path.dirname(game), {recursive:true})
    await expect(afterPack(context)).rejects.toThrow(/odyssey-troy/)
    await writeFile(game, '<html>incomplete</html>')
    await expect(afterPack(context)).rejects.toThrow(/Troy campaign/)
    await writeFile(game, renderTroy())
    for (const name of ['dsh-llm', 'dsh-skill', 'dsh-system-prompt']) {
      const manifest = JSON.parse(await readFile(`node_modules/@deepseek-ai/${name}/package.json`, 'utf8'))
      const dir = path.join(runtime, 'node_modules/@deepseek-ai', name)
      await mkdir(path.join(dir, 'lib'), { recursive: true })
      await writeFile(path.join(dir, 'package.json'), JSON.stringify({ version: manifest.version }))
      await writeFile(path.join(dir, 'lib/index.js'), 'deduplicated registry copy')
    }
    await expect(verifyProfileRuntimePatches(process.cwd(), path.join(runtime, 'node_modules'))).rejects.toThrow(/parity/)
    if (platform === 'darwin') {
      const name = 'dsh-research-task-runtime'
      const profile = path.join(runtime, '../sherlock-plugin-profile')
      const app = path.join(runtime, 'node_modules', name)
      const modules = path.join(profile, 'modules', name)
      const vendor = path.join(profile, 'vendor', name)
      for (const dir of [app, modules, vendor]) {
        await mkdir(dir, { recursive: true })
        for (const file of ['package.json', 'composition-view.js']) {
          await copyFile(path.join('packages', name, file), path.join(dir, file))
        }
      }
      // Same package version, different renderer. Never sign a mix of two revisions.
      for (const dir of [modules, vendor]) {
        const view = path.join(dir, 'composition-view.js')
        await writeFile(view, (await readFile(view)).subarray(0, 80))
        await expect(afterPack(context)).rejects.toThrow(/research runtime.*composition-view\.js/i)
        await copyFile(path.join(app, 'composition-view.js'), view)
      }
      const code = path.join(app, 'component-reading-footer.js')
      await copyFile(path.join('packages', name, 'component-reading-footer.js'), code)
      await expect(afterPack(context)).rejects.toThrow(/research runtime.*component-reading-footer\.js/i)
      await rm(code)
      await copyFile(path.join('packages', name, 'advanced-chart-view.d.ts'), path.join(modules, 'advanced-chart-view.d.ts'))
    }
    vi.mocked(installBundledTaskPython).mockClear()
    await afterPack(context)
    expect(installBundledTaskPython).toHaveBeenCalledTimes(platform === 'win32' ? 0 : 1)
    if (platform !== 'win32') expect(installBundledTaskPython).toHaveBeenCalledWith(process.cwd(), path.dirname(runtime), 'arm64', platform)
    await verifyProfileRuntimePatches(process.cwd(), path.join(runtime, 'node_modules'))
    expect(await readFile(path.join(runtime, 'node_modules/@deepseek-ai/dsh-system-prompt/lib/index.js'), 'utf8')).toContain('Introduce yourself as EWork Odyssey')
    const manifest = path.join(runtime, 'node_modules/@deepseek-ai/dsh-skill/package.json')
    await writeFile(manifest, JSON.stringify({ version: '99' }))
    await expect(afterPack(context)).rejects.toThrow(/version mismatch/)
  } finally { await rm(output, { recursive: true, force: true }) }
})
