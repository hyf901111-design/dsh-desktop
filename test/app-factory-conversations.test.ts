import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { zstdCompressSync } from 'node:zlib'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { digitalEfundAppId, troyAppId } from '../src/shared/builtin-workspace-apps'
import { FactoryProjectStore } from '../src/main/app-factory-projects'
import { serializeFactoryBundle } from '../src/shared/app-factory-bundle'

vi.mock('node:fs/promises', { spy: true })

const owner = 'private-account'
const projectId = () => 'factory-app-' + randomUUID()
const sessionId = () => 'session-' + randomUUID()
let directory: string, root: string, store: FactoryProjectStore
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'odyssey-factory-chats-'))
  root = join(directory, 'app-factory')
  store = new FactoryProjectStore(root)
})
afterEach(() => { vi.restoreAllMocks(); store.close(); rmSync(directory, { recursive: true, force: true }) })

function save(id: string, time: number, html = '', title = '同名应用', account = owner, label?: string) {
  const draft = store.request('load', account, id) as {revision: number} | undefined
  return store.request('save', account, id, { expected: draft?.revision ?? 0,
    project: { owner: account, id, name: title, description: '', icon: '', html,
      board: { items: [], viewport: { x: 0, y: 0, zoom: 1 } }, updatedAt: time },
    snapshot: html ? { versionId: randomUUID(), createdAt: time, label: label ?? '对话修改 · ' + title } : undefined })
}
function upgradeLegacyDatabase() {
  store.close()
  const legacy = new DatabaseSync(join(root, 'projects.sqlite'))
  // Preserve the original projects, versions and app_data exactly as the
  // pre-binding client wrote them, and reopen through the real migration.
  legacy.exec('DROP TABLE project_conversations; DROP TABLE project_conversation_scans; DROP TABLE legacy_factory_conversation_versions')
  legacy.close()
  store = new FactoryProjectStore(root)
}
function writeLog(id: string, events: object[], options: { compressed?: boolean; header?: object; archived?: boolean } = {}) {
  const folder = join(directory, 'harness', options.archived ? 'archived_sessions' : 'sessions', 'project-workdir', id)
  mkdirSync(folder, {recursive: true})
  const file = join(folder, options.compressed ? 'session.jsonl.zstd' : 'session.jsonl')
  const header = { type: 'session', id, ...options.header }
  const line = (row: object) => JSON.stringify(row) + '\n'
  const body = Buffer.from(events.map(line).join(''))
  if (options.compressed) {
    // A frame boundary can land in the UTF-8 source of the app being matched.
    const split = body.findIndex(byte => byte >= 0xc0) + 1
    writeFileSync(file, Buffer.concat([zstdCompressSync(line(header)), zstdCompressSync(body.subarray(0, split)),
      zstdCompressSync(body.subarray(split))]))
  } else writeFileSync(file, line(header) + body.toString())
  return file
}
function operation(start: number, end: number, args: object, result: object, error = false, code = false) {
  const callId = randomUUID(), host = { rootCallId: 'run', parentCallId: 'run', subCallId: callId,
    name: 'app_factory', arguments: args }
  const content = [{ type: 'text', text: JSON.stringify(result) }]
  if (code) return [
    { type: 'tool/code-dispatch-start', time: start, data: host },
    { type: 'tool/code-dispatch', time: end, data: { ...host, isError: error, content } },
  ]
  return [
    { type: 'tool/call', time: start, data: { turn: 1, callId, name: 'app_factory', arguments: JSON.stringify(args) } },
    { type: 'tool/result', time: end, data: { turn: 1, message: { source: { kind: 'tool', callId },
      content: [{ type: 'tool-result', toolCallId: callId, content, isError: error }] } } },
  ]
}
const list = (id: string, visible: string[], account = owner) =>
  store.request('conversations', account, id, visible) as Promise<string[]>
const bind = (id: string, session: string, account = owner) => store.request('bindConversation', account, id, session)

it('routes a bound session to its last app view through a restart',()=>{
 const project=projectId(), editor=sessionId(), runner=sessionId()
 save(project,10,'<!doctype html><p>应用</p>')
 bind(project,editor)
 store.request('bindConversation',owner,project,{sessionId:runner,scope:'published'})
 expect(store.request('conversationLocation',owner,editor)).toEqual({projectId:project,view:'preview'})
 expect(store.request('conversationLocation',owner,runner)).toEqual({projectId:project,view:'run'})
 store.request('rememberConversationView',owner,project,{sessionId:editor,view:'board'})
 store.close();store=new FactoryProjectStore(root)
 expect(store.request('conversationLocation',owner,editor)).toEqual({projectId:project,view:'board'})
 expect(store.request('conversationLocation','other-account',editor)).toBeUndefined()
})

