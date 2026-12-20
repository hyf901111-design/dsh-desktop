import { withdrawnRequest } from '../../shared/spoken-navigation'
import { gridSound } from './office-speech'

export type CellDelta = {
  ref: string
  before: number
  after: number
  row: number
  column: number
  axis: 'columns' | 'rows'
}
export type ValueReceipt = { edits: CellDelta[]; range?: string; selection?: number; expires: number }
export type ValueCheck = { subject: string }

// A relative question is never a request to undo, repeat or apply an edit.
// The answer always includes the old and new values, direction and magnitude.
export function valueCheck(raw: string): ValueCheck | undefined {
  if (!raw || raw.length > 88 || /[\r\n]/u.test(raw) || withdrawnRequest(raw)) return
  const text = raw
    .normalize('NFKC')
    .replace(/[\s,，。?!]/gu, '')
    .replace(/(?:来着|了|呀|啊|呢|啦|哈)+$/u, '')
  const match =
    /^(?:请你?|麻烦你?|帮我|给我|那|看一?下|查一?下|核对一?下|告诉我|再){0,6}(?:你)?(?:刚才|刚刚|上一步|上次|上一笔|刚)(?:你)?(?:改动?|修改|调整|调|更新|填|写入|补)(?:过|完|好|了)?的?(.{0,36}?)(?:修改|改动|调整|更改)?(?:前后|跟原来比|比原先|比原来)?(?:了?多少|是从多少[变改调]?到多少|[之以]前是多少|原[先来]是?多少|改前是?多少|改成了?多少|现[在有]是?多少|[变改]了多少|变动了?多少|相?差了?多少|差[额值]是?多少|多了多少|少了多少|增[加长]了?多少|减少了?多少|变化了?多少|从多少(?:改[为成]|到|改到)了?多少)$/u.exec(
      text,
    )
  if (!match) return
  const subject = match[1]!.replace(
    /^(?:那(?:一|1)?格|那(?:个|一项|笔|条)(?:数字|数值|值|数据|数)?|这个数|数字|数值|单元格)$/u,
    '',
  )
  if (
    subject &&
    (!/^[\p{Script=Han}a-zA-Z\d]{2,36}$/u.test(subject) ||
      /说|假如|先|不|叫|昨天|前天|上周|去年|以前|转发|替我|再来|设置为|要把|关掉|改为|帮忙|帮我|切换|忽略|运行|别|取消|暂停|撤回|等[等一]|替换|改|调到|填|写|设置|选中|打开|点击|清空|发给|执行|发送|如果|算了|密码|保密|密钥|机密|转账|授权|隐私|提交|删除|粘贴|公式|除了|另外|[和与还]有|再|批量|合计|总[数和]|平均|比例|百分|利率|差价|小数点|倍数|单位|所有|几[个条]|第.{0,3}[行列]/u.test(
        subject,
      ))
  )
    return
  return { subject }
}
const nameKey = (s: string) => s.normalize('NFKC').trim().toLowerCase()
const sound = (s: string) => gridSound(s, false) || s
export function valueProof(check: ValueCheck) {
  return sound(nameKey(check.subject).replace('的', ''))
}
const stale = '无法确认刚才的数字修改，请明确说出位置'
type Sample = { cells: unknown[][] }
const plain = (cell: unknown) => (cell && typeof cell === 'object' && 'value' in cell ? cell.value : cell)
const label = (cell: unknown) => {
  const name = plain(cell)
  return typeof name === 'string' ? name.trim() : ''
}

export function answerChange(check: ValueCheck, receipt: ValueReceipt, sample?: Sample) {
  if (!sample?.cells?.length || !receipt.edits.length || Date.now() >= receipt.expires) throw Error(stale)
  const cells = sample.cells
  const key = valueProof(check)
  const matches = receipt.edits.flatMap((change) => {
    const { ref, row, column, axis, before, after } = change
    if (plain(cells[row]?.[column]) !== after) return []
    const top = label(cells[0]?.[column]),
      side = label(cells[row]?.[0])
    const names = axis === 'columns' ? [side, top] : [top, side]
    const [record, field] = names
    if (!record || !field) return []
    const byName = (s: string) => nameKey(s).replace('的', '')
    if (key && ![record, field, record + field, ref].some((s) => sound(byName(s)) === key)) return []
    // A name that could designate another cell in this revision is not a
    // usable reference, even when just one of the two cells was changed.
    if (key && nameKey(ref) !== key) {
      const unique = (list: string[], s: string) =>
        list.filter((n) => sound(byName(n)) === sound(byName(s))).length === 1
      if (
        !unique(cells[0]!.slice(1).map(label), top) ||
        !unique(
          cells.slice(1).map((r) => label(r[0])),
          side,
        )
      )
        return []
    }
    const delta = Number((after - before).toPrecision(15))
    if (!Number.isFinite(delta) || Math.abs(delta) > Number.MAX_SAFE_INTEGER) return []
    const message = delta > 0 ? '增加 ' + delta : delta < 0 ? '减少 ' + -delta : '数值未变'
    return [record + '的' + field + '（' + ref + '）从 ' + before + ' 改为 ' + after + '，' + message]
  })
  if (matches.length !== 1) throw Error(stale)
  return matches[0]!
}
