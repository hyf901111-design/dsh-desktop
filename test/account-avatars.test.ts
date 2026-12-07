import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { afterEach, expect, it, vi } from 'vitest'
import { AccountAvatars, isAccountAvatarAction } from '../src/main/account-avatars'
import { MessagingCloud, MessagingCloudError } from '../src/main/messaging/cloud'

const { decode } = vi.hoisted(() => ({ decode: vi.fn() }))
vi.mock('electron', () => ({ nativeImage: { createFromBuffer: decode } }))

function chunk(type: string, body = Buffer.alloc(0)) {
  const name = Buffer.from(type, 'ascii')
  const header = Buffer.alloc(4)
  header.writeUInt32BE(body.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([name, body])))
  return Buffer.concat([header, name, body, crc])
}

function png(color: number, width = 256) {
  const metadata = Buffer.alloc(13)
  metadata.writeUInt32BE(width)
  metadata.writeUInt32BE(256, 4)
  metadata[8] = 8
  metadata[9] = 0
  const row = Buffer.alloc(width + 1, color)
  row[0] = 0
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', metadata),
    chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: 256 }, () => row)))),
    chunk('IEND')
  ])
}

function image(bytes: Buffer) {
  return { getSize: () => ({ width: 256, height: 256 }), isEmpty: () => false, toPNG: () => bytes }
}

const temporary: string[] = []
afterEach(() => {
  decode.mockReset()
  for (const directory of temporary.splice(0)) rmSync(directory, { recursive: true, force: true })
})

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'ework-test-avatar-'))
  temporary.push(root)
  const directory = join(root, 'accounts', 'avatars')
  const identity: { accountId: string | undefined; generation: number } = { accountId: 'account-a', generation: 1 }
  const avatars = new AccountAvatars(directory, identity)
  return { directory, identity, avatars }
}

const dataUrl = (bytes: Buffer) => 'data:image/png;base64,' + bytes.toString('base64')
const sessionChanged = { error: { code: 'SESSION_CHANGED' } }
const invalidAvatar = { error: { code: 'INVALID_AVATAR' } }

it('stores only canonical PNG bytes under a hashed account key and isolates each account', async () => {
  const { avatars, directory, identity } = fixture()
  const source = png(80)
  const normalized = png(90)
  const next = png(170)
  decode.mockReturnValueOnce(image(normalized)).mockReturnValueOnce(image(next))
  expect(await avatars.invoke('avatar', { accountId: 'account-a' })).toEqual({ avatar: null })
  expect(await avatars.invoke('avatar-set', { accountId: 'account-a', png: source })).toEqual({ avatar: dataUrl(normalized) })
  const key = createHash('sha256').update('account-a').digest('hex') + '.png'
  expect(readdirSync(directory)).toEqual([key])
  expect(readFileSync(join(directory, key))).toEqual(normalized)
  const reopened = new AccountAvatars(directory, identity)
  expect(await reopened.invoke('avatar', { accountId: 'account-a' })).toEqual({ avatar: dataUrl(normalized) })
  identity.accountId = 'account-b'
  identity.generation++
  expect(await reopened.invoke('avatar', { accountId: 'account-a' })).toEqual(sessionChanged)
  expect(await reopened.invoke('avatar', { accountId: 'account-b' })).toEqual({ avatar: null })
  expect(await reopened.invoke('avatar-set', { accountId: 'account-b', png: next })).toEqual({ avatar: dataUrl(next) })
  expect(await reopened.invoke('avatar-reset', { accountId: 'account-b' })).toEqual({ avatar: null })
  identity.accountId = 'account-a'
  identity.generation++
  expect(await reopened.invoke('avatar', { accountId: 'account-a' })).toEqual({ avatar: dataUrl(normalized) })
})

it('rejects malformed, wrong-sized and oversized inputs before native decode or updating the saved avatar', async () => {
  const { avatars } = fixture()
  const initial = png(123)
  decode.mockReturnValueOnce(image(initial))
  await avatars.invoke('avatar-set', { accountId: 'account-a', png: initial })
  const mismatch = png(70, 255)
  const oversized = Buffer.concat([initial, Buffer.alloc(512 * 1024)])
  for (const png of ['base64', new Uint8Array(12), mismatch, oversized]) {
    expect(await avatars.invoke('avatar-set', { accountId: 'account-a', png })).toEqual(invalidAvatar)
  }
  expect(decode).toHaveBeenCalledTimes(1)
  decode.mockReturnValueOnce({ ...image(initial), isEmpty: () => true })
  expect(await avatars.invoke('avatar-set', { accountId: 'account-a', png: initial })).toEqual(invalidAvatar)
  expect(await avatars.invoke('avatar', { accountId: 'account-a' })).toEqual({ avatar: dataUrl(initial) })
})

