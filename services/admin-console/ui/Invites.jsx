import React,{useEffect,useRef,useState} from 'react'
import {api,useResource,time,number} from './api'
import {Button,Header,Feedback,Pagination,Badge,Note,Modal,Icon} from './components'
const labels={available:'可使用',exhausted:'已用尽',expired:'已过期',disabled:'已停用'}
const tones={available:'normal',exhausted:'exhausted',expired:'expired',disabled:'muted'}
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
    {resource.data?.invites.length>0&&<div className="table-scroll"><table><thead><tr><th>备注 / 邀请码标识</th><th>状态</th><th>已用 / 总次数</th><th>有效期至</th><th>创建时间</th><th>操作</th></tr></thead><tbody>{resource.data.invites.map(i=><tr key={i.id}><td><div className="cell-stack"><strong>{i.label||'未备注邀请码'}</strong><small className="mono">{i.id.slice(0,16)}…</small></div></td><td><Badge tone={tones[i.status]}>{labels[i.status]}</Badge></td><td className="tabular">{number(i.uses)} <span className="secondary">/ {number(i.maxUses)}</span></td><td>{time(i.expiresAt)}</td><td className="secondary">{i.createdAt?time(i.createdAt,true):'历史邀请码'}</td><td><div className="row-actions"><Button className="text-button" disabled={resource.loading} onClick={()=>setDetail(i)}>使用记录</Button><Button className="text-button" disabled={resource.loading||!!resource.error} onClick={()=>onAction({title:i.disabled?'恢复邀请码':'停用邀请码',target:i.label||i.id.slice(0,16),description:i.disabled?'恢复后仍受原有效期与使用次数限制；已耗尽或过期的邀请码不会变为可用。':'停用后，此邀请码不能再用于注册。已注册用户不受影响。',path:`/api/invites/${i.id}/status`,body:{disabled:!i.disabled},danger:!i.disabled})}>{i.disabled?'恢复':'停用'}</Button></div></td></tr>)}</tbody></table></div>}{resource.data&&<Pagination data={resource.data} onChange={setPage}/>}</section>
    <Note>优先显示「已停用」。未停用的邀请码中，次数用完显示「已用尽」，到期仍有剩余次数显示「已过期」。</Note>
    <Note>邀请码明文只在生成成功时展示一次。列表中的标识用于追踪，不能用于注册；历史邀请码无法恢复明文。</Note>
    {create&&<CreateInvites onClose={()=>{setCreate(false);refresh()}} onCreated={result=>{setCreate(false);refresh();onSecret({title:'邀请码已生成',description:'将邀请码交付给受邀用户，注册时会自动核销使用次数。',values:result.invites.map((i,n)=>({label:`邀请码 ${n+1} · ${i.maxUses} 次 · ${time(i.expiresAt)} 到期`,value:i.code}))})}}/>}
    {detail&&<InviteDetail invite={detail} onClose={()=>setDetail(null)} revision={revision}/>}
  </>
}
function CreateInvites({onClose,onCreated}){
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[operationId]=useState(()=>crypto.randomUUID()),[completed,setCompleted]=useState(false);const lock=useRef(false)
  async function submit(e){e.preventDefault();if(lock.current||completed)return;lock.current=true;setBusy(true);setError('');const form=new FormData(e.currentTarget);try{onCreated(await api('/api/invites',{operationId,label:form.get('label'),count:Number(form.get('count')),maxUses:Number(form.get('uses')),days:Number(form.get('days')),reason:form.get('reason')}))}catch(e){setError(e.status===409?'本次邀请码已创建；如未保存明文，请在使用记录中核对后停用并重新生成。':e.message);setCompleted(e.status===409);setBusy(false)}finally{lock.current=false}}
  return <Modal title="生成邀请码" busy={busy} onClose={onClose}><form onSubmit={submit}><fieldset disabled={busy||completed} className="form-fieldset"><p className="dialog-description">单独生成一个仅可用一次的邀请码时，备注会自动成为注册账号的显示名称，最多 60 字。</p><label className="field">备注<input name="label" maxLength={80} autoFocus placeholder="例如：张小明"/></label><div className="form-grid"><label className="field">生成数量<input name="count" type="number" min="1" max="20" defaultValue="1" required/></label><label className="field">每码可用次数<input name="uses" type="number" min="1" max="10000" defaultValue="1" required/></label></div><label className="field">有效天数<input name="days" type="number" min="1" max="365" defaultValue="7" required/></label><label className="field">操作原因<textarea name="reason" minLength={2} maxLength={200} required placeholder="例如：开通新同事试用"/></label></fieldset>{error&&<p role="alert" className="error">{error}</p>}<div className="dialog-footer"><Button type="button" disabled={busy} onClick={onClose}>{completed?'关闭并查看记录':'取消'}</Button><Button type="submit" className="primary" loading={busy} disabled={completed}>{busy?'正在生成…':error?'重试生成':'生成邀请码'}</Button></div></form></Modal>
}
function InviteDetail({invite,onClose,revision}){
  const [refreshId,setRefreshId]=useState(0)
  const resource=useResource('/api/invites/'+invite.id,revision)
  return <Modal title="邀请码使用记录" onClose={onClose}><p className="dialog-description">{invite.label||'未备注邀请码'} · {invite.id.slice(0,16)}…</p><Feedback {...resource} empty={resource.data?.users.length===0}/>{resource.data?.users.map(u=><div className="detail-row" key={u.id}><div className="cell-stack"><strong>{u.username}</strong><small>{time(u.createdAt)} 注册</small></div><Badge disabled={u.disabled}/></div>)}<div className="dialog-footer"><Button onClick={onClose}>关闭</Button></div></Modal>
}
