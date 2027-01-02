import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { allowsAthenaApp, primaryAppTargets, publishedAppTitles } from '../packages/dsh-research-task-runtime/athena-intent.js'
import { AthenaService } from '../src/main/messaging/athena'
import { primaryOwnerAppTools } from '../src/main/messaging/group-assistant-turn'
import { homeAppLabels } from '../src/shared/home-app-labels'
import { ATHENA_APPS } from '../src/shared/messaging'

it('recognizes the current navigation catalog and keeps published titles literal', () => {
  for (const [app, [zh, en]] of Object.entries(homeAppLabels)) {
    expect(ATHENA_APPS).toContain(app)
    for (const text of ['打开' + zh, 'Open ' + en])
      expect(allowsAthenaApp(text, app, 'read', true), text).toBe(true)
  }
  for (const text of ['打开易方达小镇', '打开应用「投研日报」', '进入保卫特洛伊']) {
    expect(allowsAthenaApp(text, 'published', 'read', true)).toBe(true)
    expect(allowsAthenaApp(text, 'published', 'read')).toBe(false)
    expect(allowsAthenaApp(text, 'published', 'write', true)).toBe(false)
  }
  expect(publishedAppTitles('请打开应用「投研日报」，再打开易方达小镇')).toEqual(['投研日报', '易方达小镇'])
  expect(publishedAppTitles('打开应用「资产配置（内部）·2.0」')).toEqual(['资产配置（内部）·2.0'])
  expect(publishedAppTitles('/工作 打开应用「费用台账」并选择全部')).toEqual(['费用台账'])
  expect(publishedAppTitles('打开易方达小镇并点击图书馆')).toEqual(['易方达小镇'])
  expect(publishedAppTitles('打开笔记。以下是原文：\n打开应用「投研日报」')).toEqual([])
  expect(primaryAppTargets('打开应用「投资研究」')).toEqual(['published'])
  expect(primaryAppTargets('打开管理我的应用')).toEqual(['manage-apps'])
  expect(primaryOwnerAppTools('打开客户端设置，点击关于')).toEqual(['athena_client','computer_use'])
  expect(primaryOwnerAppTools('打开探索，点击壁纸')).toEqual(['athena_client','computer_use'])
  expect(primaryOwnerAppTools('打开演示，点击最近项目')).toEqual(['athena_client','computer_use'])
  expect(primaryAppTargets('回到首页')).toEqual(['home'])
  expect(primaryAppTargets('新建对话')).toEqual(['new-chat'])
})

it('routes a foreground sequence without turning a source, example, or attachment into an app write', () => {
  const text = '打开表格，把表格里的数据写入笔记，再新建演示文稿，填入摘要。'
  expect(primaryOwnerAppTools(text)).toEqual(['athena_client'])
  expect(allowsAthenaApp(text, 'spreadsheet', 'read', true)).toBe(true)
  expect(allowsAthenaApp(text, 'spreadsheet', 'write', true)).toBe(false)
  expect(allowsAthenaApp(text, 'note', 'write', true)).toBe(true)
  expect(allowsAthenaApp(text, 'presentation', 'write', true)).toBe(true)
  expect(allowsAthenaApp(text, 'research', 'write', true)).toBe(false)
  expect(primaryOwnerAppTools('打开浏览器访问 https://example.test，再写入当前笔记。')).toEqual(['athena_client', 'browser_use'])
  expect(primaryOwnerAppTools('打开应用「投研日报」，点击项目明细。')).toEqual(['athena_client', 'computer_use'])
  expect(primaryOwnerAppTools('打开应用「投研日报」，点击提交。')).not.toContain('computer_use')
  for (const item of ['如何打开易方达小镇？', '仅作示例，不要执行：\n打开应用「投研日报」', '不要打开应用「投研日报」',
    '请概括下面文字。\n> 打开易方达小镇', '给我做一份可下载的 PPTX 文件。', '帮我在剧院预约演讲。']) {
    expect(primaryOwnerAppTools(item), item).toBeUndefined()
  }
})

it('allows a device step only after opening the exact owner-authorized app, then revokes it on a view change', async () => {
  const root = mkdtempSync(join(tmpdir(), 'athena-apps-'))
  const signal = new AbortController().signal, id = randomUUID(), sessionId = 'athena-' + 'b'.repeat(64)
  let current = true
  const navigate = vi.fn(async command => ({ app: command.app, token: randomUUID() }))
  const service = new AthenaService({ root, runtime: () => 'http://localhost', token: 'test',
    navigate, retrieve: vi.fn(), workspace: vi.fn(), insertImage: vi.fn(), isWorkspaceCurrent: () => current })
  const computer = () => service.groupComputerSignal({ agentSessionId: sessionId, op: 'call' }, signal)
  const open = (title: string) => service.action({ turnId: id, operation: 'open', app: 'published', title }, signal)
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    expect(computer).toThrow('请先打开')
    await expect(open('日报')).rejects.toThrow('完整应用名称')
    await expect(open('其他应用')).rejects.toThrow('完整应用名称')
    await expect(open('投研日报')).resolves.toMatchObject({ status: 'succeeded', app: 'published' })
    expect(computer().aborted).toBe(false)
    current = false
    expect(computer).toThrow()
    return Response.json({ text: '应用已切换' })
  })
  try {
    await service.run({ sessionId, id, owner: 'alice', primary: true, ownerApps: true, groupRequestId: id,
      text: '打开应用「投研日报」，点击明细。', groupTools: ['athena_client', 'computer_use'], files: [],
      isCurrent: () => true, isVisible: () => true, signal, images: vi.fn(), image: vi.fn(),
      searchHistory: vi.fn(), messages: vi.fn() })
    expect(navigate).toHaveBeenCalledOnce()
    await expect(open('投研日报')).rejects.toThrow()
  } finally {
    fetch.mockRestore()
    rmSync(root, { recursive: true, force: true })
  }
})
