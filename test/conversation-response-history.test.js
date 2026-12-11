import {it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {stripSessionFeedbackConversation} from '../scripts/lib/session-feedback-export.mjs'
const require=createRequire(import.meta.url)
const {conversationResponseHistory:fold,patchConversationResponseHistory:patch,stripConversationResponseHistory:strip}=require('../scripts/lib/conversation-response-history.mjs')
const text=(key,turn)=>({key,kind:'assistant-step',location:{turn:{turn}},data:{blocks:[{kind:'text',text:key}]}})
it('retains every public message and its position around actions and human input',()=>{
 const nodes=new Map(['a','b','c','d'].map(key=>[key,text(key,key==='d'?2:1)]))
 nodes.set('steer',{kind:'steering',location:{turn:{turn:1}}})
 const flow=[{kind:'node',key:'a'},{kind:'execution',key:'e1',turn:1,nodeKeys:['tool1']},{kind:'node',key:'b'},{kind:'node',key:'steer'},{kind:'execution',key:'e2',turn:1,nodeKeys:['tool2']},{kind:'node',key:'c'},{kind:'node',key:'d'}]
 expect(fold(flow,nodes,null)).toEqual(flow)
 expect(fold(flow,nodes,1)).toEqual(flow)
})
it('preserves the first streamed clause without inserting a timing row',()=>{
 const nodes=new Map([['a',text('a',1)]]),flow=[{kind:'node',key:'a'},{kind:'execution',key:'e1',turn:1,nodeKeys:['tool1'],running:true}]
 expect(fold(flow,nodes,1)).toEqual(flow)
})
it('installs and reverses the exact history layer without accepting altered patch bytes',()=>{
 const raw=readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8')
 const base=strip(stripSessionFeedbackConversation(raw)),next=patch(base)
 expect(strip(next)).toBe(base);expect(patch(next)).toBe(next)
 expect(()=>strip(next.replace('min-height:22px','min-height:42px'))).toThrow(/drifted/)
 expect(()=>strip(next+'\n/* ework:conversation-response-history:v1 */')).toThrow(/drifted/)
})

it('keeps silent goal rounds bounded by goal identity, public progress, human input and terminal errors',()=>{
 const nodes=new Map(),flow=[]
 function add(turn,goalId,round,options={}){
  const put=(kind,key,data)=>{nodes.set(key,{kind,key,location:{kind:'step',turn:{turn}},data});return key}
  const input=put(goalId?'context':'user','input-'+turn, {source:goalId?{kind:'goal',goalId,round}:{kind:'user'}})
  if(!goalId)flow.push({kind:'node',key:input})
  const nodeKeys=goalId?[input]:[]
  if(options.tool)nodeKeys.push(put('tool-call','tool-'+turn,{root:{kind:'tool-result',isError:options.tool==='error'}}))
  if(options.tool)nodeKeys.push('tool-'+turn)
  flow.push({kind:'execution',key:'group-'+turn,turn,running:turn===9,nodeKeys})
  if(options.reply)flow.push({kind:'node',key:put('assistant-step','reply-'+turn,{blocks:[{kind:'text',text:options.reply}]})})
  if(options.error)flow.push({kind:'node',key:put('turn-error','error-'+turn,{message:'真实模型错误'})})
 }
 add(1,'a',1);add(2,'a',2,{tool:'done'});add(3,'b',1,{tool:'error'})
 add(4,'b',2,{reply:'公开阶段回复'});add(5,'b',3,{error:true});add(6,undefined,undefined,{tool:'done'})
 add(7,'b',4);add(8,'b',5);add(9,'b',6)
 const result=fold(flow,nodes,9)
 expect(result.map(row=>row.key)).toEqual(['group-2','group-3','reply-4','error-5','input-6','group-6','group-9'])
 expect(result[0].nodeKeys).toEqual(['tool-2'])
 expect(result[1].nodeKeys).toEqual(['tool-3'])
 expect(result.at(-1)).toMatchObject({running:true,goalRound:6,nodeKeys:[]})
})

it('preserves real tool positions and visible failures in a goal with multiple public steps',()=>{
 const turn=4,location={turn:{turn}}
 const nodes=new Map([
  ['input',{kind:'context',location,data:{source:{kind:'goal',goalId:'task',round:60}}}],
  ['a',text('a',turn)],['b',text('b',turn)],['read',{kind:'tool-call',location,data:{root:{isError:true}}}],
  ['write',{kind:'tool-call',location,data:{root:{}}}],['pause',{kind:'turn-error',location,data:{message:'连接中断'}}]
 ])
 const flow=[{kind:'execution',turn,key:'context',nodeKeys:['input']},{kind:'node',key:'a'},
  {kind:'execution',turn,key:'first',nodeKeys:['read']},{kind:'node',key:'b'},
  {kind:'execution',turn,key:'second',nodeKeys:['write']},{kind:'node',key:'pause'}]
 expect(fold(flow,nodes,null).map(row=>row.key)).toEqual(['a','first','b','second','pause'])
})

it.each(['aborted','cancelled','error','blocked'])('keeps the durable terminal goal record when a silent run ends as %s',reason=>{
 const turn=7,location={turn:{turn,end:{data:{reason:{kind:reason}}}}}
 const nodes=new Map([
  ['goal',{kind:'context',location,data:{source:{kind:'goal',goalId:'audit',round:47}}}],
  ['tail',{kind:'turn-tail',location,data:{turn}}]
 ])
 const flow=[{kind:'execution',key:'goal-actions',turn,nodeKeys:['goal']},{kind:'node',key:'tail'}]
 expect(fold(flow,nodes,null)).toEqual([flow[1]])
})
