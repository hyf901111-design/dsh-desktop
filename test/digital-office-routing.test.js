import { afterEach, it, expect } from 'vitest'
import { officeFixture } from './digital-office-fixture'
import { contributionTurns, meetingEnd, specifiedAgenda, unitBudget } from '../packages/digital-efund/tools/checks.mjs'
import { contributionIssue, scheduleReview } from '../packages/digital-efund/tools/review.mjs'
import { messageFor, reportInput, revise } from '../packages/digital-efund/tools/meeting.mjs'
import { route, interpretDecision } from '../packages/digital-efund/tools/routing.mjs'
import { mentions, memberName } from '../packages/digital-efund/tools/address.mjs'
import { chatTurn } from '../packages/digital-efund/src/collaboration'
import { transcript } from '../packages/digital-efund/src/minutes'

const roster = Array.from({length:17},(_,i)=>({name:'同事'+i+'的数字分身',owner:'同事'+i,id:'p'+i,mine:i===0}))
const decide = (text,options={}) => route({roster,text,source:'broadcast',jobs:[],random:()=>0,...options})
it('publishes once to 17 local seats, requests one other speaker, prefers continuity and skips busy peers',()=>{
  const first=decide('大家好')
  expect(first.audience).toHaveLength(17)
  expect(first.agents).toEqual([roster[1]])
  expect(decide('大家好',{random:()=>.999}).agents).toEqual([roster.at(-1)])
  const job={...first,created:1,parts:[{agent:roster[1],status:'answered',answer:'你好'}]}
  const next=(text)=>decide(text,{jobs:[job]}).agents[0]
  expect(next('给个建议')).toEqual(roster[2])
  expect(next('继续')).toEqual(roster[1])
  expect(decide('继续',{jobs:[job]}).context).toContain('上次你的回应：你好')
  expect(decide('@同事2 继续',{jobs:[job]}).context).toBeUndefined()
  job.parts[0].status='waiting'
  expect(next('继续')).toEqual(roster[2])
  expect(decide('开会讨论').agents).toHaveLength(3)
  expect(decide('分工检查').agents).toEqual(roster.slice(1,4))
  expect(decide('无需回复').agents).toEqual([])
  expect(decide('仅通知',{roster:roster.slice(0,1)}).agents).toHaveLength(0)
})

it('posts ordinary speech with no reply work when alone or when everyone else is busy',()=>{
  const solo = roster.slice(0,1)
  for (const text of ['大家好','开会讨论下周安排','一起整理资料']) {
    const message = decide(text,{roster:solo})
    expect(message).toMatchObject({intent:'broadcast',mode:'same',agents:[],audience:['p0'],body:text})
    expect(chatTurn({...message,parts:[]})).toBe(true)
  }
  const pair = roster.slice(0,2)
  const busy = {roster:pair,jobs:[{parts:[{agent:pair[1],status:'waiting'}]}]}
  expect(decide('在吗？',busy)).toMatchObject({intent:'broadcast',agents:[],audience:['p0','p1']})
  expect(decide('@同事1 在吗？',busy).agents).toEqual([pair[1]])
  expect(decide('@自己 帮我想一想',{roster:solo}).agents).toEqual(solo)
  expect(()=>decide('@同事1 在吗？',{roster:solo})).toThrow(/成员/)
  expect(()=>decide('大家好',{roster:[]})).toThrow(/你的数字分身/)
})

it('chooses the delivery path from the current meeting comment without inheriting a prior chat room',()=>{
  const {agents,...begin}=decide('@同事1 @同事2 开会讨论分工')
  const meeting={...begin,parts:agents.map(agent=>({agent,brief:'',to:{room:agent.id},status:'answered'}))}
  expect(meeting.intent).toBe('mention')
  revise(meeting,{revision:0,text:'请把截止日期改到周五',approveMeeting:true},roster)
  expect(meeting.intent).toBe('broadcast')
  expect(meeting.parts.every(p=>!p.to)).toBe(true)
  expect(meeting.past[0].parts.map(p=>p.to.room)).toEqual(['p1','p2'])
  revise(meeting,{revision:1,text:'@同事2 单独核对预算',approveMeeting:true},roster)
  expect(meeting.intent).toBe('mention')
  expect(meeting.parts.map(p=>p.agent.id)).toEqual(['p2'])
})

