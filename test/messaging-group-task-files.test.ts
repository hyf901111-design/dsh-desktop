import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { readGroupTaskFiles, shareGroupTaskFile } from '../src/main/messaging/group-task-files'

let home: string
const signal = new AbortController().signal

beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'group-task-files-')))
  await mkdir(join(home, 'Desktop'))
  await mkdir(join(home, 'Downloads'))
})

afterEach(async () => { await rm(home, { recursive: true, force: true }) })

it('uses an escaped current-task path strictly as a literal filename', async () => {
  const path = join(home, 'Desktop', 'EWork 介绍 4-5p.txt')
  const escaped = path.replaceAll(' ', '\\ ')
  await writeFile(path, 'exact bytes')
  const attachment = await shareGroupTaskFile(`${escaped}\n\n发群里`, { path }, signal, home)
  expect(Buffer.from(attachment.bytes).toString()).toBe('exact bytes')
  const read = await readGroupTaskFiles(`读取 \`${escaped}\``, { kind: 'read', path: escaped }, signal, home)
  expect(read).toMatchObject({ name: 'EWork 介绍 4-5p.txt', text: 'exact bytes' })
  await expect(shareGroupTaskFile(`${escaped}.bak\n发群里`, { path }, signal, home)).rejects.toThrow('完整路径')
})

it('finds a unique owner-named partial match in the explicit directory and requested file type', async () => {
  const name = '部门 EWork 介绍 4-5p 定稿.pptx'
  await writeFile(join(home, 'Desktop', name), 'desktop')
  await writeFile(join(home, 'Desktop', 'EWork 介绍 4-5p.docx'), 'wrong file type')
  await writeFile(join(home, 'Downloads', name), 'outside requested scope')
  const filename = 'EWork 介绍 4-5p'
  const found = await shareGroupTaskFile(`把桌面那份 ${filename} 的 ppt 发到群里`, { filename }, signal, home)
  expect(found.attachment.name).toBe(name)
  expect(Buffer.from(found.bytes).toString()).toBe('desktop')
  await expect(shareGroupTaskFile(`把那份 ${filename} 的 ppt 发到群里`, { filename }, signal, home)).rejects.toThrow('目录')
  await expect(shareGroupTaskFile(`把桌面那份 ${filename} 的 ppt 发到群里`, { filename: '介绍' }, signal, home)).rejects.toThrow('明确给出')
  await expect(shareGroupTaskFile('把那份「桌面报告」的 ppt 发到群里', { filename: '桌面报告' }, signal, home)).rejects.toThrow('目录')
})

it('offers sorted filename-only matches for ambiguous private follow-up and sends no attachment', async () => {
  await mkdir(join(home, 'Desktop', '报告资料'))
  await writeFile(join(home, 'Desktop', '报告 B.pptx'), 'second')
  await writeFile(join(home, 'Desktop', '报告资料', '报告 A.pptx'), 'first')
  await writeFile(join(home, 'Desktop', '.报告 隐藏.pptx'), 'hidden')
  await writeFile(join(home, 'Downloads', '报告 下载.pptx'), 'outside requested scope')
  await symlink(join(home, 'Downloads'), join(home, 'Desktop', '其他目录'))
  await expect(shareGroupTaskFile('把桌面那份「报告」的 ppt 发到群里', { filename: '报告' }, signal, home))
    .rejects.toMatchObject({ name: 'GroupFileSelectionRequired', candidates: ['报告 A.pptx', '报告 B.pptx'] })
})

it('counts every visible directory entry, sorts before paging, and separates applications', async () => {
  const desktop = join(home, 'Desktop')
  for (let i = 81; i >= 0; i--) await writeFile(join(desktop, `文档-${String(i).padStart(2, '0')}.txt`), '')
  await mkdir(join(desktop, 'my-app.app'))
  await mkdir(join(desktop, '普通文件夹'))
  await writeFile(join(desktop, '.hidden.txt'), '')
  await symlink(join(home, 'Downloads'), join(desktop, 'symlink'))
  const task = '列出我电脑桌面上的所有文件、文件夹和应用'
  const foldersOnly = await readGroupTaskFiles('看下我电脑桌面有多少文件夹，把名字列出来', { kind: 'list', path: '~/Desktop' }, signal, home)
  expect(foldersOnly).toMatchObject({ items: [{ name: '普通文件夹', type: 'directory' }], total: 1, truncated: false })
  const first = await readGroupTaskFiles(task, { kind: 'list', path: '~/Desktop', limit: 2 }, signal, home)
  expect(first).toEqual({
    items: [{ name: 'my-app.app', type: 'application' }, { name: '文档-00.txt', type: 'file' }],
    total: 84, counts: { files: 82, directories: 1, applications: 1 },
    offset: 0, nextOffset: 2, truncated: true
  })
  const last = await readGroupTaskFiles(task, { kind: 'list', path: '~/Desktop', offset: 82 }, signal, home)
  expect(last).toEqual({
    items: [{ name: '文档-81.txt', type: 'file' }, { name: '普通文件夹', type: 'directory' }],
    total: 84, counts: { files: 82, directories: 1, applications: 1 }, offset: 82, truncated: false
  })
  await expect(readGroupTaskFiles(task, { kind: 'list', path: '~/Downloads' }, signal, home)).rejects.toThrow('完整路径')
})