it('restores a text-first app chat to the creator after restart',()=>{
 const project=projectId(), session=sessionId()
 save(project,10)
 bind(project,session)
 store.request('rememberConversationView',owner,project,{sessionId:session,view:'home'})
 store.close();store=new FactoryProjectStore(root)
 expect(store.request('conversationLocation',owner,session)).toEqual({projectId:project,view:'home'})
})

it('persists multiple confirmed conversations, enforces ownership, and drops late bindings after deletion', async () => {
  const first = projectId(), second = projectId(), older = sessionId(), newer = sessionId(), another = sessionId()
  expect(() => bind(first, older)).toThrow()
  save(first, 10); save(second, 11); save(first, 12, '', '另一个账户', 'other-account')
  vi.spyOn(Date, 'now').mockReturnValue(100)
  bind(first, older); bind(first, newer)
  expect(await list(first, [older, newer, older])).toEqual([newer, older])
  bind(first, older)
  expect(await list(first, [older, newer])).toEqual([older, newer])
  expect(() => bind(second, older)).toThrow()
  expect(() => bind(first, older, 'other-account')).toThrow()
  expect(() => bind(second, '../../private')).toThrow()
  bind(first, another, 'other-account')
  expect(await list(first, [older, newer, another], 'other-account')).toEqual([another])
  expect(await list(first, [another, newer])).toEqual([newer])
  expect(store.request('list','other-account')).toMatchObject([{id:first, draftSessionIds:[another]}])
  store.close(); store = new FactoryProjectStore(root)
  expect(await list(first, [newer, older])).toEqual([older, newer])
  store.request('remove', owner, first, 1)
  expect(await list(first, [older, newer])).toEqual([])
  expect(() => bind(first, older)).toThrow()
  expect(await list(first, [another], 'other-account')).toEqual([another])
})

it('keeps the draft and published selections independent through a restart',async()=>{
 const project=projectId(), original=sessionId(), linked=sessionId(), secondEditor=sessionId()
 const visibleIds=[original,linked,secondEditor]
 const read=(scope: 'draft'|'published')=>store.request('conversations',owner,project,{visibleIds,scope})
 const select=(sessionId:string,scope:'draft'|'published')=>store.request('bindConversation',owner,project,{sessionId,scope})
 save(project,10)
 select(original,'draft')
 expect(await read('published')).toEqual([original])
 select(linked,'published')
 select(secondEditor,'draft')
 select(linked,'published')
 store.close();store=new FactoryProjectStore(root)
 expect(await read('draft')).toEqual([secondEditor,original])
 expect(await read('published')).toEqual([linked,secondEditor,original])
 select(original,'published')
 expect(await read('draft')).toEqual([secondEditor,original])
 expect(await read('published')).toEqual([original,linked,secondEditor])
 expect(store.request('list',owner)).toMatchObject([{id:project,draftSessionIds:[secondEditor,original]}])
})

it('recovers the original development binding from a mixed legacy project after a published association',async()=>{
 const project=projectId(), original=sessionId(), linked=sessionId()
 const unpublished=projectId(), firstDraft=sessionId(), secondDraft=sessionId()
 save(project,10)
 save(unpublished,20)
 store.request('save',owner,project,{
   expected:1,project:{...(store.request('load',owner,project) as object),html:'<html>已发布</html>',updatedAt:200},
   snapshot:{versionId:randomUUID(),createdAt:200,label:'发布 · 同名应用',publish:true}
 })
 store.close()
 const legacy=new DatabaseSync(join(root,'projects.sqlite'))
 try{
   legacy.exec('DROP TABLE project_conversations; CREATE TABLE project_conversations(sessionId TEXT PRIMARY KEY,owner TEXT NOT NULL,id TEXT NOT NULL,activeAt INTEGER NOT NULL,confirmed INTEGER NOT NULL)')
   const add=legacy.prepare('INSERT INTO project_conversations VALUES(?,?,?,?,1)')
   add.run(original,owner,project,300)
   add.run(linked,owner,project,400)
   add.run(firstDraft,owner,unpublished,100)
   add.run(secondDraft,owner,unpublished,400)
 }finally{legacy.close();store=new FactoryProjectStore(root)}
 const visibleIds=[linked,original]
 expect(await store.request('conversations',owner,project,{visibleIds,scope:'draft'})).toEqual([original])
 expect(await store.request('conversations',owner,project,{visibleIds,scope:'published'})).toEqual([linked,original])
 store.close();store=new FactoryProjectStore(root)
 expect(await list(project,visibleIds)).toEqual([original])
 expect(await list(unpublished,[firstDraft,secondDraft])).toEqual([secondDraft,firstDraft])
})

