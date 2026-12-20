import { expect, it } from 'vitest'
import { pairedInspection } from '../src/main/quick-command/interface-speech'
import { usageQuestion } from '../src/main/quick-command/interface-usage'
import { ClientInterface } from '../src/main/quick-command/client-interface'
import type { InterfaceRequest } from '../src/shared/command-interface'
import { createExploreBrowserFixture } from './helpers/explore-menu-browser-fixture'

const ui = createExploreBrowserFixture(process.env.SHERLOCK_EXPLORE_EVIDENCE, true)
it.each([true, false])(
  'reads the live Explore indicator or opens the usage tab only when asked and leaves focus, draft and caret alone (reduced motion %s)',
  async (reduced) => {
    const item = { limit: 100, remaining: 38, resetAt: null }
    const { page, close } = await ui.fixture({
      quotaFixture: { fiveHour: item, week: { ...item, remaining: 69 }, paused: false },
      reduced,
    })
    try {
      const marker = page.locator('[data-explore-trigger]')
      const editor = page.getByRole('textbox', { name: '保留的原输入框' })
      await ui.uiExpect(marker).toHaveAttribute('data-quota-available', '')
      await editor.evaluate((node: HTMLTextAreaElement) => {
        node.focus()
        node.setSelectionRange(2, 2)
      })
      const read = async (request: InterfaceRequest) => {
        const view = await page.evaluate((request: InterfaceRequest) => (window as any).inspect(request), request)
        if (!view) throw Error('observation failed')
        return view
      }
      const explore = (tab: string) => page.evaluate((tab: string) => (window as any).gotoUsage(tab), tab)
      const client = new ClientInterface(
        read,
        async (target) => {
          expect(target).toEqual({ kind: 'explore', page: 'usage' })
          expect(await explore('usage')).toBe(true)
        },
        () => true,
      )
      const run = (text: string) => client.run({ text, local: text }, new AbortController().signal, () => {})
      const preserved = async () => {
        expect(
          await editor.evaluate((node: HTMLTextAreaElement) => [
            node === document.activeElement,
            node.value,
            node.selectionStart,
            node.selectionEnd,
          ]),
        ).toEqual([true, '原草稿必须保留', 2, 2])
      }
      expect(await run('我五个小时的额度还剩多少呀')).toBe('5 小时剩余用量 38%')
      await expect(run('5小时的用量多久重置')).rejects.toThrow('没有显示')
      await expect(run('这周的用量还剩多少？')).rejects.toThrow('没有显示')
      expect(await page.locator('dialog[open]').count()).toBe(0)
      await preserved()
      expect(await run('打开管理用量，看看五小时和每周还剩多少额度')).toMatch(/38%.*69%/)
      expect(await run('这周的用量还剩多少')).toMatch(/^周用量剩余 69%/)
      await preserved()
      expect(await explore('quick')).toBe(true)
      await expect(run('这周用量还剩多少')).rejects.toThrow('没有显示')
      expect((await read({})).usageVisible).toBeFalsy()
      expect(await run('切到管理用量看看这周还剩多少')).toMatch(/^周用量剩余 69%/)
      await preserved()
      expect(await explore('close')).toBe(true)
      await preserved()
      expect((await read({})).fiveHourHint).toBeUndefined()
      expect((await read({ readUsage: true })).usage).toBeUndefined()
    } finally {
      await close()
    }
  },
  30000,
)

it('never interprets quoted text, a different quota or a second instruction as a request to open Usage', () => {
  for (const text of [
    '我的信用卡额度还有多少',
    '把正文写成我的额度还剩多少',
    '上周的用量还剩多少',
    '下周的配额什么时候重置',
    '五小时的用量填到第三行',
    '请看看用量，打开定时任务',
    '昨天他问我额度还剩多少',
    '打开管理用量，再把剩下的发群里',
    '打开管理用量，看看账号密码',
    '打开管理用量，算了不用了',
    '要是我说打开管理用量你知道是什么意思吗',
    '我只是想问用量管理在哪里',
  ])
    expect(usageQuestion(text), text).toBeUndefined()
})

it('corroborates meter labels only inside an explicit current-page reading', () => {
  const literal='本页的周额度什么时候重置？'
  const sound='哎，这夜的周恶度啥时候重置来着？'
  expect(usageQuestion(pairedInspection(sound, literal)!)).toEqual(usageQuestion(literal))
  for (const unsafe of [sound, '这页的五小时额度什么时候重置？', '这页的周额度还剩多少？', '打开管理用量念一下本周额度', '周额度什么时候重置？'])
    expect(pairedInspection(sound, unsafe)).toBeUndefined()
  for (const input of ['打开管理用量，周恶度何时重置？', sound+'写到第一行', sound+'不查了', sound.replace('周','五小时')])
    expect(pairedInspection(input, literal)).toBeUndefined()
})
