import React,{useRef,useState} from 'react'
import logo from '../../../build/sherlock-logo.svg?raw'
import {api} from './api'
import {Button,Modal,Note} from './components'

export function AdminLogin({onLogin,message}){
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),lock=useRef(false)
  async function submit(e){
    e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setError('')
    const input=new FormData(e.currentTarget)
    try{await api('/api/auth/login',{username:input.get('username').trim(),password:input.get('password')});onLogin(await api('/api/context'))}
    catch(error){setError(error.message)}finally{lock.current=false;setBusy(false)}
  }
  return <main className="login-scene"><section className="login-card"><div className="brand auth-brand" dangerouslySetInnerHTML={{__html:logo}}/><h1>登录管理控制台</h1><p className="login-description">使用独立管理员账号，管理 EWork Odyssey。</p><form onSubmit={submit}><label className="field">管理员用户名<input name="username" autoComplete="username" autoFocus required maxLength={32} placeholder="请输入管理员用户名" disabled={busy}/></label><label className="field">管理员密码<input name="password" type="password" autoComplete="current-password" required maxLength={128} placeholder="请输入管理员密码" disabled={busy}/></label>{(error||message)&&<p className={error?'error login-message':'secondary login-message'} role={error?'alert':'status'}>{error||message}</p>}<Button type="submit" className="primary login-submit" loading={busy}>{busy?'正在登录…':'登录'}</Button></form><div className="login-footnote">管理员账号与客户端注册账号独立</div></section><p className="login-signature">EWork Odyssey · 管理控制台</p></main>
}
export function AdminPassword({onClose,onChanged}){
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),lock=useRef(false)
  async function submit(e){e.preventDefault();if(lock.current)return;const data=new FormData(e.currentTarget);if(data.get('password')!==data.get('confirmPassword')){setError('两次输入的新密码不一致');return}lock.current=true;setBusy(true);setError('');try{await api('/api/auth/password',{currentPassword:data.get('currentPassword'),password:data.get('password')});onChanged()}catch(e){setError(e.message);setBusy(false)}finally{lock.current=false}}
  return <Modal title="修改管理员密码" busy={busy} onClose={onClose}><form onSubmit={submit}><label className="field">当前密码<input disabled={busy} name="currentPassword" type="password" autoComplete="current-password" autoFocus required maxLength={128}/></label><label className="field">新密码<input disabled={busy} name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} placeholder="12–128 个字符"/></label><label className="field">确认新密码<input disabled={busy} name="confirmPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/></label><Note>修改后会退出所有电脑上的管理员会话，需要使用新密码重新登录。</Note>{error&&<p className="error" role="alert">{error}</p>}<div className="dialog-footer"><Button type="button" disabled={busy} onClick={onClose}>取消</Button><Button type="submit" className="primary" loading={busy}>{busy?'正在修改…':'修改并重新登录'}</Button></div></form></Modal>
}
