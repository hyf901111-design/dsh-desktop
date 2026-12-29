import { expect, it } from 'vitest'
import { officeFixture } from './digital-office-fixture'

const organization = {id:'second', name:'同一个组织'}
const occupant = {id:'u3', owner:'同事', character:'helen', lot:102, profile:'private', mine:true}
const plan = {organizations:[organization],organization,homes:[occupant]}
const share = 'e'.repeat(32)

it('limits home and study calls to the current account and a single validated organization', async () => {
  const f = officeFixture()
  const paths: string[]=[]
  f.account.messagingRequest = async (path, init) => {
    expect(init.method).toBe('GET')
    expect(init.cache).toBe('no-store')
    paths.push(path)
    if (path.includes('resident=u3')) return Response.json({mine:false,shares:[share], path:'/private/file'})
    if (path.includes('resident=reader')) return Response.json({mine:true,shares:[]})
    if (path.includes('org=other')) return Response.json(plan)
    if (path.includes('org=gone')) return new Response(null,{status:403})
    return Response.json(plan)
  }
  try {
    for (const input of [
      {action:'homes', org:'bad/param'}, {action:'homes', resident:'u3'}, {action:'study-catalog',resident:'u3'},
      {action:'study-catalog', org:'second'}, {action:'study-catalog',org:'second',resident:'u3&resident=other'},
    ]) expect((await f.request(input)).status).toBe(400)
    expect(paths).toEqual([])
    expect((await f.request({action:'homes'})).body.homes).toEqual([
      {id:'u3',owner:'同事',name:'同事的数字分身',character:'helen',lot:102,mine:false}
    ])
    const map = await f.request({action:'homes',org:'second',viewer:{id:'u3'}})
    expect(map.status).toBe(200)
    expect(map.body.viewer).toEqual({id:'reader',character:'athena'})
    expect((await f.request({action:'study-catalog',org:'second',resident:'u3'})).body).toEqual({mine:false,shares:[share]})
    expect((await f.request({action:'study-catalog',org:'second',resident:'reader'})).body).toEqual({mine:true,shares:[]})
    expect(paths).toEqual(['/digital-office/homes','/digital-office/homes?org=second',
      '/digital-office/homes?org=second&resident=u3','/digital-office/homes?org=second&resident=reader'])
    expect((await f.request({action:'homes',org:'other'})).status).toBe(502)
    expect((await f.request({action:'homes',org:'gone'})).status).toBe(403)
    f.account.authenticated = false
    expect((await f.request({action:'homes'})).status).toBe(401)
    expect(f.delivered).toEqual([])
  } finally { f.service.dispose() }
})

it('discards an inconsistent map and an old response during a change of account',async()=>{
  const f = officeFixture()
  let body:unknown = {...plan,homes:[occupant,{...occupant,id:'u2'}]}
  f.account.messagingRequest = async () => Response.json(body)
  try {
    expect((await f.request({action:'homes'})).status).toBe(502)
    body = {organizations:[],homes:[]}
    expect((await f.request({action:'homes'})).body).toEqual({
      organizations: [], homes: [], viewer: {id:'reader',character:'athena'},
    })
    body={organizations:[],homes:[{...occupant,lot:1}]}
    expect((await f.request({action:'homes'})).status).toBe(502)
    body={organizations:[],homes:[{...occupant,id:'reader',lot:1,blueprint:1}]}
    expect((await f.request({action:'homes'})).body.homes).toMatchObject([{id:'reader',mine:true,blueprint:1}])
    body={...plan,homes:[{...occupant,blueprint:-1}]}
    expect((await f.request({action:'homes'})).status).toBe(502)
    f.account.messagingRequest = async () => { f.account.generation++; return Response.json(plan) }
    expect((await f.request({action:'homes'})).status).toBe(401)
  } finally { f.service.dispose() }
})

