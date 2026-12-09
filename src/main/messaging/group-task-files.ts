import { constants, type Dirent } from 'node:fs'
import { lstat, open, opendir, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'

import { readAttachment } from './attachments'

const folders = {
  Desktop: /桌面|\bdesktop\b/iu,
  Documents: /文稿|文档(?:目录|文件夹|里|中|内)|\bdocuments\b/iu,
  Downloads: /下载(?:目录|文件夹|里|中|内)|\bdownloads\b/iu
}
const textExtensions = new Set(['.txt', '.md', '.csv', '.tsv', '.log', '.json', '.xml', '.yaml', '.yml'])
const fileTypes: Record<string, string[]> = {
  ppt: ['.ppt', '.pptx'], pptx: ['.pptx'], pdf: ['.pdf'],
  doc: ['.doc', '.docx'], docx: ['.docx'], word: ['.doc', '.docx'],
  xls: ['.xls', '.xlsx'], xlsx: ['.xlsx'], excel: ['.xls', '.xlsx'],
  txt: ['.txt'], csv: ['.csv']
}
const readLimit = 64 * 1024
const pageSize = 80
const maxPageSize = 500
const candidateLimit = 12

export interface GroupDirectoryListing {
  items: { name: string; type: 'file' | 'directory' | 'application' }[]
  total: number
  counts: { files: number; directories: number; applications: number }
  offset: number
  nextOffset?: number
  truncated: boolean
}

export class GroupFileRequestError extends Error {
  override name = 'GroupFileRequestError'
}

export class GroupFileSelectionRequired extends GroupFileRequestError {
  override name = 'GroupFileSelectionRequired'

  constructor(readonly candidates: string[], message = '找到多个匹配项，请提供唯一的完整文件名或路径。') {
    super(message)
  }
}

const explicitPath = /^(?:~\/|\/(?!\/)|[A-Za-z]:[\\/])/u
const filenameExtension = /\.[\da-z]{1,8}$/iu
const unescapeSpaces = (value: string) => value.replace(/(?<!\\)\\ /gu, ' ')
const authoredText = (task: string) => task.replace(/\x60{3}[\s\S]*?\x60{3}|^[\t ]*>[^\n]*$/gmu, '').trim()
const quotedText = /\x60([^\x60\r\n]+)\x60|“([^”\r\n]+)”|「([^」\r\n]+)」|"([^"\r\n]+)"/gu
const quotedValue = (match: RegExpMatchArray) => match.slice(1).find(value => value !== undefined)!

function namedFolders(task: string) {
  return (Object.keys(folders) as (keyof typeof folders)[]).filter(name => folders[name].test(task))
}

function scopedFolders(task: string, filename: string) {
  return namedFolders(task.replace(quotedText, ' ').replaceAll(filename, ' '))
}

function taskPaths(task: string) {
  const quoted = [...task.matchAll(quotedText)].map(quotedValue).filter(value => explicitPath.test(value))
  const bare = task.replace(quotedText, ' ').matchAll(
    /(?:^|[\s：:，,（(]|(?:查找|查看|读取|列出|打开|找到|发送|上传|把|将))((?:~\/|\/(?!\/)|[A-Za-z]:[\\/])(?:\\ |[^\s。，：:；;）)])+)/gu
  )
  return [...new Set([...quoted, ...Array.from(bare, match => match[1]!)].map(unescapeSpaces))]
}

function namesRequestedFile(task: string, name: string) {
  if (!name || name.length > 2048 || /[\p{Cc}]/u.test(name)) return false
  if ([...task.matchAll(quotedText)].some(match => unescapeSpaces(quotedValue(match)) === name)) return true
  const escaped = name.replace(/[.*+?^\${}()|[\]\\]/gu, '\\$&')
  return new RegExp('(?:^|[\\s：:，,（(]|(?:查看|读取|打开|列出|查找|搜索|找到|发送|上传|文件名为|名为|把|将))' +
    escaped + '(?=$|[\\s。？！：:，,）)]|(?:发到|发给|发送|上传|作为))', 'u').test(unescapeSpaces(task))
}

