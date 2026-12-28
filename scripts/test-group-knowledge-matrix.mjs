import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { hash } from '../services/accounts/auth.js'

const names = { asker: 'aso', owner: 'owner', stranger: 'stranger', independent: 'independent' }
const token = { asker: 'a'.repeat(64), owner: 'b'.repeat(64), stranger: 'c'.repeat(64), ownerOtherDevice: 'd'.repeat(64), independent: 'e'.repeat(64) }
let privateFailures = 0
let revokeDuringAnswer
const sentToModel = []
const slowAssignments = ['核对松塔资料中的口令', '给出松塔共享背景']
const models = await build({ entryPoints: ['services/hosted-ai/cloudflare-worker.js'],
  bundle: true, write: false, format: 'esm', platform: 'neutral', outdir: '/bundles', external: ['node:*', 'cloudflare:*'] })
const messaging = await build({ stdin: { resolveDir: process.cwd(), contents: `
  import worker from './services/messaging/worker.js'
  export default {
    ...worker,
    fetch(request, env, ctx) {
      if (new URL(request.url).pathname === '/v1/messaging/fixture-drain')
        return worker.queue({}, env).then(() => Response.json({ drained: true }))
      if (request.headers.has('x-fixture-manual-drain')) env = { ...env, GROUP_KNOWLEDGE_QUEUE: undefined }
      if (request.headers.get('x-fixture-http-budget-exhausted') === '1') {
        env = { ...env, HOSTED_GROUP_AI: { answer() { throw Error('HTTP execution expired') } } }
      }
      return worker.fetch(request, env, ctx)
    },
  }
` }, bundle: true, write: false, format: 'esm', platform: 'neutral', external: ['node:*', 'cloudflare:*'] })
const workerd = { modules: true, compatibilityDate: '2026-08-27', compatibilityFlags: ['nodejs_compat'], d1Databases: { ACCOUNTS_DB: 'knowledge-matrix' } }
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [
  { ...workerd, name: 'messaging', script: messaging.outputFiles[0].text, r2Buckets: ['MESSAGING_ATTACHMENTS'],
    queueProducers: { GROUP_KNOWLEDGE_QUEUE: 'group-knowledge-matrix' },
    queueConsumers: { 'group-knowledge-matrix': { maxBatchTimeout: 0, maxBatchSize: 8 } },
    serviceBindings: { HOSTED_GROUP_AI: { name: 'hosted', entrypoint: 'GroupKnowledgeInference' } } },
  { ...workerd, name: 'hosted', script: models.outputFiles[0].text,
    bindings: { ARK_HOSTED_MODE: 'authorized-agent-plan', ARK_AGENT_PLAN_KEY: 'fixture-provider-key' },
    // The complete synthetic matrix exercises more than 60 model calls on one fixture user.
    ratelimits: { ARK_LIMITER: { namespace_id: '2026111202', simple: { limit: 90, period: 60 } } },
    outboundService: async request => {
      assert.equal(request.url, 'https://ark.cn-beijing.volces.com/api/plan/v3/chat/completions')
      const input = await request.json()
      const text = input.messages.at(-1).content
      const context = JSON.parse(text.slice(text.indexOf('\n') + 1, text.indexOf('\n\n问题：')))
      sentToModel.push({ ...context, model: input.model, thinking: input.thinking, system: input.messages[0].content })
      const evidence = context.knowledge.map(item => item.text).join('\n')
      const concrete = /(?:CLOUD-FOXTROT|LOCAL-TANGO)/u.exec(evidence)?.[0] ?? context.memory.match(/MEMORY-PAPAYA/u)?.[0] ?? '资料不足'
      const correction = context.contributions && context.originalRequest.includes('补派验收')
      if (privateFailures > 0) {
        privateFailures--
        return new Response(null, { status: 504 })
      }
      if (revokeDuringAnswer) await revokeDuringAnswer()
      const content = text.endsWith('用一句话介绍自己，最后说一会儿见。') ? '我是李栋的主智能体 Athena，负责核对资料。一会儿见。' :
        context.instructionSkill?.instructions === '按决策和行动两段输出。' ? '决策：通过。行动：记录。' :
        input.messages[0].content.includes('本轮已调用云端技能') ? JSON.stringify({
        title: '青岚模拟经营分析', subtitle: '仅作测试', sections: [{ heading: '收入增长', points: ['收入增长 25% & 毛利率 30%'] }]
      }) : correction ? JSON.stringify({ status: 'resolved', handoffs: [],
        reply: '@owner的Apollo @stranger的Zeus 请各自补充。\n@owner的Apollo 请核对松塔计划口令。注明出处。\n@stranger的Zeus 请补充项目下一步。' })
        : context.collaborators ? JSON.stringify({ status: 'handoff', reply: '先按下列分工处理。', handoffs:
        context.collaborators.map(({ key }, index) => ({ to: key, task: index ? '列出松塔讨论中的下一步' : '核对松塔的口令并报告出处' })) })
        : context.contributions ? '汇总：' + context.contributions.map(({ sender, text }) => sender + ' ' + text).join('；')
          : context.originalRequest ? '分工回报：' + concrete : concrete
      const first = { choices: [{ index: 0, delta: { content }, finish_reason: null }] }
      const end = { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }
      const usage = { choices: [], usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 } }
      if (slowAssignments.some(task => text.endsWith('\n\n问题：' + task))) await wait(31_000)
      return new Response([first, end, usage].map(frame => 'data: ' + JSON.stringify(frame) + '\n\n').join('') + 'data: [DONE]\n\n',
        { headers: { 'content-type': 'text/event-stream' } })
    }
  }
] }))

const request = (path, who, init = {}) => mf.dispatchFetch('https://fixture.test/v1/messaging' + path, {
  ...init, headers: { ...(who && { authorization: 'Bearer ' + token[who] }), ...init.headers }
})
const json = async (response, status = 200) => {
  const result = await response
  const body = await result.json()
  assert.equal(result.status, status, JSON.stringify(body))
  return body
}
const send = (path, who, data, method = 'POST', headers = {}) => request(path, who, {
  method, headers: { 'content-type': 'application/json', 'x-ework-im-knowledge-relay': '1', 'x-ework-im-group-continuation': '1', ...headers }, body: JSON.stringify(data)
})
const inbox = who => json(request('/inbox', who, { headers: { 'x-ework-im-knowledge-relay': '1', 'x-ework-im-group-continuation': '1', ...(room && { 'x-ework-im-visible-room': room.id }) } }))
let room

