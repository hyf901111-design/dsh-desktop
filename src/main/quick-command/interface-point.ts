import {
  interfaceFields,
  type ControlSelection,
  type InterfaceChange,
  type InterfaceField,
  type InterfaceProbe,
} from '../../shared/command-interface'
import type { GuideSlot } from '../../shared/command-guide'
import { pinyin } from 'pinyin-pro'
import { pointingWords } from './spoken-pointing'
import { guideReference } from './guide-intent'
import type { InterfaceCommand } from './interface-native'

const fields = Object.keys(interfaceFields) as InterfaceField[]
// Both the observed value and options come from a closed enumeration.
// Never read a field's content, the page's labels or the text of a row.
export function controlDescription(slot: GuideSlot, control?: ControlSelection) {
  if (!control || slot.area !== 'center' || !fields.includes(control.field)) return ''
  const { field, selected, options } = control
  if (slot.name !== field && !slot.name.startsWith(field + '.')) return ''
  const labels: Record<string, string> = interfaceFields[field]
  if (
    !options.includes(selected) ||
    options.length > Object.keys(labels).length ||
    new Set(options).size !== options.length ||
    options.some((s) => !Object.hasOwn(labels, s))
  )
    return ''
  return '当前为' + labels[selected] + '，可选' + options.map((v) => labels[v]).join('、')
}

// A spoken value, never an inferred click. A reference can only restrict
// a fully specified, reversible view choice from the existing UI contract.
export function pointedChoice(raw: string) {
  if (raw.length > 90) return
  const s = pointingWords(raw.normalize('NFKC').replace(/[\s,。！!]/gu, ''))
  const kind = guideReference(s)
  if (!kind || kind === 'ambiguous') return
  const m =
    /^(?:来|嗯|好[的了]?|那|现在|接下来|再|就|请你?|麻烦你?|帮我|给我|你|把|将){0,7}(?:(?:我|我的)?(?:鼠标|光标|指针)(?:现在|正好|目前|正在|正)?(?:指[着向到]?|停[着在]|悬停在|下面|底下)|(?:刚才你?|刚刚你?|你刚才|你刚刚|之前你?)(?:给我|帮我)?(?:圈|标|指)(?:出|出来|起来|过|了|着)?)(?:的)?(?:这|那)?(?:一?个)?(下拉框|下拉菜单|筛选框|按钮|选项卡?|控件|标签页?|分类|页签)?(?:帮我|给我)?(?:换[成为到]|改[成为]|设[成为]|设置[成为]|切[换]?到|调[成为到]|选[择成中]?)([\p{Script=Han}a-zA-Z]{1,9}?)(?:吧|哈|一下|就行了?|谢谢)?$/u.exec(
      s,
    )
  if (!m) return
  const heard = m[2]!
  const found: {change: InterfaceChange; label:string}[] = []
  for (const field of fields) {
    for (const [key, label] of Object.entries(interfaceFields[field])) {
      // A long, closed label with identical Mandarin syllables *and tones*
      // can be a transcription variant. No edit distance, open-ended names,
      // phonetic verbs, short alternatives or guessed words.
      if (
        label.toLowerCase() !== heard.toLowerCase() &&
        !(
          label.length >= 4 &&
          label.length === heard.length &&
          /^\p{Script=Han}+$/u.test(label + heard) &&
          pinyin(label, { toneType: 'num' }) === pinyin(heard, { toneType: 'num' })
        )
      )
        continue
      if ((m[1] === '下拉框' || m[1] === '下拉菜单') && field !== 'type') continue
      if (m[1] && /按钮|标签|分类|页签/u.test(m[1]) && field === 'type') continue
      found.push({ change: { field, value: key } as InterfaceChange, label })
    }
  }
  if (found.length === 1) return { kind,...found[0]! } as const
}

const stale = '没有确认当前指向的控件和选项，请重新指定'
export async function applyPointedChoice(
  request: InterfaceCommand,
  probe: InterfaceProbe,
  signal: AbortSignal,
  check: () => void,
) {
  const first = pointedChoice(request.text)
  const second = request.local ? pointedChoice(request.local) : first
  if (
    request.readOnly ||
    !first ||
    !second ||
    first.kind !== second.kind ||
    first.change.field !== second.change.field ||
    first.change.value !== second.change.value ||
    (request.local && !request.heardAt)
  )
    throw Error(stale)
  const { field, value } = first.change
  const requirePoint = { kind: first.kind, heardAt: request.heardAt ?? Date.now() }
  const view = await probe({}, signal)
  check()
  if (
    view.busy ||
    field === 'search' ||
    !view.fields[field]?.includes(value) ||
    (request.binding && request.binding.mode !== view.surface)
  )
    throw Error(stale)
  // A read-only hint token is never used here, even for a follow-up.
  const after = await probe({ token: view.token, change: first.change, requirePoint }, signal)
  check()
  if (after.surface !== view.surface || after.busy || after.selected?.[field] !== value)
    throw Error('没有核实更改后的选项，请检查当前筛选')
  return (
    (view.selected?.[field] === value ? '当前已是' : '已选择') +
    first.label +
    (after.facts.count ? '。' + after.facts.count : '')
  )
}
