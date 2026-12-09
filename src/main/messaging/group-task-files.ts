import { constants } from 'node:fs'
import { lstat, open, opendir, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'

import { readAttachment } from './attachments'

const folders = { Desktop: /桌面|desktop/iu, Documents: /文稿|文档|documents/iu, Downloads: /下载|downloads/iu }
const textExtensions = new Set(['.txt', '.md', '.csv', '.tsv', '.log', '.json', '.xml', '.yaml', '.yml'])
const readLimit = 64 * 1024

export async function readGroupTaskFiles(task: string, input: unknown, signal: AbortSignal, home = homedir()) {
  const { kind, path } = (input ?? {}) as Record<string, unknown>
  if (kind !== 'list' && kind !== 'read') throw Error('请选择列出目录或读取文本。')
  if (kind === 'list' && path === undefined) {
    const mentioned = Object.entries(folders).filter(([, name]) => name.test(task))
    return { folders: (mentioned.length ? mentioned.map(([name]) => name) : Object.keys(folders)).map(name => '~/' + name) }
  }
  if (typeof path !== 'string' || !path || path.length > 2048 || /[\p{Cc}]/u.test(path))
    throw Error('请指定发送者提供的文件或目录路径。')
  const target = resolve(path.startsWith('~/') ? join(home, path.slice(2)) : path)
  const fromHome = relative(home, target)
  const parts = fromHome.split(sep)
  if ((!isAbsolute(path) && !path.startsWith('~/')) || !fromHome || isAbsolute(fromHome) ||
      parts.some(part => part.startsWith('.')) || /(?:^|[\\/])\.{1,2}(?:[\\/]|$)/u.test(path))
    throw Error('只可访问用户主目录下本轮明确指定的普通文件。')
  const folder = Object.hasOwn(folders, parts[0]!) ? folders[parts[0]! as keyof typeof folders] : undefined
  const named = [path, target, '~/' + parts.join('/')].some(candidate => task.includes(candidate))
  const standard = folder && (folder.test(task) || !Object.values(folders).some(name => name.test(task)))
  const generalList = /(?:有什么|有哪些|列出|查看).{0,10}(?:文件|目录)|(?:what|list|show).{0,25}\bfiles\b/iu.test(task)
  if (!named && !(standard && parts.length === 1 && kind === 'list' && (folder.test(task) || generalList)))
    throw Error('请让发送者在消息里明确给出文件或目录的完整路径。')

  signal.throwIfAborted()
  const canonical = await realpath(target)
  if (canonical !== join(await realpath(home), fromHome)) throw Error('当前授权无法访问链接指向的文件。')
  const stat = await lstat(canonical)
  signal.throwIfAborted()
  if (kind === 'list' && stat.isDirectory()) {
    const directory = await opendir(canonical)
    const items: { name: string; type: 'directory' | 'file' }[] = []
    for await (const entry of directory) {
      signal.throwIfAborted()
      if (entry.name.startsWith('.') || !(entry.isDirectory() || entry.isFile())) continue
      if (items.length === 80) return { items, truncated: true }
      items.push({ name: entry.name, type: entry.isDirectory() ? 'directory' : 'file' })
    }
    return { items, truncated: false }
  }
  if (kind !== 'read' || !stat.isFile() || !textExtensions.has(extname(target).toLowerCase()))
    throw Error('当前只支持列出目录或读取常见文本文件。')
  const file = await open(canonical, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const current = await file.stat()
    if (!current.isFile() || current.ino !== stat.ino || current.dev !== stat.dev) throw Error('文件已变化，请重试。')
    const bytes = Buffer.alloc(readLimit + 1)
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0)
    signal.throwIfAborted()
    return { name: parts.at(-1), text: bytes.subarray(0, Math.min(bytesRead, readLimit)).toString('utf8'), truncated: bytesRead > readLimit }
  } finally { await file.close() }
}

function namesRequestedFile(task: string, name: string) {
  if (!name || name.length > 2048 || /[\p{Cc}]/u.test(name)) return false
  const quoted = [...task.matchAll(/\x60([^\x60\r\n]+)\x60|“([^”\r\n]+)”|「([^」\r\n]+)」|"([^"\r\n]+)"/gu)]
  if (quoted.some(match => match.slice(1).includes(name))) return true
  const escaped = name.replace(/[.*+?^\${}()|[\]\\]/gu, '\\$&')
  return new RegExp(`(?:^|[\\s：:，,（(]|(?:查找|搜索|找到|发送|上传|文件名为|名为|把|将))${escaped}(?=$|[\\s。：:，,）)]|(?:发到|发给|发送|上传|作为))`, 'u').test(task)
}

export async function shareGroupTaskFile(task: string, input: unknown, signal: AbortSignal, home = homedir()) {
  const { path, filename } = (input ?? {}) as Record<string, unknown>
  if ((typeof path === 'string') === (typeof filename === 'string')) throw Error('请使用明确给出的完整路径或完整文件名。')
  signal.throwIfAborted()
  const canonicalHome = await realpath(home)
  let target: string
  if (typeof path === 'string') {
    if (!namesRequestedFile(task, path) || (!path.startsWith('~/') && !isAbsolute(path)) ||
        /(?:^|[\\/])\.{1,2}(?:[\\/]|$)/u.test(path)) throw Error('请使用发送者明确给出的完整路径。')
    const fromHome = relative(home, path.startsWith('~/') ? resolve(home, path.slice(2)) : resolve(path))
    if (!fromHome || isAbsolute(fromHome) || fromHome.split(sep).some(part => part.startsWith('.')))
      throw Error('只能发送当前用户主目录下的普通文件。')
    target = join(canonicalHome, fromHome)
  } else {
    if (typeof filename !== 'string' || basename(filename) !== filename || /[\\/]/u.test(filename) ||
        filename.startsWith('.') || !namesRequestedFile(task, filename)) throw Error('请使用发送者明确给出的完整文件名。')
    const selected = Object.entries(folders).filter(([, pattern]) => pattern.test(task))
    const roots = (selected.length ? selected.map(([name]) => name) : Object.keys(folders)).map(name => join(canonicalHome, name))
    const matches: string[] = []
    let visited = 0
    let incomplete = false
    const scan = async (directory: string, depth: number) => {
      signal.throwIfAborted()
      try {
        if (await realpath(directory) !== directory) return
        for await (const entry of await opendir(directory)) {
          signal.throwIfAborted()
          if (++visited > 3000) { incomplete = true; return }
          if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue
          const path = join(directory, entry.name)
          if (entry.isFile() && entry.name === filename) matches.push(path)
          if (entry.isDirectory() && depth > 0) await scan(path, depth - 1)
          if (matches.length > 1 || incomplete) return
        }
      } catch (error) {
        signal.throwIfAborted()
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') incomplete = true
      }
    }
    for (const root of roots) {
      await scan(root, 3)
      if (matches.length > 1 || incomplete) break
    }
    if (incomplete || matches.length !== 1)
      throw Error(matches.length > 1 ? '找到同名文件，请指定唯一的完整路径。' : '无法在常用目录确认唯一文件，请提供完整路径。')
    target = matches[0]!
  }
  const resolved = await realpath(target).catch(() => undefined)
  if (!resolved || resolved !== target) throw Error('找不到指定文件，或该路径指向链接。')
  signal.throwIfAborted()
  const file = await readAttachment(target, basename(target), true)
  signal.throwIfAborted()
  if (await realpath(target) !== target) throw Error('文件路径已变化，请重试。')
  return file
}
