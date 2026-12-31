import { randomBytes, randomUUID } from 'node:crypto'
import { hash, passwordHash } from '../accounts/auth.js'
import { AiQuotaError, AiQuotaLedger, AFP_UNITS, MAX_QUOTA, NORMAL_QUOTA } from '../accounts/ai-quota.js'
import { MAX_FEEDBACK_IMAGES, isFeedbackImage } from '../../packages/dsh-research-collaboration/feedback-images.js'
import { isFeedbackLog } from '../../packages/dsh-research-collaboration/feedback-log.js'
import { sortUsersByClientVersion } from './user-version-order.mjs'

export class AdminError extends Error {
  constructor(message, status=400) { super(message); this.status=status }
}
const now = () => Math.floor(Date.now()/1000)
const integer = (value,min,max) => { if(!Number.isInteger(value)||value<min||value>max) throw new AdminError(`数值须为 ${min}–${max} 的整数`); return value }
const pageOf = params => integer(Number(params.get('page')||1),1,100000)
const idOf = value => { if(typeof value!=='string'||!/^[-a-zA-Z0-9]{1,128}$/.test(value))throw new AdminError('无效的记录标识');return value }
const userColumns = `u.id,u.username,u.display_name AS displayName,u.created_at AS createdAt,u.disabled,p.public_id AS publicId,NULLIF(MAX(COALESCE(a.last_login_at,0),COALESCE((SELECT MAX(s.expires_at)-2592000 FROM sessions s WHERE s.user_id=u.id),0)),0) AS lastLoginAt,a.last_seen_at AS lastSeenAt,
 (SELECT COUNT(*) FROM sessions s WHERE s.user_id=u.id AND s.expires_at>unixepoch() AND u.disabled=0) AS sessionCount,
 (SELECT COUNT(*) FROM usage_events e WHERE e.user_id=u.id AND e.started_at>=unixepoch()-2592000) AS requestCount`
const clientVersionColumn = '(SELECT version FROM account_client_versions WHERE user_id=u.id) AS clientVersion'
const listedUserColumns = userColumns + ',' + clientVersionColumn
const userFrom = 'FROM users u LEFT JOIN research_public_ids p ON p.user_id=u.id LEFT JOIN account_activity a ON a.user_id=u.id'
const userOrder = new Map([
  ['username','u.username COLLATE NOCASE'], ['status','u.disabled'], ['lastLoginAt','lastLoginAt'],
  ['sessionCount','sessionCount'], ['requestCount','requestCount'], ['createdAt','u.created_at']
])
const quotaOrder = new Map([
  ['fiveHour', quota => quota.fiveHour.remaining],
  ['week', quota => quota.week.remaining],
  ['lastUsedAt', quota => quota.lastUsedAt]
])
const stableUserOrder = 'u.created_at DESC,u.id'
const organizationColumns = 'o.id,o.name,o.created_at AS createdAt,o.updated_at AS updatedAt'

