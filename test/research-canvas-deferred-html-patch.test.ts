import { Script } from 'node:vm'
import { beforeAll, expect, it } from 'vitest'
import { patchResearchCanvasDeferredHtml } from '../scripts/lib/research-canvas-deferred-html.mjs'
import { patchFigmaFinalCanvas } from '../scripts/lib/figma-canvas-client.mjs'
import { researchCreationClient } from './fixtures/research-creation-client.mjs'

let raw: string
beforeAll(() => {
  // Run the canvas patch at its installation stage, before the grid and guide wrappers.
  raw = researchCreationClient()
}, 60000)

it('wires lazy HTML mounts through the production patch and remains idempotent and compilable', () => {
  const patched = patchFigmaFinalCanvas(raw)
  expect(patched).toContain('jsx)(ResearchDeferredGeneratedContainer, { officePreview, previewActive: selected || editingContainerPrompt,')
  expect(patchResearchCanvasDeferredHtml(patched)).toBe(patched)
  expect(patchFigmaFinalCanvas(patched)).toBe(patched)
  expect(() => new Script(patched)).not.toThrow()
})

it('fails explicitly if the generated container call no longer matches', () => {
  expect(() => patchResearchCanvasDeferredHtml(raw.replace('/* SHERLOCK_DEFER_OFFSCREEN_HTML_V1 */', '').replace('jsx)(ResearchGeneratedContainer, {', 'jsx)(ChangedGeneratedContainer, {')))
    .toThrow('anchor missing or ambiguous')
})
