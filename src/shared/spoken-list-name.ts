import { safeInterfaceQuery } from './command-interface'

const location = /^(?:请问|请你?|麻烦你?|能不能|能否|可以|能|帮我|帮忙|给我|替我|,){0,5}(?:查一下|查查|找找|看看|确认一下|核对一下)?(?:当前|现在|这个)?((?:定时)?任务|插件中心|插件)?列表(?:里面?|中|内)(?:还)?有没有/u
const words = (raw: string) => raw.normalize('NFKC').replace(/\s+/gu, '').replace(/[?!。吗呢呀啊]+$/u, '')

// A prefix only keeps audio local. Require monotone progress until
// the closing 的 and a second full reading of the same name.
export function listNamePrefix(raw: string) {
  if (raw.length > 90 || !raw.includes('叫')) return
  const text = words(raw)
  const lead = location.exec(text)
  if (lead && text.startsWith('叫',lead[0].length)) return text
}

// “有没有叫 X 的” is an existence question only as a complete request
// about an identified list. “我没有叫你…” remains a withdrawal.
export function listNameQuestion(raw: string) {
  if (raw.length > 90 || !raw.includes('有')) return
  const text = words(raw)
  const lead = location.exec(text)
  if (!lead) return
  const subject = text.slice(lead[0].length)
  const named = /^(?:叫做?|名为|名字是|名称是)(.+)的$/u.exec(subject)
  const term = named?.[1] ?? subject
  if (!/^[\p{Script=Han}a-zA-Z0-9_.-]{2,30}$/u.test(term) || !safeInterfaceQuery(term) ||
      /^(?:叫|名为|名字|名称|已|没|带|含|包含|其他|全部|所有|能|可以)|[你我他她它这那谁哪吗不别]|多少|几个|几条|什么|有没有|然后|顺便|还是|同时|或者|打开|触发|执行|操作|设置|取消|删除|搜索|清空|筛选|点击|切换|切到|先停|修改|改成|发送|状态|类型|启用|暂停|完成|的$/u.test(term)) return
  const owner = lead[1]
  return {
    term, kind: named ? 'sameName' as const : 'inspect' as const, limit: 5,
    scope: !owner ? undefined : owner.endsWith('任务') ? 'scheduled' : 'integrations',
  }
}
