import { request } from 'node:https'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse } from 'yaml'
import { randomUUID } from 'node:crypto'
import WebSocket from 'ws'
import { gzipSync, gunzipSync } from 'node:zlib'
import protocol from '../../packages/odyssey-troy/raid-protocol.json'

const envName = 'VOLCENGINE_AGENT_PLAN_API_KEY'
const provider = 'https://ark.cn-beijing.volces.com/api/plan/v3'
type Fields = Record<string, unknown>
const object = (value: unknown): value is Fields => !!value && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown, max: number): value is string => typeof value === 'string' && !!value.trim() && value.length <= max
function ensure(condition: unknown): asserts condition {
  if (!condition) throw Error('夜袭请求无效')
}

export async function troyCredential(profile: string): Promise<string | undefined> {
  if (process.env[envName]) return process.env[envName]
  try {
    const read = async (file: string) => parse(await readFile(join(profile, file), 'utf8'), { maxAliasCount: 15 })
    const entry = (await read('settings.yaml'))?.['llm-pi-ai']?.providers?.['volcengine-agent-plan']
    if (entry?.baseURL !== provider || entry.apiKeyEnv !== envName) return
    const key = (await read('.credentials.yaml'))?.[envName]
    if (text(key, 4096)) return key
  } catch { /* A new profile can play with structured orders. */ }
}

// Only fixed service endpoints are used. Never follow redirects or return
// provider errors (which may include headers or account information).
async function post(url: string, headers: Record<string,string>, payload: unknown, signal: AbortSignal, limit: number) {
  return new Promise<string>((resolve, reject) => {
    const fail = () => reject(Error('夜袭服务暂不可用'))
    const req = request(url, {method:'POST', signal, headers:{'Content-Type':'application/json', ...headers}}, res => {
      res.on('error', fail)
      if (res.statusCode !== 200) { res.destroy(); fail(); return }
      const chunks: Buffer[] = []
      let bytes = 0
      res.on('data', (chunk: Buffer) => {
        bytes += chunk.length
        if (bytes > limit) { res.destroy(); fail(); return }
        chunks.push(chunk)
      })
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    })
    req.on('error', fail)
    req.end(JSON.stringify(payload))
  })
}

type Role = keyof typeof protocol.prompts
async function complete(key: string, role: Role, data: Fields, signal: AbortSignal): Promise<Fields> {
  const max = {planner:2350, roles:1000, review:2350, commander:2350, crew:250, sentry:250, dialogue:180, field:180, roster:90, pair:65}
  const body = {
    model:protocol.model, temperature:role==='dialogue'||role==='field' ? .78 : 0, max_tokens:max[role],
    thinking:{type:'disabled'}, response_format:{type:'json_object'},
    messages:[{role:'system',content:protocol.prompts[role]}, {role:'user',content:JSON.stringify(data)}]
  }
  const answer = JSON.parse(await post(provider+'/chat/completions',{Authorization:'Bearer '+key},body,signal,65536))
  const choice = answer?.choices?.[0]
  ensure(answer?.model === protocol.model && choice?.finish_reason === 'stop')
  const parsed: unknown = JSON.parse(choice.message.content)
  ensure(object(parsed))
  return parsed
}

function living(context: Fields) {
  const people = new Map<string,number>()
  const rows = object(context.城内) && context.城内.队员
  ensure(Array.isArray(rows) && rows.length <= 6)
  for (const row of rows) {
    ensure(Array.isArray(row) && typeof row[0] === 'number' && Number.isInteger(row[0]) &&
      row[0] > 0 && row[0] <= 6 && typeof row[1]==='string' && Object.hasOwn(protocol.cast,row[1]))
    people.set(row[1],row[0])
  }
  return {rows,people}
}

async function validateActors(key:string, input:string, context:Fields, stages:Fields[][], signal:AbortSignal) {
  const {rows, people} = living(context)
  const identify = (v:unknown) => typeof v==='number' ? v : typeof v==='string' ? people.get(v) : undefined
  if (stages.some(group=>group.some(t=>t.行动==='主动阵亡'))) {
    // The initial reply is never allowed to supply its own confirmation.
    ensure(stages.length===1)
    const check=await complete(key,'roster',{原话:input,发令人:context.发令人,仅存活角色:rows,
      上一队:object(context.上次指挥)?context.上次指挥.上队编号:undefined,选中:context.选中},signal)
    const ids=check.编号
    return Array.isArray(ids) && ids.every(id=>Number.isInteger(id)&&rows.some(row=>row[0]===id)) ? ids : []
  }
  for (const tasks of stages) {
    const seats=tasks.filter((t):t is Fields & {空间:Fields}=>object(t.空间)&&!!t.空间.挂点)
    const seat=seats[0]
    if (!seat) continue
    const first=identify(seat.对象),second=identify(seat.空间.参照)
    const names=[...people].filter(([,id])=>id===first||id===second).map(([name])=>name)
    if (names.length!==2 || new Set(seats.flatMap(s=>[identify(s.对象),identify(s.空间.参照)])).size!==2) continue
    const pair=await complete(key,'pair',{原话:input,两人:names},signal)
    const top=identify(pair.上面),base=identify(pair.下面)
    if (top===base || (top!==first&&top!==second) || (base!==first&&base!==second)) continue
    if (seats.length>1 && seats.some(s=>identify(s.对象)===top)) {
      for (const other of seats) if (identify(other.对象)!==top) tasks.splice(tasks.indexOf(other),1)
    } else if (top===second) {
      seat.对象=second;seat.空间.参照=first
      for (const task of tasks) if (task.行动!=='演绎'&&identify(task.对象)===second) task.对象=first
    }
  }
}

