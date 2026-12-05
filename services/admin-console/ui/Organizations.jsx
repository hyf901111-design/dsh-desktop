import React, {useEffect, useRef, useState} from 'react'
import {api, number, time, useResource} from './api'
import {Badge, Button, Confirm, Feedback, Header, Icon, Modal, Pagination} from './components'

const base = '/api/organizations'

function useOrganizationSearch() {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState({q: '', page: 1})
  useEffect(() => {
    const timer = setTimeout(() => setFilter(current => current.q === query ? current : {q: query, page: 1}), 200)
    return () => clearTimeout(timer)
  }, [query])
  const setPage = page => setFilter(current => ({...current, page}))
  return {query, setQuery, setPage, params: new URLSearchParams(filter)}
}

function SearchField({search, label, autoFocus}) {
  return <label className="search organization-search">
    <Icon name="search" size={16}/>
    <input type="search" value={search.query} onChange={event => search.setQuery(event.target.value)}
      aria-label={label} placeholder={label} autoFocus={autoFocus} maxLength={128}/>
  </label>
}

function OrganizationForm({title, submitLabel, enabled, onClose, onSubmit, children}) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const [operationId] = useState(() => crypto.randomUUID())

  async function submit(event) {
    event.preventDefault()
    if (lock.current || !enabled || reason.trim().length < 2) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await onSubmit({operationId, reason})
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
      lock.current = false
    }
  }

  return <Modal title={title} busy={busy} onClose={onClose}>
    <form onSubmit={submit}>
      <fieldset className="form-fieldset" disabled={busy}>
        {children}
        <label className="field">操作原因
          <textarea required minLength={2} maxLength={200} value={reason}
            onChange={event => setReason(event.target.value)}/>
        </label>
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-footer">
        <Button disabled={busy} onClick={onClose}>取消</Button>
        <Button type="submit" className="primary" loading={busy} disabled={!enabled || reason.trim().length < 2}>
          {busy ? '正在保存…' : submitLabel}
        </Button>
      </div>
    </form>
  </Modal>
}

function OrganizationNameForm({organization, onClose, save}) {
  const [name, setName] = useState(organization?.name ?? '')
  const title = organization ? '编辑组织名称' : '创建组织'
  const path = organization ? `${base}/${organization.id}/rename` : base
  async function submit(input) {
    await save(path, {...input, name, updatedAt: organization?.updatedAt}, organization ? '组织名称已更新' : '组织已创建')
  }
  return <OrganizationForm title={title} submitLabel={organization ? '保存名称' : '创建组织'}
    enabled={!!name.trim() && name.trim() !== organization?.name} onClose={onClose} onSubmit={submit}>
    <label className="field">组织名称
      <input autoFocus required maxLength={80} value={name} onChange={event => setName(event.target.value)}/>
    </label>
  </OrganizationForm>
}

function AddMemberForm({organization, revision, onClose, save}) {
  const search = useOrganizationSearch()
  const params = new URLSearchParams(search.params)
  params.set('organizationId', organization.id)
  const resource = useResource(`${base}/available-users?${params}`, revision)
  const [chosen, setChosen] = useState(() => new Set())
  function toggle(userId) {
    setChosen(previous => {
      const next = new Set(previous)
      if (next.has(userId)) next.delete(userId)
      else next.add(userId)
      return next
    })
  }
  async function submit(input) {
    await save(`${base}/${organization.id}/add-member`, {...input, userIds: [...chosen]}, `已添加 ${chosen.size} 位成员`)
  }
  return <OrganizationForm title="添加成员" submitLabel="添加成员" enabled={chosen.size > 0}
    onClose={onClose} onSubmit={submit}>
    <p className="dialog-description">选择要加入「{organization.name}」的账号。</p>
    <SearchField search={search} label="搜索可添加的用户" autoFocus/>
    <div className="organization-candidates">
      <Feedback {...resource} empty={resource.data?.users.length === 0}/>
      {resource.data?.users.map(user => <label key={user.id} className="organization-candidate">
        <input type="checkbox" name="organization-user" checked={chosen.has(user.id)} onChange={() => toggle(user.id)}/>
        <span>{user.displayName || user.username}
          <small className="mono">{user.displayName ? `${user.username} · ` : ''}{user.publicId || user.id}</small>
        </span>
      </label>)}
      {resource.data && <Pagination data={resource.data} onChange={search.setPage}/>}
    </div>
    <p className="organization-picked" aria-live="polite">已选 <strong>{chosen.size}</strong> 人</p>
  </OrganizationForm>
}

