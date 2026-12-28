import React, { useState, useRef } from 'react'
import { Button, Feedback } from './components'
import { api, useResource } from './api'
import './awards.css'

const forms = { cup: '奖杯', certificate: '奖状', medal: '奖牌' }
const empty = () => ({ kind: 'cup', period: String(new Date().getFullYear()), title: '', note: '' })
export function TownAwards({ organization, onToast, writing, setWriting }) {
  const path = '/api/digital-office/awards?organizationId=' + encodeURIComponent(organization.id)
  const [version, reload] = useState(0)
  const result = useResource(path, version)
  const [key, select] = useState(''),
    [filter, find] = useState(''),
    [error, report] = useState('')
  const [honor, edit] = useState(empty),
    [confirm, request] = useState(null)
  const lock = useRef(false)
  const people = result.data?.people ?? []
  const person = people.find((p) => p.key === key)
  const list = (result.data?.awards ?? []).filter((v) => v.key === key)
  const blocked = writing || result.loading || !!result.error
  function update(e) {
    edit({ ...honor, [e.target.name]: e.target.value })
    request(null)
    report('')
  }
  async function commit() {
    if (!person || !confirm || blocked || lock.current) return
    const wall = confirm.wall
    const action = wall ? (wall === 'enable' ? 'enable-wall' : 'disable-wall') : confirm.id ? 'revoke' : 'grant'
    lock.current = true
    setWriting(true)
    report('')
    try {
      await api(path, {
        key,
        action,
        organizationId: organization.id,
        operationId: crypto.randomUUID(),
        ...(wall ? {} : confirm.id ? { id: confirm.id } : { honor }),
        reason: wall
          ? (wall === 'enable' ? '开通' : '关闭') + '住宅荣誉墙 · ' + person.username
          : (confirm.id ? '撤回' : '颁发') + '员工荣誉 · ' + confirm.title.trim(),
      })
      if (wall) onToast(wall === 'enable' ? '已为该成员开通住宅荣誉墙' : '已关闭该成员的住宅荣誉墙')
      else if (confirm.id) onToast('已撤回，住宅将同步移除这项荣誉')
      else {
        onToast(person.honorWall ? '已颁发，获奖人可自行选择是否陈列' : '已颁发，开通荣誉墙后获奖人可选择陈列')
        edit(empty())
      }
      reload((n) => n + 1)
    } catch (e) {
      report(e.message)
    } finally {
      lock.current = false
      setWriting(false)
      request(null)
    }
  }
  const shown = people.filter((p) => (p.owner + ' ' + p.username).toLowerCase().includes(filter.trim().toLowerCase()))
  return (
    <>
      <div className="homes-tools">
        <span>住宅荣誉墙默认关闭。开通后，只有本组织内能访问该住宅的同事可查看住户选择陈列的荣誉。</span>
        <Button
          disabled={writing}
          onClick={() => {
            request(null)
            report('')
            reload((n) => n + 1)
          }}
        >
          刷新
        </Button>
      </div>
      <Feedback {...result} />
      <div className="honor-editor">
        <aside>
          <input
            type="search"
            aria-label="查找获奖人"
            value={filter}
            onChange={(e) => find(e.target.value)}
            placeholder="搜索姓名或账号"
          />
          <div>
            {shown.map((p) => (
              <button
                type="button"
                key={p.key}
                aria-pressed={p.key === key}
                disabled={writing}
                onClick={() => {
                  select(p.key)
                  request(null)
                  report('')
                }}
              >
                {p.owner}
                <small>
                  {p.username}
                  {p.honorWall && <span className="honor-tag">已开通</span>}
                </small>
              </button>
            ))}
            {!shown.length && <p>未找到成员</p>}
          </div>
        </aside>
        <section>
          {!person ? (
            <div className="honor-empty">选择一位成员，管理荣誉墙与奖项</div>
          ) : (
            <>
              <strong>
                {person.owner} · {person.username}
              </strong>
              <div className="honor-access">
                <div>
                  <strong>住宅荣誉墙 · {person.honorWall ? '已开通' : '未开通'}</strong>
                  <small>
                    {person.honorWall
                      ? '住户可在「布置房间」中摆放荣誉柜，并选择要展示的奖项。'
                      : '颁发奖项不会自动开通荣誉墙。'}
                  </small>
                </div>
                <Button
                  disabled={blocked || !!confirm}
                  onClick={() => {
                    report('')
                    request({ wall: person.honorWall ? 'disable' : 'enable' })
                  }}
                >
                  {person.honorWall ? '关闭荣誉墙' : '开通荣誉墙'}
                </Button>
              </div>
              {confirm?.wall && (
                <div className="honor-confirm" role="alert">
                  <span>
                    {confirm.wall === 'enable'
                      ? '为' + person.owner + '开通本组织的住宅荣誉墙？如有原陈列，将恢复显示。'
                      : '关闭' + person.owner + '的荣誉墙？房主和访客均无法查看陈列，已颁发的奖项会保留。'}
                  </span>
                  <Button disabled={writing} onClick={() => request(null)}>
                    取消
                  </Button>
                  <Button disabled={blocked} className="primary" onClick={commit}>
                    {confirm.wall === 'enable' ? '确认开通' : '确认关闭'}
                  </Button>
                </div>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (confirm || blocked) return
                  request(honor)
                  report('')
                }}
              >
                <label>
                  荣誉名称
                  <input
                    name="title"
                    value={honor.title}
                    placeholder="如年度优秀员工"
                    maxLength="40"
                    required
                    onChange={update}
                  />
                </label>
                <label>
                  形式
                  <select name="kind" value={honor.kind} onChange={update}>
                    {Object.entries(forms).map(([v, name]) => (
                      <option key={v} value={v}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  年份或月份
                  <input
                    name="period"
                    value={honor.period}
                    pattern="(19|20)[0-9]{2}(-(0[1-9]|1[0-2]))?"
                    placeholder="2026 或 2026-06"
                    maxLength="7"
                    required
                    onChange={update}
                  />
                </label>
                <label>
                  颁奖词（选填）
                  <input
                    name="note"
                    value={honor.note}
                    maxLength="120"
                    onChange={update}
                    placeholder="简述获奖表现，将随荣誉一起展示"
                  />
                </label>
                <Button className="primary" type="submit" disabled={blocked || !!confirm || !honor.title.trim()}>
                  颁发荣誉
                </Button>
              </form>
              {error && <p role="alert">{error}</p>}
              {confirm && !confirm.wall && (
                <div className="honor-confirm" role="alert">
                  <span>
                    {confirm.id
                      ? '撤回后，荣誉将从员工家中移除。'
                      : '向 ' + person.owner + '（' + person.username + '）颁发 '}
                    {confirm.period} · {confirm.title}
                  </span>
                  <Button disabled={writing} onClick={() => request(null)}>
                    取消
                  </Button>
                  <Button disabled={blocked} className="primary" onClick={commit}>
                    {confirm.id ? '确认撤回' : '确认颁发'}
                  </Button>
                </div>
              )}
              <h4>已颁发 · {list.length}</h4>
              {list.map((a) => (
                <div key={a.id} className="honor-row">
                  <span>
                    {a.period} · {forms[a.kind]}
                  </span>
                  <div>
                    {a.title}
                    {a.note && <small>{a.note}</small>}
                  </div>
                  <Button disabled={blocked || !!confirm} onClick={() => request(a)}>
                    撤回
                  </Button>
                </div>
              ))}
            </>
          )}
        </section>
      </div>
    </>
  )
}
