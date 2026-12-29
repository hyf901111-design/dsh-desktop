import * as status from './component-data-status.mjs'
const {componentCheckSchedule,componentCheckLabel}=status

// Serialized into the trusted React bundle and shared by saved bindings and
// native library widgets. Provider requests remain in their owning host path.
export function ComponentDataSettingsPanel({title,binding,error='',busy=false,loading=false,onChange,onRefresh,onRecheck,onClose,trigger,theme,readOnly=false,surface='research'}){
 const {jsx,jsxs}=react_jsx_runtime,close=react.useRef(null),[dark,setDark]=react.useState(()=>document.body.hasAttribute('data-ds-dark-theme'))
 react.useEffect(()=>{
  const previous=trigger||document.activeElement,observer=new MutationObserver(()=>setDark(document.body.hasAttribute('data-ds-dark-theme')))
  observer.observe(document.body,{attributes:true,attributeFilter:['data-ds-dark-theme']});close.current?.focus({preventScroll:true})
  return()=>{observer.disconnect();if(previous?.isConnected)previous.focus?.({preventScroll:true})}
 },[])
 // A disabled or removed action can drop keyboard focus onto the canvas.
 // Keep Escape and Tab working while the request is pending.
 react.useEffect(()=>{
  if(document.activeElement===document.body)close.current?.focus({preventScroll:true})
 },[busy,readOnly,binding?.status,binding?.canRecheck])
 const stamp=value=>typeof value!=='string'?value:value.split(/(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d\d?:\d\d(?::\d\d)?(?:[–—~-]\d\d?:\d\d(?::\d\d)?)?|（[^（）]{1,8}时间）)/gu)
  .map((part,i)=>i%2?jsx('span',{className:'odyssey-data-stamp',children:part},i):part)
 const format=(t,scheduled=false)=>{
  if(!t||!Number.isFinite(new Date(t).getTime()))return '—'
  return new Date(t).toLocaleString('sv-SE',{
   year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',
   ...(!scheduled&&{second:'2-digit'}),...((marketClose||marketHours)?{timeZone:'Asia/Shanghai'}:scheduled&&dailyCheck&&dailyCheck.zone!=='local'?{timeZone:dailyCheck.zone}:{}),hourCycle:'h23'
  })
 }
 const priorForecast=binding?.refreshIssue==='older-forecast'||binding?.error==='本次发布或有效时刻较早，已保留较新的预报。'
 const label={idle:'已就绪',paused:'已暂停',refreshing:'正在取数',success:'已更新',unchanged:'数据无变化',error:priorForecast?'来源返回较早的预报':'更新失败，保留上次数据'}
 const key=e=>{
  e.stopPropagation()
  if(e.key==='Escape'){e.preventDefault();onClose();return}
  if(e.key==='Tab'){
   const items=[...e.currentTarget.querySelectorAll('button:not(:disabled),select:not(:disabled),[tabindex="0"]')],first=items[0],last=items.at(-1)
   if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
  }
 }
 const {dailyCheck,marketHours}=binding?componentCheckSchedule(binding):{}
 const marketClose=binding?.marketClose===true||binding?.mapping?.observedWorkbench?.kind==='fund-close'
 const variants=binding?.sources||[],minutes=binding?.intervalMinutes??0,options=marketClose?[0,1440]:[...new Set([0,1,5,15,30,60,240,1440,minutes])].sort((a,b)=>a-b)
 const canConfigure=!readOnly&&typeof onChange==='function',canRefresh=!readOnly&&typeof onRefresh==='function',showConfigure=surface==='research'||canConfigure,showRefresh=surface==='research'||canRefresh
 const paused=surface==='notes'?'离开笔记，已暂停自动更新':surface==='conversation'?'离开对话，已暂停自动更新':'离开看板，已暂停自动更新'
 const recheck=surface==='research'&&canRefresh&&binding?.canRecheck===true&&typeof onRecheck==='function'
 if(recheck&&!error)error='连接版本已变化。核对原接口和只读权限后，可继续使用当前设置。'
 const sources=[...new Set([...(binding?.requests||[]).map(r=>r.sourceName||r.toolId),variants.find(s=>s.id===(binding?.sourceId||'default'))?.name].filter(Boolean))]
 const configure=value=>canConfigure?onChange(value):false,refresh=()=>canRefresh?onRefresh():false
 return react_dom.createPortal(jsx('div',{className:'odyssey-data-backdrop',onPointerDown:e=>e.stopPropagation(),onDoubleClick:e=>e.stopPropagation(),onClick:e=>{e.stopPropagation();if(e.target===e.currentTarget)onClose()},children:jsxs('section',{className:'odyssey-data-settings','data-component-data-surface':surface,'data-financial-theme':theme==='openterminal'?'dark':theme|| (dark?'dark':'light'),role:'dialog','aria-modal':true,'aria-label':'组件数据与自动更新',onKeyDown:key,children:[
  jsxs('header',{children:[jsxs('div',{children:[jsx('h3',{children:'数据与自动更新'}),jsx('p',{'data-ui-preserve':true,children:title})]}),jsx('button',{ref:close,type:'button',className:'odyssey-data-close','aria-label':'关闭数据设置',onClick:onClose,children:'×'})]}),
  binding?jsxs('div',{children:[jsx('p',{className:'odyssey-data-status',role:'status',children:binding.viewPaused&&minutes>0?paused:binding.status==='paused'&&minutes===0?'仅手动刷新':label[binding.status]||'已就绪'}),
   (error||binding.error)&&jsx('p',{className:'odyssey-data-error',role:'alert',children:error||binding.error}),
   variants.length>1&&showConfigure?jsxs('label',{children:['数据源',jsx('select',{className:'odyssey-data-source-select','aria-label':'数据源',value:binding.sourceId||'default',disabled:busy||!canConfigure,onChange:e=>void configure({sourceId:e.target.value}),children:variants.map(s=>jsx('option',{value:s.id,children:s.name},s.id))})]}):
    sources.length>0&&jsxs('div',{className:'odyssey-source-row',children:['数据源',jsx('div',{className:'odyssey-data-sources',children:sources.map(name=>jsx('p',{children:name},name))})]}),
   showConfigure&&jsxs('label',{children:['更新频率',jsx('select',{'aria-label':'更新频率',value:minutes,disabled:busy||!canConfigure,onChange:e=>void configure({intervalMinutes:Number(e.target.value),enabled:Number(e.target.value)>0}),children:options.map(n=>jsx('option',{value:n,children:n===0?'仅手动':marketClose?'交易日盘后 · 17:05':n===1440?(dailyCheck?componentCheckLabel(dailyCheck):'每天'):n===60?'每小时':n===1?'每分钟':n>=60&&n%60===0?'每 '+n/60+' 小时':'每 '+n+' 分钟'},n))})]}),
   jsxs('dl',{children:[jsx('dt',{children:'数据时点'}),jsx('dd',{children:stamp(binding.dataAsOf)||'见组件内来源说明'}),jsx('dt',{children:'上次成功'}),jsx('dd',{children:format(binding.lastSuccess)}),jsx('dt',{children:marketClose||marketHours||dailyCheck&&minutes===1440?'下次检查':'下次更新'}),jsx('dd',{children:binding.enabled&&minutes>0?!binding.viewPaused&&binding.nextRun>Date.now()?format(binding.nextRun,marketClose||marketHours||!!dailyCheck&&minutes===1440):'等待下一次更新':'未启用'})]}),
   jsx('p',{className:'odyssey-data-help',children:marketClose?(minutes===0?'手动获取最近已收盘交易日的数据。':'查看时，工作日 17:05（北京时间）核对交易日历。休市或日线未齐时保留上次数据。'):minutes===0?'按需手动更新，保留当前布局和交互状态。':marketHours?'查看时，按北京时间周一至周五 09:30–11:30、13:00–15:00 检查。节假日可能没有新报价。':minutes===1440&&dailyCheck?'仅在查看时检查。错过当天的时间，打开后补查，次日仍按原时间检查。':'仅在查看时按设置更新。布局和交互状态保持不变，取数失败时保留上次数据。'}),
   (showConfigure||showRefresh)&&jsxs('footer',{children:[showConfigure&&jsx('button',{type:'button',disabled:busy||!canConfigure||!minutes,onClick:()=>void configure({enabled:!binding.enabled}),children:binding.enabled?'暂停更新':'恢复更新'}),showRefresh&&jsx('button',{className:'odyssey-data-apply',type:'button',disabled:busy||!canRefresh||binding.status==='refreshing',onClick:()=>void (recheck?onRecheck():refresh()),children:busy||binding.status==='refreshing'?'取数中…':recheck?'核对接口并更新':'立即更新'})]})
  ]}):jsx('p',{role:'status',children:loading?'正在读取数据设置…':error?'数据设置暂未载入。':'尚未绑定数据源。请在对话中说明需要持续更新的数据，助手会保存成功取数的接口和更新规则。'}),
  !binding&&error&&jsx('p',{className:'odyssey-data-error',role:'alert',children:error})
 ]})}),document.body)
}

