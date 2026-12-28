import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { hash } from '../services/accounts/auth.js'
import { selectInstructionSkill } from '../services/messaging/cloud-skills.js'
import { AssistantMemories } from '../src/main/memory/assistant-memories'
import { syncAccountAssistants } from '../src/main/messaging/assistant-sync'
import { MessagingCloud } from '../src/main/messaging/cloud'
import { AthenaService } from '../src/main/messaging/athena'
import { MessagingService } from '../src/main/messaging/service'
import { MessagingStore } from '../src/main/messaging/store'
import { assistantGroupPermissions } from '../src/shared/athena-profile'
import { restoreGuideSelections, skillsForCatalog } from '../src/shared/assistant-guides'

const native = ['builtin:efund-ppt-maker', 'builtin:ework-equity-research']
const skill = { id: 'skill-0123456789abcdef01234567', name: '会议小结', description: '整理会议纪要', instructions: '按决策和行动两段输出。' }
const accounts = { owner: '1'.repeat(64), other: '2'.repeat(64), migration: '3'.repeat(64), guides: '4'.repeat(64), portrait: '5'.repeat(64), speaker: '6'.repeat(64), twin: '7'.repeat(64) }
const profile = { name: '评审助手', character: 'athena', persona: '记录明确的偏好并给出出处。',
  model: { provider: 'ework-ark', model: 'deepseek-v4.1-flash' }, knowledgeFolderId: 'a'.repeat(32) }
const memory = { enabled: false, records: [{
  id: randomUUID(), title: '汇报用中文', content: '在周报中先列结果。', kind: 'preference', status: 'active',
  manualLocked: true, pinned: false, createdAt: 1, updatedAt: 2, lastConfirmedAt: 2
}] }
const syncPath = (kind, assistantId = 'athena:personal') => '/assistant-sync/' + kind + '/' + encodeURIComponent(assistantId)
let mf
let db

beforeAll(async () => {
  const { outputFiles: [bundle] } = await build({
    entryPoints: ['services/messaging/worker.js'], bundle: true, write: false, format: 'esm',
    platform: 'neutral', external: ['node:*']
  })
  mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
    modules: true, script: bundle.text, compatibilityDate: '2026-08-27', compatibilityFlags: ['nodejs_compat'],
    d1Databases: { ACCOUNTS_DB: 'assistant-sync-test' }
  }] }))
  db = await mf.getD1Database('ACCOUNTS_DB')
  for (const migration of ['0001_accounts.sql', '0026_yigoutong_assistant_sync.sql', '0027_yigoutong_assistant_memory_pages.sql']) {
    const sql = await readFile(new URL('../services/accounts/migrations/' + migration, import.meta.url), 'utf8')
    await db.exec(sql.replaceAll('\n', ' '))
  }
  const expiresAt = Math.floor(Date.now() / 1000) + 3600
  const invite = hash('assistant-sync-fixture')
  await db.prepare('INSERT INTO invites(hash,expires_at,max_uses) VALUES(?,?,?)').bind(invite, expiresAt, Object.keys(accounts).length).run()
  for (const [user, token] of Object.entries(accounts)) {
    await db.prepare('INSERT INTO users(id,username,password_hash,invite_hash,created_at) VALUES(?,?,?,?,?)')
      .bind(user, user, 'fixture-only', invite, expiresAt - 3600).run()
    await db.prepare('INSERT INTO sessions(hash,user_id,expires_at) VALUES(?,?,?)').bind(hash(token), user, expiresAt).run()
  }
}, 30000)

afterAll(async () => { await mf?.dispose() })

async function request(path, user = 'owner', init = {}) {
  return mf.dispatchFetch('https://assistant-sync.test/v1/messaging' + path, { ...init, headers: {
    ...(user && { authorization: 'Bearer ' + accounts[user] }), ...init.headers
  } })
}

function put(path, revision, value, user) {
  return request(path, user, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ revision, value }) })
}

async function json(pending, status = 200) {
  const response = await pending
  const body = await response.json()
  expect(response.status, JSON.stringify(body)).toBe(status)
  expect(response.headers.get('cache-control')).toBe('no-store')
  return body
}

