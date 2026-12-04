import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MessagingDraft, MessagingMessage, MessagingSnapshot, MessagingThread } from '../src/shared/messaging'
import { packageAttachment, canOpen, canPreview } from '../src/main/messaging/attachments'
import { MessagingCloud, type MessagingTransport } from '../src/main/messaging/cloud'
import { MessagingService } from '../src/main/messaging/service'
import { MessagingStore, type StoredAttachment } from '../src/main/messaging/store'
import { screenshotCrop } from '../src/main/messaging/capture-geometry'

function account() {
  const listeners = new Set<() => void>()
  return {
    accountId: 'account-a',
    generation: 0,
    authenticated: true,
    switchTo(id: string) {
      this.accountId = id
      this.generation++
      for (const callback of listeners) callback()
    },
    subscribeSessionChanged(callback: () => void) {
      listeners.add(callback)
      return () => { listeners.delete(callback) }
    }
  }
}

const directory = (self: string) => ({
  self: { id: self, name: self },
  organization: { id: 'org', name: '组织' },
  contacts: [{ id: 'contact-b', name: '同事乙' }, { id: 'contact-c', name: '同事丙' }],
  rooms: []
})
const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 12, 20)
const cleanups: Array<() => void> = []
afterEach(() => {
  for (const dispose of cleanups.splice(0).reverse()) dispose()
})

function makeRoot() {
  const root = mkdtempSync(join(tmpdir(), 'ework-test-messaging-'))
  cleanups.push(() => rmSync(root, { recursive: true, force: true }))
  return root
}

function setup(
  root: string,
  identity: ReturnType<typeof account>,
  fetch: MessagingTransport,
  capture = async (): Promise<StoredAttachment | null> => null
) {
  const service = new MessagingService({
    root,
    account: identity,
    cloud: new MessagingCloud(fetch),
    changed() {},
    foreground: () => true,
    chooseFiles: async () => [],
    saveFile: async () => false,
    openFile: async () => {},
    capture
  })
  cleanups.push(() => service.stop())
  return service
}

function jsonRequest(init: RequestInit) {
  return JSON.parse(String(init.body))
}

