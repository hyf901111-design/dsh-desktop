import React,{useEffect,useId,useRef,useState} from 'react'
import {api,useResource,number,time,download,csv,capability} from './api'
import {Icon,Button,Header,Stats,Feedback,Note,Pagination,Badge,Modal} from './components'
import {formatAfp,UserAiQuota} from './AiQuota'

const columns = [
  ['username', '用户', 'asc'],
  ['displayName', '显示名称'],
  ['clientVersion', '客户端版本', 'desc'],
  ['status', '账号状态', 'asc'],
  ['fiveHour', '5 小时剩余', 'desc'],
  ['week', '本周剩余', 'desc'],
  ['lastUsedAt', '最近 AI 使用', 'desc'],
  ['lastLoginAt', '最近登录', 'desc'],
  ['sessionCount', '有效会话', 'desc'],
  ['requestCount', '近 30 天调用', 'desc'],
  ['createdAt', '注册时间', 'desc']
]

function QuotaCell({quota, label}) {
  if (!quota) {
    return <td className="user-quota-cell"><span className="secondary" aria-label="额度暂不可用">—</span></td>
  }

  const ratio = quota.limit > 0 ? Math.min(1, quota.remaining / quota.limit) : 0
  const rounded = Math.round(ratio * 100)
  const percent = ratio > 0 && ratio < 1 ? Math.max(1, Math.min(99, rounded)) : rounded

  return <td className="user-quota-cell">
    <div className="user-quota-balance">
      <div className="user-quota-ring" role="meter" aria-label={label}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
        data-low={ratio > 0 && ratio < 0.1} data-empty={ratio === 0}
        style={{'--quota-progress': `${percent}%`}}>
        <span aria-hidden="true">{percent}%</span>
      </div>
      <div className="cell-stack">
        <span className="user-quota-value">{formatAfp(quota.remaining)} <small>AFP</small></span>
        <small>额度 {formatAfp(quota.limit)}</small>
      </div>
    </div>
  </td>
}

function UserTable({users,sort,onSort,loading,onSelect}) {
  const activeSince = Date.now()/1000 - 30*86400
  return <div className="table-scroll user-table-scroll" role="region" aria-label="用户列表" aria-busy={loading||undefined} tabIndex={0}>
    <table className="users-table">
      <thead><tr>
        {columns.map(([field,label,initialDirection])=>{
          if (!initialDirection) return <th key={field} scope="col">{label}</th>
          const active=sort.field===field
          const ascending=sort.direction==='asc'
          return <th key={field} scope="col" aria-sort={active?(ascending?'ascending':'descending'):undefined}>
            <button type="button" className="user-sort-button" onClick={()=>onSort(field,initialDirection)}>
              <span>{label}{field==='lastLoginAt'&&<span className="subtle"> / 推算</span>}</span>
              <span className="user-sort-direction" aria-hidden="true">{active?(ascending?'↑':'↓'):'↕'}</span>
            </button>
          </th>
        })}
        <th scope="col">操作</th>
      </tr></thead>
      <tbody>{users.map(user=><tr key={user.id}>
        <td><div className="identity">
          <span className="avatar">{user.username.slice(0,1).toUpperCase()}</span>
          <div><strong>{user.username}</strong><small>{user.publicId||user.id.slice(0,12)}</small></div>
        </div></td>
        <td><span className="user-display-name" title={user.displayName ?? undefined}>
          {user.displayName || <span className="secondary">未设置</span>}
        </span></td>
        <td className="tabular">{user.clientVersion || <span className="secondary">未上报</span>}</td>
        <td><div className="cell-stack">
          <Badge disabled={user.disabled}/>
          {!user.disabled&&user.aiQuota?.paused&&<small>AI 额度已暂停</small>}
        </div></td>
        <QuotaCell quota={user.aiQuota?.fiveHour} label="5 小时剩余额度"/>
        <QuotaCell quota={user.aiQuota?.week} label="本周剩余额度"/>
        <td><div className="cell-stack">
          {user.aiQuota?.lastUsedAt ? time(user.aiQuota.lastUsedAt) :
            <span className="secondary">{user.aiQuota ? '未使用' : '—'}</span>}
          {user.aiQuota?.lastUsedAt >= activeSince && <Badge>活跃用户</Badge>}
        </div></td>
        <td><div className="cell-stack">{time(user.lastLoginAt)}
          {user.lastSeenAt>Date.now()/1000-900&&!user.disabled
            ? <small className="green"><i className="dot"/>近期云端活跃</small>
            : <small>{user.lastSeenAt?'云端活动 '+time(user.lastSeenAt):'无云端活动记录'}</small>}
        </div></td>
        <td>{number(user.sessionCount)}</td>
        <td className="tabular">{number(user.requestCount)}</td>
        <td className="secondary">{time(user.createdAt,true)}</td>
        <td><Button className="text-button" disabled={loading} onClick={()=>onSelect(user.id)}>查看详情<Icon name="chevron" size={13}/></Button></td>
      </tr>)}</tbody>
    </table>
  </div>
}