describe('account-bound assistant sync', () => {
  it('migrates the local voice once, persists changes through the account service and never reads another account', async () => {
    const root = await mkdtemp(join(tmpdir(), 'office-primary-voice-'))
    const services = []
    const legacyVoice = vi.fn(()=>'male-bright')
    function device(folder, legacy) {
      const service = new MessagingService({
        root:join(root,folder), account:{authenticated:true,accountId:'twin',generation:1,subscribeSessionChanged:()=>()=>{}},
        legacyVoice:legacy, athena:new AthenaService({skills:()=>[]}),
        cloud:new MessagingCloud((route,init,signal)=>route==='/directory' ?
          Promise.resolve(Response.json({self:{id:'twin',name:'小钟'},organization:null,contacts:[],rooms:[],
            assistantSync:true,assistantAppearance:true,assistantVoice:true})) : request(route,'twin',{...init,signal})),
        changed(){},foreground:()=>true,chooseFiles:async()=>[],capture:async()=>null
      })
      services.push(service)
      return service
    }
    const getVoice = async()=> (await json(request(syncPath('profile'),'twin'))).value.voice
    try {
      const first = device('first',legacyVoice)
      expect(first.primaryVoice('twin')).toBe('male-bright')
      expect(first.primaryVoice('other','male-clear')).toBeUndefined()
      expect(first.primaryVoice('twin','unknown')).toBeUndefined()
      await first.request({action:'refresh'})
      await vi.waitFor(async()=>expect(await getVoice()).toBe('male-bright'))
      const old=await first.request({action:'athena-profile',accountId:'twin'})
      expect(first.primaryVoice('twin','female-light')).toBe('female-light')
      await first.request({action:'save-athena-profile',accountId:'twin',initialProfile:old,profile:{...old,persona:'新设定'}})
      await vi.waitFor(async()=>expect(await getVoice()).toBe('female-light'))
      await expect(first.request({action:'create-assistant',accountId:'twin',profile:{...profile,voice:'female-steady'}}))
        .rejects.toThrow('只有主智能体')
      const second=device('second')
      await second.request({action:'refresh'})
      await vi.waitFor(()=>expect(second.primaryVoice('twin')).toBe('female-light'))
      expect(first.primaryVoice('twin','auto')).toBe('auto')
      await vi.waitFor(async()=>expect(await getVoice()).toBe('auto'))
      first.stop()
      services.shift()
      expect(device('first',legacyVoice).primaryVoice('twin')).toBe('auto')
      expect(legacyVoice).toHaveBeenCalledTimes(1)
      expect(legacyVoice).toHaveBeenCalledWith('twin')
    } finally {
      for (const service of services) service.stop()
      await rm(root,{recursive:true,force:true})
    }
  })
  it('syncs just the primary voice preset, supports old clients and explicit auto, and keeps device mute private', async () => {
    const root = await mkdtemp(join(tmpdir(), 'office-voice-devices-'))
    const first = new MessagingStore(join(root,'one'), 'speaker', '小林')
    const second = new MessagingStore(join(root,'two'), 'speaker', '小林')
    const cloud = new MessagingCloud((path, init, signal) => request(path, 'speaker', { ...init, signal }))
    const sync = (store, voice) => syncAccountAssistants({
      owner:'speaker', store, cloud, appearance:true, voice, signal:new AbortController().signal, current() {}, changed() {}
    })
    const path = syncPath('profile')
    const read = () => json(request(path, 'speaker'))
    try {
      first.saveAthenaProfile({...profile,voice:'male-calm'})
      await sync(first)
      expect((await read()).value.voice).toBeUndefined()
      expect(first.athenaProfile().voice).toBe('male-calm')
      await sync(first,true)
      expect((await read()).value.voice).toBe('male-calm')
      await sync(second,true)
      expect(second.athenaProfile().voice).toBe('male-calm')
      await json(put(path,(await read()).revision,{...profile,persona:'旧端编辑角色'},'speaker'))
      expect((await read()).value.voice).toBe('male-calm')
      second.saveAthenaProfile({...second.athenaProfile(),voice:'female-light'})
      await sync(second,true)
      await sync(first,true)
      expect(first.athenaProfile()).toMatchObject({voice:'female-light',persona:'旧端编辑角色'})
      first.saveAthenaProfile({...first.athenaProfile(),voice:'auto'})
      await sync(first,true)
      await sync(second,true)
      expect(second.athenaProfile().voice).toBe('auto')
      const { revision } = await read()
      for (const invalid of [{voice:'constructor'},{voice:'custom'},{voice:0},{voice:null},{readAloud:true},{voice:{name:'x'}}])
        await json(put(path, revision, {...profile,...invalid}, 'speaker'),400)
      await json(put(syncPath('profile','athena:'+randomUUID()),0,{...profile,voice:'female-light'},'speaker'),400)
      expect((await read()).revision).toBe(revision)
    } finally {
      first.close()
      second.close()
      await rm(root, { recursive:true, force:true })
    }
  })
  it('locks primary names on old conversations, directory changes and local profile writes without renaming children', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ework-locked-primary-'))
    const main = 'athena:personal', child = 'athena:' + randomUUID(), seat = 'assistant-' + randomUUID()
    let store = new MessagingStore(root, 'alice')
    const directory = (name, peerName) => ({
      self: { id: 'alice', name }, organization: { id: 'org', name: '演练' },
      contacts: [{ id: 'bob', name: peerName }],
      contactAssistants: [{ ownerId: 'bob', character: 'zeus', name: '手动名乙' }],
      rooms: [
        { id: 'direct', ownerId: 'bob', memberIds: ['alice', 'bob'], name: '手动名乙',
          contactAssistant: { id: 'b', ownerId: 'bob', requesterId: 'alice', character: 'zeus', name: '手动名乙' } },
        { id: 'team', ownerId: 'alice', memberIds: ['alice', 'bob'], name: '项目组', assistants: [
          { id: seat, ownerId: 'alice', profileId: main, name: '手动名甲' },
          { id: 'b', ownerId: 'bob', profileId: main, name: '手动名乙' },
          { id: 'c', ownerId: 'alice', profileId: child, name: '速记' }
        ] }
      ]
    })
    try {
      store.saveAthenaProfile({ ...profile, name: '手动名甲' })
      store.saveAthenaProfile({ ...profile, name: '速记' }, child)
      const old = { id: main, title: '手动名甲', kind: 'direct', memberIds: ['alice', main] }
      store.upsertConversation(old, 1)
      store.saveDirectory(directory('小林', '小林'))
      expect(store.athenaProfile().name).toBe('小林的数字分身')
      expect(store.directory().rooms[1].assistants.map(a => a.name)).toEqual(['小林的数字分身', '小林的数字分身', '小林的速记'])
      store.saveAthenaProfile({ ...profile, name: '再次尝试改名' })
      expect(store.assistantSyncProfile(main, []).name).toBe('小林的数字分身')
      // Simulate an existing pre-upgrade draft with the original picker
      // metadata. Literal examples and unselected text must stay as typed.
      const draft = { conversationId: 'group:team', attachments: [], mentions: [seat],
        text: '@小林的手动名甲 请复核，示例 `@小林的手动名甲`', labels: [{ id: seat, name: '小林的手动名甲' }] }
      store.db.prepare('INSERT OR REPLACE INTO drafts VALUES(?, ?)').run(draft.conversationId, JSON.stringify(draft))
      store.saveDirectory(directory('林一', '林二'))
      store.upsertConversation(old, 2)
      store.close()
      store = new MessagingStore(root, 'alice')
      expect(store.athenaProfile()).toMatchObject({ ...profile, name: '林一的数字分身' })
      expect(store.conversation(main).title).toBe('林一的数字分身')
      expect(store.conversations().find(c => c.id === main).title).toBe('林一的数字分身')
      expect(store.conversation('group:direct').title).toBe('林二的数字分身')
      expect(store.directory().contactAssistants[0].name).toBe('林二的数字分身')
      expect(store.directory().rooms[1].assistants.map(a => a.name)).toEqual(['林一的数字分身', '林二的数字分身', '林一的速记'])
      expect(store.draft(draft.conversationId)).toMatchObject({
        text: '@林一的数字分身 请复核，示例 `@小林的手动名甲`', mentions: [seat] })
      expect(store.athenaProfile(child).name).toBe('速记')
    } finally {
      store.close()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('syncs a primary digital look across devices while keeping legacy services and mythic assistants compatible', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ework-profile-avatar-'))
    const first = new MessagingStore(join(root, 'one'), 'portrait')
    const second = new MessagingStore(join(root, 'two'), 'portrait')
    for (const store of [first, second]) store.saveDirectory({self: {id:'portrait',name:'portrait'},
      organization: null, contacts: [], rooms: []})
    const cloud = new MessagingCloud((path, init, signal) => request(path, 'portrait', { ...init, signal }))
    const sync = (store, appearance, outfitCount = 10) => syncAccountAssistants({
      owner: 'portrait', store, cloud, appearance, outfitCount, signal: new AbortController().signal, current() {}, changed() {}
    })
    const appearance = { v: 1, gender: 1, hair: 7, hairColor: 4, skin: 3, face: 1, eyes: 2, brows: 0,
      smile: 1, glasses: 2, build: 4, height: 1, outfit: 2, jacket: 5, trousers: 3,
      freckles: true, beard: false, earrings: true }
    const path = syncPath('profile')
    const read = () => json(request(path, 'portrait'))
    try {
      first.saveAthenaProfile({ ...profile, appearance })
      await sync(first)
      expect((await read()).value.appearance).toBeUndefined()
      expect(first.athenaProfile().appearance).toEqual(appearance)
      await sync(first, true)
      expect((await read()).value.appearance).toEqual(appearance)
      await sync(second, true)
      expect(second.athenaProfile().appearance).toEqual(appearance)
      const updated = { ...appearance, hair: 19, face: 5, eyes: 5, smile: 5, brows: 5, glasses: 5, outfit: 5 }
      second.saveAthenaProfile({ ...profile, appearance: updated })
      await sync(second, true)
      const { revision } = await read()
      await json(put(path, revision, { ...profile, name: '只改名' }, 'portrait'))
      expect((await read()).value.appearance).toEqual(updated)
      await sync(first, true)
      expect(first.athenaProfile()).toMatchObject({ name: 'portrait的数字分身', appearance: updated })
      expect((await read()).value.name).toBe('portrait的数字分身')
      await json(put(syncPath('profile', 'athena:' + randomUUID()), 0, { ...profile, appearance }, 'portrait'), 400)
      for (const invalid of [{ ...appearance, url: 'unsafe' }, { ...appearance, hair: 20 }, { ...appearance, glasses: -1 },
        ...['face', 'eyes', 'brows', 'glasses', 'smile'].map(k => ({ ...appearance, [k]: 6 })),
        { ...appearance, outfit: 10 }, { ...appearance, outfit: -1 },
        { ...appearance, face: 1.1 }, { ...appearance, beard: 1 }, { v: 1 }])
        await json(put(path, (await read()).revision, { ...profile, appearance: invalid }, 'portrait'), 400)
      expect((await read()).value.appearance).toEqual(updated)
      const signal = new AbortController().signal
      const pending = { ...updated, outfit: 6 }
      first.saveAthenaProfile({ ...profile, appearance: pending, persona: '仅同步设定' })
      await sync(first, true, 6)
      expect(first.athenaProfile().appearance).toEqual(pending)
      expect((await read()).value).toMatchObject({ persona: '仅同步设定', appearance: updated })
      await sync(first, true)
      expect((await cloud.assistantSyncRead('profile', 'athena:personal', signal)).value.appearance).toEqual(pending)
      for (const [index, classic] of [2, 3, 2, 0].entries()) {
        const next = { ...updated, outfit: 6 + index }
        first.saveAthenaProfile({ ...profile, appearance: next })
        await sync(first, true)
        await sync(second, true)
        expect(second.athenaProfile().appearance).toEqual(next)
        const legacy = await read()
        expect(legacy.value.appearance).toEqual({ ...updated, outfit: classic })
        await json(put(path, legacy.revision, { ...legacy.value, persona: '旧端修改设定' }, 'portrait'))
        const stored = await cloud.assistantSyncRead('profile', 'athena:personal', signal)
        expect(stored.value.appearance).toEqual(next)
        await sync(first, true)
        await sync(second, true)
      }
    } finally {
      first.close()
      second.close()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('keeps profiles and memory independent of organizations and isolates authenticated accounts', async () => {
    await json(request('/assistant-sync', null), 401)
    expect(await json(request('/assistant-sync'))).toEqual({ items: [] })
    expect(await json(put(syncPath('profile'), 0, profile))).toEqual({ revision: 1 })
    expect(await json(put(syncPath('memory'), 0, memory))).toEqual({ revision: 1 })
    expect(await json(request(syncPath('profile')))).toEqual({ revision: 1, value: { ...profile, name: 'owner的数字分身' } })
    expect(await json(request(syncPath('memory')))).toEqual({ revision: 1, value: memory })
    expect(await json(request('/assistant-sync'))).toEqual({ items: expect.arrayContaining([
      { assistantId: 'athena:personal', kind: 'profile', revision: 1, deleted: false },
      { assistantId: 'athena:personal', kind: 'memory', revision: 1, deleted: false }
    ]) })
    expect(await json(request('/assistant-sync', 'other'))).toEqual({ items: [] })
    await json(request(syncPath('memory'), 'other'), 404)
    await json(put(syncPath('profile'), 1, { ...profile, name: '修改记录' }, 'other'), 409)
    const clearedMemory = { enabled: true, records: [] }
    expect(await json(put(syncPath('memory'), 1, clearedMemory))).toEqual({ revision: 2 })
    await json(put(syncPath('memory'), 1, memory), 409)
    expect(await json(request(syncPath('memory')))).toEqual({ revision: 2, value: clearedMemory })
  })

  it('rejects local skill IDs, preserves cloud selections from legacy clients and honors revocation', async () => {
    const path = syncPath('profile', 'athena:' + randomUUID())
    await json(put(path, 0, { ...profile, skillIds: ['builtin:report'] }), 400)
    const skillIds = ['builtin:efund-ppt-maker']
    await json(put(path, 0, { ...profile, skillIds }))
    await json(put(path, 1, profile))
    expect((await json(request(path))).value.skillIds).toEqual(skillIds)
    await json(put(path, 2, { ...profile, skillIds: [] }))
    expect((await json(request(path))).value.skillIds).toEqual([])
    await json(put(path, 3, null))
  })

  it('keeps owner-only instruction snapshots across legacy writes and rejects raw packages', async () => {
    const path = syncPath('profile', 'athena:' + randomUUID())
    for (const bad of [{ ...skill, id: native[0] }, { ...skill, scripts: ['run.py'] },
      { ...skill, instructions: 'API_KEY=abcdef1234' }, { ...skill, instructions: 'x'.repeat(16001) }])
      await json(put(path, 0, { ...profile, instructionSkills: [bad] }), 400)
    await json(put(path, 0, { ...profile, instructionSkills: [skill] }))
    await json(put(path, 1, { ...profile, skillIds: [] }))
    expect((await json(request(path))).value.instructionSkills).toEqual([skill])
    expect((await request(path, 'other')).status).toBe(404)
    await json(put(path, 2, { ...profile, instructionSkills: [] }))
    expect((await json(request(path))).value.instructionSkills).toEqual([])
    await json(put(path, 3, null))
  })

  it('keeps edited instructions separate from built-ins and checks combined limits before synchronization', () => {
    const guide = 'builtin:ework-free-data-sources'
    const snapshot = skillsForCatalog({ ...profile, skillIds: [guide, ...native] }, []).instructionSkills
    expect(snapshot).toHaveLength(1)
    const altered = { ...snapshot[0], instructions: '与内置指令不同的个人说明' }
    expect(restoreGuideSelections({ ...profile, instructionSkills: [altered] }, [guide])).toMatchObject({
      upgrade: false, profile: { skillIds: [], instructionSkills: [altered] }
    })
    const many = Array.from({ length: 32 }, (_, i) => ({ ...skill, id: 'skill-' + i }))
    const full = { ...profile, skillIds: [guide], instructionSkills: many }
    expect(() => skillsForCatalog(full, native)).toThrow(/32/)
    expect(skillsForCatalog(full, [guide])).toEqual({ skillIds: [guide], instructionSkills: many })
  })

  it('sends text guides through an instruction-capable catalog and upgrades to native dispatch without duplicates', async () => {
    const guides = ['builtin:ework-finance-analysis', 'builtin:ework-free-data-sources', 'builtin:ework-workbench-components']
    const all = [...native, ...guides]
    const dir = await mkdtemp(join(tmpdir(), 'ework-skill-guide-sync-'))
    const first = new MessagingStore(join(dir, 'first'), 'guides')
    const second = new MessagingStore(join(dir, 'second'), 'guides')
    const cloud = new MessagingCloud((route, init, signal) => request(route, 'guides', { ...init, signal }))
    const sync = (store, nativeSkills) => syncAccountAssistants({
      owner: 'guides', store, nativeSkills, cloud, signal: new AbortController().signal, current() {}, changed() {}
    })
    const read = () => json(request(syncPath('profile'), 'guides'))
    try {
      first.saveAthenaProfile({ ...profile, skillIds: [...all, 'builtin:unknown'], instructionSkills: [skill] })
      await sync(first, native)
      const before = await read()
      expect(before.value.skillIds).toEqual(native)
      expect(before.value.instructionSkills).toHaveLength(4)
      for (const [name, text] of [['基础金融分析逻辑', '分析这份财报'], ['基础数据源', '核对数据来源'], ['工作台组件生成', '设计一个看板']]) {
        const guide = selectInstructionSkill(before.value, text)
        expect(guide.name).toBe(name)
        expect(guide.id).not.toMatch(/^builtin:/)
        expect(Object.keys(guide).sort()).toEqual(['description', 'id', 'instructions', 'name'])
        expect(selectInstructionSkill(before.value, '请使用「' + name + '」')).toEqual(guide)
      }
      await sync(second, native)
      expect(second.athenaProfile()).toMatchObject({ skillIds: all, instructionSkills: [skill] })
      await sync(second, native)
      expect(await read()).toEqual(before)
      second.saveAthenaProfile({ ...second.athenaProfile(), skillIds: all.slice(0, -1) })
      await sync(second, native)
      expect(selectInstructionSkill((await read()).value, '请使用工作台组件生成')).toBeUndefined()
      await sync(first, native)
      expect(first.athenaProfile().skillIds).toEqual([...all.slice(0, -1), 'builtin:unknown'])
      await sync(first, all)
      const upgraded = await read()
      expect(upgraded.value).toMatchObject({ skillIds: all.slice(0, -1), instructionSkills: [skill] })
      await sync(second, all)
      expect(await read()).toEqual(upgraded)
      expect(second.athenaProfile().instructionSkills).toEqual([skill])
    } finally {
      first.close()
      second.close()
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('atomically rejects stale writes, cascades deletion to memory and prevents resurrection', async () => {
    const assistantId = 'athena:' + randomUUID()
    const profilePath = syncPath('profile', assistantId)
    const memoryPath = syncPath('memory', assistantId)
    const conflict = { error: { code: 'ASSISTANT_SYNC_CONFLICT' } }
    expect(await json(put(memoryPath, 0, memory), 409)).toEqual(conflict)
    const creates = await Promise.all([put(profilePath, 0, profile), put(profilePath, 0, profile)])
    expect(creates.map(result => result.status).sort()).toEqual([200, 409])
    expect(await json(put(memoryPath, 0, memory))).toEqual({ revision: 1 })
    expect(await json(put(profilePath, 0, null), 409)).toEqual(conflict)
    expect(await json(request(memoryPath))).toEqual({ revision: 1, value: memory })
    expect(await json(put(profilePath, 1, null))).toEqual({ revision: 2 })
    expect(await json(request(profilePath))).toEqual({ revision: 2, value: null })
    await json(request(memoryPath), 404)
    expect(await json(put(memoryPath, 0, memory), 409)).toEqual(conflict)
    expect(await json(put(profilePath, 2, profile), 409)).toEqual(conflict)
    expect((await json(request('/assistant-sync'))).items.filter(item => item.assistantId === assistantId))
      .toEqual([{ assistantId, kind: 'profile', revision: 2, deleted: true }])
    const retainedMemory = await db.prepare(
      "SELECT payload FROM yigoutong_assistant_sync WHERE assistant_id = ? AND kind = 'memory'"
    ).bind(assistantId).first()
    expect(retainedMemory).toBeNull()
  })

  it('accepts only portable fields and applies byte limits to documents', async () => {
    const profilePath = syncPath('profile', 'athena:' + randomUUID())
    await json(put(profilePath, 0, { ...profile, groupPermissions: {} }), 400)
    await json(put(profilePath, 0, { ...profile, knowledgeFolderId: '/Users/example/Library' }), 400)
    await json(put(profilePath, 0, { ...profile, model: { ...profile.model, key: 'fixture' } }), 400)
    await json(put(syncPath('profile'), 1, null), 400)
    await json(put(syncPath('memory'), 1, { ...memory, records: [{ ...memory.records[0], source: { sessionId: 'private' } }] }), 400)
    await json(put(syncPath('memory'), 1, { ...memory, records: memory.records.concat(memory.records) }), 400)
    await json(put(profilePath, 0, { ...profile, persona: 'a'.repeat(16 * 1024) }), 400)
    await json(put(profilePath, 0, { ...profile, persona: 'a'.repeat(96 * 1024) }), 413)
    await json(put(syncPath('memory'), 1, { ...memory, records: ['a'.repeat(1024 * 1024)] }), 413)
  })

  it('restores an existing desktop assistant and its memory on another device and propagates deletion', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ework-assistant-account-devices-'))
    const devices = []
    const owner = 'migration'
    const permissions = { readFiles: true, share: true, device: true, screenshot: true }
    const encryption = {
      isEncryptionAvailable: () => true,
      encryptString: value => Buffer.from(value),
      decryptString: value => value.toString()
    }
    function newDevice(name, accountId) {
      const cache = join(root, name)
      const memories = new AssistantMemories(join(cache, 'private-memory'), encryption)
      const service = new MessagingService({
        root: cache, account: { authenticated: true, accountId, generation: 0, subscribeSessionChanged: () => () => {} },
        athena: new AthenaService({
          skills: () => name === 'first' ? [{ ...skill, enabled: true, portableInstructions: true }] : [],
          readSkill: async () => ({ content: '---\nname: test\nprivate: do-not-copy\n---\n' + skill.instructions, directory: '/private/test' })
        }), assistantMemories: memories,
        cloud: new MessagingCloud((route, init, signal) => route === '/directory'
          ? Promise.resolve(Response.json({ self: { id: accountId, name: accountId }, organization: null,
            contacts: [], rooms: [], assistantSync: true, assistantMemoryPages: true, assistantCloudSkills: true, assistantSkillCatalog: { native, instructions: true } }))
          : request(route, accountId, { ...init, signal })),
        changed() {}, foreground: () => true, chooseFiles: async () => [], capture: async () => null
      })
      const device = { service, memories }
      devices.push(device)
      return device
    }
    try {
      const legacy = new MessagingStore(join(root, 'first'), owner)
      const portable = { ...profile, skillIds: ['builtin:efund-ppt-maker', 'builtin:ework-equity-research'] }
      const local = { ...profile, groupPermissions: permissions, skillIds: [...portable.skillIds, 'builtin:report'] }
      const assistant = legacy.createAssistant(local, owner)
      expect(legacy.assistantSyncProfile(assistant.id, native)).toEqual(portable)
      legacy.restoreAthenaProfile(assistant.id, profile, native)
      expect(legacy.athenaProfile(assistant.id).skillIds).toEqual(['builtin:report'])
      legacy.restoreAthenaProfile(assistant.id, portable, native)
      expect(legacy.athenaProfile(assistant.id)).toEqual(local)
      legacy.saveAthenaProfile({ ...local, skillIds: [...local.skillIds, skill.id], instructionSkills: [skill] }, assistant.id)
      legacy.restoreAthenaProfile(assistant.id, { ...portable, instructionSkills: [skill] }, native)
      expect(legacy.athenaProfile(assistant.id).skillIds).toContain(skill.id)
      legacy.restoreAthenaProfile(assistant.id, portable, native)
      expect(legacy.athenaProfile(assistant.id)).toEqual(local)
      legacy.close()
      const first = newDevice('first', owner)
      const session = 'athena-' + 'a'.repeat(64)
      first.memories.bind(owner, assistant.id, session, () => true)
      const localMemory = await first.memories.forSession(session)
      await localMemory.request({ type: 'save', input: { title: '周报顺序', content: '先写结果再写背景。', kind: 'preference', scope: 'global' } })
      await localMemory.request({ type: 'settings', use: false })
      await first.service.request({ action: 'refresh' })
      await vi.waitFor(async () => {
        const response = await request(syncPath('memory', assistant.id) + '?part=0', owner)
        expect(response.status).toBe(200)
        expect(await response.json()).toMatchObject({ value: { enabled: false } })
      })

      const second = newDevice('second', owner)
      await second.service.request({ action: 'refresh' })
      await vi.waitFor(async () => {
        expect(await second.service.request({ action: 'snapshot' })).toMatchObject({
          assistantAccountSync: { status: 'synced' }, subAssistants: [expect.objectContaining({ id: assistant.id, name: profile.name })]
        })
      })
      const restored = await second.service.request({ action: 'athena-profile', accountId: owner, assistantId: assistant.id })
      expect(restored).toEqual(portable)
      expect(assistantGroupPermissions(restored)).toEqual({ readFiles: true, device: true, share: true, screenshot: true })
      expect(await second.service.request({ action: 'athena-memory', accountId: owner, assistantId: assistant.id, command: { type: 'document-read' } }))
        .toMatchObject({ enabled: false, rows: [expect.objectContaining({ content: '先写结果再写背景。' })] })

      const save = { action: 'save-athena-profile', accountId: owner, assistantId: assistant.id }
      // Either editor can send an ordinary selection. No additional cloud toggle is required.
      await first.service.request({ ...save, profile: { ...local, skillIds: [...local.skillIds, skill.id] } })
      const readRemote = async () => (await json(request(syncPath('profile', assistant.id), owner))).value
      await vi.waitFor(async () => expect(await readRemote()).toEqual({ ...portable, instructionSkills: [skill] }))
      const third = newDevice('third', owner)
      await third.service.request({ action: 'refresh' })
      await vi.waitFor(async () => expect(await third.service.request({
        action: 'athena-profile', accountId: owner, assistantId: assistant.id
      })).toEqual({ ...portable, instructionSkills: [skill] }))
      await third.service.request({ ...save, profile: portable, publishSkillIds: [] })
      await vi.waitFor(async () => expect((await readRemote()).instructionSkills).toEqual([]))

      const other = newDevice('second', 'other')
      await other.service.request({ action: 'refresh' })
      expect(await other.service.request({ action: 'snapshot' })).toMatchObject({ subAssistants: [] })
      await first.service.request({ action: 'remove-assistant', accountId: owner, assistantId: assistant.id })
      await vi.waitFor(async () => {
        const response = await request(syncPath('profile', assistant.id), owner)
        expect(await response.json()).toMatchObject({ value: null })
      })
      const reopened = newDevice('reopened', owner)
      await reopened.service.request({ action: 'refresh' })
      await vi.waitFor(async () => {
        expect(await reopened.service.request({ action: 'snapshot' })).toMatchObject({
          assistantAccountSync: { status: 'synced' }, subAssistants: []
        })
      })
      await json(request(syncPath('memory', assistant.id), owner), 404)
    } finally {
      for (const device of devices) device.service.stop()
      await Promise.all(devices.map(device => device.memories.clear()))
      await rm(root, { recursive: true, force: true })
    }
  }, 12000)
})