export async function troyInference(key: string, input: unknown, signal: AbortSignal) {
  ensure(object(input)&&object(input.战况)&&input.战况.场景==='夜袭特洛伊')
  const ctx=input.战况
  const role:Role = input.对白===true?(ctx.临场喊话===true?'field':'dialogue'):input.守军===true?'commander':
    input.小队===true?ctx.身份==='特洛伊守军'?'sentry':'crew':input.复盘!==undefined?'review':'planner'
  const data:Fields={战况:ctx}
  if (role==='planner'||role==='review') {
    ensure(text(input.玩家,256))
    if (role==='planner'&&ctx.分工分析===true) {
      const reading=await complete(key,'roles',{战况:ctx,玩家:input.玩家},signal)
      return {plan:{分工判读:reading}}
    }
    if (role==='review') { ensure(object(input.复盘)); data.复盘=input.复盘 }
    if (ctx.上次指挥) data.执行范围核对='所有命令来自奥德修斯。说他们、刚才那队用上队，其他人用其余。无主语默认部下。'
    if (role==='planner') data.核对=protocol.objective
    data.玩家=input.玩家
  }
  let result=await complete(key,role,data,signal)
  if (role==='dialogue'||role==='field') {
    ensure(typeof result.对白==='string'&&result.对白.length<=32)
    return {对白:result.对白.trim(),语气:result.语气,演法:text(result.演法,24)?result.演法:undefined,
      依据:Array.isArray(result.依据)?result.依据.slice(0,6):undefined,
      方案:ctx.允许请示&&Array.isArray(result.方案)?result.方案.slice(0,1):undefined}
  }
  if (role==='crew'||role==='sentry') {
    ensure(Array.isArray(ctx.可选)&&ctx.可选.length>0)
    if (!ctx.可选.includes(result.行动)) {
      signal.throwIfAborted()
      result=await complete(key,role,{...data,重新判断:'行动校验未通过，行动字段只能逐字选一个：'+JSON.stringify(ctx.可选)},signal)
    }
    ensure(ctx.可选.includes(result.行动))
    return {plan:result}
  }
  if (role==='planner'&&!Array.isArray(result.阶段)) {
    if (text(result.受阻,60)&&Object.keys(result).every(k=>k==='受阻'||k==='对象'))
      return {plan:{受阻:result.受阻,对象:Number.isInteger(result.对象)?result.对象:undefined}}
    if (result.忽略===true) return {plan:{忽略:true}}
    if (typeof result.查看==='string'&&['军令','战况','重新开始'].includes(result.查看)) return {plan:{查看:result.查看}}
    if (Array.isArray(ctx.可用口令)&&ctx.可用口令.includes(result.信号)) return {plan:{信号:result.信号}}
    if (object(ctx.城内)&&Array.isArray(ctx.城内.阵亡)&&ctx.城内.阵亡.some(v=>v.编号===result.已阵亡)) return {plan:{已阵亡:result.已阵亡}}
    if ([0,1,2].some(v=>v===result.选择))return {plan:{选择:result.选择}}
    ensure(Number.isInteger(result.回话)&&text(result.对白,60))
    return {plan:{回话:result.回话,对白:result.对白,方案:Array.isArray(result.方案)?result.方案.slice(0,2):[],
      依据:Array.isArray(result.依据)?result.依据.slice(0,6):undefined,
      语气:result.语气,演法:text(result.演法,24)?result.演法:undefined}}
  }
  ensure(Array.isArray(result.阶段)&&result.阶段.length<=4)
  const stages=result.阶段.map((part:unknown)=>{
    ensure(object(part)&&Array.isArray(part.任务)&&part.任务.length<=6&&part.任务.every(object))
    return part.任务 as Fields[]
  })
  const plan:Fields={阶段:result.阶段}
  if (role==='planner'&&typeof input.玩家==='string') {
    const confirmed=await validateActors(key,input.玩家,ctx,stages,signal)
    if (confirmed) plan.核对名单=confirmed
  } else ensure(!stages.some(group=>group.some(t=>t.行动==='主动阵亡')))
  return {plan,reason:role!=='planner'&&typeof result.说明==='string'?result.说明.slice(0,50):''}
}

