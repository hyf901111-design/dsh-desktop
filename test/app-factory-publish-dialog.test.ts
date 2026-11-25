import { expect, it, vi } from 'vitest'
import { Window } from 'happy-dom'
import { defaultFactoryIcon, showFactoryPublish, type FactoryPublishDetails } from '../src/preload/app-factory/publish-dialog'
import { listFactoryApps, normalizeFactoryIcon, setFactoryProfile, writeFactoryApp } from '../src/preload/app-factory/catalog'

const details = { name: '我的表格', description: '整理数据', icon: defaultFactoryIcon() }
const iconSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>'

function mount(submit = vi.fn(async (_details: FactoryPublishDetails) => {}), generate = vi.fn(async (_description: string) => iconSvg)) {
  const win = new Window({ url: 'https://odyssey.test/' })
  const doc = win.document as unknown as Document
  const close = showFactoryPublish(doc.body, details, submit, generate)
  return { doc, win, close, submit, generate, button: (selector: string) => doc.querySelector<HTMLButtonElement>(selector)!,
    input: (name: string) => doc.querySelector<HTMLInputElement>(`[name=${name}]`)! }
}

it('allows every bundled glyph, validates the form and retries a failed publication', async () => {
  const ui = mount()
  try {
    const owner = ui.doc.defaultView!
    const library = [...ui.doc.querySelectorAll<HTMLButtonElement>('.af-publish-library button')]
    const publish = ui.button('[type=submit]')
    const selected = ui.button('.af-publish-avatar i')
    expect(library).toHaveLength(8)
    for (const glyph of library) {
      glyph.click()
      const icon = selected.style.maskImage.slice(5, -2)
      expect(normalizeFactoryIcon(icon, owner)).toBe(icon)
      expect(glyph.getAttribute('aria-pressed')).toBe('true')
    }
    ui.input('name').value = '  '
    publish.click()
    expect(ui.doc.activeElement).toBe(ui.input('name'))
    ui.input('name').value = ' 客户表格 '
    ui.input('description').value = '  '
    publish.click()
    expect(ui.submit).not.toHaveBeenCalled()
    expect(ui.doc.activeElement).toBe(ui.input('description'))
    ui.input('description').value = ' 客户数据 '
    ui.submit.mockRejectedValueOnce(new Error('临时保存失败'))
    publish.click()
    await vi.waitFor(() => expect(ui.doc.querySelector('[role=alert]')?.textContent).toBe('临时保存失败'))
    publish.click()
    publish.click()
    await vi.waitFor(() => expect(ui.doc.querySelector('dialog')).toBeNull())
    expect(ui.submit).toHaveBeenCalledTimes(2)
    expect(ui.submit).toHaveBeenLastCalledWith({name: '客户表格', description: '客户数据', icon: selected.style.maskImage.slice(5, -2)})
  } finally { ui.close(); await ui.win.happyDOM.abort() }
})

it('validates generated SVG, reports failures and keeps a new library choice over a late result', async () => {
  const ui = mount()
  try {
    ui.button('[data-source=generate]').click()
    ui.input('iconPrompt').value = '一艘帆船'
    const generate = ui.button('[data-action=generate]')
    const publish = ui.button('[type=submit]')
    ui.generate.mockResolvedValueOnce(iconSvg.replace('<circle', '<circle onclick="run()"'))
    generate.click()
    await vi.waitFor(() => expect(ui.doc.querySelector('[role=alert]')?.textContent).toContain('格式无效'))
    generate.click()
    await vi.waitFor(() => expect(publish.disabled).toBe(false))
    expect(ui.generate).toHaveBeenLastCalledWith('一艘帆船')
    const generated = 'data:image/svg+xml,' + encodeURIComponent(iconSvg)
    expect(ui.button('.af-publish-avatar i').style.maskImage).toContain(generated)
    let resolve!: (value: string) => void
    ui.generate.mockImplementationOnce(() => new Promise(done => { resolve = done }))
    generate.click()
    ui.button('[data-source=library]').click()
    ui.button('.af-publish-library button').click()
    resolve(iconSvg)
    await Promise.resolve()
    publish.click()
    await vi.waitFor(() => expect(ui.doc.querySelector('dialog')).toBeNull())
    expect(ui.submit).toHaveBeenCalledWith(details)
  } finally { ui.close(); await ui.win.happyDOM.abort() }
})

it('cancels without writing and preserves valid release pointers across account changes', async () => {
  const ui = mount()
  const owner = ui.doc.defaultView!
  const releaseId = '8d46b9c9-7202-43e6-8077-a3dadd71081a'
  const app = { ...details, id: 'factory-app-b0e23eb3-0313-4bd4-a9f0-ffbe44c08526' }
  try {
    ui.button('[data-action=cancel]').click()
    expect(ui.doc.querySelector('dialog')).toBeNull()
    expect(ui.submit).not.toHaveBeenCalled()
    setFactoryProfile('local', owner)
    writeFactoryApp({ ...app, releaseId })
    setFactoryProfile(null, owner)
    setFactoryProfile('local', owner)
    expect(listFactoryApps()[0]?.releaseId).toBe(releaseId)
    writeFactoryApp({ ...app, releaseId: '../invalid' })
    expect(listFactoryApps()[0]).not.toHaveProperty('releaseId')
  } finally { ui.close(); setFactoryProfile(null, owner); await ui.win.happyDOM.abort() }
})
