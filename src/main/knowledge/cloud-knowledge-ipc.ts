import { dialog, ipcMain, type BrowserWindow } from 'electron'
import { randomUUID } from 'node:crypto'
import { rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  cloudKnowledgeFileLimit, cloudKnowledgePageSize, cloudKnowledgeQueryLimit, cloudKnowledgeTextLimit,
  validCloudKnowledgeName, type CloudKnowledgeDocument, type CloudKnowledgePage, type CloudKnowledgePreview,
  type CloudKnowledgeUpload
} from '../../shared/cloud-knowledge'
import type { AccountService } from '../account-service'
import { registerTrustedMainWindowHandler } from '../ipc-trust'
import { attachmentName, limitedResponse, readAttachment } from '../messaging/attachments'
import type { MessagingCloudRoute } from '../messaging/cloud'
import type { KnowledgeFilePreview } from './file-preview'
import type { KnowledgeContent } from './content'
import { theaterFile } from './theater-file'
import { renderPowerPointPdf } from '../presentation/archive-renderer'

export const validCloudKnowledgeId = (id: unknown): id is string => typeof id === 'string' &&
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id)
const validFolder = (folder: unknown): folder is string => folder === '' || validCloudKnowledgeName(folder)
const validNumber = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

function validDocument(value: unknown): value is CloudKnowledgeDocument {
  const item = value as Partial<CloudKnowledgeDocument> | null
  return validCloudKnowledgeId(item?.id) && validCloudKnowledgeName(item.name) && validFolder(item.folder) &&
    validNumber(item.size) && item.size > 0 && item.size <= cloudKnowledgeFileLimit &&
    validNumber(item.updatedAt) && item.updatedAt <= 8.64e15 && typeof item.indexed === 'boolean'
}

export function readCloudKnowledgePage(value: unknown, offset: number): CloudKnowledgePage {
  const page = value as CloudKnowledgePage | null
  if (!page || !Array.isArray(page.items) || page.items.length > cloudKnowledgePageSize || !page.items.every(validDocument) ||
      (page.nextOffset !== null && page.nextOffset !== offset + cloudKnowledgePageSize)) throw Error('云端文件列表无效。')
  return page
}

export function readCloudKnowledgePreview(value: unknown, id: string): CloudKnowledgePreview {
  const result = value as CloudKnowledgePreview | null
  if (!result || !validDocument(result.document) || result.document.id !== id ||
      typeof result.text !== 'string' || result.text.length > cloudKnowledgeTextLimit || typeof result.truncated !== 'boolean') {
    throw Error('云端知识库返回了无效的文件。')
  }
  return result
}

function cloudError(error: unknown) {
  return error instanceof Error ? error.message : '云端知识库暂时无法完成请求。'
}

async function saveFile(path: string, bytes: Buffer, check: () => void) {
  const temporary = join(dirname(path), `.ework-cloud-${randomUUID()}.tmp`)
  try {
    await writeFile(temporary, bytes, { flag: 'wx', mode: 0o600 })
    check()
    await rename(temporary, path)
  } finally {
    await rm(temporary, { force: true }).catch(() => {})
  }
}

