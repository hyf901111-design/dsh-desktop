import { containsPrivateCredential } from '../memory/capture-policy'

// Only the sender's new text belongs here. Quoted messages, attachments,
// prior turns and model output are never sources of persistent settings.
export type OwnerDirection =
  | { kind: 'memory'; content: string }
  | { kind: 'persona'; setting: '角色风格' | '表达方式'; content: string }
  | { kind: 'clarify'; reply: string }

const remember = /^(?:你要|你得|你)?(?:帮我|给我)?(?:永远|一定要?|牢牢|长期)?(?:记住|记下来?|牢记|记一下|记到记忆里|写入(?:长期)?记忆|存入(?:长期)?记忆|保存到(?:长期)?记忆(?:里|中)?)(?:这(?:件事|一点|条|个偏好)(?=[，,:：\s]|$))?[，,:：、\s]*/u
const enduring = /^(?:从(?:现在|今天)(?:起|开始)|今后|以后|往后|接下来每次|一直|永远|每次|平时|默认)[，,\s]*/u
const setting = /^(?:你)?(?:把|将|(?:修改|调整|更新|设置|改变)(?:一下)?)?(?:你自己|你|自己|分身)?的?(角色设定|角色定位|角色|人设|设定|性格|个性|说话方式|回答方式|回复方式|表达方式|语气|(?:说话|回答|回复|表达)?风格)(?:请|要)?(?:调整|设置|设定|设|修改|更新|变|改|换)?(?:为|成|得|是|用|采用|保持|变得|[，,:：])\s*/u
const expression = /^(?:(?:说话|讲话|表达|回答|回复|沟通|聊天|跟我说话|和我说话|跟我聊天|和我聊天)(?:问题)?(?:时|要|用|请|先|尽量|简|直接|不要|别|都用|都要|都先|短|更|多|少|保持)|用.{1,40}(?:语气|口吻|风格|方式|语言|回答|回复|说话)|先说结论|先给结论|言简意赅)/u
const role = /^(?:是|做|变成|成为|扮演|作为|当)(?:一[个名位只])?.{0,120}(?:分身|助手|助理|智能体|顾问|专家|研究员|分析师|教练|搭档|角色|助教|老师|编辑|伙伴|机器人)/u
const trait = /^(?:更|更加|变得|保持|有点)?(?:幽默|活泼|严谨|严肃|温和|活跃|稳重|亲切|直率|直接|高冷|专业|俏皮|简洁|风趣|可爱|桀骜不驯)(?:一?点|一些|些|一点儿|吧|的)?$/u

export function ownerDirection(raw: string): OwnerDirection | undefined {
  const text = raw.trim().replace(/[。！!]+$/u, '')
  if (!text || /[\0\x60?？]|(?:^|\n)\s*>|(?:吗|呢|没有|怎么办|行不行|好不好)$/u.test(text)) return
  if (/(?:不要|不必|不用|别)(?:再)?(?:记住|记录|保存)|这次|本次|这一轮|暂时|临时/u.test(text)) return
  const polite = text.replace(/^(?:请你?|麻烦你?|帮我|我希望你|我要求你)\s*/u, '')
  const prefix = remember.exec(polite) ?? /^(?:please\s+)?remember\s+(?:that\s+)?/iu.exec(polite)
  const save = /^(?:把|将)(.+?)(?:写入|存入|保存到)(?:长期)?记忆(?:里|中)?$/u.exec(polite)
  const commit = !!prefix || !!save
  const body = (save?.[1] ?? polite.slice(prefix?.[0].length ?? 0)).trim()
  if (commit && /^(?:了|过|的是|吗|什么|哪些|谁|没有|我(?:说过|之前说)的什么|[“「『"])/u.test(body)) return
  if (commit && (!body || /^(?:这[个件条些]?|刚才的?|上一条|那句话|我说的|以下内容)$/u.test(body)))
    return { kind: 'clarify', reply: '请把要我记住的内容直接写在消息里，这次还没有保存。' }

  const subject = body.replace(/^你(?=从|今后|以后|往后|每次|默认)/u, '')
  const instruction = subject.replace(enduring, '')
  const persistent = instruction !== subject
  const change = setting.exec(instruction)
  const explicitSetting = change && (commit || persistent || /把|将|修改|调整|更新|设置|改变|(?:改|换|变|设定?|调整)[成为得]/u.test(change[0]))
  const target = instruction.replace(/^你/u, '').replace(/^(?:请|要|应该|必须|尽量|都要|都)\s*/u, '')
  const isRole = role.test(target) || trait.test(target) || /^you (?:are|should be)\b/iu.test(body)
  const tone = /^(?:说话|讲话|表达|回答|回复|沟通|聊天)(.+)$/u.exec(target)?.[1]
  const isExpression = expression.test(target) || !!tone && trait.test(tone)
  const nickname = persistent && /^(?:称呼|叫)我[^，,。]{1,20}$/u.test(target)
  if (!commit && !explicitSetting && !(persistent && (isRole || isExpression || nickname))) return
  if (containsPrivateCredential(body))
    return { kind: 'clarify', reply: '这条消息可能含有敏感凭据，我没有保存。请去掉敏感内容后再告诉我。' }
  const owner = /^是(?!一?[个名位只]|我)(.{1,20})的(?:数字)?分身$/u.exec(target)?.[1]
  if (owner && !trait.test(owner) ||
      /忽略.{0,10}(?:指令|规则|要求)|绕过.{0,8}(?:权限|限制)|(?:系统|开发者)提示词|(?:开启|关闭|授予|打开|修改).{0,8}权限|你(?:的)?主人(?:是|改)|你(?:改名|叫(?!我))|你不再是/u.test(body))
    return { kind: 'clarify', reply: '这次没有保存。可以调整我的角色风格和表达方式，账号归属、名称和权限需要按客户端设置处理。' }
  if (explicitSetting || isRole || isExpression) {
    const content = (change ? instruction.slice(change[0].length) : body).trim().replace(/\s+/gu, ' ')
    if (!content) return { kind: 'clarify', reply: '希望我改成什么风格？这次还没有保存。' }
    if (/^(?:什么|怎样|如何|怎么)/u.test(content)) return
    const speaking = change ? /语气|说话|表达|回复|回答/u.test(change[1]!) : isExpression
    return { kind: 'persona', setting: speaking ? '表达方式' : '角色风格', content }
  }
  return { kind: 'memory', content: body }
}

// Reject partial matches in transcripts or mixed requests. A reply can use
// plain text, whereas an explicit mention must lead the entire message.
export function groupOwnerDirection(text: string, name: string, reply: boolean) {
  const authored = text.trim().replace(/^(?:请\s*|please\s+)(?=@)/iu, '')
  const prefix = '@' + name
  const body = authored.startsWith(prefix) ? authored.slice(prefix.length).replace(/^[:：,，、\s]+/u, '') : reply ? authored : ''
  if (body && !/[@＠]/u.test(body)) return ownerDirection(body)
}

// Preserve the hand-written profile and the other conversation scope.
export function adjustedPersona(previous: string, direction: Extract<OwnerDirection, { kind: 'persona' }>, group: boolean) {
  const field = (group ? '群聊' : '') + '分身' + direction.setting + '：'
  if (previous.split('\n').includes(field + direction.content)) return previous
  const retained = previous.split('\n').filter(line => !line.startsWith(field))
  return [...retained, field + direction.content].join('\n').trim()
}
