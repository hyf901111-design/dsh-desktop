import { pinyin } from 'pinyin-pro'
import { sameLabel } from './interface-sounds'

// Ground a noun in this inspection before parsing properties. For
// instance, "height" or "status" in a card title is data, not a field
// request. The symbol never comes from the utterance or a caption.
export const objectSlot = '◉'
export type ObjectPhrase<T> = { frame: string; subjects: T[]; literal: boolean; continuous: boolean; corroboration?:string }
const compact = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[\s,，。!！、]/gu, '')
    .toLowerCase()
const excluded =
  /[◉\p{C}<>]|删除|密码|验证[码号]|转账|密钥|付款|取消|输入|不对|不要|算了|^(?:刚才|刚刚|上一[次步]|当前|现在|选中|这[些个张]|那[些个张]|第一|最后|最[大小前后高低]|[上下左右][上下左右边方侧面角]|[上中下]一?[排行]|[上下]面|第.{1,3}[个张号项])/u
const quoted = (s: string) => s.replace(/[“「《"'‘]◉[”」》"'’]/gu, objectSlot)
type Hit = { index: number; end: number; slot: number }

// Never guess from a truncated collection. Keep the resolver per inspection;
// labels, indices, and approximate matches are not cross-turn handles.
export function sceneObjects<T>(items: readonly T[], title: (v: T) => string | undefined) {
  const labels = items.map((item) => {
    const label = title(item)
    if (!label || label.length > 90 || excluded.test(label)) return ''
    const name = compact(label)
    return name.length >= 2 && name.length <= 48 && !/[“”"'《》「」]|^\d+$/u.test(name) ? name : ''
  })
  function literal(text: string): Hit[] {
    const hits: Hit[] = []
    for (let slot = 0; slot < labels.length; slot++) {
      const key = labels[slot]
      if (!key) continue
      let i = text.indexOf(key)
      while (i !== -1) {
        hits.push({ slot, index: i, end: i + key.length })
        if (hits.length > 64) throw Error('匹配的名称过多，请缩小范围')
        i = text.indexOf(key, i + key.length)
      }
    }
    hits.sort((a, b) => a.index - b.index || b.end - a.end)
    const kept: Hit[] = []
    for (const hit of hits) {
      const prev = kept.at(-1)
      if (!prev || prev.end <= hit.index) {
        kept.push(hit)
        continue
      }
      // A shared substring inside a complete title is not a separate
      // subject. A duplicate title, crossing span or ambiguous role is.
      const tail = text.slice(hit.end, prev.end)
      if (
        hit.end > prev.end ||
        (hit.index === prev.index &&
          (!tail ||
            /^(?:和|跟|与|以及|的?(?:这|那)[一1]?[个张项块]|(?:的|这个|这张|那个|那张)?(?:卡片?|组件|任务|插件|技能|应用|的|宽度|高度)$)/u.test(
              tail,
            )))
      )
        throw Error('没有唯一对应的名称，请明确对象或位置')
    }
    return kept
  }
  // A second on-device hearing can corroborate *inspections* of an
  // already named item. The primary must cite the complete title. No
  // phonetic edit, inferred title or partial-word edit can use this path.
  function resolve(raw: string, primary?: ObjectPhrase<T>): ObjectPhrase<T> | undefined {
    if (!raw || raw.length > 158 || raw.includes(objectSlot) || items.length > 1000) return
    const text = compact(raw)
    const hits = literal(text)
    let corroboration:string|undefined
    let exact = !/[0-9零一二三四五六七八九十百千][,，。！!、]+[0-9零一二三四五六七八九十百千]/u.test(raw)
    if (!hits.length && primary?.literal && primary.subjects.length === 1 && items.length <= 80 && text.length <= 74) {
      const slot = items.indexOf(primary.subjects[0]!)
      const name = labels[slot]
      if (!name || !/^\p{Script=Han}{2,15}$/u.test(name) || labels.filter((t) => sameLabel(name, t)).length !== 1)
        return
      for (let i = 0; i + name.length <= text.length; i++) {
        if (!sameLabel(name, text.slice(i, i + name.length))) continue
        if (hits.length) return
        hits.push({ slot, index: i, end: i + name.length })
        const heard = text.slice(i, i + name.length)
        if (
          exact &&
          name.length >= 3 &&
          name.length <= 12 &&
          !excluded.test(heard) &&
          !/取消|撤|算了|别|不|停|等一下|如果|说|没有|发送|安全|确认|命令|打开|关闭|修改|指令|不要/u.test(
            heard + name,
          ) &&
          raw.includes(heard) &&
          pinyin(heard) === pinyin(name)
        )
          corroboration = heard
        exact = false
      }
    }
    if (!hits.length || hits.length > 6) return
    let continuous = true
    let at = 0,
      frame = ''
    const subjects: T[] = []
    for (const hit of hits) {
      frame += text.slice(at, hit.index) + objectSlot
      at = hit.end
      const subject = items[hit.slot]!
      // Normalization can match a caption split by a pause for
      // reading. Don't make a write target by erasing punctuation.
      const canonical = title(subject)?.normalize('NFKC').replace(/\s+/gu, '').toLowerCase()
      const phrase = raw.normalize('NFKC').replace(/\s+/gu, '').toLowerCase()
      if (!canonical || canonical !== labels[hit.slot]) exact = false
      else if (!phrase.includes(canonical)) {
        // The cloud may delimit segments *within* a proper name.
        // Allow only punctuation between Han characters and require
        // unbroken evidence from the other transcript for any write.
        continuous = false
        if (!phrase.replace(/(?<=\p{Script=Han})[,。](?=\p{Script=Han})/gu, '').includes(canonical)) exact = false
      }
      subjects.push(subject)
    }
    frame = quoted(frame + text.slice(at))
    return { subjects, frame, literal: exact, continuous,corroboration }
  }
  return { resolve }
}
