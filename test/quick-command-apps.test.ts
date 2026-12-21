import { expect, it, vi } from 'vitest'
import { CommandExecution } from '../src/main/quick-command/execution'
import { confirmedTranscript } from '../src/main/quick-command/voice-intent'
import { clientCommands, catalogAppRequest } from '../src/shared/command-navigation'
import { navigationApps, panelGames } from '../src/shared/navigation-shortcuts'
import { homeAppLabels } from '../src/shared/home-app-labels'

const targets = (text: string, client = true) => clientCommands(text, client)?.map(s => s.target)

it('uses all UI labels in both languages, regardless of shortcut position', () => {
  for (const app of [...navigationApps,...panelGames,'messaging'] as const) {
    const [zh, en] = homeAppLabels[app]
    for (const phrase of ['打开' + zh + '应用', '打开应用' + zh, '切换到' + en + ' App', 'Open ' + en, '进入应用程序里的' + zh])
      expect(targets(phrase), phrase).toEqual([app])
  }
  expect(targets('打开应用首页')).toEqual([{kind:'back-to-welcome'}])
  expect(targets('打开应用程序')).toEqual([{kind:'explore',page:'apps'}])
  expect(targets('打开管理我的应用')).toEqual([{kind:'factory',page:'manage-apps'}])
  expect(targets('Open Manage my apps')).toEqual([{kind:'factory',page:'manage-apps'}])
  expect(targets('Open Notes',false)).toBeUndefined()
  expect(targets('Open Browser',false)).toBeUndefined()
  expect(targets('打开标题为工作进度的笔记')).toEqual([{kind:'project',app:'note',title:'工作进度'}])
  expect(targets('打开笔记应用，然后打开表格 App')).toEqual(['note','spreadsheet'])
})

it('binds one literal launch request without interpreting its words as steps or accepting a title guess', () => {
  for (const text of ['请打开航线计算器应用','打开我的应用里的航线计算器','打开应用 航线计算器','启动航线计算器','打开名为航线计算器的应用'])
    expect(catalogAppRequest(text), text).toBe('航线计算器')
  for (const text of ['打开应用', '打开那个', '刚才说打开航线计算器', '明天打开周报', '打开上一页', '打开航线计算器吗？', '打开周报然后发送',
      '打开周报，别动了', '打开周报再删除', '打开“周报”', '点周报', '打开编号十一', '打开我的密码', '打开周报并且开设置',
      '打开通知并关闭窗口', '帮我打开https://example.test', '打开周报应用之后', '打开周报还是算了', '输入打开周报应用'])
    expect(catalogAppRequest(text),text).toBeUndefined()
  expect(confirmedTranscript('打开航线计算器应用','打开航线计算器。',true)).toBeTruthy()
  expect(confirmedTranscript('打开航线计算器','打开航向计算器。',true)).toBeUndefined()
})

it('only consults the local catalog for an unresolved client launch, with no desktop retry', async () => {
  const rpc = vi.fn(), go = vi.fn(async (_target: unknown) => {})
  const execution = new CommandExecution(rpc,'unused',undefined,undefined,undefined,go,undefined,()=>true)
  const run = (text: string) => execution.run(text,new AbortController().signal,vi.fn())
  try {
    expect(await run('打开航线计算器应用')).toContain('已打开')
    expect(go.mock.calls[0]![0]).toEqual({kind:'catalog',name:'航线计算器'})
    go.mockRejectedValueOnce(Error('名称重复'))
    await expect(run('打开航线计算器')).rejects.toThrow('名称重复')
    expect(go).toHaveBeenCalledTimes(2)
    expect(rpc).not.toHaveBeenCalled()
  } finally { execution.dispose() }
})