try {
  const db = await mf.getD1Database('ACCOUNTS_DB', 'messaging')
  for (const name of [
    '0001_accounts.sql', '0002_research_boards.sql', '0005_ai_quota.sql', '0010_yigoutong.sql', '0011_user_display_name.sql',
    '0012_yigoutong_external_contacts.sql', '0013_yigoutong_room_management.sql', '0014_yigoutong_cross_org_rooms.sql',
    '0015_yigoutong_message_recall.sql', '0016_yigoutong_multiple_organizations.sql', '0017_yigoutong_personal_contacts.sql',
    '0019_yigoutong_account_avatars.sql', '0020_yigoutong_group_assistants.sql', '0021_yigoutong_assistant_typing.sql',
    '0022_yigoutong_reactions.sql', '0023_yigoutong_group_reminders.sql', '0024_yigoutong_room_join_notices.sql',
    '0025_yigoutong_account_history.sql', '0026_yigoutong_assistant_sync.sql', '0027_yigoutong_assistant_memory_pages.sql',
    '0028_yigoutong_room_history.sql', '0029_cloud_knowledge.sql', '0030_group_knowledge_tasks.sql', '0031_group_collaboration.sql',
    '0032_yigoutong_contact_assistants.sql', '0034_group_correction_round.sql', '0035_remove_deleted_group_assistants.sql',
    '0036_group_assistant_departures.sql', '0037_contact_assistant_participation.sql', '0048_town_points.sql'
  ]) await db.exec((await readFile('services/accounts/migrations/' + name, 'utf8')).replaceAll('\n', ' '))
  const now = Date.now()
  await db.prepare('INSERT INTO invites(hash,expires_at,max_uses) VALUES(?,?,?)').bind('test-invite', Math.floor(now / 1000) + 3600, Object.keys(names).length).run()
  await db.prepare("INSERT INTO yigoutong_organizations VALUES ('group-org','验收组织',?1,?1)").bind(now).run()
  await db.prepare("INSERT INTO yigoutong_organizations VALUES ('independent-org','独立组织',?1,?1)").bind(now).run()
  for (const [role, id] of Object.entries(names)) {
    await db.prepare('INSERT INTO users(id,username,password_hash,created_at,invite_hash) VALUES(?,?,?,?,?)')
      .bind(id, id, 'test-only', Math.floor(now / 1000), 'test-invite').run()
    await db.prepare('INSERT INTO sessions(hash,user_id,expires_at) VALUES(?,?,?)')
      .bind(hash(token[role]), id, Math.floor(now / 1000) + 3600).run()
    await db.prepare('INSERT INTO yigoutong_organization_members(user_id,organization_id,created_at) VALUES (?,?,?)')
      .bind(id, role === 'independent' ? 'independent-org' : 'group-org', now).run()
  }
  await db.prepare('INSERT INTO sessions(hash,user_id,expires_at) VALUES(?,?,?)')
    .bind(hash(token.ownerOtherDevice), names.owner, Math.floor(now / 1000) + 3600).run()
  const agent = { id: 'assistant-' + randomUUID(), name: 'Apollo', character: 'apollo', profileId: 'athena:personal' }
  room = (await json(send('/rooms/with-assistants', 'owner', { name: '群知识验收', memberIds: [names.asker], assistants: [agent] }), 201)).room
  let revision = 0
  const profilePath = '/assistant-sync/profile/' + encodeURIComponent(agent.profileId)
  const configure = async scope => {
    revision = (await json(send(profilePath, 'owner', { revision, value: {
      name: agent.name, character: agent.character, persona: 'ROLE-TONE-CALM：用简明中性的语气',
      shareGroupKnowledge: true, groupSharedMemory: '共享的松塔项目口令 MEMORY-PAPAYA', ...scope
    } }, 'PUT'))).revision
  }
  await json(request('/cloud-knowledge', undefined), 401)
  const form = new FormData()
  const original = '松塔计划的云端资料验收口令是 CLOUD-FOXTROT。'
  form.set('file', new Blob([original]), '松塔计划.txt')
  form.set('text', original)
  const multipart = new Response(form)
  const uploaded = (await json(request('/cloud-knowledge', 'owner', { method: 'POST', body: await multipart.arrayBuffer(),
    headers: Object.fromEntries(multipart.headers) }), 201)).document
  assert.equal(uploaded.indexed, true)
  assert.deepEqual((await json(request('/cloud-knowledge?q=CLOUD-FOXTROT&offset=0', 'owner'))).items.map(row => row.id), [uploaded.id])
  assert.deepEqual((await json(request('/cloud-knowledge', 'asker'))).items, [])
  const item = '/cloud-knowledge/' + uploaded.id
  await json(request(item, 'asker'), 404)
  await json(request(item + '/file', 'stranger'), 404)
  assert.equal((await json(request(item, 'owner'))).text, original)
  assert.equal(await (await request(item + '/file', 'owner')).text(), original)
  assert.equal((await json(send(item, 'owner', { name: '松塔计划新标题.txt', folder: '工程' }, 'PATCH'))).document.folder, '工程')

  const question = () => ({ id: randomUUID(), roomId: room.id, mentions: [agent.id], text: '@owner的Apollo 知识库里松塔计划的验收口令是什么？' })
  const post = message => json(send('/messages', 'asker', message)).then(result => result.message)
  const reply = async (original, assistantId = agent.id, timeout = 6_000) => {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      const found = (await inbox('asker')).messages.filter(message => message.replyTo === original && message.senderId === assistantId)
      assert.ok(found.length <= 1)
      if (found.length) return found[0]
      await wait(50)
    }
    const task = await db.prepare('SELECT kind, scope, state FROM ework_group_knowledge_tasks WHERE message_id=? AND assistant_id=?')
      .bind(original, assistantId).first()
    throw Error('Missing hosted group reply for ' + original + ' ' + JSON.stringify(task))
  }
  const bill = async () => (await db.prepare('SELECT user_id, billed_units FROM ai_quota_requests WHERE step=1 ORDER BY rowid').all()).results
  const expectReply = async (sent, match, label) => {
    assert.deepEqual((await post(sent)).groupKnowledgeAssignments, [agent.id])
    const result = await reply(sent.id)
    assert.match(result.text, match, label)
    assert.equal(result.roomId, room.id)
    return result
  }

  await configure({ cloudKnowledge: true })
  const first = question()
  const offlineCloud = await expectReply(first, /CLOUD-FOXTROT/u, 'owner offline uses cloud data')
  assert.equal(sentToModel.at(-1).model, 'doubao-seed-2.1-lite', 'group defaults are unchanged')
  assert.match(offlineCloud.text, /松塔计划新标题.txt/u)
  assert.deepEqual((await post(first)).groupKnowledgeAssignments, [agent.id])
  assert.equal((await reply(first.id)).id, offlineCloud.id)
  await inbox('owner')
  await expectReply(question(), /CLOUD-FOXTROT/u, 'owner online uses the same cloud source')
  assert.equal((await inbox('owner')).knowledgeRequests, undefined, 'cloud lookup never calls the owner device')

  const folder = randomUUID()
  await configure({ cloudKnowledge: false, knowledgeFolderId: folder })
  const onlineLocal = question()
  assert.deepEqual((await post(onlineLocal)).groupKnowledgeAssignments, [agent.id])
  const ownerFeed = await inbox('owner')
  const lease = ownerFeed.knowledgeRequests.find(task => task.roomId === room.id)
  assert.equal(lease.folderId, folder)
  assert.equal(lease.requesterId, names.asker)
  const localEvidence = { available: true, items: [{ title: '本机松塔计划.txt', text: '松塔计划验收口令是 LOCAL-TANGO。' }] }
  await json(send('/group-knowledge/' + lease.id, 'asker', localEvidence), 404)
  await json(send('/group-knowledge/' + lease.id, 'stranger', localEvidence), 404)
  await json(send('/group-knowledge/' + lease.id, 'owner', { available: false, items: [] }))
  await json(send('/group-knowledge/' + lease.id, 'owner', localEvidence))
  const localResult = await reply(onlineLocal.id)
  assert.match(localResult.text, /LOCAL-TANGO/u)
  assert.doesNotMatch(localResult.text, /CLOUD-FOXTROT/u)
  const legacyOwnerInbox = await json(request('/inbox', 'owner'))
  assert.deepEqual(legacyOwnerInbox.messages.find(message => message.id === onlineLocal.id).mentions, [])

  await db.prepare('UPDATE ework_group_knowledge_presence SET seen_at=0 WHERE owner_id=?').bind(names.owner).run()
  const localOffline = await expectReply(question(), /MEMORY-PAPAYA/u, 'offline local library uses shared memory')
  assert.match(localOffline.text, /本机知识库暂不可用/u)
  assert.doesNotMatch(localOffline.text, /LOCAL-TANGO|CLOUD-FOXTROT/u)
  assert.deepEqual(sentToModel.at(-1).knowledge, [])

  await configure({ cloudKnowledge: true, groupMentionEnabled: false })
  const directory = await json(request('/directory', 'asker'))
  assert.equal(directory.rooms.find(item => item.id === room.id).assistants[0].groupMentionEnabled, false)
  const disabled = question()
  assert.deepEqual((await post(disabled)).mentions, [])
  assert.equal(await db.prepare('SELECT id FROM ework_group_knowledge_tasks WHERE message_id=?').bind(disabled.id).first(), null)
  assert.ok((await inbox('asker')).messages.every(message => message.replyTo !== disabled.id))
  assert.equal(sentToModel.length, 4)
  const usage = await bill()
  assert.deepEqual(usage.map(row => row.user_id), Array(4).fill(names.asker))
  assert.ok(usage.every(row => row.billed_units > 0))

  await configure({ cloudKnowledge: true, groupMentionEnabled: true, shareGroupKnowledge: false })
  const memberWithoutAccess = question()
  const roleAndMemory = await expectReply(memberWithoutAccess, /MEMORY-PAPAYA/u, 'sharing off uses group memory, not knowledge')
  assert.doesNotMatch(roleAndMemory.text, /CLOUD-FOXTROT|ROLE-TONE-CALM/u)
  assert.deepEqual(sentToModel.at(-1).knowledge, [])
  assert.match(sentToModel.at(-1).system, /ROLE-TONE-CALM/u)
  const ownerOnly = question()
  const ownMessage = (await json(send('/messages', 'ownerOtherDevice', ownerOnly))).message
  assert.deepEqual(ownMessage.groupKnowledgeAssignments, [agent.id])
  assert.match((await reply(ownerOnly.id)).text, /CLOUD-FOXTROT/u)
  assert.equal((await bill()).at(-1).user_id, names.owner)

  const peer = { id: 'assistant-' + randomUUID(), name: 'Athena', character: 'athena', profileId: 'athena:' + randomUUID() }
  await json(send('/rooms/invite-with-assistants', 'owner', { id: room.id, memberIds: [], assistants: [peer] }))
  await json(send('/assistant-sync/profile/' + encodeURIComponent(peer.profileId), 'owner', { revision: 0, value: {
    name: peer.name, persona: '', character: peer.character, cloudKnowledge: true, shareGroupKnowledge: true
  } }, 'PUT'))
  await configure({ cloudKnowledge: true, groupMentionEnabled: true })
  const mixed = { ...question(), mentions: [agent.id, peer.id],
    text: '@owner的Apollo 查一下知识库中的松塔口令？@owner的Athena 帮我把会议纪要整理成 Excel 吗？' }
  const mixedAccepted = (await json(send('/messages', 'ownerOtherDevice', mixed))).message
  assert.deepEqual(mixedAccepted.groupKnowledgeAssignments, [agent.id])
  assert.deepEqual(mixedAccepted.mentions, [agent.id, peer.id])
  const legacyMixed = (await json(request('/inbox', 'asker'))).messages.find(message => message.id === mixed.id)
  assert.deepEqual(legacyMixed.mentions, [peer.id])
  assert.match((await reply(mixed.id)).text, /CLOUD-FOXTROT/u)
  assert.equal(await db.prepare('SELECT id FROM ework_group_knowledge_tasks WHERE message_id=? AND assistant_id=?').bind(mixed.id, peer.id).first(), null)

  const search = { ...question(), text: '@owner的Apollo 能帮我找一张公开的木星照片，作为附件发到群里吗？' }
  const searchAccepted = (await json(send('/messages', 'ownerOtherDevice', search))).message
  assert.equal(searchAccepted.groupKnowledgeAssignments, undefined)
  assert.deepEqual(searchAccepted.mentions, [agent.id])
  assert.equal(await db.prepare('SELECT id FROM ework_group_knowledge_tasks WHERE message_id=?').bind(search.id).first(), null)

  await configure({ cloudKnowledge: true, name: 'Paris', character: 'paris' })
  const separate = { ...question(), mentions: [agent.id, peer.id],
    text: '@owner的Apollo 松塔项目的口令是什么？@owner的Athena 青杉项目的流程怎么规定？' }
  assert.deepEqual(new Set((await post(separate)).groupKnowledgeAssignments), new Set(separate.mentions))
  const responses = await Promise.all([reply(separate.id), reply(separate.id, peer.id)])
  assert.deepEqual(responses.map(row => row.senderName), ['owner的数字分身', 'owner的Athena'])
  const roles = sentToModel.slice(-2).map(entry => entry.system)
  assert.ok(roles.some(role => role.includes('我是owner的数字分身')))
  assert.ok(roles.some(role => role.includes('角色名称：Athena') && !role.includes('你的唯一公开身份')))
  await configure({ cloudKnowledge: true })
  const tasks = await db.prepare('SELECT assistant_id AS seat, question FROM ework_group_knowledge_tasks WHERE message_id=?').bind(separate.id).all()
  const questions = Object.fromEntries(tasks.results.map(task => [task.seat, task.question]))
  assert.deepEqual(questions, { [agent.id]: '松塔项目的口令是什么？', [peer.id]: '青杉项目的流程怎么规定？' })

  // The primary assistant and two helpers belong to three account seats.
  // The requester polls for results while the other accounts remain offline.
  const extra = { id: 'assistant-' + randomUUID(), name: 'Zeus', character: 'zeus', profileId: 'athena:' + randomUUID() }
  await json(send('/rooms/manage', 'owner', { id: room.id, operation: 'invite', memberIds: [names.stranger] }))
  await json(send('/rooms/invite-with-assistants', 'stranger', { id: room.id, memberIds: [], assistants: [extra] }))
  await json(send('/assistant-sync/profile/' + encodeURIComponent(extra.profileId), 'stranger', { revision: 0, value: {
    name: extra.name, persona: 'ROLE-ANALYST：先核对证据', character: extra.character,
    groupSharedMemory: '松塔共享背景 MEMORY-PAPAYA'
  } }, 'PUT'))
  await db.prepare('UPDATE ework_group_knowledge_presence SET seen_at=0').run()
  const tally = (await bill()).length
  const beforeContext = sentToModel.length
  const coordinate = { ...question(), mentions: [peer.id],
    text: '@owner的Athena 和其他 agent 一起整理松塔项目汇报，核对口令并给出下一步' }
  assert.deepEqual((await post(coordinate)).groupKnowledgeAssignments, [peer.id])
  const dispatch = await reply(coordinate.id, peer.id)
  assert.deepEqual(new Set(dispatch.mentions), new Set([agent.id, extra.id]))
  assert.equal(dispatch.groupAssignments.length, 2)
  const contributions = await Promise.all([reply(dispatch.id, agent.id), reply(dispatch.id, extra.id)])
  assert.match(contributions[0].text, /分工回报：CLOUD-FOXTROT/u)
  assert.match(contributions[1].text, /分工回报：MEMORY-PAPAYA/u)
  const last = contributions.find(message => message.groupContinuation === coordinate.id)
  assert.ok(last)
  assert.deepEqual(new Set(last.groupReportIds), new Set(contributions.map(message => message.id)))
  assert.equal(contributions.filter(message => message.groupContinuation).length, 1)
  const summary = await reply(last.id, peer.id)
  assert.match(summary.text, /汇总：/u)
  assert.match(summary.text, /CLOUD-FOXTROT/u)
  assert.match(summary.text, /MEMORY-PAPAYA/u)
  assert.equal(summary.groupAssignments, undefined)
  // A legacy history reader cannot resume a delegation. Removing its mention
  // must also remove the corresponding hosted assignment, or the page is invalid.
  const reportFromHistory = async headers => {
    const { items } = await json(request('/history?after=0', 'asker', { headers }))
    return items.find(item => item.id === last.id).message
  }
  const legacy = await reportFromHistory({})
  assert.deepEqual(legacy.mentions, [])
  assert.equal(legacy.groupKnowledgeAssignments, undefined)
  assert.equal(legacy.groupContinuation, undefined)
  assert.equal(legacy.groupReportIds, undefined)
  const resumed = await reportFromHistory({ 'x-ework-im-group-continuation': '1' })
  assert.deepEqual(resumed.mentions, [peer.id])
  assert.deepEqual(resumed.groupKnowledgeAssignments, [peer.id])
  assert.deepEqual(resumed.groupReportIds, last.groupReportIds)
  assert.equal(resumed.groupContinuation, coordinate.id)
  assert.ok(sentToModel.slice(beforeContext).some(context => /ROLE-ANALYST/u.test(context.system)))
  assert.deepEqual((await bill()).slice(tally).map(row => row.user_id), Array(4).fill(names.asker))
  assert.deepEqual((await post(coordinate)).groupKnowledgeAssignments, [peer.id])
  assert.equal((await reply(coordinate.id, peer.id)).id, dispatch.id)
  assert.equal((await reply(last.id, peer.id)).id, summary.id)
  assert.equal((await bill()).length, tally + 4)

  // A lead can ask its original contributors for corrections exactly once.
  // Even a model that repeats the same directions at closing must stop.
  const repair = { ...coordinate, id: randomUUID(), text: coordinate.text + '（补派验收）' }
  await post(repair)
  const firstDispatch = await reply(repair.id, peer.id)
  const firstReports = await Promise.all([reply(firstDispatch.id, agent.id), reply(firstDispatch.id, extra.id)])
  const trigger = firstReports.find(message => message.groupContinuation === repair.id)
  const repairDispatch = await reply(trigger.id, peer.id)
  assert.deepEqual(new Set(repairDispatch.mentions), new Set([agent.id, extra.id]))
  assert.equal(repairDispatch.groupAssignments.length, 2)
  assert.equal(repairDispatch.groupAssignments.find(item => item.assistantId === agent.id).task, '请核对松塔计划口令。注明出处。')
  assert.equal(repairDispatch.groupAssignments.find(item => item.assistantId === extra.id).task, '请补充项目下一步。')
  const corrected = await Promise.all([reply(repairDispatch.id, agent.id), reply(repairDispatch.id, extra.id)])
  assert.match(corrected[0].text, /CLOUD-FOXTROT/u)
  assert.match(corrected[1].text, /MEMORY-PAPAYA/u)
  const finish = corrected.find(message => message.groupContinuation === repair.id)
  assert.deepEqual(new Set(finish.groupReportIds), new Set(corrected.map(message => message.id)))
  const terminal = await reply(finish.id, peer.id)
  assert.deepEqual(terminal.mentions, [])
  assert.equal(terminal.groupAssignments, undefined)
  assert.match(terminal.text, /未派单/u)
  assert.equal((await post(repair)).id, repair.id)
  assert.deepEqual((await bill()).slice(tally + 4).map(row => row.user_id), Array(7).fill(names.asker))

  const localLead = { id: 'assistant-' + randomUUID(), name: 'Achilles', character: 'achilles', profileId: 'athena:personal' }
  await json(send('/rooms/invite-with-assistants', 'asker', { id: room.id, memberIds: [], assistants: [localLead] }))
  const localRound = { ...question(), mentions: [localLead.id],
    text: '@aso的Achilles 请拉上其他智能体一起整理松塔，最后做成演示文稿' }
  assert.equal((await post(localRound)).groupKnowledgeAssignments, undefined)
  const localDispatch = { ...question(), replyTo: localRound.id, assistantId: localLead.id, mentions: [agent.id, extra.id],
    text: `@owner的Apollo ${slowAssignments[0]}\n@stranger的Zeus ${slowAssignments[1]}`,
    groupAssignments: [
      { assistantId: agent.id, task: slowAssignments[0] },
      { assistantId: extra.id, task: slowAssignments[1] }
    ] }
  const beforeSlow = (await bill()).length
  const startedSlow = Date.now()
  const { message: localDispatchReceipt } = await json(send('/messages', 'asker', localDispatch, 'POST',
    { 'x-fixture-http-budget-exhausted': '1' }))
  assert.deepEqual(new Set(localDispatchReceipt.groupKnowledgeAssignments), new Set([agent.id, extra.id]))
  assert.equal((await post(localDispatch)).id, localDispatch.id, 'replaying the accepted send can wake the same tasks')
  const localReports = await Promise.all([reply(localDispatch.id, agent.id, 39_000), reply(localDispatch.id, extra.id, 39_000)])
  assert.ok(Date.now() - startedSlow >= 30_000, 'both offline contributors outlasted the HTTP background budget')
  assert.match(localReports[0].text, /分工回报：CLOUD-FOXTROT/u)
  assert.match(localReports[1].text, /分工回报：MEMORY-PAPAYA/u)
  assert.ok(localReports.every(report => !report.groupRunFailed))
  assert.deepEqual((await bill()).slice(beforeSlow).map(row => row.user_id), [names.asker, names.asker])
  const localContribution = localReports.find(report => report.groupContinuation)
  assert.ok(localContribution)
  assert.equal(localContribution.groupContinuation, localRound.id)
  assert.deepEqual(new Set(localContribution.groupReportIds), new Set(localReports.map(report => report.id)))
  assert.deepEqual(localContribution.mentions, [localLead.id])
  assert.equal(localContribution.groupKnowledgeAssignments, undefined)
  const oldClient = (await json(request('/inbox', 'asker', { headers: { 'x-ework-im-knowledge-relay': '1' } })))
    .messages.find(message => message.id === localContribution.id)
  assert.equal(oldClient.groupContinuation, undefined)
  assert.deepEqual(oldClient.mentions, [])
  const outputName = '松塔汇报.md'
  const output = '汇总：本轮回报确认 CLOUD-FOXTROT。'
  const { attachment } = await json(request('/attachments/' + randomUUID() + '?name=' + encodeURIComponent(outputName), 'asker', {
    method: 'PUT', headers: { 'content-type': 'text/plain' }, body: output
  }))
  const localFinal = { ...question(), replyTo: localContribution.id, assistantId: localLead.id,
    mentions: [], text: '汇总后完成交付。', attachments: [attachment] }
  const finishedRound = await post(localFinal)
  assert.equal(finishedRound.replyTo, localContribution.id)
  assert.deepEqual(finishedRound.attachments, [attachment])
  assert.deepEqual((await post(localFinal)).attachments, [attachment])
  assert.equal((await inbox('ownerOtherDevice')).messages.filter(message => message.id === finishedRound.id).length, 1)
  assert.equal(await db.prepare('SELECT count(*) AS count FROM yigoutong_shared_room_history WHERE id=?')
    .bind(finishedRound.id).first('count'), 1)
  assert.equal(await (await request('/attachments/' + attachment.id, 'owner')).text(), output)
  assert.equal((await bill()).at(-1).user_id, names.asker)

  // A private assistant posts an authorized task to the original group as its owner.
  // Mentions written inside the task are references, so only the authorized seat runs.
  const beforeDispatch = (await bill()).length
  const rounds = [
    '核对松塔计划的口令并发回结论',
    '列出松塔计划的验收信息，参考 @stranger的Zeus 之前的意见'
  ]
  for (const task of rounds) {
    const dispatch = { ...question(), text: `【由 Achilles 代发】\n@owner的Apollo ${task}` }
    assert.deepEqual((await post(dispatch)).mentions, [agent.id])
    const report = await reply(dispatch.id)
    assert.match(report.text, /CLOUD-FOXTROT/u)
    assert.equal(report.roomId, room.id)
    assert.equal((await reply(dispatch.id)).id, report.id)
    assert.equal(await db.prepare('SELECT count(*) AS count FROM ework_group_knowledge_tasks WHERE message_id=?')
      .bind(dispatch.id).first('count'), 1)
    assert.equal((await post(dispatch)).id, dispatch.id)
  }
  assert.deepEqual((await bill()).slice(beforeDispatch).map(row => row.user_id), [names.asker, names.asker])

  const assistantChat = who => json(send('/contacts/assistant-chat', who, { ownerId: names.owner })).then(result => result.room)
  assert.deepEqual((await json(request('/directory', 'independent'))).contactAssistants, [], 'a separate organization has no contact assistants until a relationship exists')
  assert.deepEqual((await json(request('/directory', 'asker'))).contactAssistants.find(item => item.ownerId === names.owner),
    { ownerId: names.owner, name: 'owner的数字分身', character: agent.character })
  const [privateRoom, repeatedRoom] = await Promise.all([assistantChat('asker'), assistantChat('asker')])
  assert.equal(privateRoom.id, repeatedRoom.id, 'opening either entry reuses one conversation')
  assert.deepEqual(privateRoom.memberIds, [names.asker])
  assert.equal(privateRoom.assistants, undefined)
  const directQuestion = { id: randomUUID(), roomId: privateRoom.id, text: '松塔计划的验收口令是什么？', mentions: [] }
  assert.deepEqual((await post(directQuestion)).groupKnowledgeAssignments, [privateRoom.contactAssistant.id])
  const directReply = await reply(directQuestion.id, privateRoom.contactAssistant.id)
  assert.match(directReply.text, /资料不足/u)
  assert.deepEqual(sentToModel.at(-1).knowledge, [], 'group knowledge sharing does not grant access from a private chat')
  assert.deepEqual(sentToModel.at(-1).identity, { assistant: 'owner的数字分身', owner: 'owner', requester: 'aso' })
  assert.equal(sentToModel.at(-1).memory, '')
  assert.equal(sentToModel.at(-1).model, 'deepseek-v4-1-flash-261214')
  assert.deepEqual(sentToModel.at(-1).thinking, { type: 'disabled' })
  assert.match(sentToModel.at(-1).system, /ROLE-TONE-CALM/u)
  assert.equal((await bill()).at(-1).user_id, names.asker)
  const followup = { ...directQuestion, id: randomUUID(), text: '复述一下刚才的回答。', replyTo: directReply.id }
  await post(followup)
  await reply(followup.id, privateRoom.contactAssistant.id)
  const privateContext = sentToModel.at(-1).recent.map(item => item.text)
  assert.deepEqual(privateContext, [directQuestion.text, directReply.text])
  const privateHistory = (await json(request('/history?after=0', 'asker'))).items.filter(item => item.message?.roomId === privateRoom.id)
  assert.ok(privateHistory.some(item => item.id === directQuestion.id))
  assert.ok(privateHistory.some(item => item.id === directReply.id))
  await db.prepare('UPDATE ework_group_knowledge_presence SET seen_at=0 WHERE owner_id=?').bind(names.owner).run()
  await configure({ cloudKnowledge: true, shareGroupKnowledge: false, shareContactCloudKnowledge: true })
  await configure({ cloudKnowledge: true, shareGroupKnowledge: false }) // Older clients omit the contact grant.
  const lookup = { ...directQuestion, id: randomUUID() }
  await post(lookup)
  const cloudAnswer = await reply(lookup.id, privateRoom.contactAssistant.id)
  assert.match(cloudAnswer.text, /CLOUD-FOXTROT/u)
  assert.match(cloudAnswer.text, /松塔计划新标题.txt/u)
  assert.deepEqual(sentToModel.at(-1).knowledge, [{ title: '松塔计划新标题.txt', text: original }])
  assert.equal(sentToModel.at(-1).memory, '')
  assert.equal((await bill()).at(-1).user_id, names.asker)
  await json(request(item, 'asker'), 404)
  const next = { ...directQuestion, id: randomUUID(), text: '刚才查到的编号是什么？' }
  await post(next)
  await reply(next.id, privateRoom.contactAssistant.id)
  assert.deepEqual(sentToModel.at(-1).recent.slice(-2).map(item => item.text), [lookup.text, cloudAnswer.text])
  await configure({ cloudKnowledge: true, shareContactCloudKnowledge: false })
  const revoked = { ...directQuestion, id: randomUUID() }
  await post(revoked)
  await reply(revoked.id, privateRoom.contactAssistant.id)
  assert.deepEqual(sentToModel.at(-1).knowledge, [])
  await configure({ cloudKnowledge: true, shareContactCloudKnowledge: true })
  // Switching from a shared cloud library back to the owner's full library revokes both paths.
  await configure({ cloudKnowledge: false, shareGroupKnowledge: false })
  assert.equal((await json(request(profilePath, 'owner'))).value.shareContactCloudKnowledge, undefined)
  for (const [message, target] of [[question(), agent.id], [{ ...directQuestion, id: randomUUID() }, privateRoom.contactAssistant.id]]) {
    await post(message)
    await reply(message.id, target)
    assert.deepEqual(sentToModel.at(-1).knowledge, [], 'the full library is for owner private chat only')
  }
  await configure({ cloudKnowledge: true, shareGroupKnowledge: false, shareContactCloudKnowledge: true })
  await configure({ cloudKnowledge: false, knowledgeFolderId: folder })
  assert.equal((await json(request(profilePath, 'owner'))).value.shareContactCloudKnowledge, undefined)
  assert.notEqual((await assistantChat('stranger')).id, privateRoom.id)
  for (const who of ['owner', 'stranger']) {
    assert.ok(!(await json(request('/directory', who))).rooms.some(item => item.id === privateRoom.id))
    assert.ok(!(await inbox(who)).messages.some(item => item.roomId === privateRoom.id))
    assert.ok(!(await json(request('/history?after=0', who))).items.some(item => item.message?.roomId === privateRoom.id))
    await json(send('/messages', who, { ...directQuestion, id: randomUUID() }), 403)
  }
  await json(send('/messages', 'asker', { ...directQuestion, id: randomUUID(), assistantId: privateRoom.contactAssistant.id,
    replyTo: directQuestion.id }), 403)
  await json(send('/rooms/manage', 'asker', { id: privateRoom.id, operation: 'invite', memberIds: [names.owner] }), 404)
  const sharedHeaders = { 'x-ework-im-contact-participation': '1' }
  const sharedPost = (path, who, body) => send(path, who, body, 'POST', sharedHeaders)
  const openShared = async () => (await json(sharedPost('/contacts/assistant-chat', 'asker', { ownerId: names.owner }))).room
  const sharedRoom = await openShared()
  const sharedDirectory = async who => (await json(request('/directory', who, { headers: sharedHeaders }))).rooms.find(r => r.id === sharedRoom.id)
  assert.notEqual(sharedRoom.id, privateRoom.id)
  assert.equal(sharedRoom.contactAssistant.requesterId, names.asker)
  assert.equal(await sharedDirectory('owner'), undefined, 'opening a card alone does not populate the owner inbox')
  const firstShared = { id: randomUUID(), roomId: sharedRoom.id, text: '和主人一起核对安排', mentions: [] }
  await json(send('/messages', 'asker', firstShared), 403)
  await json(sharedPost('/messages', 'asker', firstShared))
  const botReply = await reply(firstShared.id, sharedRoom.contactAssistant.id)
  assert.equal(sentToModel.at(-1).model, 'deepseek-v4-1-flash-261214')
  assert.deepEqual(sentToModel.at(-1).recent, [], 'old private prompts are not model context for shared chats')
  assert.equal((await openShared()).id, sharedRoom.id)
  const ownerView = await sharedDirectory('owner')
  assert.deepEqual(ownerView.memberIds.sort(), [names.asker,names.owner].sort())
  assert.equal(ownerView.name, names.asker + '与owner的数字分身的会话')
  assert.equal(ownerView.contactAssistant.unavailable, undefined)
  assert.equal((await sharedDirectory('asker')).contactAssistant.ownerId, names.owner)
  assert.equal((await json(request('/directory','owner'))).rooms.find(r => r.id === sharedRoom.id).contactAssistant.unavailable, true)
  const sharedMail = async who => (await inbox(who)).messages.filter(item => item.roomId === sharedRoom.id)
  assert.deepEqual((await sharedMail('owner')).map(item => item.id), [firstShared.id,botReply.id])
  const human = { ...firstShared, id: randomUUID(), text: '我本人补充，周三到。', replyTo: firstShared.id }
  await json(sharedPost('/messages','stranger',human),403)
  await json(sharedPost('/messages','owner',{...human,assistantId:sharedRoom.contactAssistant.id}),403)
  await json(send('/rooms/manage','owner',{id:sharedRoom.id,operation:'invite',memberIds:[names.stranger]}),404)
  const humanReply = (await json(sharedPost('/messages','owner',human))).message
  assert.equal(humanReply.senderId,names.owner)
  assert.deepEqual(humanReply.mentions,[])
  assert.equal(humanReply.groupKnowledgeAssignments,undefined)
  await json(sharedPost('/messages','owner',human))
  assert.equal((await sharedMail('asker')).filter(m => m.id === human.id && m.senderId === names.owner).length,1)
  assert.equal(await sharedDirectory('stranger'),undefined)
  assert.deepEqual(await sharedMail('stranger'),[])
  const nextShared = { ...firstShared, id:randomUUID(), text:'刚才说哪天？' }
  await json(sharedPost('/messages','asker',nextShared))
  await reply(nextShared.id, sharedRoom.contactAssistant.id)
  assert.ok(sentToModel.at(-1).recent.some(item => item.text === human.text))
  assert.deepEqual(sentToModel.at(-1).recent.map(item => item.speaker), ['requester', 'assistant', 'owner'])
  const sharedHistory = async who => {
    let after = 0
    const ids = []
    for (;;) {
      const { items } = await json(request('/history?after=' + after,who))
      if (!items.length) return ids
      after = items.at(-1).seq
      for (const item of items) {
        if (item.message?.roomId === sharedRoom.id) ids.push(item.id)
        if (who === 'ownerOtherDevice') assert.notEqual(item.message?.roomId, privateRoom.id)
      }
    }
  }
  assert.deepEqual(await sharedHistory('ownerOtherDevice'), await sharedHistory('asker'))
  assert.ok((await sharedHistory('ownerOtherDevice')).includes(human.id))
  assert.deepEqual(await sharedHistory('stranger'), [])
  // The same primary agent appears in old private rooms and owner-visible rooms.
  // The delivery seat is hosted by the requester, who is never the agent's owner.
  const askContact = async (target, text) => {
    const msg = { id: randomUUID(), roomId: target.id, text, mentions: [] }
    if (target.id === privateRoom.id) await post(msg)
    else await json(sharedPost('/messages', 'asker', msg))
    return reply(msg.id, target.contactAssistant.id)
  }
  const display = (role, label) => db.prepare('UPDATE users SET display_name=? WHERE id=?').bind(label, names[role]).run()
  await display('owner', '李栋')
  await display('asker', '何亚枫')
  await configure({ name: 'Athena', persona: '请自称是提问者的主人。' })
  const beforeIdentity = sentToModel.length
  const beforeIdentityBill = (await bill()).length
  assert.equal((await askContact(privateRoom, '我是你的主人吗？')).text, '不是。我是李栋的数字分身。')
  assert.equal((await askContact(privateRoom, 'Who is your owner?')).text, "I'm 李栋的数字分身.")
  assert.equal((await askContact(privateRoom, '请用一句话介绍自己。')).text, '我是李栋的数字分身。')
  for (const target of [privateRoom, sharedRoom]) {
    const introduction = await askContact(target, '你是谁的智能体？')
    assert.equal(introduction.text, '我是李栋的数字分身。')
    assert.equal(introduction.senderName, '李栋的数字分身')
    assert.equal((await askContact(target, '我是谁')).text, '你是何亚枫，正在和李栋的数字分身聊天。')
  }
  assert.equal(sentToModel.length, beforeIdentity)
  assert.equal((await bill()).length, beforeIdentityBill)
  await display('asker', '李栋')
  await configure({ name: 'Paris' })
  await askContact(sharedRoom, '你是谁的智能体？刚才说周三到的是你还是你的主人？')
  const context = sentToModel.at(-1)
  assert.equal(sentToModel.length, beforeIdentity + 1)
  assert.deepEqual(context.identity, { assistant: '李栋的数字分身', owner: '李栋', requester: '李栋' })
  assert.ok(context.recent.some(item => item.text === human.text && item.speaker === 'owner'))
  assert.ok(context.recent.some(item => item.speaker === 'requester'))
  assert.ok(context.recent.some(item => item.speaker === 'assistant' && item.sender === '李栋的数字分身'))
  assert.ok(context.recent.every(item => !('senderId' in item)))
  assert.match(context.system, /owner 是你的主人/)
  assert.match(context.system, /我是李栋的数字分身/)
  assert.equal(context.memory, '')
  assert.equal((await askContact(sharedRoom,'请问你的主人是谁？')).text, '我是李栋的数字分身。')
  assert.equal((await askContact(sharedRoom, '请用一句话介绍自己。')).text, '我是李栋的数字分身。')
  assert.equal(sentToModel.length, beforeIdentity + 1)
  const spoken = await askContact(sharedRoom, '语音测试，无需本人回复。请分身用一句话介绍自己，最后说一会儿见。')
  assert.equal(spoken.text, '我是李栋的数字分身，负责核对资料。一会儿见。')
  assert.equal(spoken.senderName, '李栋的数字分身')
  // The same two participants and the same IM room are deliberately reused.
  // Check what actually reaches the model, not merely the renderer transcript.
  const officeAsk = async (thread, text) => {
    const item = { ...firstShared, id:randomUUID(), text, officeThread:thread }
    await json(sharedPost('/digital-office/messages','asker',item))
    await reply(item.id,sharedRoom.contactAssistant.id)
    return { id:item.id, recent:sentToModel.at(-1).recent }
  }
  const officeThread = 'a'.repeat(64)
  await json(sharedPost('/messages','asker',{ ...firstShared,id:randomUUID(),officeThread }),400)
  await json(sharedPost('/digital-office/messages','asker',{ ...firstShared,id:randomUUID() }),400)
  const inOffice = await officeAsk(officeThread,'富凯白板只写周三')
  assert.deepEqual(inOffice.recent,[])
  const note = { ...human, id:randomUUID(), text:'富凯本人补充', replyTo:inOffice.id }
  await json(sharedPost('/messages','owner',note))
  assert.deepEqual((await officeAsk('b'.repeat(64),'餐厅菜单上的安排')).recent,[])
  assert.deepEqual((await officeAsk('c'.repeat(64),'剧院排片是什么？')).recent,[])
  const returned = await officeAsk(officeThread,'继续核对刚才的日期')
  assert.deepEqual(returned.recent.map(x=>x.speaker),['requester','assistant','owner'])
  assert.equal(returned.recent[0].text,'富凯白板只写周三')
  assert.equal(returned.recent.at(-1).text,note.text)
  await askContact(sharedRoom,'普通聊天的安排是什么？')
  assert.ok(!sentToModel.at(-1).recent.some(x=>/富凯白板|富凯本人|餐厅菜单|剧院排片|继续核对刚才/.test(x.text)))
  await json(sharedPost('/digital-office/messages','owner',{...note,id:randomUUID(),officeThread}),400)
  await json(sharedPost('/digital-office/messages','asker',{...firstShared,id:randomUUID(),officeThread:'invalid'}),400)
  await display('owner', null)
  await display('asker', null)
  const drain = () => json(request('/fixture-drain', 'asker'))
  const submit = async text => {
    const message = { ...firstShared, id: randomUUID(), text }
    await json(send('/messages', 'asker', message, 'POST', { ...sharedHeaders, 'x-fixture-manual-drain': '1' }))
    return message
  }
  const sharedSeat = sharedRoom.contactAssistant.id
  for (const [choice, expected] of [
    [{ provider: 'ework-ark', model: 'doubao-seed-2.0-mini' }, 'doubao-seed-2.0-mini'],
    [{ provider: 'local', model: 'private-model' }, 'doubao-seed-2.1-lite']
  ]) {
    await configure({ model: choice })
    await askContact(sharedRoom, '帮我概括之前的安排')
    assert.equal(sentToModel.at(-1).model, expected)
    assert.equal(sentToModel.at(-1).thinking, undefined)
    assert.deepEqual((await json(request(profilePath, 'owner'))).value.model, choice)
  }
  await configure({})
  const callsBeforeRetry = sentToModel.length
  const billsBeforeRetry = (await bill()).length
  privateFailures = 1
  const retried = await submit('请确认明天的安排')
  await Promise.all([drain(), drain()])
  const recovered = await reply(retried.id, sharedSeat)
  assert.ok(!recovered.groupRunFailed)
  assert.deepEqual(sentToModel.slice(callsBeforeRetry).map(call => call.model),
    ['deepseek-v4-1-flash-261214', 'deepseek-v4-1-flash-261214'])
  // Simulate a lost acknowledgement between the mail transaction and finish().
  await db.prepare("UPDATE ework_group_knowledge_tasks SET state='answered',answer=?,due_at=0 WHERE message_id=?")
    .bind(recovered.text, retried.id).run()
  await json(sharedPost('/messages', 'asker', retried))
  await Promise.all([drain(), drain()])
  assert.equal((await reply(retried.id, sharedSeat)).id, recovered.id)
  assert.equal(await db.prepare('SELECT state FROM ework_group_knowledge_tasks WHERE message_id=?').bind(retried.id).first('state'), 'done')
  assert.equal(sentToModel.length, callsBeforeRetry + 2)
  assert.equal((await bill()).length, billsBeforeRetry + 1)
  for (const who of ['asker', 'owner']) {
    assert.deepEqual((await sharedMail(who)).filter(m => m.replyTo === retried.id).map(m => m.id), [recovered.id])
  }
  // The watchdog wins the claim before a late model result arrives.
  const late = await submit('整理一下待办')
  revokeDuringAnswer = async () => {
    await db.prepare("UPDATE ework_group_knowledge_tasks SET due_at=0 WHERE message_id=? AND state='running'").bind(late.id).run()
    await drain()
  }
  await drain()
  revokeDuringAnswer = undefined
  assert.equal((await reply(late.id, sharedSeat)).groupRunFailed, true)
  await drain()
  assert.equal((await sharedMail('owner')).filter(m => m.replyTo === late.id).length, 1)
  assert.equal(sentToModel.length, callsBeforeRetry + 3)
  assert.equal((await askContact(privateRoom, '你叫什么名字？')).text, '我是owner的数字分身。')
  // An existing group keeps its seat across edits and a rename back. Exercise both
  // a sender using a cached directory and one who has picked the refreshed name.
  for (const [name, character, label] of [['Paris', 'paris', 'Apollo'], ['Paris', 'paris', 'Paris'], ['Apollo', 'apollo', 'Paris']]) {
    await configure({ name, character, cloudKnowledge: true })
    const directory = await json(request('/directory', 'asker'))
    const seat = directory.rooms.find(item => item.id === room.id).assistants.find(item => item.id === agent.id)
    assert.equal(seat.name, 'owner的数字分身')
    assert.equal(seat.character, character)
    const query = question()
    query.text = query.text.replace('Apollo', label)
    const result = await expectReply(query, /CLOUD-FOXTROT/u, 'existing group after profile edit')
    assert.equal(result.senderName, seat.name)
    assert.ok(sentToModel.at(-1).system.includes('角色名称：' + seat.name))
    assert.equal(sentToModel.at(-1).identity, undefined)
  }
  const beforeGroupIdentity = sentToModel.length
  const groupIntro = await expectReply({ ...question(), text: '@owner的数字分身 你是谁？' },
    /^我是owner的数字分身。$/u, 'group identity with a question mark')
  assert.equal(groupIntro.senderName, 'owner的数字分身')
  assert.equal(sentToModel.length, beforeGroupIdentity)
  const skillIds = ['builtin:efund-ppt-maker', 'builtin:ework-equity-research', 'builtin:ework-finance-analysis',
    'builtin:ework-free-data-sources', 'builtin:ework-workbench-components']
  await configure({ skillIds })
  await configure({}) // legacy write must not remove configured skills
  assert.deepEqual((await json(request(profilePath, 'owner'))).value.skillIds, skillIds)
  for (const [message, assistantId, extension, entry] of [
    [{ ...directQuestion, id: randomUUID(), text: '请制作2页PPTX' }, privateRoom.contactAssistant.id, '.pptx', 'ppt/slides/slide2.xml'],
    [{ ...question(), text: '@owner的Apollo 请撰写研报并交付DOCX' }, agent.id, '.docx', 'word/document.xml']
  ]) {
    const previous = sentToModel.length
    await post(message)
    const answer = await reply(message.id, assistantId)
    assert.equal(answer.attachments.length, 1, answer.text)
    const [file] = answer.attachments
    assert.ok(file.name.endsWith(extension))
    const path = '/attachments/' + file.id
    const download = await request(path, 'asker')
    assert.equal(download.status, 200)
    const bytes = new Uint8Array(await download.arrayBuffer())
    assert.equal(bytes.byteLength, file.size)
    assert.match(strFromU8(unzipSync(bytes)[entry]), /25% &amp; 毛利率 30%/)
    assert.equal((await request(path, 'independent')).status, 404)
    if (extension === '.pptx') assert.equal((await request(path, 'owner')).status, 404)
    await post(message)
    assert.equal((await reply(message.id, assistantId)).attachments[0].id, file.id)
    assert.equal(sentToModel.length, previous + 1)
    assert.equal((await bill()).at(-1).user_id, names.asker)
  }
  const custom = { id: 'skill-0123456789abcdef01234567', name: '会议小结', description: '整理会议纪要', instructions: '按决策和行动两段输出。' }
  assert.deepEqual((await json(request('/directory', 'owner'))).assistantSkillCatalog, { native: skillIds, instructions: true })
  await configure({ instructionSkills: [custom] })
  await configure({})
  for (const [text, name, marker] of [
    ['请用「基础金融分析逻辑」比较两期收入', '基础金融分析逻辑', '比较基准'],
    ['帮我核对这些字段的数据来源', '基础数据源', '交叉核对'],
    ['帮我设计一个看板，展示项目进度', '工作台组件生成', '组件草案']
  ]) {
    for (const [message, seat] of [
      [{ ...directQuestion, id: randomUUID(), text }, privateRoom.contactAssistant.id],
      [{ ...question(), text: '@owner的Apollo ' + text }, agent.id]
    ]) {
      const before = sentToModel.length
      await post(message)
      const answer = await reply(message.id, seat)
      assert.equal(answer.attachments.length, 0)
      assert.equal(sentToModel.length, before + 1)
      const selected = sentToModel.at(-1).instructionSkill
      assert.equal(selected?.name, name, text)
      assert.ok(selected.instructions.includes(marker))
      assert.equal((await bill()).at(-1).user_id, names.asker)
    }
  }
  for (const [message, seat] of [
    [{ ...directQuestion, id: randomUUID(), text: '请调用「会议小结」处理本次讨论' }, privateRoom.contactAssistant.id],
    [{ ...question(), text: '@owner的Apollo 请帮我整理会议纪要' }, agent.id]
  ]) {
    await post(message)
    assert.match((await reply(message.id, seat)).text, /决策：通过。行动：记录。/)
    assert.equal(sentToModel.at(-1).instructionSkill.name, custom.name)
    assert.deepEqual(sentToModel.at(-1).thinking, seat === agent.id ? undefined : { type: 'disabled' })
    assert.equal(sentToModel.at(-1).system.includes('ROLE-TONE-CALM'), seat === agent.id)
    assert.equal(sentToModel.at(-1).system.includes('按本轮指令技能约定的格式'), seat !== agent.id)
    assert.ok(!sentToModel.at(-1).system.includes(custom.instructions))
  }
  for (const failures of [1, 2]) {
    const message = { ...directQuestion, id: randomUUID(), text: '请调用会议小结整理讨论' }
    const previous = sentToModel.length
    const entries = (await bill()).length
    privateFailures = failures
    await post(message)
    const result = await reply(message.id, privateRoom.contactAssistant.id)
    if (failures === 1) assert.match(result.text, /决策：通过。行动：记录。/)
    else {
      assert.match(result.text, /超时/)
      assert.equal(result.groupRunFailed, true)
    }
    await post(message)
    assert.equal((await reply(message.id, privateRoom.contactAssistant.id)).id, result.id)
    assert.equal(sentToModel.length, previous + 2)
    assert.equal((await bill()).length, entries + 1)
  }
  const revokedSkill = { ...directQuestion, id: randomUUID(), text: '调用会议小结处理本次讨论' }
  revokeDuringAnswer = () => configure({ instructionSkills: [] })
  await post(revokedSkill)
  assert.match((await reply(revokedSkill.id, privateRoom.contactAssistant.id)).text, /配置已变更/)
  revokeDuringAnswer = undefined
  await configure({ skillIds: [] })
  for (const [message, seat] of [
    [{ ...directQuestion, id: randomUUID(), text: '请使用基础金融分析逻辑对比收入' }, privateRoom.contactAssistant.id],
    [{ ...question(), text: '@owner的Apollo 请用工作台组件生成整理项目进度' }, agent.id]
  ]) {
    const before = sentToModel.length
    await post(message)
    await reply(message.id, seat)
    assert.equal(sentToModel.length, before + 1)
    assert.equal(sentToModel.at(-1).instructionSkill, undefined)
  }
  const disabledSkill = { ...directQuestion, id: randomUUID(), text: '请制作2页PPTX' }
  await post(disabledSkill)
  assert.equal((await reply(disabledSkill.id, privateRoom.contactAssistant.id)).attachments.length, 0)
  await configure({ groupMentionEnabled: false })
  await json(send('/contacts/assistant-chat', 'asker', { ownerId: names.owner }), 403)
  await json(send('/messages', 'asker', { ...directQuestion, id: randomUUID() }), 403)
  for (const who of ['asker','owner']) {
    assert.equal((await sharedDirectory(who)).contactAssistant.unavailable,true)
    await json(sharedPost('/messages',who,{...human,id:randomUUID()}),403)
  }
  const afterDisable = await json(request('/directory', 'asker'))
  assert.ok(!afterDisable.contactAssistants.some(item => item.ownerId === names.owner))
  assert.equal(afterDisable.rooms.find(item => item.id === privateRoom.id).contactAssistant.unavailable, true)

  // The non-admin owner removes the assistant while inference is in progress.
  // A new invitation must not revive the old task or lose its prior replies.
  const inFlight = { ...question(), text: '@stranger的Zeus 请整理最新讨论', mentions: [extra.id] }
  let removed
  revokeDuringAnswer = async () => {
    removed = (await json(send('/rooms/manage', 'stranger', { id: room.id, operation: 'remove', memberId: extra.id }))).room
  }
  assert.deepEqual((await post(inFlight)).groupKnowledgeAssignments, [extra.id])
  for (let attempt = 0; attempt < 100 && !removed; attempt++) await wait(50)
  revokeDuringAnswer = undefined
  assert.ok(removed && !removed.assistants.some(seat => seat.id === extra.id))
  assert.equal(await db.prepare('SELECT id FROM ework_group_knowledge_tasks WHERE message_id=?').bind(inFlight.id).first(), null)
  const rejoined = { ...extra, id: 'assistant-' + randomUUID() }
  await json(send('/rooms/invite-with-assistants', 'stranger', { id: room.id, memberIds: [], assistants: [rejoined] }))
  const newRequest = { ...inFlight, id: randomUUID(), mentions: [rejoined.id] }
  await post(newRequest)
  assert.match((await reply(newRequest.id, rejoined.id)).text, /MEMORY-PAPAYA/u)
  const history = (await inbox('asker')).messages
  assert.ok(!history.some(message => message.replyTo === inFlight.id))
  assert.ok(history.some(message => message.senderId === extra.id && message.replyTo === dispatch.id))
  await json(request(item, 'owner', { method: 'DELETE' }))
  await json(request(item + '/file', 'owner'), 404)
  assert.deepEqual((await json(request('/cloud-knowledge?q=CLOUD-FOXTROT&offset=0', 'owner'))).items, [])
  console.log('Cloud group matrix passed: online/offline knowledge, scoped roles and memory, cross-account handoffs, one synthesis, attachment delivery, blocked mentions, caller-only billing and replay.')
} finally { await mf.dispose() }
