import { afterEach, beforeEach, expect, it } from 'vitest'
import { cp, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { installResearchBoardClientPatches } from '../scripts/lib/patch-research-board-client.mjs'
import { freeDataDirectory } from '../packages/dsh-research-task-runtime/free-data-skill.js'

let scratch
beforeEach(async () => { scratch = await mkdtemp(join(tmpdir(), 'ework-preview-paths-')) })
afterEach(async () => { await rm(scratch, { recursive: true, force: true }) })

it('reads packaged data sources but rejects a redirected reference directory', async () => {
  const root = join(scratch, 'skills')
  const skill = join(root, 'ework-free-data-sources')
  await cp(resolve('skills/ework-free-data-sources'), skill, { recursive: true })
  expect(freeDataDirectory(root)).toBe(skill)
  const external = join(scratch, 'external-references')
  await rename(join(skill, 'references'), external)
  await symlink(external, join(skill, 'references'), 'junction')
  expect(() => freeDataDirectory(root)).toThrow('内置基础数据源技能不可用')
})

it('allows the checkout dependency but refuses the same file in a sibling checkout', async () => {
  const checkout = join(scratch, 'checkout')
  const scope = join(checkout, 'node_modules', '@deepseek-ai')
  const lib = join(scope, 'dsh-client-ui-conversation', 'lib')
  await mkdir(lib, { recursive: true })
  await writeFile(join(lib, 'client.js'), 'fixture')
  // Reaching the patch validates ownership. A dummy client then fails its anchor check.
  const localError = await installResearchBoardClientPatches(checkout).catch(error => error)
  expect(localError).toBeInstanceOf(Error)
  expect(localError.message).not.toMatch(/outside current checkout|ENOENT/)

  const external = join(scratch, 'checkout-other')
  await rename(scope, external)
  await symlink(external, scope, 'junction')
  await expect(installResearchBoardClientPatches(checkout)).rejects.toThrow('outside current checkout')
  expect(await readFile(join(external, 'dsh-client-ui-conversation', 'lib', 'client.js'), 'utf8')).toBe('fixture')
})