export function installCloudKnowledgeIpc({ account, window, content, filePreview }: {
  account: Pick<AccountService, 'accountId' | 'authenticated' | 'generation' | 'subscribeSessionChanged' | 'messagingRequest'>
  window(): BrowserWindow | undefined
  content: KnowledgeContent
  filePreview: Pick<KnowledgeFilePreview, 'openCloud' | 'invalidateCloud'>
}) {
  const previews = new Map<string, Set<AbortController>>()
  async function invalidate(id: string) {
    for (const controller of previews.get(id) ?? []) controller.abort()
    await filePreview.invalidateCloud(id)
  }
  registerTrustedMainWindowHandler(ipcMain, 'knowledge:cloud-request', window, async (_event, input: unknown) => {
    const owner = account.accountId
    if (!account.authenticated || !owner) throw Error('请登录 EWork 后使用云端知识库。')
    const generation = account.generation
    const controller = new AbortController()
    const off = account.subscribeSessionChanged(() => {
      if (account.accountId !== owner || account.generation !== generation || !account.authenticated) controller.abort()
    })
    const check = () => {
      if (account.generation !== generation || account.accountId !== owner || !account.authenticated) {
        throw Error('EWork 账号已切换，请重试。')
      }
      if (controller.signal.aborted) throw Error('文件已变化，请重新打开。')
    }
    const request = async (route: MessagingCloudRoute, init: RequestInit = {}): Promise<Response> => {
      check()
      let response: Response
      try { response = await account.messagingRequest(route, init, controller.signal) }
      catch {
        check()
        throw Error('无法连接云端知识库，请检查网络连接后重试。')
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => {})
        const detail = response.status === 401 ? '登录已过期，请重新登录 EWork。'
          : response.status === 404 ? '云端文件或服务当前不可用。'
          : response.status === 413 ? `单个文件最大支持 ${cloudKnowledgeFileLimit / (1024 * 1024)} MB。`
          : response.status === 429 ? '操作过于频繁，请稍后重试。' : '云端知识库暂时无法完成请求，请重试。'
        throw Error(detail)
      }
      return response
    }
    const json = async <T,>(route: MessagingCloudRoute, init?: RequestInit): Promise<T> => {
      const response = await request(route, init)
      const data = await limitedResponse(response, 2 * 1024 * 1024)
      check()
      try { return JSON.parse(data.toString('utf8')) as T }
      catch { throw Error('云端知识库返回了无效的数据。') }
    }
    const preview = async (id: string) => readCloudKnowledgePreview(await json(`/cloud-knowledge/${id}`), id)
    try {
      const command = input as { action?: unknown; query?: unknown; offset?: unknown; id?: unknown; name?: unknown; folder?: unknown; sessionId?: unknown } | null
      if (command?.action === 'list') {
        const { query, offset } = command
        if (typeof query !== 'string' || query.length > cloudKnowledgeQueryLimit || !validNumber(offset) || offset > 9_999_999) {
          throw Error('云端知识库的搜索条件无效。')
        }
        return readCloudKnowledgePage(await json(`/cloud-knowledge?q=${encodeURIComponent(query.trim())}&offset=${offset}`), offset)
      }
      const parent = window()
      if (!parent) throw Error('客户端窗口不可用。')
      if (command?.action === 'upload') {
        const result: CloudKnowledgeUpload = { added: 0, failed: [] }
        const selected = await dialog.showOpenDialog(parent, { title: '上传到云端知识库', properties: ['openFile', 'multiSelections'] })
        check()
        if (selected.canceled) return result
        for (const path of selected.filePaths) {
          check()
          try {
            const { bytes, attachment: { name, size, mime } } = await readAttachment(path)
            check()
            // The same bytes are used for both indexing and upload.
            const indexed = await content.read({ name, size }, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), controller.signal)
              .catch(() => undefined)
            check()
            const form = new FormData()
            form.append('file', new Blob([Uint8Array.from(bytes)], { type: mime }), name)
            if (indexed?.text) {
              form.append('text', indexed.text.slice(0, cloudKnowledgeTextLimit))
              form.append('truncated', indexed.truncated || indexed.text.length > cloudKnowledgeTextLimit ? '1' : '0')
            }
            const uploaded = await json<{ document: unknown }>('/cloud-knowledge', { method: 'POST', body: form })
            if (!validDocument(uploaded?.document)) throw Error('云端知识库未返回上传结果。')
            result.added++
          } catch (error) {
            check()
            result.failed.push({ name: attachmentName(path), message: cloudError(error) })
          }
        }
        return result
      }
      if (!validCloudKnowledgeId(command?.id)) throw Error('云端文件标识无效。')
      const { id } = command
      const route = `/cloud-knowledge/${id}` as const
      const original = async (size: number) => {
        const file = await request(`/cloud-knowledge/${id}/file`)
        const bytes = await limitedResponse(file, size)
        check()
        if (bytes.length !== size) throw Error('云端文件下载不完整，请重试。')
        return bytes
      }
      switch (command.action) {
        case 'preview': return await preview(id)
        case 'theater-file':
        case 'file-preview-status':
        case 'file-preview': {
          const session = command.sessionId
          if (command.action === 'file-preview' && (typeof session !== 'string' || session.length > 256 || /[\u0000-\u001f]/u.test(session))) {
            throw Error('文件预览会话无效。')
          }
          const pending = previews.get(id) ?? new Set<AbortController>()
          previews.set(id, pending)
          pending.add(controller)
          try {
            const { document: row, text, truncated } = await preview(id)
            const document = {
              id: 'cloud:' + id, name: row.name, updatedAt: row.updatedAt, size: row.size,
              source: 'upload' as const, saved: false, starred: false
            }
            if (command.action === 'theater-file') {
              const result = await theaterFile(document, await original(row.size), content, renderPowerPointPdf, check)
              check()
              return result
            }
            if (command.action === 'file-preview-status' || typeof session !== 'string') return document
            const data = await original(row.size)
            const source = await filePreview.openCloud(session, document, data, check)
            check()
            if (source.kind !== 'binary' || !text) return source
            return { document, kind: 'text', text: truncated ? text + '\n\n仅显示文件的部分正文。' : text }
          } finally {
            pending.delete(controller)
            if (!pending.size) previews.delete(id)
          }
        }
        case 'download': {
          const { document } = await preview(id)
          const target = await dialog.showSaveDialog(parent, { title: '下载云端文件', defaultPath: attachmentName(document.name) })
          check()
          if (target.canceled || !target.filePath) return
          const bytes = await original(document.size)
          await saveFile(target.filePath, bytes, check)
          return
        }
        case 'edit': {
          if (!validCloudKnowledgeName(command.name) || !validFolder(command.folder)) throw Error('文件名或文件夹名称无效。')
          const updated = await json<{ document: unknown }>(route, {
            method: 'PATCH', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: command.name.trim(), folder: command.folder.trim() })
          })
          if (!validDocument(updated?.document) || updated.document.id !== id) throw Error('云端知识库未返回保存结果。')
          await invalidate(id)
          return
        }
        case 'remove': {
          const removed = await json<{ ok?: boolean }>(route, { method: 'DELETE' })
          if (!removed?.ok) throw Error('云端知识库未返回删除结果。')
          await invalidate(id)
          return
        }
        default: throw Error('无效的云端知识库操作。')
      }
    } finally { off() }
  })
}
