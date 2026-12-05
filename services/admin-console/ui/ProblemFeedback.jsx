import React, { useState } from 'react'
import { time, useResource } from './api'
import { Button, Feedback, Header, Modal, Pagination } from './components'

function FeedbackLogDownload({ id }) {
  return <a className="button feedback-download" href={`/api/feedback/${id}/log?download=1`} download>下载日志</a>
}

function FeedbackAttachment({ id, attachment }) {
  const log = attachment === 'log'
  const resource = useResource(`/api/feedback/${id}/${log ? 'log' : 'images/' + attachment}`)
  return <div className="feedback-attachment">
    <Feedback {...resource}/>
    {resource.data && (log
      ? <pre className="feedback-log">{resource.data.log}</pre>
      : <img className="feedback-image" src={resource.data.image} alt={`反馈截图 ${attachment + 1}`}/>)}
  </div>
}

function FeedbackDetail({ id, onClose }) {
  const resource = useResource('/api/feedback/' + id)
  const [attachment, setAttachment] = useState(null)
  const item = resource.data
  const toggle = value => setAttachment(current => current === value ? null : value)
  return <Modal title="反馈详情" drawer onClose={onClose}>
    <Feedback {...resource}/>
    {item && <>
      <div className="feedback-details-meta">
        <strong>{item.sender}</strong>
        <time dateTime={new Date(item.createdAt).toISOString()}>{time(item.createdAt)}</time>
        {item.senderId && <small>账号 ID · {item.senderId}</small>}
      </div>
      <section className="feedback-section">
        <h3>反馈内容</h3>
        <p className="feedback-message">{item.message || '未填写文字描述'}</p>
      </section>
      <section className="feedback-section">
        <h3>附件</h3>
        {!item.hasLog && <p className="feedback-missing-log">此条反馈未附会话日志。</p>}
        <div className="feedback-attachment-actions">
          {item.hasLog && <>
            <Button aria-expanded={attachment === 'log'} onClick={() => toggle('log')}>预览会话日志</Button>
            <FeedbackLogDownload id={id}/>
          </>}
          {Array.from({ length: item.imageCount }, (_, index) =>
            <Button key={index} aria-expanded={attachment === index} onClick={() => toggle(index)}>截图 {index + 1}</Button>)}
        </div>
        {attachment !== null && <FeedbackAttachment key={attachment} id={id} attachment={attachment}/>}
      </section>
    </>}
  </Modal>
}

export function ProblemFeedback({ revision }) {
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(null)
  const resource = useResource('/api/feedback?page=' + page, revision)
  const data = resource.data
  return <>
    <Header title="问题反馈" description="查看客户端提交的问题、截图和会话诊断日志。"/>
    <section className="panel">
      <div className="panel-toolbar"><h2>反馈记录 <span>{data?.total ?? '—'}</span></h2></div>
      <Feedback {...resource} empty={data?.records.length === 0}/>
      {!!data?.records.length && <div className="table-scroll">
        <table>
          <thead><tr><th>提交时间</th><th>提交人</th><th>反馈内容</th><th>附件</th><th>操作</th></tr></thead>
          <tbody>{data.records.map(item => <tr key={item.id}>
            <td className="feedback-date">{time(item.createdAt)}</td>
            <td>{item.sender}</td>
            <td><span className="feedback-summary">{item.message || '未填写文字描述'}</span></td>
            <td className="feedback-attachment-label">{[
              item.imageCount > 0 && `${item.imageCount} 张截图`, item.hasLog && '会话日志'
            ].filter(Boolean).join(' · ') || '—'}</td>
            <td><div className="feedback-row-actions">
              <Button onClick={() => setSelected(item.id)}>查看</Button>
              {item.hasLog && <FeedbackLogDownload id={item.id}/>}
            </div></td>
          </tr>)}</tbody>
        </table>
      </div>}
      {data && <Pagination data={data} onChange={setPage}/>}
    </section>
    {selected && <FeedbackDetail key={selected} id={selected} onClose={() => setSelected(null)}/>}
  </>
}
