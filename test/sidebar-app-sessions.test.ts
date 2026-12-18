import { it, expect, vi } from 'vitest'
import { Window } from 'happy-dom'
import { onSidebarAppSession, openSidebarAppSession, sidebarAppSessions, sidebarFilter, watchSidebarApps } from '../src/preload/sidebar-app-sessions'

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

it('routes concurrent opens across isolated worlds using only serializable payloads and matched replies', async () => {
  const win = new Window()
  const doc = win.document as unknown as Document
  const packets: unknown[] = []
  for (const name of ['sherlock:sidebar-app-session','sherlock:sidebar-app-session-result']) {
    doc.addEventListener(name, event => packets.push(structuredClone((event as CustomEvent).detail)))
  }
  const dispose = onSidebarAppSession(doc, async (app, id) => {
    if (app !== 'scheduled' || id !== 'one') throw Error('unavailable')
  })
  try {
    const a = openSidebarAppSession(doc, 'scheduled', 'one')
    const b = openSidebarAppSession(doc, 'plugin', 'two')
    expect(await Promise.allSettled([a,b])).toMatchObject([{status:'fulfilled'},{status:'rejected'}])
    expect(packets).toHaveLength(4)
    expect(packets[0]).toMatchObject({app:'scheduled',sessionId:'one',requestId:expect.any(String)})
    expect(packets[1]).toMatchObject({app:'plugin',sessionId:'two',requestId:expect.any(String)})
    dispose()
    await expect(openSidebarAppSession(doc,'plugin','two')).rejects.toThrow('当前工作区暂不可用')
  } finally { await win.happyDOM.close() }
})

it('keeps a session in its created apps and temporarily shows a tab preview without saving membership', async () => {
  const items = [row('a'),row('b'),row('c')]
  const list = sidebarAppSessions(async () => [], vi.fn())
  const meta = (id:string) => id === 'a' ? {office:{note:{},spreadsheet:{}}} : undefined
  expect(list.rows(items,'note',meta)).toEqual([items[0]])
  expect(list.rows(items,'spreadsheet',meta,'b')).toEqual(items.slice(0,2))
  expect(list.rows(items,'spreadsheet',meta)).toEqual([items[0]])
  expect(list.rows(items,'presentation',meta,'a')).toEqual([items[0]])
  await vi.waitFor(()=>expect(list.loading('presentation')).toBe(false))
  expect(list.rows(items,'presentation',meta)).toEqual([])
})

it('rechecks a negative lookup after adding a blank board without changing the session timestamp', async () => {
  const items = [row('presentation'), row('unrelated')]
  const meta = () => undefined
  let created = false
  const lookup = vi.fn(async (_app: string, ids: string[]) => created ? ids.filter(id => id === 'presentation') : [])
  const list = sidebarAppSessions(lookup, vi.fn())
  const browse = (active?:string) => list.rows(items,'research',meta,active)
  expect(browse()).toEqual([])
  await vi.waitFor(() => expect(list.loading('research')).toBe(false))
  // Visiting the tab alone does not add a board.
  expect(browse('presentation')).toEqual([items[0]])
  expect(browse()).toEqual([])
  await vi.waitFor(() => expect(list.loading('research')).toBe(false))
  expect(browse()).toEqual([])
  expect(browse('presentation')).toEqual([items[0]])
  created = true
  await vi.waitFor(() => expect(browse()).toEqual([items[0]]))
  expect(lookup).toHaveBeenLastCalledWith('research',['presentation'])
})