it('resolves only exact roster addresses, including duplicate names, IME punctuation and mixed email',()=>{
  expect(decide('请＠同事1 和 @同事11的数字分身，发送到 dev@example.com @同事1').agents)
    .toEqual([roster[1],roster[11]])
  expect(decide('@同事2 帮忙',{source:'team'}).body).toBe('帮忙')
  expect(()=>decide('@同事2 @不在名单 任务')).toThrow(/成员/)
  expect(()=>decide('@同事2 任务',{members:['p1']})).toThrow(/变化/)
  const people=[...roster,{...roster[2],id:'duplicate'}]
  expect(mentions('@同事2的数字分身 请帮忙',people).error).toMatch(/同名/)
  expect(mentions('@'+memberName(roster[2],people)+' 帮忙',people).ids).toEqual(['p2'])
  expect(decide('＠自己 请联系同事').intent).toBe('delegate')
  expect(decide('@同事0的数字分身 保密，独立完成').helper).toBeUndefined()
  expect(decide('@我 @同事9 帮我问一下').helper.id).toBe('p9')
})
it('never publishes a private instruction or another session as context',()=>{
  const prev=decide('请大家明早来一趟')
  const jobs=[{...prev,parts:[],officeSession:'one'},{intent:'delegate',body:'私密任务',parts:[],officeSession:'one'}]
  expect(decide('刚才的广播是什么',{jobs,officeSession:'one'}).context).toBe(prev.body)
  expect(decide('刚才的广播是什么',{jobs,officeSession:'two'}).context).toBeUndefined()
  expect(decide('@自己 继续',{jobs,officeSession:'one'}).context).toBeUndefined()
  expect(decide('你好',{jobs,officeSession:'one'}).context).toBeUndefined()
})
it('does not forward untrusted JSON, echoes, addresses, secrets, or unapproved questions',()=>{
  const job={body:'复核场地方案',help:true,helper:roster[1]}
  for(const question of ['复核场地方案？','场地','@另一位 转发','请核对验证码','x'.repeat(201),'请看 https://example.com',{}])
    expect(interpretDecision(JSON.stringify({reply:'收到',question}),job).question).toBeUndefined()
  expect(interpretDecision('{"reply":',job).question).toBeUndefined()
  expect(interpretDecision('{"question":"请问还有多少座位？","reply":"收到"}',{...job,help:false}).question).toBeUndefined()
})
const services=[]
afterEach(()=>{ for(const lab of services.splice(0)) lab.service.dispose() })
async function start(){
  const lab=officeFixture()
  services.push(lab)
  const {version}=(await lab.request({action:'attach'})).body
  const plan=async (text,opts={})=>{
    const r=await lab.request({action:'plan',target:'*',source:'broadcast',version,mode:'auto',text,auto:true,...opts})
    expect(r.status,JSON.stringify(r.body.error)).toBe(200)
    return r.body.plan
  }
  const send=async (p,allowHelp)=>{
    const r=await lab.request({action:'send',id:p.id,members:p.parts.map(p=>p.agent.id),allowHelp})
    expect(r.status,JSON.stringify(r.body.error)).toBe(200)
  }
  const latest=async ()=>(await lab.request({action:'status'})).body.jobs.at(-1)
  const post=(text,options={})=>lab.request({action:'post',text,version,fromVenue:'office',...options})
  return {...lab,plan,send,latest,post}
}
it('posts the visible text in one request and ignores renderer delivery overrides',async()=>{
  const lab=await start()
  const text='@翎风 请说明'
  const result=await lab.post(text,{members:['u0','u1'],source:'self',target:'u0',mode:'meeting',
    approveMeeting:true,auto:true,briefs:[{text:'不要发送此内容'}]})
  expect(result.status).toBe(200)
  expect(result.body.plan).toBeUndefined()
  expect(result.body.posted).toMatchObject({text})
  expect(await lab.latest()).toMatchObject({id:result.body.posted.id,intent:'mention',mode:'same',
    auto:false,parts:[{agent:{id:'u1'}}]})
  await expect.poll(()=>lab.delivered).toEqual(['请说明'])
  expect(lab.hosted).toHaveLength(0)
})
it('leaves no task behind on invalid mentions or when a venue or participant changed before delivery',async()=>{
  const lab=await start()
  expect((await lab.post('@未知 你好')).status).toBeGreaterThanOrEqual(400)
  expect((await lab.post('@小岚')).status).toBeGreaterThanOrEqual(400)
  expect((await lab.post('早上好',{fromVenue:'library'})).status).toBe(409)
  lab.people[0].organizationIds=['outside']
  expect((await lab.post('@小岚 早上好')).status).toBe(409)
  expect(await lab.latest()).toBeUndefined()
  expect(lab.delivered).toEqual([])
  expect(lab.hosted).toHaveLength(0)
})
it('keeps a private assignment unspoken and prevents a caller from adding another recipient',async()=>{
  const lab=await start()
  const result=await lab.post('@自己 帮我归纳今天的想法',{allowHelp:true,members:['reader','u0']})
  expect(result.status).toBe(200)
  expect(result.body.posted.text).toBe('')
  expect(await lab.latest()).toMatchObject({intent:'delegate',help:false,parts:[{agent:{id:'reader'}}]})
  await expect.poll(()=>lab.hosted.length).toBe(1)
  expect(lab.delivered).toEqual([])
})
it('does not start an extra model turn for public notices or ordinary multi-mentions',async()=>{
  const lab=await start()
  expect((await lab.post('明天下午两点开会，无需回复')).status).toBe(200)
  expect(await lab.latest()).toMatchObject({intent:'notice',parts:[]})
  expect((await lab.post('@小岚 @翎风 每人一句话。',{auto:true})).status).toBe(200)
  expect(await lab.latest()).toMatchObject({intent:'mention',auto:false})
  await expect.poll(()=>lab.delivered).toEqual(['每人一句话。','每人一句话。'])
  expect(lab.hosted).toHaveLength(0)
})
it('does not spend on a notice, draft, duplicate approval, or selector',async()=>{
  const lab=await start()
  const note=await lab.plan('仅通知，明天调休')
  expect(note.intent).toBe('notice')
  await lab.send(note)
  expect(lab.delivered).toEqual([])
  const ask=await lab.plan('大家早')
  expect(ask.parts).toHaveLength(1)
  expect(lab.delivered).toEqual([])
  await lab.send(ask)
  await lab.send(ask)
  await expect.poll(()=>lab.delivered).toEqual(['大家早'])
  expect(lab.hosted).toEqual([])
  expect((await lab.latest()).parts[0].agent.mine).toBe(false)
})
it('sends @only to the named peers, never to the speaker',async()=>{
  const lab=await start()
  const plan=await lab.plan('@翎风 请说明',{source:'team'})
  expect(plan.parts[0].agent.id).toBe('u1')
  await lab.send(plan)
  await expect.poll(()=>lab.delivered).toEqual(['请说明'])
  expect(lab.sceneTurns).toEqual([])
  expect(lab.routes).toContain('/contacts/assistant-chat')
  expect(lab.routes).toContain('/digital-office/messages')
  expect(lab.hosted).toEqual([])
})
it('keeps a multi-mention conversation in chat and does not infer a third answer from two introductions',async()=>{
  const lab=await start()
  const plan=await lab.plan('@小岚的数字分身 @翎风的数字分身 请各自介绍一下自己。')
  expect(plan).toMatchObject({intent:'mention',mode:'same',auto:false})
  expect(chatTurn(plan)).toBe(true)
  await lab.send(plan)
  await expect.poll(lab.latest,{timeout:6700}).toMatchObject({parts:[{status:'answered'},{status:'answered'}]})
  expect(lab.delivered).toEqual(['请各自介绍一下自己。','请各自介绍一下自己。'])
  const task=await lab.latest()
  expect(task.summary).toBeUndefined()
  expect(lab.hosted).toHaveLength(0)
  const show={...task,parts:task.parts.map((p,i)=>({...p,answer:i?'先到的一句':'后到的一句',arrival:2-i}))}
  const html=transcript(show,'discussion',true,true)
  expect(html.indexOf('先到的一句')).toBeGreaterThan(0)
  expect(html.indexOf('先到的一句')).toBeLessThan(html.indexOf('后到的一句'))
  expect(html).toContain('data-room="mention"')
  expect(html).not.toContain('交给同伴复核')
  expect(html).toContain('汇总回复')
  const earlier=transcript(show,'discussion',true,true,false,undefined,true)
  expect(earlier).toContain('后到的一句')
  expect(earlier).not.toContain('data-room=')
},9000)
it('keeps summaries for meetings and split work and allows explicit opt-in for separate replies',async()=>{
  const lab=await start()
  const question='@小岚 @翎风 请各自说两句'
  for(const mode of ['meeting','split']) {
    const work=await lab.plan(question,{mode})
    expect(work.auto).toBe(true)
    expect(chatTurn(work)).toBe(false)
    expect((await lab.plan(question,{mode,auto:false})).auto).toBe(false)
  }
  const opted=await lab.plan(question,{source:'team',mode:'same'})
  expect(opted.auto).toBe(false)
  lab.completions.push('两位的要点已汇总。')
  const sent=await lab.request({action:'send',id:opted.id,members:opted.parts.map(p=>p.agent.id),auto:true})
  expect(sent.status).toBe(200)
  await expect.poll(lab.latest,{timeout:6700}).toMatchObject({summary:'两位的要点已汇总。'})
  expect(lab.hosted).toHaveLength(1)
},9000)
it('uses the user’s own persona in private, makes only one model call if independent and cannot bypass permission',async()=>{
  const lab=await start()
  lab.completions.push(JSON.stringify({reply:'我独立整理了清单',question:'可以提供会议安排吗？'}))
  const plan=await lab.plan('@演练用户的数字分身 帮我整理清单')
  expect(plan.intent).toBe('delegate')
  expect(plan.parts.map(p=>p.agent.id)).toEqual(['reader'])
  await lab.send(plan,false)
  await expect.poll(lab.latest).toMatchObject({parts:[{answer:'我独立整理了清单'}]})
  expect(lab.hosted).toHaveLength(1)
  expect(lab.inference[0][0].content).toContain('private context')
  expect(lab.delivered).toEqual([])
  expect(lab.routes).not.toContain('/contacts/assistant-chat')
})
it('consults once with a rewritten question, records its real reply, then resolves as the user’s twin',async()=>{
  const lab=await start()
  lab.completions.push(JSON.stringify({reply:'我会核对人数。',question:'请帮忙核实大会议室能坐几人？'}),'建议选大会议室。')
  const plan=await lab.plan('@自己 @小岚 帮忙复核场地方案')
  expect(plan.help).toBe(true)
  expect(plan.helper.id).toBe('u0')
  await lab.send(plan,true)
  await expect.poll(lab.latest,{timeout:6500}).toMatchObject({summary:'建议选大会议室。'})
  expect(lab.hosted).toHaveLength(2)
  expect(lab.inference[1][0].content).toContain('private context')
  expect(lab.hosted[1]).toContain('会议反馈 u0')
  expect(lab.delivered).toEqual(['请帮忙核实大会议室能坐几人？'])
  expect((await lab.latest()).parts[1].consultation).toEqual(lab.delivered[0])
},8000)