export async function troySpeech(key: string, input: unknown, signal: AbortSignal) {
  ensure(object(input)&&text(input.对白,60)&&text(input.角色,12)&&text(input.语气,8))
  ensure(Object.hasOwn(protocol.cast,input.角色))
  const voice=protocol.cast[input.角色 as keyof typeof protocol.cast]
  ensure(Object.hasOwn(voice.styles,input.语气))
  const quiet=input.压低声音===true||input.语气==='低语'
  const style=quiet?voice.styles.低语:voice.styles[input.语气 as keyof typeof voice.styles]
  const direction=text(input.演法,24)?input.演法:''
  const cue=quiet
    ? (direction&&input.角色!=='奥德修斯'?direction+'。':'')+style.cue
    : (direction||style.cue)+'。'+voice.timbre+'。自然的真人说话音高，清亮有力。'
  const speech={req_params:{
    speaker:'zh_male_'+voice.speaker+'_uranus_bigtts', text:input.对白,
    audio_params:{format:'mp3',sample_rate:24000,speech_rate:style.rate},
    additions:JSON.stringify({context_texts:[cue],explicit_dialect:voice.accent||undefined})
  }}
  const raw=await post('https://openspeech.bytedance.com/api/v3/plan/tts/unidirectional',{
    'X-Api-Key':key,'X-Api-Request-Id':randomUUID(),'X-Api-Resource-Id':'seed-tts-2.0'
  },speech,signal,1500000)
  const parts:Buffer[]=[]
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    const frame=JSON.parse(line)
    ensure(frame.code===0||frame.code===20000000)
    if (typeof frame.data==='string'&&frame.data) parts.push(Buffer.from(frame.data,'base64'))
    if (frame.code===20000000&&parts.length) return new Uint8Array(Buffer.concat(parts))
  }
  throw Error('配音未完成')
}

function packet(kind:1|2, seq:number, bytes:Uint8Array, final=false) {
  const body=gzipSync(bytes), header=Buffer.alloc(12)
  header[0]=0x11
  header[1]=(kind<<4)|(final?3:1)
  header[2]=kind===1?0x11:1
  header.writeInt32BE(final?-seq:seq,4)
  header.writeUInt32BE(body.length,8)
  return Buffer.concat([header,body])
}

function decodeFrame(data: WebSocket.RawData) {
  ensure(Buffer.isBuffer(data)&&data.length>=8&&data[0]!>>4===1&&data[1]!>>4===9)
  const flags=data[1]!&15
  const start=4*(data[0]!&15)+(flags&1?4:0)
  ensure(start>=4&&start+4<=data.length&&data.readUInt32BE(start)===data.length-start-4)
  const bytes=data.subarray(start+4)
  const reply=JSON.parse((data[2]!&1?gunzipSync(bytes,{maxOutputLength:256000}):bytes).toString('utf8'))
  ensure(reply.code==null||reply.code===0||reply.code===20000000)
  return {done:!!(flags&2),line:reply.result?.text}
}

// The trusted compositor supplies mono 16 kHz, signed 16-bit PCM. No temporary
// files are needed, including when the voice button is turned off mid-phrase.
export function troyTranscribe(key:string, pcm:Uint8Array, signal:AbortSignal):Promise<string> {
  ensure(pcm instanceof Uint8Array&&pcm.byteLength>0&&pcm.byteLength<=384000&&pcm.byteLength%2===0)
  signal.throwIfAborted()
  const id=randomUUID()
  return new Promise((resolve,reject)=>{
    const socket=new WebSocket('wss://openspeech.bytedance.com/api/v3/plan/sauc/bigmodel_async',{
      headers:{'X-Api-Key':key,'X-Api-Resource-Id':'volc.seedasr.sauc.duration','X-Api-Connect-Id':id,
        'X-Api-Request-Id':id,'X-Api-Sequence':'-1'},
      perMessageDeflate:false,handshakeTimeout:5000,maxPayload:256000,followRedirects:false
    })
    let started=false,done=false,latest=''
    function finish(ok=false){
      if(done)return
      done=true
      signal.removeEventListener('abort',abort)
      if(socket.readyState!==WebSocket.CLOSED)socket.terminate()
      if(ok)resolve(latest.trim().slice(0,256))
      else reject(Error('语音转写中断'))
    }
    const abort=()=>finish(false)
    signal.addEventListener('abort',abort,{once:true})
    socket.once('error',abort)
    socket.once('close',abort)
    socket.once('open',()=>socket.send(packet(1,1,Buffer.from(JSON.stringify(protocol.asr)))))
    socket.on('message',data=>{
      if(done)return
      try{
        const {done:final,line}=decodeFrame(data)
        if(!started){
          started=true
          for(let n=0;n<pcm.length;n+=6400)
            socket.send(packet(2,2+n/6400,pcm.subarray(n,n+6400),n+6400>=pcm.length))
          return
        }
        if(typeof line==='string'&&line.trim())latest=line
        if(final)finish(true)
      }catch{finish()}
    })
  })
}
