import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { mkdir, open } from 'node:fs/promises'
import { join } from 'node:path'
import type { BrowserWindow, IpcMain } from 'electron'
import { registerTrustedMainWindowHandler } from './ipc-trust'
import { atomicWrite } from './integrations/store'
import { maximumFactoryAssetBytes } from '../shared/app-factory-assets'

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu
const mimeType = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/iu

/** Port-independent storage for prototypes, immutable published versions and their original attachments. */
export function registerAppFactoryAssets(ipc: IpcMain, getWindow: () => BrowserWindow | undefined,
  userDataPath: string, getOwner: () => string | null | undefined) {
  function checked(owner: unknown, id: unknown) {
    if (typeof owner !== 'string' || !owner || owner !== getOwner()) throw Error('附件所属账户已变化。')
    if (typeof id !== 'string' || !uuid.test(id)) throw Error('附件标识无效。')
    const dir = join(userDataPath, 'app-factory', 'assets', createHash('sha256').update(owner).digest('hex'))
    return { dir, path: join(dir, id.toLowerCase() + '.blob') }
  }
  registerTrustedMainWindowHandler(ipc, 'app-factory:asset-write', getWindow, async (_event, owner: unknown, id: unknown, mime: unknown, data: unknown) => {
    const { dir, path } = checked(owner, id)
    if (!(data instanceof Uint8Array) || data.byteLength > maximumFactoryAssetBytes ||
        typeof mime !== 'string' || mime.length > 127 || (mime && !mimeType.test(mime))) throw Error('附件格式或大小无效。')
    await mkdir(dir, { recursive: true, mode: 0o700 })
    // A single atomic file keeps the content type and bytes aligned across a crash or retry.
    await atomicWrite(path, Buffer.concat([Buffer.from(mime + '\n', 'ascii'), data]))
    checked(owner, id)
  })
  registerTrustedMainWindowHandler(ipc, 'app-factory:asset-read', getWindow, async (_event, owner: unknown, id: unknown) => {
    const { path } = checked(owner, id)
    const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0)).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return undefined
      throw error
    })
    if (!file) return
    try {
      const stat = await file.stat()
      if (!stat.isFile() || stat.size > maximumFactoryAssetBytes + 128) throw Error('附件存储损坏。')
      const value = await file.readFile()
      const end = value.indexOf(10)
      const mime = end < 0 ? '' : value.toString('ascii', 0, end)
      if (end < 0 || end > 127 || (mime && !mimeType.test(mime))) throw Error('附件存储损坏。')
      checked(owner, id)
      return { mime, bytes: value.subarray(end + 1) }
    } finally { await file.close() }
  })
}