it('recovers exact authored content and completed edits from active private sessions, and reuses indexed logs after restart', async () => {
  const app = projectId(), other = projectId(), doc = '<html>初版</html>', edited = '<html>第二版</html>'
  save(app, 101, doc); save(other, 101, '<html>不同内容</html>'); save(app, 205, edited)
  upgradeLegacyDatabase()
  const created = sessionId(), patched = sessionId()
  const create = operation(100, 102, { op: 'save', html: doc, title: '同名应用' }, { saved: true })
  const patch = operation(203, 207, { op: 'patch', edits: [{ find: '初版', replace: '第二版' }] }, { saved: true }, false, true)
  const file = writeLog(created, create, { compressed: true }), original = readFileSync(file)
  writeLog(patched, patch)
  const hidden = sessionId(), failed = sessionId(), late = sessionId(), spoofed = sessionId(), subagent = sessionId(),
    fork = sessionId(), archived = sessionId(), otherWorkspace = sessionId(), mismatched = sessionId()
  writeLog(hidden, create); writeLog(subagent, create, { header: { origin: 'subagent' } })
  writeLog(fork, create, { header: { parentSession: created, seedLength: 5 } }); writeLog(archived, create, { archived: true })
  writeLog(otherWorkspace, create, { header: { id: hidden } })
  writeLog(failed, operation(100, 102, { op: 'save', html: doc }, { saved: true }, true))
  writeLog(late, operation(102, 140, { op: 'save', html: doc }, { saved: true }))
  writeLog(spoofed, operation(100, 102, { op: 'save', html: '<html>同名</html>', title: '同名应用' }, { saved: true }))
  const [call] = create
  const [, wrongCallResult] = operation(100, 102, { op: 'save', html: doc }, { saved: true })
  writeLog(mismatched, [call!, wrongCallResult!])
  const visible = [created, patched, failed, late, spoofed, subagent, fork, archived, otherWorkspace, mismatched]
  expect(await list(app, visible)).toEqual([patched, created])
  expect(await list(other, visible)).toEqual([])
  expect(readFileSync(file)).toEqual(original)
  store.close(); store = new FactoryProjectStore(root)
  const inspect = new DatabaseSync(join(root, 'projects.sqlite'))
  try {
    expect(inspect.prepare('SELECT 1 FROM project_conversation_scans WHERE sessionId=?').get(hidden)).toBeUndefined()
    inspect.exec("CREATE TRIGGER fail_repeat_scan BEFORE INSERT ON project_conversation_scans BEGIN SELECT RAISE(ABORT,'重复扫描'); END")
    expect(await list(app, visible)).toEqual([patched, created])
    expect(await list(app, [created])).toEqual([created])
  } finally { inspect.close() }
})

it('requires the immutable deployed bundle or a matching imported entry', async () => {
  const deployed = projectId(), imported = projectId(), repo = 'example/Folio', commit = 'f'.repeat(40)
  const ref = { repo, commit, entry: 'web/index.html' }
  save(deployed, 800, serializeFactoryBundle(ref), '构建后的页面')
  const matching = sessionId(), wrong = sessionId(), importSession = sessionId()
  const args = { op: 'deploy', repository: repo, title: '调用时的标题' }
  const receipt = { deployed: true, repository: repo, commit, entry: ref.entry, title: '构建后的页面' }
  writeLog(matching, operation(1, 1000, args, receipt))
  writeLog(wrong, operation(790, 810, args, { ...receipt, commit: 'e'.repeat(40) }))
  const importArgs = { repository: 'example/game', path: 'game/index.html' }
  save(imported, 1400, '<html><title>迷宫</title><script src="data:text/javascript;base64,YQ=="></script></html>', '迷宫')
  upgradeLegacyDatabase()
  writeLog(importSession, [
    ...operation(1300, 1320, {op: 'repository', ...importArgs}, { ...importArgs, text: '<title>迷宫</title><script src="./app.js"></script>', truncated: false }),
    ...operation(1390, 1420, {op: 'import', ...importArgs}, { saved: true, importedFiles: 2 }),
  ])
  expect(await list(deployed, [matching, wrong, importSession])).toEqual([matching])
  expect(await list(imported, [matching, wrong, importSession])).toEqual([importSession])
})