function userDisplayName(value) {
  if (value === null) return null
  if (typeof value !== 'string' || /[\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u.test(value)) {
    throw new AdminError('显示名称包含无效字符')
  }
  const name = value.trim()
  if ([...name].length > 60) throw new AdminError('显示名称最多 60 个字符')
  return name || null
}

function organizationName(input) {
  const name = typeof input === 'string' ? input.trim() : ''
  if (!name || name.length > 80 || /\p{Cc}/u.test(name)) throw new AdminError('请输入 1–80 字的有效组织名称')
  return name
}

function organizationPage(params, pageSize = 25) {
  const query = (params.get('q') || '').trim()
  if (query.length > 128) throw new AdminError('搜索内容过长')
  const page = pageOf(params)
  return {query, page, pageSize, offset: (page - 1) * pageSize}
}

function feedbackRecord(row, summary = false) {
  let payload
  try { payload = JSON.parse(row.payload) } catch {}
  const message = typeof payload?.message === 'string' ? payload.message : ''
  return {
    id: row.id,
    createdAt: row.createdAt,
    sender: typeof payload?.actor?.username === 'string' ? payload.actor.username : '未知用户',
    ...(!summary ? { senderId: typeof payload?.actor?.userId === 'string' ? payload.actor.userId : undefined } : {}),
    message: summary && message.length > 160 ? message.slice(0, 160) + '…' : message,
    imageCount: Array.isArray(payload?.imageHashes) ? Math.min(MAX_FEEDBACK_IMAGES, payload.imageHashes.length) : 0,
    hasLog: typeof payload?.logHash === 'string' && /^[a-f0-9]{64}$/u.test(payload.logHash)
  }
}

function compareBalance(left, right, balances, sortValue, direction) {
  const a = balances.has(left.id) ? sortValue(balances.get(left.id)) : null
  const b = balances.has(right.id) ? sortValue(balances.get(right.id)) : null
  if (a === null) return b === null ? 0 : 1
  if (b === null) return -1
  return direction === 'asc' ? a - b : b - a
}

export class AdminRepository {
  constructor(db,{actor='local-admin',quota=new AiQuotaLedger(db)}={}) { this.db=db; this.actor=actor; this.quota=quota }
  statement(sql,...params) { return this.db.prepare(sql).bind(...params) }
  async rows(sql,...params) { return (await this.statement(sql,...params).all()).results }
  async first(sql,...params) { return this.statement(sql,...params).first() }
  async ready() { return !!(await this.first("SELECT name FROM sqlite_master WHERE type='table' AND name='admin_audit'")) }
  async organizationsReady() {
    const {total} = await this.first(`SELECT COUNT(*) AS total FROM sqlite_master WHERE type='table'
      AND name IN ('yigoutong_organizations','yigoutong_organization_members','yigoutong_org_assignments')`)
    return total === 3
  }
  async overview() {
    return this.first(`SELECT (SELECT COUNT(*) FROM users) AS totalUsers,(SELECT COUNT(*) FROM users WHERE disabled=1) AS disabledUsers,
      (SELECT COUNT(*) FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.expires_at>unixepoch() AND u.disabled=0) AS validSessions,
      (SELECT COUNT(*) FROM account_activity a JOIN users u ON u.id=a.user_id WHERE a.last_seen_at>=unixepoch()-2592000 AND u.disabled=0) AS activeUsers,
      (SELECT COUNT(*) FROM invites WHERE disabled=0 AND expires_at>unixepoch() AND uses<max_uses) AS availableInvites`)
  }
  async users(params) {
    const q=(params.get('q')||'').trim();if(q.length>128)throw new AdminError('搜索内容过长')
    const status=params.get('status')||'all';if(!['all','enabled','disabled','sessions','active'].includes(status))throw new AdminError('无效状态')
    const sort=params.get('sort')||'createdAt',direction=params.get('direction')||'desc'
    const byQuota=quotaOrder.get(sort),byVersion=sort==='clientVersion'
    if((!userOrder.has(sort)&&!byQuota&&!byVersion)||!['asc','desc'].includes(direction))throw new AdminError('无效排序')
    const conditions=[],args=[]
    if(q){conditions.push('(instr(lower(u.username),lower(?))>0 OR instr(lower(u.display_name),lower(?))>0 OR instr(u.id,?)>0 OR instr(p.public_id,?)>0)');args.push(q,q,q,q)}
    if(status==='enabled')conditions.push('u.disabled=0')
    if(status==='disabled')conditions.push('u.disabled=1')
    if(status==='sessions')conditions.push('u.disabled=0 AND EXISTS (SELECT 1 FROM sessions s WHERE s.user_id=u.id AND s.expires_at>unixepoch())')
    if(status==='active')conditions.push('u.disabled=0 AND a.last_seen_at>=unixepoch()-900')
    const where=conditions.length?' WHERE '+conditions.join(' AND '):'',page=pageOf(params)
    const pageSize=25,offset=(page-1)*pageSize
    const balancesPromise=this.listQuotaBalances()
    let users,total,balances
    if(byQuota||byVersion){
      const rankColumns=byVersion?'u.id,'+clientVersionColumn:'u.id'
      const [matching,quota]=await Promise.all([
        this.rows(`SELECT ${rankColumns} ${userFrom}${where} ORDER BY ${stableUserOrder}`,...args),
        balancesPromise
      ])
      balances=quota
      total=matching.length
      // Rank the entire filtered result before fetching details for just this page.
      if(byVersion)sortUsersByClientVersion(matching,direction)
      else matching.sort((left,right)=>compareBalance(left,right,balances,byQuota,direction))
      const selected=matching.slice(offset,offset+pageSize)
      const ids=selected.map(row=>row.id)
      users=[]
      if(ids.length){
        // Keep the version used for ordering even if a device reports again during the request.
        const fields=byVersion?userColumns:listedUserColumns
        const rows=await this.rows(`SELECT ${fields} ${userFrom} WHERE u.id IN (${ids.map(()=>'?').join(',')})`,...ids)
        const byId=new Map(rows.map(row=>[row.id,row]))
        users=selected.filter(row=>byId.has(row.id)).map(row=>({...byId.get(row.id),...row}))
      }
    }else{
      const nulls=sort==='lastLoginAt'?' NULLS LAST':''
      const tie=sort==='createdAt'?'u.id':stableUserOrder
      const order=`${userOrder.get(sort)} ${direction.toUpperCase()}${nulls},${tie}`
      const [count,rows,quota]=await Promise.all([
        this.first(`SELECT COUNT(*) AS total ${userFrom}${where}`,...args),
        this.rows(`SELECT ${listedUserColumns} ${userFrom}${where} ORDER BY ${order} LIMIT ? OFFSET ?`,...args,pageSize,offset),
        balancesPromise
      ])
      total=count.total
      users=rows
      balances=quota
    }
    return {users:users.map(user=>({...user,aiQuota:balances.get(user.id)??null})),total,page,pageSize}
  }
  async listQuotaBalances() {
    try {
      if(await this.quota.ready())return await this.quota.balances()
    }catch{/* Keep the accounts available when the quota pool cannot be read. */}
    return new Map()
  }
  async organizations(params) {
    const {query, page, pageSize, offset} = organizationPage(params)
    const filter = `FROM yigoutong_organizations o WHERE instr(lower(o.name),lower(?))>0 OR instr(o.id,?)>0`
    const [count, organizations] = await Promise.all([
      this.first(`SELECT COUNT(*) AS total ${filter}`, query, query),
      this.rows(`SELECT ${organizationColumns},(SELECT COUNT(*) FROM yigoutong_org_assignments m
        WHERE m.organization_id=o.id) AS memberCount ${filter}
        ORDER BY o.name COLLATE NOCASE,o.id LIMIT ? OFFSET ?`, query, query, pageSize, offset)
    ])
    return {organizations, total: count.total, page, pageSize}
  }
  async organization(id) {
    const organization = await this.first(`SELECT ${organizationColumns} FROM yigoutong_organizations o WHERE o.id=?`, idOf(id))
    if (!organization) throw new AdminError('组织不存在或已删除', 404)
    return organization
  }
  async organizationMembers(id, params) {
    const organization = await this.organization(id)
    const {query, page, pageSize, offset} = organizationPage(params)
    const filter = `FROM yigoutong_org_assignments m JOIN users u ON u.id=m.user_id
      WHERE m.organization_id=? AND (instr(lower(u.username),lower(?2))>0 OR instr(u.display_name,?2)>0 OR instr(u.id,?2)>0)`
    const [count, members] = await Promise.all([
      this.first(`SELECT COUNT(*) AS total ${filter}`, id, query),
      this.rows(`SELECT u.id,u.username,u.display_name AS displayName,u.disabled,m.created_at AS createdAt,m.membership_id AS membershipId
        ${filter} ORDER BY u.username COLLATE NOCASE,u.id LIMIT ?3 OFFSET ?4`, id, query, pageSize, offset)
    ])
    return {organization, members, total: count.total, page, pageSize}
  }
  async availableOrganizationUsers(params) {
    const id = params.get('organizationId')
    if (id !== null) await this.organization(id)
    const {query, page, pageSize, offset} = organizationPage(params, 6)
    const filter = `FROM users u LEFT JOIN research_public_ids p ON p.user_id=u.id WHERE u.disabled=0
      AND (instr(lower(u.username),lower(?1))>0 OR instr(u.display_name,?1)>0 OR instr(u.id,?1)>0 OR instr(p.public_id,?1)>0)
      AND NOT EXISTS (SELECT 1 FROM yigoutong_org_assignments m WHERE m.user_id=u.id AND (?2 IS NULL OR m.organization_id=?2))`
    const [count, users] = await Promise.all([
      this.first(`SELECT COUNT(*) AS total ${filter}`, query, id),
      this.rows(`SELECT u.id,u.username,u.display_name AS displayName,p.public_id AS publicId
        ${filter} ORDER BY u.username COLLATE NOCASE,u.id LIMIT ?3 OFFSET ?4`, query, id, pageSize, offset)
    ])
    return {users, total: count.total, page, pageSize}
  }
  async createOrganization(input) {
    const name = organizationName(input.name)
    const id = randomUUID()
    const stamp = Date.now()
    const statement = this.statement(`INSERT INTO yigoutong_organizations(id,name,created_at,updated_at)
      SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM yigoutong_organizations WHERE name=? COLLATE NOCASE)`,
    id, name, stamp, stamp, name)
    await this.mutateOrganization(input, 'create-organization', id, name, statement, '已存在同名组织')
    return {ok: true, id}
  }
  async organizationAction(id, action, input) {
    const organization = await this.organization(id)
    if (action === 'add-member' || action === 'remove-member') {
      await this.changeOrganizationMember(organization, action, input)
      return {ok: true}
    }

    const version = integer(input.updatedAt, 1, Number.MAX_SAFE_INTEGER - 1)
    if (action === 'rename') {
      const name = organizationName(input.name)
      const statement = this.statement(`UPDATE yigoutong_organizations SET name=?,updated_at=? WHERE id=? AND updated_at=?
        AND NOT EXISTS (SELECT 1 FROM yigoutong_organizations WHERE id<>? AND name=? COLLATE NOCASE)`,
      name, Math.max(Date.now(), version + 1), id, version, id, name)
      await this.mutateOrganization(input, 'rename-organization', id, `${organization.name} → ${name}`,
        statement, '组织已更新或名称已被使用，请刷新后重试')
    } else if (action === 'delete') {
      const statement = this.statement('DELETE FROM yigoutong_organizations WHERE id=? AND updated_at=?', id, version)
      await this.mutateOrganization(input, 'delete-organization', id, organization.name, statement, '组织已更新，请刷新后重试')
    } else {
      throw new AdminError('无效的组织操作')
    }
    return {ok: true}
  }
  async changeOrganizationMember(organization, action, input) {
    const id = organization.id
    if (action === 'add-member') {
      const requested = input.userIds === undefined ? [input.userId] : input.userIds
      if (!Array.isArray(requested) || requested.length === 0) throw new AdminError('请至少选择一个账号')
      const users = [...new Set(requested.map(idOf))]
      const statement = this.statement(`WITH candidates AS (
        SELECT u.id FROM json_each(?1) requested JOIN users u ON u.id=requested.value AND u.disabled=0
        WHERE NOT EXISTS (SELECT 1 FROM yigoutong_org_assignments WHERE organization_id=?2 AND user_id=u.id)
      )
      INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at)
      SELECT ?2,id,?3 FROM candidates WHERE (SELECT COUNT(*) FROM candidates)=json_array_length(?1)
        AND EXISTS (SELECT 1 FROM yigoutong_organizations WHERE id=?2)`,
      JSON.stringify(users), id, Date.now())
      await this.mutateOrganization(input, 'add-organization-member', id,
        `${organization.name} · ${users.length} 人`, statement,
        '部分账号已停用、已加入本组织或已不存在，请刷新后重新选择')
      return
    }
    const userId = idOf(input.userId)
    const user = await this.first('SELECT username FROM users WHERE id=?', userId)
    if (!user) throw new AdminError('账号不存在', 404)
    const label = `${organization.name} · ${user.username}`
    const membershipId = idOf(input.membershipId)
    const statement = this.statement('DELETE FROM yigoutong_org_assignments WHERE organization_id=? AND user_id=? AND membership_id=?',
      id, userId, membershipId)
    await this.mutateOrganization(input, 'remove-organization-member', id, label, statement, '该成员的组织关系已更新，请刷新后重试')
  }
  async mutateOrganization(input, action, id, label, statement, conflictMessage) {
    const audit = this.auditStatement(input, action, id, label, true)
    const alreadyApplied = () => this.first('SELECT id FROM admin_audit WHERE id=?', input.operationId)
    const repeated = () => new AdminError('该操作已完成，请刷新查看', 409)
    if (await alreadyApplied()) throw repeated()
    try {
      // Record an audit entry only when the preceding statement changed a row in this transaction.
      const [, auditResult] = await this.db.batch([statement, audit])
      if (auditResult.meta.changes === 1) return
    } catch (error) {
      if (await alreadyApplied()) throw repeated()
      throw error
    }
    if (await alreadyApplied()) throw repeated()
    throw new AdminError(conflictMessage, 409)
  }
  async user(id,{includeQuota=false}={}) {
    idOf(id)
    const user=await this.first(`SELECT ${userColumns},substr(u.invite_hash,1,12) AS inviteLabel ${userFrom} WHERE u.id=?`,id)
    if(!user)throw new AdminError('账号不存在',404)
    const sessions=await this.rows('SELECT expires_at AS expiresAt FROM sessions WHERE user_id=? AND expires_at>unixepoch() ORDER BY expires_at DESC',id)
    const logins=await this.rows('SELECT created_at AS createdAt FROM account_login_events WHERE user_id=? UNION SELECT expires_at-2592000 AS createdAt FROM sessions WHERE user_id=? ORDER BY createdAt DESC LIMIT 20',id,id)
    const usage=await this.rows(`SELECT capability,COUNT(*) AS requests,SUM(CASE WHEN status BETWEEN 200 AND 299 THEN 1 ELSE 0 END) AS succeeded,SUM(CASE WHEN status IS NULL THEN 1 ELSE 0 END) AS pending FROM usage_events WHERE user_id=? AND started_at>=unixepoch()-2592000 GROUP BY capability`,id)
    const boards=await this.rows(`SELECT b.id,m.role,m.status,m.joined_at AS joinedAt FROM board_members m JOIN research_boards b ON b.id=m.board_id WHERE m.user_id=? ORDER BY m.joined_at DESC LIMIT 50`,id)
    const detail={user,sessions,logins,usage,boards}
    if(!includeQuota)return detail
    try {return {...detail,aiQuota:await this.quota.ready()?await this.quota.user(id):null}}
    catch(error){return {...detail,aiQuotaError:error instanceof AiQuotaError?error.message:'AI 额度暂时无法读取，请刷新重试'}}
  }
  async updateUserDisplayName(id, input) {
    const displayName = userDisplayName(input.displayName)
    const user = await this.first('SELECT username FROM users WHERE id=?', idOf(id))
    if (!user) throw new AdminError('账号不存在', 404)
    await this.mutate(input, 'update-user-display-name', id, user.username, [
      this.statement('UPDATE users SET display_name=? WHERE id=?', displayName, id)
    ])
    return {ok: true, displayName}
  }
  async aiQuota() {
    if(!await this.quota.ready())throw new AdminError('AI 额度数据尚未初始化',503)
    return this.quota.summary()
  }
  async updateQuotaPool(input) {
    const pool = await this.first('SELECT * FROM ai_quota_pool WHERE id=1')
    if (!pool) throw new AdminError('AI 额度数据尚未初始化', 503)
    const version = integer(input.version, 0, Number.MAX_SAFE_INTEGER - 1)
    const stale = () => new AdminError('全局额度已更新，请刷新后再调整', 409)
    if (version !== pool.settings_version) throw stale()

    let fiveHourLimit, weekLimit
    if (input.multiplier !== undefined) {
      const multiplier = integer(input.multiplier, 1, 3)
      fiveHourLimit = NORMAL_QUOTA.fiveHour * multiplier
      weekLimit = NORMAL_QUOTA.week * multiplier
    } else {
      fiveHourLimit = integer(input.fiveHourLimit, 0, MAX_QUOTA)
      weekLimit = integer(input.weekLimit, 0, MAX_QUOTA)
    }
    const target = `5 小时 ${pool.five_hour_limit_units/AFP_UNITS} → ${fiveHourLimit} AFP · 周 ${pool.weekly_limit_units/AFP_UNITS} → ${weekLimit} AFP`
    try {
      await this.mutate({...input, reason: '调整全局 5 小时和周额度'}, 'update-ai-quota-pool', 'ai-quota-pool', target, [
        this.statement(`UPDATE ai_quota_pool SET five_hour_limit_units=?,weekly_limit_units=?,settings_version=? WHERE id=1`,
          fiveHourLimit * AFP_UNITS, weekLimit * AFP_UNITS, version + 1)
      ])
    } catch (error) {
      if (String(error).includes('AI_QUOTA_SETTINGS_STALE')) throw stale()
      throw error
    }
    return {ok:true}
  }
  async resetQuotaPool(input) {
    if (!await this.quota.ready() || !await this.first('SELECT id FROM ai_quota_pool WHERE id=1')) {
      throw new AdminError('AI 额度数据尚未初始化', 503)
    }
    const notificationPrefix = `quota-reset:${randomUUID()}:`
    const notification = JSON.stringify({ boardTitle: '船长，补给到了', message: '你的Odyssey额度已重置，请继续你的探索。' })
    await this.mutate({...input, reason: '恢复所有用户的 5 小时和周额度'}, 'reset-ai-quota-pool', 'ai-quota-pool', '所有用户', [
      this.statement(`UPDATE ai_quota_pool SET reset_revision=revision+1, revision=revision+1,
        roster_version=roster_version+1 WHERE id=1`),
      this.statement(`INSERT INTO research_notifications(id,recipient_id,board_id,event_version,type,payload,created_at)
        SELECT ? || id,id,'',1,'quotaReset',?,? FROM users`, notificationPrefix, notification, Date.now()),
      this.statement(`INSERT INTO research_notification_outbox(id,notification_id,recipient_id)
        SELECT ? || id,? || id,id FROM users`, notificationPrefix, notificationPrefix)
    ])
    return {ok:true}
  }
  async broadcastNotification(input) {
    if (typeof input.operationId !== 'string') throw new AdminError('操作标识无效，请刷新重试')
    const title = typeof input.title === 'string' ? input.title.trim() : ''
    const message = typeof input.message === 'string' ? input.message.trim() : ''
    if (!title || title.length > 80 || /[\p{Cc}\u2028\u2029]/u.test(title)) throw new AdminError('标题须为 1–80 字的单行文字')
    if (!message || message.length > 1800) throw new AdminError('请填写 1–1800 字的消息正文')
    const prefix = `admin-broadcast:${input.operationId}:`
    const at = Date.now()
    // Existing clients render quotaReset as a plain-text message. Keep that wire
    // format for them and distinguish announcements with the payload category.
    const payload = JSON.stringify({ boardTitle: title, message, category: 'adminBroadcast' })
    const results = await this.mutate({ operationId: input.operationId, reason: '向所有用户发送消息中心通知' },
      'broadcast-notification', input.operationId, title, [
        this.statement(`INSERT INTO research_notifications(id,recipient_id,board_id,event_version,type,payload,created_at)
          SELECT ? || id,id,'',1,'quotaReset',?,? FROM users`, prefix, payload, at),
        this.statement(`INSERT INTO research_notification_outbox(id,notification_id,recipient_id)
          SELECT ? || id,? || id,id FROM users`, prefix, prefix)
      ])
    return { ok: true, operationId: input.operationId, recipientCount: results[1].meta.changes }
  }
  async updateAiQuota(id,input) {
    idOf(id)
    if(!await this.quota.ready())throw new AdminError('AI 额度数据尚未初始化',503)
    if(typeof input.paused!=='boolean')throw new AdminError('额度状态无效')
    const version=integer(input.version,0,Number.MAX_SAFE_INTEGER-1)
    const settings=await this.quota.settings(id)
    if(!settings)throw new AdminError('账号不存在',404)
    const stale=()=>new AdminError('该用户的额度设置已更新，请重新打开后再调整',409)
    if(settings.version!==version)throw stale()
    const limits=await this.quota.limits()
    const short=input.fiveHourLimit===null?null:integer(input.fiveHourLimit,0,
      Math.floor(Math.max(limits.fiveHour,(settings.five_hour_limit_units??0)/AFP_UNITS)))
    const week=input.weekLimit===null?null:integer(input.weekLimit,0,
      Math.floor(Math.max(limits.week,(settings.weekly_limit_units??0)/AFP_UNITS)))
    const label=units=>units===null?'自动':String(units/AFP_UNITS)
    const target=`${settings.username} · 5 小时 ${label(settings.five_hour_limit_units)} → ${short??'自动'} · 周 ${label(settings.weekly_limit_units)} → ${week??'自动'} · ${input.paused?'暂停':'参与分配'}`
    try {
      await this.mutate(input,'update-ai-quota',id,target,[this.statement(`INSERT INTO ai_quota_user_settings
        (user_id,five_hour_limit_units,weekly_limit_units,paused,version) VALUES(?,?,?,?,?)
        ON CONFLICT(user_id) DO UPDATE SET five_hour_limit_units=excluded.five_hour_limit_units,
        weekly_limit_units=excluded.weekly_limit_units,paused=excluded.paused,version=excluded.version`,
        id,short===null?null:short*AFP_UNITS,week===null?null:week*AFP_UNITS,Number(input.paused),version+1)])
    }catch(error){
      if(String(error).includes('AI_QUOTA_SETTINGS_STALE'))throw stale()
      throw error
    }
    return {ok:true,operationId:input.operationId}
  }
  auditStatement(input,action,targetId,targetLabel,onlyAfterChange=false) {
    if(typeof input.operationId!=='string'||!/^[a-f0-9-]{36}$/.test(input.operationId))throw new AdminError('操作标识无效，请刷新重试')
    if(typeof input.reason!=='string'||input.reason.trim().length<2||input.reason.length>200)throw new AdminError('请填写 2–200 字的操作原因')
    const values = onlyAfterChange ? 'SELECT ?,?,?,?,?,?,? WHERE changes()>0' : 'VALUES(?,?,?,?,?,?,?)'
    return this.statement(`INSERT INTO admin_audit(id,actor,action,target_id,target_label,reason,created_at) ${values}`,input.operationId,this.actor,action,targetId,targetLabel,input.reason.trim(),now())
  }
  async mutate(input,action,targetId,targetLabel,statements) {
    const audit=this.auditStatement(input,action,targetId,targetLabel)
    if(await this.first('SELECT id FROM admin_audit WHERE id=?',input.operationId))throw new AdminError('该操作已完成，请刷新列表查看结果。敏感信息不会再次返回。',409)
    try { return await this.db.batch([audit,...statements]) }
    catch(error) { if(String(error).includes('admin_audit.id'))throw new AdminError('该操作已完成，请刷新查看',409);throw error }
  }
  async userAction(id,action,input) {
    const {user}=await this.user(id)
    const commands=[];let password
    if(action==='reset-password'){
      password=randomBytes(20).toString('base64url')
      commands.push(this.statement('UPDATE users SET password_hash=? WHERE id=?',passwordHash(password),id),this.statement('DELETE FROM sessions WHERE user_id=?',id))
    }else if(action==='revoke-sessions')commands.push(this.statement('DELETE FROM sessions WHERE user_id=?',id))
    else if(action==='status'){
      if(typeof input.disabled!=='boolean')throw new AdminError('账号状态无效')
      commands.push(this.statement('UPDATE users SET disabled=? WHERE id=?',Number(input.disabled),id))
      if(input.disabled)commands.push(this.statement('DELETE FROM sessions WHERE user_id=?',id))
      action=input.disabled?'disable-user':'enable-user'
    }else if(action==='clear-login-limit')commands.push(this.statement('DELETE FROM auth_limits WHERE key=?',`user:${hash(user.username.toLowerCase())}`))
    else throw new AdminError('未知管理操作',404)
    await this.mutate(input,action,id,user.username,commands)
    return {ok:true,...(password?{password}:{}),operationId:input.operationId}
  }
  async inviteOrganizationsReady() {
    // Do not issue a preassigned code until redemption is wired to registration.
    return !!(await this.first("SELECT name FROM sqlite_master WHERE type='trigger' AND name='assign_invite_organization'"))
  }
  async invites(params) {
    const status=params.get('status')||'all',q=(params.get('q')||'').trim(),page=pageOf(params)
    if(!['all','available','disabled','expired','exhausted'].includes(status)||q.length>128)throw new AdminError('无效筛选条件')
    // A fully redeemed code stays exhausted after its expiry date. Explicit suspension takes precedence.
    const statusCase=at=>`CASE WHEN i.disabled<>0 THEN 'disabled' WHEN i.uses>=i.max_uses THEN 'exhausted'
      WHEN i.expires_at<=${at} THEN 'expired' ELSE 'available' END`
    const source=`FROM invites i LEFT JOIN admin_invite_metadata m ON m.invite_hash=i.hash
      WHERE (?='' OR instr(lower(COALESCE(m.label,'')),lower(?))>0 OR instr(i.hash,?)>0)`
    const filter="(?='all' OR status=?)"
    const {total,asOf,nextExpiry}=await this.first(`SELECT unixepoch() AS asOf,
      COUNT(*) FILTER (WHERE ${filter}) AS total, MIN(expires_at) FILTER (WHERE status='available') AS nextExpiry
      FROM (SELECT i.expires_at,${statusCase('unixepoch()')} AS status ${source})`,status,status,q,q,q)
    const organization = await this.inviteOrganizationsReady()
      ? 'm.organization_id AS organizationId,(SELECT name FROM yigoutong_organizations WHERE id=m.organization_id) AS organizationName'
      : 'NULL AS organizationId,NULL AS organizationName'
    const invites=await this.rows(`SELECT * FROM (SELECT i.hash AS id,i.expires_at AS expiresAt,i.max_uses AS maxUses,${organization},
      i.uses,i.disabled,m.label,m.created_at AS createdAt,m.created_by AS createdBy,${statusCase('?')} AS status ${source})
      WHERE ${filter} ORDER BY COALESCE(createdAt,0) DESC,expiresAt DESC,id LIMIT 25 OFFSET ?`,asOf,q,q,q,status,status,(page-1)*25)
    return {invites,total,page,pageSize:25,asOf,nextExpiry}
  }
  async invite(id) {
    if(!/^[a-f0-9]{64}$/.test(id))throw new AdminError('邀请码标识无效')
    const invite=await this.first('SELECT hash AS id,disabled FROM invites WHERE hash=?',id)
    if(!invite)throw new AdminError('邀请码不存在',404)
    return {invite,users:await this.rows('SELECT id,username,created_at AS createdAt,disabled FROM users WHERE invite_hash=? ORDER BY created_at DESC',id)}
  }
  async createInvites(input) {
    const count=integer(input.count,1,20),maxUses=integer(input.maxUses,1,10000),days=integer(input.days,1,365)
    if(typeof input.label!=='string'||input.label.length>80)throw new AdminError('备注限 80 字')
    const label = input.label.trim()
    const registrationName = count === 1 && maxUses === 1 ? userDisplayName(input.label) : null
    let organization
    if (input.organizationId != null) {
      if (!await this.inviteOrganizationsReady()) throw new AdminError('组织预选尚未启用，请先应用账号数据库迁移或清除组织后生成', 503)
      organization = await this.organization(input.organizationId)
    }
    const expiresAt=now()+days*86400,invites=[],commands=[]
    for(let n=0;n<count;n++){
      const code=randomBytes(24).toString('hex'),id=hash(code)
      invites.push({id,code,expiresAt,maxUses,label,organizationId:organization?.id ?? null,organizationName:organization?.name ?? null})
      commands.push(
        registrationName
          ? this.statement('INSERT INTO invites(hash,expires_at,max_uses,registration_display_name) VALUES(?,?,?,?)',id,expiresAt,maxUses,registrationName)
          : this.statement('INSERT INTO invites(hash,expires_at,max_uses) VALUES(?,?,?)',id,expiresAt,maxUses),
        organization
          ? this.statement('INSERT INTO admin_invite_metadata(invite_hash,label,created_at,created_by,organization_id) VALUES(?,?,?,?,?)',id,label,now(),this.actor,organization.id)
          : this.statement('INSERT INTO admin_invite_metadata(invite_hash,label,created_at,created_by) VALUES(?,?,?,?)',id,label,now(),this.actor)
      )
    }
    const target = `${count} 个邀请码 · ${label || '未备注'}` + (organization ? ` · ${organization.name}` : '')
    try {
      await this.mutate(input,'create-invites',input.operationId,target,commands)
    } catch (error) {
      if (organization && /FOREIGN KEY constraint failed/i.test(String(error))) throw new AdminError('组织不存在或已删除', 404)
      throw error
    }
    return {invites,operationId:input.operationId}
  }
  async inviteStatus(id,input) {
    await this.invite(id)
    if(typeof input.disabled!=='boolean')throw new AdminError('邀请码状态无效')
    await this.mutate(input,input.disabled?'disable-invite':'enable-invite',id,`邀请码 ${id.slice(0,12)}`,[this.statement('UPDATE invites SET disabled=? WHERE hash=?',Number(input.disabled),id)])
    return {ok:true}
  }
  async usage(params) {
    const days=Number(params.get('days')||30);if(![7,30,90].includes(days))throw new AdminError('时间范围须为 7、30 或 90 天')
    const since=now()-days*86400
    const totals=await this.first(`SELECT COUNT(*) AS requests,COALESCE(SUM(status BETWEEN 200 AND 299),0) AS succeeded,COALESCE(SUM(status IS NOT NULL AND (status<200 OR status>=300)),0) AS failed,COALESCE(SUM(status IS NULL),0) AS pending,COUNT(DISTINCT user_id) AS users FROM usage_events WHERE started_at>=?`,since)
    const capabilities=await this.rows('SELECT capability,COUNT(*) AS requests,SUM(status BETWEEN 200 AND 299) AS succeeded,SUM(status IS NULL) AS pending FROM usage_events WHERE started_at>=? GROUP BY capability ORDER BY requests DESC',since)
    const daily=await this.rows("SELECT date(started_at,'unixepoch','+8 hours') AS day,COUNT(*) AS requests,SUM(status BETWEEN 200 AND 299) AS succeeded FROM usage_events WHERE started_at>=? GROUP BY day ORDER BY day",since)
    const users=await this.rows('SELECT u.id,u.username,COUNT(*) AS requests,SUM(e.status BETWEEN 200 AND 299) AS succeeded FROM usage_events e JOIN users u ON u.id=e.user_id WHERE e.started_at>=? GROUP BY u.id ORDER BY requests DESC LIMIT 20',since)
    return {days,totals,capabilities,daily,users}
  }
  async collaboration(params) {
    const page=pageOf(params)
    const totals=await this.first("SELECT (SELECT COUNT(*) FROM research_boards) AS boards,(SELECT COUNT(*) FROM board_members WHERE status='active') AS members,(SELECT COUNT(*) FROM board_invitations WHERE status='pending' AND expires_at>?) AS pending",Date.now())
    const boards=await this.rows("SELECT b.id,b.owner_id AS ownerId,u.username AS owner,b.created_at AS createdAt,(SELECT COUNT(*) FROM board_members m WHERE m.board_id=b.id AND m.status='active') AS members FROM research_boards b JOIN users u ON u.id=b.owner_id ORDER BY b.created_at DESC,b.id LIMIT 25 OFFSET ?",(page-1)*25)
    return {totals,boards,page,pageSize:25,total:totals.boards}
  }
  async feedback(params) {
    const page = pageOf(params), pageSize = 25
    const [rows, total] = await Promise.all([
      this.rows(`SELECT id, payload, created_at AS createdAt FROM research_notifications
        WHERE type='feedback' ORDER BY created_at DESC, cursor DESC LIMIT ? OFFSET ?`, pageSize, (page - 1) * pageSize),
      this.first("SELECT COUNT(*) AS n FROM research_notifications WHERE type='feedback'")
    ])
    return { records: rows.map(row => feedbackRecord(row, true)), total: total.n, page, pageSize }
  }
  async feedbackDetail(id) {
    const row = await this.first(`SELECT id, payload, created_at AS createdAt FROM research_notifications
      WHERE id=? AND type='feedback'`, id)
    if (!row) throw new AdminError('未找到这条问题反馈', 404)
    return feedbackRecord(row)
  }
  async feedbackImage(id, position) {
    if (!Number.isInteger(position) || position < 0 || position >= MAX_FEEDBACK_IMAGES)
      throw new AdminError('未找到这张反馈图片', 404)
    const row = await this.first(`SELECT i.image FROM research_feedback_images i
      JOIN research_notifications n ON n.id=i.notification_id WHERE n.id=? AND n.type='feedback' AND i.position=?`, id, position)
    if (!isFeedbackImage(row?.image)) throw new AdminError('未找到这张反馈图片', 404)
    return { image: row.image }
  }
  async feedbackLog(id) {
    const item = await this.feedbackDetail(id)
    if (!item.hasLog) throw new AdminError('未找到这条反馈的日志', 404)
    const row = await this.first('SELECT log FROM research_feedback_session_logs WHERE notification_id=?', id)
    if (!isFeedbackLog(row?.log)) throw new AdminError('未找到这条反馈的日志', 404)
    return { log: row.log }
  }
  async audit(params) {
    const page=pageOf(params)
    return {records:await this.rows('SELECT id,actor,action,target_id AS targetId,target_label AS targetLabel,reason,created_at AS createdAt FROM admin_audit ORDER BY created_at DESC,rowid DESC LIMIT 25 OFFSET ?',(page-1)*25),total:(await this.first('SELECT COUNT(*) AS n FROM admin_audit')).n,page,pageSize:25}
  }
}
