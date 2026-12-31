import React,{useEffect,useRef,useState} from 'react'
import {api,useResource,time,number} from './api'
import {Button,Header,Feedback,Pagination,Badge,Note,Modal,Icon} from './components'
import './invites.css'
const labels={available:'可使用',exhausted:'已用尽',expired:'已过期',disabled:'已停用'}
const tones={available:'normal',exhausted:'exhausted',expired:'expired',disabled:'muted'}

function RegistrationOrganization({invite}) {
  return invite.organizationId && invite.organizationName
    ? <span className="invite-org-name">{invite.organizationName}</span>
    : <span className="secondary">未指定</span>
}

function OrganizationPicker({selected, revision, onSelect, onClose}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState({q:'', page:1})
  const search = useRef(null)
  useEffect(() => { search.current?.focus() }, [])
  useEffect(() => {
    if (query === filter.q) return
    const timer = setTimeout(() => setFilter({q:query, page:1}), 200)
    return () => clearTimeout(timer)
  }, [query, filter.q])
  const {data, loading, error} = useResource('/api/organizations?' + new URLSearchParams(filter), revision)
  const pending = loading || query !== filter.q
  useEffect(() => {
    if (!pending && !error && data && !data.organizations.length && data.page > 1) {
      setFilter(current => ({...current, page:Math.max(1, Math.ceil(data.total / data.pageSize))}))
    }
  }, [data, pending, error])
  return <Modal title="选择组织" onClose={onClose}>
    <label className="search invite-org-search">
      <Icon name="search" size={16}/>
      <input type="search" ref={search} maxLength={128} aria-label="搜索组织名称或 ID"
        placeholder="搜索组织名称或 ID" value={query} onChange={event => setQuery(event.target.value)}/>
    </label>
    <div className="invite-org-results">
      <Feedback loading={pending} error={error} empty={data?.organizations.length === 0}/>
      {!pending && !error && data && <>
        <div className="invite-org-options" key={data.page}>
          {data.organizations.map(org => <button type="button" className="invite-org-option" key={org.id}
            aria-label={'选择 ' + org.name} aria-pressed={selected?.id === org.id} onClick={() => onSelect(org)}>
            <span>{org.name}<small className="mono">{org.id}</small></span>
            <span>{selected?.id === org.id ? <Icon name="check" size={16}/> : number(org.memberCount) + ' 人'}</span>
          </button>)}
        </div>
        {data.total > data.pageSize && <Pagination data={data} onChange={page => setFilter({...filter, page})}/>}
      </>}
    </div>
  </Modal>
}

