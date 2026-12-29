import { randomUUID } from 'node:crypto'
import { createDigitalOffice } from '../src/main/digital-office'
import type { DigitalOfficeStore } from '../src/main/digital-office-store'
import type { MessagingCloudRoute } from '../src/main/messaging/cloud'

// Synthetic directory, message history and streaming inference. None of
// these calls can resolve real identities, open a real room or spend quota.
export function officeFixture(peers: { name?: string; owner?: string; voice?: string }[] = [], localLook?: (id: string) => unknown,
  storage?: () => DigitalOfficeStore, extraPeer = false) {
  const delivered: string[] = [],
    routes: string[] = [],
    hosted: string[] = []
  const history: { id: string; seq: number; message: object }[] = []
  const sceneTurns: { id:string; ownerId:string; mode:string; venue:string; text:string }[] = []
  const inference: {role: string; content: string}[][] = []
  const pending: (() => void)[] = []
  let delay = false
  const completions:string[] = []
  const people = ['小岚', '翎风', '阿树', ...(extraPeer ? ['小晴'] : [])].map((name, i) => ({
    name: peers[i]?.owner ?? name,
    id: 'u' + i,
    organizationIds: [i === 2 ? 'outside' : 'same'],
  }))
  const agents = people.map(({ id }, i) => ({
    name: peers[i]?.name ?? ['远舟', '小北', '其他助手','山茶'][i],
    ownerId: id,
    character: ['helen', 'zeus', 'helen','apollo'][i],
    ...(peers[i]?.voice && { voice:peers[i]?.voice }),
  }))
  const me = { id: 'reader', name: '演练用户' }
  const listeners = new Set<() => void>()
  const account = {
    accountId: me.id,
    authenticated: true,
    generation: 3,
    subscribeSessionChanged(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    async messagingRequest(path: MessagingCloudRoute, init: RequestInit) {
      routes.push(path)
      if (new Headers(init.headers).has('authorization')) throw Error('Unexpected credential.')
      if (path === '/directory')
        return Response.json({
          self: me,
          organizations: [
            { id: 'same', name: '易方达' },
            { id: 'second', name: '第二组织' },
          ],
          assistantSync: true,
          officeThreads: true,
          officeReplies: true,
          historySync: true,
          contacts: people,
          contactAssistants: agents,
        })
      if (path === '/assistant-sync/profile/athena%3Apersonal')
        return Response.json({ value: { character: 'athena', name: '星河', persona: 'private context' } })
      if (path.startsWith('/history?after=')) {
        const after = Number(path.split('=')[1])
        return Response.json({ items: history.filter((h) => h.seq > after) })
      }
      const data = JSON.parse(String(init.body))
      if (path === '/digital-office/reply') {
        sceneTurns.push(data)
        delivered.push(data.text)
        const text = '会议反馈 ' + data.ownerId + ' · 第' + delivered.length + '条'
        if (delay && (data.ownerId === 'u1' || (data.ownerId !== 'u3' && data.text.startsWith('【会后分工】'))))
          await new Promise<void>(resolve => pending.push(resolve))
        return Response.json({ id:data.id, text })
      }
      if (path === '/contacts/assistant-chat') {
        const peer = agents.find((a) => a.ownerId === data.ownerId)!
        return Response.json({
          room: {
            id: peer.ownerId,
            memberIds: [me.id],
            contactAssistant: { ...peer, id: 'assistant-' + peer.ownerId, requesterId: me.id },
          },
        })
      }
      if (path === '/digital-office/messages') {
        delivered.push(data.text)
        const id = randomUUID(),
          createdAt = Date.now()
        const answer = '会议反馈 ' + data.roomId + ' · 第' + delivered.length + '条'
        const append = () => history.push({
          id,
          seq: history.length + 1,
          message: {
            id,
            createdAt,
            text: answer,
            roomId: data.roomId,
            senderId: 'assistant-' + data.roomId,
            replyTo: data.id,
          },
        })
        if (delay && (data.roomId === 'u1' || (data.roomId !== 'u3' && data.text.startsWith('【会后分工】')))) pending.push(append)
        else append()
        return Response.json({ message: { ...data, createdAt, senderId: me.id } })
      }
      throw Error('unexpected messaging route')
    },
    async officeHostedRequest(path: string, signal: AbortSignal, body?: string, requestId?: string) {
      signal.throwIfAborted()
      if (path === 'catalog') return Response.json({ models: [{ id: 'text' }] })
      if (!requestId || path !== 'chat/completions') throw Error('unexpected inference route')
      const messages = JSON.parse(body!).messages
      inference.push(messages)
      const input = messages.at(-1).content as string
      hosted.push(input)
      const plan = input.startsWith('{"task"') ? JSON.parse(input) : null
      const content = completions.shift() ?? (plan?.proposals ? '确认讨论要点' : plan ? '本轮协作成果' : '已收到，请继续。')
      return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\ndata: [DONE]\n\n')
    },
  }
  const service = createDigitalOffice(account, () => (account.authenticated ? 'fixture' : null),
    id => ({ character: 'athena', appearance: localLook?.(id) }), storage)
  return {
    account,
    people,
    delivered,
    hosted,
    completions,
    inference,
    routes,
    history,
    sceneTurns,
    service,
    holdReplies() {
      delay = true
    },
    releaseReplies() {
      delay = false
      for (const append of pending.splice(0)) append()
    },
    request: (data: object) => service.request('fixture', data),
    switch() {
      account.generation++
      for (const listener of listeners) listener()
    },
  }
}
