import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { MessagingStore } from '../src/main/messaging/store'
import type { MessagingMessage } from '../src/shared/messaging'

const roots: string[] = []
afterEach(() => { for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true }) })

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'chat-search-'))
  roots.push(root)
  const store = new MessagingStore(root, 'alice')
  const bob = { id: 'bob', name: '李小明' }
  store.saveDirectory({self:{id:'alice',name:'Alice'}, organization:{id:'team',name:'公司'},
    contacts:[bob], personalContacts:[bob,{id:'carol',name:'小明同学'}], externalContacts:[{id:'dave',name:'外部联系人',added:true}],
    rooms:[{id:'design',name:'产品设计群',memberIds:['alice','bob']}]})
  store.openConversation({id:'direct:bob',kind:'direct',title:bob.name,memberIds:['alice','bob']}, 1)
  function send(id: string, text: string, extra: Partial<MessagingMessage> = {}) {
    store.enqueue({id,conversationId:'direct:bob',senderId:'bob',senderName:bob.name,recipientId:'alice',
      text,attachments:[],mentions:[],createdAt:100,status:'sent',...extra}, false)
  }
  return {store,root,send}
}

it('searches local contacts, groups, long messages, files and forwarded content without exposing raw payloads', () => {
  const {store, root, send} = setup()
  try {
    send('a', '很长的内容'.repeat(120) + '月度报告 Q4', {createdAt:500})
    send('b', '', {attachments:[{id:'private-id',name:'月度报告-Q4.pdf',mime:'application/pdf',size:100}]})
    send('c', '聊天记录', {conversationId:'group:design',forwarded:{title:'合并转发',messages:[
      {senderName:'小王',text:'客户反馈汇总',attachmentIds:[],createdAt:101}
    ]}})
    send('d','不应显示的排队消息',{status:'queued'})
    send('e','* "OR" %_ +')
    const contacts = store.searchChat('小明',true).items.filter(item => item.kind==='contact')
    expect(contacts.map(row=>row.id).sort()).toEqual(['bob','carol'])
    expect(store.searchChat('外部',true).items[0]).toMatchObject({kind:'contact',id:'dave'})
    expect(store.searchChat('产品',true).items[0]).toMatchObject({kind:'conversation',conversationId:'group:design'})
    expect(store.searchChat('产品',false).items[0]?.kind).toBe('conversation')
    expect(store.searchChat('李小明',false).items.some(row=>row.kind==='contact')).toBe(false)
    const messages = store.searchChat(' 月度报告   q4 ',true)
    expect(messages.items.map(row=>row.id)).toEqual(['a','b'])
    expect(messages.items[0]).toMatchObject({kind:'message',accountId:'alice',title:'李小明',conversationId:'direct:bob'})
    expect(messages.items[0]!.snippet).toContain('月度报告')
    expect(messages.items[0]!.snippet!.length).toBeLessThan(230)
    expect(messages.items[1]!.snippet).toContain('月度报告-Q4.pdf')
    expect(JSON.stringify(messages)).not.toContain('private-id')
    expect(store.searchChat('反馈',true).items[0]).toMatchObject({id:'c',title:'产品设计群'})
    expect(store.searchChat('反馈汇总',true).items[0]?.snippet).toContain('客户反馈汇总')
    expect(store.searchChat('不应显示',true).items).toEqual([])
    expect(store.searchChat('"OR" %_',true).items.map(row=>row.id)).toEqual(['e'])
    expect(store.searchChat('   ',true).items).toEqual([])
    store.recallMessage('a')
    store.removeMessage('b')
    expect(store.searchChat('月度报告',true).items).toEqual([])
  } finally { store.close() }
  const other = new MessagingStore(root,'eve')
  try { expect(other.searchChat('客户反馈',true).items).toEqual([]) } finally { other.close() }
  const again = new MessagingStore(root,'alice')
  try {
    expect(again.searchChat('反馈',true).items).toHaveLength(1)
    again.removeConversation('group:design')
    expect(again.searchChat('反馈',true).items).toEqual([])
  } finally { again.close() }
})

it('paginates identical timestamps, matches one-character terms, and does not repeat newer arrivals', () => {
  const {store,send} = setup()
  try {
    for(let i=0;i<72;i++)send('item-'+String(i).padStart(3,'0'),'文档 '+i)
    const first = store.searchChat('文',true)
    expect(first.before).toBeDefined()
    send('new','文档',{createdAt:101})
    const seen = [...first.items]
    let cursor = first.before
    while (cursor && seen.length < 100) {
      const page = store.searchChat('文',true,cursor)
      seen.push(...page.items)
      cursor = page.before
    }
    expect(seen).toHaveLength(72)
    expect(new Set(seen.map(row=>row.id)).size).toBe(72)
    expect(seen[0]?.id).toBe('item-071')
    expect(seen.at(-1)?.id).toBe('item-000')
  } finally { store.close() }
})
