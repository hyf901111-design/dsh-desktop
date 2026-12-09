// Replay the same session protocol used by the goal round driver into the native
// conversation registry and history pager. No active application session is opened.
export async function goalReplay(runtime:any, register:any, publish:(state:any)=>void) {
 const ctx={get:()=>undefined,reflect:{provide(){}},effect:(fn:any)=>fn()??(()=>{})}
 const definitions=new runtime.ConversationEventRegistry(ctx), views=new runtime.ConversationViewRegistry(ctx)
 register({...ctx,conversationEvents:definitions,conversationViews:views})
 const ledger:any[]=[],start=Date.now()-226000,split=5
 let cursor=start,cut=0
 function event(type:string,data:any,surfaceOp?:string){ledger.push({seq:ledger.length,time:cursor++,type,data,...surfaceOp&&{surfaceOp}})}
 function message(id:string,source:any,text:string){event('user/message',{id,role:'user',source,content:[{type:'text',text}]},'append')}
 function result(turn:number,failed:boolean){
  const callId='tool-round-'+turn
  event('tool/call',{callId,name:'read_file',arguments:'{}',turn,step:1})
  event('tool/result',{turn,step:1,message:{id:'result-'+turn,role:'tool',source:{kind:'tool',callId},content:[{type:'tool-result',toolCallId:callId,toolName:'read_file',content:[{type:'text',text:failed?'模拟读取失败':'已读取'}],isError:failed}]}},'append')
 }
 for(let turn=1;turn<=14;turn++){
  if(turn===split)cut=ledger.length
  event('turn/start',{turn});event('step/start',{turn,step:1})
  if(turn===1||turn===2){
   message('human-'+turn,{kind:'user',rpcId:'rpc-'+turn},'人工请求 '+turn)
   result(turn,false)
   event('assistant/message',{turn,step:1,message:{id:'public-'+turn,role:'assistant',content:[{type:'text',text:'已完成用户请求 '+turn}]}},'append')
  }else{
   message('goal-'+turn,{kind:'goal',goalId:'fixture-goal',revision:1,round:turn-2},'private goal instructions')
   if(turn===4||turn===8)result(turn,turn===8)
   event('assistant/chunk',{turn,step:1,chunk:{type:'reasoning-delta',index:0,text:'private goal reasoning'}})
  }
  if(turn<14){
   cursor+=9000
   event('step/end',{turn,step:1});event('turn/end',{turn,reason:{kind:'completed'}})
  }
 }
 const histories:any[]=[]
 const session=new runtime.SessionRuntime(ctx,{sessions:{history:async({beforeSeq}:any)=>{
  histories.push(beforeSeq??null)
  const start=beforeSeq===undefined?cut:0,end=beforeSeq??ledger.length
  return {result:{ok:true,value:{events:ledger.slice(start,end).map(event=>({event})),hasMore:start>0}}}
 }}},{},{events:definitions,views}).manager.get('goal-replay')
 await session.open()
 const display=()=>{const snapshot=session.getSnapshot();publish({...snapshot,running:snapshot.chat.timeline.turns.get(14)?.status==='open'})}
 session.subscribe(display)
 display()
 return {
  older:async()=>{await session.loadOlder();display()},
  resync:async()=>{await session.resync();display()},
  progress:(phase:string)=>{
   // Feed actual live session events, then reopen the same durable history.
   const start=ledger.length, turn=14
   if(phase==='first'){
    event('assistant/chunk',{turn,step:1,chunk:{type:'text-delta',index:1,text:'先核对原始表格'}})
   }else if(phase==='tool'){
    event('assistant/message',{turn,step:1,message:{id:'goal-progress-first',role:'assistant',content:[
     {type:'reasoning',text:'private goal reasoning'},{type:'text',text:'先核对原始表格。'},
     {type:'tool-call',id:'tool-round-14',name:'read_file',arguments:'{}'}]}},'append')
    result(turn,false)
    event('step/end',{turn,step:1});event('step/start',{turn,step:2})
   }else if(phase==='next'){
    event('assistant/chunk',{turn,step:2,chunk:{type:'text-delta',index:0,text:'原表中有两处金额'}})
   }else if(phase==='finish'){
    event('assistant/message',{turn,step:2,message:{id:'goal-progress-last',role:'assistant',content:[{type:'text',text:'原表中有两处金额不同。'}]}},'append')
    event('step/end',{turn,step:2});event('turn/end',{turn,reason:{kind:'completed'}})
   }
   for(const frame of ledger.slice(start))session.acceptLiveEvent(frame)
   display()
  },
  histories,snapshot:()=>session.getSnapshot()
 }
}
