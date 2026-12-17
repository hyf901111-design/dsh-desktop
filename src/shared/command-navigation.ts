// Only explicit, standalone client destinations. Never interpret a page, a
// model answer, quoted text or a partially recognized sentence as navigation.
const destinations = {
  '浏览器':'browser', '知识库':'knowledge', '插件':'plugin', '插件中心':'plugin',
  '定时任务':'scheduled', '消息':'messaging', '聊天':'messaging', '图片工厂':'image-factory'
} as const
export type CommandDestination = typeof destinations[keyof typeof destinations]

export function clientDestination(text: string) {
  const match = /^(?:请|麻烦你?)?(?:帮我|给我)?(?:打开|进入|切换到|切到|启动)(?:一下)?\s*(?:E\s*Work(?:\s*Odyssey)?(?:客户端)?|当前客户端|客户端|应用内|内置)(?:里|中|内)?的?\s*([\p{Script=Han}]+?)(?:吧)?[。！!]?$/iu.exec(text.trim())
  if (!match || !Object.hasOwn(destinations, match[1]!)) return
  const label = match[1] as keyof typeof destinations
  return {label,app:destinations[label]}
}
