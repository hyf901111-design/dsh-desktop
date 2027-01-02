import type { TheaterBrief } from '../messaging/theater-authoring'
import { beijingSeconds } from '../../shared/theater-talks'
import { designTheaterPage } from './brief-layout'
import { authoredPresentationPage, blankDeck, presentationParagraphs, presentationSpeakerNotes } from './store'

const normal = (text: string) => text.normalize('NFKC').toLowerCase()
const length = (s: string) => Array.from(s).length
// Reject promises about this talk, not ordinary examples like “会前用三分钟列议题”.
const durationClaim = /(?:接下来|下面|今天(?:这场)?|(?:本次|这次|这场|我的|今天的)(?:演讲|分享|发言)|我(?:们)?(?:今天)?(?:会|将|要|想|打算|准备)?(?:讲|说|花|用|占用)|占用大家|演讲时长|全程)(?:约|大概|大约|只需|仅需|共|需要|一共|持续|为|的|预计|将|会|只|用|花|时间|是|讲|分享|时长|[,，\s]){0,10}[零一二两三四五六七八九十百半\d.]+\s*(?:分钟|分半|秒钟?|小时)/u

function field(value: unknown, label: string, max: number) {
  if (typeof value !== 'string' || !value.trim() || length(value) > max ||
      /[\p{Cs}\p{Bidi_Control}\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value))
    throw Error(label + '需要 1 至 ' + max + ' 个纯文本字符。')
  return value.trim().replace(/\r\n?/gu, '\n').replace(/\n+/gu, '\n')
}

// The default Chinese voices read about five characters per second. Treat
// Latin words as syllable groups and display only an estimate, never a promise.
export function narrationSeconds(notes: string[]) {
  const units = notes.map(s => s.replace(/\s+/gu, '').replace(/[A-Za-z]+/gu,
    word => '字'.repeat(Math.max(1, Math.ceil(word.length / 3)))))
  return Math.max(1, Math.round(length(units.join('')) / 5))
}

export function composeTheaterDeck(brief: TheaterBrief, instruction: string, input: Record<string, unknown>) {
  const title = field(brief.title ?? input.title, '演讲标题', 60)
  if (!normal(instruction).includes(normal(title)) || /[\p{Cc}\u2028\u2029]/u.test(title))
    throw Error('请使用主人消息中逐字出现的演讲主题。')
  const { slides } = input
  if (!Array.isArray(slides) || slides.length !== brief.pages)
    throw Error('请一次提交完整的 ' + brief.pages + ' 页，每页包含 heading、text 和 notes。')
  const deck = blankDeck(title)
  const notes: string[] = []
  const problems: string[] = []
  deck.slides = slides.map((s, i) => {
    const page = '第 ' + (i + 1) + ' 页'
    const heading = i ? field(s?.heading, page + '标题', 60) : title
    const body = field(s?.text, page + '正文', 260)
    const note = field(s?.notes, page + '备注', 24000)
    if (durationClaim.test(note)) problems.push(page + '去掉开场或收尾的时长承诺，直接讲内容')
    if (brief.noteRange && (length(note) < brief.noteRange[0] || length(note) > brief.noteRange[1]))
      problems.push(page + '备注现有 ' + length(note) + ' 字，请调整到 ' + brief.noteRange.join('–') + ' 字')
    if (notes.includes(note)) problems.push(page + '备注重复，请针对本页单独撰写')
    notes.push(note)
    const slide = authoredPresentationPage(heading, body)
    slide.remark = presentationParagraphs(note)
    designTheaterPage(slide, i, slides.length, heading, body)
    return slide
  })
  const seconds = narrationSeconds(notes)
  const slot = beijingSeconds(brief.endsAt) - beijingSeconds(brief.startsAt)
  const target = brief.targetSeconds
  if (target && Math.abs(seconds - target) > Math.max(2, target * .12))
    problems.push('全稿估计朗读 ' + seconds + ' 秒，目标 ' + target + ' 秒，请调整到约 ' + Math.round(target * 5) + ' 个汉字')
  if (seconds + 5 + slides.length * 2 > slot)
    problems.push('加上投影和换页准备时间会超出时段，请缩短讲稿或请主人延长预约')
  if (problems.length) throw Error(problems.slice(0, 6).join('。') + '。')
  if (presentationSpeakerNotes(deck).some((note, i) => note !== notes[i])) throw Error('请检查备注中的格式字符。')
  return { deck, seconds }
}
