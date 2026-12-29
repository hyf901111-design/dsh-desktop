// Disposable native-client acceptance server. Uses the production account and
// collaboration handlers, SQLite DOs and D1, with all external requests rejected.
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, relative, isAbsolute } from 'node:path'
import { hash } from '../services/accounts/auth.js'
import { AFP_UNITS, AiQuotaLedger } from '../services/accounts/ai-quota.js'

const resume = process.argv.find(value => value.startsWith('--resume='))?.slice('--resume='.length)
const hostedAi = process.argv.includes('--hosted-ai')
const messaging = process.argv.includes('--messaging')
const port = Number(process.argv.find(value => value.startsWith('--port='))?.slice('--port='.length) ?? 8773)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid native acceptance port')
const hostedUsername = '验收所有者'
const directory = resume ? resolve(resume) : await mkdtemp(join(tmpdir(), 'ework-native-acceptance-'))
if (resume) {
  const suffix = relative(resolve(tmpdir()), directory)
  if (!suffix || suffix.startsWith('..') || isAbsolute(suffix)) throw Error('Resume directory must stay inside the system temporary directory')
  const fixture = JSON.parse(await readFile(join(directory, 'fixture.json'), 'utf8'))
  if (fixture.directory !== directory || fixture.origin !== 'http://127.0.0.1:' + port) throw Error('Not a native acceptance fixture')
  if (Boolean(fixture.hostedAi) !== hostedAi) throw Error('Resume must use the original hosted AI mode')
  if (Boolean(fixture.messaging) !== messaging) throw Error('Resume must use the original messaging mode')
}
const source = await build({
  stdin: { resolveDir: process.cwd(), sourcefile: 'native-acceptance-worker.js', contents: `
    import collaboration from './services/collaboration/worker.js';
    import {handleAccountRequest} from './services/accounts/auth.js';
    ${hostedAi ? "import hostedAi, {answerGroupKnowledge} from './services/hosted-ai/worker.js';" : ''}
    ${messaging ? "import messaging from './services/messaging/worker.js';" : ''}
    export {ResearchBoardRoom,ResearchNotifications} from './services/collaboration/worker.js';
    ${messaging && hostedAi ? `const messagingEnv = env => ({
      ...env, HOSTED_GROUP_AI: { answer: args => answerGroupKnowledge(args, {
        ...env, ARK_HOSTED_MODE: 'authorized-agent-plan', ARK_AGENT_PLAN_KEY: 'synthetic-fixture-marker'
      }) }
    });` : ''}
    export default {
      ${messaging && hostedAi ? 'queue(batch,env,ctx) { return messaging.queue(batch,messagingEnv(env),ctx); },' : ''}
      async fetch(request,env,ctx){
      const path=new URL(request.url).pathname;
      if(path.startsWith('/v1/account/')){
        const headers=new Headers(request.headers);headers.set('cf-connecting-ip','127.0.0.1');
        return handleAccountRequest(new Request(request,{headers}),env);
      }
      ${hostedAi ? `
      if(path.startsWith('/v1/hosted-ai/')){
        return hostedAi.fetch(request,{
          ...env,
          ARK_HOSTED_MODE:'authorized-agent-plan',
          ARK_ENABLE_SEEDREAM:'true',
          ARK_AGENT_PLAN_KEY:'synthetic-fixture-marker'
        });
      }
      ` : ''}
      ${messaging ? `if(path.startsWith('/v1/messaging/')) return messaging.fetch(request,${hostedAi ? 'messagingEnv(env)' : 'env'},ctx);` : ''}
      return collaboration.fetch(request,env,ctx);
    }};` },
  bundle: true, write: false, format: 'esm', platform: 'neutral', external: ['cloudflare:*', 'node:*']
})
const mf = new Miniflare(convertV4MiniflareOptions({
  host: '127.0.0.1', port, resourcePersistencePath: join(directory, 'service'),
  workers: [{ modules: true, script: source.outputFiles[0].text,
    compatibilityDate: '2026-08-27', compatibilityFlags: ['nodejs_compat'],
    d1Databases: { ACCOUNTS_DB: 'native-acceptance' },
    durableObjects: { RESEARCH_ROOMS: { className: 'ResearchBoardRoom', useSQLite: true }, RESEARCH_NOTIFICATIONS: { className: 'ResearchNotifications', useSQLite: true } },
    r2Buckets: ['RESEARCH_ASSETS', ...(messaging ? ['MESSAGING_ATTACHMENTS','TOWN_MEDIA'] : [])],
    ...(messaging && hostedAi ? {
      queueProducers: { GROUP_KNOWLEDGE_QUEUE: 'native-group-knowledge' },
      queueConsumers: { 'native-group-knowledge': { maxBatchTimeout: 0 } }
    } : {}),
    ratelimits: {
      ...(hostedAi ? { ARK_LIMITER: { namespace_id: '2026111202', simple: { limit: 60, period: 60 } } } : {}),
      ...(messaging ? { MESSAGING_WRITE_LIMITER: { namespace_id: '2026120501', simple: { limit: 40, period: 60 } } } : {})
    },
    outboundService: async request => {
      const ark = 'https://ark.cn-beijing.volces.com/api/plan/v3'
      const imageUrl = 'https://ark-acg-cn-beijing.tos-cn-beijing.volces.com/fixture.png'
      const png = 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAO0lEQVRIiWNQNfOlKWIYtcBsNIh8R1OR6mhG8x0tKlRHS1Oz0QpHdbTKNBttVfiONrzMRpuOvoO6dQ0AWtagH8h3CaQAAAAASUVORK5CYII='
      if (hostedAi && request.method === 'GET' && request.url === imageUrl && !request.headers.has('authorization'))
        return new Response(Buffer.from(png, 'base64'), { headers: { 'content-type': 'image/png' } })
      if (hostedAi && request.method === 'POST' && request.headers.get('authorization') === 'Bearer synthetic-fixture-marker') {
        if (request.url === ark + '/images/generations') return Response.json({ data: [{ url: imageUrl }] })
        if (request.url === ark + '/chat/completions') {
          const input = await request.json()
          const frame = (choices, usage) => ({ id: 'native-acceptance', object: 'chat.completion.chunk', created: 1, model: input.model, choices, usage })
          const toolNames = input.tools?.map(tool => tool.function?.name) ?? []
          const promptIndex = input.messages.findLastIndex(message => message.role === 'user' && message.content === '验收生成图片')
          const callId = 'fixture-image-' + promptIndex
          const wantsImage = promptIndex >= 0 && !input.messages.slice(promptIndex + 1).some(message => message.tool_call_id === callId)
          const tool = !wantsImage ? undefined : toolNames.includes('image_generate')
            ? { name: 'image_generate', arguments: JSON.stringify({ prompt: '验收图片' }) }
            : toolNames.includes('run_code') ? { name: 'run_code', arguments: JSON.stringify({
              code: 'return await tools.image_generate({prompt:"验收图片"});', description: '验收生成图片'
            }) } : undefined
          const last = input.messages.at(-1).content
          let answer = '套餐文本调用验证成功。'
          if (typeof last === 'string' && last.startsWith('参考资料：\n') && last.includes('\n\n问题：')) {
            const reference = JSON.parse(last.slice(last.indexOf('\n') + 1, last.indexOf('\n\n问题：')))
            answer = reference.knowledge[0]?.text || reference.memory || '资料不足。'
          }
          const delta = tool ? { role: 'assistant', tool_calls: [{ index: 0, id: callId, type: 'function',
            function: tool }] }
            : { role: 'assistant', content: answer }
          const frames = [frame([{ index: 0, delta, finish_reason: null }]),
            frame([{ index: 0, delta: {}, finish_reason: tool ? 'tool_calls' : 'stop' }]),
            frame([], { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 })]
          return new Response(frames.map(value => 'data: ' + JSON.stringify(value) + '\n\n').join('') + 'data: [DONE]\n\n',
            { headers: { 'content-type': 'text/event-stream' } })
        }
      }
      throw Error('Native acceptance must not contact external services')
    }
  }]
}))
const origin = (await mf.ready).origin
const mode = { ...(hostedAi ? { hostedAi: true } : {}), ...(messaging ? { messaging: true } : {}) }
const services = 'production account and collaboration handlers' + (messaging ? ', messaging worker' : '')
const db = await mf.getD1Database('ACCOUNTS_DB')
const resumableAccountMigrations = [
  '0007_feedback_images.sql', '0008_feedback_session_logs.sql', '0009_account_client_versions.sql'
]
const applyMigration = async name =>
  db.exec((await readFile('services/accounts/migrations/' + name, 'utf8')).replace(/^--.*$/gm, '').replaceAll('\n', ' '))
