import { createHash, randomUUID } from 'node:crypto'
import { renameSync, rmSync } from 'node:fs'
import { mkdir, open, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { nativeImage } from 'electron'
import type { AccountService } from './account-service'

export type AccountAvatarAction = 'avatar' | 'avatar-set' | 'avatar-reset'
type AvatarError = 'SESSION_CHANGED' | 'INVALID_AVATAR' | 'AVATAR_STORAGE_ERROR'
type AvatarResult = { avatar: string | null } | { error: { code: AvatarError } }

const avatarSize = 256
const maxAvatarBytes = 512 * 1024
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const imageChunk = Buffer.from('IHDR')

export function isAccountAvatarAction(action: unknown): action is AccountAvatarAction {
  return action === 'avatar' || action === 'avatar-set' || action === 'avatar-reset'
}

function avatarHeader(bytes: Buffer) {
  return bytes.length >= 33 && bytes.length <= maxAvatarBytes &&
    bytes.subarray(0, 8).equals(pngSignature) && bytes.readUInt32BE(8) === 13 &&
    bytes.subarray(12, 16).equals(imageChunk) && bytes.readUInt32BE(16) === avatarSize &&
    bytes.readUInt32BE(20) === avatarSize
}

function normalAvatar(value: unknown) {
  if (!(value instanceof Uint8Array) || value.byteLength > maxAvatarBytes) return null
  const bytes = Buffer.from(value)
  if (!avatarHeader(bytes)) return null
  try {
    const image = nativeImage.createFromBuffer(bytes)
    const { width, height } = image.getSize()
    if (image.isEmpty() || width !== avatarSize || height !== avatarSize) return null
    const png = image.toPNG({ scaleFactor: 1 })
    return avatarHeader(png) ? png : null
  } catch {
    return null
  }
}

const error = (code: AvatarError): AvatarResult => ({ error: { code } })
const portrait = (bytes: Buffer | null): AvatarResult => ({
  avatar: bytes ? 'data:image/png;base64,' + bytes.toString('base64') : null
})

async function readAvatar(file: string) {
  try {
    const handle = await open(file, 'r')
    try {
      const info = await handle.stat()
      if (!info.isFile() || info.size < 33 || info.size > maxAvatarBytes) return null
      const bytes = await handle.readFile()
      return avatarHeader(bytes) ? bytes : null
    } finally {
      await handle.close()
    }
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw cause
  }
}

export class AccountAvatars {
  private readonly pending = new Map<string, Promise<AvatarResult>>()

  constructor(
    private readonly directory: string,
    private readonly account: Pick<AccountService, 'accountId' | 'generation'>
  ) {}

  invoke(action: AccountAvatarAction, input: unknown): Promise<AvatarResult> {
    const accountId = input && typeof input === 'object' && 'accountId' in input ? input.accountId : undefined
    if (typeof accountId !== 'string' || !accountId || accountId !== this.account.accountId)
      return Promise.resolve(error('SESSION_CHANGED'))
    const generation = this.account.generation
    const current = () => accountId === this.account.accountId && generation === this.account.generation
    const pending = this.pending.get(accountId) ?? Promise.resolve()
    const operation = pending.then(async () => {
      if (!current()) return error('SESSION_CHANGED')
      const key = createHash('sha256').update(accountId).digest('hex')
      const target = join(this.directory, key + '.png')
      if (action === 'avatar') {
        const bytes = await readAvatar(target)
        return current() ? portrait(bytes) : error('SESSION_CHANGED')
      }
      if (action === 'avatar-reset') {
        rmSync(target, { force: true })
        return portrait(null)
      }
      const png = normalAvatar(input && typeof input === 'object' && 'png' in input ? input.png : undefined)
      if (!png) return error('INVALID_AVATAR')
      return this.save(target, png, current)
    }).catch(() => current() ? error('AVATAR_STORAGE_ERROR') : error('SESSION_CHANGED'))
    this.pending.set(accountId, operation)
    void operation.finally(() => {
      if (this.pending.get(accountId) === operation) this.pending.delete(accountId)
    })
    return operation
  }

  private async save(target: string, png: Buffer, current: () => boolean) {
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    const stage = join(this.directory, randomUUID() + '.tmp')
    try {
      await writeFile(stage, png, { flag: 'wx', mode: 0o600, flush: true })
      if (!current()) return error('SESSION_CHANGED')
      // Avoid yielding between the identity check and the atomic replacement.
      renameSync(stage, target)
    } finally {
      await rm(stage, { force: true }).catch(() => {})
    }
    return current() ? portrait(png) : error('SESSION_CHANGED')
  }
}