export const componentDataSettingsCss=`
.odyssey-data-backdrop{position:fixed;inset:0;z-index:10000;display:grid;place-items:center;background:#12192255;padding:12px;box-sizing:border-box}
.odyssey-data-settings{
 --data-rule:#21293720;--data-sub:#5c6470;--data-faint:#202a390b;--data-warning:#a43522;
 --data-accent:#1768c3;--data-on-accent:white;
 --data-select-chevron:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 16 16'%3E%3Cpath d='m4 6 4 4 4-4' fill='none' stroke='%23667085' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
 box-sizing:border-box;width:min(440px,100%);min-width:0;max-height:calc(100dvh - 24px);overflow:auto;
 padding:18px 20px 16px;border:1px solid var(--data-rule);border-radius:12px;
 background:#fff;color:#20262d;box-shadow:0 14px 48px #0002;
 font:13px/1.5 system-ui;font-variant-numeric:tabular-nums;color-scheme:light;--data-value:#20262d
}
.odyssey-data-settings[data-financial-theme=dark]{
 --data-select-chevron:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 16 16'%3E%3Cpath d='m4 6 4 4 4-4' fill='none' stroke='%23c2c2c2' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
 --data-rule:#ffffff24;--data-sub:#b8bbc2;--data-faint:#ffffff0e;--data-warning:#ffad9c;
 --data-accent:#93c5ff;--data-on-accent:#0b2646;background:#212226;color:#f3f4f5;color-scheme:dark;--data-value:#f3f4f5
}
.odyssey-data-settings h3{font-size:16px;font-weight:625;margin:0}
.odyssey-data-settings p{margin:0;overflow-wrap:anywhere}
.odyssey-data-settings header{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;border-bottom:1px solid var(--data-rule);padding:0 0 12px}
.odyssey-data-settings header>div{min-width:0;flex:1}
.odyssey-data-settings header p{margin-top:3px;color:var(--data-sub);text-wrap:pretty}
.odyssey-data-settings header+p{padding-top:12px}
.odyssey-data-settings button,.odyssey-data-settings select{
 box-sizing:border-box;min-width:0;min-height:32px;color:inherit;border:none;
 border-radius:5px;padding:5px 10px;font:inherit;cursor:pointer;background:var(--data-faint)
}
.odyssey-data-settings :is(button,select):focus-visible{outline:2px solid var(--data-accent);outline-offset:2px}
.odyssey-data-settings button.odyssey-data-close{
 display:grid;place-items:center;flex:0 0 32px;width:32px;height:32px;line-height:1;padding:0;
 margin:-4px -5px 0 0;background:transparent;color:var(--data-sub);font-size:19px
}
.odyssey-data-settings .odyssey-data-status{font-weight:590;line-height:20px;margin:12px 0 0}
.odyssey-data-settings .odyssey-data-error{color:var(--data-warning);margin-top:4px;font-size:12px}
.odyssey-data-settings label,.odyssey-data-settings .odyssey-source-row{
 display:flex;align-items:center;justify-content:space-between;gap:4px 12px;flex-wrap:wrap;margin-top:10px;color:var(--data-sub)
}
.odyssey-data-settings .odyssey-data-sources{
 margin-left:auto;min-width:0;max-width:100%;text-align:right;color:var(--data-value);overflow-wrap:anywhere
}
.odyssey-data-settings .odyssey-data-sources p+p{margin-top:3px}
.odyssey-data-settings select{appearance:none;color:var(--data-value,inherit);max-width:100%;padding-right:30px;margin-left:auto;
 background-image:var(--data-select-chevron);background-repeat:no-repeat;background-position:right 10px center;background-size:12px 12px}
.odyssey-data-settings select.odyssey-data-source-select{width:auto;max-width:100%}
.odyssey-data-settings dl{
 display:grid;grid-template-columns:auto minmax(0,1fr);gap:5px 12px;
 margin:13px 0 0;padding:12px 0 0;border-top:1px solid var(--data-rule)
}
.odyssey-data-settings .odyssey-data-stamp{display:inline-block;max-width:100%}
.odyssey-data-settings dd{margin:0;min-width:0;text-align:right;overflow-wrap:anywhere;word-break:keep-all;text-wrap:balance}
.odyssey-data-help,.odyssey-data-settings dt{color:var(--data-sub)}
.odyssey-data-settings .odyssey-data-help{font-size:12px;line-height:1.55;margin-top:8px;text-wrap:pretty}
.odyssey-data-settings footer{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;margin-top:14px}
.odyssey-data-settings footer button{background:transparent;font-weight:540}
.odyssey-data-settings footer .odyssey-data-apply{color:var(--data-on-accent);background:var(--data-accent);padding-inline:13px}
.odyssey-data-settings :is(button,select):disabled{opacity:.5;cursor:default}
.odyssey-data-settings button:hover:not(:disabled){background:var(--data-rule)}
.odyssey-data-settings footer .odyssey-data-apply:hover:not(:disabled){background:color-mix(in srgb,var(--data-accent) 90%,black)}
@media(max-width:400px){
 .odyssey-data-settings{padding:14px}
 .odyssey-data-settings :is(label,.odyssey-source-row){gap:4px 8px}
 .odyssey-data-settings dl{gap:5px 8px}
}
@media(max-width:320px){
 .odyssey-data-settings{padding:12px}
 .odyssey-data-settings select{width:100%}
 .odyssey-data-settings footer{gap:4px}
 .odyssey-data-settings footer button{padding-inline:7px}
}
`
