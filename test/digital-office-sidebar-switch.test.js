import { expect, it, vi } from 'vitest'
import { Window } from 'happy-dom'
import { createResidentConversations } from '../scripts/lib/resident-conversations.mjs'
import { digitalEfundAppId as office, troyAppId } from '../src/shared/builtin-workspace-apps'
import { onSidebarAppSession, openSidebarAppSession, switchActiveOfficeSession } from '../src/preload/sidebar-app-sessions'

function fixture() {
  const win = new Window(), doc = win.document
  const data = doc.body.dataset
  Object.assign(data, { workspaceSurface:'app-factory', appFactoryProject:office, appFactoryConversationScope:'published' })
  const header = doc.body.appendChild(doc.createElement('header'))
  header.dataset.officeSessions = office
  const ids = ['first', 'second', 'third', 'archived', 'unrelated']
  const list = { current:ids[0], ids, byId:Object.fromEntries(ids.map(id => [id,{id}])) }
  const state = value => ({ getSnapshot:() => value, subscribe:() => () => {} })
  const sessions = {
    list:state(list), open:vi.fn(id => { list.current = id }),
    binding:() => ({session:{open:async()=>{},getSnapshot:()=>({openState:'open'})}})
  }
  const workspaces = {list:state({items:[{workspaceId:'work',sessionIds:ids}],archivedSessionIds:['archived']})}
  const catalog = vi.fn(async (app,visible) => app === office ? ids.slice(0,3).filter(id => visible.includes(id)) : [])
  win.dshDesktop = {appFactoryConversations:catalog}
  const errors = vi.fn()
  const resident = createResidentConversations({doc,win,sessions,workspaces,isPrivate:()=>true,error:errors})
  const reopen = vi.fn()
  const off = onSidebarAppSession(doc, async (app,id) => {
    if (!switchActiveOfficeSession(doc,app,id)) reopen(app,id)
  })
  const open = (id,app = office) => openSidebarAppSession(doc,app,id)
  resident.present({mode:'app-factory',owner:list.current,workspaceId:'work'})
  return {doc,data,header,resident,catalog,open,reopen,sessions,list,errors,close(){ off();resident.dispose();win.close() }}
}

it('switches the native session without leaving the published office and ignores a late earlier selection', async () => {
  const h = fixture()
  try {
    await vi.waitFor(() => expect(h.data.appFactoryChatSession).toBe('first'))
    let release
    h.catalog.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
    await h.open('second')
    await h.open('third')
    await vi.waitFor(() => expect(h.data.appFactoryChatSession).toBe('third'))
    release(['second'])
    await h.open('third')
    expect(h.sessions.open.mock.calls).toEqual([['third']])
    expect(h.list.current).toBe('third')
    await h.open('first')
    await vi.waitFor(() => expect(h.data.appFactoryChatSession).toBe('first'))
    expect(h.reopen).not.toHaveBeenCalled()
    expect(h.errors).not.toHaveBeenCalled()
  } finally { h.close() }
})

it('leaves other apps, hidden sessions, unmounted and inactive views to normal navigation', async () => {
  const h = fixture()
  try {
    await vi.waitFor(() => expect(h.data.appFactoryChatSession).toBe('first'))
    await h.open('unrelated')
    await vi.waitFor(() => expect(h.data.appFactoryChatSession).toBe('first'))
    expect(h.reopen).not.toHaveBeenCalled()
    await h.open('archived')
    await h.open('second',troyAppId)
    h.data.appFactoryConversationScope = 'draft'
    await h.open('second')
    h.data.appFactoryConversationScope = 'published'
    h.data.workspaceSurface = 'knowledge'
    await h.open('second')
    h.data.workspaceSurface = 'app-factory'
    h.header.remove()
    await h.open('second')
    expect(h.reopen.mock.calls).toEqual([
      [office,'archived'],[troyAppId,'second'],[office,'second'],[office,'second'],[office,'second']
    ])
    expect(h.sessions.open).not.toHaveBeenCalled()
    expect(h.errors).not.toHaveBeenCalled()
  } finally { h.close() }
})
