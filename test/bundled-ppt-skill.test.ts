import path from 'node:path'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { FileSystemSkillProvider } from '@deepseek-ai/dsh-skill-filesystem'

const projectRoot = path.resolve(import.meta.dirname, '..')
const bundledSkillRoot = path.join(projectRoot, 'skills')

function createProvider() {
  return new FileSystemSkillProvider(
    {
      get: () => undefined,
      logger: { warn: vi.fn() }
    } as never,
    {
      signal: new AbortController().signal,
      invalidate: vi.fn()
    },
    {
      includeDefaultRoots: false,
      bundledSkillDir: bundledSkillRoot,
      watch: false
    }
  )
}

describe('Sherlock bundled PowerPoint skill', () => {
  it('is discoverable through the real DSH bundled-skill provider', async () => {
    const provider = createProvider()

    try {
      const observation = await provider.list({})
      const candidates = Array.isArray(observation)
        ? observation
        : observation.candidates
      const candidate = candidates.find((entry) => entry.name === 'efund-ppt-maker')

      expect(candidate).toMatchObject({
        name: 'efund-ppt-maker',
        source: 'bundled',
        resourceBase: {
          kind: 'directory',
          path: path.join(bundledSkillRoot, 'efund-ppt-maker')
        }
      })
      expect(candidate?.description).toContain('PowerPoint')

      if (!candidate) return
      const loaded = await provider.get(candidate, {})
      expect(loaded?.content).toContain('scripts/layout_edit.py')
      expect(loaded?.content).toContain('AUTHORING.md')
      const fullGuide = readFileSync(path.join(bundledSkillRoot, 'efund-ppt-maker/AUTHORING.md'), 'utf8')
      expect(fullGuide).toContain('assets/efund-template-v6.pptx')
      expect(fullGuide).toContain('assets/efund-master-skeleton.pptx')
      expect(fullGuide).toContain('scripts/check_efund_delivery.py')
      const metadata = JSON.parse(readFileSync(path.join(bundledSkillRoot, 'efund-ppt-maker/_meta.json'), 'utf8'))
      expect(metadata.version).toBe('v1.2.1')
      const packaging = JSON.parse(readFileSync(path.join(projectRoot, 'package.json'), 'utf8'))
      expect(packaging.build.extraResources).toContainEqual({
        from: 'skills', to: 'sherlock-skills',
        filter: ['**/*', '!**/__pycache__{,/**}', '!**/*.pyc', '!**/*.pyo']
      })
    } finally {
      await provider.dispose()
    }
  })
})
