import { expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { KnowledgeStore } from '../src/main/knowledge/store'
import { reportTownImports } from '../src/main/knowledge/town-uploads'
import { officeFixture } from './digital-office-fixture'

it('上传凭据只在真实拷贝提交后生成，跨重启可重试，与上传文档、账号和网络状态隔离', async () => {
  const f = officeFixture()
  const directory = await mkdtemp(join(tmpdir(), 'town-points-'))
  let offline = true,
    switchOnReply = false
  const seen: string[][] = []
  const requests: string[] = []
  const { account } = f
  const identity = () => ({
    owner: account.authenticated ? account.accountId : 'local',
    generation: account.generation,
  })
  account.messagingRequest = async (path, init) => {
    const payload = String(init.body)
    requests.push(path + ' ' + init.method + ' ' + payload)
    const body = JSON.parse(payload)
    seen.push(body.receipts)
    if (offline) throw new Error('not connected')
    if (switchOnReply) {
      account.generation++
      account.accountId = 'two'
      switchOnReply = false
    }
    return Response.json({ credited: 10 })
  }
  const open = () => new KnowledgeStore(join(directory, 'knowledge'), identity, () => {}, reportTownImports(account))
  const file = async (name: string, text = 'private text') => {
    const path = join(directory, name)
    await writeFile(path, text)
    return path
  }
  const proof = (owner: string, text = 'private text') =>
    createHash('sha256')
      .update('ework-town:knowledge:v1\0' + owner + '\0' + text)
      .digest('hex')
  try {
    let store = open()
    const doc = await file('私密材料.pdf')
    const controller = new AbortController()
    await expect(
      store.importFile(doc, undefined, {
        signal: controller.signal,
        progress() {
          controller.abort()
        },
      }),
    ).rejects.toThrow()
    await store.importFile(await file('空文档.md', ''))
    await store.importFile(await file('图片.png'))
    await store.collectGenerated(await file('自动收录.pdf'), { sessionId: 'test' })
    await store.ensurePresentationGuideSource('预置讲义.pdf', Buffer.from('sample'))
    await store.syncTownUploads()
    expect(seen).toEqual([])
    await store.importFile(doc)
    await store.importFile(await file('改名.docx'))
    await store.importFiles([await file('正文.txt', 'new text')])
    const proofs = [proof('reader'), proof('reader', 'new text')]
    await store.syncTownUploads()
    expect(seen).toEqual([proofs])
    expect(requests).toEqual(['/digital-office/credits POST ' + JSON.stringify({ receipts: proofs })])
    const snapshot = await store.snapshot()
    expect(JSON.stringify(snapshot)).not.toMatch(/pendingTownUploads|receipts/)
    expect(snapshot.documents.some((d) => d.name === '私密材料.pdf')).toBe(true)
    store = open()
    offline = false
    switchOnReply = true
    await store.syncTownUploads()
    expect(seen).toEqual([proofs, proofs])
    await store.syncTownUploads()
    expect(seen.length).toBe(2)
    await store.importFile(doc)
    await Promise.all([store.syncTownUploads(), store.syncTownUploads()])
    expect(seen[2]).toEqual([proof('two')])
    account.accountId = 'reader'
    account.generation++
    await store.syncTownUploads()
    expect(seen[3]).toEqual(proofs)
    await open().syncTownUploads()
    expect(seen.length).toBe(4)
    account.authenticated = false
    await store.importFile(doc)
    await store.syncTownUploads()
    expect(seen.length).toBe(4)
  } finally {
    account.authenticated = false
    f.service.dispose()
    await rm(directory, { recursive: true, force: true })
  }
})

it('本地场景只能按级升级，不能直接记分、修改花费或替别人扩建', async () => {
  const f = officeFixture()
  const post = (level: number, extra = {}) => f.request({ action: 'upgrade-home', level, ...extra })
  const routes: string[] = []
  let reply: unknown = { wallet: { balance: 0, today: 3, level: 2, private: 'hidden' }, spent: 30, ledger: [] }
  f.account.messagingRequest = async (path, init) => {
    routes.push(path + ' ' + init.method + ' ' + String(init.body))
    return Response.json(reply)
  }
  try {
    expect((await post(2, { owner: 'other' })).status).toBe(400)
    expect((await post(2, { price: 0 })).status).toBe(400)
    expect((await post(1)).status).toBe(400)
    expect((await f.request({ action: 'credits', receipts: ['d'.repeat(64)] })).status).toBe(400)
    expect(routes).toEqual([])
    expect(await post(2)).toEqual({ status: 200, body: { wallet: { balance: 0, today: 3, level: 2 }, spent: 30 } })
    expect(routes).toEqual(['/digital-office/upgrade POST {"level":2}'])
    expect((await post(3)).status).toBe(502)
    reply = { wallet: { balance: -1, today: 3, level: 2 }, spent: 30 }
    expect((await post(2)).status).toBe(502)
    const home = { lot: 1, owner: '阿枫', id: 'reader', character: 'helen', level: 2, balance: 999 }
    reply = { organizations: [], homes: [home], wallet: { balance: 20, level: 2, today: 3, receipt: 'private' } }
    const read = await f.request({ action: 'homes' })
    expect(read.body.wallet).toEqual({ balance: 20, level: 2, today: 3 })
    expect(JSON.stringify(read.body)).not.toMatch(/999|private/)
    reply = { organizations: [], homes: [home], wallet: { balance: 20, level: 1, today: 3 } }
    expect((await f.request({ action: 'homes' })).status).toBe(502)
    f.account.messagingRequest = async () => {
      f.account.generation++
      return Response.json({ wallet: { balance: 0, level: 2, today: 3 }, spent: 30 })
    }
    expect((await post(2)).status).toBe(401)
  } finally {
    f.service.dispose()
  }
})