it('quotes only the relevant public notice as material before the active question',()=>{
  const note=decide('仅通知，周五九点开会，不用回复')
  const task=decide('@同事1 刚才的通知，开会时间是什么？',{jobs:[{...note,parts:[]}]})
  const message=messageFor({...task,target:'*'}, {})
  expect(message).toContain(note.body)
  expect(message.endsWith(task.body)).toBe(true)
})
it('checks only unambiguous meeting times offline, without rewriting original replies',()=>{
  const text='周四下午三点开会，时长四十五分钟，请只回复结束时间。'
  expect(meetingEnd(text)?.end).toBe('15:45')
  expect(meetingEnd('例会09:59开始，持续十分钟，几点结束？')?.end).toBe('10:09')
  expect(meetingEnd('早上八点半开会，时长为三十分钟，几点结束？')?.end).toBe('09:00')
  for(const invalid of ['下午三点开会，时长约30分钟，几点结束？','23:55开会，时长35分钟，几点结束？',
    '三点开会，时长35分钟，几点结束？','上午十一点开会，时长30分钟或40分钟，几点结束？'])
    expect(meetingEnd(invalid)).toBeUndefined()
  const context=contributionTurns({source:'broadcast',mode:'same',text})[0]
  expect(contributionIssue(context,'16:45')).toContain('15:45')
  expect(contributionIssue(context,'15:45')).toBeUndefined()
  const task='产品演示日程，周一下午两点开始，讲解20分钟、问答10分钟，请核对每段起止时间。'
  expect(specifiedAgenda(task)?.parts.map(part=>part.display)).toEqual(['14:00–14:20','14:20–14:30'])
  expect(specifiedAgenda(task+'另有环节待定。')).toBeUndefined()
  expect(specifiedAgenda(task+'总时长40分钟。')).toBeUndefined()
})
it('checks amended meeting times against that round and keeps invented extensions out of the handoff', () => {
  const task = '请开会讨论一场产品演示的日程，周一下午两点开始，讲解20分钟、问答10分钟，请核对每段起止时间，给出最终时间表。'
  const change = '调整一下，周一下午两点开始不变，讲解改为15分钟，问答也改为15分钟。请按新时长汇总时间表。'
  const wrong = '环节顺序：开场（14:00-14:02）→ 讲解（14:02-14:17）→ 问答（14:17-14:32）→ 结束（14:32-14:35）。依据：按发起人新要求，讲解15分钟，问答15分钟，总时长30分钟，起止时间核对无误。'
  const original = '讲解 14:00–14:20，问答 14:20–14:30。'
  const corrected = '讲解 14:00–14:15，问答 14:15–14:30。'
  const job = {
    mode: 'meeting', text: task, interventions: [{ text: change, revision: 1 }, { text: '', revision: 2 }],
    parts: [{ answer: wrong, brief: '复核日程' }, { answer: corrected, brief: '列出时间' }],
  }
  const [before, revised, reassigned] = contributionTurns(job)
  expect(contributionIssue(before, original)).toBeUndefined()
  expect(contributionIssue(revised, original)).toContain('14:00–14:15')
  expect(contributionIssue(reassigned, wrong)).toContain('14:00–14:30')
  expect(contributionIssue(reassigned, '问答 14:15–14:30')).toBeUndefined()
  expect(contributionIssue(reassigned, '讲解 2:00–2:15，问答 2:15–2:30。')).toBeUndefined()
  expect(scheduleReview(job, wrong).join('')).toContain('14:00–14:30')
  expect(scheduleReview(job, corrected)).toEqual([])
  const report = reportInput(job)
  expect(report.calculated).toContain('讲解 14:00–14:15')
  expect(report.contributions[0].answer).not.toContain('14:35')
  expect(report.contributions[1].answer).toContain('14:15–14:30')
  expect(job.parts[0].answer).toBe(wrong)
  for (const text of [
    change.replace('问答也改为15分钟', '问答待定'),
    change.replace('问答也改为', '休息也改为'),
    change.replace('周一下午两点开始不变，', ''),
    change.replace('讲解改为', '讲解延长'),
    change.replace('下午两点', '两点'),
    change.replace('15分钟。', '15分钟，另外预留5分钟。'),
  ]) expect(contributionTurns({ text: task, interventions: [{ text }] }).at(-1).agenda).toBeUndefined()
})
it('does not present model claims as completed external actions',()=>{
  for(const output of ['已向对方咨询。', '{"reply":"我已经联系同事","question":""}', '{"reply":"根据他的回复，已确认。"}'])
    expect(interpretDecision(output,{help:false}).answer).toContain('没有联系其他人')
  expect(interpretDecision('已收到，请继续。',{help:false}).answer).toBe('已收到，请继续。')
  const job={help:true,consult:true,helper:roster[1],body:'请询问餐费总额。'}
  expect(interpretDecision('已联系成本核算席，正在等反馈。',job).question).toBeUndefined()
  expect(interpretDecision('18人每人35元的总餐费是多少？问？',job).question).toBe('18人每人35元的总餐费是多少？')
  expect(interpretDecision('总餐费是多少？有哪些人参加？',job).question).toBeUndefined()
})
it('asks the explicitly approved colleague once without exposing private profile details in the rewrite',async()=>{
  const lab=await start()
  lab.completions.push('每人35元，18人的总餐费是多少？','总额630元，余70元。')
  const plan=await lab.plan('@自己 @小岚 请先向小岚咨询18人的总餐费，每人35元。然后告诉我预算700元还剩多少。')
  expect(plan.consult).toBe(true)
  await lab.send(plan,true)
  await expect.poll(lab.latest,{timeout:6500}).toMatchObject({summary:'总额630元，余70元。'})
  expect(lab.inference[0][0].content).not.toContain('private context')
  expect(lab.inference[0]).toHaveLength(2)
  expect(lab.delivered).toEqual(['每人35元，18人的总餐费是多少？'])
  expect(JSON.parse(lab.hosted[1]).calculated).toBe('总费用 630 元，预算余额 70 元。')
  expect(lab.delivered[0]).not.toContain('700')
  expect(lab.inference[1][0].content).toContain('private context')
},8000)
it('requires approval even when explicitly asking the twin to consult a colleague',async()=>{
  const lab=await start()
  lab.completions.push('{"reply":"我独立核算。","question":"需要多少费用？"}')
  const plan=await lab.plan('@自己 @小岚 请向小岚咨询每人餐费。')
  expect(plan.consult).toBe(true)
  await lab.send(plan,false)
  await expect.poll(lab.latest).toMatchObject({parts:[{answer:'我独立核算。'}]})
  expect(lab.delivered).toEqual([])
  expect(lab.hosted).toHaveLength(1)
})