function partialFileName(task: string) {
  const matches = [...task.matchAll(/(?:那[份个张]|这[份个张]|文件名(?:包含|带有|含有|里有|含)|名(?:字|称)(?:包含|带有|里有))\s*([^。\r\n，,；;！？!?]+?)(?=\s*(?:的\s*(?:pptx?|pdf|docx?|word|xlsx?|excel|txt|csv)\b|的\s*(?:文件|文档|资料)|(?:并|然后|再|直接)?发(?:送|给|到|群里)|上传|共享|$|[。，！？；\r\n]))/giu)]
  const hints = new Set(matches.map(match => {
    const value = match[1]!.trim()
    const quoted = [...value.matchAll(quotedText)].find(item => item[0] === value)
    return unescapeSpaces(quoted ? quotedValue(quoted) : value)
  }).filter(value => value.length >= 2 && /^[^\p{Cc}/\\]+$/u.test(value) &&
    !/^(?:原文件|原件|文件|文档|表格|pptx?|pdf|附件|报告文件|资料|东西|所有|全部|列表|清单)$/iu.test(value)))
  return hints.size === 1 ? hints.values().next().value : undefined
}

export function groupFileShareInput(task: string): { path: string } | { filename: string } | undefined {
  const instruction = authoredText(task)
  const paths = taskPaths(instruction).filter(path => filenameExtension.test(path))
  if (paths.length) return paths.length === 1 ? { path: paths[0]! } : undefined
  const quotedNames = [...new Set([...instruction.matchAll(quotedText)].map(quotedValue)
    .map(unescapeSpaces).filter(name => !/[\\/]/u.test(name) && filenameExtension.test(name)))]
  if (quotedNames.length) return quotedNames.length === 1 ? { filename: quotedNames[0]! } : undefined
  const filename = partialFileName(instruction)
  if (filename && scopedFolders(instruction, filename).length === 1) return { filename }
}

export function isGroupFileReference(text: string) {
  const path = taskPaths(text)
  if (path.length === 1 && filenameExtension.test(path[0]!) &&
      (unescapeSpaces(text) === path[0] || [...text.matchAll(quotedText)].some(match => match[0] === text))) return true
  const value = [...text.matchAll(quotedText)].find(match => match[0] === text)
  return !/[\\/\n]/u.test(text) && filenameExtension.test(value ? quotedValue(value) : text) &&
    (!!value || !/[\s：:。，]/u.test(text))
}