function MemberDirectory({id, name, revision, onClose, onDialog}) {
  const search = useOrganizationSearch()
  const resource = useResource(`${base}/${id}/members?${search.params}`, revision)
  const organization = resource.data?.organization
  useEffect(() => {
    if (!resource.loading && resource.data && !resource.data.members.length && resource.data.page > 1) {
      search.setPage(Math.max(1, Math.ceil(resource.data.total / resource.data.pageSize)))
    }
  }, [resource])

  return <Modal title={organization?.name ?? name} onClose={onClose} drawer>
    <section className="organization-members">
      <div className="organization-toolbar">
        <h3>组织成员 {resource.data && <span className="secondary">{number(resource.data.total)}</span>}</h3>
        <Button icon="plus" className="primary" disabled={!organization} onClick={() => onDialog({kind:'add', organization})}>添加成员</Button>
      </div>
      <SearchField search={search} label="搜索成员用户名或 ID"/>
      <Feedback {...resource} empty={resource.data?.members.length === 0}/>
      {!!resource.data?.members.length && <div className="table-scroll"><table>
        <thead><tr><th scope="col">账号</th><th scope="col">状态</th><th scope="col">加入日期</th><th scope="col">操作</th></tr></thead>
        <tbody>{resource.data.members.map(member => <tr key={member.id}>
          <td><strong>{member.displayName || member.username}</strong>{member.displayName && <small className="secondary"> · {member.username}</small>}</td>
          <td><Badge disabled={!!member.disabled}/></td>
          <td>{time(member.createdAt, true)}</td>
          <td><Button className="text-button danger-text" aria-label={`移除成员 ${member.username}`}
            onClick={() => onDialog({kind:'remove', organization, member})}>移除</Button></td>
        </tr>)}</tbody>
      </table></div>}
      {resource.data && <Pagination data={resource.data} onChange={search.setPage}/>}
    </section>
  </Modal>
}

function DeleteConfirmation({dialog, save, onClose}) {
  const {organization, member} = dialog
  if (member) {
    const path = `${base}/${organization.id}/remove-member`
    return <Confirm action={{title:'移除成员', target:`${member.username} · ${organization.name}`, danger:true,
      description:'移除后，成员将失去该组织的联系人及沟通权限。'}} onClose={onClose}
      onConfirm={(reason,operationId) => save(path, {reason,operationId,userId:member.id,membershipId:member.membershipId}, '成员已移除')}/>
  }
  const path = `${base}/${organization.id}/delete`
  return <Confirm action={{title:'删除组织', target:organization.name, danger:true,
    description:'删除后，该组织的所有成员将失去此组织的联系人及沟通权限。'}} onClose={onClose}
    onConfirm={(reason,operationId) => save(path, {reason,operationId,updatedAt:organization.updatedAt}, '组织已删除')}/>
}

export function Organizations({revision, refresh, onToast}) {
  const search = useOrganizationSearch()
  const resource = useResource(`${base}?${search.params}`, revision)
  const [selected, setSelected] = useState(null)
  const [dialog, setDialog] = useState(null)
  const closeDialog = () => setDialog(null)

  async function save(path, input, message) {
    try {
      await api(path, input)
    } catch (error) {
      if (error.status === 409) refresh()
      throw error
    }
    closeDialog()
    refresh()
    onToast(message)
  }

  useEffect(() => {
    if (!resource.loading && resource.data && !resource.data.organizations.length && resource.data.page > 1) {
      search.setPage(Math.max(1, Math.ceil(resource.data.total / resource.data.pageSize)))
    }
  }, [resource])

  return <>
    <Header title="组织管理" description="管理易沟通组织和成员。同一组织的成员可在客户端互相联系。">
      <Button icon="plus" className="primary" onClick={() => setDialog({kind:'create'})}>创建组织</Button>
    </Header>
    <section className="panel">
      <div className="panel-toolbar organization-toolbar">
        <h2>全部组织 <span>{resource.data?.total ?? '—'}</span></h2>
        <SearchField search={search} label="搜索组织名称或 ID"/>
      </div>
      <Feedback {...resource} empty={resource.data?.organizations.length === 0}/>
      {!!resource.data?.organizations.length && <div className="table-scroll"><table>
        <thead><tr><th scope="col">组织名称</th><th scope="col">成员数</th><th scope="col">创建日期</th><th scope="col">操作</th></tr></thead>
        <tbody>{resource.data.organizations.map(organization => <tr key={organization.id}>
          <td className="wrap"><strong>{organization.name}</strong></td>
          <td className="tabular">{number(organization.memberCount)}</td>
          <td>{time(organization.createdAt, true)}</td>
          <td><div className="row-actions">
            <Button aria-label={`管理成员 ${organization.name}`} onClick={() => setSelected(organization)}>管理成员</Button>
            <Button aria-label={`编辑组织 ${organization.name}`} onClick={() => setDialog({kind:'rename', organization})}>编辑</Button>
            <Button className="text-button danger-text" aria-label={`删除组织 ${organization.name}`}
              onClick={() => setDialog({kind:'delete', organization})}>删除</Button>
          </div></td>
        </tr>)}</tbody>
      </table></div>}
      {resource.data && <Pagination data={resource.data} onChange={search.setPage}/>}
    </section>
    {selected && <MemberDirectory key={selected.id} id={selected.id} name={selected.name} revision={revision}
      onClose={() => setSelected(null)} onDialog={setDialog}/>}
    {(dialog?.kind === 'create' || dialog?.kind === 'rename') && <OrganizationNameForm organization={dialog.organization}
      onClose={closeDialog} save={save}/>}
    {dialog?.kind === 'add' && <AddMemberForm organization={dialog.organization} revision={revision} onClose={closeDialog} save={save}/>}
    {(dialog?.kind === 'remove' || dialog?.kind === 'delete') && <DeleteConfirmation dialog={dialog} onClose={closeDialog} save={save}/>}
  </>
}