export function Invites({revision,refresh,onAction,onSecret}){
  const [status,setStatus]=useState('all'),[q,setQ]=useState(''),[search,setSearch]=useState(''),[page,setPage]=useState(1),[create,setCreate]=useState(false),[detail,setDetail]=useState(null)
  useEffect(()=>{const timer=setTimeout(()=>{setSearch(q);setPage(1)},250);return()=>clearTimeout(timer)},[q])
  const [refreshId,setRefreshId]=useState(0)
  const resource=useResource('/api/invites?'+new URLSearchParams({status,q:search,page}),revision+':'+refreshId)
  useEffect(()=>{
    if(!resource.data||resource.loading||resource.error)return
    const {asOf,nextExpiry,total,pageSize}=resource.data
    const lastPage=Math.max(1,Math.ceil(total/pageSize))
    if(page>lastPage){setPage(lastPage);return}
    const reload=()=>{if(!document.hidden)setRefreshId(n=>n+1)}
    // Use database time so an incorrect desktop clock cannot change eligibility.
    const timer=nextExpiry && ['all','available','expired'].includes(status)
      ? setTimeout(reload,Math.min((nextExpiry-asOf)*1000,2147483647)) : null
    document.addEventListener('visibilitychange',reload)
    return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',reload)}
  },[resource.data,resource.loading,resource.error,page,status])
  return <><Header title="邀请码" description="为新用户开放注册，管理邀请码的有效期与可用次数。"><Button icon="plus" className="primary" onClick={()=>setCreate(true)}>生成邀请码</Button></Header>
    <section className="panel"><div className="panel-toolbar"><h2>注册邀请码 <span>{resource.data?.total??'—'}</span></h2><div className="filters"><label className="search"><Icon name="search" size={16}/><input aria-label="搜索邀请码" value={q} onChange={e=>setQ(e.target.value)} placeholder="搜索备注或邀请码标识"/></label><select aria-label="邀请码状态筛选" value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="all">全部状态</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div></div><Feedback {...resource} empty={resource.data?.invites.length===0}/>
    {resource.data?.invites.length>0&&<div className="table-scroll"><table><thead><tr><th>备注 / 邀请码标识</th><th>注册后加入</th><th>状态</th><th>已用 / 总次数</th><th>有效期至</th><th>创建时间</th><th>操作</th></tr></thead><tbody>{resource.data.invites.map(i=><tr key={i.id}><td><div className="cell-stack"><strong>{i.label||'未备注邀请码'}</strong><small className="mono">{i.id.slice(0,16)}…</small></div></td><td className="invite-org-cell"><RegistrationOrganization invite={i}/></td><td><Badge tone={tones[i.status]}>{labels[i.status]}</Badge></td><td className="tabular">{number(i.uses)} <span className="secondary">/ {number(i.maxUses)}</span></td><td>{time(i.expiresAt)}</td><td className="secondary">{i.createdAt?time(i.createdAt,true):'历史邀请码'}</td><td><div className="row-actions"><Button className="text-button" disabled={resource.loading} onClick={()=>setDetail(i)}>使用记录</Button><Button className="text-button" disabled={resource.loading||!!resource.error} onClick={()=>onAction({title:i.disabled?'恢复邀请码':'停用邀请码',target:i.label||i.id.slice(0,16),description:i.disabled?'恢复后仍受原有效期与使用次数限制；已耗尽或过期的邀请码不会变为可用。':'停用后，此邀请码不能再用于注册。已注册用户不受影响。',path:`/api/invites/${i.id}/status`,body:{disabled:!i.disabled},danger:!i.disabled})}>{i.disabled?'恢复':'停用'}</Button></div></td></tr>)}</tbody></table></div>}{resource.data&&<Pagination data={resource.data} onChange={setPage}/>}</section>
    <Note>优先显示「已停用」。未停用的邀请码中，次数用完显示「已用尽」，到期仍有剩余次数显示「已过期」。</Note>
    <Note>邀请码明文只在生成成功时展示一次。列表中的标识用于追踪，不能用于注册；历史邀请码无法恢复明文。</Note>
    {create && <CreateInvites revision={revision} onClose={() => {setCreate(false);refresh()}} onCreated={({invites}) => {
      setCreate(false)
      refresh()
      onSecret({
        title:'邀请码已生成',
        description:<>将邀请码交付给受邀用户，注册时会自动核销使用次数。
          <span className="invite-org-summary">注册后加入的组织 · <RegistrationOrganization invite={invites[0]}/></span>
        </>,
        values:invites.map((i,n) => ({label:`邀请码 ${n+1} · ${i.maxUses} 次 · ${time(i.expiresAt)} 到期`,value:i.code}))
      })
    }}/>}
    {detail&&<InviteDetail invite={detail} onClose={()=>setDetail(null)} revision={revision}/>}
  </>
}

