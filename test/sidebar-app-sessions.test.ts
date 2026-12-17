import { it, expect, vi } from 'vitest'
import { Window } from 'happy-dom'
import { sidebarAppSessions, sidebarFilter, watchSidebarApps } from '../src/preload/sidebar-app-sessions'

const row = (id: string, time=1) => ({sessionId:id, title:id, area:'workspaces' as const,key:id,time})
it('keeps mixed sessions in every used app, adds saved documents, and does not change the Home list', async () => {
  const rows = [row('both'),row('empty'),row('drawing'),{...row('board'),boardId:'shared'}]
  const meta = (id:string) => id === 'both' ? {sidebarApps:['plugin','image-factory']} : undefined
  const lookup = vi.fn(async () => ['drawing'])
  const list = sidebarAppSessions(lookup, vi.fn())
  expect(list.rows(rows,'plugin',meta)).toEqual([rows[0]])
  expect(lookup).not.toHaveBeenCalled()
  expect(list.rows(rows,'image-factory',meta)).toEqual([rows[0]])
  await vi.waitFor(() => expect(list.loading('image-factory')).toBe(false))
  expect(lookup).toHaveBeenCalledWith('image-factory',['empty','drawing'])
  expect(list.rows(rows,'image-factory',meta)).toEqual([rows[0],rows[2]])
  expect(list.rows(rows,'research',meta)).toEqual([rows[3]])
  expect(rows.map(x=>x.key)).toEqual(['both','empty','drawing','board'])
})

it('drops late lookups from the previous identity and pages long lists', async () => {
  const rows = Array.from({length:50}, (_,i)=>row(String(i)))
  let release!: (ids:string[])=>void
  const lookup = vi.fn(async (_app:string,ids:string[]):Promise<string[]> => ids.filter(id=>id==='49'))
    .mockImplementationOnce(()=>new Promise<string[]>(r=>{release=r}))
  const list = sidebarAppSessions(lookup, vi.fn())
  list.rows(rows,'note',()=>undefined)
  await Promise.resolve()
  list.reset()
  list.rows(rows,'note',()=>undefined)
  release(['0'])
  await vi.waitFor(()=>expect(list.loading('note')).toBe(false))
  expect(lookup.mock.calls.map(call=>call[1].length)).toEqual([48,48,2])
  expect(list.rows(rows,'note',()=>undefined)).toEqual([rows[49]])
})

it('tracks rail replacements, hidden items, expansion and Home without retaining hover listeners', async () => {
  const w = new Window()
  const doc = w.document as unknown as Document
  const root = doc.body
  root.dataset.dshSidebarWide = 'false'
  root.innerHTML = '<div data-navigation-rail><button data-navigation-app="browser"></button><button hidden data-navigation-app="note"></button></div>'
  const events:string[]=[]
  const close = watchSidebarApps(root, app => {events.push(app); return ()=>events.push('-'+app)})
  expect(events).toEqual(['browser'])
  root.querySelector('button')!.dataset.navigationApp='scheduled'
  await vi.waitFor(()=>expect(events).toEqual(['browser','-browser','scheduled']))
  root.dataset.dshSidebarWide='true'
  await vi.waitFor(()=>expect(events.at(-1)).toBe('-scheduled'))
  doc.documentElement.dataset.sidebarFilter='plugin'
  expect(sidebarFilter(doc)).toBe('plugin')
  doc.documentElement.dataset.sidebarFilter='home'
  expect(sidebarFilter(doc)).toBeUndefined()
  close()
  await w.close()
})
