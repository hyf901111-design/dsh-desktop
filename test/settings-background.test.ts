import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'

it('hides research toolbar portals in settings and restores the mounted canvas after close', async () => {
  // Exercise Chromium's actual style invalidation, hit testing and style queries.
  const runtime = process.env.SHERLOCK_TEST_PLAYWRIGHT || process.env.PLAYWRIGHT_MODULE_PATH
  const { chromium } = await import(/* @vite-ignore */ runtime ? pathToFileURL(runtime).href : 'playwright')
  const browser = await chromium.launch({
    executablePath: process.env.SHERLOCK_TEST_CHROMIUM || process.env.PLAYWRIGHT_EXECUTABLE_PATH
  })
  try {
    const page = await browser.newPage()
    await page.setContent(`
      <div class="pI_x6G_frame"><div data-research-canvas>保留研究组件</div><aside></aside></div>
      <div data-ework-toolbar data-ework-toolbar-owner="research" style="visibility:visible">
        <button style="visibility:visible">选择</button>
      </div>
      <div data-ework-toolbar-owner="research" role="menu" style="visibility:visible">整理组件</div>
      <div data-odyssey-resize-feedback></div>
      <div data-dsh-panel-host><div class="t8lSSG_panelResize"></div></div>
    `)
    await page.addStyleTag({ content: await readFile('src/preload/figma-settings.css', 'utf8') })
    await page.addStyleTag({ content: await readFile('src/preload/figma-final-shell.css', 'utf8') })
    const result = await page.evaluate(() => {
      const canvas = document.querySelector('[data-research-canvas]')!
      const toolbar = document.querySelector('[data-ework-toolbar]')!
      const button = toolbar.querySelector('button')!
      const portals = [...document.querySelectorAll('[data-ework-toolbar-owner], [data-ework-toolbar-owner] button')]
      const handle = document.querySelector('[data-odyssey-resize-feedback]')!
      const panel = document.querySelector('[data-dsh-panel-host]')!
      const nestedHandle = panel.querySelector('.t8lSSG_panelResize')!
      const overlay = document.createElement('div')
      overlay.className = 'VOzbGW_overlay'
      overlay.innerHTML = '<div class="VOzbGW_panel"><button>返回应用</button></div>'
      const settingsMenu = document.createElement('div')
      settingsMenu.setAttribute('role', 'listbox')
      settingsMenu.style.visibility = 'visible'
      settingsMenu.textContent = '标准模式'
      const state = () => {
        const rect = button.getBoundingClientRect()
        return {
          visible: portals.map(node => getComputedStyle(node).visibility),
          pointers: portals.map(node => getComputedStyle(node).pointerEvents),
          target: document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === button,
          resize: getComputedStyle(handle).display,
          sidebar: [getComputedStyle(panel).display, getComputedStyle(nestedHandle).display],
          canvas: getComputedStyle(canvas).visibility
        }
      }
      const before = state()
      document.querySelector('aside')!.append(overlay)
      document.body.append(settingsMenu)
      const opened = state()
      const menu = getComputedStyle(settingsMenu).visibility
      const back = getComputedStyle(overlay.querySelector('button')!).visibility
      overlay.hidden = true
      const hidden = state()
      overlay.hidden = false
      const reopened = state()
      overlay.remove()
      return {
        before, opened, hidden, reopened, closed: state(), menu, back,
        sameCanvas: canvas === document.querySelector('[data-research-canvas]'),
        sameToolbar: toolbar === document.querySelector('[data-ework-toolbar]'),
        content: canvas.textContent
      }
    })
    expect(result.before).toEqual({
      visible: ['visible', 'visible', 'visible'], pointers: ['auto', 'auto', 'auto'],
      target: true, resize: 'block', sidebar: ['block', 'block'], canvas: 'visible'
    })
    expect(result.opened).toEqual({
      visible: ['hidden', 'hidden', 'hidden'], pointers: ['none', 'none', 'none'],
      target: false, resize: 'none', sidebar: ['none', 'none'], canvas: 'hidden'
    })
    expect(result.menu).toBe('visible')
    expect(result.back).toBe('visible')
    expect(result.hidden).toEqual(result.before)
    expect(result.reopened).toEqual(result.opened)
    expect(result.closed).toEqual(result.before)
    expect(result).toMatchObject({ sameCanvas: true, sameToolbar: true, content: '保留研究组件' })
  } finally { await browser.close() }
})
