import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import logo from '../../../build/sherlock-logo.svg?raw'
import {api,useReadActivity,invalidateAdminSession} from './api'
import {Icon,Button,Confirm,Secret,Feedback,Toast} from './components'
import {Users} from './Users'
import {Invites} from './Invites'
import {Usage,Collaboration,Audit} from './Reports'
import {ProblemFeedback} from './ProblemFeedback'
import {DigitalOffice} from './DigitalOffice'
import {Organizations} from './Organizations'
import {Broadcasts} from './Broadcasts'
import './style.css'
import {AdminLogin,AdminPassword} from './AdminLogin'
const nav=[['users','users','用户管理'],['organizations','organization','组织管理'],['office','office','数字易方达'],['invites','invite','邀请码'],['usage','cloud','云端用量'],['collaboration','board','协作概览'],['feedback','info','问题反馈'],['broadcasts','info','群发通知'],['audit','audit','操作记录']]
const initialTab=new URLSearchParams(location.search).get('tab')==='office'?'office':'users'
let initialCode=location.hash.slice(1)
if(initialCode)history.replaceState(null,'',location.pathname+(initialTab==='office'?'?tab=office':''))
const bootstrapPromise=initialCode?api('/api/bootstrap',{code:initialCode}):Promise.resolve()
initialCode=''
function App(){
  const [context,setContext]=useState(null),[authError,setAuthError]=useState(''),[tab,setTab]=useState(initialTab),[revision,setRevision]=useState(0),[action,setAction]=useState(null),[secret,setSecret]=useState(null),[toast,setToast]=useState(''),[theme,setTheme]=useState(()=>localStorage.getItem('odyssey-admin-theme')||'system'),[mode,setMode]=useState(null),[passwordDialog,setPasswordDialog]=useState(false),[loggingOut,setLoggingOut]=useState(false)
  const officeDirty=useRef(false),reads=useReadActivity(),manualRefresh=useRef(null),authGeneration=useRef(0)
  useEffect(()=>{if(manualRefresh.current!==null&&reads.count===0){setToast(reads.failures===manualRefresh.current?'数据已刷新':{text:'刷新未完成，请查看页面错误提示',tone:'error'});manualRefresh.current=null}},[reads.count,reads.failures])
  useEffect(()=>{
    let stopped=false;const generation=authGeneration.current
    ;(async()=>{
      let detected
      try{detected=await api('/api/auth/mode')}catch(e){
        if(e.status===404)detected={mode:'local'}
        else{if(!stopped&&generation===authGeneration.current){setMode('unavailable');setAuthError(e.message)}return}
      }
      if(stopped||generation!==authGeneration.current)return
      setMode(detected.mode)
      try{await bootstrapPromise;const c=await api('/api/context');if(!stopped&&generation===authGeneration.current){if(c.mode)setMode(c.mode);setContext(c)}}
      catch(e){if(!stopped&&generation===authGeneration.current)setAuthError(detected.mode==='online'&&e.code==='ADMIN_LOGIN_REQUIRED'?'':e.message)}
    })()
    return()=>{stopped=true}
  },[])
  function signedOut(message){authGeneration.current++;invalidateAdminSession();manualRefresh.current=null;setContext(null);setAction(null);setSecret(null);setPasswordDialog(false);setToast('');setAuthError(message);setTab('users')}
  useEffect(()=>{const expired=()=>signedOut('管理会话已过期，请重新登录');window.addEventListener('odyssey-admin-session-expired',expired);return()=>window.removeEventListener('odyssey-admin-session-expired',expired)},[])
  useEffect(()=>{
    if(context?.mode!=='online')return
    const expires=context.expiresAt*1000,generation=authGeneration.current
    const expired=()=>{if(generation===authGeneration.current)signedOut('管理会话已过期，请重新登录')}
    const verify=async()=>{if(document.hidden)return;if(Date.now()>=expires)return expired();try{await api('/api/context')}catch(e){if(e.status===401)expired()}}
    const timer=setTimeout(expired,Math.max(0,expires-Date.now()))
    window.addEventListener('focus',verify);document.addEventListener('visibilitychange',verify)
    return()=>{clearTimeout(timer);window.removeEventListener('focus',verify);document.removeEventListener('visibilitychange',verify)}
  },[context?.mode,context?.expiresAt])
  useEffect(()=>{const query=matchMedia('(prefers-color-scheme: dark)'),apply=()=>document.documentElement.dataset.theme=theme==='system'?(query.matches?'dark':'light'):theme;apply();query.addEventListener('change',apply);localStorage.setItem('odyssey-admin-theme',theme);return()=>query.removeEventListener('change',apply)},[theme])
  useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(''),4000);return()=>clearTimeout(timer)},[toast])
  function refresh(){setRevision(n=>n+1)}
  async function confirm(reason,operationId){const generation=authGeneration.current;let result;try{result=await api(action.path,{operationId,reason,...action.body})}catch(e){if(generation!==authGeneration.current)return;if(e.status===409){refresh();setAction(null);setToast({text:action.secret==='password'?'该次重置已完成但密码无法再次显示，请重新重置并保存':'该操作已完成，列表已刷新',tone:'error'});return}throw e}if(generation!==authGeneration.current)return;refresh();if(action.secret==='password')setSecret({title:'密码已重置',description:`${action.target} 的全部登录会话已撤销。请将新密码安全交付本人，并提醒其登录后修改。`,values:[{label:action.target+' · 新密码',value:result.password}]});else setToast(action.title+'成功');setAction(null)}
  async function logout(){const generation=authGeneration.current;setLoggingOut(true);try{await api('/api/auth/logout',{});if(generation!==authGeneration.current)return;signedOut('已安全退出登录')}catch(e){if(generation===authGeneration.current)setToast({text:e.message,tone:'error'})}finally{setLoggingOut(false)}}
  if(!context&&mode==='unavailable')return <div className="auth-shell"><div className="brand auth-brand" dangerouslySetInnerHTML={{__html:logo}}/><h1>暂时无法连接管理服务</h1><p className="error" role="alert">{authError}</p><Button icon="refresh" onClick={()=>location.reload()}>重试连接</Button></div>
  if(!context&&mode==='online')return <AdminLogin message={authError} onLogin={c=>{setMode(c.mode||'online');setContext(c);setAuthError('');refresh()}}/>
  if(!context)return <div className="auth-shell"><div className="brand auth-brand" dangerouslySetInnerHTML={{__html:logo}}/><h1>管理控制台</h1>{authError?<><p role="alert" className="error">{authError}</p><p className="secondary">请使用此电脑上的「打开管理后台」入口；管理会话仅在本机有效。</p></>:<Feedback loading/>}</div>
  return <div className="app-shell"><aside className="sidebar"><div className="brand" dangerouslySetInnerHTML={{__html:logo}}/><div className="sidebar-caption">管理控制台</div><nav aria-label="管理导航">{nav.map(([id,icon,label])=><button key={id} aria-current={tab===id?'page':undefined} className="nav-item" onClick={()=>{if(id!==tab&&officeDirty.current&&!window.confirm('有尚未保存的办公区配置，放弃这些修改吗？'))return;setTab(id);setAction(null)}}><Icon name={icon}/>{label}</button>)}</nav><div className="sidebar-bottom"><div className="connection"><span className={'dot '+(context.environment==='production'?'green':'')}/><span>{context.label}</span></div><p>{context.mode==='online'?'管理员':'本机管理'} · {context.actor}</p>{context.mode==='online'&&<div className="admin-account-actions"><button onClick={()=>setPasswordDialog(true)}>修改密码</button><button onClick={logout} disabled={loggingOut}>{loggingOut?'正在退出…':'退出登录'}</button></div>}<div className="appearance"><Icon name={theme==='dark'?'moon':'sun'} size={16}/><select aria-label="外观" value={theme} onChange={e=>setTheme(e.target.value)}><option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option></select></div></div></aside><main className="workspace"><div className="topbar"><span>控制台 <i>/</i> <strong>{nav.find(v=>v[0]===tab)[2]}</strong></span><Button icon="refresh" loading={reads.count>0} onClick={()=>{manualRefresh.current=reads.failures;refresh()}}>{reads.count>0?'正在刷新…':'刷新数据'}</Button></div><div className="page-content">{!context.ready?<div className="feedback error">管理数据表尚未初始化，请先运行 npm run admin:migrate。</div>:tab==='users'?<Users revision={revision} refresh={refresh} onAction={setAction}/>:tab==='organizations'?<Organizations revision={revision} refresh={refresh} onToast={setToast}/>:tab==='office'?<DigitalOffice revision={revision} refresh={refresh} onToast={setToast} dirtyRef={officeDirty}/>:tab==='invites'?<Invites revision={revision} refresh={refresh} onAction={setAction} onSecret={setSecret}/>:tab==='usage'?<Usage revision={revision} refresh={refresh}/>:tab==='collaboration'?<Collaboration revision={revision}/>:tab==='feedback'?<ProblemFeedback revision={revision}/>:tab==='broadcasts'?<Broadcasts/>:<Audit revision={revision}/>}</div></main>{action&&<Confirm key={action.path} action={action} onClose={()=>setAction(null)} onConfirm={confirm}/>} {secret&&<Secret {...secret} onClose={()=>setSecret(null)}/>} {passwordDialog&&<AdminPassword onClose={()=>setPasswordDialog(false)} onChanged={()=>signedOut('密码已更新，请使用新密码重新登录')}/>} {toast&&<Toast message={toast}/>}</div>
}
createRoot(document.getElementById('root')).render(<App/> )