function UserDisplayName({user, loading, onRefresh}) {
  const [editing, setEditing] = useState(false)
  return <div className="user-display-name-control">
    {user.displayName ? <bdi>{user.displayName}</bdi> : <span className="secondary">未设置，客户端使用用户名</span>}
    <Button disabled={loading} onClick={() => setEditing(true)}>编辑显示名称</Button>
    {editing && <UserDisplayNameEditor user={user} onClose={() => setEditing(false)}
      onSaved={() => { setEditing(false); onRefresh() }}/>}
  </div>
}

function UserDisplayNameEditor({user, onClose, onSaved}) {
  const [name, setName] = useState(user.displayName ?? '')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [operationId] = useState(() => crypto.randomUUID())
  const request = useRef(null)
  const descriptionId = useId()
  useEffect(() => () => request.current?.abort(), [])

  const trimmed = name.trim()
  const length = [...trimmed].length
  const canSave = !busy && trimmed !== (user.displayName ?? '') && length <= 60 && reason.trim().length >= 2

  async function save(event) {
    event.preventDefault()
    if (!canSave || request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    try {
      await api(`/api/users/${user.id}/display-name`, {displayName: name, operationId, reason}, controller.signal)
      if (!controller.signal.aborted) onSaved()
    } catch (error) {
      if (controller.signal.aborted) return
      if (error.status === 409) onSaved()
      else setError(error.message)
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <Modal title="编辑客户端显示名称" busy={busy} onClose={onClose}>
    <form onSubmit={save}>
      <p className="dialog-description">用户名 <strong>{user.username}</strong></p>
      <label className="field">客户端显示名称
        <input autoFocus value={name} onChange={event => setName(event.target.value)} disabled={busy}
          aria-describedby={descriptionId} aria-invalid={length > 60 || undefined}/>
        <small id={descriptionId} className={length > 60 ? 'error' : 'secondary'}>最多 60 个字符。留空时客户端显示用户名。</small>
      </label>
      <label className="field">操作原因
        <textarea required minLength={2} maxLength={200} value={reason} disabled={busy}
          onChange={event => setReason(event.target.value)}/>
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-footer">
        <Button disabled={busy} onClick={onClose}>取消</Button>
        <Button type="submit" className="primary" disabled={!canSave} loading={busy}>{busy ? '正在保存…' : '保存显示名称'}</Button>
      </div>
    </form>
  </Modal>
}

export function Users({revision,refresh,onAction}){
  const [q,setQ]=useState(''),[search,setSearch]=useState(''),[status,setStatus]=useState('all'),[page,setPage]=useState(1),[selected,setSelected]=useState(null),[exporting,setExporting]=useState(false),[downloaded,setDownloaded]=useState(false),[error,setError]=useState('')
  const [sort,setSort]=useState({field:'createdAt',direction:'desc'})
  const exportController=useRef(null),mounted=useRef(true)
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;exportController.current?.abort()}},[])
  useEffect(()=>{
    if (q === search) return
    const timer = setTimeout(()=>{setSearch(q);setPage(1)},250)
    return ()=>clearTimeout(timer)
  },[q,search])
  const query=currentPage=>new URLSearchParams({q:search,status,page:currentPage,sort:sort.field,direction:sort.direction})
  const resource=useResource('/api/users?'+query(page),revision),overview=useResource('/api/overview',revision)
  function changeSort(field,initialDirection){
    setSort(previous=>({field,direction:previous.field===field?(previous.direction==='asc'?'desc':'asc'):initialDirection}))
    setPage(1)
  }
  async function exportUsers(){if(exporting)return;const controller=new AbortController();exportController.current=controller;setExporting(true);setDownloaded(false);setError('');try{const rows=[];for(let n=1;n<=200;n++){const result=await api('/api/users?'+query(n),undefined,controller.signal);rows.push(...result.users);if(rows.length>=result.total)break;if(n===200)throw Error('筛选结果超过5000条，请缩小范围再导出')}if(controller.signal.aborted||!mounted.current)return;download('EWork-用户-'+time(Date.now(),true)+'.csv',csv([['用户名','用户ID','协作ID','状态','注册时间','最近登录（按30天会话推算）','最近云端活动','有效会话','近30天调用'],...rows.map(u=>[u.username,u.id,u.publicId,u.disabled?'停用':'正常',time(u.createdAt),time(u.lastLoginAt),time(u.lastSeenAt),u.sessionCount,u.requestCount])]),'text/csv;charset=utf-8');setDownloaded(true)}catch(e){if(mounted.current&&!controller.signal.aborted)setError(e.message)}finally{if(mounted.current)setExporting(false)}}
  const o=overview.data
  return <><Header title="用户管理" description="管理客户端账号、登录会话与云端服务使用情况。"><Button icon={downloaded?"check":"download"} loading={exporting} onClick={exportUsers} disabled={!resource.data||resource.loading}>{exporting?'正在导出…':downloaded?'已开始下载':'导出用户'}</Button></Header>
    {o?<Stats items={[["注册用户",o.totalUsers,'全部客户端注册账号','users'],['有效登录会话',o.validSessions,'未过期且账号状态正常','key'],['近 30 天活跃',o.activeUsers,'有云端服务请求的用户','cloud'],['已停用账号',o.disabledUsers,'无法登录或访问云端能力','shield']]}/>:<Feedback {...overview}/>}
    <section className="panel"><div className="panel-toolbar"><h2>全部用户 <span>{resource.data?.total??'—'}</span></h2><div className="filters"><label className="search"><Icon name="search" size={16}/><input aria-label="搜索用户" value={q} onChange={e=>setQ(e.target.value)} placeholder="搜索用户名、显示名称或 ID"/></label><select aria-label="账号状态筛选" value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="all">全部状态</option><option value="enabled">正常账号</option><option value="disabled">已停用</option><option value="sessions">有有效会话</option><option value="active">15 分钟内活跃</option></select></div></div>
      <UserTable users={resource.data?.users??[]} sort={sort} onSort={changeSort} loading={resource.loading} onSelect={setSelected}/>
      <Feedback {...resource} empty={resource.data?.users.length===0}/>{error&&<p className="error inline-error">{error}</p>}
      {resource.data&&<Pagination data={resource.data} onChange={setPage}/>}</section>
    <Note>客户端版本取自账号最近一次上报。活跃用户指近 30 天有 AI 额度扣减记录。近期云端活跃指 15 分钟内有云端请求。登录时间按会话的 30 天有效期推算。</Note>
    {selected&&<UserDetail id={selected} revision={revision} onRefresh={refresh} onClose={()=>setSelected(null)} onAction={onAction}/>}
  </>
}
function UserDetail({id,revision,onRefresh,onClose,onAction}){
  const resource=useResource('/api/users/'+id,revision),data=resource.data,u=data?.user
  function act(kind){const definitions={
    'reset-password':{title:'重置密码',description:'生成新的随机密码，并立即撤销该用户的全部登录会话。请先核实用户身份，再将新密码安全交付本人。',icon:'key'},
    'revoke-sessions':{title:'强制退出',description:'撤销此账号全部设备的登录会话，用户需要重新登录。',icon:'logout'},
    'status':{title:u.disabled?'恢复账号':'停用账号',description:u.disabled?'恢复后用户可使用当前密码重新登录。':'停用账号并撤销全部登录会话；本地内容和研究资料保留。',danger:!u.disabled},
    'clear-login-limit':{title:'解除登录限制',description:'仅清除此用户名的错误登录次数限制。IP 维度限制仍会按原规则自动过期。'}
  };onAction({...definitions[kind],target:u.username,path:`/api/users/${id}/${kind}`,body:kind==='status'?{disabled:!u.disabled}:{},secret:kind==='reset-password'?'password':undefined})}
  return <Modal title="用户详情" drawer onClose={onClose}><Feedback {...resource}/>{u&&<><div className="profile"><span className="avatar large">{u.username[0].toUpperCase()}</span><div><h3>{u.username}</h3><Badge disabled={u.disabled}/></div></div><dl className="details"><dt>客户端显示名称</dt><dd><UserDisplayName user={u} loading={resource.loading||!!resource.error} onRefresh={onRefresh}/></dd><dt>用户 ID</dt><dd className="mono">{u.id}</dd><dt>协作公开 ID</dt><dd className="mono">{u.publicId||'未分配'}</dd><dt>注册时间</dt><dd>{time(u.createdAt)}</dd><dt>最近登录（推算）</dt><dd>{time(u.lastLoginAt)}</dd><dt>最近云端活动</dt><dd>{time(u.lastSeenAt)}</dd><dt>有效登录会话</dt><dd>{number(u.sessionCount)} 个</dd><dt>注册邀请码标识</dt><dd className="mono">{u.inviteLabel}…</dd></dl><UserAiQuota user={u} quota={data.aiQuota} error={data.aiQuotaError} loading={resource.loading||!!resource.error} onRefresh={onRefresh}/><section className="detail-section"><h3>账号操作</h3><div className="action-grid"><Button icon="key" disabled={resource.loading||!!resource.error} onClick={()=>act('reset-password')}>重置密码</Button><Button icon="logout" disabled={resource.loading||!!resource.error} onClick={()=>act('revoke-sessions')}>强制退出</Button><Button icon="shield" disabled={resource.loading||!!resource.error} onClick={()=>act('clear-login-limit')}>解除登录限制</Button><Button className={u.disabled?'':'danger-text'} disabled={resource.loading||!!resource.error} onClick={()=>act('status')}>{u.disabled?'恢复账号':'停用账号'}</Button></div></section><section className="detail-section"><h3>最近 30 天云端用量</h3>{data.usage.length?data.usage.map(v=><div className="detail-row" key={v.capability}><span>{capability(v.capability)}</span><span>{number(v.requests)} 次 <small> / 成功 {number(v.succeeded)}</small></span></div>):<p className="secondary">暂无调用记录</p>}</section><section className="detail-section"><h3>有效会话</h3>{data.sessions.length?data.sessions.map((s,i)=><div className="detail-row" key={i}><span>会话 {i+1}</span><span className="secondary">{time(s.expiresAt)} 到期</span></div>):<p className="secondary">暂无有效登录会话</p>}</section><section className="detail-section"><h3>协作关系 <span className="secondary">{data.boards.length}</span></h3>{data.boards.length?data.boards.map(b=><div className="detail-row" key={b.id}><code>{b.id.slice(0,14)}…</code><span>{({owner:'所有者',editor:'编辑者',viewer:'查看者'})[b.role]} · {b.status==='active'?'有效':'已退出'}</span></div>):<p className="secondary">暂无协作研究板</p>}</section><Note>此处不读取用户的本地对话、文件或研究正文。登录时间依据会话到期时间推算，历史缺失记录无法恢复。</Note></>}</Modal>
}
