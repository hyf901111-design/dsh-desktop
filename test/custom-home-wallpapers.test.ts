import { readFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { CustomHomeWallpaperStore, registerCustomHomeWallpapers } from '../src/main/custom-home-wallpapers'
import { generateCustomWallpaperImage } from '../src/main/custom-wallpaper-generation'
import { HomeThemePreferenceStore } from '../src/main/home-theme-preferences'
import type { TrustedWindowEvent } from '../src/main/ipc-trust'

async function jpeg() {
  return 'data:image/jpeg;base64,' +
    (await readFile('src/preload/home-theme-assets/react-bits/crt-warp-dark.jpg')).toString('base64')
}

it('stores custom files natively and restores only a wallpaper that still exists', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'custom-home-wallpapers-'))
  try {
    const store = new CustomHomeWallpaperStore(directory)
    const preferences = new HomeThemePreferenceStore(directory, id => store.has(id))
    const image = await jpeg()
    const input = { effect: 'ascii', name: ' 潮汐 ', image, thumbnail: image }
    expect(await store.list()).toEqual([])
    expect(await store.save({ ...input, image: 'data:text/html;base64,SGVsbG8=' })).toBeNull()
    expect(await store.save({ ...input, effect: 'invalid' })).toBeNull()
    const saved = (await store.save(input))!
    expect(saved).toEqual({ id: expect.stringMatching(/^custom-/), name: '潮汐', effect: 'ascii', thumbnail: image })
    expect(preferences.set(saved.id)).toBe(true)
    const reopened = new CustomHomeWallpaperStore(directory)
    expect(new HomeThemePreferenceStore(directory, id => reopened.has(id)).get()).toBe(saved.id)
    expect(await reopened.list()).toEqual([saved])
    expect(await reopened.read(saved.id)).toBe(image)
    const spaced = await store.save({ ...input, name: '疏朗潮汐', asciiLayout: 'spaced' })
    expect(spaced).toMatchObject({ effect: 'ascii', asciiLayout: 'spaced' })
    const sparse = await store.save({ ...input, name: '留白潮汐', asciiLayout: 'sparse' })
    expect(sparse).toMatchObject({ effect: 'ascii', asciiLayout: 'sparse' })
    const contour = await store.save({ ...input, name: '轮廓潮汐', asciiLayout: 'contour' })
    expect(contour).toMatchObject({ effect: 'ascii', asciiLayout: 'contour' })
    const silhouette = await store.save({ ...input, name: '主体轮廓', asciiLayout: 'silhouette' })
    expect(silhouette).toMatchObject({ effect: 'ascii', asciiLayout: 'silhouette' })
    expect(await reopened.list()).toEqual(expect.arrayContaining([saved, spaced, sparse, contour, silhouette]))
    expect(await reopened.remove(silhouette!.id)).toBe(true)
    expect(await reopened.remove(contour!.id)).toBe(true)
    expect(await reopened.remove(sparse!.id)).toBe(true)
    expect(await reopened.remove(spaced!.id)).toBe(true)
    for (const effect of ['ink', 'neon', 'stardust']) {
      const styled = await store.save({ ...input, effect })
      expect(styled).toMatchObject({ effect })
      expect(await reopened.list()).toContainEqual(styled)
      expect(await reopened.remove(styled!.id)).toBe(true)
    }
    expect(await reopened.remove('../home-theme.json')).toBe(false)
    expect(await reopened.remove(saved.id)).toBe(true)
    expect(new HomeThemePreferenceStore(directory, id => reopened.has(id)).get()).toBe('default')
    expect(await reopened.read(saved.id)).toBeNull()
    expect(await reopened.list()).toEqual([])
  } finally { await rm(directory, { recursive: true, force: true }) }
})

it('sends the original prompt and uploaded reference in one hosted image request', async () => {
  const image = await jpeg()
  const png = (await readFile('src/preload/home-theme-assets/default-dark.png')).toString('base64')
  const result = await generateCustomWallpaperImage({ prompt: '保留轮廓，改成蓝色', image }, async body => {
    const sent = JSON.parse(body.toString('utf8'))
    expect(sent).toMatchObject({ model: 'doubao-seedream-5.5', references: [image], size: '1536x1024' })
    expect(sent.prompt).toContain('保留轮廓，改成蓝色')
    return Response.json({ data: png })
  })
  expect(result).toBe('data:image/png;base64,' + png)
  await expect(generateCustomWallpaperImage({ prompt: 'fixture', image }, async () =>
    Response.json({ error: { code: 'AI_QUOTA_FIVE_HOUR', message: '本 5 小时可用额度不足' } }, { status: 429 })
  )).rejects.toThrow('本 5 小时可用额度不足')
})

it('generates from the prompt alone without attaching an empty reference', async () => {
  const prompt = '在深蓝色星云上方漂浮的山脉'
  const png = (await readFile('src/preload/home-theme-assets/default-dark.png')).toString('base64')
  const result = await generateCustomWallpaperImage({ prompt }, async body => {
    const sent = JSON.parse(body.toString('utf8'))
    expect(sent.prompt).toContain(prompt)
    expect(sent.prompt).not.toContain('根据参考图')
    expect(sent).not.toHaveProperty('references')
    return Response.json({ data: png })
  })
  expect(result).toBe('data:image/png;base64,' + png)
})

it('allows generation only from the main frame and aborts a request when its dialog closes', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'custom-wallpaper-ipc-'))
  try {
    const handlers = new Map<string, (event: TrustedWindowEvent, ...args: unknown[]) => unknown>()
    const webContents = { mainFrame: { processId: 4, routingId: 9 } }
    const frame = { sender: webContents, senderFrame: webContents.mainFrame }
    let started = 0
    const inputs: unknown[] = []
    registerCustomHomeWallpapers(
      { removeHandler: name => { handlers.delete(name) }, handle: (name, handler) => { handlers.set(name, handler) } },
      () => ({ isDestroyed: () => false, webContents }),
      new CustomHomeWallpaperStore(directory),
      async (input, signal) => new Promise((_resolve, reject) => {
        started++
        inputs.push(input)
        signal.addEventListener('abort', () => reject(Error('cancelled')), { once: true })
      })
    )
    const generate = handlers.get('desktop-custom-wallpaper:generate')!
    const cancel = handlers.get('desktop-custom-wallpaper:cancel')!
    const id = 'custom-2717a3f4-7a08-4be6-8b01-93cb9b6c4b3a'
    const image = await jpeg()
    expect(() => generate({ ...frame, senderFrame: { processId: 4, routingId: 10 } }, id, { prompt: 'fixture', image })).toThrow()
    await expect(generate(frame, id, { prompt: '', image })).resolves.toHaveProperty('error')
    await expect(generate(frame, id, { prompt: 'fixture', image: '' })).resolves.toHaveProperty('error')
    expect(started).toBe(0)
    const pending = generate(frame, id, { prompt: 'fixture', image })
    expect(started).toBe(1)
    cancel(frame, id)
    await expect(pending).resolves.toEqual({ error: 'cancelled' })
    const promptOnly = generate(frame, id, { prompt: ' moonlight ' })
    expect(inputs).toEqual([{ prompt: 'fixture', image }, { prompt: 'moonlight' }])
    cancel(frame, id)
    await expect(promptOnly).resolves.toEqual({ error: 'cancelled' })
  } finally { await rm(directory, { recursive: true, force: true }) }
})
