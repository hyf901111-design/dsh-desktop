import React,{useEffect,useLayoutEffect,useId,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import { number,download } from './api'
export function Icon({name,size=18}){
  const shapes={office:<><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 10h11M10 3v7m5 5h6M9 15v6"/></>,organization:<><rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4m-6 4v-4h12v4"/></>,users:<><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>,invite:<><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m3 7 9 6 9-6"/></>,cloud:<path d="M7 18h11a4 4 0 0 0 .3-8A6.5 6.5 0 0 0 6 8a5 5 0 0 0 1 10Z"/>,board:<><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 3v18m0-12h12"/></>,audit:<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6m-6 5h6m-6 5h4"/></>,search:<><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></>,refresh:<><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 11-2l3 3M4 16l3 3a7 7 0 0 0 11-2"/></>,download:<><path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/></>,plus:<path d="M12 5v14M5 12h14"/>,close:<path d="m6 6 12 12M6 18 18 6"/>,chevron:<path d="m9 5 7 7-7 7"/>,sun:<><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>,moon:<path d="M20 15.5A9 9 0 0 1 8.5 4 9 9 0 1 0 20 15.5Z"/>,shield:<><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z"/><path d="m8 12 3 3 5-6"/></>,logout:<><path d="M10 4H4v16h6m4-12 4 4-4 4m-5-4h11"/></>,key:<><circle cx="8" cy="9" r="5"/><path d="m12 13 8 8m-3-3 3-3"/></>,info:<><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/></>,check:<path d="m5 12 4 4L19 6"/>,copy:<><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></>}
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[name]||shapes.info}</svg>
}
export function Button({icon,children,className='',loading=false,disabled=false,type='button',...props}){return <button type={type} className={'button '+className} disabled={disabled||loading} aria-busy={loading||undefined} {...props}>{loading?<i className="spinner"/>:icon&&<Icon name={icon} size={16}/>}<span>{children}</span></button>}
export function Header({title,description,children}){return <header className="page-heading"><div><h1>{title}</h1><p>{description}</p></div><div className="heading-actions">{children}</div></header>}
export function Stats({items}){return <div className="stats">{items.map(([label,value,caption,icon])=><div className="stat" key={label}><div className="stat-label">{label}{icon&&<Icon name={icon}/>}</div><strong>{number(value)}</strong>{caption&&<small>{caption}</small>}</div>)}</div>}
export function Feedback({loading,error,empty,data}){return loading?<div className={data?'inline-status':'feedback'} role="status"><i className="spinner"/>{data?'正在更新数据…':'正在读取数据…'}</div>:error?<div className={data?'inline-status error':'feedback error'} role="alert"><Icon name="info"/>{error}</div>:empty?<div className="feedback"><Icon name="users" size={28}/>暂无符合条件的记录</div>:null}
export function Note({children}){return <p className="note"><Icon name="info" size={15}/><span>{children}</span></p>}
export function Pagination({data,onChange}){const count=Math.max(1,Math.ceil(data.total/data.pageSize));return <footer className="pagination"><span>共 {number(data.total)} 条记录</span><div><Button disabled={data.page<=1} onClick={()=>onChange(data.page-1)}>上一页</Button><span>{data.page} / {count}</span><Button disabled={data.page>=count} onClick={()=>onChange(data.page+1)}>下一页</Button></div></footer>}
export function Badge({disabled,children,tone}){return <span className={'badge '+(tone||(disabled?'muted':'normal'))}><i/>{children||(disabled?'已停用':'正常')}</span>}
export function Modal({title,children,onClose,drawer=false,busy=false}){
  const ref=useRef(),id=useId(),closing=useRef(onClose);closing.current=busy?()=>{}:onClose
  useEffect(()=>{const d=ref.current;d.showModal();const cancel=e=>{e.preventDefault();closing.current()};d.addEventListener('cancel',cancel);return()=>{d.removeEventListener('cancel',cancel);d.close()}},[])
  return <dialog ref={ref} className={drawer?'drawer':'modal'} aria-labelledby={id} aria-busy={busy||undefined}><div className="dialog-heading"><h2 id={id}>{title}</h2><button type="button" className="icon-button" aria-label="关闭" onClick={onClose} disabled={busy}><Icon name="close"/></button></div>{children}</dialog>
}
export function Confirm({action,onClose,onConfirm}){
  const [reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[operationId]=useState(()=>crypto.randomUUID())
  const lock=useRef(false)
  async function submit(e){e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await onConfirm(reason,operationId)}catch(e){setError(e.message);setBusy(false)}finally{lock.current=false}}
  return <Modal title={action.title} busy={busy} onClose={onClose}><form onSubmit={submit}><p className="dialog-description">{action.description}</p><div className="target-box"><Icon name={action.icon||'shield'}/><strong>{action.target}</strong></div><label className="field">操作原因<textarea required minLength={2} maxLength={200} autoFocus disabled={busy} value={reason} onChange={e=>setReason(e.target.value)} placeholder={action.placeholder||'例如：用户反馈无法登录，已核实身份'}/></label>{error&&<p role="alert" className="error">{error}</p>}<div className="dialog-footer"><Button onClick={onClose} disabled={busy}>取消</Button><Button type="submit" loading={busy} className={action.danger?'danger':'primary'} disabled={reason.trim().length<2}>{busy?'正在处理…':error?'重试'+action.title:'确认'+action.title}</Button></div></form></Modal>
}
export function Toast({message}){
  const [target,setTarget]=useState(document.body),error=message?.tone==='error'
  useLayoutEffect(()=>{
    const update=()=>setTarget([...document.querySelectorAll('dialog[open]')].at(-1)||document.body)
    update();const observer=new MutationObserver(update);observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open']})
    return()=>observer.disconnect()
  },[])
  return createPortal(<div className="toast" data-tone={error?'error':'success'} role={error?'alert':'status'}><Icon name={error?'info':'check'} size={16}/>{typeof message==='string'?message:message.text}</div>,target)
}
export function Secret({title,description,values,onClose}){
  const [copied,setCopied]=useState(false),[copying,setCopying]=useState(false),[downloaded,setDownloaded]=useState(false),[error,setError]=useState('')
  const text=values.map(v=>v.value).join('\n')
  async function copy(){if(copying)return;setCopying(true);setError('');try{await navigator.clipboard.writeText(text);setCopied(true)}catch{setCopied(false);setError('复制未成功，请选中下方内容手动复制')}finally{setCopying(false)}}
  return <Modal title={title} onClose={onClose}><div className="success-line"><Icon name="check"/><span>操作已完成</span></div><p className="dialog-description">{description}</p><div className="secrets">{values.map((v,i)=><div key={i}><small>{v.label}</small><code tabIndex={0}>{v.value}</code></div>)}</div>{error&&<p className="error" role="alert">{error}</p>}<Note>仅在此处展示一次，关闭后无法再次查看明文。请妥善保存。</Note><div className="dialog-footer"><Button icon={copied?'check':'copy'} loading={copying} onClick={copy}>{copied?'已复制':copying?'正在复制…':'复制'}</Button><Button icon={downloaded?'check':'download'} onClick={()=>{download('EWork-'+title+'.txt',text);setDownloaded(true)}}>{downloaded?'已开始下载':'下载'}</Button><Button className="primary" onClick={onClose}>我已保存</Button></div></Modal>
}