it('保安问询绑定当前账号，不转发模型参数、目录或历史，不接受错配的回答及重复门牌', async()=>{
  const f=officeFixture()
  const prompt={action:'ask-guard',org:'second',text:'谁住在这里？',previous:'请问一下',lastLot:2}
  let count=0
  let edits:Record<string,unknown>={}
  const targets=[{id:'u3',lot:102}]
  f.account.messagingRequest=async(path,init)=>{
    expect(path).toBe('/digital-office/guard')
    expect(init.method).toBe('POST')
    count++
    const {id,...body}=JSON.parse(String(init.body))
    expect(id).toMatch(/^[\da-f-]{36}$/)
    expect(body).toEqual({org:prompt.org,text:prompt.text,previous:prompt.previous,lastLot:2})
    return Response.json({id,model:'deepseek-v4.1-flash',text:'请看这里。',targets:[{...targets[0],phone:'private'}],system:'private',...edits})
  }
  try{
    for(const patch of [{org:'bad?'},{text:' '},{previous:8},{lastLot:0},{model:'other'},{targets}]){
      expect((await f.request({...prompt,...patch})).status).toBe(400)
    }
    expect(count).toBe(0)
    expect((await f.request(prompt))).toEqual({status:200,body:{model:'deepseek-v4.1-flash',text:'请看这里。',targets}})
    edits={model:null}
    expect((await f.request(prompt)).status).toBe(200)
    for(const patch of [{id:'other'},{model:'unknown'},{text:'\u202etest'},{targets:[...targets,...targets]},{targets:[{id:'x',lot:-1}]}]) {
      edits=patch
      expect((await f.request(prompt)).status).toBe(502)
    }
    f.account.messagingRequest=async()=>{f.account.generation++;return Response.json({})}
    expect((await f.request(prompt)).status).toBe(401)
    expect(f.delivered).toEqual([])
  }finally{f.service.dispose()}
})

it('只展示未占用的合法地块，个人住宅也可自主选择位置', async () => {
  const f = officeFixture()
  let body: unknown
  f.account.messagingRequest = async () => Response.json(body)
  const read = () => f.request({ action:'homes' })
  try {
    for (const vacantLots of [[102], [0], [3, 3], [4, 3], [1.5], ['4'], null]) {
      body = {...plan, vacantLots}
      expect((await read()).status).toBe(502)
    }
    body = {...plan, vacantLots:[1, 2, 121]}
    expect((await read()).body.vacantLots).toEqual([1, 2, 121])
    body = {organizations:[],homes:[],vacantLots:[1,1200001,1200012]}
    expect((await read()).body.vacantLots).toEqual([1,1200001,1200012])
    body = {organizations:[],homes:[],vacantLots:[1200013,1200288]}
    expect((await read()).body.vacantLots).toEqual([1200013,1200288])
    body = {organizations:[],homes:[],vacantLots:[1200289]}
    expect((await read()).status).toBe(502)
    body = {organizations:[],homes:[],vacantLots:[121]}
    expect((await read()).status).toBe(502)
    const mine = [{...occupant, id:'reader', lot:87}]
    body = {organizations:[],homes:mine,vacantLots:[1]}
    expect((await read()).status).toBe(502)
    body = {organizations:[],homes:mine,vacantLots:[]}
    expect((await read()).body.homes).toMatchObject([{mine:true,lot:87}])
  } finally { f.service.dispose() }
})

it('建房请求仅发送选中的组织和地块，拒绝伪造身份、错误回执和过期会话', async () => {
  const f = officeFixture()
  const cmd = {action:'build-home', org:organization.id, lot:87}
  const calls: unknown[] = []
  let reply = () => Response.json({lot:87, private:'omit'})
  f.account.messagingRequest = async (path, init) => {
    expect(path).toBe('/digital-office/build')
    expect(init.method).toBe('POST')
    calls.push(JSON.parse(String(init.body)))
    return reply()
  }
  try {
    for (const invalid of [{lot:0}, {lot:'87'}, {org:'a/b'}, {lot:1.5}, {resident:'other'}, {org:undefined, lot:121}])
      expect((await f.request({...cmd,...invalid})).status).toBe(400)
    expect(calls).toHaveLength(0)
    expect(await f.request(cmd)).toEqual({status:200,body:{lot:87}})
    expect((await f.request({action:cmd.action,lot:87})).status).toBe(200)
    expect(calls).toEqual([{org:organization.id,lot:87}, {lot:87}])
    reply = () => Response.json({lot:86})
    expect((await f.request(cmd)).status).toBe(502)
    reply = () => new Response(null, {status:409})
    expect((await f.request(cmd)).status).toBe(409)
    reply = () => { f.account.generation++; return Response.json({lot:87}) }
    expect((await f.request(cmd)).status).toBe(401)
  } finally { f.service.dispose() }
})