// The desktop uses this directory for both its town map and the
// confirmation step. Bring pre-housing fixtures forward without replacing
// existing homes, balances or awards on a later --resume.
async function migrateTown() {
  const tables = await db.prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND name LIKE 'digital_town_%'").all()
  const schema = new Map(tables.results.map(row => [row.name, row.sql]))
  if (!schema.has('digital_town_homes')) await applyMigration('0047_town_homes.sql')
  if (!schema.has('digital_town_points')) await applyMigration('0048_town_points.sql')
  if (!schema.has('digital_town_guide')) await applyMigration('0049_town_guide.sql')
  const addresses = schema.get('digital_town_private_homes')
  if (!addresses) await applyMigration('0050_town_construction.sql')
  // Only 0050 used the old twelve-lot CHECK. Avoid rebuilding a newer table.
  if (!addresses || addresses.includes('1200012')) await applyMigration('0051_residential_areas.sql')
  if (!schema.has('digital_town_looks')) await applyMigration('0052_town_decor.sql')
  if (!schema.has('digital_town_awards')) await applyMigration('0053_town_interiors.sql')
  if (!schema.has('digital_town_honor_walls')) await applyMigration('0054_town_honor_walls.sql')
}

if (resume) {
  for (const name of resumableAccountMigrations) await applyMigration(name)
  if (messaging && !await db.prepare("SELECT 1 FROM pragma_table_info('users') WHERE name = 'display_name'").first())
    await applyMigration('0011_user_display_name.sql')
  if (messaging && !await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'yigoutong_external_contacts'").first())
    await applyMigration('0012_yigoutong_external_contacts.sql')
  if (messaging && !await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'view' AND name = 'yigoutong_room_owners'").first())
    await applyMigration('0013_yigoutong_room_management.sql')
  if (messaging && await db.prepare(`SELECT 1 FROM sqlite_master WHERE name = 'yigoutong_room_owners'
    AND sql LIKE '%candidate_room.organization_id%'`).first())
    await applyMigration('0014_yigoutong_cross_org_rooms.sql')
  if (messaging && !await db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'yigoutong_recall_audience'").first())
    await applyMigration('0015_yigoutong_message_recall.sql')
  if (messaging && !await db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'yigoutong_org_assignments'").first())
    await applyMigration('0016_yigoutong_multiple_organizations.sql')
  if (messaging && !await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'yigoutong_personal_contacts'").first())
    await applyMigration('0017_yigoutong_personal_contacts.sql')
  if (messaging) {
    await applyMigration('0019_yigoutong_account_avatars.sql')
    await applyMigration('0020_yigoutong_group_assistants.sql')
    if (!await db.prepare("SELECT 1 FROM pragma_table_info('yigoutong_room_assistant_mentions') WHERE name = 'typing_until'").first())
      await applyMigration('0021_yigoutong_assistant_typing.sql')
    if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'yigoutong_message_reactions'").first())
      await applyMigration('0022_yigoutong_reactions.sql')
    if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'yigoutong_group_reminders'").first())
      await applyMigration('0023_yigoutong_group_reminders.sql')
    if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'yigoutong_room_join_notices'").first())
      await applyMigration('0024_yigoutong_room_join_notices.sql')
    if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'yigoutong_account_history'").first())
      await applyMigration('0025_yigoutong_account_history.sql')
    if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'yigoutong_assistant_sync'").first())
      await applyMigration('0026_yigoutong_assistant_sync.sql')
    if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'yigoutong_assistant_memory_pages'").first())
      await applyMigration('0027_yigoutong_assistant_memory_pages.sql')
    if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = 'yigoutong_history_backfill_room'").first())
      await applyMigration('0028_yigoutong_room_history.sql')
    await applyMigration('0029_cloud_knowledge.sql')
    await applyMigration('0030_group_knowledge_tasks.sql')
    if (!(await db.prepare("PRAGMA table_info(ework_group_knowledge_tasks)").all()).results.some(column => column.name === 'kind'))
      await applyMigration('0031_group_collaboration.sql')
    if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE name='yigoutong_contact_assistant_rooms'").first())
      await applyMigration('0032_yigoutong_contact_assistants.sql')
    if (!(await db.prepare("PRAGMA table_info(yigoutong_room_assistant_mentions)").all()).results.some(column => column.name === 'correction'))
      await applyMigration('0034_group_correction_round.sql')
    await applyMigration('0035_remove_deleted_group_assistants.sql')
    await applyMigration('0036_group_assistant_departures.sql')
    if (!(await db.prepare("PRAGMA table_info(yigoutong_contact_assistant_rooms)").all()).results.some(column => column.name === 'shared'))
      await applyMigration('0037_contact_assistant_participation.sql')
    if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE name='digital_office_settings'").first())
      await applyMigration('0041_digital_office.sql')
    if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE name='digital_office_presence'").first())
      await applyMigration('0042_digital_office_presence.sql')
    if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE name='digital_office_presence' AND instr(sql, 'library') > 0").first())
      await applyMigration('0043_digital_office_library.sql')
    if (!(await db.prepare('PRAGMA table_info(digital_office_presence)').all()).results.some(column => column.name === 'theater_member'))
      await applyMigration('0055_theater_membership.sql')
    if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE name='digital_office_notices'").first())
      await applyMigration('0044_digital_office_notices.sql')
    if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE name='digital_office_talks'").first())
      await applyMigration('0045_digital_office_talks.sql')
    if (!(await db.prepare("PRAGMA table_info(digital_office_notices)").all()).results.some(column => column.name === 'media'))
      await applyMigration('0046_town_notice_media.sql')
    await migrateTown()
  }
}
if (!resume) {
  const migrations = ['0001_accounts.sql', '0002_research_boards.sql', '0006_knowledge_shares.sql', ...resumableAccountMigrations]
  if (hostedAi) migrations.push('0005_ai_quota.sql')
  if (messaging) migrations.push('0010_yigoutong.sql', '0011_user_display_name.sql', '0012_yigoutong_external_contacts.sql',
    '0013_yigoutong_room_management.sql', '0014_yigoutong_cross_org_rooms.sql', '0015_yigoutong_message_recall.sql',
    '0016_yigoutong_multiple_organizations.sql', '0017_yigoutong_personal_contacts.sql', '0019_yigoutong_account_avatars.sql',
    '0020_yigoutong_group_assistants.sql', '0021_yigoutong_assistant_typing.sql', '0022_yigoutong_reactions.sql',
    '0023_yigoutong_group_reminders.sql', '0024_yigoutong_room_join_notices.sql', '0025_yigoutong_account_history.sql',
    '0026_yigoutong_assistant_sync.sql', '0027_yigoutong_assistant_memory_pages.sql', '0028_yigoutong_room_history.sql',
    '0029_cloud_knowledge.sql', '0030_group_knowledge_tasks.sql', '0031_group_collaboration.sql', '0032_yigoutong_contact_assistants.sql',
    '0034_group_correction_round.sql', '0035_remove_deleted_group_assistants.sql', '0036_group_assistant_departures.sql', '0037_contact_assistant_participation.sql', '0041_digital_office.sql', '0042_digital_office_presence.sql', '0043_digital_office_library.sql',
    '0044_digital_office_notices.sql', '0045_digital_office_talks.sql', '0046_town_notice_media.sql', '0055_theater_membership.sql')
  for (const name of migrations) await applyMigration(name)
  if (messaging) await migrateTown()
  const invite = 'local-acceptance-20260911'
  // Four seeded identities plus enough UI registrations for the 11-member
  // design and one rejected overflow member.
  await db.prepare('INSERT INTO invites(hash,expires_at,max_uses) VALUES(?,?,16)')
    .bind(hash(invite), Math.floor(Date.now() / 1000) + 86400).run()
  const users = [hostedUsername, '验收编辑者', '验收只读者', '验收离线成员']
  const password = 'Local-Acceptance-20260911!'
  for (const username of users) {
    const reply = await fetch(origin + '/v1/account/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password, invite })
    })
    if (!reply.ok) throw Error('Local account setup failed: ' + reply.status)
    // Sessions returned by registration are deliberately not written or exposed.
    await reply.arrayBuffer()
  }
  if (messaging) {
    const now = Date.now()
    await db.batch([
      db.prepare("INSERT INTO yigoutong_organizations VALUES ('fixture-org','易沟通验收组织',?,?),('fixture-other-org','其他验收组织',?,?)")
        .bind(now, now, now, now),
      db.prepare(`INSERT INTO yigoutong_organization_members (user_id, organization_id, created_at)
        SELECT id, CASE WHEN username = ? THEN 'fixture-other-org' ELSE 'fixture-org' END, ? FROM users
        WHERE username IN (SELECT value FROM json_each(?))`)
        .bind(users.at(-1), now, JSON.stringify(users))
    ])
  }
  if (hostedAi) {
    const { id: userId } = await db.prepare('SELECT id FROM users WHERE username=?').bind(hostedUsername).first()
    await db.prepare(`INSERT INTO ai_quota_user_settings
      (user_id, five_hour_limit_units, weekly_limit_units, paused, version) VALUES (?,?,?,?,?)`)
      .bind(userId, 100 * AFP_UNITS, 1000 * AFP_UNITS, 0, 1).run()
    const ledger = new AiQuotaLedger(db)
    const request = { userId, requestId: 'native-fixture-initial-usage' }
    await ledger.reserve({ ...request, amountUnits: 71 * AFP_UNITS })
    await ledger.settle({ ...request, actualUnits: 71 * AFP_UNITS })
  }
  await writeFile(join(directory, 'fixture.json'), JSON.stringify({ origin, directory, users, password, invite, ...mode }, null, 2), { mode: 0o600 })
  console.log(JSON.stringify({ origin, directory, users, ...mode, service: services + '; local storage only' }))
} else {
  console.log(JSON.stringify({ origin, directory, resumed: true, ...mode, service: services + '; existing local fixture' }))
}
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, async () => { await mf.dispose(); process.exit(0) })