it('distinguishes arranging or asking about a meeting from actually starting one',()=>{
  for(const question of ['刚才说几点开会？','周三上午九点开会，记得带电脑。','开会时间是什么？',
    '这两个部门如何协作？','请不要开会讨论，直接给一个建议。','无需分工，请独立完成。'])
    expect(decide(question).agents).toHaveLength(1)
  for(const request of ['开会讨论','请大家一起开会','开个会商量下周安排','一起讨论一下预算'])
    expect(decide(request).mode).toBe('meeting')
  expect(decide('请不要开会',{mode:'meeting'}).mode).toBe('meeting')
  expect(decide('@自己 请你自行决定是否需要联系同事').consult).toBe(false)
  expect(decide('@自己 请先向同事9咨询申报要求').helper.id).toBe('p9')
})

it('verifies only a single price and quantity in matching units in the final private calculation',()=>{
  expect(unitBudget('每人餐费35元，18人，预算700元还剩多少？')).toMatchObject({cost:630,remainder:70})
  expect(unitBudget('每件单价0.1元，共3件，总预算1元，余额？')).toMatchObject({cost:.3,remainder:.7})
  expect(unitBudget('12份，每份22.50元，总预算250元，问总价。')?.calculation).toContain('超出预算 20 元')
  for (const request of ['每人80元、12份、预算1200元，剩余多少？','每人餐费35元，18人打折，预算700元还剩多少？',
    '每人餐费35元，约18人，预算700元还剩多少？','每人餐费35元，18人，另有场地费，预算700元还剩多少？',
    '每人餐费35元，18人，预算700元要留100元，余额多少？','18人，每人每天30元，总预算500元还剩多少？',
    '18人，每人1.333元，预算50元还剩多少？','单价每件3元，4.5件，预算30元还剩多少？'])
    expect(unitBudget(request),request).toBeUndefined()
})
