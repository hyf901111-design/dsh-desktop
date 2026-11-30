import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'

describe('bundled Harness package resolution', () => {
  it('loads core Harness services from the desktop CLI install when the profile has its own copies', async () => {
    const fixture = await mkdtemp(join(tmpdir(), 'ework-bundled-core-'))
    try {
      const bundled = join(fixture, 'app')
      const profile = join(fixture, 'profile')
      const cli = join(bundled, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
      const profileEntry = join(profile, 'runner.mjs')
      await mkdir(dirname(cli), { recursive: true })
      for (const [root, source] of [[bundled, 'bundled'], [profile, 'profile']] as const) {
        for (const name of ['dsh-agent-loop', 'dsh-system-prompt', 'fixture-plugin']) {
          const packageRoot = join(root, 'node_modules', '@deepseek-ai', name)
          await mkdir(packageRoot, { recursive: true })
          await writeFile(join(packageRoot, 'package.json'), JSON.stringify({
            exports: { '.': './index.mjs', './invariant': './index.mjs' }
          }))
          await writeFile(join(packageRoot, 'index.mjs'), `export default ${JSON.stringify(source)}\n`)
        }
      }
      await writeFile(cli, `import(${JSON.stringify(pathToFileURL(profileEntry).href)})\n`)
      await writeFile(profileEntry, `
        import loop from '@deepseek-ai/dsh-agent-loop'
        import prompt from '@deepseek-ai/dsh-system-prompt'
        import invariant from '@deepseek-ai/dsh-agent-loop/invariant'
        import plugin from '@deepseek-ai/fixture-plugin'
        console.log(JSON.stringify({ loop, prompt, invariant, plugin }))
      `)

      const result = spawnSync(resolve('node_modules/node/bin/node'), [
        '--expose-internals', resolve('build/harness-node-entry.mjs'), cli
      ], { encoding: 'utf8' })

      expect(result.status, result.stderr).toBe(0)
      expect(result.stdout).toContain(JSON.stringify({
        loop: 'bundled', prompt: 'bundled', invariant: 'profile', plugin: 'profile'
      }))
    } finally {
      await rm(fixture, { recursive: true, force: true })
    }
  })

  it('maps the managed integration runtime to app resources without a profile copy',async()=>{
    const fixture=await mkdtemp(join(tmpdir(),'ework-bundled-integrations-'))
    try{
      const entry=join(fixture,'runtime.mjs'),runner=join(fixture,'runner.mjs')
      await writeFile(entry,"export const source='managed-integrations'\n")
      await writeFile(runner,"import {source} from 'dsh-integration-runtime'; console.log(source)\n")
      const result=spawnSync(resolve('node_modules/node/bin/node'),['--expose-internals',resolve('build/harness-node-entry.mjs'),runner],{encoding:'utf8',env:{...process.env,DSH_DESKTOP_INTEGRATION_ENTRY:pathToFileURL(entry).href}})
      expect(result.status,result.stderr).toBe(0);expect(result.stdout).toContain('managed-integrations')
    }finally{await rm(fixture,{recursive:true,force:true})}
  })
  it('maps the session-model search package to Sherlock app resources', async () => {
    const fixture = await mkdtemp(join(tmpdir(), 'sherlock-bundled-search-'))
    try {
      const providerEntry = join(fixture, 'bundled-provider.mjs')
      const profileDirectory = join(fixture, 'profile')
      const dshEntry = join(profileDirectory, 'runner.mjs')
      await mkdir(profileDirectory)
      await writeFile(providerEntry, "export const source = 'bundled-sherlock'\n", 'utf8')
      await writeFile(
        dshEntry,
        "import { source } from 'dsh-web-search-session-model'\nprocess.stdout.write(`provider=${source}\\n`)\n",
        'utf8'
      )

      const result = spawnSync(
        resolve('node_modules/node/bin/node'),
        [
          '--expose-internals',
          resolve('build/harness-node-entry.mjs'),
          dshEntry
        ],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            DSH_DESKTOP_WEB_SEARCH_ENTRY: pathToFileURL(providerEntry).href
          }
        }
      )

      expect(result.status, result.stderr).toBe(0)
      expect(result.stdout).toContain('provider=bundled-sherlock')
    } finally {
      await rm(fixture, { recursive: true, force: true })
    }
  })

  it('maps the market installer package to Sherlock app resources', async () => {
    const fixture = await mkdtemp(join(tmpdir(), 'sherlock-bundled-market-installer-'))
    try {
      const installerEntry = join(fixture, 'bundled-installer.mjs')
      const profileDirectory = join(fixture, 'profile')
      const dshEntry = join(profileDirectory, 'runner.mjs')
      await mkdir(profileDirectory)
      await writeFile(installerEntry, "export const source = 'bundled-installer'\n", 'utf8')
      await writeFile(
        dshEntry,
        "import { source } from 'dsh-desktop-market-installer'\nprocess.stdout.write(`installer=${source}\\n`)\n",
        'utf8'
      )

      const result = spawnSync(
        resolve('node_modules/node/bin/node'),
        ['--expose-internals', resolve('build/harness-node-entry.mjs'), dshEntry],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            DSH_DESKTOP_MARKET_INSTALLER_ENTRY: pathToFileURL(installerEntry).href
          }
        }
      )

      expect(result.status, result.stderr).toBe(0)
      expect(result.stdout).toContain('installer=bundled-installer')
    } finally {
      await rm(fixture, { recursive: true, force: true })
    }
  })

  it('maps the Research task runtime package to Sherlock app resources', async () => {
    const fixture = await mkdtemp(join(tmpdir(), 'sherlock-bundled-research-task-'))
    try {
      const runtimeEntry = join(fixture, 'bundled-research-task.mjs')
      const profileDirectory = join(fixture, 'profile')
      const dshEntry = join(profileDirectory, 'runner.mjs')
      await mkdir(profileDirectory)
      await writeFile(runtimeEntry, "export const source = 'bundled-research-task'\n", 'utf8')
      await writeFile(
        dshEntry,
        "import { source } from 'dsh-research-task-runtime'\nprocess.stdout.write(`research=${source}\\n`)\n",
        'utf8'
      )

      const result = spawnSync(
        resolve('node_modules/node/bin/node'),
        ['--expose-internals', resolve('build/harness-node-entry.mjs'), dshEntry],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            DSH_DESKTOP_RESEARCH_TASK_ENTRY: pathToFileURL(runtimeEntry).href
          }
        }
      )

      expect(result.status, result.stderr).toBe(0)
      expect(result.stdout).toContain('research=bundled-research-task')
    } finally {
      await rm(fixture, { recursive: true, force: true })
    }
  })

  it('maps the fund research runtime package to Sherlock app resources', async () => {
    const fixture = await mkdtemp(join(tmpdir(), 'sherlock-bundled-fund-research-'))
    try {
      const runtimeEntry = join(fixture, 'bundled-fund-research.mjs')
      const profileDirectory = join(fixture, 'profile')
      const dshEntry = join(profileDirectory, 'runner.mjs')
      await mkdir(profileDirectory)
      await writeFile(runtimeEntry, "export const source = 'bundled-fund-research'\n", 'utf8')
      await writeFile(
        dshEntry,
        "import { source } from 'dsh-fund-research-runtime'\nprocess.stdout.write(`fund=${source}\\n`)\n",
        'utf8'
      )

      const result = spawnSync(
        resolve('node_modules/node/bin/node'),
        ['--expose-internals', resolve('build/harness-node-entry.mjs'), dshEntry],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            DSH_DESKTOP_FUND_RESEARCH_ENTRY: pathToFileURL(runtimeEntry).href
          }
        }
      )

      expect(result.status, result.stderr).toBe(0)
      expect(result.stdout).toContain('fund=bundled-fund-research')
    } finally {
      await rm(fixture, { recursive: true, force: true })
    }
  })
})
