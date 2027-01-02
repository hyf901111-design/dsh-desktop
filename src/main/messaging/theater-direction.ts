import { beijingInput, beijingSeconds } from '../../shared/theater-talks'

export type TheaterDirection = 'reserve' | 'present' | 'cancel' | 'query'

// Only first-party, newly authored text reaches this check. The model may
// resolve arguments but cannot turn a lookup or quoted example into a booking.
export function theaterDirection(raw: string): TheaterDirection | undefined {
  // A quoted topic can itself be a question or contain a clock, but cannot
  // grant permission to book, speak, or cancel.
  const text = raw.normalize('NFKC').trim().replace(/《[^》\n]*》/gu, '《》')
    .replace(/((?:标题|题目|主题|题为|名为|关于|围绕)\s*(?:是|为|叫|:)?\s*)[“「"][^”」"\n]+[”」"]/gu, '$1《》')
  if (!/(?:剧院|演讲|讲台|theat(?:er|re)|speech)/iu.test(text) ||
      /(?:^|\n)\s*>|[\x60]|^(?:请|帮我)?(?:转发|引用|翻译|复述|示例|例如|比如|假如|如果|假设|解释|写一段|说明|起草|模拟)|(?:以下是|仅供参考|如何|怎么|能否|可否|是否|可以吗|怎么办|不要|别再|先别|别预约|别取消|不准|不想|不预约|不取消|先不|不必|请勿|不用|禁止|暂不|别帮|不许|do not|don't|how to|what if)/iu.test(text)) return
  const instruction = text.replace(/[“「『"][^”」』"]*[”」』"]/gu, '')
  if (!/剧院|讲台|theat(?:er|re)/iu.test(instruction) &&
      (!/演讲|speech/iu.test(instruction) || /演讲稿|演讲词|演讲材料|演讲备注/u.test(instruction))) return
  if (/(?:取消|撤销|撤回|停止|终止|cancel|stop)/iu.test(instruction) && !/(?:是否|能不能|了吗|了没|[?])/u.test(text)) return 'cancel'
  if (/(?:查看|看看|查一下|查询|查下|列出|有哪些|什么时候|进度|状态|成功了|预约了|了吗|了没|[?]|list|status)/iu.test(instruction) &&
      !/(?:再|并|然后|之后|并且|后|并帮我)(?:帮我|给我)?(?:预约|预订|安排|代讲)/u.test(instruction)) return 'query'
  if (/(?:预约|预订|预定|约一[场个下]|约个|安排|排一场|代讲|替我讲|帮我讲|book|reserve|schedule)/iu.test(instruction))
    return /(?:仅预约|只预约|只需预约|只订|只预订)/u.test(instruction) ? 'reserve' :
      /(?:自动|代讲|自己去|你去讲|替我讲|帮我讲|播放|放映|朗读|讲解|上台|讲完|宣讲|你来讲|你讲|TTS|备注|narrate|present it)/iu.test(instruction) ? 'present' : 'reserve'
  if (/(?:排期|日程|任务|记录|我的演讲|场次|时间表|program)/iu.test(instruction)) return 'query'
}

const norm = (s: string) => s.normalize('NFKC').trim().toLowerCase()
export function chineseNumber(value: string) {
  const parts = value.replace('两', '二').split('十')
  const digit = (n?: string) => n ? '零一二三四五六七八九'.indexOf(n) : 0
  return String(parts.length === 1 ? digit(parts[0]) : (digit(parts[0]) || 1) * 10 + digit(parts[1]))
}
const clock = /(凌晨|早上|上午|中午|下午|晚上|晚)?\s*(\d{1,2})(?::(\d{1,2})|(?:点|时(?!长|间))(?:(\d{1,2})分?|半)?)/gu

export function theaterClarification(text: string, direction?: TheaterDirection) {
  if (!direction || direction === 'query' || direction === 'cancel') return
  if (!theaterTimes(text, Date.now())) return '请补充演讲日期和北京时间的起止时间或时长，以及演讲主题。' +
    (direction === 'present' ? '请同时告诉我 PPT 的完整标题。若要新做一份，请说明主题和内容要求。' : '') + '目前还没有预约。'
}

export function theaterTimes(text: string, now: number) {
  const input = norm(text).replace(/《[^》]*》|「[^」]*」|“[^”]*”|"[^"]*"/gu, '')
    .replace(/今晚|明晚|今早|明早/gu, s => s[0] + '天' + (s[1] === '晚' ? '晚上' : '早上'))
    .replace(/[一二两三四五六七八九十0-9]+点(?=建议|要点|经验|做法|原则|原因|技巧|注意)/gu, '')
    .replace(/([零一二两三四五六七八九十0-9])\s+(?=点|时|分钟|小时)/gu, '$1')
    .replace(/[零一二两三四五六七八九十]{1,3}(?=点|分钟|小时)/gu, chineseNumber)
  const today = beijingInput(now / 1000).slice(0,10)
  const day = beijingSeconds(today + 'T00:00')
  const relative = /今天|今日|明天|明日|后天|today|tomorrow/u.exec(input)?.[0]
  const week = /(下下|下|本|这)?(?:周|星期|礼拜)([一二三四五六日天])/u.exec(input)
  const date = /(?:(\d{4})[-年/.])?(\d{1,2})[-月/.](\d{1,2})(?:日|号)?/u.exec(input)
  let startDay = NaN
  if (relative) startDay = day + (relative === '后天' ? 2 : /明|tomorrow/u.test(relative) ? 1 : 0) * 86400
  else if (date) startDay = beijingSeconds([date[1] || today.slice(0,4), date[2]!.padStart(2,'0'), date[3]!.padStart(2,'0')].join('-') + 'T00:00')
  else if (week) {
    const weekday = (new Date(today).getUTCDay() + 6) % 7
    const diff = '一二三四五六日'.indexOf(week[2]!.replace('天','日')) - weekday
    startDay = day + 86400 * (diff + (week[1] === '下下' ? 14 : week[1] === '下' || !week[1] && diff < 0 ? 7 : 0))
  }
  const times = [...input.matchAll(clock)]
  if (!Number.isFinite(startDay) || !times[0] || times.length > 2) return
  const minutes = (time: RegExpMatchArray, pm = false) => {
    let h = Number(time[2])
    if ((time[1] ? /下午|晚上|晚|中午/u.test(time[1]) : pm) && h < 12) h += 12
    const m = time[0].endsWith('半') ? 30 : Number(time[3] || time[4] || 0)
    return h > 23 || m > 59 ? NaN : h * 60 + m
  }
  const start = minutes(times[0])
  // With both endpoints supplied, a separate speaking target (e.g. a
  // one-minute speech in a five-minute slot) does not redefine the booking.
  const durationText = times[1] ? input.replace(spokenDuration, '').replace(talkLength, '') : input
  const duration = /(\d+(?:\.\d+)?)\s*(分钟|小时|minutes?|hours?)|半小时/u.exec(durationText)
  const length = duration?.[0] === '半小时' ? 30 : duration ? Number(duration[1]) * (/小时|hour/u.test(duration[2]!) ? 60 : 1) : undefined
  const end = times[1] ? minutes(times[1], start >= 720) : start + (length ?? NaN)
  if (!Number.isInteger(end) || !(end > start) || length !== undefined && end !== start + length) return
  return { startsAt: beijingInput(startDay + start * 60), endsAt: beijingInput(startDay + end * 60) }
}

export const spokenDuration = /(?:朗读|演讲(?:时长)?|讲解|口播|讲稿|发言|总共讲|讲|控制在|用时|说)(?:大约|约|共计|总计|大概|控制在|时长|时间|为|在|用|一共|共|只|不超过|\s){0,8}(\d+(?:\.\d+)?|[一二两三四五六七八九十]{1,3})\s*(分钟|分半|秒钟?|小时)/u
export const talkLength = /(\d+(?:\.\d+)?|[一二两三四五六七八九十]{1,3})\s*(分钟|分半|秒钟?|小时)\s*的?\s*(?:演讲|讲稿|发言|分享|口播)/u

// A complete, unambiguous request for an existing deck can run without a
// planning model. Compound authoring requests still use the client tool loop.
export function directTheaterBooking(text: string, direction: TheaterDirection, now = Date.now()) {
  if (direction !== 'present' && direction !== 'reserve') return
  const input = norm(text)
  const names = [...text.matchAll(/《([^》\n]+)》/gu)]
  if (names.length !== 1 || !/^(?:请你?|麻烦你?|帮我|替我|给我|你|去|到|在|为我|先|方达剧院|小镇|\s)*(?:预约|预订|预定)/u.test(input) ||
      !input.includes('方达剧院') || /新建|创[作建]|生成|制作|做一|帮我做|补充|修改|写|发给|通知|邀请|先|如果|假如|能不能|是否|条件|不要|[?]/u.test(input)) return
  if (direction === 'present' && (!/同名\s*(?:ppt|演示文稿|幻灯片)/u.test(input) || !/备注|tts/u.test(input))) return
  if (direction === 'reserve' && /ppt|幻灯片|演示文稿/u.test(input)) return
  const times = theaterTimes(text, now)
  const title = names[0]![1]!.trim()
  if (!times || !title) return
  return { action: 'reserve', title, ...times, ...(direction === 'present' && { deckTitle: title }) }
}

export function validateTheaterRequest(direction: TheaterDirection, text: string, args: Record<string, unknown>, now = Date.now()) {
  const { action, title, deckTitle, startsAt, endsAt } = args
  if (action === 'status' || action === 'list') return
  if (action === 'cancel' && direction === 'cancel') return
  if (action !== 'reserve' || (direction !== 'reserve' && direction !== 'present'))
    throw Error('请由主人明确指定要预约、代讲或取消的演讲。')
  const input = norm(text)
  const explicit = (name: unknown) => typeof name === 'string' && !!name.trim() && input.includes(norm(name))
  if (!explicit(title)) throw Error('请使用主人指定的演讲标题。')
  if (direction === 'present' ? !explicit(deckTitle) : deckTitle !== undefined)
    throw Error('代讲需要主人明确指定演示文稿标题和播放要求，不能改为仅预约。')
  const times = theaterTimes(text, now)
  if (!times || times.startsAt !== startsAt || times.endsAt !== endsAt)
    throw Error('请核对演讲日期和北京时间的开始时间、结束时间或时长。')
}
