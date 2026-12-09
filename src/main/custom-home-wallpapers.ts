import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { registerTrustedMainWindowHandler, type TrustedWindow, type TrustedWindowEvent } from './ipc-trust'
import {
  customWallpaperImageLimit, customWallpaperThumbnailLimit, customWallpaperJpegPrefix,
  customWallpaperNameLimit, customWallpaperPromptLimit, currentAsciiLayout, isCustomWallpaperEffect, isCustomWallpaperId,
  type CustomWallpaper, type CustomWallpaperDraft, type CustomWallpaperGeneration, type CustomWallpaperId
} from '../shared/custom-home-wallpaper'

const jpeg = (data: Buffer) => data.length >= 4 && data[0] === 255 && data[1] === 216 &&
  data[data.length - 2] === 255 && data[data.length - 1] === 217

function decodeJpeg(value: unknown, limit: number): Buffer | undefined {
  if (typeof value !== 'string' || !value.startsWith(customWallpaperJpegPrefix) ||
      value.length > customWallpaperJpegPrefix.length + Math.ceil(limit / 3) * 4) return
  const body = value.slice(customWallpaperJpegPrefix.length)
  if (body.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(body)) return
  const bytes = Buffer.from(body, 'base64')
  if (bytes.length <= limit && jpeg(bytes)) return bytes
}

const encodeJpeg = (bytes: Buffer) => customWallpaperJpegPrefix + bytes.toString('base64')

function nameOf(value: unknown): string | undefined {
  if (typeof value !== 'string') return
  const name = value.trim()
  if (name && name.length <= customWallpaperNameLimit && !/[\p{Cc}\p{Cf}]/u.test(name)) return name
}

type Entry = CustomWallpaper & { savedAt: number }
const summary = ({ id, name, effect, thumbnail, asciiLayout }: CustomWallpaper): CustomWallpaper => ({
  id, name, effect, thumbnail,
  ...(effect === 'ascii' && (asciiLayout === 'spaced' || asciiLayout === 'sparse' || asciiLayout === 'contour' ||
    asciiLayout === currentAsciiLayout) && { asciiLayout })
})

export class CustomHomeWallpaperStore {
  private readonly root: string

  constructor(userData: string) { this.root = join(userData, 'home-wallpapers') }

  has(id: unknown): boolean {
    return isCustomWallpaperId(id) && existsSync(join(this.root, id, 'image.jpg')) &&
      existsSync(join(this.root, id, 'wallpaper.json'))
  }

  private async entry(id: CustomWallpaperId): Promise<Entry | null> {
    const path = join(this.root, id, 'wallpaper.json')
    try {
      if ((await stat(path)).size > customWallpaperThumbnailLimit * 2) return null
      const value = JSON.parse(await readFile(path, 'utf8')) as Partial<Entry> | null
      if (value?.id !== id || !nameOf(value.name) || !isCustomWallpaperEffect(value.effect) ||
          !decodeJpeg(value.thumbnail, customWallpaperThumbnailLimit) ||
          !Number.isSafeInteger(value.savedAt) || !this.has(id)) return null
      return value as Entry
    } catch { return null }
  }

  async list(): Promise<CustomWallpaper[]> {
    const ids = (await readdir(this.root, { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return []
      throw error
    })).filter(entry => entry.isDirectory()).map(entry => entry.name).filter(isCustomWallpaperId)
    const entries = await Promise.all(ids.map(id => this.entry(id)))
    return entries.filter(entry => entry !== null).sort((a, b) => b.savedAt - a.savedAt || a.id.localeCompare(b.id)).map(summary)
  }

  async read(id: unknown): Promise<string | null> {
    if (!isCustomWallpaperId(id)) return null
    const path = join(this.root, id, 'image.jpg')
    try {
      if ((await stat(path)).size > customWallpaperImageLimit) return null
      const bytes = await readFile(path)
      return bytes.length <= customWallpaperImageLimit && jpeg(bytes) ? encodeJpeg(bytes) : null
    } catch { return null }
  }

  async save(value: unknown): Promise<CustomWallpaper | null> {
    const draft = value as Partial<CustomWallpaperDraft> | null
    const name = nameOf(draft?.name)
    if (!name || !isCustomWallpaperEffect(draft?.effect)) return null
    const image = decodeJpeg(draft?.image, customWallpaperImageLimit)
    const thumbnail = decodeJpeg(draft?.thumbnail, customWallpaperThumbnailLimit)
    if (!image || !thumbnail) return null
    const id = `custom-${randomUUID()}` as const
    const item = summary({ id, name, effect: draft.effect, thumbnail: encodeJpeg(thumbnail),
      asciiLayout: draft.asciiLayout })
    const entry: Entry = { ...item, savedAt: Date.now() }
    const temp = join(this.root, '.' + id)
    try {
      await mkdir(this.root, { recursive: true, mode: 0o700 })
      await mkdir(temp, { mode: 0o700 })
      await writeFile(join(temp, 'image.jpg'), image, { mode: 0o600, flush: true })
      await writeFile(join(temp, 'wallpaper.json'), JSON.stringify(entry), { mode: 0o600, flush: true })
      await rename(temp, join(this.root, id))
      return item
    } catch {
      await rm(temp, { recursive: true, force: true }).catch(() => {})
      return null
    }
  }

  async remove(id: unknown): Promise<boolean> {
    if (!isCustomWallpaperId(id)) return false
    try {
      await rm(join(this.root, id), { recursive: true, force: true })
      return true
    } catch { return false }
  }
}

type WallpaperIpc = {
  removeHandler(channel: string): void
  handle(channel: string, handler: (event: TrustedWindowEvent, ...args: unknown[]) => unknown): unknown
}

export function registerCustomHomeWallpapers(
  ipc: WallpaperIpc, getWindow: () => TrustedWindow | undefined, store: CustomHomeWallpaperStore,
  generate: (input: CustomWallpaperGeneration, signal: AbortSignal) => Promise<string>
): void {
  const register = (action: string, handler: (...args: unknown[]) => unknown) => {
    const channel = 'desktop-custom-wallpaper:' + action
    ipc.removeHandler(channel)
    registerTrustedMainWindowHandler(ipc, channel, getWindow, (_event, ...args) => handler(...args))
  }
  register('list', () => store.list())
  register('read', id => store.read(id))
  register('save', draft => store.save(draft))
  register('remove', id => store.remove(id))

  let pending: { id: string; controller: AbortController } | undefined
  register('cancel', id => {
    if (pending?.id === id) pending?.controller.abort()
  })
  register('generate', async (id, value) => {
    const input = value as Partial<CustomWallpaperGeneration> | null
    const prompt = typeof input?.prompt === 'string' ? input.prompt.trim() : ''
    const reference = input?.image
    if (!isCustomWallpaperId(id) || !prompt || prompt.length > customWallpaperPromptLimit ||
        (reference !== undefined && !decodeJpeg(reference, customWallpaperImageLimit))) return { error: '壁纸图片或提示词无效。' }
    if (pending && !pending.controller.signal.aborted) return { error: '已有壁纸正在生成，请稍后重试。' }
    const current = { id, controller: new AbortController() }
    pending = current
    try {
      const image = await generate(reference ? { prompt, image: reference } : { prompt }, current.controller.signal)
      current.controller.signal.throwIfAborted()
      return { image }
    } catch (error) {
      return { error: error instanceof Error ? error.message : '壁纸生成失败，请稍后重试。' }
    } finally {
      if (pending === current) pending = undefined
    }
  })
}
