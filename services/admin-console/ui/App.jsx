import React,{useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import logo from '../../../build/sherlock-logo.svg?raw'
import {api} from './api'
import {Icon,Button,Confirm,Secret,Feedback} from './components'
import {Users} from './Users'
import {Invites} from './Invites'
import {Usage,Collaboration,Audit} from './Reports'
import './style.css'
const nav=[['users','users','用户管理'],['invites','invite','邀请码'],['usage','cloud','云端用量'],['collaboration','board','协作概览'],['audit','audit','操作记录']]
let initialCode=location.hash.slice(1)
if(initialCode)history.replaceState(null,'',location.pathname)
const bootstrapPromise=initialCode?api('/api/bootstrap',{code:initialCode}):Promise.resolve()
initialCode=''
function App(){
  const [context,setContext]=useState(null),[authError,setAuthError]=useState(''),[tab,setTab]=useState('users'),[revision,setRevision]=useState(0),[action,setAction]=useState(null),[secret,setSecret]=useState(null),[toast,setToast]=useState(''),[theme,setTheme]=useState(()=>localStorage.getItem('odyssey-admin-theme')||'system')
  useEffect(()=>{let stopped=false;bootstrapPromise.then(()=>api('/api/context')).then(c=>{if(!stopped)setContext(c)}).catch(e=>{if(!stopped)setAuthError(e.message)});return()=>{stopped=true}},[])
  useEffect(()=>{const query=matchMedia('(prefers-color-scheme: dark)'),apply=()=>document.documentElement.dataset.theme=theme==='system'?(query.matches?'dark':'light'):theme;apply();query.addEventListener('change',apply);localStorage.setItem('odyssey-admin-theme',theme);return()=>query.removeEventListener('change',apply)},[theme])
  useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(''),4000);return()=>clearTimeout(timer)},[toast])
  function refresh(){setRevision(n=>n+1)}
  async function confirm(reason,operationId){const result=await api(action.path,{operationId,reason,...action.body});refresh();if(action.secret==='password')setSecret({title:'密码已重置',description:`${action.target} 的全部登录会话已撤销。请将新密码安全交付本人，并提醒其登录后修改。`,values:[{label:action.target+' · 新密码',value:result.password}]});else setToast(action.title+'成功');setAction(null)}
  if(!context)return <div className="auth-shell"><div className="brand auth-brand" dangerouslySetInnerHTML={{__html:logo}}/><h1>管理控制台</h1>{authError?<><p role="alert" className="error">{authError}</p><p className="secondary">请使用此电脑上的「打开管理后台」入口；管理会话仅在本机有效。</p></>:<Feedback loading/>}</div>
  return <div className="app-shell"><aside className="sidebar"><div className="brand" dangerouslySetInnerHTML={{__html:logo}}/><div className="sidebar-caption">管理控制台</div><nav aria-label="管理导航">{nav.map(([id,icon,label])=><button key={id} aria-current={tab===id?'page':undefined} className="nav-item" onClick={()=>{setTab(id);setAction(null)}}><Icon name={icon}/>{label}</button>)}</nav><div className="sidebar-bottom"><div className="connection"><span className={'dot '+(context.environment==='production'?'green':'')}/><span>{context.label}</span></div><p>本机管理 · {context.actor}</p><div className="appearance"><Icon name={theme==='dark'?'moon':'sun'} size={16}/><select aria-label="外观" value={theme} onChange={e=>setTheme(e.target.value)}><option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option></select></div></div></aside><main className="workspace"><div className="topbar"><span>控制台 <i>/</i> <strong>{nav.find(v=>v[0]===tab)[2]}</strong></span><Button icon="refresh" onClick={refresh}>刷新数据</Button></div><div className="page-content">{!context.ready?<div className="feedback error">管理数据表尚未初始化，请先运行 npm run admin:migrate。</div>:tab==='users'?<Users revision={revision} refresh={refresh} onAction={setAction}/>:tab==='invites'?<Invites revision={revision} refresh={refresh} onAction={setAction} onSecret={setSecret}/>:tab==='usage'?<Usage revision={revision}/>:tab==='collaboration'?<Collaboration revision={revision}/>:<Audit revision={revision}/>}</div></main>{action&&<Confirm key={action.path} action={action} onClose={()=>setAction(null)} onConfirm={confirm}/>} {secret&&<Secret {...secret} onClose={()=>setSecret(null)}/>} {toast&&<div className="toast" role="status"><Icon name="check" size={16}/>{toast}</div>}</div>
}
createRoot(document.getElementById('root')).render(<App/> )