function CreateInvites({revision,onClose,onCreated}) {
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [operationId] = useState(() => crypto.randomUUID())
  const [completed,setCompleted] = useState(false)
  const [organization,setOrganization] = useState(null)
  const [choosing,setChoosing] = useState(false)
  const lock = useRef(false)
  function choose(org) {
    setOrganization(org)
    setChoosing(false)
    setError('')
  }
  async function submit(event) {
    event.preventDefault()
    if (lock.current || completed || choosing) return
    lock.current = true
    setBusy(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      onCreated(await api('/api/invites', {
        operationId, label:form.get('label'), count:Number(form.get('count')), maxUses:Number(form.get('uses')),
        days:Number(form.get('days')), reason:form.get('reason'), ...(organization && {organizationId:organization.id})
      }))
    } catch (e) {
      setError(e.status === 409 ? '本次邀请码已创建。如未保存明文，请在使用记录中核对后停用并重新生成。' : e.message)
      setCompleted(e.status === 409)
      setBusy(false)
    } finally {
      lock.current = false
    }
  }
  return <>
    <Modal title="生成邀请码" busy={busy} onClose={onClose}>
      <form onSubmit={submit}>
        <fieldset disabled={busy || completed} className="form-fieldset">
          <p className="dialog-description">单独生成一个仅可用一次的邀请码时，备注会自动成为注册账号的显示名称，最多 60 字。</p>
          <label className="field">备注<input name="label" maxLength={80} autoFocus placeholder="例如：张小明"/></label>
          <div className="form-grid invite-limits">
            <label className="field">生成数量<input name="count" type="number" min="1" max="20" defaultValue="1" required/></label>
            <label className="field">每码可用次数<input name="uses" type="number" min="1" max="10000" defaultValue="1" required/></label>
            <label className="field">有效天数<input name="days" type="number" min="1" max="365" defaultValue="7" required/></label>
          </div>
          <div className="field invite-org-field" role="group" aria-label="注册后加入的组织（可选）">
            <span>注册后加入的组织（可选）</span>
            <div className="invite-org-selection">
              <Button className="invite-org-trigger" icon="organization" aria-haspopup="dialog"
                aria-label={organization ? '更换组织' : '选择组织'} aria-describedby="invite-org-choice"
                onClick={() => setChoosing(true)}>
                <span id="invite-org-choice">{organization?.name || '未指定'}</span>
                <span>{organization ? '更换组织' : '选择组织'}</span><Icon name="chevron" size={14}/>
              </Button>
              {organization && <Button className="text-button" aria-label="清除组织" onClick={() => choose(null)}>清除</Button>}
            </div>
            <small>用本批邀请码注册的所有用户都会自动加入所选组织。</small>
          </div>
          <label className="field">操作原因<textarea name="reason" minLength={2} maxLength={200} required placeholder="例如：开通新同事试用"/></label>
        </fieldset>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-footer">
          <Button disabled={busy} onClick={onClose}>{completed ? '关闭并查看记录' : '取消'}</Button>
          <Button type="submit" className="primary" loading={busy} disabled={completed}>{busy ? '正在生成…' : error ? '重试生成' : '生成邀请码'}</Button>
        </div>
      </form>
    </Modal>
    {choosing && <OrganizationPicker selected={organization} revision={revision} onSelect={choose} onClose={() => setChoosing(false)}/>}
  </>
}

function InviteDetail({invite,onClose,revision}) {
  const resource = useResource('/api/invites/'+invite.id,revision)
  const current = resource.data?.invite
  return <Modal title="邀请码使用记录" onClose={onClose}>
    <p className="dialog-description">{invite.label || '未备注邀请码'} · {invite.id.slice(0,16)}…
      <span className="invite-org-summary">注册后加入的组织 · <RegistrationOrganization
        invite={current && 'organizationId' in current ? current : invite}/></span>
    </p>
    <Feedback {...resource} empty={resource.data?.users.length===0}/>
    {resource.data?.users.map(u=><div className="detail-row" key={u.id}><div className="cell-stack"><strong>{u.username}</strong><small>{time(u.createdAt)} 注册</small></div><Badge disabled={u.disabled}/></div>)}
    <div className="dialog-footer"><Button onClick={onClose}>关闭</Button></div>
  </Modal>
}
