import { interfaceFields, type InterfaceList, type InterfaceSnapshot } from '../../shared/command-interface'
import { groupLabels } from './interface-facets'
import { asksPosition, readRowAttributes, positionedNames } from './interface-rows'

// Pair row labels with their own state. Titles are display data only and
// the preview is bounded independently of the count of the full list.
function describe(rows: InterfaceList, attributes: boolean) {
  return rows.names.map((name, i) => {
    const tags = attributes ? rows.attributes?.[i]?.map((k) => groupLabels[k]).filter(Boolean) : undefined
    return (name || '未命名') + (tags?.length ? '（' + tags.join('、') + '）' : '')
  })
}

export function listReceipt(view: InterfaceSnapshot, request: string, before?: InterfaceSnapshot) {
  const match = view.groups?.results
  if (view.busy || !match || !view.facts.count) throw Error('已调整列表，尚未取得完整的结果，请稍后核对')
  const result = [view.facts.filters, view.facts.count]
  const details = /状态|类型|启用|打开|关闭|开关|情况|开了|开着|没开|跑着|暂停|完成|运行/u.test(request)
  const names = details || /条目|名[字称]|哪些|哪几|都有谁|有没有|叫|是不是|读|念|列出|分别是/u.test(request)
  if (asksPosition(request)) {
    const specific = readRowAttributes(view, request) ?? positionedNames(request, match)
    if (specific) result.push(specific)
  } else if (names && match.count) {
    result.push(
      (match.names.length < match.count ? '前 ' + match.names.length + ' 项为' : '') +
        describe(
          match,
          details || (view.surface === 'integrations' && !/只(?:念|读|报|看|要)(?:一下)?(?:名|标)/u.test(request)),
        ).join('、'),
    )
  }
  const tab = view.selected?.category as keyof typeof interfaceFields.category | undefined
  const total = tab && view.groups?.['category.' + tab]?.count
  if (tab && typeof total === 'number') {
    result.push(interfaceFields.category[tab] + '分类共 ' + total + ' 项')
    const base = before?.groups?.results
    // A speaker may compare matching rows with named peers. Use only a
    // complete snapshot from the same tab immediately before the query.
    // Never infer a disabled state from absence in the search results.
    if (details && before?.selected?.category === tab && base && base.count === total && base.names.length === total) {
      const peers = describe(base, true).filter((_, i) => {
        const title = base.names[i]!
        if (!title || match.names.includes(title)) return false
        const stem = title.slice(0, 2)
        return (
          request.includes(title) ||
          (stem.length === 2 && request.includes(stem) && base.names.filter((n) => n.startsWith(stem)).length === 1)
        )
      })
      if (peers.length) result.push('筛选前同类中另有' + peers.join('、'))
    }
  }
  return result.filter(Boolean).join('。')
}
