import { exactStatus } from '../command-row-inspection'
import { interfaceFields, type InventoryQuery, type InventoryResult, type CategoryId, type CategoryPreview, type InterfaceAttribute } from '../../shared/command-interface'
import type { IntegrationRow } from './bridge'

// Bind the list projection to the exact header that rendered its counts.
// Replacing the header or cloning its DOM does not transfer this capability.
type Row = Pick<IntegrationRow, 'tab' | 'name' | 'enabled'>
const lists = new WeakMap<Element, () => readonly Row[] | undefined>()

export function registerCategoryList(nav: Element, read: () => readonly Row[] | undefined) {
  lists.set(nav, read)
}

export function inspectCategory(
  nav: Element | null | undefined,
  id: CategoryId,
  count: number | undefined,
): CategoryPreview | undefined {
  if (!nav?.isConnected || count === undefined) return
  const rows = lists.get(nav)?.()?.filter((row) => row.tab === id)
  if (!rows || rows.length !== count || rows.some((row) => typeof row.enabled !== 'boolean')) return
  const preview = rows.slice(0, 6)
  const names = preview.map((row) => row.name.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 52))
  const attributes = preview.map((row): InterfaceAttribute[] => [row.enabled ? 'on' : 'off'])
  return { id, results: { count, names, attributes }, enabled: rows.filter((row) => row.enabled).length }
}

// Compare all requested columns in one render, including the current
// category when its search box is non-empty. Do not read descriptions.
export function inspectInventory(nav:Element|undefined|null,
 query:Exclude<InventoryQuery,{kind:'task'}>, count:(key:CategoryId)=>number|undefined
):InventoryResult|undefined{
 if(!nav?.isConnected)return
 const source=lists.get(nav)?.()
 if(!source)return
 const keys=query.kind==='tool'?[query.category]:query.kind==='counts'?query.categories:undefined
 if(!Array.isArray(keys)||keys.length<(query.kind==='tool'?1:2)||keys.length>Object.keys(interfaceFields.category).length||new Set(keys).size!==keys.length)return
 const counts=[]
 for(const category of keys){
   if(typeof category!=='string'||!Object.hasOwn(interfaceFields.category,category))return
   const rows=source.filter(r=>r.tab===category)
   if(rows.length!==count(category)||rows.some(r=>typeof r.enabled!=='boolean'))return
   if(query.kind==='tool')return exactStatus(rows,query.name,r=>r.name,r=>[r.enabled?'on':'off'])
   counts.push({category,total:rows.length,enabled:rows.filter(r=>r.enabled).length})
 }
 return {counts}
}
