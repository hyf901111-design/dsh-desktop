import { beijingSeconds } from '../../shared/theater-talks'
import { allowsAthenaApp } from '../../../packages/dsh-research-task-runtime/athena-intent.js'
import { chineseNumber, spokenDuration, talkLength, theaterDirection, theaterTimes } from './theater-direction'

export type TheaterBrief = {
  title?: string
  pages: number
  startsAt: string
  endsAt: string
  noteRange?: [number, number]
  targetSeconds?: number
}

const count = (s: string) => Number(/^\d+(?:\.\d+)?$/u.test(s) ? s : chineseNumber(s))
const newSlides = /(?:新建|新做|新写|创建|做成|做出|生成|制作|创作|帮我做|create|make|build)[^。！？；\n]{0,100}(?:演示文稿|幻灯片|ppt|slides?|presentation)|(?:演示文稿|幻灯片|ppt|slides?|presentation)[^。！？；\n]{0,20}(?:新建|创建|制作|新做|生成)/iu

export function wantsTheaterDeck(text: string) {
  const instruction = text.normalize('NFKC').replace(/《[^》]*》|「[^」]*」|“[^”]*”|"[^"]*"/gu, '')
    .replace(/(?:做|写|设计|准备)\s*(?:一?[份个套张]|(?=(?:[一二两三四五六七八九十\d]+\s*[页张]|ppt|幻灯片|演示文稿)))/giu, '制作')
  return theaterDirection(text) === 'present' && newSlides.test(instruction) &&
    allowsAthenaApp(instruction, 'presentation', 'write')
}

// Only human-supplied titles and times may cross into the booking. The model
// supplies prose, never a scheduling decision, document ID, or account scope.
export function theaterBrief(text: string, now = Date.now()): TheaterBrief | undefined {
  if (!wantsTheaterDeck(text)) return
  const times = theaterTimes(text, now)
  if (!times) return
  const quoted = [...text.matchAll(/《([^》\n]+)》/gu)].map(m => m[1]!.trim())
  const unique = [...new Set(quoted)]
  // Separate talk/deck titles and additional, independent actions still use
  // the general multi-application path.
  const s = text.normalize('NFKC').replace(/《[^》]*》|「[^」]*」|“[^”]*”|"[^"]*"/gu, '')
  if (unique.length > 1 || /(?:通知听众|邀请|发给|发送给|发到群|转发|联网|上网|搜[索寻]|检索|知识库|已有的?|现有的?|用之前|照着|复用)/u.test(s)) return
  const title = unique[0] || /(?:标题|题目|主题|题为|名为|关于|围绕|以)\s*(?:是|为|叫|[：:])?\s*[“「"]([^”」"\n]+)[”」"]/u.exec(text)?.[1]?.trim()
  if (title && [...title].length > 60) throw Error('请将演讲标题缩短到 60 字以内。')
  const n = /(\d+|[一二两三四五六七八九十]{1,3})\s*(?:页|张(?:幻灯片)?|slides?\b)/iu.exec(s)
  const pages = n ? count(n[1]!) : 3
  if (!Number.isInteger(pages) || pages < 1 || pages > 30) throw Error('请指定 1 至 30 页的演示文稿。')
  const range = /(\d+)\s*(?:到|至|[-–—~])\s*(\d+)\s*(?:个)?字/u.exec(s)
  const noteRange: [number, number] | undefined = range ? [Number(range[1]), Number(range[2])] : undefined
  if (noteRange && (noteRange[0] < 1 || noteRange[1] < noteRange[0] || noteRange[1] > 24000))
    throw Error('请核对每页演讲者备注的字数范围。')
  const duration = spokenDuration.exec(s) ?? (noteRange ? null : talkLength.exec(s))
  const targetSeconds = duration ? count(duration[1]!) * (duration[2] === '小时' ? 3600 :
    duration[2]!.startsWith('分') ? 60 : 1) + (duration[2] === '分半' ? 30 : 0) : undefined
  const slot = beijingSeconds(times.endsAt) - beijingSeconds(times.startsAt)
  if (beijingSeconds(times.startsAt) <= now / 1000) throw Error('指定的演讲开始时间已过，请提供新的时段。')
  if (targetSeconds !== undefined && (!targetSeconds || targetSeconds > slot || targetSeconds / pages * 5 > 24000))
    throw Error('朗读时长与页数或预约时段不匹配，请核对。')
  // A single start plus a duration also defines the booked window. Allow
  // enough time for the projector, synthesis and page turns within that window.
  const budget = Math.min(slot - 6 - pages * 3, Math.floor(slot * .88))
  if (budget < 1 || noteRange && noteRange[0] * pages > budget * 5)
    throw Error('预约时段不足以放映并读完这份文稿，请延长时段或减少内容。')
  return { ...times, title, pages, noteRange, targetSeconds: targetSeconds && Math.min(targetSeconds, budget) }
}

export function theaterWritingGuide(brief: TheaterBrief) {
  const { title, pages, targetSeconds, noteRange } = brief
  const slot = beijingSeconds(brief.endsAt) - beijingSeconds(brief.startsAt)
  const suggested = Math.max(10, Math.min(65, Math.floor((slot - 6 - pages * 2) * 4 / pages)))
  const length = targetSeconds ? Math.round(targetSeconds * 5 / pages) : noteRange ?
    Math.round((noteRange[0] + noteRange[1]) / 2) : suggested
  return [
    title ? '文稿与演讲同名，题目是' + JSON.stringify(title) + '。' :
      '从主人指令中逐字提取演讲主题填入 title。没有明确主题时只询问，不猜题目。',
    '请创作恰好 ' + pages + ' 页。每页有简洁的 heading、投影正文 text 和逐字朗读的 notes，三者均为纯文本。',
    '封面标题用原题，正文一句话点明核心观点。后续页标题说清结论，正文写两三句具体做法或例子，以换行分隔。末页给出行动建议。标题不超过 26 字，正文每页尽量在 65 字内。',
    '备注要连贯自然、内容具体，直接说给观众听。开场切入主题，末页自然收尾。禁止加入时长承诺、时间戳、操作提示、Markdown 或舞台指令。预约时段与实际朗读时长分开。',
    noteRange ? '每页备注严格限 ' + noteRange[0] + ' 到 ' + noteRange[1] + ' 字（含标点）。' : '',
    '每页备注写约 ' + length + ' 个汉字（含标点）。' + (targetSeconds ? '目标朗读 ' + targetSeconds + ' 秒，全稿合计约 ' + Math.round(targetSeconds * 5) + ' 字。' : ''),
  ].join('\n')
}
