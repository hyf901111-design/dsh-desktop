// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { broadcastId, mentions } from '../packages/digital-efund/tools/address.mjs'
import { QuickChat } from '../packages/digital-efund/src/quick-chat'

vi.mock('../packages/digital-efund/src/portraits', () => ({ portrait: () => '' }))
const controller = () => {
  document.body.innerHTML = '<div id="dock"><div id="quick-notice" hidden></div><input id="message" maxlength="7600"><button id="send"></button></div>'
  const abort = new AbortController()
  const drafts = new Map()
  const agents = ['本人','同名','同名','小齐'].map((name,i) => ({
    id:'person'+i, name:name+'的数字分身', owner:name, mine:i===0, character:'',
  }))
  const field = document.querySelector('#message')
  const send = document.querySelector('#send')
  const notice = document.querySelector('#quick-notice')
  const post = vi.fn(async () => {})
  const chat = new QuickChat(() => ({agents,version:'active'}),drafts,() => {},() => 'ready',post,abort.signal)
  chat.render()
  return {agents,drafts,chat,field,send,post,notice,abort}
}
afterEach(() => document.body.replaceChildren())

it('treats a figure click as a visible @ in the shared draft, keeping names unambiguous and speech opt-in', () => {
  const {chat,drafts,field,agents,post,abort} = controller()
  try {
    chat.editGroup('请核对进度',false)
    field.select()
    chat.address('person2')
    chat.address('person2')
    expect(field.value).toBe('@同名的数字分身（同名 2） 请核对进度')
    expect(mentions(field.value,agents)).toEqual({ids:['person2'],body:'请核对进度'})
    expect([...drafts]).toEqual([[broadcastId,field.value]])
    chat.address('person3')
    expect(mentions(field.value,agents).ids).toEqual(['person2','person3'])
    chat.editGroup('我自己发言',false)
    expect(chat.selection).toBeUndefined()
    expect(mentions(field.value,agents).ids).toEqual([])
    chat.address('person0')
    expect(mentions(field.value,agents).ids).toEqual(['person0'])
    expect(field.title).toContain('不朗读')
    expect(post).not.toHaveBeenCalled()
  } finally { abort.abort() }
})

it('never posts on a click or widens an unresolved mention when a colleague or the owner leaves', () => {
  const {chat,field,agents,send,post,abort} = controller()
  try {
    chat.address('person3')
    expect(send.disabled).toBe(true)
    chat.editGroup(field.value+'请核对',false)
    expect(send.disabled).toBe(false)
    agents.pop()
    chat.render()
    expect(field.value).toContain('@小齐')
    expect(send.disabled).toBe(true)
    send.click()
    agents.shift()
    chat.render()
    expect(field.readOnly).toBe(true)
    expect(field.value).toBe('')
    expect(send.disabled).toBe(true)
    expect(post).not.toHaveBeenCalled()
  } finally { abort.abort() }
})

it('never silently copies a former private draft into a session or over an edit', () => {
  const {chat,drafts,field,notice,post,abort} = controller()
  try {
    drafts.set('person3','上次未发的内容')
    chat.address('person3')
    expect(field.value).toBe('@小齐的数字分身 ')
    expect(notice.textContent).not.toContain('上次未发的内容')
    const stale = notice.querySelector('button')
    chat.editGroup('正在写新消息',false)
    stale.click()
    expect(field.value).toBe('正在写新消息')
    expect(drafts.get('person3')).toBe('上次未发的内容')
    chat.editGroup('@小齐 ',false)
    notice.querySelector('button').click()
    expect(field.value).toBe('@小齐 上次未发的内容')
    expect(drafts.get(broadcastId)).toBe(field.value)
    expect(drafts.has('person3')).toBe(false)
    expect(post).not.toHaveBeenCalled()
  } finally { abort.abort() }
})

it('accepts one submission from the trusted group editor and keeps any newer text', async () => {
  const {chat,field,send,post,abort} = controller()
  let resolve
  post.mockImplementation(() => new Promise(done => { resolve = done }))
  try {
    chat.editGroup('第一条',false)
    chat.editGroup('第一条',true)
    chat.editGroup('第一条',true)
    expect(post).toHaveBeenCalledTimes(1)
    expect(send.disabled).toBe(true)
    field.value='接下来这条'
    field.dispatchEvent(new Event('input'))
    chat.submitted(broadcastId,'第一条')
    resolve()
    await Promise.resolve()
    expect(field.value).toBe('接下来这条')
    chat.editGroup('第一条',true)
    expect(post).toHaveBeenCalledTimes(1)
  } finally { abort.abort() }
})
