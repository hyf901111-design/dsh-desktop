import { constants } from 'node:fs'
import { lstat, open, opendir, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'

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