export function groupDirectoryListIntent(task: string) {
  const instruction = authoredText(task)
  if (/^(?:(?:请|麻烦|帮我)\s*)*(?:不要|不用|无需|先别|别|如何|怎么|示例|例如|假设|do not|don't|how (?:do|can|to))/iu.test(instruction)) return false
  const text = instruction.replace(quotedText, ' ')
  const asksForNamesOrCounts = /(?:文件夹?|文件目录)(?:的)?(?:列表|清单|数量|数目|名称|名字)(?!\.[\da-z])|(?:有哪些|有些什么|有什么|有多少|有几[个份]).{0,14}(?:文件|目录|应用|程序)|(?:列出|列一下|列一份|清点|统计).{0,20}(?:文件|目录|桌面|应用|程序)|(?:目录|文件夹).{0,12}(?:里面|内容)|\b(?:list|show|count|what)\b.{0,36}\b(?:files|folders|directories|apps|applications)\b/iu
  if (asksForNamesOrCounts.test(text)) return true
  const paths = taskPaths(instruction)
  return /^(?:(?:请|麻烦|帮我)\s*)*(?:列出|列一下|看看|查看|list|show)\s*/iu.test(text) &&
    paths.length > 0 && paths.every(path => !filenameExtension.test(path))
}

export function groupDirectoryRequest(task: string): { kind: 'list'; path: string } | undefined {
  if (!groupDirectoryListIntent(task)) return
  const instruction = authoredText(task)
  const paths = taskPaths(instruction)
  if (paths.length) return paths.length === 1 ? { kind: 'list', path: paths[0]! } : undefined
  const folders = namedFolders(instruction)
  if (folders.length === 1) return { kind: 'list', path: '~/' + folders[0] }
}

function checkedHomeRelative(path: string, home: string) {
  if (!path || path.length > 2048 || /[\p{Cc}]/u.test(path) ||
      (!isAbsolute(path) && !path.startsWith('~/')) || /(?:^|[\\/])\.{1,2}(?:[\\/]|$)/u.test(path))
    throw new GroupFileRequestError('请使用发送者明确给出的完整路径。')
  const target = resolve(path.startsWith('~/') ? join(home, path.slice(2)) : path)
  const fromHome = relative(home, target)
  if (!fromHome || isAbsolute(fromHome) || fromHome.split(sep).some(part => part.startsWith('.')))
    throw new GroupFileRequestError('只可访问用户主目录下本轮明确指定的普通文件或目录。')
  return { target, fromHome }
}

const compareNames = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0
const isApplication = (entry: Dirent) => entry.isDirectory() && extname(entry.name).toLowerCase() === '.app'

async function listDirectory(path: string, offset: number, limit: number, signal: AbortSignal, foldersOnly: boolean): Promise<GroupDirectoryListing> {
  const items: GroupDirectoryListing['items'] = []
  const counts = { files: 0, directories: 0, applications: 0 }
  for await (const entry of await opendir(path)) {
    signal.throwIfAborted()
    if (entry.name.startsWith('.')) continue
    if (foldersOnly && (!entry.isDirectory() || isApplication(entry))) continue
    if (isApplication(entry)) {
      counts.applications++
      items.push({ name: entry.name, type: 'application' })
    } else if (entry.isDirectory()) {
      counts.directories++
      items.push({ name: entry.name, type: 'directory' })
    } else if (entry.isFile()) {
      counts.files++
      items.push({ name: entry.name, type: 'file' })
    }
  }
  items.sort((left, right) => compareNames(left.name, right.name))
  const end = offset + limit
  const truncated = end < items.length
  return { items: items.slice(offset, end), total: items.length, counts, offset, truncated,
    ...(truncated ? { nextOffset: end } : {}) }
}

function requestedDirectoryFoldersOnly(task: string) {
  return /文件夹|\bfolders?\b/iu.test(task) && !/文件(?!夹)|应用|程序|\b(?:files|applications)\b/iu.test(task)
}

function pathnameArgument(value: unknown) {
  if (typeof value !== 'string') throw new GroupFileRequestError('请指定发送者提供的文件或目录路径。')
  return unescapeSpaces(value)
}

export async function readGroupTaskFiles(task: string, input: unknown, signal: AbortSignal, home = homedir()) {
  const { kind, path, filename, offset = 0, limit = pageSize } = (input ?? {}) as Record<string, unknown>
  if (kind !== 'list' && kind !== 'read') throw new GroupFileRequestError('请选择列出目录或读取文本。')
  if (kind === 'list' && path === undefined && filename === undefined) {
    const mentioned = namedFolders(task)
    return { folders: (mentioned.length ? mentioned : Object.keys(folders)).map(name => '~/' + name) }
  }
  signal.throwIfAborted()
  const canonicalHome = await realpath(home)
  let target: string
  if (kind === 'read' && path === undefined && typeof filename === 'string') {
    target = await resolveNamedFile(task, unescapeSpaces(filename), signal, canonicalHome, true)
  } else {
    if (filename !== undefined) throw new GroupFileRequestError('请只指定一个文件或目录。')
    const value = pathnameArgument(path)
    const { fromHome } = checkedHomeRelative(value, home)
    target = join(canonicalHome, fromHome)
    const parts = fromHome.split(sep)
    const named = [value, target, '~/' + parts.join('/')].some(candidate => namesRequestedFile(task, candidate))
    const mentioned = namedFolders(task)
    const standard = Object.hasOwn(folders, parts[0]!) &&
      (mentioned.includes(parts[0]! as keyof typeof folders) || !mentioned.length && groupDirectoryListIntent(task))
    if (!named && !(standard && parts.length === 1 && kind === 'list'))
      throw new GroupFileRequestError('请让发送者在消息里明确给出文件或目录的完整路径。')
  }
  const canonical = await realpath(target).catch(() => undefined)
  if (!canonical || canonical !== target) throw new GroupFileRequestError('找不到指定路径，或该路径指向链接。')
  const stat = await lstat(canonical)
  signal.throwIfAborted()
  if (kind === 'list' && stat.isDirectory()) {
    if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0 ||
        typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 1 || limit > maxPageSize)
      throw new GroupFileRequestError('请使用有效的目录分页参数。')
    return listDirectory(canonical, offset, limit, signal, requestedDirectoryFoldersOnly(task))
  }
  if (kind !== 'read' || !stat.isFile() || !textExtensions.has(extname(target).toLowerCase()))
    throw new GroupFileRequestError('当前只支持列出目录或读取常见文本文件。')
  const file = await open(canonical, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const current = await file.stat()
    if (!current.isFile() || current.ino !== stat.ino || current.dev !== stat.dev)
      throw new GroupFileRequestError('文件已变化，请重试。')
    const bytes = Buffer.alloc(readLimit + 1)
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0)
    signal.throwIfAborted()
    return { name: basename(target), text: bytes.subarray(0, Math.min(bytesRead, readLimit)).toString('utf8'), truncated: bytesRead > readLimit }
  } finally { await file.close() }
}

