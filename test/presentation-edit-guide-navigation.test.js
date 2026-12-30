// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { mountPresentationEditGuide } from '../src/preload/presentation/edit-guide'
import { PRESENTATION_EDIT_GUIDE_CONTENT as content } from '../src/shared/presentation-edit-guide-content'

vi.mock('electron', () => ({ ipcRenderer: {} }))

it('reviews the chart page once and marks it without a second page selection', async () => {
  const host = document.createElement('div')
  host.dataset.eworkPresentationView = 'guide'
  const frame = host.appendChild(document.createElement('iframe'))
  document.body.append(host)
  vi.stubGlobal('CSS', { ...globalThis.CSS, escape: value => value })
  const clicks = [], actions = []
  const state = { page: 1, marking: false }
  vi.spyOn(frame.contentWindow, 'postMessage').mockImplementation((request, origin) => {
    const { channel, command, target, id } = request
    let result
    if (command === 'state') result = { ...state, notes: content.notes[state.page - 1] }
    if (command === 'directory-position') result = { scrollTop: 0 }
    if (command === 'bounds') result = { left: 0, top: 0, width: 1, height: 1 }
    if (command === 'click') {
      clicks.push(target === 'page' ? request.page : target)
      if (target === 'page') state.page = request.page
      if (target === 'mark') Object.assign(state, { marking: true, rectReady: true, rectSelected: true })
    }
    if (command === 'draw' && request.event === 'pointerup') state.markId = 'chart'
    if (command === 'comment') state.comment = request.text
    if (id) window.dispatchEvent(new MessageEvent('message', {
      source: frame.contentWindow, origin, data: { channel, type: 'edit-guide-result', id, result }
    }))
  })
  const guide = await mountPresentationEditGuide(document, host, {
    signal: new AbortController().signal, sessionId: 'guide', runId: 'run',
    wait: async () => {}, waitUntilPlaying: async () => {},
    point: async ({ action, onFrame }) => {
      actions.push(action)
      if (action === 'drag') for (const phase of ['pressed', 'released']) onFrame({ phase })
    }
  })
  try {
    await guide.runStep('return-first')
    expect(actions).toEqual([])
    await guide.runStep('review-notes')
    expect(clicks).toEqual([content.chart.page])
    await guide.runStep('mark-chart')
    expect(clicks).toEqual([content.chart.page, 'mark', 'comment'])
    expect(actions).toEqual(['click', 'move', 'click', 'drag', 'click'])
    expect(state.comment).toBe(content.chart.comment)
  } finally {
    guide.dispose()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    host.remove()
  }
})
