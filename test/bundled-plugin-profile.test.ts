import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import {
  chmod, mkdir, mkdtemp, readdir, readFile, readlink, rename, stat, symlink, unlink, utimes, writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { installBundledPluginProfile } from '../src/main/bundled-plugin-profile'
import * as macProfile from '../src/main/macos-profile-copy'
import * as windowsProfile from '../src/main/windows-profile-copy'
import { resetPluginProfile } from '../src/main/state/plugin-recovery'
import { patchBetterSidebarClient } from '../scripts/lib/patch-sherlock-better-sidebar.mjs'
import { patchSherlockOfficePreviewClient } from '../scripts/lib/patch-sherlock-office-preview.mjs'
import { stripPptxResizePatch } from '../scripts/lib/pptx-resize-settle.mjs'
import { stripPptxEditorPatch } from '../scripts/lib/pptx-editor-ui.mjs'

const temporaryDirectories: string[] = []

async function temporaryDirectory(label: string): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), `${label}-`))
  temporaryDirectories.push(directory)
  return directory
}

async function makeBundledProfile(root: string): Promise<string> {
  const profile = path.join(root, 'sherlock-plugin-profile')
  await mkdir(path.join(profile, 'modules', 'dsh-file-drop'), { recursive: true })
  await writeFile(
    path.join(profile, 'package.json'),
    `${JSON.stringify(
      {
        name: 'dsh-profile-web',
        private: true,
        dependencies: { 'dsh-file-drop': 'file:vendor/dsh-file-drop' },
        dsh: {
          profile: {
            bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'dsh-file-drop']
          },
          sherlock: {
            retiredPlugins: [
              '@vectorize-io/hindsight-coding-agents',
              'dsh-memory-evolve'
            ]
          }
        }
      },
      null,
      2
    )}\n`,
    'utf8'
  )
  await writeFile(path.join(profile, 'cordis.patch.yml'), '- id: product-policy\n', 'utf8')
  await writeFile(path.join(profile, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n', 'utf8')
  await writeFile(
    path.join(profile, 'modules', 'dsh-file-drop', 'index.js'),
    'export default true\n',
    'utf8'
  )
  return profile
}

afterEach(() => {
  vi.unstubAllEnvs()
  for (const directory of temporaryDirectories.splice(0)) {
    if (existsSync(directory)) {
      // Test cleanup is intentionally limited to directories created under os.tmpdir().
      rmSync(directory, { recursive: true, force: true })
    }
  }
})

describe('bundled Sherlock plugin profile', () => {
  it('prepares the bundled Office adapter reproducibly and fails closed on a drifted bundle', async () => {
    const source = stripPptxResizePatch(await readFile(
      path.resolve(
        import.meta.dirname,
        '..',
        'build',
        'sherlock-plugin-profile',
        'vendor',
        '@huanlin',
        'dsh-plugin-better-sidebar-plugin-office',
        'lib',
        'client.js'
      ),
      'utf8'
    ))
    // The packaged fixture has a final PPT resize layer; Office's pinned hash
    // deliberately validates its input before that independently reapplied layer.
    const patched = patchSherlockOfficePreviewClient(source)

    expect(patchSherlockOfficePreviewClient(patched)).toBe(patched)
    expect(() => patchSherlockOfficePreviewClient(`${source}\n/* sherlock:office-preview-service:v1 */`))
      .toThrow(/Office preview .*integrity/u)
    expect(() => patchSherlockOfficePreviewClient(patched.replace(
      '\t\texports.officePreviewService = officePreviewService;',
      ''
    ))).toThrow(/Office preview .*integrity/u)
    for (const [label, incomplete] of [
      ['duplicate marker', `${patched}\n/* sherlock:office-preview-service:v1 */`],
      ['missing component definition', patched.replace(
        '\t\tfunction OfficePreviewComponent(props) {',
        '\t\tfunction BrokenOfficePreviewComponent(props) {'
      )],
      ['missing service definition', patched.replace(
        '\t\tconst officePreviewService = Object.freeze({',
        '\t\tconst brokenOfficePreviewService = Object.freeze({'
      )],
      ['damaged sidebar registration', patched.replace(
        'betterSidebar.registerFileViewer(viewer)',
        'betterSidebar.registerFileViewer()'
      )],
      ['reverted lifecycle cancellation', patched.replace(
        'if (lifecycle.signal.aborted) return;',
        'if (cancelled) return;'
      )],
      ['missing apply export', patched.replace('\t\texports.apply = apply;', '')],
      ['missing viewer export', patched.replace('\t\texports.officeViewers = officeViewers;', '')]
    ] as const) {
      expect(
        () => patchSherlockOfficePreviewClient(incomplete),
        `marker branch must reject ${label}`
      ).toThrow(/Office preview .*integrity/u)
    }
    if (source.includes('/* sherlock:office-preview-service:v1 */')) {
      expect(() => patchSherlockOfficePreviewClient(source.replace(
        'ctx.inject(["betterSidebar"]',
        'ctx.inject(["unexpected-office-api"]'
      ))).toThrow(/Office preview patch integrity/u)
    } else {
      expect(() => patchSherlockOfficePreviewClient(source.replace(
        'const inject = ["betterSidebar"];',
        'const inject = ["unexpected-office-api"];'
      ))).toThrow(/Office preview .*expected 1, found 0/u)
    }
  })

  it('upgrades versioned PPT layers, then reprepares byte-for-byte and rejects unrelated Office changes', async () => {
    const packaged = path.resolve(import.meta.dirname, '../build/sherlock-plugin-profile/vendor/@huanlin/dsh-plugin-better-sidebar-plugin-office')
    const fixture = await temporaryDirectory('sherlock-office-package')
    await mkdir(path.join(fixture, 'lib'))
    await writeFile(path.join(fixture, 'package.json'), await readFile(path.join(packaged, 'package.json')))
    const original = await readFile(path.join(packaged, 'lib/client.js'), 'utf8')
    const clientPath = path.join(fixture, 'lib/client.js')
    await writeFile(clientPath, original)
    // Run the real prepare helper under Node: Vitest transforms function.toString()
    // in the resize generator and inserts harmless semicolons into its payload.
    const moduleUrl = pathToFileURL(path.resolve(import.meta.dirname, '../scripts/lib/patch-sherlock-office-preview.mjs')).href
    const prepare = () => promisify(execFile)(process.execPath, ['--input-type=module', '-e',
      `import {patchSherlockOfficePreviewPackage} from ${JSON.stringify(moduleUrl)}; await patchSherlockOfficePreviewPackage(process.argv[1]);`, fixture])
    await prepare()
    const once = await readFile(clientPath, 'utf8')
    const withoutPptLayers = (source: string) => stripPptxResizePatch(stripPptxEditorPatch(source))
    expect(withoutPptLayers(once)).toBe(withoutPptLayers(original))
    expect(once).toContain('/* sherlock:pptx-content-editor:v11 */')
    expect(once).toContain('/* sherlock:pptx-resize-settle:v8 */')
    await prepare()
    expect(await readFile(clientPath, 'utf8')).toBe(once)
    const drifted = `${once}\n/* unexpected vendor drift */\n`
    await writeFile(clientPath, drifted)
    await expect(prepare()).rejects.toThrow(/fixed client fingerprint/u)
    expect(await readFile(clientPath, 'utf8')).toBe(drifted)
  })

  it('keeps Sherlock pinned sidebar tabs first, fixed, and session-targetable', async () => {
    const source = await readFile(
      path.resolve(
        import.meta.dirname,
        '..',
        'build',
        'sherlock-plugin-profile',
        'vendor',
        'dsh-better-sidebar',
        'lib',
        'client.js'
      ),
      'utf8'
    )

    const patched = patchBetterSidebarClient(source)

    expect(patchBetterSidebarClient(patched)).toBe(patched)
    expect(patched).toContain('const pinned = tab.meta?.sherlockPinned === true;')
    expect(patched).toContain('/* sherlock:pinned-sidebar-edge:v1 */')
    expect(patched).toContain('/* sherlock:pinned-sidebar-reconcile:v1 */')
    expect(patched).toContain(
      'return openTabInActivePane(closeTab(state, leaf.id, existing.id), reconciled)'
    )
    expect(patched).toContain('if (moving?.meta?.sherlockPinned === true) return state;')
    expect(patched).toContain('draggable: !pinned')
    expect(patched).toContain('candidate?.meta?.sherlockClosable === false')
    expect(patched).toContain('const setPanelState = (patch, scope) =>')
    expect(patched).toContain('targetsInactiveSession ? store.reduceFor(scope.sessionId, reducer) : store.reduce(reducer)')
    expect(patched).toContain('setPanelState')
  })

  it('restores committed sidebar surface sizes after imperative drag cleanup', async () => {
    const source = await readFile(
      path.resolve(
        import.meta.dirname,
        '..',
        'build',
        'sherlock-plugin-profile',
        'vendor',
        'dsh-better-sidebar',
        'lib',
        'client.js'
      ),
      'utf8'
    )

    const patched = patchBetterSidebarClient(source)

    expect(patched).toContain('/* sherlock:panel-surface-sync:v1 */')
    expect(patched).toContain(
      'if (width > 0) panelRef.current?.style.setProperty("width", `${width}px`);'
    )
    expect(patched).toContain(
      'if (height > 0) bottomRef.current?.style.setProperty("height", `${height}px`);'
    )
    expect(patched).toContain('(0, react.useLayoutEffect)(() => {')
    expect(patched).toContain(
      'bottomRef.current?.style.setProperty("height", `${Math.min(committed.bottomHeight, window.innerHeight)}px`);'
    )
    expect(patched).toContain('snapshot.state?.bottomOpen,')
    expect(patchBetterSidebarClient(patched)).toBe(patched)
  })

  it('publishes file drags from Files rows and search results without making folders draggable', async () => {
    const source = await readFile(
      path.resolve(
        import.meta.dirname,
        '..',
        'build',
        'sherlock-plugin-profile',
        'vendor',
        'dsh-better-sidebar',
        'lib',
        'client.js'
      ),
      'utf8'
    )

    const patched = patchBetterSidebarClient(source)
    const fileRowStart = patched.indexOf('title: entry.broken ?')
    const fileRowEnd = patched.indexOf('children: [', fileRowStart)
    const folderRowStart = patched.indexOf('className: clsx(sidebar_module_css_default.explorerRow, sidebar_module_css_default.explorerDir')
    const folderRowEnd = patched.indexOf('children: [', folderRowStart)
    const searchResultStart = patched.indexOf('results.matches.map((rel) =>')
    const searchResultEnd = patched.indexOf('children: rel', searchResultStart)

    expect(patched).toContain('/* sherlock:files-to-research-canvas:v2 */')
    expect(fileRowStart).toBeGreaterThanOrEqual(0)
    expect(fileRowEnd).toBeGreaterThan(fileRowStart)
    expect(patched.slice(fileRowStart, fileRowEnd)).toContain('draggable: true')
    expect(patched.slice(fileRowStart, fileRowEnd)).toContain(
      '"data-sherlock-file-drag-source": entry.path'
    )
    expect(patched.slice(fileRowStart, fileRowEnd)).toContain(
      'writeSherlockSidebarFileDrag(event, entry.path, entry.name, sessionId, cwd)'
    )
    expect(folderRowStart).toBeGreaterThanOrEqual(0)
    expect(folderRowEnd).toBeGreaterThan(folderRowStart)
    expect(patched.slice(folderRowStart, folderRowEnd)).not.toContain('draggable: true')
    expect(searchResultStart).toBeGreaterThanOrEqual(0)
    expect(searchResultEnd).toBeGreaterThan(searchResultStart)
    expect(patched.slice(searchResultStart, searchResultEnd)).toContain('draggable: true')
    expect(patched.slice(searchResultStart, searchResultEnd)).toContain(
      'writeSherlockSidebarFileDrag(event, absolutePath, baseName$1(absolutePath), sessionId, cwd, rel)'
    )
    expect(patched).toContain(
      '? { path: filePath, name, sessionId, relativePath } : { path: filePath, name })'
    )
    expect(patched).toContain('safeSherlockSidebarRelativePath(filePath, cwd, relativePathHint)')
    expect(patched).toContain(
      'const previewEligible = relativePath !== null && relativePath.length <= 512 && typeof sessionId === "string" && sessionId.length > 0 && sessionId.length <= 512;'
    )
    expect(patchBetterSidebarClient(patched)).toBe(patched)
  })

  it('uses the formal profile without either retired memory plugin', async () => {
    const appManifest = JSON.parse(
      await readFile(path.resolve(import.meta.dirname, '..', 'package.json'), 'utf8')
    ) as { version: string }
    const policy = JSON.parse(
      await readFile(
        path.resolve(import.meta.dirname, '..', 'build', 'sherlock-bundled-plugins.json'),
        'utf8'
      )
    ) as {
      plugins: string[]
      runtimePackages: string[]
      excludedPlugins: string[]
      excludedEntryIds: string[]
      bundles: string[]
    }
    const preparation = await readFile(
      path.resolve(import.meta.dirname, '..', 'scripts', 'prepare-bundled-plugin-profile.mjs'),
      'utf8'
    )
    const researchRuntimeManifest = JSON.parse(
      await readFile(
        path.resolve(
          import.meta.dirname,
          '..',
          'packages',
          'dsh-research-task-runtime',
          'package.json'
        ),
        'utf8'
      )
    ) as { dependencies?: Record<string, string> }

    expect(appManifest.version).toMatch(/^\d+\.\d+\.\d+$/u)
    expect(policy.plugins).toEqual([
      '@huanlin/dsh-plugin-better-sidebar-plugin-office',
      'dsh-better-sidebar',
      'dsh-file-drop',
      'dshmarket'
    ])
    expect(policy.plugins).not.toContain('dsh-update-checker')
    expect(policy.plugins).not.toContain('dsh-memory-evolve')
    expect(policy.plugins).not.toContain('@vectorize-io/hindsight-coding-agents')
    expect(policy.excludedPlugins).toEqual([
      '@vectorize-io/hindsight-coding-agents',
      'dsh-memory-evolve'
    ])
    expect(policy.excludedEntryIds).toEqual(['hindsight', 'dsh-memory-evolve'])
    expect(policy.bundles).not.toContain('dsh-memory-evolve')
    expect(policy.bundles).not.toContain('@vectorize-io/hindsight-coding-agents')
    expect(policy.runtimePackages).toEqual([
      'dsh-integration-runtime',
      'dsh-memory-runtime',
      'dsh-desktop-market-installer',
      'dsh-fund-research-runtime',
      'dsh-research-task-runtime',
      'dsh-web-search-session-model'
    ])
    expect(researchRuntimeManifest.dependencies?.['pdfjs-dist']).toBe('4.10.38')
    expect(
      existsSync(
        path.resolve(
          import.meta.dirname,
          '..',
          'build',
          'sherlock-plugin-profile',
          'modules',
          'pdfjs-dist',
          'package.json'
        )
      )
    ).toBe(true)
    expect(preparation).toContain("'sherlock-desktop'")
    expect(preparation).not.toContain("'dsh-desktop-dev'")
    expect(preparation).toContain("path.join(projectRoot, 'packages', packageName)")
    expect(preparation).toContain('runtimePackages')
    expect(preparation).toContain('excludedPlugins')
    expect(preparation).toContain('retiredPlugins')
    expect(preparation).toContain('stripExcludedProfileEntries')
    expect(preparation).toContain('sourceManifest.dsh?.sherlock?.plugins')
    expect(preparation).toContain("'.credentials.yaml'")
    expect(preparation).toContain("'settings.yaml'")
    expect(preparation).toContain("part.startsWith('.env.')")
    expect(preparation).toContain('patchBetterSidebarPackage(vendorPath)')
    expect(preparation).toContain('patchSherlockOfficePreviewPackage(vendorPath)')
    expect(preparation).not.toContain('patchMemoryEvolvePackage')
    expect(
      await readFile(
        path.resolve(
          import.meta.dirname,
          '..',
          'build',
          'sherlock-plugin-profile',
          'cordis.patch.yml'
        ),
        'utf8'
      )
    ).not.toMatch(/^- id: (?:hindsight|dsh-memory-evolve)$/mu)
  })

  it('installs the packaged profile for a fresh user without touching model credentials', async () => {
    const root = await temporaryDirectory('sherlock-bundled-profile-fresh')
    const bundledProfilePath = await makeBundledProfile(root)
    const userDataPath = path.join(root, 'user-data')
    const harness = path.join(userDataPath, 'harness')
    await mkdir(harness, { recursive: true })
    await writeFile(path.join(harness, '.credentials.yaml'), 'OPENAI_API_KEY: user-owned\n')

    const result = await installBundledPluginProfile({
      userDataPath,
      bundledProfilePath,
      appVersion: '0.6.7',
      now: new Date('2026-08-25T09:00:00.000Z')
    })

    const installedProfile = path.join(harness, 'profiles', 'web')
    expect(result.installed).toBe(true)
    expect(result.plugins).toEqual(['dsh-file-drop'])
    expect(readFileSync(path.join(installedProfile, 'cordis.patch.yml'), 'utf8')).toBe(
      '- id: product-policy\n'
    )
    expect(existsSync(path.join(installedProfile, 'node_modules', 'dsh-file-drop', 'index.js'))).toBe(
      true
    )
    expect(existsSync(path.join(installedProfile, 'modules'))).toBe(false)
    expect(await readFile(path.join(harness, '.credentials.yaml'), 'utf8')).toBe(
      'OPENAI_API_KEY: user-owned\n'
    )
    expect(existsSync(path.join(installedProfile, '.credentials.yaml'))).toBe(false)
  })

  it('upgrades an older profile by uninstalling both memory plugins and preserving user data', async () => {
    const root = await temporaryDirectory('sherlock-bundled-profile-upgrade')
    const bundledProfilePath = await makeBundledProfile(root)
    const userDataPath = path.join(root, 'user-data')
    const harness = path.join(userDataPath, 'harness')
    const oldProfile = path.join(harness, 'profiles', 'web')
    await mkdir(path.join(oldProfile, 'node_modules', 'dsh-memory-evolve'), { recursive: true })
    await mkdir(
      path.join(oldProfile, 'node_modules', '@vectorize-io', 'hindsight-coding-agents'),
      { recursive: true }
    )
    await mkdir(path.join(harness, 'custom-plugins', 'dsh-memory-evolve'), { recursive: true })
    await mkdir(
      path.join(harness, 'custom-plugins', '@vectorize-io', 'hindsight-coding-agents'),
      { recursive: true }
    )
    await writeFile(
      path.join(oldProfile, 'package.json'),
      '{"dependencies":{"old-plugin":"1.0.0","dsh-update-checker":"1.4.16","dsh-memory-evolve":"0.1.0","@vectorize-io/hindsight-coding-agents":"0.4.2"}}\n',
      'utf8'
    )
    await writeFile(
      path.join(oldProfile, 'node_modules', 'dsh-memory-evolve', 'package.json'),
      '{"name":"dsh-memory-evolve","version":"0.1.0"}\n',
      'utf8'
    )
    await writeFile(
      path.join(
        oldProfile,
        'node_modules',
        '@vectorize-io',
        'hindsight-coding-agents',
        'package.json'
      ),
      '{"name":"@vectorize-io/hindsight-coding-agents","version":"0.4.2"}\n',
      'utf8'
    )
    await writeFile(
      path.join(harness, 'custom-plugins', 'dsh-memory-evolve', 'package.json'),
      '{"name":"dsh-memory-evolve","version":"0.1.0"}\n',
      'utf8'
    )
    await writeFile(
      path.join(
        harness,
        'custom-plugins',
        '@vectorize-io',
        'hindsight-coding-agents',
        'package.json'
      ),
      '{"name":"@vectorize-io/hindsight-coding-agents","version":"0.4.2"}\n',
      'utf8'
    )
    await writeFile(path.join(oldProfile, 'cordis.patch.yml'), '- id: old-profile\n', 'utf8')
    await writeFile(path.join(harness, 'settings.yaml'), 'models: user-owned\n', 'utf8')

    const result = await installBundledPluginProfile({
      userDataPath,
      bundledProfilePath,
      appVersion: '0.7.3',
      now: new Date('2026-08-25T09:01:02.000Z')
    })

    expect(result.installed).toBe(true)
    expect(result.backupDirectory).toBeDefined()
    expect(
      JSON.parse(readFileSync(path.join(oldProfile, 'package.json'), 'utf8')).dependencies
    ).toEqual({ 'dsh-file-drop': 'file:vendor/dsh-file-drop' })
    expect(readFileSync(path.join(oldProfile, 'cordis.patch.yml'), 'utf8')).toBe(
      '- id: product-policy\n'
    )
    expect(existsSync(path.join(oldProfile, 'node_modules', 'dsh-memory-evolve'))).toBe(false)
    expect(
      existsSync(
        path.join(oldProfile, 'node_modules', '@vectorize-io', 'hindsight-coding-agents')
      )
    ).toBe(false)
    expect(existsSync(path.join(harness, 'custom-plugins', 'dsh-memory-evolve'))).toBe(false)
    expect(
      existsSync(
        path.join(harness, 'custom-plugins', '@vectorize-io', 'hindsight-coding-agents')
      )
    ).toBe(false)
    expect(
      readFileSync(path.join(result.backupDirectory!, 'package.json'), 'utf8')
    ).toContain('dsh-memory-evolve')
    expect(
      existsSync(path.join(result.backupDirectory!, 'node_modules', 'dsh-memory-evolve'))
    ).toBe(true)
    expect(
      existsSync(
        path.join(
          result.backupDirectory!,
          'node_modules',
          '@vectorize-io',
          'hindsight-coding-agents'
        )
      )
    ).toBe(true)
    expect(await readFile(path.join(harness, 'settings.yaml'), 'utf8')).toBe(
      'models: user-owned\n'
    )
  })

  it('is idempotent for the same packaged plugin fingerprint', async () => {
    const root = await temporaryDirectory('sherlock-bundled-profile-idempotent')
    const bundledProfilePath = await makeBundledProfile(root)
    const userDataPath = path.join(root, 'user-data')
    const options = {
      userDataPath,
      bundledProfilePath,
      appVersion: '0.6.7',
      now: new Date('2026-08-25T09:02:00.000Z')
    }

    expect((await installBundledPluginProfile(options)).installed).toBe(true)
    writeFileSync(
      path.join(userDataPath, 'harness', 'profiles', 'web', 'runtime-marker'),
      'keep me\n',
      'utf8'
    )
    const second = await installBundledPluginProfile(options)

    expect(second.installed).toBe(false)
    expect(
      readFileSync(
        path.join(userDataPath, 'harness', 'profiles', 'web', 'runtime-marker'),
        'utf8'
      )
    ).toBe('keep me\n')
  })

  it.each(['missing', 'empty', 'directory'])('repairs a direct client entry on a same-version restart (%s)', async damage => {
    const root = await temporaryDirectory('sherlock-profile-restart-repair')
    const bundledProfilePath = await makeBundledProfile(root)
    const options = { bundledProfilePath, userDataPath: path.join(root, 'data'), appVersion: '2.1.2' }
    const client = 'dsh-better-sidebar/lib/client.js'
    const manifestPath = path.join(bundledProfilePath, 'package.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    manifest.dependencies['dsh-better-sidebar'] = 'file:vendor/dsh-better-sidebar'
    await writeFile(manifestPath, JSON.stringify(manifest))
    await mkdir(path.join(bundledProfilePath, 'modules', path.dirname(client)), { recursive: true })
    await writeFile(path.join(bundledProfilePath, 'modules', client), 'export default "sidebar"')
    await installBundledPluginProfile(options)

    const harness = path.join(options.userDataPath, 'harness')
    const profile = path.join(harness, 'profiles/web')
    const entry = path.join(profile, 'node_modules', client)
    await writeFile(path.join(profile, 'marker'), 'original')
    await writeFile(path.join(harness, 'settings.json'), '{}')
    rmSync(entry)
    if (damage === 'empty') await writeFile(entry, '')
    if (damage === 'directory') await mkdir(entry)

    const repair = await installBundledPluginProfile(options)
    expect(repair.installed).toBe(true)
    expect(await readFile(entry, 'utf8')).toBe('export default "sidebar"')
    expect(await readFile(path.join(repair.backupDirectory!, 'marker'), 'utf8')).toBe('original')
    expect(await readFile(path.join(harness, 'settings.json'), 'utf8')).toBe('{}')
    expect((await installBundledPluginProfile(options)).installed).toBe(false)
    expect(await readdir(path.join(harness, 'profile-sync-backups'))).toHaveLength(1)
  })

  it('preserves a deliberate recovery removal on restart and an application-only update', async () => {
    const root = await temporaryDirectory('sherlock-profile-recovery-restart')
    const options = { bundledProfilePath: await makeBundledProfile(root), userDataPath: path.join(root, 'data'), appVersion: '2.1.2' }
    await installBundledPluginProfile(options)
    const harness = path.join(options.userDataPath, 'harness')
    const web = path.join(harness, 'profiles/web')
    expect(await resetPluginProfile(harness, 'dsh-file-drop')).toBe(true)
    const recovered = await readFile(path.join(web, 'package.json'), 'utf8')
    const preparation = { signal: new AbortController().signal, showStartupWindow: vi.fn(async () => {}) }
    for (const appVersion of ['2.1.2', '2.1.3']) {
      expect((await installBundledPluginProfile({ ...options, appVersion }, preparation)).installed).toBe(false)
      expect(await readFile(path.join(web, 'package.json'), 'utf8')).toBe(recovered)
      expect(existsSync(path.join(web, 'node_modules/dsh-file-drop'))).toBe(false)
    }
    expect(preparation.showStartupWindow).not.toHaveBeenCalled()
    expect(existsSync(path.join(harness, 'profile-sync-backups'))).toBe(false)
  })

  it('removes a retired custom memory plugin even when the bundled profile is current', async () => {
    const root = await temporaryDirectory('sherlock-bundled-profile-retired-idempotent')
    const bundledProfilePath = await makeBundledProfile(root)
    const userDataPath = path.join(root, 'user-data')
    const options = { userDataPath, bundledProfilePath, appVersion: '0.7.3' }

    expect((await installBundledPluginProfile(options)).installed).toBe(true)
    const retiredPath = path.join(
      userDataPath,
      'harness',
      'custom-plugins',
      'dsh-memory-evolve'
    )
    await mkdir(retiredPath, { recursive: true })
    await writeFile(
      path.join(retiredPath, 'package.json'),
      '{"name":"dsh-memory-evolve","version":"0.1.0"}\n',
      'utf8'
    )

    expect((await installBundledPluginProfile(options)).installed).toBe(false)
    expect(existsSync(retiredPath)).toBe(false)
  })

  it('shows the Windows preparing window only when the bundled profile needs to change', async () => {
    const root = await temporaryDirectory('sherlock-windows-profile')
    const options = { bundledProfilePath: await makeBundledProfile(root), userDataPath: path.join(root, 'data'), appVersion: '1.8.5' }
    const preparation = { signal: new AbortController().signal, showStartupWindow: vi.fn(async () => {}) }
    expect((await installBundledPluginProfile(options, preparation)).installed).toBe(true)
    expect((await installBundledPluginProfile(options, preparation)).installed).toBe(false)
    expect(preparation.showStartupWindow).toHaveBeenCalledTimes(1)
  })

  it.runIf(process.platform !== 'win32')('keeps packaged relative launchers and executable modes usable after the app moves', async () => {
    const root = await temporaryDirectory('sherlock 便携插件')
    const bundledProfilePath = await makeBundledProfile(root)
    const userDataPath = path.join(root, 'user data')
    const modules = path.join(bundledProfilePath, 'modules')
    const executable = path.join(modules, 'dsh-file-drop/index.js')
    const target = '../dsh-file-drop/index.js'
    const modified = new Date('2023-02-03T04:05:06Z')
    await mkdir(path.join(modules, '.bin'))
    await chmod(executable, 0o751)
    await utimes(executable, modified, modified)
    await symlink(target, path.join(modules, '.bin/attach'))
    const options = { userDataPath, bundledProfilePath, appVersion: '2.1.2' }

    expect((await installBundledPluginProfile(options)).installed).toBe(true)
    const installed = path.join(userDataPath, 'harness/profiles/web/node_modules')
    const launcher = path.join(installed, '.bin/attach')
    const info = await stat(launcher)
    expect(info.ino).not.toBe((await stat(executable)).ino)
    expect(info.mode & 0o777).toBe(0o751)
    expect(info.mtimeMs).toBe(modified.getTime())
    expect(await readlink(launcher)).toBe(target)
    const moved = path.join(root, '第二个目录')
    await rename(bundledProfilePath, moved)
    expect(await readFile(launcher, 'utf8')).toBe('export default true\n')
    expect((await installBundledPluginProfile({ ...options, bundledProfilePath: moved })).installed).toBe(false)
  })
  it.runIf(process.platform !== 'win32')('repairs a relocated legacy launcher once and preserves edited profiles', async () => {
    const root = await temporaryDirectory('sherlock-legacy-plugin')
    const original = await makeBundledProfile(path.join(root, 'original app'))
    const oldEntry = path.join(original, 'modules/dsh-file-drop/index.js')
    const link = '.bin/attach'
    const relative = '../dsh-file-drop/index.js'
    await mkdir(path.join(original, 'modules/.bin'))
    await symlink(relative, path.join(original, 'modules', link))
    const userDataPath = path.join(root, 'data')
    const options = { userDataPath, bundledProfilePath: original, appVersion: '2.1.2' }
    await installBundledPluginProfile(options)
    const web = path.join(userDataPath, 'harness/profiles/web')
    const launcher = path.join(web, 'node_modules', link)
    await unlink(launcher)
    await symlink(oldEntry, launcher)
    expect((await installBundledPluginProfile(options)).installed).toBe(false)

    // macOS can expose the same installation via /var and /private/var.
    const alias = path.join(root, 'alias')
    await symlink(path.dirname(original), alias, 'dir')
    const sameApp = path.join(alias, path.basename(original))
    expect((await installBundledPluginProfile({ ...options, bundledProfilePath: sameApp })).installed).toBe(false)
    expect(existsSync(path.join(userDataPath, 'harness/profile-sync-backups'))).toBe(false)

    const moved = path.join(root, 'new install', path.basename(original))
    await mkdir(path.dirname(moved))
    await rename(original, moved)
    const update = { ...options, bundledProfilePath: moved }
    expect(existsSync(launcher)).toBe(false)
    const config = path.join(web, 'cordis.patch.yml')
    const previous = await readFile(config)
    await writeFile(config, 'local edit')
    expect((await installBundledPluginProfile(update)).installed).toBe(false)
    expect(await readFile(config, 'utf8')).toBe('local edit')
    await writeFile(config, previous)
    const repair = await installBundledPluginProfile(update)
    expect(repair.installed).toBe(true)
    expect(await readlink(path.join(repair.backupDirectory!, 'node_modules', link))).toBe(oldEntry)
    expect(await readlink(launcher)).toBe(relative)
    expect(await readFile(launcher, 'utf8')).toBe('export default true\n')
    expect((await installBundledPluginProfile(update)).installed).toBe(false)
  })

  it.runIf(process.platform === 'darwin')('keeps relative links with the Node fallback and rolls back a failed Mac copy', async () => {
    const root = await temporaryDirectory('sherlock-mac-profile-stage')
    const bundledProfilePath = await makeBundledProfile(root)
    const userDataPath = path.join(root, 'data')
    const options = { userDataPath, bundledProfilePath, appVersion: '2.1.2' }
    const harness = path.join(userDataPath, 'harness')
    const receipt = path.join(harness, 'bundled-plugin-profile.json')
    const web = path.join(harness, 'profiles/web')
    const link = 'node_modules/.bin/attach'
    await mkdir(path.join(bundledProfilePath, 'modules/.bin'))
    await symlink('../dsh-file-drop/index.js', path.join(bundledProfilePath, 'modules/.bin/attach'))
    const copy = vi.spyOn(macProfile, 'tryCopyMacProfile')
    try {
      copy.mockResolvedValueOnce(false)
      expect((await installBundledPluginProfile(options)).installed).toBe(true)
      expect(copy).toHaveBeenCalledOnce()
      expect(await readlink(path.join(web, link))).toBe('../dsh-file-drop/index.js')
      const original = await readFile(receipt)
      await writeFile(path.join(bundledProfilePath, 'pnpm-lock.yaml'), 'updated')
      copy.mockImplementationOnce(async (_source, target) => {
        await mkdir(target)
        await writeFile(path.join(target, 'incomplete'), 'partial')
        throw Error('copy interrupted')
      })
      await expect(installBundledPluginProfile(options)).rejects.toThrow('copy interrupted')
      expect(await readFile(receipt)).toEqual(original)
      expect(await readFile(path.join(web, link), 'utf8')).toBe('export default true\n')
      expect(existsSync(path.join(harness, 'profile-sync-backups'))).toBe(false)
      expect((await readdir(harness)).filter(name => name.startsWith('.bundled-plugin-profile'))).toEqual([])
    } finally {
      copy.mockRestore()
    }
  })

  it('reuses an unchanged profile on Mac upgrades and repairs a missing plugin entry', async () => {
    const root = await temporaryDirectory('sherlock-mac-profile-upgrade')
    const options = { bundledProfilePath: await makeBundledProfile(root), userDataPath: path.join(root, 'user-data'), appVersion: '1.9.12' }
    await installBundledPluginProfile(options)
    const harness = path.join(options.userDataPath, 'harness')
    const installed = path.join(harness, 'profiles/web')
    const entry = path.join(installed, 'node_modules/dsh-file-drop/index.js')
    await writeFile(path.join(installed, 'marker'), 'preserved')
    const update = { ...options, appVersion: '1.9.13' }
    expect((await installBundledPluginProfile(update)).installed).toBe(false)
    expect(await readFile(path.join(installed, 'marker'), 'utf8')).toBe('preserved')
    expect(existsSync(path.join(harness, 'profile-sync-backups'))).toBe(false)
    expect(JSON.parse(await readFile(path.join(harness, 'bundled-plugin-profile.json'), 'utf8')).appVersion).toBe(update.appVersion)
    rmSync(entry)
    const repair = await installBundledPluginProfile({ ...update, appVersion: '1.9.14' })
    expect(repair.installed).toBe(true)
    expect(existsSync(entry)).toBe(true)
    expect(await readFile(path.join(repair.backupDirectory!, 'marker'), 'utf8')).toBe('preserved')
  })

  it('reinstalls changed locked dependencies even when the vendor digest is unchanged', async () => {
    const root = await temporaryDirectory('sherlock-profile-lock-upgrade')
    const bundledProfilePath = await makeBundledProfile(root)
    const userDataPath = path.join(root, 'user-data')
    await writeFile(path.join(bundledProfilePath, 'sherlock-profile-content.sha256'), 'a'.repeat(64))
    await installBundledPluginProfile({ bundledProfilePath, userDataPath, appVersion: '1.9.12' })
    const lock = 'lockfileVersion: 9\npackages:\n  example@2.0.0: {}\n'
    await writeFile(path.join(bundledProfilePath, 'pnpm-lock.yaml'), lock)
    const update = await installBundledPluginProfile({ bundledProfilePath, userDataPath, appVersion: '1.9.13' })
    expect(update.installed).toBe(true)
    expect(await readFile(path.join(userDataPath, 'harness/profiles/web/pnpm-lock.yaml'), 'utf8')).toBe(lock)
    expect(await readFile(path.join(update.backupDirectory!, 'pnpm-lock.yaml'), 'utf8')).toBe('lockfileVersion: 9\n')
  })

  it('reuses a complete Windows profile across an application-only update', async () => {
    vi.stubEnv('SystemRoot', undefined)
    const root = await temporaryDirectory('sherlock-windows-profile-reuse')
    const options = { bundledProfilePath: await makeBundledProfile(root), userDataPath: path.join(root, 'data'), appVersion: '1.8.7' }
    await installBundledPluginProfile(options)
    const harness = path.join(options.userDataPath, 'harness')
    await writeFile(path.join(harness, 'profiles/web/user-marker'), 'keep the installed profile')
    const preparation = { signal: new AbortController().signal, showStartupWindow: vi.fn(async () => {}) }
    expect((await installBundledPluginProfile({ ...options, appVersion: '1.8.8' }, preparation)).installed).toBe(false)
    expect(preparation.showStartupWindow).not.toHaveBeenCalled()
    expect(await readFile(path.join(harness, 'profiles/web/user-marker'), 'utf8')).toBe('keep the installed profile')
    expect(JSON.parse(await readFile(path.join(harness, 'bundled-plugin-profile.json'), 'utf8')).appVersion).toBe('1.8.8')
    expect(existsSync(path.join(harness, 'profile-sync-backups'))).toBe(false)
  })

  it('cancels a Windows staged copy and leaves the last installed profile and receipt ready for retry', async () => {
    // Exercise the cancellable Node fallback independently of the host OS.
    vi.stubEnv('SystemRoot', undefined)
    const root = await temporaryDirectory('sherlock-windows-profile-cancel')
    const options = { bundledProfilePath: await makeBundledProfile(root), userDataPath: path.join(root, 'data'), appVersion: '1.8.4' }
    await installBundledPluginProfile(options)
    const harness = path.join(options.userDataPath, 'harness')
    const receiptPath = path.join(harness, 'bundled-plugin-profile.json')
    const receipt = await readFile(receiptPath, 'utf8')
    const oldCode = path.join(harness,'profiles/web/node_modules/dsh-file-drop/index.js')
    await writeFile(oldCode, 'original user profile')
    await writeFile(path.join(options.bundledProfilePath, 'modules/dsh-file-drop/index.js'), 'new bundled plugin')
    const next = { ...options, appVersion: '1.8.5' }
    let entries = 0
    const controller = new AbortController()
    const check = controller.signal.throwIfAborted.bind(controller.signal)
    vi.spyOn(controller.signal, 'throwIfAborted').mockImplementation(() => {
      if (++entries === 5) controller.abort()
      check()
    })
    await expect(installBundledPluginProfile(next, { signal: controller.signal, showStartupWindow: async () => {} })).rejects.toMatchObject({ name: 'AbortError' })
    expect(entries).toBe(5)
    expect(await readFile(oldCode, 'utf8')).toBe('original user profile')
    expect(await readFile(receiptPath, 'utf8')).toBe(receipt)
    expect((await readdir(harness)).some(name => name.startsWith('.bundled-plugin-profile-stage-'))).toBe(false)
    const repaired = await installBundledPluginProfile(next, { signal: new AbortController().signal, showStartupWindow: async () => {} })
    expect(repaired.installed).toBe(true)
    expect(await readFile(path.join(repaired.backupDirectory!, 'node_modules/dsh-file-drop/index.js'), 'utf8')).toBe('original user profile')
  })

  it('switches a disk-full Windows upgrade to private staging while preserving the old web profile and settings', async () => {
    vi.stubEnv('SystemRoot', undefined)
    const root = await temporaryDirectory('sherlock-windows-profile-on-install-volume')
    const userDataPath = path.join(root, 'data')
    const options = { bundledProfilePath: await makeBundledProfile(root), userDataPath, appVersion: '1.8.7' }
    const harness = path.join(userDataPath, 'harness')
    const profile = path.join(harness, 'profiles', 'web')
    const alternateRoot = path.join(root, 'install-volume', '.ework-profile-test')
    await installBundledPluginProfile(options)
    await writeFile(path.join(options.bundledProfilePath, 'modules/dsh-file-drop/index.js'), 'new bundled plugin')
    await mkdir(alternateRoot, { recursive: true })
    const sharedDependency = path.join(harness, 'profiles', 'node_modules', 'shared-harness-package')
    await mkdir(sharedDependency, { recursive: true })
    await writeFile(path.join(sharedDependency, 'index.js'), 'module.exports = true')
    await writeFile(path.join(harness, 'settings.yaml'), 'existing settings')
    await writeFile(path.join(profile, 'previous-profile'), 'keep the old profile')
    const originalCopy = windowsProfile.copyWindowsProfile
    const copy = vi.spyOn(windowsProfile, 'copyWindowsProfile').mockImplementationOnce(async (_source, target) => {
      await mkdir(target, { recursive: true })
      await writeFile(path.join(target, 'partial-file'), 'incomplete copy')
      throw Object.assign(Error('full'), { code: 'ENOSPC' })
    }).mockImplementation(originalCopy)
    const createRoot = vi.spyOn(windowsProfile, 'createPrivateWindowsProfileRoot').mockResolvedValue(alternateRoot)
    try {
      const updated = { ...options, appVersion: '1.8.8' }
      const preparation = {
        installationDirectory: path.join(root, 'install-volume', 'EWork Odyssey Dev'),
        signal: new AbortController().signal,
        showStartupWindow: vi.fn(async () => {})
      }
      const installed = await installBundledPluginProfile(updated, preparation)
      expect(await readFile(path.join(installed.backupDirectory!, 'previous-profile'), 'utf8')).toBe('keep the old profile')
      expect(await readFile(path.join(harness, 'settings.yaml'), 'utf8')).toBe('existing settings')
      expect(await readFile(path.join(profile, 'node_modules', 'dsh-file-drop', 'index.js'), 'utf8')).toBe('new bundled plugin')
      expect(existsSync(path.join(profile, 'partial-file'))).toBe(false)
      expect(existsSync(path.join(alternateRoot, 'web', 'node_modules'))).toBe(true)
      const requireFromRealProfile = createRequire(path.join(alternateRoot, 'web', 'package.json'))
      expect(requireFromRealProfile('shared-harness-package')).toBe(true)
      expect((await installBundledPluginProfile(updated, preparation)).installed).toBe(false)
      expect(copy).toHaveBeenCalledTimes(2)
      expect(createRoot).toHaveBeenCalledOnce()
    } finally {
      copy.mockRestore()
      createRoot.mockRestore()
    }
  })

  it('restores the existing Windows profile and receipt if the new receipt cannot be written', async () => {
    const root = await temporaryDirectory('sherlock-windows-profile-rollback')
    const options = { bundledProfilePath: await makeBundledProfile(root), userDataPath: path.join(root, 'data'), appVersion: '1.8.4' }
    await installBundledPluginProfile(options)
    await writeFile(path.join(options.bundledProfilePath, 'modules/dsh-file-drop/index.js'), 'new bundled plugin')
    const harness = path.join(options.userDataPath, 'harness')
    const receiptName = 'bundled-plugin-profile.json'
    const oldReceipt = await readFile(path.join(harness, receiptName), 'utf8')
    const userFile = path.join(harness, 'profiles/web/user-marker')
    await writeFile(userFile, 'keep')
    const install = installBundledPluginProfile({ ...options, appVersion: '1.8.5' }, {
      signal: new AbortController().signal,
      async showStartupWindow() {
        const stage = (await readdir(harness)).find(name => name.startsWith('.bundled-plugin-profile-stage-'))!
        await mkdir(path.join(harness, stage, receiptName))
      }
    })
    await expect(install).rejects.toThrow()
    expect(await readFile(userFile, 'utf8')).toBe('keep')
    expect(await readFile(path.join(harness, receiptName), 'utf8')).toBe(oldReceipt)
  })

  it('removes only staging and writes no receipt after a damaged Windows first install', async () => {
    const root = await temporaryDirectory('sherlock-windows-profile-failed')
    const options = { bundledProfilePath: await makeBundledProfile(root), userDataPath: path.join(root,'data'), appVersion:'1.8.5' }
    rmSync(path.join(options.bundledProfilePath, 'modules'), {recursive:true})
    const installer = installBundledPluginProfile(options, { signal: new AbortController().signal, showStartupWindow: async () => {} })
    await expect(installer).rejects.toThrow('missing its offline modules')
    const harness = path.join(options.userDataPath, 'harness')
    expect(await readdir(harness)).toEqual(['profiles'])
    expect(await readdir(path.join(harness, 'profiles'))).toEqual([])
  })

  it('does nothing in unpackaged development when no bundled profile exists', async () => {
    const root = await temporaryDirectory('sherlock-bundled-profile-absent')
    const result = await installBundledPluginProfile({
      userDataPath: path.join(root, 'user-data'),
      bundledProfilePath: path.join(root, 'missing-profile'),
      appVersion: 'dev'
    })

    expect(result).toEqual({ installed: false, plugins: [] })
  })

  it('reinstalls when bundled plugin code changes without a manifest or version change', async () => {
    const root = await temporaryDirectory('sherlock-bundled-profile-code-change')
    const bundledProfilePath = await makeBundledProfile(root)
    const userDataPath = path.join(root, 'user-data')
    const options = { userDataPath, bundledProfilePath, appVersion: '0.6.6' }

    expect((await installBundledPluginProfile(options)).installed).toBe(true)
    await writeFile(
      path.join(bundledProfilePath, 'modules', 'dsh-file-drop', 'index.js'),
      'export default "patched"\n',
      'utf8'
    )

    expect((await installBundledPluginProfile(options)).installed).toBe(true)
    expect(
      await readFile(
        path.join(userDataPath, 'harness', 'profiles', 'web', 'node_modules', 'dsh-file-drop', 'index.js'),
        'utf8'
      )
    ).toBe('export default "patched"\n')
  })
})