describe('desktop messaging', () => {
  it('persists received files and message before ACK and avoids downloading them again if ACK failed', async () => {
    const root = makeRoot()
    const file = packageAttachment('图.png', png)
    const identity = account()
    const payload = {
      id: 'mail-a', senderId: 'contact-b', senderName: '同事乙', recipientId: identity.accountId,
      text: '附件', mentions: [], attachments: [file.attachment], createdAt: 123
    }
    let ackCount = 0
    let downloadCount = 0
    const service = setup(root, identity, async (route, init) => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: ackCount < 2 ? [payload] : [] })
      if (route === '/ack') {
        const persisted = new MessagingStore(root, identity.accountId)
        try {
          expect(jsonRequest(init)).toEqual({ ids: [payload.id] })
          expect(persisted.message(payload.id)?.status).toBe('sent')
          expect(persisted.attachment(file.attachment.id)?.bytes).toEqual(png)
        } finally {
          persisted.close()
        }
        if (++ackCount === 1) throw Error('ACK connection interruption')
        return Response.json({ ok: true })
      }
      if (route === '/attachments/' + file.attachment.id) {
        downloadCount++
        return new Response(png)
      }
      throw Error('Unexpected route ' + route)
    })

    expect(await service.request({ action: 'refresh' })).toMatchObject({ status: 'offline', unread: 1 })
    expect(await service.request({ action: 'refresh' })).toMatchObject({ status: 'online', unread: 1 })
    expect(ackCount).toBe(2)
    expect(downloadCount).toBe(1)
    expect(await service.request({ action: 'mark-read', conversationId: 'direct:contact-b' })).toMatchObject({ unread: 0 })
    expect(await service.request({ action: 'preview-attachment', attachmentId: file.attachment.id })).toEqual({
      attachment: file.attachment, bytes: png
    })
    await service.request({ action: 'remove-message', messageId: payload.id })
    const thread = await service.request({ action: 'thread', conversationId: 'direct:contact-b' }) as MessagingThread
    expect(thread.messages).toEqual([])
    await expect(service.request({ action: 'preview-attachment', attachmentId: file.attachment.id })).rejects.toThrow()
  })

  it('durably restores the outbox, reuses the send ID and skips confirmed uploads after a lost response', async () => {
    const identity = account()
    const root = makeRoot()
    const submitted: unknown[] = []
    const uploads = vi.fn()
    const fetch: MessagingTransport = async (route, init) => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: [] })
      if (route === '/messages') {
        const body = jsonRequest(init)
        submitted.push(body)
        if (submitted.length === 1) throw Error('Response lost after server commit')
        return Response.json({ message: { ...body, senderId: identity.accountId, senderName: '本人', createdAt: 123 } })
      }
      if (route.startsWith('/attachments/')) {
        const url = new URL('https://example.test' + route)
        const attachment = {
          id: url.pathname.split('/').at(-1), name: url.searchParams.get('name'),
          mime: new Headers(init.headers).get('content-type'), size: (init.body as Uint8Array).byteLength
        }
        uploads()
        return Response.json({ attachment })
      }
      throw Error('Unexpected route ' + route)
    }
    const service = setup(root, identity, fetch)
    await service.request({ action: 'refresh' })
    const conversationId = 'direct:contact-b'
    await service.request({ action: 'create-direct', userId: 'contact-b' })
    await service.request({ action: 'save-draft', conversationId, text: '你好' })
    await service.request({ action: 'attach-data', conversationId, files: [{ name: '图.png', bytes: png }] })
    const queued = await service.request({ action: 'send', conversationId, text: '你好' }) as MessagingMessage
    expect(queued.status).toBe('queued')
    await service.request({ action: 'refresh' })
    service.stop()

    const restarted = setup(root, identity, fetch)
    const thread = await restarted.request({ action: 'thread', conversationId }) as MessagingThread
    expect(thread.messages).toMatchObject([{ id: queued.id, status: 'queued' }])
    expect(thread.draft).toMatchObject({ text: '', attachments: [] })
    await restarted.request({ action: 'retry', messageId: queued.id })
    await restarted.request({ action: 'refresh' })
    const sent = await restarted.request({ action: 'thread', conversationId }) as MessagingThread
    expect(sent.messages).toMatchObject([{ id: queued.id, status: 'sent', createdAt: 123 }])
    expect(uploads).toHaveBeenCalledTimes(1)
    expect(submitted).toHaveLength(2)
    expect(submitted[1]).toEqual(submitted[0])
  })

  it('attaches screenshot results to the original draft and never crosses an account boundary', async () => {
    const identity = account()
    const root = makeRoot()
    let complete!: (file: StoredAttachment) => void
    const service = setup(root, identity, async route => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: [] })
      throw Error('Unexpected route ' + route)
    }, () => new Promise(resolve => { complete = resolve }))
    await service.request({ action: 'refresh' })
    await service.request({ action: 'create-direct', userId: 'contact-b' })
    await service.request({ action: 'create-direct', userId: 'contact-c' })
    const first = 'direct:contact-b'
    const second = 'direct:contact-c'
    const capturing = service.request({ action: 'capture-screenshot', conversationId: first })
    await service.request({ action: 'save-draft', conversationId: second, text: '另一封草稿' })
    const file = packageAttachment('截图.png', png)
    complete(file)
    expect(await capturing).toMatchObject({ conversationId: first, attachments: [file.attachment] })
    expect((await service.request({ action: 'thread', conversationId: second }) as MessagingThread).draft)
      .toMatchObject({ conversationId: second, text: '另一封草稿', attachments: [] })

    const pending = service.request({ action: 'capture-screenshot', conversationId: first })
    identity.switchTo('account-d')
    complete(packageAttachment('晚返回.png', png))
    await expect(pending).rejects.toThrow('账号已切换')
    const snapshot = await service.request({ action: 'snapshot' }) as MessagingSnapshot
    expect(snapshot).toMatchObject({ accountId: 'account-d', conversations: [], directory: null })
    await expect(service.request({ action: 'preview-attachment', attachmentId: file.attachment.id })).rejects.toThrow()
    identity.switchTo('account-a')
    expect((await service.request({ action: 'thread', conversationId: first }) as { draft: MessagingDraft }).draft.attachments)
      .toEqual([file.attachment])
  })

  it('preserves the draft image when a replacement cannot be written and replaces it atomically when valid', async () => {
    const identity = account()
    const service = setup(makeRoot(), identity, async route => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: [] })
      throw Error('Unexpected route ' + route)
    })
    const draft = await service.request({ action: 'attach-data', files: [{ name: '截图.png', bytes: png }] }) as MessagingDraft
    const original = draft.attachments[0]!
    const action = { action: 'replace-draft-attachment', attachmentId: original.id, name: '已标注.png' }
    await expect(service.request({ ...action, bytes: new Uint8Array() })).rejects.toThrow()
    expect((await service.request({ action: 'thread' }) as MessagingThread).draft.attachments).toEqual([original])
    const edited = await service.request({ ...action, bytes: png }) as MessagingDraft
    expect(edited.attachments).toMatchObject([{ name: '已标注.png' }])
    expect(edited.attachments[0]?.id).not.toBe(original.id)
    await expect(service.request({ action: 'preview-attachment', attachmentId: original.id })).rejects.toThrow()
  })
})

describe('messaging media', () => {
  it('maps CSS selection bounds to native screenshot pixels and guards out-of-display input', () => {
    expect(screenshotCrop({ x: 15, y: 20, width: 40, height: 80, viewportWidth: 1440, viewportHeight: 900 },
      { width: 2880, height: 1800 })).toEqual({ x: 30, y: 40, width: 80, height: 160 })
    expect(screenshotCrop({ x: 995.7, y: 495.1, width: 4.3, height: 4.9, viewportWidth: 1000, viewportHeight: 500 },
      { width: 1500, height: 750 })).toEqual({ x: 1493, y: 742, width: 7, height: 8 })
    expect(() => screenshotCrop({ x: 100, y: 5, width: 20, height: 20, viewportWidth: 100, viewportHeight: 100 },
      { width: 200, height: 200 })).toThrow()
  })

  it('previews only recognized media bytes and never opens an executable filename', () => {
    const safe = packageAttachment('图片.png', png)
    expect(canPreview(safe)).toBe(true)
    expect(canOpen(safe)).toBe(true)
    expect(canOpen({ ...safe, attachment: { ...safe.attachment, name: '恶意图.command' } })).toBe(false)
    const script = new TextEncoder().encode('<svg onload="alert(1)"></svg>')
    expect(canPreview({ ...safe, bytes: script })).toBe(false)
    expect(canPreview(packageAttachment('图片.svg', script))).toBe(false)
  })
})