it('rejects stale account generations before rename and preserves concurrent action order', async () => {
  const { avatars, directory, identity } = fixture()
  const bytes = png(120)
  decode.mockImplementationOnce(() => {
    identity.generation++
    return image(bytes)
  }).mockReturnValue(image(bytes))
  expect(await avatars.invoke('avatar-set', { accountId: 'account-a', png: bytes })).toEqual(sessionChanged)
  expect(existsSync(directory)).toBe(false)
  expect(await avatars.invoke('avatar', { accountId: 'account-a' })).toEqual({ avatar: null })
  const write = avatars.invoke('avatar-set', { accountId: 'account-a', png: bytes })
  const reset = avatars.invoke('avatar-reset', { accountId: 'account-a' })
  expect(await write).toEqual({ avatar: dataUrl(bytes) })
  expect(await reset).toEqual({ avatar: null })
  expect(await avatars.invoke('avatar', { accountId: 'account-a' })).toEqual({ avatar: null })
  identity.accountId = undefined
  expect(await avatars.invoke('avatar-reset', { accountId: 'account-a' })).toEqual(sessionChanged)
})

it('returns typed storage failures and limits local dispatch to the avatar actions', async () => {
  const { avatars, directory } = fixture()
  const valid = png(230)
  decode.mockReturnValue(image(valid))
  await avatars.invoke('avatar-set', { accountId: 'account-a', png: valid })
  const target = join(directory, createHash('sha256').update('account-a').digest('hex') + '.png')
  writeFileSync(target, Buffer.from('invalid PNG'))
  expect(await avatars.invoke('avatar', { accountId: 'account-a' })).toEqual({ avatar: null })
  rmSync(directory, { recursive: true })
  writeFileSync(directory, 'avatar directory blocked')
  expect(await avatars.invoke('avatar-set', { accountId: 'account-a', png: valid })).toEqual({ error: { code: 'AVATAR_STORAGE_ERROR' } })
  expect(['avatar', 'avatar-set', 'avatar-reset'].every(isAccountAvatarAction)).toBe(true)
  expect(isAccountAvatarAction('login')).toBe(false)
})

it('imports the local portrait once, publishes replacements through the cloud and respects a reset from another device', async () => {
  const { directory, identity, avatars } = fixture()
  const initial = png(80)
  const replacement = png(160)
  decode.mockReturnValueOnce(image(initial)).mockReturnValueOnce(image(replacement))
  const input = { accountId: 'account-a' }
  await avatars.invoke('avatar-set', { ...input, png: initial })
  let remote: Buffer | null | undefined
  const transport = vi.fn(async (_path, init) => {
    if (init.method === 'PUT') {
      if (new Headers(init.headers).get('if-none-match') === '*' && remote !== undefined)
        return Response.json({ error: { code: 'AVATAR_ALREADY_CONFIGURED' } }, { status: 412 })
      remote = Buffer.from(init.body)
    } else if (init.method === 'DELETE') remote = null
    else {
      if (remote === undefined) return Response.json({ error: { code: 'AVATAR_NOT_FOUND' } }, { status: 404 })
      if (remote) return new Response(new Uint8Array(remote), { headers: {
        'content-type': 'image/png', etag: '"' + createHash('sha256').update(remote).digest('hex') + '"'
      } })
    }
    return new Response(null, { status: 204 })
  })
  const cloud = new MessagingCloud(transport)
  const synced = new AccountAvatars(directory, identity, cloud)
  expect(await synced.invoke('avatar', input)).toEqual({ avatar: dataUrl(initial) })
  expect(remote).toEqual(initial)
  expect(transport.mock.calls[1]?.[1].headers['if-none-match']).toBe('*')
  expect(await synced.invoke('avatar-set', { ...input, png: replacement })).toEqual({ avatar: dataUrl(replacement) })
  expect(remote).toEqual(replacement)
  const other = fixture()
  const secondDevice = new AccountAvatars(other.directory, other.identity, cloud)
  expect(await secondDevice.invoke('avatar', input)).toEqual({ avatar: dataUrl(replacement) })
  expect(await secondDevice.invoke('avatar-reset', input)).toEqual({ avatar: null })
  expect(await synced.invoke('avatar', input)).toEqual({ avatar: null })
  expect(remote).toBeNull()
  decode.mockReturnValueOnce(image(initial))
  transport.mockRejectedValueOnce(new MessagingCloudError(503, 'MESSAGING_SERVICE_UNAVAILABLE'))
  expect(await synced.invoke('avatar-set', { ...input, png: initial })).toEqual({ error: { code: 'AVATAR_SYNC_ERROR' } })
  expect(remote).toBeNull()
})
