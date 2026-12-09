import { expect, it, vi } from 'vitest'
import { Window } from 'happy-dom'
import { defaultFactoryIcon, showFactoryManagement, showFactoryPublish, type FactoryPublishDetails } from '../src/preload/app-factory/publish-dialog'
import { currentFactoryLibraryIcon, factoryIconLibrary } from '../src/preload/app-factory/icon-library'
import { describedFactoryIcon } from '../src/preload/app-factory/described-icon'
import { displayFactoryIcon } from '../src/preload/app-factory/display-icon'
import { documentCompareIcon, legacyDocumentCompareIcon } from '../src/preload/app-factory/document-compare/branding'
import { legacyFactoryIconLabels } from '../src/preload/app-factory/legacy-icon-library'
import { getFactoryAppListing, listFactoryApps, normalizeFactoryIcon, setFactoryProfile, unpublishFactoryApp, writeFactoryApp } from '../src/preload/app-factory/catalog'

const details = { name: '我的表格', description: '整理数据', icon: defaultFactoryIcon() }
const iconSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>'
const releasedBriefcase = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' +
  '<rect x="2.5" y="7.5" width="19" height="13" rx="2"/><path d="M8 7.5v-2a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M2.8 12q9.2 5 18.4 0M12 13.5v2.8"/></svg>')

function mount(submit = vi.fn(async (_details: FactoryPublishDetails) => {}), generate = vi.fn(async (_description: string, _signal: AbortSignal) => iconSvg)) {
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
    expect(library).toHaveLength(40)
    expect([...legacyFactoryIconLabels].map(([icon, label]) => ({ label, icon: currentFactoryLibraryIcon(icon) })))
      .toEqual(factoryIconLibrary)
    const labels = new Set(library.map(button => button.getAttribute('aria-label')))
    expect(labels.size).toBe(library.length)
    for (const retired of ['应用', '研究', '笔记', '表格', '知识库', '星标', '文件夹', '通知']) expect(labels.has(retired)).toBe(false)
    const masks = new Set<string>()
    for (const glyph of library) {
      glyph.click()
      const icon = selected.style.maskImage.slice(5, -2)
      expect(normalizeFactoryIcon(icon, owner)).toBe(icon)
      masks.add(icon)
      expect(glyph.getAttribute('aria-pressed')).toBe('true')
    }
    expect(masks.size).toBe(library.length)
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
    ui.input('iconPrompt').value = '一艘带月牙帆的帆船'
    const generate = ui.button('[data-action=generate]')
    const publish = ui.button('[type=submit]')
    ui.generate.mockResolvedValueOnce(iconSvg.replace('<circle', '<circle onclick="run()"'))
    generate.click()
    await vi.waitFor(() => expect(ui.doc.querySelector('[role=alert]')?.textContent).toContain('格式无效'))
    generate.click()
    await vi.waitFor(() => expect(publish.disabled).toBe(false))
    expect(ui.generate).toHaveBeenLastCalledWith('一艘带月牙帆的帆船', expect.objectContaining({aborted:false}))
    const generated = 'data:image/svg+xml,' + encodeURIComponent(iconSvg)
    expect(ui.button('.af-publish-avatar i').style.maskImage).toContain(generated)
    let resolve!: (value: string) => void
    ui.generate.mockImplementationOnce(() => new Promise(done => { resolve = done }))
    generate.click()
    const signal=ui.generate.mock.lastCall![1]
    ui.button('[data-source=library]').click()
    expect(signal.aborted).toBe(true)
    ui.button('.af-publish-library button').click()
    resolve(iconSvg)
    await Promise.resolve()
    publish.click()
    await vi.waitFor(() => expect(ui.doc.querySelector('dialog')).toBeNull())
    expect(ui.submit).toHaveBeenCalledWith(details)
  } finally { ui.close(); await ui.win.happyDOM.abort() }
})

it('previews an exact subject immediately, redraws on request and skips icons already assigned to another app', async () => {
  const ui = mount()
  const owner = ui.doc.defaultView!
  try {
    setFactoryProfile('truck-icons', owner)
    ui.button('[data-source=generate]').click()
    const generate = ui.button('[data-action=generate]')
    const preview = () => ui.button('.af-publish-avatar i').style.maskImage.slice(5, -2)
    ui.input('iconPrompt').value = '卡车'
    generate.click()
    const truck = preview()
    expect(truck).toBe(describedFactoryIcon('一辆货车', new Set()))
    expect(ui.generate).not.toHaveBeenCalled()
    expect(generate.textContent).toBe('用 AI 重新绘制')
    expect(ui.button('[type=submit]').disabled).toBe(false)

    generate.click()
    await vi.waitFor(() => expect(preview()).toBe('data:image/svg+xml,' + encodeURIComponent(iconSvg)))
    expect(ui.generate).toHaveBeenCalledWith('卡车', expect.objectContaining({aborted:false}))

    writeFactoryApp({ ...details, id: 'factory-app-' + owner.crypto.randomUUID(), icon: truck })
    const cargo = factoryIconLibrary.find(entry => entry.label === '货车')!.icon
    ui.input('iconPrompt').value = '一辆货车'
    generate.click()
    expect(preview()).toBe(cargo)
    expect(ui.generate).toHaveBeenCalledTimes(1)
    writeFactoryApp({ ...details, id: 'factory-app-' + owner.crypto.randomUUID(), icon: cargo })
    ui.input('iconPrompt').value = 'truck icon'
    generate.click()
    expect(ui.generate).toHaveBeenCalledTimes(2)
    await vi.waitFor(() => expect(ui.button('[type=submit]').disabled).toBe(false))
  } finally { ui.close(); setFactoryProfile(null, owner); await ui.win.happyDOM.abort() }
})