async function resolveNamedFile(task: string, filename: string, signal: AbortSignal, canonicalHome: string, textOnly = false) {
  const instruction = authoredText(task)
  const hint = partialFileName(instruction)
  const partial = hint === filename && !filenameExtension.test(filename)
  if (basename(filename) !== filename || /[\\/]/u.test(filename) || filename.startsWith('.') ||
      (hint ? hint !== filename : !namesRequestedFile(instruction, filename)))
    throw new GroupFileRequestError('请使用发送者明确给出的完整文件名。')
  const selected = scopedFolders(instruction, filename)
  if ((partial || textOnly) && selected.length !== 1)
    throw new GroupFileRequestError('请在本轮明确指定一个目录和要查找的文件名。')
  const roots = (selected.length ? selected : Object.keys(folders)).map(name => join(canonicalHome, name))
  const fileType = partial && /的\s*(pptx?|pdf|docx?|word|xlsx?|excel|txt|csv)\b/iu.exec(instruction)?.[1]
  const extensions = fileType ? fileTypes[fileType.toLowerCase()] : undefined
  const normalizedName = filename.normalize('NFC').toLowerCase()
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
        const ext = extname(entry.name).toLowerCase()
        if (entry.isFile() && (!textOnly || textExtensions.has(ext)) && (!extensions || extensions.includes(ext)) &&
            (partial ? entry.name.normalize('NFC').toLowerCase().includes(normalizedName) : entry.name === filename))
          matches.push(path)
        if (entry.isDirectory() && !isApplication(entry) && depth > 0) await scan(path, depth - 1)
        if (incomplete) return
      }
    } catch (error) {
      signal.throwIfAborted()
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') incomplete = true
    }
  }
  for (const root of roots) {
    // Partial matches are only considered after checking the entire explicitly named directory.
    await scan(root, partial ? Number.POSITIVE_INFINITY : 3)
    if (incomplete) break
  }
  if (matches.length > 1) {
    const candidates = [...new Set(matches.map(path => basename(path)).filter(name => !/[\p{Cc}]/u.test(name)))]
      .sort(compareNames).slice(0, candidateLimit)
    throw new GroupFileSelectionRequired(candidates, partial ? undefined : '找到同名文件，请指定唯一的完整路径。')
  }
  if (incomplete || matches.length !== 1)
    throw new GroupFileSelectionRequired([], '无法确认唯一文件，请提供完整路径。')
  return matches[0]!
}

export async function shareGroupTaskFile(task: string, input: unknown, signal: AbortSignal, home = homedir()) {
  const { path, filename } = (input ?? {}) as Record<string, unknown>
  if ((typeof path === 'string') === (typeof filename === 'string'))
    throw new GroupFileRequestError('请使用明确给出的完整路径或完整文件名。')
  signal.throwIfAborted()
  const canonicalHome = await realpath(home)
  let target: string
  if (typeof path === 'string') {
    const value = pathnameArgument(path)
    const { fromHome } = checkedHomeRelative(value, home)
    if (!namesRequestedFile(authoredText(task), value)) throw new GroupFileRequestError('请使用发送者明确给出的完整路径。')
    target = join(canonicalHome, fromHome)
  } else {
    target = await resolveNamedFile(task, unescapeSpaces(filename as string), signal, canonicalHome)
  }
  const resolved = await realpath(target).catch(() => undefined)
  if (!resolved || resolved !== target) throw new GroupFileRequestError('找不到指定文件，或该路径指向链接。')
  signal.throwIfAborted()
  const file = await readAttachment(target, basename(target), true)
  signal.throwIfAborted()
  if (await realpath(target) !== target) throw new GroupFileRequestError('文件路径已变化，请重试。')
  return file
}