it('只缓存当前组织刚核验的住宅，访客只能收到陈列中的荣誉，账户变更时舍弃旧结果', async () => {
  const f=officeFixture()
  const id='12345678-abcd-1234-1234-123456789012'
  const award={id,title:'年度协作奖',period:'2026',note:'',kind:'cup'}
  const floor={pieces:[{kind:'cabinet',x:9,y:0,turn:0}],display:[{slot:1,grant:id}]}
  const row={...occupant,honorWall:true,look:{style:'bauhaus',room:'oak'},awards:[award],floor}
  const stamp='"'+'c'.repeat(64)+'"'
  const get=(patch={})=>f.request({action:'homes',org:organization.id,...patch})
  let body:unknown={...plan,homes:[row]}
  f.account.messagingRequest=async (_,init)=>new Headers(init.headers).has('if-none-match') ?
    new Response(null,{status:304,headers:{etag:stamp}}) : Response.json(body,{headers:{etag:stamp}})
  try{
    expect((await get()).body).toMatchObject({stamp,homes:[{look:row.look,awards:[award],interior:floor,mine:false}]})
    for (const flag of [false, undefined]) {
      body = { ...plan, homes: [{ ...row, honorWall: flag }] }
      const guarded = (await get()).body
      expect(guarded).toMatchObject({ homes: [{ interior: { pieces: [], display: [] } }] })
      expect(JSON.stringify(guarded)).not.toContain(award.title)
    }
    body = { ...plan, homes: [row] }
    expect(await get({stamp})).toMatchObject({status:304,body:{viewer:{id:'reader',character:'athena'}}})
    expect((await get({stamp:'"invalid"'})).status).toBe(400)
    expect((await get({stamp:'"'+'f'.repeat(64)+'"'})).status).toBe(502)
    for(const patch of [{honorWall:'yes'},{awards:undefined},{floor:undefined},{look:{style:'cedar'}},{floor:{...floor,pieces:[]}}]){
      body={...plan,homes:[{...row,...patch}]}
      expect((await get()).status).toBe(502)
    }
    body={...plan,homes:[row],awards:[award],closet:{version:1,owned:[]}}
    expect((await get()).status).toBe(502)
    body={...plan,homes:[{...row,id:'reader'}],awards:[award],closet:{version:1,owned:['office']}}
    expect((await get()).body).toMatchObject({awards:[award],closet:{version:1,owned:['office']}})
    f.account.messagingRequest=async()=>{f.account.generation++;return new Response(null,{status:304,headers:{etag:stamp}})}
    expect((await get({stamp})).status).toBe(401)
  }finally{f.service.dispose()}
})

it('限定房型、商品和房间方案，校验消费与保存回执',async()=>{
  const f=officeFixture()
  const home={org:organization.id,lot:24}
  const build={...home,action:'build-home',style:'timber'}
  const buy={...home,action:'decorate-home',version:3,price:20,sku:'concert'}
  const edit={...home,action:'furnish-home',version:4,floor:{pieces:[{kind:'piano',x:9,y:0,turn:1}],display:[]}}
  const sent:unknown[]=[]
  let receipt:any
  f.account.messagingRequest=async(path,init)=>{
    sent.push([path,JSON.parse(String(init.body))])
    return Response.json({...receipt,extra:true})
  }
  try{
    for(const input of [{...build,style:'office'},{...buy,price:1},{...buy,sku:'invalid'},{...buy,user:'other'},
      {...edit,version:-1},{...edit,floor:{}},{...edit,owner:'other'}])expect((await f.request(input)).status).toBe(400)
    expect(sent).toHaveLength(0)
    for(const [input,result,route] of [[build,{lot:24},'build'],[buy,{sku:'concert',spent:20},'decor'],[edit,{version:5},'floor']] as const){
      receipt=result
      expect(await f.request(input)).toEqual({status:200,body:result})
      const {action,...data}=input
      expect(sent.at(-1)).toEqual(['/digital-office/'+route,data])
      receipt={}
      expect((await f.request(input)).status).toBe(502)
    }
  }finally{f.service.dispose()}
})
