import type { InterfaceSnapshot } from '../../shared/command-interface'

type Scheme = NonNullable<InterfaceSnapshot['appearance']>
const colors = new Map<string, Scheme>([
  ['深色', 'dark'],
  ['暗色', 'dark'],
  ['浅色', 'light'],
  ['亮色', 'light'],
])
const spoken = (raw: string) => raw.normalize('NFKC').replace(/[\s,。!]/gu, '')
// A theme is global. A color alone may belong to the active slide,
// sheet or canvas. Require the full utterance to bind the client role.
export function appearanceRequest(raw: string) {
  if (raw.length > 64 || !/主题|模式|客户端|界面|外观/u.test(raw)) return
  const text = spoken(raw)
    .replace(/^(?:请你?|帮我|给我|麻烦你?|先|把|将|现在|这个|当前的?){0,7}/u, '')
    .replace(/(?:一下|就行|就好|吧|呗|哈|呀|啊|哦|[被背]$){1,2}$/u, '')
  const target =
    /^(客户端|界面|奥德赛)?的?(深色|暗色|浅色|亮色)?(主题|外观|模式)?(?:给我|帮我)?(?:切换?|改|换|调|设(?:置)?)(?:到|成|为|回)(深色|暗色|浅色|亮色)的?(主题|外观|模式)?$/u.exec(
      text,
    )
  if (!target || !(target[1] || target[3] || target[5])) return
  const from = colors.get(target[2] ?? ''),
    to = colors.get(target[4]!)!
  if (from === to) return
  return { from, to }
}
