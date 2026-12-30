// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { mountImagePosterGuide } from '../src/preload/image-factory/poster-guide'
import { imagePosterGuideCopy } from '../packages/dsh-research-task-runtime/image-poster-guide-copy.js'

vi.mock('../src/preload/image-factory/gallery', () => ({ galleryArtwork: vi.fn() }))

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.replaceChildren()
  delete document.body.dataset.workspaceSurface
})

it.each(['focused', 'unfocused', 'takeover'])('uses the poster composer once when %s', async mode => {
  document.body.dataset.workspaceSurface = 'image-factory'
  document.body.innerHTML = `<div id="odyssey-right-workspace-panel">
    <div class="uV2eYG_root"><textarea data-odyssey-file-reference-session="poster"></textarea>
    <button class="uV2eYG_primary">发送</button></div></div>`
  const input = document.querySelector('textarea')
  const send = document.querySelector('button')
  for (const node of [input, send]) {
    node.getBoundingClientRect = () => new DOMRect(20, 120, 160, 45)
    node.getClientRects = () => [node.getBoundingClientRect()]
    node.checkVisibility = () => true
  }
  vi.stubGlobal('fetch', async () => ({ ok:true, json:async () => ({ ok:true }) }))
  const actions = [], prompts = [], waits = []
  send.addEventListener('click', () => prompts.push(input.value))
  if (mode !== 'unfocused') input.focus()
  const guide = mountImagePosterGuide(document, {
    sessionId:'poster', runId:'sample', signal:new AbortController().signal, fresh:true,
    waitUntilPlaying:async () => {}, wait:async ms => { waits.push(ms) },
    point:async ({ target, action, onClick }) => {
      actions.push([target.tagName, action])
      if (mode === 'takeover' && target === input) input.value = '我的草稿'
      onClick?.()
    }
  }, () => async () => {})
  try {
    if (mode === 'takeover') {
      await expect(guide.runStep('poster-ask')).rejects.toThrow('图像对话尚未就绪')
      expect(input.value).toBe('我的草稿')
      expect(prompts).toEqual([])
      return
    }
    await guide.runStep('poster-ask')
    expect(actions).toEqual([['TEXTAREA', mode === 'focused' ? 'move' : 'click'], ['BUTTON', 'click']])
    expect(prompts).toEqual([imagePosterGuideCopy.zh.prompt])
    expect(waits).toEqual(Array(Math.ceil(Array.from(prompts[0]).length / 3) - 1).fill(42))
  } finally {
    guide.dispose()
  }
})
