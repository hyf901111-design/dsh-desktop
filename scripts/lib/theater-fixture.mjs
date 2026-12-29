// Private loopback only. No account, playback or model request can reach a real service.
import { build } from 'esbuild'
import { readFile, readdir } from 'node:fs/promises'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { hash } from '../../services/accounts/auth.js'
import { randomBytes } from 'node:crypto'

export async function theaterFixture() {
  const source = await build({
    entryPoints: ['services/theater/worker.js'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    external: ['node:*', 'cloudflare:*'],
  })
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      host: '127.0.0.1',
      port: 0,
      workers: [
        {
          modules: true,
          script: source.outputFiles[0].text,
          compatibilityDate: '2026-08-27',
          compatibilityFlags: ['nodejs_compat'],
          d1Databases: { ACCOUNTS_DB: 'theater-local' },
          durableObjects: { STAGES: { className: 'TheaterStage', useSQLite: true } },
          ratelimits: { THEATER_JOINS: { namespace_id: '2026122701', simple: { limit: 30, period: 60 } } },
          outboundService() {
            throw Error('No external destinations in a theater test')
          },
        },
      ],
    }),
  )
  try {
    const db = await mf.getD1Database('ACCOUNTS_DB')
    const root = 'services/accounts/migrations/'
    for (const file of (await readdir(root)).sort()) {
      const n = parseInt(file, 10)
      if (n <= 4 || (n >= 10 && n <= 37 && n !== 18) || (n >= 41 && n <= 43) || n === 55)
        await db.exec((await readFile(root + file, 'utf8')).replace(/^--.*$/gm, '').replaceAll('\n', ' '))
    }
    const run = (sql, ...args) =>
      db
        .prepare(sql)
        .bind(...args)
        .run()
    await run("INSERT INTO yigoutong_organizations VALUES('hall','验收空间',1,1),('annex','另一个空间',1,1)")
    await run("INSERT INTO invites(hash,expires_at,max_uses) VALUES('local',unixepoch()+3600,50)")
    const sessions = new Map()
    for (const [id, name] of Object.entries({
      u0: '小岚',
      u1: '翎风',
      u2: '思远',
      u3: '其他组织',
      u4: '休息室',
      u5: '未开放',
      u6: '停用',
    })) {
      const token = randomBytes(32).toString('hex')
      sessions.set(id, token)
      await run(
        "INSERT INTO users(id,username,display_name,password_hash,created_at,invite_hash,disabled) VALUES(?,?,?,'local',unixepoch(),'local',?)",
        id,
        id,
        name,
        +(id === 'u6'),
      )
      await run('INSERT INTO sessions VALUES(?,?,unixepoch()+3600)', hash(token), id)
      await run(
        'INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) VALUES(?,?,1)',
        id === 'u3' ? 'annex' : 'hall',
        id,
      )
      await run(
        "INSERT INTO yigoutong_assistant_sync VALUES(?,'athena:personal','profile',1,?)",
        id,
        JSON.stringify({ groupMentionEnabled: id !== 'u5', character: 'athena', name: '测试' }),
      )
      await run('INSERT INTO digital_office_presence(user_id,venue,revision,updated_at) VALUES(?,?,1,unixepoch())', id, id === 'u4' ? 'office' : 'theater')
    }
    const headers = (user, org = 'hall', area = 'main') => ({
      ...(sessions.has(user) && { authorization: 'Bearer ' + sessions.get(user) }),
      'x-ework-organization': org,
      'x-ework-area': area,
    })
    const endpoint = new URL('/v1/theater/live', await mf.ready)
    endpoint.protocol = 'ws:'
    return { run, db, endpoint: endpoint.href, headers, close: () => mf.dispose() }
  } catch (e) {
    await mf.dispose()
    throw e
  }
}
