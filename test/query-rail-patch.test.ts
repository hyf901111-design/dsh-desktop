import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { patchFigmaReadingConversation } from '../scripts/lib/figma-reading-client.mjs'

const projectRoot = path.resolve(import.meta.dirname, '..')
const patchPath = path.join(
  projectRoot,
  'patches',
  '@deepseek-ai+dsh-client-ui-conversation+0.1.0-rc.7.patch'
)

describe('conversation Query navigation rail', () => {
  it('walks rendered anchors once per measurement, stopping at the first query below the threshold', async () => {
    const source = patchFigmaReadingConversation(await readFile(path.join(projectRoot,
      'node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js'), 'utf8'))
    const start = source.indexOf('function anchorElement(')
    const end = source.indexOf('function flowTop(', start)
    const measure = runInNewContext(source.slice(start, end) + '\nqueryAtViewport')
    let scans = 0, keysRead = 0
    const row = (key: string, top: number) => ({
      dataset: { get chatAnchorKey() { keysRead++; return key } },
      getBoundingClientRect: () => ({ top })
    })
    const rows = [row('question-1', 0), row('answer', 40), row('question-3', 140),
      row('question-1', 900), row('question-2', 70), row('last', 1000)]
    const list = { querySelectorAll: () => { scans++; return rows } }
    const port = { getBoundingClientRect: () => ({ top: 0, bottom: 1000 }),
      querySelector: () => ({ getBoundingClientRect: () => ({ top: 200 }) }) }
    const queries = (...keys: string[]) => keys.map(key => ({ key }))

    expect(measure(list, port, [])).toBeNull()
    expect(scans).toBe(0)
    expect(measure(list, port, queries('question-1', 'question-3', 'last'))).toBe('question-1')
    expect(scans).toBe(1)
    expect(keysRead).toBe(3)

    scans = keysRead = 0
    expect(measure(list, port, queries('missing', 'question-2', 'question-1', 'last'))).toBe('question-1')
    expect(scans).toBe(1)
    expect(keysRead).toBe(rows.length)
    rows.splice(0, 1)
    expect(measure(list, port, queries('question-2', 'question-1'))).toBe('question-2')
    expect(measure(list, port, queries('unmounted', 'missing'))).toBe('unmounted')
  })

  it('builds one navigation marker for every durable user query', async () => {
    const patch = await readFile(patchPath, 'utf8')

    expect(patch).toContain('function QueryRail')
    expect(patch).toContain('node?.kind !== "user" && node?.kind !== "steering"')
    expect(patch).toContain('"data-query-key": query.key')
    expect(patch).toContain('queryAtViewport(local, el, queries)')
    expect(patch).toContain('onNavigate(query.key)')
    expect(patch).toContain('behavior: reducedMotion ? "auto" : "smooth"')
  })

  it('keeps the rail independently scrollable and follows the active query', async () => {
    const patch = await readFile(patchPath, 'utf8')

    expect(patch).toContain('overflow-y:auto')
    expect(patch).toContain('overscroll-behavior-y:contain')
    expect(patch).toContain('scrollbar-width:none')
    expect(patch).toContain('dshQueryRail_scroller::-webkit-scrollbar{width:0;height:0;display:none}')
    expect(patch).toContain('onWheel: (event) => event.stopPropagation()')
    expect(patch).toContain('scroller.scrollTop = Math.max(0, top - 8)')
    expect(patch).toContain('left: Math.round(viewport.left + 12)')
    expect(patch).toContain('dshQueryRail_itemActive')
    expect(patch).toContain('dshQueryRail_tooltipText')
  })
})