it('keeps truck and race-car silhouettes full at native sizes and sends qualified or unknown subjects to the image provider', async () => {
  const {default: sharp} = await import('sharp')
  const available = new Set<string>()
  const truck = describedFactoryIcon('请画一辆卡车的图标。', available)!, race = describedFactoryIcon('赛车', available)!
  expect(truck).toBe(describedFactoryIcon('Please draw a Truck Icon', available))
  expect(race).toBe(describedFactoryIcon('赛车游戏', available))
  expect(truck).not.toBe(race)
  expect(describedFactoryIcon('通用应用图标', available)).toBeTruthy()
  expect(describedFactoryIcon('帆船', available)).toBe(factoryIconLibrary.find(entry => entry.label === '帆船')?.icon)
  for (const description of ['带人民币符号的赛车游戏', '一辆卡车载着一棵树', '卡车侧视图', '白日梦收藏家', 'generic app with wings']) {
    expect(describedFactoryIcon(description, available)).toBeUndefined()
  }
  for (const [icon, windowX] of [[truck, .67], [race, .5]] as const) {
    const svg = Buffer.from(decodeURIComponent(icon.slice('data:image/svg+xml,'.length)))
    for (const size of [18, 28]) {
      const alpha = await sharp(svg).resize(size, size).ensureAlpha().extractChannel('alpha').raw().toBuffer()
      const painted = [...alpha.keys()].filter(index => alpha[index]! >= 128)
      const xs = painted.map(index => index % size), ys = painted.map(index => Math.floor(index / size))
      expect(Math.max(...xs) - Math.min(...xs) + 1).toBeGreaterThanOrEqual(size * .72)
      expect(Math.max(...ys) - Math.min(...ys) + 1).toBeGreaterThanOrEqual(size * .72)
      expect(painted.length / (size * size)).toBeGreaterThan(.32)
      expect(alpha[0]).toBe(0)
      expect(alpha[Math.floor(size * .44) * size + Math.floor(size * windowX)]).toBeLessThan(45)
    }
  }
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

it('reserves other released icons even off shelf, while allowing the current app to keep its saved icon', async () => {
  const ui = mount()
  const owner = ui.doc.defaultView!
  ui.close()
  const first = { ...details, id: 'factory-app-' + owner.crypto.randomUUID(), icon: releasedBriefcase }
  const solidBriefcase = factoryIconLibrary[0]!
  const second = { ...details, id: 'factory-app-' + owner.crypto.randomUUID(), icon: factoryIconLibrary[1]!.icon }
  const preview = () => ui.button('.af-publish-avatar i').style.maskImage.slice(5, -2)
  const available = () => [...ui.doc.querySelectorAll('.af-publish-library button')].map(b => b.getAttribute('aria-label'))
  try {
    setFactoryProfile('designer', owner)
    writeFactoryApp(first)
    writeFactoryApp(second)
    unpublishFactoryApp(second.id)
    const close = showFactoryPublish(ui.doc.body, details, ui.submit, ui.generate)
    expect(available()).toEqual(factoryIconLibrary.slice(2).map(entry => entry.label))
    expect(preview()).toBe(factoryIconLibrary[2]!.icon)
    expect(defaultFactoryIcon()).toBe(preview())
    close()
    const state = { listed: true, releaseNumber: 1 }
    const upgrade = vi.fn(async () => {})
    showFactoryManagement(ui.doc.body, first, state, upgrade, ui.generate)
    const briefcase = ui.button('.af-publish-library [aria-label="公文包"]')
    expect(briefcase.getAttribute('aria-pressed')).toBe('true')
    expect(preview()).toBe(solidBriefcase.icon)
    briefcase.click()
    expect(preview()).toBe(solidBriefcase.icon)
    ui.button('[type=submit]').click()
    await vi.waitFor(() => expect(upgrade).toHaveBeenCalledWith({ ...details, icon: solidBriefcase.icon }, true))
    // Older releases could share the same symbol. A metadata edit preserves it.
    writeFactoryApp({ ...second, icon: solidBriefcase.icon })
    const save = vi.fn(async () => {})
    showFactoryManagement(ui.doc.body, first, state, save, ui.generate)
    expect(available()).not.toContain(solidBriefcase.label)
    expect(preview()).toBe(solidBriefcase.icon)
    ui.button('[type=submit]').click()
    await vi.waitFor(() => expect(save).toHaveBeenCalledWith({ ...details, icon: first.icon }, true))
    setFactoryProfile('another-designer', owner)
    expect(defaultFactoryIcon()).toBe(solidBriefcase.icon)
    const closeDraft = showFactoryPublish(ui.doc.body, { ...details, icon: releasedBriefcase }, ui.submit, ui.generate)
    expect(preview()).toBe(solidBriefcase.icon)
    closeDraft()
  } finally { setFactoryProfile(null, owner); await ui.win.happyDOM.abort() }
})

it('displays saved scanline art as a solid contour, preserves its cutout and compares the original release', async () => {
  const {default: sharp} = await import('sharp')
  const uri = (svg: string) => 'data:image/svg+xml,' + encodeURIComponent(svg)
  const rows = Array.from({length: 12}, (_, i) => i >= 4 && i < 8 ?
    `M3 ${i + 3}h4v1H3zM11 ${i + 3}h4v1H11z` : `M3 ${i + 3}h12v1H3z`).join('')
  const original = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path transform="matrix(1.66667 0 0 1.66667 -3.000 -3.000)" d="${rows}"/></svg>`
  const old = uri(original), updated = displayFactoryIcon(old)
  expect(updated).not.toBe(old)
  expect(displayFactoryIcon(updated)).toBe(updated)
  const alpha = await sharp(Buffer.from(decodeURIComponent(updated.split(',')[1]!))).resize(24,24)
    .ensureAlpha().extractChannel('alpha').raw().toBuffer()
  expect(alpha[12 * 24 + 12]).toBe(0)
  expect(alpha[5 * 24 + 12]).toBe(255)
  for (const other of [uri(original.replace('-3.000', '-8.000')), uri(original.replace('h12', 'h115')), uri(iconSvg)]) {
    expect(displayFactoryIcon(other)).toBe(other)
  }
  const win = new Window({url:'https://odyssey.test/'})
  const owner = (win.document as unknown as Document).defaultView!
  const id = `factory-app-${owner.crypto.randomUUID()}` as const
  try {
    setFactoryProfile('saved-scanlines', owner)
    writeFactoryApp({...details, id, icon:old})
    expect(listFactoryApps()[0]?.icon).toBe(updated)
    expect(getFactoryAppListing(id)?.icon).toBe(old)
  } finally { setFactoryProfile(null, owner); await win.happyDOM.abort() }
})

it('shows the VS brand for previously published document comparison apps', async () => {
  const win = new Window({ url: 'https://odyssey.test/' })
  const owner = (win.document as unknown as Document).defaultView!
  const id = `factory-app-${owner.crypto.randomUUID()}` as const
  try {
    setFactoryProfile('legacy-document-compare', owner)
    writeFactoryApp({ ...details, id, name: '文档比对', icon: legacyDocumentCompareIcon })
    expect(listFactoryApps()[0]?.icon).toBe(documentCompareIcon)
    expect(getFactoryAppListing(id)?.icon).toBe(legacyDocumentCompareIcon)
    expect(normalizeFactoryIcon(documentCompareIcon, owner)).toBe(documentCompareIcon)
    expect(decodeURIComponent(documentCompareIcon)).toContain('<title>VS</title>')
  } finally { setFactoryProfile(null, owner); await win.happyDOM.abort() }
})

it('opens icon generation when all library icons are taken and keeps custom SVG editable', async () => {
  const ui = mount()
  const owner = ui.doc.defaultView!
  ui.close()
  const assigned = factoryIconLibrary.map(({icon}) => ({ ...details, icon, id: 'factory-app-' + owner.crypto.randomUUID() }))
  try {
    owner.localStorage.setItem('odyssey.app-factory.catalog.v1.full', JSON.stringify(assigned))
    setFactoryProfile('full', owner)
    expect(defaultFactoryIcon()).toBe('')
    showFactoryPublish(ui.doc.body, details, ui.submit, ui.generate)
    expect(ui.button('[data-source=generate]').getAttribute('aria-pressed')).toBe('true')
    ui.button('[data-source=library]').click()
    expect(ui.doc.querySelectorAll('.af-publish-library button')).toHaveLength(0)
    expect(ui.doc.querySelector('.af-publish-library')?.textContent).toContain('AI 生成')
    ui.button('[type=submit]').click()
    expect(ui.submit).not.toHaveBeenCalled()
    ui.button('[data-action=generate]').click()
    await vi.waitFor(() => expect(ui.button('[type=submit]').disabled).toBe(false))
    ui.button('[type=submit]').click()
    const icon = 'data:image/svg+xml,' + encodeURIComponent(iconSvg)
    await vi.waitFor(() => expect(ui.submit).toHaveBeenCalledWith({ ...details, icon }))
    const app = { ...assigned[0]!, icon }
    writeFactoryApp(app)
    const save = vi.fn(async () => {})
    showFactoryManagement(ui.doc.body, app, { listed: true, releaseNumber: 1 }, save, ui.generate)
    expect(ui.button('.af-publish-avatar i').style.maskImage).toContain(icon)
    ui.button('[type=submit]').click()
    await vi.waitFor(() => expect(save).toHaveBeenCalledWith({ ...details, icon }, true))
  } finally { setFactoryProfile(null, owner); await ui.win.happyDOM.abort() }
})