it('matches board crops and compact image references against the actual saved HTML', async () => {
  const app = projectId(), crop = 'factory-crop:1,10,20,200,150', uri = 'data:image/webp;base64,' + 'A'.repeat(340)
  const ref = 'factory-image:' + createHash('sha256').update(uri).digest('hex').slice(0, 24)
  const document = (asset: string) => '<html><img src="' + asset + '"></html>'
  save(app, 100, document(uri)); save(app, 200, document(uri).replace('<img', '<img alt="封面"'))
  upgradeLegacyDatabase()
  const create = sessionId(), patch = sessionId(), wrong = sessionId()
  writeLog(create, operation(99, 101, { op: 'save', html: document(crop) }, { saved: true }))
  writeLog(patch, operation(199, 202, { op: 'patch',
    edits: [{ find: '<img src="' + ref + '"', replace: '<img alt="封面" src="' + ref + '"' }] }, { saved: true }))
  writeLog(wrong, operation(99, 101, { op: 'save', html: document('factory-image:' + 'f'.repeat(24)) }, { saved: true }))
  expect(await list(app, [create, patch, wrong])).toEqual([patch, create])
})

it('leaves ambiguous histories unassigned, including a formerly unique log that grows to edit two projects', async () => {
  const first = projectId(), second = projectId(), history = sessionId(), duplicate = sessionId()
  const doc = '<html>两份相同的初稿</html>', other = '<html>第二个项目</html>'
  save(first, 21, doc); save(second, 41, other)
  save(first, 100, doc); save(second, 100, doc)
  upgradeLegacyDatabase()
  const firstCall = operation(20, 23, { op: 'save', html: doc }, { saved: true })
  writeLog(history, firstCall)
  expect(await list(first, [history])).toEqual([history])
  writeLog(history, [...firstCall, ...operation(40, 42, { op: 'save', html: other }, { saved: true })])
  writeLog(duplicate, operation(99, 101, { op: 'save', html: doc }, { saved: true }))
  expect(await list(first, [history, duplicate])).toEqual([])
  expect(await list(second, [history, duplicate])).toEqual([])
  const pending = list(first, [history, duplicate])
  store.request('remove', owner, first, 2)
  expect(await pending).toEqual([])
})

it('stops an in-flight recovery when the native account changes', async () => {
  const app = projectId(), history = sessionId(), html = '<html>旧项目</html>'
  save(app, 123, html)
  upgradeLegacyDatabase()
  writeLog(history, operation(122, 124, {op: 'save', html}, {saved: true}))
  let active = owner
  store.close(); store = new FactoryProjectStore(root, account => { if (account !== active) throw Error('账户已切换') })
  const oldRequest = list(app, [history])
  active = 'next-account'
  await expect(oldRequest).rejects.toThrow('账户已切换')
  const inspect = new DatabaseSync(join(root, 'projects.sqlite'), {readOnly: true})
  try { expect(inspect.prepare('SELECT COUNT(*) AS n FROM project_conversations').get()?.n).toBe(0) }
  finally { inspect.close() }
  active = owner
  expect(await list(app, [history])).toEqual([history])
})

it('reads only SQLite bindings for new projects even with 2,979 visible sessions and multiple saved versions', async () => {
  const old = projectId(), fresh = projectId(), original = sessionId(), created = sessionId()
  const html = '<html>重复的内容</html>'
  save(old, 100, html)
  writeLog(original, operation(99, 101, { op: 'save', html }, { saved: true }))
  upgradeLegacyDatabase()
  save(fresh, 50); bind(fresh, created)
  // Include an identical content/title/timestamp in a post-upgrade version.
  save(fresh, 100, html); save(fresh, 150, '<html>第二版</html>')
  const visible = [original, created, ...Array.from({length: 2977}, sessionId)]
  vi.clearAllMocks()
  expect(await list(fresh, visible)).toEqual([created])
  store.close(); store = new FactoryProjectStore(root)
  expect(await list(fresh, visible)).toEqual([created])
  expect(readdir).not.toHaveBeenCalled()
  expect(lstat).not.toHaveBeenCalled()
  expect(readFile).not.toHaveBeenCalled()
  expect(await list(old, [original, created])).toEqual([original])
  expect(readFile).toHaveBeenCalled()
})

