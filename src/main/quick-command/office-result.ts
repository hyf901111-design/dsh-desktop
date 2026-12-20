import type { OfficeReference } from './office-reference'
import type { WorkDocument } from './workspace-document'
import { names } from './workspace-fields'
import { styleAnswer } from './workspace-presentation'

const missing = '未能核对所指对象，请停在可见的单个单元格或文本框内'
const clean = (s: unknown) =>
  String(s ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu, ' ')
    .trim()
function quote(s: unknown) {
  const text = clean(s)
  return text ? '“' + text.slice(0, 100) + (text.length > 100 ? '…' : '') + '”' : '空白'
}

// No document content or pointer data is sent to a language model on
// this path. Bind the object to the current native capability result.
// Only a single verified scalar or text field is permitted to change.
export function officeResult(doc: WorkDocument, ref: OfficeReference, instruction: string) {
  const spot = doc.position.spot
  if (!spot || ref.mode !== doc.mode || doc.missing) throw Error(missing)
  if (ref.mode === 'spreadsheet') {
    const tab = doc.view.sheets?.[0]
    const sample = tab?.samples?.[0]
    if (
      !tab ||
      tab.sheetId !== spot.unit ||
      sample?.range !== spot.key ||
      sample.cells?.length !== 1 ||
      sample.cells[0]?.length !== 1 ||
      doc.position.range !== spot.key
    )
      throw Error(missing)
    const cell = sample.cells[0][0]
    const value = cell && typeof cell === 'object' ? cell.value : cell
    const formula = cell?.formula
    if (ref.value === undefined) {
      const show =
        spot.key +
        '，' +
        (formula
          ? '公式 ' + quote(formula) + (value != null ? '，结果 ' + quote(value) : '')
          : '内容 ' + quote(value) + (/公式/u.test(instruction) ? '，没有公式' : ''))
      return { answer: show }
    }
    if (formula) throw Error(spot.key + ' 已有公式，未用普通值覆盖')
    if (cell?.format?.numberFormat && /[%年月日时分秒]|yy|dd|hh|mm/iu.test(cell.format.numberFormat))
      throw Error('这个单元格使用特殊的数字格式，请明确单位后按地址操作')
    return { operations: [{ op: 'write', sheetId: spot.unit, range: spot.key, cells: [[ref.value]] }] }
  }
  const [alias, page] = [...doc.pages][0] ?? []
  if (
    !page ||
    !alias ||
    doc.pages.size !== 1 ||
    page.id !== spot.unit ||
    !page.elements.length ||
    page.elements.some((item) => item.id !== spot.key)
  )
    throw Error(missing)
  const fields = page.elements.filter((item) => !ref.role || item.role === ref.role)
  if (!fields.length) throw Error('所指文本框的实际角色与口述不符，请核对后再说')
  if (ref.value === undefined) {
    const text = fields.map((el) => (names[el.role] ?? '文本框') + ' ' + quote(el.text)).join('。')
    const style = styleAnswer(doc, '当前页' + instruction)
    return { answer: ('第 ' + alias.slice(1) + ' 页，' + text + (style ? '。' + style : '')).slice(0, 320) }
  }
  const first = fields[0]!
  if (
    fields.length !== 1 ||
    !first.style ||
    !first.role ||
    first.locked ||
    first.selectedText ||
    first.text.includes('\n') ||
    typeof ref.value !== 'string'
  )
    throw Error('请指定一个可编辑的单行标题或正文，未替换整个文本框')
  return {
    operations: [
      { op: 'text', slideId: alias, elementId: alias + 'E' + (page.elements.indexOf(first) + 1), text: ref.value },
    ],
  }
}
