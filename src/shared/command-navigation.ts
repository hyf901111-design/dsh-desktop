// Only explicit, standalone client destinations. Never interpret a page, a
// model answer, quoted text or a partially recognized sentence as navigation.
const destinations = {
  '浏览器':'browser', '知识库':'knowledge', '插件':'plugin', '插件中心':'plugin',
  '定时任务':'scheduled', '消息':'messaging', '聊天':'messaging', '图片工厂':'image-factory',
  '独眼巨人':'odyssey-cyclops', '独眼巨人游戏':'odyssey-cyclops'
} as const
export type CommandDestination = typeof destinations[keyof typeof destinations]

const client = /^(?:E\s*Work(?:\s*Odyssey)?(?:\s*客户端)?|奥德赛(?:客户端)?|当前客户端|客户端|应用内|内置)\s*(?:里面|里边|里|当中|中|内)?的?\s*/iu
const verb = /^(?:打开|进入|切换到|切到|启动)(?:一下)?\s*/u

export function clientDestination(text: string) {
  if (/[\r\n]/u.test(text)) return
  const words = text.trim().replace(/^(?:请你?|麻烦你?)?\s*(?:帮我|给我|帮忙)?\s*/u,'').replace(/吧?[。！!]?$/u,'').trim()
  const action = words.match(verb)?.[0] ?? words.match(/^[在把将]\s*/u)?.[0]
  if (!action) return
  const target = words.slice(action.length)
  if (verb.test(action) && /^独眼巨人(?:游戏)?$/u.test(target))
    return {label:'独眼巨人',app:destinations['独眼巨人']}
  const location = target.match(client)?.[0]
  if (!location) return
  let name = target.slice(location.length)
  if (action.startsWith('在')) {
    name = name.replace(/^[，,]?\s*(?:帮我|给我)?\s*/u,'')
    if (!verb.test(name)) return
    name = name.replace(verb,'')
  } else if (/^[把将]/u.test(action)) {
    if (!/打开(?:一下)?$/u.test(name)) return
    name = name.replace(/\s*打开(?:一下)?$/u,'')
  }
  if (!Object.hasOwn(destinations, name)) return
  const label = name as keyof typeof destinations
  return {label,app:destinations[label]}
}