it('resolves a goal to a confirmed project of its current owner across a restart',()=>{
  const first=projectId(), second=projectId(), session=sessionId()
  save(first,1);save(second,2)
  expect(store.projectForGoal(owner,session)).toBeUndefined()
  store.request('bindConversation',owner,first,session)
  expect(()=>store.request('bindConversation',owner,second,session)).toThrow()
  store.close();store=new FactoryProjectStore(root)
  expect(store.projectForGoal(owner,session)).toBe(first)
  expect(store.projectForGoal('other-owner',session)).toBeUndefined()
})

it('scopes the installed digital office to its own published conversation and signed-in profile', async()=>{
  const session=sessionId(), other=sessionId()
  const published={scope:'published', sessionId:session, visibleIds:[session,other]}
  store.request('bindConversation',owner,digitalEfundAppId,published)
  expect(()=>bind(digitalEfundAppId,other)).toThrow()
  expect(await store.request('conversations',owner,digitalEfundAppId,published)).toEqual([session])
  expect(await store.request('conversations',owner,troyAppId,published)).toEqual([])
  expect(store.request('conversationLocation',owner,session)).toEqual({projectId:digitalEfundAppId,view:'run'})
  expect(store.request('conversationLocation','second',session)).toBeUndefined()
  expect(store.request('list',owner)).toEqual([])
})

it('keeps built-in Troy progress and conversations per account without an editable project',async()=>{
  const session=sessionId(), other=sessionId()
  const play={sessionId:session,scope:'published'}
  const update={scope:'published',change:{op:'set',key:'troy.walls',value:'0,1'}}
  store.request('updateData',owner,troyAppId,update)
  store.request('bindConversation',owner,troyAppId,play)
  expect(()=>bind(troyAppId,other)).toThrow()
  expect(()=>store.request('bindConversation',owner,projectId(),{...play,sessionId:other})).toThrow()
  expect(()=>store.request('updateData',owner,projectId(),update)).toThrow()
  expect(()=>store.request('updateData',owner,troyAppId,{...update,scope:'draft'})).toThrow()
  store.close()
  store=new FactoryProjectStore(root)
  expect(store.request('list',owner)).toEqual([])
  expect(store.request('readData',owner,troyAppId,play)).toEqual({'troy.walls':'0,1'})
  expect(store.request('readData','second',troyAppId,play)).toEqual({})
  expect(store.request('conversationLocation',owner,session)).toEqual({projectId:troyAppId,view:'run'})
  expect(store.request('conversationLocation','second',session)).toBeUndefined()
  expect(await store.request('conversations',owner,troyAppId,{...play,visibleIds:[session,other]})).toEqual([session])
})

it('preserves the published campaign after removing a legacy Troy draft',async()=>{
  const editor=sessionId(), player=sessionId()
  save(troyAppId,10,'<p>v8</p>')
  bind(troyAppId,editor)
  store.request('bindConversation',owner,troyAppId,{sessionId:player,scope:'published'})
  const visibleIds=[editor,player]
  expect(await store.request('conversations',owner,troyAppId,{scope:'published',visibleIds})).toEqual([player])
  expect(await list(troyAppId,visibleIds)).toEqual([editor])
  for (const scope of ['draft','published']) {
    store.request('updateData',owner,troyAppId,{scope,change:{op:'set',key:'troy.walls',value:'1'}})
  }
  store.request('remove',owner,troyAppId,1)
  expect(store.request('readData',owner,troyAppId,{scope:'published'})).toEqual({'troy.walls':'1'})
  expect(store.request('readData',owner,troyAppId,{scope:'draft'})).toEqual({})
  expect(store.request('conversationLocation',owner,editor)).toBeUndefined()
  expect(store.request('conversationLocation',owner,player)).toEqual({projectId:troyAppId,view:'run'})
})
