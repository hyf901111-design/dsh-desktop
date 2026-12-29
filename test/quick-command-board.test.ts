import { it, expect, vi } from 'vitest'
import { randomInt } from 'node:crypto'
import {canvasIntent} from '../src/main/quick-command/canvas-intent'
import { ClientCapabilityService } from '../src/main/state/client-capability-service'
import { ClientInterface } from '../src/main/quick-command/client-interface'
import { interfaceCandidate } from '../src/main/quick-command/interface-intent'
import { createWorkHost } from '../src/main/quick-command/workspace-host'
import { DirectionEvidence, pairedInspection } from '../src/main/quick-command/interface-speech'
import { boardFixture } from './fixtures/siren-board'

function setup(){
  const board=boardFixture()
  const svc=new ClientCapabilityService({
    owner:()=> 'fixture',canRead:()=>true,canWrite:()=>true,scheduled:()=>false,
    window:vi.fn(),send:vi.fn(),canvasAvailable:()=>board.available,
    canvas:async(_id:string,method:string,args:object)=>board.request(method,args)
  })
  svc.bind({active:true,sessionId:'board',mode:'research'})
  const model=vi.fn(),navigate=vi.fn()
  const port=createWorkHost({capabilities:svc,model,undoPresentation:vi.fn()})
  const binding=port.current()!
  const client=new ClientInterface(async()=>({token:'r',surface:'research',facts:{page:'研究看板'},fields:{}}),navigate,()=>true,model,port)
  const run=(text:string,local=text,readOnly=false)=>client.run({text,local,readOnly,binding},new AbortController().signal,vi.fn())
  return {board,run,svc,model,navigate,client,binding}
}
it('pairs a paused selection with a complete spoken dimension and checks the live selection on write',async()=>{
  for(const [axis,attr] of [['高度','height'],['宽度','width']] as const){
    const {board,run,model}=setup()
    const n=randomInt(190,234)
    const a='现在选中那块卡，'+axis+'给我弄成'+n+'。'
    const b='现在选中的那块卡片'+axis+'给我弄成'+n
    for(const other of [b+'吗',b+'然后撤回',b+'先等等',b.replace('选中','要选中'),b.replace('现在','刚才'),b.replace('那块','这张'),
      b.replace('卡片','信用卡'),b.replace('那块','那两块'),b.replace(axis,axis==='高度'?'宽度':'高度'),
      b.replace('给我','别给我'),b.replace(String(n),String(n+2)),b.replace(String(n),String(n).split('').join('，')),
      '他说'+b,b+'行不行？',b+'厘米'])await run(a,other).catch(()=>undefined)
    await run(a,b,true).catch(()=>undefined)
    for(const ids of [[],['a','b']]){
      board.state.selection.selectedNodeIds=ids
      await run(a,b).catch(()=>undefined)
    }
    board.state.selection.selectedNodeIds=['b']
    for(const name of ['那块卡','现在选中','选中的那块卡片','那块卡的','当前卡片']){
      board.state.artifacts[0]!.title=name
      await run(a,b).catch(()=>undefined)
    }
    board.state.artifacts[0]!.title='本周汇总'
    expect(board.calls.some(c=>c.method==='apply')).toBe(false)
    await run(a,b)
    expect(board.state.artifacts.find(n=>n.id==='b')![attr]).toBe(n)
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
    expect(model).not.toHaveBeenCalled()
  }
})

it('confirms the current dimensions without sending a redundant write',async()=>{
  const {board,run,model}=setup()
  const before=structuredClone(board.state.artifacts)
  await run('把当前这张卡的宽度改成320像素','把当前这张卡片的宽度改成320像素。')
  await run('来把当前卡片的高度直接改成240吧','来吧，当前卡片的高度直接改成240吧！')
  expect(board.state.artifacts).toEqual(before)
  expect(board.calls.some(c=>c.method==='inspect')).toBe(true)
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
  expect(model).not.toHaveBeenCalled()
})

it('binds an abbreviated current card only to the single selected object and keeps both proposals literal',async()=>{
  for(const reverse of [true,false]){
    const {board,run,model}=setup()
    const name='补货跟踪'+randomInt(120,980)
    const w=randomInt(321,361)
    const rename='帮我把现在这个卡的标题改成'+name+'呗'
    const peer='帮我把现在这卡的标题改成'+name+'呗。'
    const pair=(x:string,y:string)=>reverse?run(y,x):run(x,y)
    await pair(rename,peer)
    expect(board.state.artifacts.find(n=>n.id==='b')!.title).toBe(name)
    await pair('把当前这张卡的宽度改成'+w+'像素','把当前这张卡片的宽度改成'+w+'像素。')
    expect(board.state.artifacts.find(n=>n.id==='b')!.width).toBe(w)
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(2)
    expect(model).not.toHaveBeenCalled()
  }
})

it('keeps the same corner across a paused pixel request and a pair of split measurements',async()=>{
  for(const [side,id] of [['左上','a'],['右上','b'],['左下','c'],['右下','d']] as const) {
    const {board,run,model}=setup()
    const w=randomInt(341,372),h=randomInt(262,292)
    const name='这'+side+'角啊，那张卡片帮我改成'
    const first=name+h+'像素高'
    const peer=first.replace('角','。角').replace('，','')
    const other=side.includes('上')?side.replace('上','下'):side.replace('下','上')
    const whole='嘿快把'+side+'那卡片的高度改成'+h+'宽度改成'+w+'吧'
    const split='黑，快把。'+side[0]+'。'+side[1]+'。那卡片。的。高度。改成'+h+'，宽度改成'+w+'吧。'
    for(const bad of [peer+'吗',peer.replace(side,other),peer.replace('像素',''),peer.replace('高','宽'),
      peer.replace(String(h),String(h).split('').join('。')),peer+'再改标题',peer.replace('帮我','别')])
      await run(first,bad).catch(()=>undefined)
    for(const bad of ['他说'+split,split.replace('改成','不改成'),split.replace('宽度','高度'),
      split.replace(String(w),String(w+1)),split.replace(String(h),String(h).split('').join(',')),
      split.replace('吧。','倍。'),split.replace('吧。','吗？'),split+'再删掉它',split.replace('把。','看。')])
      await run(whole,bad).catch(()=>undefined)
    await run(split,split).catch(()=>undefined)
    await run(split,' 黑'+whole.slice(1)).catch(()=>undefined)
    // Even a fully agreed request must still fit the current board.
    if (id==='a') await run(split.replace(String(h),'530'),whole.replace(String(h),'530')).catch(()=>undefined)
    expect(board.calls.some(c=>c.method==='apply')).toBe(false)
    await run(peer,first.replace('，',''))
    expect(board.state.artifacts.find(n=>n.id===id)!.height).toBe(h)
    await run(split,whole)
    expect(board.state.artifacts.find(n=>n.id===id)).toMatchObject({width:w,height:h})
    for(const title of [side+'那卡片','快把'+side,'黑快把'+side,'这'+side+'角']){
      board.state.artifacts.find(n=>n.id!==id)!.title=title
      const height=String(h+12)
      if(title.startsWith('这'))await run(first.replace(String(h),height),peer.replace(String(h),height)).catch(()=>undefined)
      else await run(split.replace(String(h),height),whole.replace(String(h),height)).catch(()=>undefined)
    }
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(2)
    expect(model).not.toHaveBeenCalled()
  }
})

it('matches an addressed selection on both readings without swallowing its title or a second instruction',async()=>{
  const {board,run,model}=setup()
  const input='小助手，把现在这张卡的标题改成流转清单呗'
  const peer=input.replace('，','。')
  for(const other of [peer.replace('现在','之前'),peer.replace('流转','库存'),peer.replace('小助手','我说'),
    peer.replace('小助手。',''),peer+'算了',peer+'再把第一张改了',peer+'吗？']){
    await run(input,other).catch(()=>undefined)
  }
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
  await run(input,peer)
  expect(board.state.artifacts.find(n=>n.id==='b')!.title).toBe('流转清单')
  const h=randomInt(268,307)
  const size='来把当前卡片的高度直接改成'+h+'吧'
  await run(size,size.replace('来','来，'))
  expect(board.state.artifacts.find(n=>n.id==='b')!.height).toBe(h)
  for(const title of ['小助手','助手把现在','现在这张卡','当前卡片']) {
    board.state.artifacts[0]!.title=title
    await run(input.replace('流转','回访'),peer.replace('流转','回访')).catch(()=>undefined)
  }
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(2)
  expect(model).not.toHaveBeenCalled()
})

it('requires the imperative and exact dimensions across a clipped opening before 当前卡片',async()=>{
  const {board,run,model}=setup()
  const h=randomInt(241,278)
  const clear='来把当前卡片的高度直接改成'+h+'吧'
  const second='来吧，当前卡片的高度直接改成'+h+'吧！'
  for(const other of [second.replace(String(h),'195'),second.replace('高度','宽度'),second.replace('当前','右侧'),
      second.replace('当前','刚才的'),second.replace('吧！','吗？'),second+'等等','他说'+second,
      second.replace('直接','不要'),second+'再把标题改掉'])await run(clear,other).catch(()=>undefined)
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
  await run(second,clear)
  expect(board.state.artifacts.find(n=>n.id==='b')!.height).toBe(h)
  board.state.artifacts[0]!.title='来吧当前卡片'
  await run(clear,second).catch(()=>undefined)
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
  expect(model).not.toHaveBeenCalled()
})

it('rejects a conflicting short card name, object or changed value without writing',async()=>{
  const request='请把现在这张卡的名称改成近月销量'
  const peer=request.replace('这张卡','这卡')
  for(const label of ['这卡','现在这张卡','现在','当前卡片','请把现在这张']){
    const {board,run}=setup()
    board.state.artifacts[0]!.title=label
    await run(request,peer).catch(()=>undefined)
    expect(board.calls.some(c=>c.method==='apply'),label).toBe(false)
  }
  const {board,run}=setup()
  for(const other of [peer.replace('这卡','那卡'),peer.replace('近月','年度'),peer.replace('这卡','右上卡'),
    '不要'+peer,peer+'等一下',peer+'然后关闭',peer.replace('现在','刚才'),'他说'+peer,peer+'吗？'])
    await run(request,other).catch(()=>undefined)
  for(const tail of ['，但先别改','然后关掉页面','，等一下','不对','，再把右边的也改了']){
    const f=setup()
    await f.run(request+tail,peer+tail).catch(()=>undefined)
    expect(f.board.calls.some(c=>c.method==='apply'),tail).toBe(false)
  }
  for(const selection of [[],['a','b']]){
    board.state.selection.selectedNodeIds=selection
    await run(request,peer).catch(()=>undefined)
  }
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
})

it('matches a disputed card introduction only against a literal full name and unchanged assignment',async()=>{
  for(const swap of [false,true]){
    const {board,run,model}=setup()
    const pair=(x:string,y:string)=>swap?run(y,x):run(x,y)
    const width=randomInt(311,346)
    const resize='把名叫门店客流的卡片宽改成'+width+'像素'
    const noisy=resize.replace('叫','教')
    const rename='把名为退货原因的卡片标题改成门店统计'
    const other=rename.replace('把名为','罢明伟')
    await pair(resize,noisy+'。')
    expect(board.state.artifacts.find(n=>n.id==='a')!.width).toBe(width)
    await pair(rename+'。',other)
    expect(board.state.artifacts.find(n=>n.id==='b')!.title).toBe('门店统计')
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(2)
    expect(model).not.toHaveBeenCalled()
  }
})

it('leaves competing titles, different card edits, quoted speech and missing literal introductions alone',async()=>{
  const text='把名叫门店客流的卡片宽改成326像素'
  const noisy=text.replace('名叫','名教')
  const {board,run}=setup()
  for(const peer of [noisy.replace('326','316'),noisy.replace('326','32。6'),noisy.replace('宽','高'),
    noisy.replace('门店客流','门店客留'),noisy.replace('门店客流','退货原因'),noisy.replace('名教','明早'),
    noisy.replace('像素',''),noisy+'吗',noisy+'别改',noisy+'再打开表格','他说'+noisy,'不要'+noisy]){
    await run(text,peer).catch(()=>{})
    await run(peer,text).catch(()=>{})
    expect(board.calls.some(c=>c.method==='apply'),peer).toBe(false)
  }
  await run(noisy,noisy).catch(()=>{})
  await run(text,noisy,true).catch(()=>{})
  await run('把名为门店客流的卡片标题改成门店明细','罢明伟门店客流的卡片标题改成门店名细').catch(()=>{})
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
  for(const alias of ['门店客流','名教门店客流','把名叫门店客流','门店客流的卡片','门店。客流']){
    board.state.artifacts[1]!.title=alias
    await run(noisy,text).catch(()=>{})
    expect(board.calls.some(c=>c.method==='apply'),alias).toBe(false)
  }
})

it('keeps interjections and a noisy particle outside complete pixel edits with corroborated addresses',async()=>{
  const {board,run,model}=setup()
  const width=randomInt(321,358)
  const full='哎，赶紧。把。现在。这。张。卡片的。宽改成'+width+'像素呗。'
  const other='哎赶紧把现在这张卡片的宽改成'+width+'像素北'
  await run(full,other)
  expect(board.state.artifacts[1]!.width).toBe(width)
  const corner='啊，对了，把右下那卡片的宽度改成378像素。'
  const peer='对了把右下的卡片的宽度改成378像素'
  await run(corner,peer)
  expect(board.state.artifacts[0]!.width).toBe(378)
  const clear='把名为门店客流的卡片宽设为358，高设为236。'
  const named='法名为门店客流的卡片宽设为358高设为236'
  await run(clear,named)
  expect(board.state.artifacts[3]).toMatchObject({width:358,height:236})
  for(const [a,b] of [[other,other],[full,other.replace(String(width),'216')],[full,other.replace('北','米')],
    [full,other.replace('宽','高')],[full,other+'别改'],[peer,corner.replace('右下','左下')],
    [clear,named.replace('358','35，8')],[clear,named.replace('236','237')],[named,named],
    [clear,named.replace('门店客流','门店客留')],[clear,named+'？'],['听说'+clear,named]] as const)
    await run(a,b).catch(()=>{})
  board.state.artifacts[2]!.title='法名为门店客流'
  await expect(run(clear,named)).rejects.toThrow()
  board.state.artifacts[2]!.title='对了把右下的卡片'
  await expect(run(corner,peer)).rejects.toThrow()
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(3)
  expect(model).not.toHaveBeenCalled()
})

it('resolves bilingual greetings only before a complete card command agreed by both readers',async()=>{
  const {board,run,model}=setup()
  const height=randomInt(251,297)
  const line='Hey，把右上那卡片的高度改成'+height+'像素呗。'
  const other='嘿把右上的卡片的高度改成'+height+'像素呗'
  await run(line,other)
  await run('喂，把左下那张卡片的宽改成329像素。','hey把左下那张卡片的宽改成329像素')
  expect(board.state.artifacts[1]!.height).toBe(height)
  expect(board.state.artifacts[2]!.width).toBe(329)
  for(const [a,b] of [[line,other.replace('右上','右下')],[line,other.replace(String(height),'230')],
      ['昨天他说'+line,other],[line,other+'先不要动'],['Heyday'+line,other]] as const)
    await run(a,b).catch(()=>undefined)
  board.state.artifacts[0]!.title='Hey把右上那卡片'
  await expect(run(line,other)).rejects.toThrow()
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(2)
  expect(model).not.toHaveBeenCalled()
})

it('checks greeting, direct title and repeated verbs against every live corner before a rename',async()=>{
  const {board,run,model}=setup()
  const id=String(randomInt(200,900))
  const name='收货时点'+id
  await run('啊，对。赶快把现在这个卡片的标题改成'+name+'。','阿对赶快把现在这个卡片的标题改成'+name)
  expect(board.state.artifacts[1]).toMatchObject({title:name,excerpt:'原始内容b'})
  await run('直接把门店客流那张卡片的名字改成到店趋势就行。')
  expect(board.state.artifacts[3]).toMatchObject({title:'到店趋势',excerpt:'原始内容a'})
  const phrase='诶，快把左下那张卡片改一改，名字改成备货统计吧。'
  const before=structuredClone(board.state.artifacts)
  for(const alter of ['右下','成本统计','别改了']){
    await run(phrase,alter==='右下'?phrase.replace('左下',alter):phrase.replace('备货统计',alter)).catch(()=>{})
    expect(board.state.artifacts).toEqual(before)
  }
  await run(phrase,phrase.replace(/[，。]/gu,''))
  expect(board.state.artifacts).toEqual(before.map(n=>n.id==='c'?{...n,title:'备货统计'}:n))
  expect(board.calls.filter(r=>r.method==='apply')).toHaveLength(3)
  expect(model).not.toHaveBeenCalled()
})
it('keeps competing card labels and explicit review clauses out of a casual rename',async()=>{
  for(const [label,request] of [
    ['直接把门店客流','直接把门店客流那张卡片标题改成客流变化'],
    ['左上这张卡片改改','帮我把左上这张卡片改改，标题改成客流变化'],
    ['现在这个卡片','哦对，赶紧把现在这个卡片的名字改成客流变化'],
    ['门店记录','能不能帮我把左上那张卡片改改，标题改成客流变化？'],
  ] as const){
    const {board,run}=setup()
    board.state.artifacts[0]!.title=label
    const before=structuredClone(board.state.artifacts)
    await run(request).catch(()=>{})
    expect(board.state.artifacts).toEqual(before)
    expect(board.calls.some(x=>x.method==='apply')).toBe(false)
  }
})

it('treats spoken courtesy as an address only before an explicit card property',async()=>{
  for(const opening of ['劳驾，','有劳','烦请','麻烦一下，']){
    const {board,run,model}=setup()
    const other=structuredClone(board.state.artifacts.filter(n=>n.id!=='b'))
    const label=['采购变化','本月订单','访问明细'][randomInt(3)]!
    const prompt=opening+'把现在选中的卡片标题改成'+label
    await run(prompt+'。',prompt.replace('，',''))
    expect(board.state.artifacts.find(n=>n.id==='b')!.title).toBe(label)
    const width=randomInt(292,319)
    await run('哎，把现在这张卡片的宽改成'+width+'像素呗。','嗨把现在这张卡片的宽改成'+width+'像素呗')
    expect(board.state.artifacts.find(n=>n.id==='b')!.width).toBe(width)
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(2)
    expect(board.state.artifacts.filter(n=>n.id!=='b')).toEqual(other)
    expect(model).not.toHaveBeenCalled()
    const shadow=setup()
    shadow.board.state.artifacts[0]!.title=opening.replace('，','')+'把现在选中的'
    await expect(shadow.run(prompt)).rejects.toThrow()
    expect(shadow.board.calls.some(c=>c.method==='apply')).toBe(false)
  }
})

it('links two measured axes when the speaker asks for both together',async()=>{
  const width=randomInt(285,333),height=randomInt(186,227)
  const x='宽改成'+width,y='高度改成'+height
  for(const body of [x+'，'+y,y+'，'+x]){
    const {board,run,model}=setup()
    const before=structuredClone(board.state.artifacts)
    const p='当前卡片的'+body
    await run(p+'，这两一起调。',p.replace('，','')+'这俩一起调')
    expect(board.state.artifacts).toEqual(before.map(n=>n.id==='b'?{...n,width,height}:n))
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
    expect(model).not.toHaveBeenCalled()
  }
  const p='当前卡片的'+x+'，'+y+'，这两项一起调整'
  for(const other of [p.replace(x,'宽改成'+(width+1)),p.replace('当前','右上'),p.replace(y,'宽改成'+height),
      p.replace(x,String(width)),p.replace(y,'高改成1，85'),p+'后撤销',p+'行不行？',p.replace('这两项','这两张卡片')]){
    const {board,run}=setup()
    await run(p,other).catch(()=>{})
    expect(board.calls.some(c=>c.method==='apply'),other).toBe(false)
  }
})

it('binds a greeting to the selected card without absorbing it into a longer title',async()=>{
  const {board,run,model}=setup()
  const before=structuredClone(board.state.artifacts)
  const height=randomInt(184,233)
  await run('喂，把现在选中的卡片高度改成'+height+'吧。','喂把现在选中的卡片高度改成'+height+'吧')
  expect(board.state.artifacts).toEqual(before.map(n=>n.id==='b'?{...n,height}:n))
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
  expect(model).not.toHaveBeenCalled()
  const other=setup()
  other.board.state.artifacts[0]!.title='喂把现在选中的'
  await expect(other.run('喂，把现在选中的卡片高度改成'+height+'吧。')).rejects.toThrow()
  expect(other.board.calls.filter(c=>c.method==='apply')).toEqual([])
})
it('checks both full readings against the live title before a single size mutation',async()=>{
  for(const subject of ['把门店客流卡片的','哎，快把名叫门店客流的卡片','帮我把门店客流组件的']){
    const {board,run,model}=setup()
    const w=randomInt(322,383),h=randomInt(226,267)
    const text=subject+'高度改到'+h+'，宽度改成'+w+'啊！'
    const witness=text.replace(/[，！啊]/gu,'')
    const original=structuredClone(board.state.artifacts)
    for(const peer of [witness+'倍',witness+'先别改',witness.replace(String(w),String(w+1)),
      witness.replace(String(h),String(h-2)),witness.replace('门店客流','退货原因')]){
      await run(text,peer).catch(()=>{})
      expect(board.state.artifacts,peer).toEqual(original)
    }
    await run(text,witness)
    expect(board.state.artifacts).toEqual(original.map((n,i)=>i===3?{...n,width:w,height:h}:n))
    board.state.artifacts[2]!.title='门店客流'
    await expect(run(witness.replace(String(w),'420'))).rejects.toThrow()
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
    expect(model).not.toHaveBeenCalled()
  }
})

it('accepts either leading axis only with two complete measurements and one literal target',async()=>{
  for(const reverse of [false,true]){
    const {board,run,model}=setup()
    const before=structuredClone(board.state.artifacts)
    const height=randomInt(194,232),width=randomInt(333,367)
    const lead='把退货原因那卡片直接调成'
    const pair=reverse?'高'+height+'，宽'+width:'宽'+width+'高'+height
    const full=lead+pair+'吧。'
    for(const other of [full.replace(String(height),String(height+1)),full.replace('宽','高'),
      full.replace('退货原因','上周汇总'),full+'别改了。',full.replace('宽','宽大概'),full.replace('高','高不改')]){
      await run(full,other).catch(()=>{})
    }
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(0)
    await run(full,lead+pair.replace('，',''))
    expect(board.state.artifacts).toEqual(before.map(n=>n.id==='b'?{...n,width,height}:n))
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
    expect(model).not.toHaveBeenCalled()
  }
})
it('corroborates a pointed pixel measurement and only reverses an expressly rejected single edit',async()=>{
  const w=randomInt(301,365),h=randomInt(262,320)
  const probes=[
    {call:'左上角那张，替我把它调到'+w+'像素宽。',id:'a',field:'width',value:w,
      undo:'刚才改那下帮忙撤了，我还想用原来的。'},
    {call:'选中的这个，帮我调一下高度，'+h+'像素。',id:'b',field:'height',value:h,
      undo:'不合适，刚刚改的这一步能不能撤回去？'}
  ]
  for(const {call,id,field,value,undo} of probes) {
    const {board,run}=setup()
    const original=structuredClone(board.state.artifacts)
    const words=call.replace(/[，。]/gu,'')
    for(const peer of ['','如果'+words,'他说'+words,'别'+words,words+'吗',words+'然后呢',
      words.replace(/左上|选中/u,'右下'),words.replace(String(value),String(value+1)),words.replace('像素',''),
      words.replace(/\d{3}/u,'３ ２０'),words.replace(/宽|高/u,field==='width'?'高':'宽')]){
      await run(call,peer).catch(()=>{})
      expect(board.state.artifacts,peer).toEqual(original)
    }
    const conflict=setup()
    conflict.board.state.artifacts[2]!.title=id==='a'?'左上角那张':'选中的这个'
    const stable=structuredClone(conflict.board.state.artifacts)
    await conflict.run(call,words).catch(()=>{})
    expect(conflict.board.state.artifacts).toEqual(stable)
    await run(call,words)
    const once=original.map(n=>n.id===id?{...n,[field]:value}:n)
    expect(board.state.artifacts).toEqual(once)
    await run(undo,undo.replace(/[，。？]/gu,''))
    expect(board.state.artifacts).toEqual(original)
    for(const other of ['刚才改的那一下能不能撤回去？','刚才改那下撤了','他说'+undo,'先别'+undo,
      undo.replace(/那下|这一步/u,'那两步'),undo+'另外再帮我改名']){
      const check=setup()
      await check.run(call,words)
      await check.run(other,other).catch(()=>{})
      expect(check.board.state.artifacts,other).toEqual(once)
    }
  }
})

it('checks a selected title after a demonstrative and can reverse just that verified change',async()=>{
  const {board,run}=setup()
  const title=['华南出货','费用趋势','暑期客流','库存盘点'][randomInt(4)]!
  const text='现在选中那个，标题就改成'+title
  const before=structuredClone(board.state.artifacts)
  for(const other of [text+'吗','如果'+text,text.replace(title,'新品名单'),text+'再删除',text.replace('选中','没选中')]){
    await run(text,other).catch(()=>{})
    expect(board.state.artifacts,other).toEqual(before)
  }
  await run(text,text.replace('，',''))
  expect(board.state.artifacts).toEqual(before.map(n=>n.id==='b'?{...n,title}:n))
  const undo='我想回到改之前那样，撤销上一步吧'
  await run(undo,undo.replace('，',''))
  expect(board.state.artifacts).toEqual(before)
})

it('resolves an omitted selection verb ending before a property without erasing live title ambiguity',async()=>{
  const {board,run}=setup()
  const name=['东部销售','财务复核','本月安排'][randomInt(3)]!
  const phrase='我选的这张，标题给我改成'+name
  const before=structuredClone(board.state.artifacts)
  await run(phrase,phrase.replace('，',''))
  expect(board.state.artifacts).toEqual(before.map(n=>n.id==='b'?{...n,title:name}:n))
  for(const title of ['我选的这张','我选的','我选']){
    const alt=setup()
    alt.board.state.artifacts[0]!.title=title
    await alt.run(phrase).catch(()=>{})
    expect(alt.board.calls.some(c=>c.method==='apply')).toBe(false)
  }
})
it('recognizes a time-qualified selected card after 把 or 将 without implying a selection change',async()=>{
  for(const when of ['现在','目前','当前'])for(const direction of ['same','expanded','shortened']){
    const {run,board,model}=setup()
    const id=randomInt(2)?'a':'b'
    board.state.selection.selectedNodeIds=[id]
    const name=['出货结构','平均票价','客源变化','电费总额'][randomInt(4)]!
    const lead=(randomInt(2)?'帮我把':'请将')+when
    const phrase=lead+'选的那张卡片标题改成'+name
    const before=structuredClone(board.state.artifacts)
    expect(await run(phrase+'行不行？')).toContain(before.find(n=>n.id===id)!.title)
    expect(await run(lead+'选的那张卡片高度调到'+randomInt(201,236)+'行不行？')).toContain('尚未修改')
    expect(board.state.artifacts).toEqual(before)
    const primary=direction==='shortened'?phrase.replace('选的','选中的'):phrase
    const peer=(direction==='expanded'?phrase.replace('选的','选中的'):phrase)+'。'
    await run(primary,peer)
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
    expect(board.state.artifacts).toEqual(before.map(n=>n.id===id?{...n,title:name}:n))
    expect(model).not.toHaveBeenCalled()
  }
})
it('keeps ambiguous selection words and conflicting references out of the selected-card shortcut',async()=>{
  const head='把现在选的那张卡片'
  const request=head+'标题改成营业额'
  for(const title of ['现在选','现在选的','现在选中的','现在选的那张','现在选的那张卡片','选的那张','选中的那张卡片']){
    const {run,board}=setup()
    board.state.artifacts[0]!.title=title
    await run(request).catch(()=>{})
    expect(board.calls.some(c=>c.method==='apply'),title).toBe(false)
  }
  const {run,board}=setup()
  for(const other of ['把之前选的那张卡片','把没选的那张卡片','把现在选的两张卡片','把右下的卡片','现在选另一张卡片']){
    const peer=request.replace(head,other)
    await run(request,peer).catch(()=>{})
    await run(peer,request).catch(()=>{})
  }
  for(const peer of [request+'吗',request+'，别动',request.replace('额','量'),'他说'+request]){
    await run(request,peer).catch(()=>{})
  }
  for(const ids of [[],['a','b']]){
    board.state.selection.selectedNodeIds=ids
    await run(request).catch(()=>{})
  }
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
})

it('binds the complete spoken selection to one live card and checks a proposed value without applying it',async()=>{
  for(const flip of [true,false]){
    const {run,board,model}=setup()
    const name=['采购明细','到货趋势','本月汇总','年度指标'][randomInt(4)]!
    const verb=['你把','帮我把','请将','麻烦你把'][randomInt(4)]!
    const rename=verb+'我现在选的卡片标题改成'+name
    const other=rename.replace('选的','选中的')+'。'
    await (flip ? run(rename,other) : run(other,rename))
    expect(board.state.artifacts[1]!.title).toBe(name)
    const height=randomInt(196,227)
    const request='就我正选的这张卡片，高度调到'+height
    expect(await run(request+'行不行？')).toContain('尚未修改')
    expect(board.calls.filter(x=>x.method==='apply')).toHaveLength(1)
    await run(request,request.replace('，',''))
    expect(board.state.artifacts[1]!.height).toBe(height)
    expect(board.calls.filter(x=>x.method==='apply')).toHaveLength(2)
    expect(model).not.toHaveBeenCalled()
  }
})
it('does not collapse a literal card name, competing address or multiple selection into a spoken selection',async()=>{
  const lead='你把我现在选的卡片'
  const rename=lead+'标题改成季度汇总'
  for(const title of [lead,'我现在选的','现在选的卡片','我现在选','选的卡片','我现在选的卡片']){
    const {run,board}=setup()
    board.state.artifacts[0]!.title=title
    await run(rename).catch(()=>{})
    expect(board.calls.some(c=>c.method==='apply')).toBe(false)
  }
  const {run,board}=setup()
  for(const other of ['左下角那张','右上角那张','我没选的','我之前选的','我现在选的两张','我现在选的门店客流','我现在选的第二张','我准备选的','我现在选择']){
    await run(rename,rename.replace('我现在选的',other)).catch(()=>{})
  }
  for(const peer of [rename+'吗',rename+'行不行',rename.replace('汇总','数据'),'他说'+rename,'先别'+rename]){
    await run(peer,rename).catch(()=>{})
  }
  for(const selection of [[],['a','b']]){
    board.state.selection.selectedNodeIds=selection
    await run(rename).catch(()=>{})
  }
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
})

it('binds one postfixed axis to an unambiguous selection or corner only with two complete readings',async()=>{
  for(const [axis,field] of [['宽','width'],['高','height']]as const){
    const {board,run,model}=setup()
    board.state.selection.selectedNodeIds=['b']
    const n=field==='width'?randomInt(321,351):randomInt(196,234)
    const lead='这卡片现在就给我调成'
    const a=lead+n+'，那么'+axis+'。'
    const b='这个卡片现在就给我调成'+n+'那么'+axis
    const number=String(n)
    for(const bad of [b+'吗',b+'行吗',b+'不要了','刚才说'+b,'如果'+b,
        b.replace(number,String(n+1)),b.replace(number,number.split('').join(' ')),b.replace(number,number.split('').join('，')),
        b.replace('那么','厘米'),b.replace('那么',''),b.replace('这个','那个'),b.replace('这个','左上角那个'),
        b.slice(0,-1)+(axis==='高'?'宽':'高'),b+'再把标题改了']){
      await run(a,bad).catch(()=>{})
    }
    await run(a,b,true).catch(()=>{})
    for(const ids of [[],['a','b']]){
      board.state.selection.selectedNodeIds=ids
      await run(a,b).catch(()=>{})
    }
    board.state.selection.selectedNodeIds=['b']
    board.state.artifacts[0]!.title='这卡片'
    await run(a,b).catch(()=>{})
    board.state.artifacts[0]!.title='本周汇总'
    expect(board.calls.some(c=>c.method==='apply')).toBe(false)
    const before=structuredClone(board.state.artifacts)
    await run(a,b)
    expect(board.state.artifacts).toEqual(before.map(v=>v.id==='b'?{...v,[field]:n}:v))
    const condition=axis==='宽'?'窄':'矮'
    const ask='左上角那张卡片太'+condition+'了，给我设成'+n+'像素'+axis
    const other=ask.replace('，','')
    for(const conflict of [other.replace('左上','右上'),other.replace('像素','厘米'),other.replace(condition,condition==='窄'?'矮':'窄')]){
      await run(ask,conflict).catch(()=>{})
    }
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
    await run(ask+'。',other)
    expect(board.state.artifacts).toEqual(before.map(v=>v.id==='a'||v.id==='b'?{...v,[field]:n}:v))
    expect(model).not.toHaveBeenCalled()
  }
})

it('checks both postfixed axes before changing a spoken corner or a named card',async()=>{
  for(const reverse of [true,false]){
    const {board,run,model}=setup()
    const before=structuredClone(board.state.artifacts)
    const height=randomInt(195,246),width=randomInt(307,356)
    const name=reverse?'给左下那个卡片':'把退货原因那张卡片'
    const x=reverse?width+'宽':height+'高',y=reverse?height+'高':width+'宽'
    await run(name+'，直接改成'+x.slice(0,-1)+'，'+x.at(-1)+y+'就行。',name+'直接改成 '+x+' '+y+'就行。')
    expect(board.state.artifacts).toEqual(before.map(n=>n.id===(reverse?'c':'b')?{...n,height,width}:n))
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
    expect(model).not.toHaveBeenCalled()
  }
})
it('refuses an incomplete or competing postfixed dimension request',async()=>{
  const {board,run,model}=setup()
  const before=structuredClone(board.state.artifacts)
  const base='把左上那张卡片改成'
  const h=randomInt(212,258),w=randomInt(311,340)
  const pair=w+'宽'+h+'高'
  for(const end of [w+'宽',w+'高'+h+'高',pair+'再改个标题',pair+'吗',pair+'不要了',w+'宽大约'+h+'高',w+'宽'+h+'高2',w+'宽'+h+'厘米高']){
    await run(base+end).catch(()=>{})
  }
  for(const text of [base+(w+1)+'宽'+h+'高',base.replace('左上','右上')+pair,base+w+'高'+h+'宽']){
    await expect(run(base+pair,text)).rejects.toThrow()
  }
  expect(board.state.artifacts).toEqual(before)
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
  expect(model).not.toHaveBeenCalled()
})
it('keeps the entire board address and value after a spoken attention cue',async()=>{
  const {board,run,model}=setup()
  await run('诶，赶紧帮我把退货原因那张卡片标题改成售后跟踪吧。','诶赶紧帮我把退货原因那张卡片标题改成售后跟踪吧')
  expect(board.state.artifacts[1]).toMatchObject({title:'售后跟踪',excerpt:'原始内容b'})
  await run('嘿，快。把本周汇总那张卡片的高度改到246。','嘿快把本周汇总那张卡片的高度改到二百四十六')
  expect(board.state.artifacts[0]).toMatchObject({height:246,title:'本周汇总'})
  await run('快把门店客流卡片的标题改成嘿早上好')
  expect(board.state.artifacts[3]!.title).toBe('嘿早上好')
  expect(model).not.toHaveBeenCalled()
})

it('separates an immediate spoken instruction from a board title and keeps explicit literals intact',async()=>{
  const prefix='门店客流那张卡，标题改成'
  for(const [title,first,second] of [
    ['酒店概览','酒店概览嘛！','酒店概览嘛'],
    ['出行地图','出行地图，嘛','出行地图'],
    ['今天干嘛','今天干嘛','今天干嘛'],
    ['概览嘛','「概览嘛」','「概览嘛」'],
    ['月度营收','“月度营收”嘛','“月度营收”嘛'],
    ['门店留存','门店留存呗，现在就改。','门店留存呗现在就改'],
    ['本期趋势','本期趋势吧，马上换！','本期趋势吧马上换'],
    ['复购进展','复购进展呗，立刻就做','复购进展'],
    ['下班吧，现在就改','「下班吧，现在就改」','「下班吧，现在就改」'],
    ['服务台现在就改','“服务台现在就改”','“服务台现在就改”'],
    ['收盘聊吧','收盘聊吧呗，现在就改','收盘聊吧呗现在就改'],
    ['成交周报','「成交周报」呗，现在就改','「成交周报」呗现在就改'],
    ['现在就做','现在就做','现在就做'],
  ] as const){
    const {board,run,model}=setup()
    await run(prefix+first,prefix+second)
    expect(board.state.artifacts[3]?.title,first).toBe(title)
    expect(board.calls.filter(c=>c.method==='apply'),first).toHaveLength(1)
    expect(model).not.toHaveBeenCalled()
  }
  {
    const {board,client,binding}=setup()
    await client.run({text:prefix+'回访呗现在就改',binding},new AbortController().signal,vi.fn())
    expect(board.state.artifacts[3]?.title).toBe('回访呗现在就改')
  }
  for(const tail of ['呗，立刻改宽度','吧，现在就改两个','呗现在就改算了']){
    const {board,run}=setup()
    await run(prefix+'回访'+tail).catch(()=>{})
    expect(board.calls.some(c=>c.method==='apply'),tail).toBe(false)
  }
  for(const second of ['营收趋势呗现在就改','回访呗现在就改宽度','回访呗马上改成留存','回访呗现在就改算了','回访呗现在就改吗？']){
    const {board,run}=setup()
    const before=structuredClone(board.state.artifacts)
    await run(prefix+'回访呗，现在就改',prefix+second).catch(()=>{})
    expect(board.state.artifacts,second).toEqual(before)
    expect(board.calls.some(c=>c.method==='apply')).toBe(false)
  }
})

it('keeps an addressed card and both dimensions intact after an attention cue',async()=>{
  const {board,run,model}=setup()
  const before=structuredClone(board.state.artifacts)
  const pair='哎，赶快把门店客流那个卡片的高度设为210，宽度改到320吧！'
  await run(pair,'赶快把门店客流那个卡片的高度设为二百一十宽度改到三百二十吧')
  expect(board.state.artifacts).toEqual(before.map(n=>n.id==='a'?{...n,width:320,height:210}:n))
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
  await run('啊对了，把退货原因那张卡片高度改到230像素呗！','哎对了把退货原因那张卡片高度改到二百三十像素呗')
  expect(board.state.artifacts[1]).toMatchObject({height:230,title:'退货原因'})
  expect(model).not.toHaveBeenCalled()
})

it('requires the literal card name and both amounts despite a spoken attention cue',async()=>{
  const pair='诶，快把门店客流那张卡片宽改为310，高改到215'
  const {board,run}=setup()
  const before=structuredClone(board.state.artifacts)
  for(const bad of [pair.replace('310','320'),pair.replace('门店客流','退货原因'),pair.replace('高','宽'),
    pair.replace('215',''),pair+'吗',pair+'，等一下',pair.replace('诶','不对了'),pair.replace('诶','听我说')]){
    await run(pair,bad).catch(()=>undefined)
  }
  await run(pair,pair,true).catch(()=>undefined)
  expect(board.state.artifacts).toEqual(before)
  for(const name of ['诶快把门店客流','快把门店客流','快把门店客流那张卡片','诶快把门店客流那张','门店客流那张','门店客流那张卡片','把门店客流']){
    board.state.artifacts[1]!.title=name
    await run(pair).catch(()=>undefined)
    expect(board.calls.filter(c=>c.method==='apply'),name).toHaveLength(0)
  }
})

it('never drops negations, clauses or a competing literal card title as an attention cue',async()=>{
  const {board,run}=setup()
  board.state.artifacts[0]!.title='嘿把退货原因'
  const before=structuredClone(board.state.artifacts)
  const request='把退货原因那张卡片的标题改成周报'
  for(const cue of ['嘿，','我说，','哎别','嘿，先不要','如果要','嘿，刚才','快点查查，再','嘿，等会儿再']){
    await run(cue+request).catch(()=>undefined)
  }
  await run('哎，'+request,'哎把门店客流那张卡片的标题改成周报').catch(()=>undefined)
  await run('哎，'+request,'哎把退货原因那张卡片的标题改成月报').catch(()=>undefined)
  expect(board.state.artifacts).toEqual(before)
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(0)
})

it('resolves a full demonstrative as the current selection before looking up partial card names',async()=>{
  const {board,run}=setup()
  await run('把刚才选中的那张卡片标题改成“巡检记录”哈','把刚才选中的那张卡片标题改成巡检记录哈')
  expect(board.state.artifacts[1]).toMatchObject({title:'巡检记录',excerpt:'原始内容b'})
  await run('现在选中的这个卡片标题，改成明日移交哈','现在选中的这个卡片标题改成明日移交哈。')
  expect(board.state.artifacts[1]).toMatchObject({title:'明日移交',excerpt:'原始内容b'})
  await expect(run('把刚才选中的那张门店客流卡片标题改成情况汇总')).rejects.toThrow()
  board.state.selection.selectedNodeIds=['a','b']
  await expect(run('把我选中的那张卡片宽度改成350像素')).rejects.toThrow()
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(2)
})

it('commits both dimensions of one literal title together without using the current selection',async()=>{
  for(const prefix of ['把门店客流卡片的','请把名叫门店客流的组件']){
    const {board,run,model}=setup()
    const saved=structuredClone(board.state.artifacts)
    await run(prefix+'宽改成315，高改成235。',prefix+'宽改成三百一十五高改成二百三十五')
    expect(board.state.artifacts).toEqual(saved.map(n=>n.id==='a'?{...n,width:315,height:235}:n))
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
    expect(model).not.toHaveBeenCalled()
    await run('撤销刚才的尺寸修改')
    expect(board.state.artifacts).toEqual(saved)
  }
})
it('binds a pair of stated sizes in spoken order to the full literal title, independent of the selection', async()=>{
  for(const axis of ['宽高','高度和宽度']){
    const {board,run,model}=setup()
    const before=structuredClone(board.state.artifacts)
    const start='麻烦把门店客流那张卡片的'+axis
    const values=axis==='宽高'?'310和215':'215像素和310'
    await run(start+'分别改成'+values+'像素。',start+'分别改成'+values.replace('310','三百一十').replace('215','二百一十五')+'像素')
    expect(board.state.artifacts).toEqual(before.map(n=>n.id==='a'?{...n,width:310,height:215}:n))
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
    expect(model).not.toHaveBeenCalled()
  }
})
it('reads compact width times height only with the same explicit two assignments in the other reading',async()=>{
  for(const reverse of [false,true]){
    const {board,run,model}=setup()
    const before=structuredClone(board.state.artifacts)
    const full='把门店客流卡片的宽设成310，高设成215。'
    const compact='把门店客流卡片的宽设成310×215'
    await run(reverse?compact:full, reverse?full:compact)
    expect(board.state.artifacts).toEqual(before.map(n=>n.id==='a'?{...n,width:310,height:215}:n))
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
    expect(model).not.toHaveBeenCalled()
  }
  const {board,run}=setup()
  await run('请把左下那张卡片宽度调到325×220','请把左下那张卡片宽度调到325，高度改为220')
  expect(board.state.artifacts[2]).toMatchObject({width:325,height:220})
})
it('never infers a missing axis without a matching object, values, unit and directive',async()=>{
  const {board,run}=setup()
  const full='把门店客流卡片的宽设成310，高设成215'
  const compact='把门店客流卡片的宽设成310×215'
  for(const bad of [compact,full.replace('高','宽'),full.replace('310','315'),full.replace('215','2 15'),
      full.replace('215','220'),full.replace('，高设成215',''),full.replace('，高设成','到'),
      full+'厘米',full+'？',full+'别改了',full.replace('门店客流','本周汇总'),full.replace('高设成','高')]){
    await run(compact,bad).catch(()=>undefined)
  }
  for(const bad of [compact.replace('宽','高'),compact.replace('×','或'),compact.replace('310','3，10'),
      compact.replace('×','+'),compact+'倍',compact+'吗',compact.replace('设成','现在是')]){
    await run(full,bad).catch(()=>undefined)
  }
  board.state.artifacts[2]!.title='门店客流'
  await run(full,compact).catch(()=>undefined)
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
})
it('keeps both ordered dimensions unmodified on a partial, conflict, question or ambiguous title',async()=>{
  const {board,run}=setup()
  const edit='把门店客流那张卡片的宽高都改成310和215像素'
  for(const bad of [edit.replace('宽高','高宽'),edit.replace('和215','和225'),edit.replace('宽高','宽宽'),
    edit.replace('310','3 10'),edit.replace('门店客流','本周汇总'),edit.replace('和','或'),
    edit.replace('和215',''),edit+'行不？',edit+'改成别的',edit.replace('和','到'),edit+'算了']){
    await run(edit,bad).catch(()=>undefined)
  }
  for(const conflict of ['门店客流','门店客流那张','门店客流那张卡片','把门店客流']){
    board.state.artifacts[2]!.title=conflict
    await run(edit).catch(()=>undefined)
  }
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
})

it('rejects an ambiguous title, missing dimension or collision without a partial board update',async()=>{
  const {board,run}=setup()
  const edit='把门店客流卡片的高度改为215宽度改为310'
  for (const other of [edit.replace('门店客流','本周汇总'),edit.replace('310','311'),edit.replace('215','251'),
    edit.split('宽度')[0]!,edit.replace('高度','宽度'),edit+'吧？',edit+'算了',edit+'另一个别动',
    edit.replace('310','3 10'),edit.replace('改为310','别改'),edit.replace('门店客流','客流')])
    await run(edit,other).catch(()=>{})
  for(const text of [edit.replace('310','710'),edit.replace('310','24'),edit+'然后改名','看看'+edit,'如果'+edit])
    await run(text).catch(()=>{})
  for(const conflict of ['门店客流','门店客流卡片','把门店客流']){
    board.state.artifacts[2]!.title=conflict
    await run(edit).catch(()=>{})
  }
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
})
it('keeps a complete spoken card name literal even when the name contains a direction',async()=>{
  const {board,run,model}=setup()
  const original=structuredClone(board.state.artifacts)
  await run('把名叫门店客流的卡片宽度改成290像素。','把名叫门店客流的卡片宽度改成二百九十像素')
  expect(board.state.artifacts).toEqual(original.map(x=>x.id==='a'?{...x,width:290}:x))
  board.state.artifacts[2]!.title='右上角'
  await run('把名称叫右上角的组件高度改为210像素')
  expect(board.state.artifacts[2]).toMatchObject({id:'c',height:210})
  expect(board.state.artifacts[1]).toMatchObject({id:'b',height:240})
  board.state.artifacts[1]!.title='名叫门店客流'
  await run('把名叫“门店客流”的卡片宽度改成305像素')
  expect(board.state.artifacts[3]).toMatchObject({id:'a',width:305})
  expect(board.state.artifacts[1]).toMatchObject({id:'b',width:320})
  expect(model).not.toHaveBeenCalled()
})
it('accepts an isolated recognizer pause within a named card only with a full literal witness', async () => {
  const {board,run,model} = setup()
  const start = structuredClone(board.state.artifacts)
  const words = '把名叫。门店。客流的卡片宽度改成305像素。'
  const witness = '把名叫门店客流的卡片宽度改成三百零五像素'
  await run(words, witness)
  expect(board.state.artifacts).toEqual(start.map(n => n.id === 'a' ? {...n,width:305} : n))
  await run('将名为上周汇总的组件高度设为185像素', '将名为上周。汇总的组件高度设为185像素')
  expect(board.state.artifacts[2]).toMatchObject({height:185})
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(2)
  expect(model).not.toHaveBeenCalled()
})

it('rejoins speech boundaries beside a card classifier and field with a complete unbroken peer',async()=>{
  const literal='请把名为上周汇总的组件高度设为185像素'
  const split='请把名为。上周。汇总的。组件。高度设为185像素。'
  for(const order of [true,false]){
    const {board,run,model}=setup()
    const before=structuredClone(board.state.artifacts)
    for(const other of [split.replace('185','18。5'),split.replace('的。','的。。'),split.replace('的。','还是'),
      split.replace('。组件','。别动组件'),split.replace('汇总','汇集'),split.replace('高度','宽度'),split+'还要改标题']){
      await run(order?literal:other,order?other:literal).catch(()=>{})
      expect(board.state.artifacts,other).toEqual(before)
    }
    await run(order?literal:split,order?split:literal)
    expect(board.state.artifacts[2]).toMatchObject({height:185})
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
    expect(model).not.toHaveBeenCalled()
  }
  for(const alias of ['上周汇总的。组件','上周汇总的','名为上周汇总的。组件。','上周，汇总']){
    const {board,run}=setup()
    board.state.artifacts[1]!.title=alias
    await expect(run(split,literal),alias).rejects.toThrow()
    expect(board.calls.some(c=>c.method==='apply')).toBe(false)
  }
})

it('never folds a literal punctuation collision, quote, numeric break or competing edit into a name', async () => {
  const first = '把名叫门店。客流的卡片宽度改成305像素'
  const witness = first.replace('。','')
  for (const alias of ['门店。客流','门店，客流','门店.客流','名叫门店。客流','门店。客流的卡片','退货原因']) {
    const {board,run} = setup()
    board.state.artifacts[1]!.title = alias
    const before = structuredClone(board.state.artifacts)
    const invalid = [first.replace('305','315'), first.replace('305','3。05'), first.replace('。','。。'),
      first.replace('客流','客留'), first.replace('门店。客流','“门店。客流”'), first + '然后动一下右边',
      first.replace('。','不要。'), first.replace('。','。请把')]
    if (alias !== '退货原因') invalid.push(first)
    for (const other of invalid) {
      await run(other, witness).catch(() => {})
      await run(witness, other).catch(() => {})
      expect(board.state.artifacts, alias + other).toEqual(before)
    }
    await run(first, first.replace('。','').replace('门','门。')).catch(() => {})
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(0)
  }
})

it('does not shorten named cards, ignore a conflicting qualifier or guess a homophone',async()=>{
  for(const extra of ['门店客流','名叫门店客流','门店客流的卡片']){
    const {board,run}=setup()
    board.state.artifacts[1]!.title=extra
    const before=structuredClone(board.state.artifacts)
    const full='把名叫门店客流的卡片宽度改成315像素'
    for(const second of [full,full.replace('门店客流','门店'),full.replace('客流','客留'),
      full.replace('门店客流','上周汇总'),full.replace('315','335'),'别'+full,full+'然后删除它']){
      await run(full,second).catch(()=>{})
      expect(board.state.artifacts,second).toEqual(before)
    }
  }
})

it('preserves a complete board title across an optional 儿 in the spoken classifier',async()=>{
  const {board,run,model}=setup()
  const before=structuredClone(board.state.artifacts)
  const request='把门店客流那块儿的宽度改成315像素。'
  await run(request,request.replace('块儿','块').replace('315','三百一十五'))
  expect(board.state.artifacts).toEqual(before.map(n=>n.id==='a'?{...n,width:315}:n))
  await run('将退货原因这一块的高度调到200像素。','将退货原因这一块儿的高度调到200像素')
  expect(board.state.artifacts[1]).toMatchObject({id:'b',height:200})
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(2)
  expect(model).not.toHaveBeenCalled()
})
it('never shrinks a conflicting literal title or guesses the value or classifier',async()=>{
  const edit='把门店客流那块儿的宽度改成315像素。'
  for(const alias of ['门店客流','门店客流那块儿','门店客流那块','把门店客流','门店客流那']){
    const {board,run}=setup()
    board.state.artifacts[1]!.title=alias
    await run(edit).catch(()=>{})
    await run(edit.replace('块儿','块')).catch(()=>{})
    expect(board.calls.filter(c=>c.method==='apply'),alias).toHaveLength(0)
  }
  const {board,run}=setup()
  for(const second of [edit.replace('315','350'),edit.replace('客流','客留'),edit.replace('门店客流','门店'),
    edit.replace('那块','这块'),edit.replace('那块儿',''),edit.replace('宽度','高度'),
    edit.replace('。','吗？'),'别'+edit,edit+'等一下，不改了']){
    await run(edit,second).catch(()=>{})
  }
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
  board.state.artifacts[3]!.title='门店客流那块儿'
  await run(edit)
  expect(board.state.artifacts[3]).toMatchObject({id:'a',title:'门店客流那块儿',width:315})
})
it('keeps a split demonstrative with an urgent greeting and trailing particle on one selected size only',async()=>{
  const {board,run,model,navigate}=setup()
  const noisy='啊，快把。现在。这。张卡片的宽度改成290像素吧。'
  const intact='啊快把现在这张卡片的宽度改成290像素吧'
  const altered=[
    intact.replace('290','298'),intact.replace('290','2，90'),intact.replace('宽度','高度'),
    intact.replace('快把','先别把'),intact.replace('现在这张','当前'),intact.replace('现在这张','右下那张'),
    intact.replace('啊快把','有人说把'),intact+'还是算了',intact+'？',intact+'再打开文件',
    intact+'，标题改成结转',
  ]
  for(const other of altered)await run(noisy,other).catch(()=>{})
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
  await run(noisy,intact)
  await run('哎赶紧把当前这张组件的高度调整到二百二十像素就好','哎，赶紧把当。前这张组件。的高度调整到220像素就好。')
  await run('嗯，赶紧把现。在这块卡，片。的宽度改为301像素呗。','嗯赶紧把现在这块卡片的宽度改为301像素呗')
  const edits=board.calls.filter(c=>c.method==='apply')
  expect(edits.map(c=>c.args.expectedSelection)).toEqual([['b'],['b'],['b']])
  expect(board.state.artifacts[1]).toMatchObject({width:301,height:220})
  for (const title of ['把现在这块卡片','现在这块','现在这块卡片','这块卡片','现。在这块卡，片']) {
    board.state.artifacts[0]!.title=title
    await run('把现。在这块卡。片的宽度改成282像素吧','把现在这块卡片的宽度改成282像素吧').catch(()=>{})
    expect(board.calls.filter(c=>c.method==='apply'),title).toHaveLength(3)
  }
  expect(model).not.toHaveBeenCalled()
  expect(navigate).not.toHaveBeenCalled()
})

it('requires an intact current-card role when an ASR pause divides a short resize request', async()=>{
  const {board, run, model} = setup()
  await run('请把。当前。卡片的宽度改为315。','请把当前卡片的宽度改为315')
  expect(board.state.artifacts[1]).toMatchObject({width:315,height:240})
  await run('麻烦以下。把当前卡片的高度改为215像素。','麻烦一下把当前卡片的高度改为215像素')
  expect(board.state.artifacts[1]).toMatchObject({width:315,height:215})
  const writes=board.calls.filter(c=>c.method==='apply')
  expect(writes.map(c=>c.args.expectedSelection)).toEqual([['b'],['b']])
  expect(model).not.toHaveBeenCalled()
})

it('keeps the selection or exact corner on an explicitly sequenced single dimension edit',async()=>{
  const {board,run,model}=setup()
  await run('接下来，请把当前这张卡片的宽度改到325像素。','接下来请把当前这张卡片的宽度改到三百二十五像素')
  await run('然后，帮我把左下那张卡片的高度设成195像素','然后帮我把左下那张卡片的高度设成195像素')
  await run('麻烦一下，把当前卡片的高度改为220。','麻烦一下，把当前卡片的高度改为220')
  expect(board.state.artifacts.map(n=>[n.width,n.height])).toEqual([[260,180],[325,220],[340,195],[380,260]])
  const writes=board.calls.filter(c=>c.method==='apply')
  expect(writes).toHaveLength(3)
  expect(writes[0]!.args.expectedSelection).toEqual(['b'])
  expect(writes[2]!.args.expectedSelection).toEqual(['b'])
  expect(model).not.toHaveBeenCalled()
})

it('refuses a changed sequence, a conflicting literal title or a different measurement',async()=>{
  const {board,run}=setup()
  const clear='接下来帮我把当前卡片的宽度调到305像素'
  for(const peer of [clear.replace('接下来','稍后再'),clear.replace('当前','右下'),clear.replace('305','315'),
    clear.replace('宽度','高度'),clear.replace('当前','刚才'),clear.replace('当前','下一张'),
    clear.replace('接下来','接下来别'),clear.replace('接下来','接下来如何'),clear+'吗？',clear+'再去打开笔记',
    clear+'等我说好了再改',clear.replace('305','3，05'),'他说'+clear,'假如'+clear]){
    await run(clear,peer).catch(()=>{})
    await run(peer,clear).catch(()=>{})
  }
  for(const name of ['当前','接下来帮我把当前','接下来，帮我把当前卡片','把当前卡片','接下来','当前卡片']){
    board.state.artifacts[0]!.title=name
    await run(clear).catch(()=>{})
  }
  board.state.artifacts[0]!.title='统计总览'
  board.state.selection.selectedNodeIds=['b','a']
  await run(clear).catch(()=>{})
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(0)
})

it('never guesses a role, bare courtesy homophone or changed measurement from an interrupted address',async()=>{
  const {board, run}=setup()
  const clear='请把当前卡片的高度改为215'
  const noisy='请把。当前。卡片的高度改为215。'
  for(const peer of [clear.replace('当前','刚才'),clear.replace('当前','右上那张'),clear.replace('215','235'),
    clear.replace('高度','宽度'),'不要'+clear,clear+'，再开一个',clear.replace('215','2。15'),clear+'吗']){
    await run(noisy,peer).catch(()=>{})
    await run(peer,noisy).catch(()=>{})
  }
  await run('麻烦以下。请把当前卡片的高度改为215','麻烦以下请把当前卡片的高度改为215').catch(()=>{})
  board.state.artifacts[0]!.title='当前。卡片'
  await run(noisy,clear).catch(()=>{})
  board.state.artifacts[0]!.title='第一张'
  board.state.selection.selectedNodeIds=['a','b']
  await run(noisy,clear).catch(()=>{})
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(0)
})

it('requires a single selection and an explicit object before 现在卡片',async()=>{
  const {board,run}=setup()
  const command='把现在卡片的宽改成310像素'
  for(const title of ['现在','现在卡片','卡片','把现在卡片']){
    board.state.artifacts[0]!.title=title
    await expect(run(command)).rejects.toThrow()
  }
  board.state.artifacts[0]!.title='本周汇总'
  for(const ids of [[],['b','c']]){
    board.state.selection.selectedNodeIds=ids
    await expect(run(command)).rejects.toThrow()
  }
  board.state.selection.selectedNodeIds=['b']
  for(const other of [command.slice(1),command.replace('的',''),command.replace('310','325'),
    command.replace('现在','左下角'),command+'等一下','只问问'+command]) await expect(run(command,other)).rejects.toThrow()
  expect(board.calls.every(c=>c.method==='inspect')).toBe(true)
  await run(command+'。',command.replace('310','三百一十'))
  expect(board.state.artifacts[1]).toMatchObject({width:310,title:'退货原因'})
  expect(board.calls.find(c=>c.method==='apply')?.args.expectedSelection).toEqual(['b'])
})

it('checks the complete corner address and literal title after a repeated edit verb',async()=>{
  const {board,run}=setup()
  const request='改一下右下卡片的标题，改成门店进度。'
  const device=request.replace(/[，。]/gu,'')
  for(const title of ['改一下右下','改一下右下卡片','右下卡片','右下']){
    board.state.artifacts[0]!.title=title
    await expect(run(request,device)).rejects.toThrow()
  }
  board.state.artifacts[0]!.title='本周汇总'
  for(const other of [device.replace('右下','右上'),device.replace('进度','进展'),
    device+'还是算了',device+'再把高度改成200','不要'+device,'能不能教我'+device,'他让我'+device])
    await expect(run(request,other),other).rejects.toThrow()
  expect(board.calls.every(c=>c.method==='inspect')).toBe(true)
  await run(request,device)
  expect(board.state.artifacts[0]).toMatchObject({title:'门店进度',excerpt:'原始内容d'})
})

it('checks a verb before a card corner against ambiguous titles and the second spoken address',async()=>{
  const name='客流变化'+String(randomInt(200,900))
  const command='改左上卡片标题为'+name
  for(const literal of ['左上','左上卡片','左上卡片标题','改左上卡片','改左上卡片的标题']){
    const {board,run}=setup()
    board.state.artifacts[0]!.title=literal
    await expect(run(command,command)).rejects.toThrow()
    expect(board.calls.some(c=>c.method==='apply')).toBe(false)
  }
  const {board,run,model,navigate}=setup()
  board.state.selection.selectedNodeIds=['a']
  const before=structuredClone(board.state.artifacts)
  for(const peer of [command.replace('左上','当前'),command.replace('上','下'),command+'，算了',
    '先别'+command,command.replace(name,'其他指标'),command+'，再改高度']){
    await run(command,peer).catch(()=>{})
    expect(board.state.artifacts,peer).toEqual(before)
  }
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
  await run(command+'。',command)
  const height=randomInt(200,260)
  await run('设置右下角组件的高度为'+height+'像素')
  expect(board.state.artifacts).toEqual(before.map(c=>c.id==='a'?{...c,title:name}:c.id==='d'?{...c,height}:c))
  expect(model).not.toHaveBeenCalled()
  expect(navigate).not.toHaveBeenCalled()
})

it('binds fronted property verbs to the full current selection and preserves the new value',async()=>{
  const {board,run,model,navigate}=setup()
  const before=structuredClone(board.state.artifacts)
  await run('修改当前组件的标题为客户留存。','修改当前组件的标题为客户留存')
  await run('请设选中的卡片高度到225像素','请设选中的卡片高度到二百二十五像素')
  expect(board.state.artifacts).toEqual(before.map(n=>n.id==='b'?{...n,title:'客户留存',height:225}:n))
  expect(board.calls.filter(c=>c.method==='apply').map(c=>c.args.expectedSelection)).toEqual([['b'],['b']])
  expect(model).not.toHaveBeenCalled()
  expect(navigate).not.toHaveBeenCalled()
})

it('rejects ambiguous fronted assignments and incomplete or conflicting readings',async()=>{
  const t='改当前卡片标题为营收对比'
  const samples: Array<{local?:string;text?:string;ids?:string[];literal?:string}>=[
    {ids:[]},{ids:['a','b']},{literal:'改当前卡片'},{literal:'当前卡片标题'},
    {literal:'当前卡片'},{literal:'当前'},{local:'改当前卡片标题为成本'},
    {literal:'选中的卡块',text:'请换当前选中的卡块主标题成新标题',local:'请换当前选中的卡块主标题成新标题'},
    {local:'改右上卡片标题为营收对比'},{local:'当前卡片标题为营收对比'},
    {text:t+'还是改为库存',local:t+'还是改为库存'},
    ...['不要','我刚才说'].map(p=>({text:p+t,local:p+t}))
  ]
  for(const {local=t,text=t,ids=['b'],literal='其他'} of samples){
    const {board,run}=setup()
    board.state.selection.selectedNodeIds=ids
    board.state.artifacts[0]!.title=literal
    const before=structuredClone(board.state.artifacts)
    await run(text,local).catch(()=>{})
    expect(board.state.artifacts).toEqual(before)
    expect(board.calls.some(c=>c.method==='apply')).toBe(false)
  }
})

it('binds 当前卡片 to exactly one live selection for size and title and carries it through commit',async()=>{
  const {board,run,model,navigate}=setup()
  const initial=structuredClone(board.state.artifacts)
  await run('请把当前这张卡片的宽度设为330像素，高度改成215像素。',
    '请把当前这张卡片的宽度设为三百三十像素高度改成二百一十五像素')
  expect(board.state.artifacts[1]).toMatchObject({width:330,height:215,title:'退货原因'})
  await run('将当前卡片的名称改成库存管理')
  expect(board.state.artifacts[1]).toMatchObject({width:330,height:215,title:'库存管理'})
  await run('把当前的组件高度改为225像素')
  expect(board.state.artifacts[1]).toMatchObject({width:330,height:225,title:'库存管理'})
  expect(board.state.artifacts.filter(n=>n.id!=='b')).toEqual(initial.filter(n=>n.id!=='b'))
  const writes=board.calls.filter(c=>c.method==='apply')
  expect(writes.map(c=>c.args.expectedSelection)).toEqual([['b'],['b'],['b']])
  expect(model).not.toHaveBeenCalled()
  expect(navigate).not.toHaveBeenCalled()
})

it('requires an explicit current demonstrative and one live selection for abbreviated card roles',async()=>{
  const {board,run,model}=setup()
  const before=structuredClone(board.state.artifacts)
  const w='把现在这张卡的宽直接改成365吧'
  await run(w,'把现在这张卡的宽直接改成三百六十五吧。')
  await run('麻烦把当前这一张卡的高度改为182像素')
  expect(board.state.artifacts).toEqual(before.map(n=>n.id==='b'?{...n,width:365,height:182}:n))
  expect(board.calls.filter(c=>c.method==='apply').map(c=>c.args.expectedSelection)).toEqual([['b'],['b']])
  expect(model).not.toHaveBeenCalled()
  const saved=structuredClone(board.state.artifacts)
  const q=w.replace('365','345')
  for(const bad of [q.replace('现在这张卡','现在这张信用卡'),q.replace('现在这张','现在那张'),
    q.replace('现在这张','之前那张'),q+'别改了','你是说'+q+'吗？']){
    await run(bad).catch(()=>undefined)
    expect(board.state.artifacts,bad).toEqual(saved)
  }
  for (const title of ['现在这张卡','把现在这张卡','这张卡','现在','现在这张卡片','卡','现在这张卡的宽直接']) {
    board.state.artifacts[0]!.title=title
    await run(q).catch(()=>undefined)
    expect(board.state.artifacts[1]!.width,title).toBe(365)
    expect(board.state.artifacts[0]!.width,title).toBe(260)
    expect(board.state.artifacts[0]!.title,title).toBe(title)
  }
  board.state.artifacts[0]!.title='研讨进度'
  for (const ids of [[],['d','b']]) {
    board.state.selection.selectedNodeIds=ids
    await expect(run(q)).rejects.toThrow()
  }
  board.state.selection.selectedNodeIds=['b']
  board.beforeCommit=()=>{board.state.selection.selectedNodeIds=['a']}
  await expect(run(q)).rejects.toThrow()
  expect(board.state.artifacts[1]!.width).toBe(365)
})

it('keeps the selected card and complete numeric operands when spoken acknowledgement precedes a size',async()=>{
  const {board,run}=setup()
  const before=structuredClone(board.state.artifacts)
  await run('好，当前卡片的宽度设成315','好当前卡片的宽度设成三百一十五')
  expect(board.state.artifacts).toEqual(before.map(n=>n.id==='b'?{...n,width:315}:n))
  for(const title of ['当前','好当前','好当前卡片']){
    board.state.artifacts[0]!.title=title
    await run('好当前卡片的宽度设成325').catch(()=>undefined)
  }
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
})

it('rechecks every dimension before accepting a confirmed unit in the canvas executor',async()=>{
  const {board,client,binding,model}=setup()
  const text='把当前卡片的宽度改成315像素，同时把高度改为215像素。'
  const local=text.replaceAll('像素','向左')
  const apply=(spoken:string,device:string,pixelUnits?:true,readOnly=false)=>
    client.run({text:spoken,local:device,binding,pixelUnits,readOnly},new AbortController().signal,vi.fn())
  await apply(text,local).catch(()=>{})
  await apply(text,local,true,true).catch(()=>{})
  for(const bad of [local+'再左移',local.replace('向左','向左移动'),local.replace('当前','左下'),
      local.replace('315','3，15'),local.replace('215','225'),local+'吗',local.replace('高度','宽度')]){
    await apply(text,bad,true).catch(()=>{})
  }
  for(const bad of [text.replace('像素','向左'),text.replace('像素',''),text.replace('215','225'),text+'取消'])
    await apply(bad,local,true).catch(()=>{})
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
  const before=structuredClone(board.state.artifacts)
  await apply(text,local,true)
  expect(board.state.artifacts).toEqual(before.map(n=>n.id==='b'?{...n,width:315,height:215}:n))
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
  expect(model).not.toHaveBeenCalled()
})

it('requires a second imperative and agreement on every operand before accepting a homophonic size verb',async()=>{
  const {board,run}=setup()
  const words='当前卡片的高度掉到230，宽度改为320'
  const clear=words.replace('掉到','调到')
  for(const bad of [words,clear+'吗',clear.replace('宽度','高度'),clear.replace('320','310'),
    clear.replace('230','2 30'),clear.replace('当前','左上'),clear.replace('改为320','保持原样')])
    await run(words,bad).catch(()=>{})
  for(const bad of [clear.replace('230','2，30'),clear.replace('230','230，像素高'),clear.replace('宽度','宽度不'),
    '当前卡片的高度调到230','当前卡片的高度调到230，宽度320','当前卡片标题改成高度调到230宽度改为320'])
    await run(bad.replace('调到','掉到'),bad).catch(()=>{})
  for(const join of ['同时','然后','接着','并且','再','同时再']){
    const both='当前卡片的高度调到230，'+join+'把宽度改为320'
    for(const bad of [both+'吗',both+'不要了',both.replace('230','2 30'),both.replace('把宽','把左下卡片的宽'),
      both.replace('改为','现在是'),both.replace('宽度','高度'),both.replace('高度','高度别')]){
      await run(bad.replace('调到','掉到'),bad).catch(()=>{})
    }
    for(const other of [both.replace('230','235'),both.replace('当前','右上'),both.replace('320','322')]){
      await run(both.replace('调到','掉到'),other).catch(()=>{})
    }
  }
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
})

it.each([
  ['把当前卡片的高度改成215，然后把宽度改为315', '把当前卡片的高度改成二百一十五然后把宽度改为三百一十五'],
  ['当前卡片的高度掉到215，宽度改为315。','当前卡片的高度调到215宽度改为315'],
  ['当前卡片的高度掉到215，同时把宽度改为315。','当前卡片的高度调到215同时把宽度改为315'],
  ['请把右上那张卡片的宽度调到315像素，并且将高度设为215像素','请把右上那张卡片的宽度掉到315像素并且将高度设为215像素'],
  ['当前组件的高度调到215，接着再把宽度调到315','当前组件的高度调到215接着再把宽度掉到315'],
  ['请把当前卡片的宽度改为315，像素高度调到215', '请把当前卡片的宽度改为315像素高度调到215'],
  ['把右上卡片宽度设成315像素，高度调到215','把右上卡片宽度设成315像素高度掉到215'],
  ['请把当前组件宽度调到315像素，同时把高度设成215像素', '请把当前组件宽度调到315像素同时把高度设成215像素'],
  ['右上那张卡片宽度改成315，接着再将高度也调至215', '右上那张卡片宽度改成315接着再将高度也调至215'],
  ['把右上卡片的高度改成215，宽度改成315吧。', '把右上卡片的高度改成215宽度改成315吧'],
  ['把当前卡片的宽高都调到315和215像素。', '把当前卡片的宽高都调到三百一十五和二百一十五像素'],
  ['右上那张卡片的高宽分别设为215像素和315像素', '右上那张卡片的高宽分别设为215像素和315像素'],
])('combines two explicitly linked dimensions into one board change (%s)', async (words, local) => {
  const {board, run, model} = setup()
  const before = structuredClone(board.state.artifacts)
  await run(words, local)
  expect(board.state.artifacts).toEqual(before.map(n => n.id === 'b' ? {...n, width:315, height:215} : n))
  expect(board.calls.filter(c => c.method === 'apply')).toHaveLength(1)
  expect(model).not.toHaveBeenCalled()
})

it('rejects the entire paired measurement for a duplicate, mismatch, clause or new unconfirmed subject', async () => {
  const {board, run} = setup()
  const before = structuredClone(board.state.artifacts)
  const first = '当前卡片宽度设成285，然后再把'
  const full = first + '高度改为240'
  for (const rest of ['宽度改为240', '高度改为', '高度改为2，40', '高度改为260',
    '高度改为240算了', '右上卡片高度改为240', '高度改为240再复制', '高度别改为240']) {
    await run(full, first + rest).catch(() => {})
    await run(first + rest, full).catch(() => {})
  }
  expect(board.calls.filter(c => c.method === 'apply')).toHaveLength(0)
  expect(board.state.artifacts).toEqual(before)
})

it.each(['嗯，不好看，刚才那步先撤掉。','你把上一次的修改给我撤回来吧。',
  '还是刚才那个好，把这次编辑撤销吧。','刚刚我请你做的更改，帮忙撤销掉。',
  '撤销刚才的编辑。','诶，刚刚那次编辑赶紧给我撤了。','帮我撤销上一步的修改吧',
  '刚才那个编辑，往回撤一步就成。','请把刚刚这次修改只退回一步吧','上一步的改动请回退一次',
  '把刚刚的改动撤销掉','刚才这项编辑麻烦给我撤回来。','刚才那一步修改请你帮我撤销掉。',
  '把刚才改的那一步给我撤了就好。','刚刚做的这一步帮我撤回来吧','请把刚才改过的那下撤掉就行',
  '撤销刚才做的那次操作','把刚才做的那项给我撤回来',
  '把刚才改的撤了，回到原样。','把刚刚那步改动撤回来，恢复原样',
  '撤了刚才的编辑，恢复到之前看板状态','把刚刚那次修改撤回来，还原成原来的画布状态。',
  '请把看板上刚才那一次调整给撤了，别的都不动。','把刚才画布上改的这一步给我撤回',
  '撤掉刚刚在看板上做的那一下','帮我撤销画板里刚才改过的那一项，其他保持原样。',
  '只撤销最后一步，之前的操作都保留。','前面的修改保持原样，就撤销最近那一次',
  '把刚才看板上最后改的那一处撤销了，别的都保持不变。',
  '帮我撤回刚刚在画布里改的最后一处，其他地方别动。',
  '把刚才那一下撤了就好，前面做的你别动。','之前改的不要动，只撤销刚刚那一下！',
  '把刚才的看板操作撤掉，其他都保持不变。','刚才最后修改的那处帮我撤掉，其他地方都照旧。',
  '嘿，看板上刚才改的最后一处给我撤了，别的都别动。','哎，赶紧把刚才那一步撤销掉，别改之前的东西！',
  '请只撤回刚刚的画布操作，其他内容不要动。','之前的修改别动，帮我撤掉刚才最后调整的那一处。',
  '方才这次调整给我撤销吧，其他的都留着。','哎，刚刚那下编辑帮我退回去吧，之前的留着。','嗯，还是撤掉刚才那一下吧。',
  '把刚才改的撤了，恢复原状。','撤销刚才的编辑操作。','刚才那一步给我撤回去吧。','刚才这个编辑给我撤销一下吧。','刚才改卡片的这一步撤了吧。',
  '就把我刚才对卡片做的修改撤回一下。',
  '请把你刚刚对组件做的那次调整撤销掉',
  '把方才对卡片做的那一处更改帮我撤掉吧',
  '刚刚那步，帮我退回去。',
  '刚才这步给我撤销一下吧。',
  '麻烦先将刚才改组件的那一下撤掉吧','请先把刚刚修改卡片的这一步撤回来',
  '刚刚编辑的这一步帮我撤了吧','先把方才调整卡片的那一次撤销',
  '把刚刚这一次修改撤销，恢复原先的样子','请把刚才这步编辑撤掉，还原到之前的状态',
  '请把我刚才对卡片做的修改撤销一下',
  '把我刚才改的这一步给退回去。','将刚刚调整的那1步给撤销掉','哦，把我刚修改过的那一步帮我撤回吧。',
  '把刚才改的那步撤掉，我再看看。','哦对，把刚修改的这一步帮我退回来吧。','请将刚刚调整的这一步撤回就行。',
  '麻烦把刚才那次编辑撤销掉，别改别的。','撤回刚刚这一步调整，不要动其他地方。',
  '请你撤回方才改卡片的那次','将刚刚那次修改操作撤销一下，还原成原来的样子'])(
  'undoes an implicit edit only with a fresh receipt on the same selection (%s)',async words=>{
    const {board,run}=setup()
    const resize='把右下卡片的高度改为235像素'
    const before=structuredClone(board.state.artifacts)
    expect(interfaceCandidate(words,'research')).toBe(true)
    await expect(run(words)).rejects.toThrow()
    await run(resize)
    expect(await run(words)).toContain('撤销')
    expect(board.state.artifacts).toEqual(before)
    await expect(run(words)).rejects.toThrow()
    await run(resize)
    board.state.selection.selectedNodeIds=['d']
    await expect(run(words)).rejects.toThrow()
    expect(board.calls.filter(c=>c.method==='undo')).toHaveLength(1)
  },
)

it('checks both card-edit readings against one field, the live revision and an unchanged selection',async()=>{
  const ask='就把我刚才对卡片做的修改撤回一下'
  for(const [edit,peer] of [
    ['把右下卡片的高度改为235像素',ask.replace('我','你')],
    ['把右下卡片的高度改为235像素',ask.replace('修改','调整')],
    ['把右下卡片的高度改为235像素',ask.replace('刚才','刚刚')],
    ['把右下卡片的高度改为235像素',ask.replace('一下','一')],
    ['把右下卡片的高度改为235像素，宽度改为245像素',ask],
  ] as const){
    const f=setup()
    await f.run(edit)
    const before=structuredClone(f.board.state.artifacts)
    await f.run(ask,peer).catch(()=>{})
    expect(f.board.state.artifacts,peer).toEqual(before)
    expect(f.board.calls.some(c=>c.method==='undo')).toBe(false)
    expect(f.model).not.toHaveBeenCalled()
  }
})

it.each([
  '就把我刚才对卡片做的修改撤回一下吗？',
  '把我刚才对卡片做的所有修改撤掉',
  '你刚才对卡片做的修改撤回了吗',
  '把刚才这次编辑撤销，恢复到上周的状态','把刚才那次调整撤回再保存',
  '先把刚刚修改卡片的这两步撤回来','我说先把刚才改卡片的那一下撤掉',
  '刚才那步我想想',
  '把刚刚对卡片做的两次调整撤销',
  '把我刚才对工作表做的修改撤回一下',
  '就把我之前对卡片做的修改撤回一下',
  '把刚才对卡片做的修改撤回一下再撤',
  '把我刚才对卡片做的修改撤回一下别动',
  '刚刚那部帮我退回去',
  '她刚才那步给我退回去',
  '撤回刚才那一步的语音输入',
  '把我刚才改的这一步给退回去吗？','把刚才改的那两步给退回去','把我之前改的那一步给退回去',
  '把刚刚改的这一步给退回去然后清空','他说把刚才调整的这一步给退回去','别把我刚才改的这一步给退回去',
  '还是刚才那个好','不好看，刚才那步先别撤掉。','上一次的两次修改，给我撤回来吧',
  '还是原来那个好，把这次付款撤销吧','刚才他让你做的编辑，帮忙撤销掉。',
  '刚才改的撤了没','把刚才改的撤了恢复原状然后改名字','别把刚才改的撤了恢复原状',
  '撤了刚才的编辑恢复到之前另一个看板状态','撤了刚才的编辑，恢复到之前看板状态吗？',
  '撤掉刚刚那步改动恢复到另一个画板的状态','撤掉刚才的编辑，恢复到之前看板状态再改标题',
  '刚才那个编辑往回撤两步','刚才那个编辑往回撤一步了吗','刚才那个编辑往回撤一步再清空',
  '往回撤一步就成','同事说刚才那个编辑往回撤一步就行','刚才那个编辑不要往回撤一步',
  '刚刚那项编辑能不能给我撤回来','要把刚才的改动撤销掉吗？','把刚才的编辑撤销掉两次',
  '之前那项编辑请给我撤回来','刚刚两次改动麻烦给我撤回来','别把刚刚的改动撤销掉',
  '请把看板上刚才那几次调整给撤了，别的都不动。','撤回之前在看板上改的第二步',
  '把刚才画布上改的这一步给我撤回，别的也撤了','不要撤掉刚刚在看板上做的那一下',
  '请把看板上刚才那一次调整给撤了，别的不动吗？','撤销刚才在表格里改的那一下',
  '撤销刚才做的那几步','把刚才做的那下给我撤回来了吗','刚才做的那项先别撤回',
  '上一次做的那次操作和今天的都撤了','撤销刚才做的那次付款','撤销刚才做的那项任务',
  '撤销刚才的编辑操作吗','把刚才改的两次都撤了','昨天说把刚才改的撤了','撤销上一步的编辑操作，恢复出厂设置',
  '只撤销最后两步，前面的操作都保留','只撤销最后一步，之前的操作都保留吗？','在表格里撤销刚才那次修改吧',
  '刚才的修改保留，就撤回最后一次修改','前面的修改保留，只撤销刚才的付款','前面的修改保留，就撤销前一次',
  '把刚才的看板操作撤掉，其他都保持不变了吗？','刚才最后修改的那处先别撤掉，其他地方都照旧。',
  '刚才表格里最后改的那一处撤销了，别的都不变','把刚才看板上最后改的那两处撤销了，别的都不变',
  '把刚才那一下撤了就好，前面做的你也撤了','刚才那一下撤了，前面做的你别动吗',
  '之前改的不要动，只撤销刚刚那两下','把刚刚那一下撤了，前面的标题你别动',
  '撤销了刚才画布上改的最后一处，其他不动。','刚才最后改的那一处撤销了，前面做的别动。',
  '他说把刚才的看板操作撤掉，其他都保持不变','撤掉刚才改的最后两处，其他都别动',
  '把表格上刚才改的最后一处给我撤了，别的都别动。','把刚才那一步撤销掉，别改之前的东西，也别撤了。',
  '把刚才那一步撤销掉，别改之前的宽度。','嘿，把刚才的动作重复一遍，别改之前的东西！',
  '麻烦把刚才那两次编辑撤销掉，别改别的。','把刚刚那次修改撤回来，别改别的再清空画布。',
  '把刚才改的两步撤掉，我再看看。','把刚改的这一步给我退回来吗？','把刚才改的那步撤掉，再把上一条也撤销。',
  '刚才那一步给我撤回去吗','刚才这个编辑撤了','他刚才那一步给我撤回去吧','刚才改卡片的两步撤了吧',
  '撤了刚才那一步','撤回刚才那一步并且删除消息','上周那个编辑给我撤回去','撤回刚才那一步先不要做',
  '把刚才改的撤了，恢复之前的文档','撤销刚才的编辑操作，不对，先等一下'])(
  'refuses an ambiguous restoration even beside a fresh matching receipt (%s)',async words=>{
    const {board,run}=setup()
    await run('把右下卡片的高度改为235像素')
    const before=structuredClone(board.state.artifacts)
    await run(words).catch(()=>{})
    expect(board.state.artifacts).toEqual(before)
    expect(board.calls.some(c=>c.method==='undo')).toBe(false)
  })
it('requires identical speech and exactly one changed field for a short reversal',async()=>{
  const words='把方才那一步调整撤掉吧，之前的都留着'
  for(const peer of [undefined,'撤销刚才的编辑','别人说'+words,'别'+words,words+'吗？',words+'然后再撤一步',
    words.replace('方才','上回'),words.replace('之前的都留着',''),words.replace('那一步','那两步'),
    words.replace('调整','付款'),words.replace('调整','表格修改'),words.replace('之前的','这一次的')]){
    const f=setup()
    await f.run('把左下卡片的高度改为208像素')
    const before=structuredClone(f.board.state.artifacts)
    const run=peer?f.run(words,peer):f.client.run({text:words,binding:f.binding},new AbortController().signal,vi.fn())
    await expect(run).rejects.toThrow()
    expect(f.board.state.artifacts).toEqual(before)
    expect(f.board.calls.some(c=>c.method==='undo')).toBe(false)
  }
  const f=setup()
  await f.run('把当前卡片的宽度设为325像素，高度改成215像素')
  await expect(f.run(words)).rejects.toThrow()
  expect(f.board.calls.some(c=>c.method==='undo')).toBe(false)
})
it('never expands one protected location to a batch or ignores a missing preservation clause',async()=>{
  const {board,run,model}=setup()
  const q='刚才最后改的那一处帮我撤掉，其他地方都照旧'
  await run('把左上和右下的宽度都改为310像素')
  const before=structuredClone(board.state.artifacts)
  await expect(run(q)).rejects.toThrow()
  expect(board.state.artifacts).toEqual(before)
  await run('把当前卡片的宽度设为325像素，高度改成215像素')
  await expect(run(q)).rejects.toThrow()
  expect(board.state.artifacts[1]).toMatchObject({height:215,width:325})
  const scoped=setup()
  await scoped.run('把当前卡片的宽度设为325像素，高度改成215像素')
  await expect(scoped.run('把刚才画布上最后改的那一处撤销了，别的都保持不变。')).rejects.toThrow()
  expect(scoped.board.calls.some(c=>c.method==='undo')).toBe(false)
  const undo='麻烦把刚才的看板操作撤掉，其他都保持不变'
  for (const bad of ['撤销刚才的编辑',q,undo+'吗',undo+'先别撤销',undo.replace('看板','表格'),undefined]) {
    const live=setup()
    await live.run('把左下卡片的高度改为208像素')
    const changed=structuredClone(live.board.state.artifacts)
    if (bad) await expect(live.run(undo,bad)).rejects.toThrow()
    else await expect(live.client.run({text:q,binding:live.binding},new AbortController().signal,vi.fn())).rejects.toThrow()
    expect(live.board.state.artifacts).toEqual(changed)
    expect(live.board.calls.some(c=>c.method==='undo')).toBe(false)
    expect(live.model).not.toHaveBeenCalled()
  }
  expect(model).not.toHaveBeenCalled()
  expect(board.calls.some(c=>c.method==='undo')).toBe(false)
})

it('keeps earlier board edits even when the new edge and the earlier edge belong to one card',async()=>{
  const {board,run}=setup()
  await run('把右下卡片的高度改为235像素')
  const middle=structuredClone(board.state.artifacts)
  await run('把右下卡片的宽度调到324像素')
  expect(board.state.artifacts).not.toEqual(middle)
  await expect(run('只撤销最后一步，之前的操作都保留。','前面的修改保持原样，就撤销最近那一次')).resolves.toContain('撤销')
  expect(board.state.artifacts).toEqual(middle)
  expect(board.calls.filter(c=>c.method==='undo')).toHaveLength(1)
})
it('requires a new edit receipt after a failed board edit, even with an explicit board qualifier',async()=>{
  const {board,run}=setup()
  const undo='把刚才看板上改的那一下给我撤了。'
  await run('把右下卡片的高度改为235像素')
  await expect(run('把左上卡片的高度改为210像素','把右上卡片的高度改为210像素')).rejects.toThrow()
  await expect(run(undo)).rejects.toThrow()
  expect(board.calls.some(c=>c.method==='undo')).toBe(false)
  const saved=structuredClone(board.state.artifacts)
  await run('把左上卡片的高度改为210像素')
  await expect(run(undo,undo.replace('那一下','那一项'))).resolves.toContain('撤销')
  expect(board.state.artifacts).toEqual(saved)
  expect(board.calls.filter(c=>c.method==='undo')).toHaveLength(1)
})
it('accepts different classifiers for one just-completed board edit only with matching witnesses',async()=>{
  const {board,run}=setup()
  const before=structuredClone(board.state.artifacts)
  const words='把刚才做的那下给我撤回来。'
  const edit='把右下卡片的高度改为235像素'
  await run(edit)
  for (const second of ['把刚才做的那项','把刚才做的那项先别撤回来','把刚才做的那两项给我撤回来','把刚才做的那项工作给我撤回来']){
    const other=setup()
    await other.run(edit)
    await expect(other.run(words,second)).rejects.toThrow()
    // A rejected command invalidates the receipt even for a later valid undo.
    await expect(other.run(words)).rejects.toThrow()
    expect(other.board.calls.some(c=>c.method==='undo')).toBe(false)
  }
  await run(words,'把刚才做的那项给我撤回来')
  expect(board.state.artifacts).toEqual(before)
  expect(board.calls.filter(c=>c.method==='undo')).toHaveLength(1)
})
it('checks the one-field receipt and both readings after a spoken objection',async()=>{
  const resize='把右下卡片的高度改成'+randomInt(196,254)+'像素'
  const main='这一步改得不太合适，麻烦你撤销一步吧'
  for(const text of [main,'刚才那下改完不好看，撤了吧','哎不对，这一次帮我给撤了']){
    const {board,run,model}=setup()
    const before=structuredClone(board.state.artifacts)
    await run(resize)
    expect(interfaceCandidate(text,'research'),text).toBe(true)
    expect(await run(text,text.replace('，','')+'。')).toContain('撤销')
    expect(board.state.artifacts).toEqual(before)
    await expect(run(text)).rejects.toThrow()
    expect(model).not.toHaveBeenCalled()
  }
  for(const peer of ['batch','别'+main,'有人说'+main,main+'吗？',main+'再改一次',main.replace('撤销','别撤销'),
    main.replace('一步','两步'),main.replace('这一步','上次'),main.replace('不太','不'),main+'稍等']){
    const {board,run}=setup()
    await run(peer==='batch'?'把当前卡片的宽度设为325像素，高度改成215像素':resize)
    const before=structuredClone(board.state.artifacts)
    await expect(run(main,peer==='batch'?main:peer)).rejects.toThrow()
    expect(board.state.artifacts).toEqual(before)
    expect(board.calls.some(c=>c.method==='undo')).toBe(false)
  }
})
it('uses a single fresh board edit for a spoken action with a trailing reference to the last step',async()=>{
  const resize='把右下卡片的高度改为'+randomInt(198,228)+'像素'
  for(const words of ['刚刚对卡片做的最后那一步，给我撤销了吧。',
    '帮我撤回刚才对组件做的那一次调整','将刚才的编辑撤了，直接恢复原状。','请把刚刚在画布里改的那一下撤掉']){
    const {board,run,model}=setup()
    const before=structuredClone(board.state.artifacts)
    expect(interfaceCandidate(words,'research'),words).toBe(true)
    await expect(run(words)).rejects.toThrow()
    await run(resize)
    expect(await run(words,words.replace(/[，。]/gu,''))).toContain('撤销')
    expect(board.state.artifacts).toEqual(before)
    await expect(run(words)).rejects.toThrow()
    await run(resize)
    board.state.selection.selectedNodeIds=['a']
    await expect(run(words)).rejects.toThrow()
    expect(board.calls.filter(c=>c.method==='undo')).toHaveLength(1)
    expect(model).not.toHaveBeenCalled()
  }
})

it('never undoes an ambiguous, reported, mismatched or expired recent edit',async()=>{
  const {board,run}=setup()
  const stamp=vi.spyOn(Date,'now')
  try {
    const started=Date.now()
    await run('把右下卡片的高度改为235像素')
    stamp.mockReturnValue(started+60_000)
    await expect(run('撤销刚才的编辑')).rejects.toThrow()
    for (const words of ['上次他说撤销刚才的编辑','刚才那次编辑撤了没？','不要撤销刚才的编辑',
      '撤销刚才的编辑行吗','撤销刚才那两次编辑','其实要撤销刚才的编辑然后再调高度']) {
      await run(words).catch(()=>undefined)
    }
    expect(board.calls.filter(c=>c.method==='undo')).toHaveLength(0)
  } finally {stamp.mockRestore()}
})

it('checks corner measurements even when only one reading has a spoken particle', async () => {
  const {board,run} = setup()
  const first = '把左上那张卡片的高度改成215像素'
  await run(first+'呗。', first)
  expect(board.state.artifacts.find(n=>n.id==='a')!.height).toBe(215)
  const next = '右上那张卡片的宽调到325，高调到235'
  await run('嘿，快把'+next+'哦！','把'+next)
  expect(board.state.artifacts[1]).toMatchObject({width:325,height:235})
  const changed = next.replace('325','345')
  for(const body of [changed.replace('235','238'), changed.replace('右上','右下'), changed+'倍', changed+'厘米',
    changed+'不要动', changed+'好吗？', changed.replace('345','34，5')]) {
    await run('请把'+body, '把'+changed).catch(()=>undefined)
  }
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(2)
})

it('accepts a homophone of 呗 only after two identical explicit pixel measurements',async()=>{
  const {board,run}=setup()
  await run('哎，快把现在这卡片的高度改成253像素呗！','哎快把现在这卡片的高度改成253像素倍')
  expect(board.state.artifacts[1]).toMatchObject({height:253})
  const request='把左下角卡片的宽度设为326像素，高度改为246像素'
  const device=request.replace('，','')
  await run(request+'倍',device+'呗')
  expect(board.state.artifacts[2]).toMatchObject({height:246,width:326})
  const before=structuredClone(board.state.artifacts)
  const base='把当前卡片的高度改成210像素'
  for(const [a,b] of [[base+'倍',base+'倍'],[base+'倍',base],[base+'倍',base+'呗算了'],
    [base+'倍',base.replace('210','215')+'呗'],[base+'倍',base.replace('当前','左上')+'呗'],
    [base+'倍',base.replace('210','2，10')+'呗'],[base+'倍',base.replace('像素','厘米')+'呗'],
    [base+'倍',base+'呗？'],[base+'倍',base+'呗，然后再加二十'],[base+'呗',base+'\n倍'],
    ['把当前卡片的宽度改成330呗','把当前卡片的宽度改成330倍'],
    ['把右下角卡片的标题改成高度改为250像素呗','把右下角卡片的标题改成高度改为250像素倍']]){
    await run(a!,b!).catch(()=>undefined)
  }
  expect(board.state.artifacts).toEqual(before)
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(2)
})

it('requires an explicit command and an absolute pixel unit before a final weak syllable',async()=>{
  const {board,run}=setup()
  const base='把左下卡片的宽度调到316像素'
  await run(base+'呗。',base+'为')
  expect(board.state.artifacts[2]).toMatchObject({width:316})
  const next='请把右上角卡片的高度改成226像素'
  await run(next+'为',next+'呗')
  expect(board.state.artifacts[1]).toMatchObject({height:226})
  const before=structuredClone(board.state.artifacts)
  for(const other of [base+'为两倍',base+'为三百二十',base+'为？',base+'为先别改',base+'为然后重命名',
      base.replace('左下','右下')+'为',base.replace('316','216')+'为',base.replace('宽','高')+'为',
      base.replace('像素','厘米')+'为',base.replace('316','3，16')+'为']){
    await run(base+'呗',other).catch(()=>undefined)
  }
  await run(base+'为',base+'为').catch(()=>undefined)
  await run(base+'呗？',base+'为').catch(()=>undefined)
  await run(base.replace('像素','呗'),base.replace('像素','为')).catch(()=>undefined)
  expect(board.state.artifacts).toEqual(before)
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(2)
})

it('checks a clipped sentence-final particle after a pixel value against the other reading',async()=>{
  const {board,run}=setup()
  const request='帮我把左下卡片的宽度改成325像素'
  await run(request+'吧。',request+'版')
  expect(board.state.artifacts[2]).toMatchObject({width:325})
  const next='将右上那张卡片的高度设为224像素'
  await run(next+'版',next+'吧')
  expect(board.state.artifacts[1]).toMatchObject({height:224})
  const before=structuredClone(board.state.artifacts)
  for (const bad of ['版','吧？','倍','吧算了','吧还是不动了','吧先别改','吧你觉得呢']){
    await run(request+'版',request+bad).catch(()=>undefined)
  }
  for(const other of [request.replace('325','350'),request.replace('左下','右下'),request.replace('325','3，25'),
      request.replace('像素','厘米'),request.replace('宽','高')]){
    await run(other+'版',request+'吧').catch(()=>undefined)
  }
  const label='把左下卡片的标题改成宽度改成320像素'
  await run(label+'版',label+'吧').catch(()=>undefined)
  expect(board.state.artifacts).toEqual(before)
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(2)
})

it('binds a colloquial size request to the checked selection even if a classifier was dropped', async () => {
  const {board, run} = setup()
  const phrase = '嘿，把现在这卡片的宽直接改成340像素呗。'
  const device = '嘿把现在这个卡片的宽直接改成340像素呗'
  const quick = '哎，快把现在这张组件的高度改成230像素吧。'
  const paired = '给当前卡片的宽设成335，高设成235吧'
  for (const text of [phrase, device, quick, paired]) expect(interfaceCandidate(text, 'research'), text).toBe(true)
  for (const name of ['现在这卡片','这卡片','现在这个卡片','当前卡片']) {
    board.state.artifacts[0]!.title = name
    if (name === '当前卡片') await expect(run(paired)).rejects.toThrow()
    else await expect(run(phrase, device)).rejects.toThrow()
  }
  board.state.artifacts[0]!.title = '销售预测'
  for (const target of [[],['a','b']]) {
    board.state.selection.selectedNodeIds = target
    await expect(run(phrase, device)).rejects.toThrow()
  }
  board.state.selection.selectedNodeIds = ['b']
  await expect(run(phrase, device.replace('宽','高'))).rejects.toThrow()
  await expect(run(paired, paired.replace('235','238'))).rejects.toThrow()
  await expect(run(phrase, device.replace('现在这个','右下'))).rejects.toThrow()
  await expect(run(quick.replace('快把','别把'))).rejects.toThrow()
  await run(phrase,device)
  await run(quick)
  expect(board.state.artifacts[1]).toMatchObject({width:340,height:230})
  await run(paired)
  expect(board.state.artifacts[1]).toMatchObject({width:335,height:235})
  expect(board.calls.filter(c=>c.method==='apply').map(c=>c.args.expectedSelection)).toEqual([['b'],['b'],['b']])
})

it('requires a unique live selection even with an introductory filler and 现在这一张',async()=>{
  const {board,run,model,navigate}=setup()
  const phrase='嗯，把现在这一张卡片的高度调到255像素呗。'
  for(const title of ['现在','现在这一张','现在这一张卡片','这张卡片']) {
    board.state.artifacts[2]!.title=title
    await expect(run(phrase),title).rejects.toThrow()
  }
  board.state.artifacts[2]!.title='分析'
  for(const ids of [[],['b','c']]){
    board.state.selection.selectedNodeIds=ids
    await expect(run(phrase)).rejects.toThrow()
  }
  board.state.selection.selectedNodeIds=['b']
  await expect(run(phrase,phrase.replace('255','2558'))).rejects.toThrow()
  await expect(run(phrase,phrase.replace('这一张','那一张'))).rejects.toThrow()
  await expect(run(phrase+'先别动')).rejects.toThrow()
  await run(phrase,'嗯把现在这一张卡片的高度调到二百五十五像素呗')
  await run('哎把现在这张组件的宽度改成365像素吧')
  expect(board.state.artifacts[1]).toMatchObject({width:365,height:255})
  expect(board.calls.filter(c=>c.method==='apply').map(c=>c.args.expectedSelection)).toEqual([['b'],['b']])
  expect(model).not.toHaveBeenCalled()
  expect(navigate).not.toHaveBeenCalled()
})

it('uses one live selection for both dimensions of a deictic size request and checks the entire spoken role',async()=>{
  const {board,run,model}=setup()
  const before=structuredClone(board.state.artifacts)
  const height=randomInt(200,235),width=randomInt(314,356)
  const phrase='哎呀，赶快把我正在看的这张卡片宽度设为'+width+'，高度改到'+height+'像素吧。'
  for(const bad of [phrase.replace('这张','那张'),phrase.replace('我正在看的这张','左下'),
    phrase.replace(String(width),String(width+1)),phrase+'先别动',phrase.replace('吧。','行不行？')]){
    await run(phrase,bad).catch(()=>{})
    await run(bad,phrase).catch(()=>{})
    expect(board.state.artifacts,bad).toEqual(before)
  }
  await run(phrase,phrase,true).catch(()=>{})
  for(const selectedNodeIds of [[],['c','b']]){
    board.state.selection.selectedNodeIds=selectedNodeIds
    await expect(run(phrase)).rejects.toThrow()
  }
  board.state.selection.selectedNodeIds=['b']
  for(const label of ['我正在看的','我正在看的这张卡片','赶快把我正在看的','这张卡片']){
    board.state.artifacts[0]!.title=label
    await expect(run(phrase),label).rejects.toThrow()
  }
  board.state.artifacts[0]!.title=before[0]!.title
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(0)
  await run(phrase,phrase.replaceAll('，',''))
  expect(board.state.artifacts).toEqual(before.map(n=>n.id==='b'?{...n,width,height}:n))
  expect(board.calls.filter(c=>c.method==='apply').map(c=>c.args.expectedSelection)).toEqual([['b']])
  expect(model).not.toHaveBeenCalled()
})
it('does not guess a current card across title collisions, ambiguous selection or selection movement',async()=>{
  const {board,run}=setup()
  const words='把当前卡片的宽度调到335像素'
  await expect(run(words,words.replace('335','350'))).rejects.toThrow()
  await expect(run(words,words.replace('当前','左下角的'))).rejects.toThrow()
  await expect(run(words,words,true)).rejects.toThrow()
  for(const title of ['当前','当前卡片']){
    board.state.artifacts[0]!.title=title
    await expect(run(words)).rejects.toThrow()
    await expect(run('把当前卡片的标题改成访谈记录')).rejects.toThrow()
  }
  board.state.artifacts[0]!.title='其他'
  for(const ids of [[],['a','b']]){
    board.state.selection.selectedNodeIds=ids
    await expect(run(words)).rejects.toThrow()
    await expect(run('帮我把当前这张卡片的标题改成访谈记录')).rejects.toThrow()
  }
  expect(board.calls.every(c=>c.method==='inspect')).toBe(true)
  board.state.selection.selectedNodeIds=['b']
  board.beforeCommit=()=>{board.state.selection.selectedNodeIds=['d']}
  await expect(run(words)).rejects.toThrow(/选区/)
  expect(board.state.artifacts[1]).toMatchObject({width:320,title:'退货原因'})
})

it('binds paired measurement requests to both spoken names without borrowing another title',async()=>{
  const {board,run}=setup()
  expect(await run('帮我确认门店客流和退货原因各自宽度呗')).toMatch(/门店客流.*380.*退货原因.*320.*相差 60/)
  await expect(run('核对门店客流和虚拟大屏各自的尺寸')).rejects.toThrow()
  await expect(run('确认门店客流与退货原因分别的尺寸','确认门店客流与本周汇总分别的尺寸')).rejects.toThrow()
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(0)
})

it('checks selected roles against live selection and answers about a verified field only',async()=>{
  const {board,run}=setup()
  expect(await run('查下当前选中的标题还有实际宽高哈')).toMatch(/退货原因.*320.*240/)
  await run('就把当前选中项的宽度改成355像素','就把当前选中向的宽度改成355像素。')
  expect(await run('看看刚才改的宽度有没有生效呀？')).toMatch(/已核实.*退货原因.*355/)
  await expect(run('核对刚刚修改的高度生效了吗')).rejects.toThrow()
  await expect(run('把选中项的宽度改成375像素','把选中向的宽度改成325像素')).rejects.toThrow()
  await run('把右下位置的标题改叫库存变化哈')
  expect(board.state.artifacts.find(n=>n.id==='d')!.title).toBe('库存变化')
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(2)
})

it('uses explicit board roles for unambiguous read-only measurements and preserves complete names for writes',async()=>{
  const {board,run}=setup()
  expect(interfaceCandidate('把门店客流卡的宽调到420试试','research')).toBe(true)
  expect(await run('读一下客流卡的宽高，是320和240没错吧？')).toContain('门店客流，宽 380、高 260')
  await expect(run('上周汇总卡片的宽高是多少')).resolves.toContain('上周汇总，宽 340')
  await expect(run('核对汇总卡的尺寸是多少')).rejects.toThrow()
  await expect(run('把客流卡的宽调到420')).rejects.toThrow()
  await run('把门店客流卡的宽调到420，试试','把门店客流卡的宽调到420试试。')
  expect(board.state.artifacts.find(n=>n.id==='a')!.width).toBe(420)
  await run('把右下卡标题改为本月统计')
  expect(board.state.artifacts.find(n=>n.id==='d')!.title).toBe('本月统计')
  board.state.artifacts.find(n=>n.id==='c')!.title='本月统计卡'
  await expect(run('把本月统计卡的高度改成250')).rejects.toThrow()
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(2)
})

it('reads and edits the current board through the active capability catalog, using visual order instead of storage order',async()=>{
  const {board,run,navigate,model}=setup()
  const ask='研究看板上总共有多少张卡片，按顺序念一下标题'
  expect(interfaceCandidate(ask,'research')).toBe(true)
  expect(await run(ask)).toMatch(/4.*门店客流.*退货原因.*上周汇总.*本周汇总/)
  expect(await run('给我看看左上角那张卡片有多宽')).toMatch(/门店客流.*380/)
  expect(await run('第二个组件叫什么来着')).toContain('退货原因')
  expect(await run('现在选中的是哪张卡片')).toContain('退货原因')
  expect(board.calls.every(c=>c.method==='inspect')).toBe(true)
  expect(await run('把选中这张卡片的标题改成售后反馈')).toContain('售后反馈')
  expect(board.state.artifacts[1]).toMatchObject({title:'售后反馈',excerpt:'原始内容b'})
  expect(await run('把画布上售后反馈这张卡片的宽度调成三百五十像素','把画布上售后反馈这张卡片的宽度调成350像素')).toContain('350')
  expect(board.state.artifacts[1]!.width).toBe(350)
  expect(await run('撤销刚才那次看板修改')).toContain('撤销')
  expect(board.state.artifacts[1]).toMatchObject({width:320,title:'售后反馈'})
  expect(await run('帮我整理一下当前看板')).toContain('整理')
  expect(board.state.artifacts[0]!.x).toBe(20)
  expect(await run('撤销上一步画布操作')).toContain('撤销')
  expect(board.state.artifacts[0]!.x).toBe(840)
  expect(navigate).not.toHaveBeenCalled()
  expect(model).not.toHaveBeenCalled()
})
it('keeps inspection, unsupported operations, inconsistent transcripts and ambiguous references read-only',async()=>{
  const {board,run}=setup()
  const title='把右上角的组件标题换成账目核对'
  await expect(run(title,title.replace('右','左'))).rejects.toThrow()
  await expect(run(title,title.replace('核对','核算'))).rejects.toThrow()
  await expect(run(title,title,true)).rejects.toThrow()
  await expect(run(title,'看看右上角的组件用的什么标题？')).rejects.toThrow()
  for(const text of ['改一下卡片的标题','帮我把第一张卡片宽度改成七百','把第二张卡片的宽度调成二十像素',
    '整理一下看板然后删掉第二个组件','把最左边那张卡片的标题改成异议','把右上角那个卡片的标题改成新方案再发给小王',
    '如果我说整理画布会怎么样','把第一张卡片改成快报，不对，取消','把第一张卡片改成快报，第三张也要改',
    '把标题叫汇总的组件改成新数据','把卡片中的上周汇总这个标题改成今年，顺便调大一点']){
    await run(text).catch(()=>undefined)
    expect(board.calls.every(c=>c.method==='inspect'),text).toBe(true)
  }
  board.state.selection.selectedNodeIds=['a','b']
  await expect(run('给选中的卡片换个标题叫全国汇总')).rejects.toThrow()
  board.writable=false
  await expect(run(title)).rejects.toThrow()
  expect(board.calls.every(c=>c.method==='inspect')).toBe(true)
})
it('checks ownership and the last Siren receipt when undoing and refuses a stale or changed selection',async()=>{
  const {board,run,svc}=setup()
  const rename='把第一张卡片的标题改成达成率'
  const undo='撤销刚才的看板操作'
  await expect(run(undo)).rejects.toThrow()
  await run(rename)
  board.state.artifacts[1]!.title='人工调整'
  await expect(run(undo)).rejects.toThrow()
  expect(board.state.artifacts[1]!.title).toBe('人工调整')
  board.beforeCommit=()=>{board.state.selection.selectedNodeIds=['c']}
  await expect(run('把选中的卡片标题改成流水')).rejects.toThrow(/选区/)
  expect(board.state.artifacts[1]!.title).toBe('人工调整')
  board.beforeCommit=()=>{board.state.artifacts[0]!.width+=10}
  await expect(run('把右上角的卡片标题改成流水')).rejects.toThrow()
  expect(board.state.artifacts[1]!.title).toBe('人工调整')
  svc.bind({active:true,sessionId:'elsewhere',mode:'research'})
  await expect(run(rename)).rejects.toThrow()
})
it('handles a locked, unsupported or absent field before a write and never resubmits an unsynced mutation',async()=>{
  const {board,run}=setup()
  const rename='把第一张卡片的标题改成入住趋势'
  board.available=false
  await expect(run(rename)).rejects.toThrow()
  board.available=true
  board.field='caption'
  await expect(run(rename)).rejects.toThrow()
  board.field='title'
  expect(board.calls.every(c=>c.method==='inspect')).toBe(true)
  board.sync=false
  await expect(run(rename)).rejects.toThrow(/同步/)
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
})

it('opens the visible board lease only from the in-process host, before any chat attachment exists',async()=>{
  const board=boardFixture()
  const legacy=vi.fn()
  const visible=vi.fn(async(_chat:string,_doc:string,method:string,args:object)=>board.request(method,args))
  const svc=new ClientCapabilityService({
    owner:()=> 'fixture',canRead:()=>true,canWrite:()=>true,scheduled:()=>false,
    window:vi.fn(),send:vi.fn(),canvasAvailable:()=>false,canvas:legacy,visibleCanvas:visible
  })
  svc.bind({active:true,sessionId:'doc',mode:'research'})
  const fake={sessionId:'doc',turnId:'siren:prefix',authorityId:'prefix',authoritySeq:0,sourceInstruction:'读取看板',expectedMode:'research',method:'catalog'}
  const regular=await svc.request(fake)
  expect(regular.capabilities.some((c:{id:string;available:boolean})=>c.id==='canvas.inspect'&&c.available)).toBe(false)
  await expect(svc.request({...fake,source:'siren'})).rejects.toThrow()
  const host=createWorkHost({capabilities:svc,model:vi.fn(),undoPresentation:vi.fn()})
  const client=new ClientInterface(async()=>({token:'r',surface:'research',facts:{},fields:{}}),vi.fn(),()=>true,vi.fn(),host)
  expect(await client.run({text:'读一下看板上的组件名称',binding:host.current()},new AbortController().signal,vi.fn())).toContain('退货原因')
  expect(visible).toHaveBeenCalledOnce()
  expect(visible.mock.calls[0]!.slice(0,3)).toEqual(['doc','doc','inspect'])
  expect(legacy).not.toHaveBeenCalled()
})

it('separates dictated card contents from the request and keeps homophones out of write addresses',async()=>{
  const {board,run}=setup()
  expect(await run('把选中的卡片标题改成退款进度哈。','把选中那张卡片的名字改成退款进度')).toContain('退款进度')
  expect(board.state.artifacts[1]?.title).toBe('退款进度')
  expect(await run('把第二张卡片名字改成“嘻哈”吧')).toContain('嘻哈')
  expect(board.state.artifacts[1]?.title).toBe('嘻哈')
  expect(await run('把左上角那张卡片的宽度准确地设为三百二十像素吧')).toContain('320')
  expect(await run('又上脚那个组件叫什么，尺寸是多少？','又上缴的卡片有多宽多高')).toMatch(/嘻哈.*320.*240/)
  for(const phrase of [
    '把又上脚那个组件名字改成数据','看板上把左上角那张卡片标题改成反馈可以不',
    '刚才把选中的卡片名字改成退款了对不对','把选中卡片的标题改成反馈，你怎么看',
    '如果要把组件名称改为退款怎么办','把第一张卡片的标题改成新收入，第二张的宽度改到500',
    '将第二个组件的标题改为测评行不行','把左上角卡片的标题改成总览再修改第三张',
  ]){
    const count=board.calls.filter(x=>x.method!=='inspect').length
    await run(phrase).catch(()=>{})
    expect(board.calls.filter(x=>x.method!=='inspect'),phrase).toHaveLength(count)
  }
})
it('restores only the requested type of Siren board action and never an earlier edit',async()=>{
  const {board,run}=setup()
  await run('把第二张卡片标题改成退款')
  const undo='刚刚整理完有点后悔，撤销上一次画布操作，恢复之前的布局'
  await run(undo).catch(()=>{})
  expect(board.state.artifacts[1]?.title).toBe('退款')
  expect(await run('把看板里的所有组件统一整理一下','把看板里的所有组件统一整理一下')).toContain('整理')
  expect(await run(undo)).toContain('撤销')
  expect(board.state.artifacts[0]?.x).toBe(840)
  expect(board.state.artifacts[1]?.title).toBe('退款')
})

it('compares all requested corners, carries a verified edit and scopes undo to that field',async()=>{
  const {board,run}=setup()
  expect(await run('左上角和右上角的卡片谁更宽，差多少？')).toMatch(/门店客流.*380.*退货原因.*320.*相差 60/)
  const fresh='刚改好的那张卡片叫什么，宽度是多少？'
  await expect(run(fresh)).rejects.toThrow(/确认/)
  const width='现在选中的卡片，宽度给我调到290像素就行，别的别动哈'
  await expect(run(width.replace('像素','像速'))).rejects.toThrow()
  await expect(run(width,width.replace('290','390'))).rejects.toThrow()
  expect(board.calls.every(c=>c.method==='inspect')).toBe(true)
  expect(await run(width,width.replace('像素','像速'))).toContain('290')
  expect(await run(fresh)).toMatch(/退货原因.*290/)
  await expect(run('撤回刚才给卡片改标题的那次操作')).rejects.toThrow(/字段/)
  expect(board.state.artifacts[1]?.width).toBe(290)
  expect(await run('请撤回刚才给卡片调宽度的那次操作')).toContain('撤销')
  expect(board.state.artifacts[1]?.width).toBe(320)
  await expect(run(fresh)).rejects.toThrow()
})
it('only undoes the exact dimension referenced by both transcripts while preserving the rest',async()=>{
  const {board,run}=setup()
  const revert='我刚才改的那高度撤回，别的不动'
  const mismatch='把上次调过的宽度还原，其他都保留'
  await run('把右上卡片高度改成230像素')
  await expect(run(mismatch)).rejects.toThrow()
  await expect(run(revert,mismatch)).rejects.toThrow()
  await expect(run(revert+'，不对，先停')).rejects.toThrow()
  expect(board.state.artifacts[1]?.height).toBe(230)
  expect(await run(revert)).toContain('撤销')
  expect(board.state.artifacts[1]?.height).toBe(240)
})
it('undoes the latest named property only when both turns and the fresh single-property receipt match',async()=>{
  const words='刚改高度的最后一步帮我撤销一下。'
  const peer='把刚才调高度的那一步撤回吧'
  const {board,run}=setup()
  await run('把右上卡片宽度改成三百五十像素')
  await run('把右上卡片高度改成二百三十像素')
  expect(await run(words,peer)).toContain('撤销')
  expect(board.state.artifacts[1]).toMatchObject({width:350,height:240})
  for (const other of [words.replace('最后一步','前一步'),peer.replace('高度','宽度'),peer.replace('高度','标题'),
      peer+'再点左边','听说'+words,'先别'+peer,peer+'吗？',peer+'等一等','撤销刚才的编辑']){
    const f=setup()
    await f.run('把右上卡片高度改成230像素')
    await expect(f.run(words,other),other).rejects.toThrow()
    expect(f.board.state.artifacts[1]?.height).toBe(230)
  }
  for (const issue of ['timeout','wrong property','multiple properties','title conflict']){
    const f=setup()
    if (issue==='title conflict') f.board.state.artifacts[0]!.title='高度分析'
    await f.run(issue==='wrong property'?'把右上卡片宽度调到三百四十像素':
      issue==='multiple properties'?'把右上卡片宽度改成340像素，高度改成260像素':'把右上卡片高度改成230像素')
    const before=structuredClone(f.board.state.artifacts)
    const clock=issue==='timeout'?vi.spyOn(Date,'now').mockReturnValue(Date.now()+31_000):undefined
    try {await expect(f.run(words,peer),issue).rejects.toThrow()}
    finally {clock?.mockRestore()}
    expect(f.board.state.artifacts).toEqual(before)
  }
})

it('forgets a spoken reference after a failed mutation, an intervening edit or a long pause',async()=>{
  const {board,run}=setup()
  const fresh='刚改好的那张卡片叫什么？'
  const clock=vi.spyOn(Date,'now')
  try{
    await run('把左上角卡片标题改成客流量')
    expect(await run(fresh)).toContain('客流量')
    await expect(run('把右上角卡片的宽度调成五百像素','改为四百像素')).rejects.toThrow()
    await expect(run(fresh)).rejects.toThrow()
    await run('把右上角卡片标题改成退换率')
    expect(await run(fresh)).toContain('退换率')
    board.state.artifacts[0]!.x=850
    await expect(run(fresh)).rejects.toThrow()
    await run('把左上角卡片标题改成到店人次')
    clock.mockReturnValue(Date.now()+95_000)
    await expect(run(fresh)).rejects.toThrow()
  }finally{clock.mockRestore()}
})

it('locates groups from card geometry without treating band addresses as individual edit targets',async()=>{
  const {board,run}=setup()
  expect(await run('看看同事分享的那个研究看板，现在能编辑还是锁住的呀？我就看看哈')).toContain('看板可编辑')
  expect(await run('想知道画布最底下那排左右两张卡片叫什么，谁更宽，宽多少啊？')).toMatch(/上周汇总.*本周汇总.*上周汇总更宽.*80 像素/)
  expect(await run('最上面那一排两张卡片的标题都念一下')).toMatch(/门店客流.*退货原因/)
  expect(await run('念念看板最左边这列上下两张卡片的名字，再对比下它们的高度')).toMatch(/门店客流.*上周汇总.*门店客流更高.*80 像素/)
  await expect(run('看板下面那排三张卡片的宽度分别是什么')).rejects.toThrow()
  await expect(run('同事说把画布最上面那排的标题改成某某')).rejects.toThrow()
  await expect(run('把最下面那排两张卡片的高度调成210像素')).rejects.toThrow()
  expect(board.state.artifacts[2]?.height).toBe(180)
})

it('ties dimensions and verb-final undo to the field in the last confirmed revision',async()=>{
  const {board,run}=setup()
  const edit='左下角那个卡片的高度，调到220像素就行'
  const witness='左下角那个卡片的高度掉到 220像速就行。'
  expect(interfaceCandidate(witness,'research')).toBe(true)
  await expect(run(witness)).rejects.toThrow()
  await expect(run(edit,witness.replace('220','280'))).rejects.toThrow()
  expect(await run(edit,witness)).toContain('220')
  expect(await run('之前改过高度的那张卡片，现在的尺寸和名字分别是啥呀？')).toMatch(/上周汇总.*340.*220/)
  await expect(run('之前改过宽度的那张卡片现在什么名字？')).rejects.toThrow()
  await expect(run('把刚才改的那个卡片宽度给撤掉')).rejects.toThrow()
  expect(board.state.artifacts[2]?.height).toBe(220)
  await run('把刚才改的那个卡片高度给撤掉')
  expect(board.state.artifacts[2]?.height).toBe(180)
  expect(await run('按版面顺序把这个看板所有卡片标题都念一遍，我核对下改名对不对')).toMatch(/门店客流.*退货原因.*上周汇总.*本周汇总/u)
})

it('disambiguates homophones of a numeric request only when two complete requests agree',async()=>{
  const {board,run}=setup()
  const size='右上角那块组件的宽度掉到300像素'
  await expect(run(size,size)).rejects.toThrow()
  await expect(run(size+'即可',size)).rejects.toThrow()
  await expect(run(size+'就行',size.replace('300','310')+'就行')).rejects.toThrow()
  await expect(run(size+'就行',size.replace('右','左')+'就行')).rejects.toThrow()
  expect(board.state.artifacts[1]?.width).toBe(320)
  await expect(run(size.replace('像素','像速')+'就行',size.replace('像素','像速')+'就行')).rejects.toThrow()
  await expect(run(size+'就行',size.replace('像素','毫米')+'就行')).rejects.toThrow()
  expect(await run(size+'就行。',size.replace('掉到','。掉到').replace('像素','像速')+'就行')).toContain('300')
  expect(board.state.artifacts[1]?.width).toBe(300)
})

it('repairs an inverted vocative only with its original first segment and the exact remaining board instruction', () => {
  const src = '德赛。奥。将。左。下位置的标题改成分组明细'
  const witness = '奥德赛将左下位置的标题改成分组明细。'
  const evidence = new DirectionEvidence()
  evidence.observe('奥。')
  expect(evidence.reconcile(src, witness)).toBe(src)
  evidence.observe('德赛。奥。')
  expect(evidence.reconcile(src, witness)).toBe('奥德赛，将左下位置的标题改成分组明细')
  for (const other of [
    witness.replace('左', '右'),
    witness.replace('分组', '小组'),
    witness + '不对',
    witness.slice(3),
    witness.replace('分组', '分 组'),
  ])
    expect(evidence.reconcile(src, other)).toBe(src)
  expect(evidence.reconcile(src + '，作罢', witness.slice(0, -1) + '，作罢')).toBe(src + '，作罢')
  expect(new DirectionEvidence().reconcile(src, witness)).toBe(src)
})

it('never transposes text, opposing directions, or disputed measurements',()=>{
  const evidence=new DirectionEvidence()
  const raw='下角。左。卡片宽度调到310像素'
  const local='左下角卡片宽度调到310像素'
  evidence.observe('左。')
  expect(evidence.reconcile(raw,local)).toBe(raw)
  evidence.observe('下角。左。卡片。')
  expect(evidence.reconcile(raw,local)).toBe(local)
  for(const other of ['右下角卡片宽度调到310像素','左上角卡片宽度调到310像素',
    '左下角卡片高度调到310像素','左下角卡片宽度调到410像素',local+'，算了']){
    expect(evidence.reconcile(raw,other)).toBe(raw)
  }
  const title='下角。左。卡片标题改成季度分析'
  expect(evidence.reconcile(title,'左下角卡片标题改成季度分析')).toBe(title)
  expect(new DirectionEvidence().reconcile(raw,local)).toBe(raw)
})

it('checks both the live title and its location, including a false premise about selection',async()=>{
  const {board,run}=setup()
  for(const question of ['现在右上退货原因是选中状态吗？','左下上周汇总的高是180像素没错吧？','右下本周汇总的高度是不是220？']){
    expect(interfaceCandidate(question,'research'),question).toBe(true)
  }
  expect(await run('现在右上退货原因是选中状态吗？')).toContain('退货原因已选中')
  expect(await run('左上门店客流现在选中了吗？')).toContain('门店客流未选中')
  expect(await run('左下上周汇总的高是180像素没错吧？')).toContain('高 180 像素，与所说一致')
  expect(await run('右下本周汇总的高度是不是220？')).toContain('高 180 像素，与所说不符')
  await expect(run('现在右上门店客流是选中状态吗？')).rejects.toThrow()
  expect(board.calls.every(c=>c.method==='inspect')).toBe(true)
  expect(await run('把左上门店客流宽调到380，帮我确认下尺寸对不对')).toMatch(/已是这个状态.*门店客流.*380/)
  expect(await run('把右下本周汇总宽调270，帮我确认下没问题')).toMatch(/本周汇总.*270/)
  expect(board.state.artifacts.find(n=>n.id==='d')?.width).toBe(270)
})

it('requires agreement on a named chart, replacement and address even for a scoped undo',async()=>{
  const {board,run}=setup()
  const rename='把右上退货原因改成退货分析，帮我看下标题'
  const before=JSON.stringify(board.state)
  await expect(run(rename,rename.replace('分析','耗时'))).rejects.toThrow()
  await expect(run(rename,rename.replace('右上','左上'))).rejects.toThrow()
  await expect(run(rename.replace('退货原因','上周汇总'))).rejects.toThrow()
  await expect(run(rename.replace('退货原因',''))).rejects.toThrow()
  expect(JSON.stringify(board.state)).toBe(before)
  expect(await run('把。右上。退货原因改成退货分析，帮我看下标题。',rename)).toContain('退货分析')
  const undo='撤销刚才的右上更名，看看标题回去没'
  await expect(run(undo.replace('右上','左上'))).rejects.toThrow()
  await expect(run(undo,undo.replace('右上','右下'))).rejects.toThrow()
  expect(await run(undo)).toMatch(/已撤销.*退货原因/)
  expect(JSON.stringify(board.state)).toBe(before)
})
it('checks the complete proposed layout before one revision-bound transaction and one undo',async()=>{
  const {board,run}=setup()
  const before=JSON.stringify(board.state)
  for(const bad of [
    '调左下宽340高180，右下宽4600，看下有没有重叠',
    '调左下宽880高180，右下宽260，看下有没有重叠',
    '调左下宽300高180，右下宽30%，看下有没有重叠',
    '调左下宽300高180，左下宽320，看下有没有重叠',
    '调左下宽300高180，帮我看下有没有重叠然后改右下宽260',
    '调左下宽300高180，右下宽260然后删除顶部的组件'
  ]){
    await run(bad).catch(()=>undefined)
    expect(board.calls.every(c=>c.method==='inspect'),bad).toBe(true)
  }
  const raw='调左下宽330高190，右下宽250，看下有没有重叠'
  await expect(run(raw,raw.replace('250','260'))).rejects.toThrow()
  const result=await run(raw)
  expect(result).toMatch(/上周汇总.*330.*190.*本周汇总.*250.*没有重叠/)
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
  expect(board.state.artifacts.find(n=>n.id==='c')).toMatchObject({width:330,height:190})
  expect(board.state.artifacts.find(n=>n.id==='d')?.width).toBe(250)
  await expect(run('撤销刚才的右下宽度')).rejects.toThrow()
  expect(await run('撤销上一步看板操作')).toContain('已撤销')
  expect(JSON.stringify(board.state)).toBe(before)
})

it('corroborates a measured clause at the field boundary but never changes a title, unit or number',async()=>{
  const {board,run}=setup()
  const exact='把左上门店客流宽调到380，帮我确认下尺寸，对不对？'
  expect(await run(exact,'马左上门店客流宽调到380帮我确认下尺寸对不对')).toMatch(/已是这个状态.*380/)
  await expect(run(exact.replace('380','390'),'马左上门店客流宽调到390帮我确认下尺寸对不对')).rejects.toThrow()
  expect(await run('调左下髋340，高180，右下髋260，看下有没有重叠。','调左下宽340高180，右下宽260，看下有没有重叠')).toMatch(/340.*180.*260.*没有重叠/)
  expect(await run('左。下上。周。汇总的高是180像素没错吧？','左下上周汇总的高市180像素没错吧。')).toContain('高 180')
  const spoken='把右下本周汇总宽调270，帮我确认下没问题'
  const other='把右下，本周汇总宽条270帮我确认下，没问题。'
  await run(other,spoken.replace('270','250')).catch(()=>undefined)
  await run(other,spoken.replace('本周','本舟')).catch(()=>undefined)
  await run(other,spoken.replace('270','270%')).catch(()=>undefined)
  await run(other,other).catch(()=>undefined)
  expect(board.calls.every(c=>c.method==='inspect')).toBe(true)
  expect(await run(other,spoken)).toContain('270')
  expect(board.state.artifacts.find(n=>n.id==='d')?.width).toBe(270)
})
it('does not submit half of a size request when the live canvas changed',async()=>{
  const {board,run}=setup()
  board.beforeCommit=()=>{board.state.artifacts[2]!.title='手动更新'}
  await expect(run('调左下宽300，右下宽210，帮我看看有没有重叠')).rejects.toThrow()
  expect(board.state.artifacts[2]).toMatchObject({title:'手动更新',width:340})
  expect(board.state.artifacts[0]?.width).toBe(260)
})

it('treats selected and overlapping as attributes when inspecting a collection, not as exclusive answers',async()=>{
  const {run,board}=setup()
  for(const text of [
    '把整个看板里所有卡片的宽、高、标题和选中情况念一下，再看看有没有叠在一起',
    '核实下四张卡的标题尺寸和选中状态，还要看看有没有重叠',
    '看下每一块组件的名称，是否选中，多高多宽，互相遮挡吗？'
  ]){
    const reply=await run(text)
    expect(reply,text).toMatch(/门店客流.*380.*260.*未选中.*退货原因.*320.*240.*已选中.*上周汇总.*本周汇总.*没有重叠/)
  }
  await expect(run('读出全部三张卡各自的尺寸和标题')).rejects.toThrow()
  expect(board.calls.every(c=>c.method==='inspect')).toBe(true)
})

it('resolves labels against the whole live board, keeping order, bounds, safety checks and a single undo',async()=>{
  const {run,board}=setup()
  const baseline=JSON.stringify(board.state)
  const task='帮我调左上门店宽365高255，然后上周汇总宽332，右下高184，顺便核对尺寸和选中状态'
  for (const t of [
    '调左上退货宽365，右下高183，再看选中状态',
    '调上周宽300，右下高183，再看选中状态',
    '调左上门店宽365，门店客流高265，再看选中状态',
    '调左上门店宽365，汇总宽230，再看选中状态',
    '调左上宽365，随便一张宽190，右下高183，再看选中状态',
    '调左上宽365，上周汇总宽250.5，再看选中状态',
    '调左上宽365，上周汇总宽250%再看选中状态',
    '调上周汇总宽910，右下高183，再看选中状态'
  ]) {
    await run(t).catch(()=>undefined)
    expect(board.calls.every(c=>c.method==='inspect'),t).toBe(true)
  }
  await expect(run(task,task.replace('332','352'))).rejects.toThrow()
  expect(JSON.stringify(board.state)).toBe(baseline)
  const result=await run(task)
  expect(result).toMatch(/门店客流.*365.*255.*未选中.*上周汇总.*332.*本周汇总.*184/)
  expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
  expect(await run('确认一下刚才改的那些卡片的尺寸和状态，有没有重叠')).toMatch(/门店客流.*365.*上周汇总.*332.*本周汇总.*184.*没有重叠/)
  await expect(run('刚才调整的那张卡宽多少？')).rejects.toThrow()
  expect(await run('撤销上一步看板操作')).toContain('已撤销')
  expect(JSON.stringify(board.state)).toBe(baseline)
})

it('needs two matching measured directives and verifies follow-up state against the same revision',async()=>{
  const {run,board}=setup()
  const spoken='给我调左下高165右下宽273，核对状态'
  const noisy=spoken.replace('调','钓，')
  await run(noisy,noisy).catch(()=>undefined)
  await run(noisy,spoken.replace('273','278')).catch(()=>undefined)
  expect(board.calls.every(c=>c.method==='inspect')).toBe(true)
  expect(await run(noisy,spoken)).toMatch(/上周汇总.*165.*未选中.*本周汇总.*273.*未选中/)
  expect(await run('看看刚调的这些卡片状态对不对，有没有问题')).toMatch(/上周汇总.*165.*未选中.*本周汇总.*273.*没有重叠/)
  expect(await run('看下所有四张卡的选中、尺寸，会不会有重叠？')).toMatch(/退货原因.*已选中.*没有重叠/)
})

it('binds spoken addresses to one intersection, then projects the complement in display order',async()=>{
  const {board,run,model}=setup()
  for(const ask of [
    '除了右上选中的那张，其他三张标题报下',
    '看板上没选中的组件名称有哪些',
    '除去退货原因以外，画布上剩下的三张都叫什么',
    '先念下未选中那几张卡片的标题',
    '右上那张卡片除外，其他的名字都念一下'
  ]){
    const result=await run(ask)
    expect(result,ask).toMatch(/门店客流.*上周汇总.*本周汇总/)
    expect(result,ask).not.toContain('退货原因')
  }
  expect(await run('看板上没选中的卡片有几张？')).toMatch(/3 张/)
  expect(await run('右上那张退货原因的宽和高？')).toMatch(/退货原因.*320.*240/)
  expect(await run('看板上右下本周汇总有没有选中？')).toContain('本周汇总未选中')
  expect(await run('除了左下上周汇总和右下那张，画布上剩余两张的宽高？')).toMatch(/门店客流.*380.*退货原因.*320/)
  for(const bad of ['除了左下选中的那张，其他三张卡片标题报下','除了左上那张，剩下两张卡片名称？','右上门店客流的卡片多宽？','除了尾盘预估，其他卡片叫什么？']){
    await expect(run(bad),bad).rejects.toThrow()
  }
  expect(board.calls.every(x=>x.method==='inspect')).toBe(true)
  expect(model).not.toHaveBeenCalled()
})

it('uses an acoustic location only for paired read questions and never upgrades one to an edit',async()=>{
  const {board,run}=setup()
  const a='又上，现在还在选中状态吗？'
  expect(interfaceCandidate(a,'research')).toBe(true)
  expect(interfaceCandidate(a,'spreadsheet')).toBe(false)
  expect(await run(a,'右上现在还在选中状态吗')).toContain('退货原因已选中')
  expect(await run('刚才又上已选中的退货原因，宽是多少？','刚才右上已选中的退货原因宽是多少')).toMatch(/退货原因.*320/)
  await expect(run(a,'右下现在还在选中状态吗')).rejects.toThrow()
  await expect(run('又上宽调到310像素','右上宽调到310像素')).rejects.toThrow()
  expect(board.calls.every(x=>x.method==='inspect')).toBe(true)
})

it('resolves read-only references to a past edit by field and version independently of the current selection', async () => {
  const { board, run } = setup()
  const question = '刚才更名的那一张，看看它的高度对不对？'
  await expect(run(question)).rejects.toThrow()
  await run('把门店客流改成进店人数吧')
  expect(await run(question)).toMatch(/进店人数.*260/)
  expect(await run('刚改名那张看看宽高是多少？', '刚刚明那张看看他的宽高对不对哈。')).toMatch(/进店人数.*380.*260/)
  const local = '刚刚明那张看看他的宽高对不对哈。'
  const final = '刚。更名。那章。看看他的宽高，对不对哈？'
  const verified = pairedInspection(final, local, 'research')
  expect(verified).toBe(local)
  expect(await run(verified!, local, true)).toMatch(/进店人数.*380.*260/)
  for (const mismatch of [final.replace('宽高','标题'), final.replace('更名','改宽度'), final+'先等一下', final+'改成210像素'])
    expect(pairedInspection(mismatch, local, 'research')).toBeUndefined()
  expect(pairedInspection(final, final.replaceAll('。',''), 'research')).toBeUndefined()
  expect(pairedInspection(final,local,'presentation')).toBeUndefined()
  await expect(run('刚调过高度的那张尺寸是多少？')).rejects.toThrow()
  await expect(run(question + '把它改成120')).rejects.toThrow()
  board.state.artifacts[0]!.height += 12
  await expect(run(question)).rejects.toThrow()
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(1)
})

it('accepts a standalone demonstrative after a unique title and rejects another matching literal', async () => {
  const { board, run } = setup()
  const phrase = '把上周汇总这一张的宽度设为298像素'
  expect(await run(phrase)).toMatch(/上周汇总.*298/)
  expect(await run('我刚才设置的那个宽度撤回，其他的修改留着')).toContain('撤销')
  expect(board.state.artifacts[2]!.width).toBe(340)
  board.state.artifacts[0]!.title = '上周汇总这一张'
  await expect(run(phrase)).rejects.toThrow()
  await expect(run('把上周那张的宽度设为298像素')).rejects.toThrow()
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(1)
})

it('checks a spoken card role against complete titles before applying a size', async () => {
  const { board, run } = setup()
  const target = board.state.artifacts[2]!
  target.title = '库存预警'
  const change = '请把库存预警的卡片的宽度改为305像素'
  await expect(run(change, change.replace('305', '三百零五'))).resolves.toContain('305')
  expect(board.state.artifacts[2]!.width).toBe(305)
  await expect(run('把库存预警组件的高度调到190像素')).resolves.toContain('190')
  await expect(run(change, change.replace('库存预警', '退货原因'))).rejects.toThrow()
  await expect(run(change.replace('库存预警', '库存'))).rejects.toThrow()
  await expect(run(change.replace('305', '330'), change.replace('305', '340'))).rejects.toThrow()
  await expect(run(change.replace('305', '330'), undefined, true)).rejects.toThrow()
  expect(board.calls.filter(c => c.method === 'apply')).toHaveLength(2)
})

it('accepts conversational urgency around a full card title without inferring an edit from a question', async () => {
  const { board, run } = setup()
  board.state.artifacts[2]!.title = '备货预测'
  const words = '哎，快把备货预测那张卡片的高度改成210像素呗！'
  const device = '哎快把备货预测的卡片的高度改成二百一十像素呗'
  for (const text of [words, device, '现在赶紧把备货预测的宽度调到320像素吧']) {
    expect(interfaceCandidate(text, 'research'), text).toBe(true)
  }
  await expect(run(words, device)).resolves.toContain('210')
  await expect(run('现在赶紧把备货预测的宽度调到320像素吧')).resolves.toContain('320')
  for (const text of ['快把备货预测那个卡片的高度改到280像素行不？',
    '赶紧把备货预测的高度改成190像素，算了', '哎，别把备货预测的高度改成230像素',
    '刚才他说立刻把备货预测那张卡片的高度调到250像素', '快把备货的高度改成170像素呗']) {
    await run(text).catch(() => undefined)
  }
  await expect(run(words.replace('210', '240'), device)).rejects.toThrow()
  await expect(run(words, device.replace('备货预测', '备货汇总'))).rejects.toThrow()
  await expect(run(words.replace('210', '260'), device.replace('二百一十', '二百六十'), true)).rejects.toThrow()
  expect(board.state.artifacts[2]).toMatchObject({height:210, width:320})
  expect(board.calls.filter(c => c.method === 'apply')).toHaveLength(2)
})

it('refuses ambiguous role endings and preserves the literal suffix when only the full title exists', async () => {
  const { board, run } = setup()
  const change = '把销售趋势卡片的高度改为230像素'
  board.state.artifacts[0]!.title = '销售趋势卡片'
  board.state.artifacts[2]!.title = '销售趋势'
  await expect(run(change)).rejects.toThrow()
  board.state.artifacts[2]!.title = '其他趋势'
  await expect(run(change)).resolves.toContain('230')
  expect(board.state.artifacts[0]!.height).toBe(230)
  expect(board.calls.filter(c => c.method === 'apply')).toHaveLength(1)
})

it('grounds unqualified property requests in the active board, distinguishing name, selection and edit history',async()=>{
  const {board,run,model,navigate}=setup()
  for(const spoken of ['请把上周汇总的宽度设为350像素','结合当前选中的，把高度调到250像素','刚调的上周汇总宽度看起来合适不','撤销刚才那次不合适的布局调整','把退货原因的标题改成退货明细吧']){
    expect(interfaceCandidate(spoken,'research'),spoken).toBe(true)
  }
  expect(await run('请把上周汇总的宽度设为350像素')).toMatch(/上周汇总.*350/)
  expect(await run('刚调的上周汇总宽度看起来合适不')).toMatch(/上周汇总.*350.*没有重叠/)
  expect(await run('钢条的上周汇总宽度看起来合适不？','刚调的上周汇总宽度看起来合适不')).toMatch(/上周汇总.*350.*没有重叠/)
  await expect(run('钢条的本周汇总宽度多少？','刚调的上周汇总宽度多少')).rejects.toThrow()
  await expect(run('钢条的上周汇总高度多少？','刚调的上周汇总宽度多少')).rejects.toThrow()
  expect(await run('确认一下门店客流的高度是多少？')).toMatch(/门店客流.*260/)
  await expect(run('门店客流的高度是多少？','本周汇总的高度是多少？')).rejects.toThrow()
  expect(await run('撤销刚才那次不合适的布局调整')).toContain('撤销')
  expect(board.state.artifacts[2]!.width).toBe(340)
  expect(await run('把退货原因的标题改成退货明细吧')).toContain('退货明细')
  await expect(run('撤销上一次布局调整')).rejects.toThrow()
  expect(board.state.artifacts[1]!.title).toBe('退货明细')
  expect(await run('结合当前选中的，把高度调到250像素','针对我选中的，将高度设为二百五十像素')).toMatch(/退货明细.*250/)
  expect(board.calls.filter(c=>c.method==='apply').at(-1)!.args).toMatchObject({expectedSelection:['b']})
  expect(await run('刚调的上周汇总宽度看起来合适不')).toMatch(/未核实.*上周汇总.*340/)
  expect(await run('还原上次尺寸调整')).toContain('撤销')
  expect(board.state.artifacts[1]!.height).toBe(240)
  expect(model).not.toHaveBeenCalled()
  expect(navigate).not.toHaveBeenCalled()
})

it('never resolves an unnamed property across ambiguous owners or a selection change',async()=>{
  const {board,run}=setup()
  const set='结合当前选中的，把高度调到250像素'
  for(const [a,b] of [
    ['把退货原因的标题改成整体趋势','把本周汇总的标题改成整体趋势'],
    ['把退货原因的标题改成整体趋势','把退货原因的标题改成整体趋市'],
    ['把汇总的标题改成整体趋势','把汇总的标题改成整体趋势'],
    ['把当前门店客流的标题改成客流','把当前门店客流的标题改成客流'],
    [set,'针对我选中的，将高度设为二百四十像素'],
    [set,'针对我选中的，将高度设为二百五十像素，算了'],
  ] as const)await expect(run(a,b)).rejects.toThrow()
  board.state.selection.selectedNodeIds=['a','b']
  await expect(run(set)).rejects.toThrow()
  expect(board.calls.every(c=>c.method==='inspect')).toBe(true)
  board.state.selection.selectedNodeIds=['b']
  board.beforeCommit=()=>{board.state.selection.selectedNodeIds=['a']}
  await expect(run(set)).rejects.toThrow()
  expect(board.state.artifacts[1]).toMatchObject({title:'退货原因',height:240})
})

it('binds spoken references to visible selection and reads a former name only within a verified sequence',async()=>{
  const {board,run,model,navigate}=setup()
  const resize='把这个退货卡片宽度调整到370'
  const rename='把门店客流改成到访人数吧'
  const compare='门店客流和退货卡片尺寸差多少？'
  const recall='撤销刚才改的370宽度设置'
  for(const spoken of [resize,rename,compare,recall])expect(interfaceCandidate(spoken,'research'),spoken).toBe(true)
  expect(await run(resize)).toMatch(/退货原因.*370/)
  expect(await run('门店客流、卡片当前的高度是多少？','门店客流卡片当前的高度是多少')).toMatch(/门店客流.*260/)
  expect(await run(rename)).toContain('到访人数')
  expect(await run('把本周汇总的高度设为200')).toContain('200')
  await expect(run('查询一下不存在的卡片尺寸是多少？')).rejects.toThrow()
  expect(await run(compare,compare.replace('尺寸','尺存'))).toMatch(/到访人数.*380.*退货原因.*370.*宽度相差 10.*高度相差 20/)
  expect(await run(recall,'请还原之前宽度调到三百七十像素那次操作')).toMatch(/单独还原宽度.*退货原因.*320/)
  expect(board.state.artifacts.map(n=>[n.title,n.width,n.height])).toEqual([
    ['本周汇总',260,200],['退货原因',320,240],['上周汇总',340,180],['到访人数',380,260]
  ])
  await expect(run('把门店客流改成现场人数吧')).rejects.toThrow()
  expect(model).not.toHaveBeenCalled()
  expect(navigate).not.toHaveBeenCalled()
})

it('does not guess at shortened titles, stale numeric receipts, or a replacement title from one transcript',async()=>{
  const {board,run}=setup()
  for(const [a,b] of [
    ['把门店改成客流量'],['把汇总改成周累计'],['把门店客流改成进场','把门店客流改成离场'],
    ['把这个门店卡片宽度调到360'],['把汇总卡片宽度改成370'],
    ['撤销刚才改的370宽度设置'],['撤销刚才改的320宽度设置'],
    ['本周汇总和汇总卡片尺寸差多少'],['本周汇总和上周汇总的宽度差多少','本周汇总和退货原因的宽度差多少']
  ] as const)await expect(run(a,b??a)).rejects.toThrow()
  expect(board.calls.every(c=>c.method==='inspect')).toBe(true)
  board.beforeCommit=()=>{board.state.selection.selectedNodeIds=['a']}
  await expect(run('把这张退货卡片宽度调到370')).rejects.toThrow()
  expect(board.state.artifacts[1]!.width).toBe(320)
})

it('rejects partial restoration across repeated values, intervening edits or a changed board',async()=>{
  for(const mode of ['other','changed','both','revised','readonly','disagree'] as const){
    const {board,run}=setup()
    const restore='撤销上次改的370宽度设置'
    await run('把退货原因的宽度设为370')
    if(mode==='other')await run('把退货原因的宽度设为380')
    if(mode==='changed')board.state.artifacts[0]!.title='手动修改'
    if(mode==='both')await run('把上周汇总的宽度设为370')
    if(mode==='revised'){
      await run('把退货原因的宽度设为380')
      await run('把退货原因的宽度设为370')
    }
    const original=JSON.stringify(board.state.artifacts)
    await expect(run(restore,mode==='disagree'?restore.replace('370','371'):restore,mode==='readonly'),mode).rejects.toThrow()
    expect(JSON.stringify(board.state.artifacts)).toBe(original)
  }
})

it('ranks the requested live set, keeps ties, and never treats the winners as an edit target', async () => {
  const { board, run } = setup()
  expect(await run('四张卡片里哪张最宽？它有多少宽来着？', '4张卡片离哪张最宽他有多少宽来着')).toMatch(
    /宽度最大.*门店客流.*380 像素/,
  )
  expect(await run('画布上最矮的是哪张卡片？')).toMatch(/高度最小.*上周汇总.*本周汇总.*并列.*180/)
  expect(await run('选中的卡片里面哪一张面积最大？')).toMatch(/退货原因.*76800 平方像素/)
  await expect(run('三张卡片里哪张最高？')).rejects.toThrow(/数量/)
  await expect(run('四张卡片里哪张最高？', '四张卡片里哪张最宽？')).rejects.toThrow()
  await expect(run('把最矮卡片的宽度调成230像素')).rejects.toThrow()
  expect(board.calls.every((c) => c.method === 'inspect')).toBe(true)
})

it('applies a vector to the selection and a shared dimension to an explicit set with one scoped undo', async () => {
  const { board, run, model, navigate } = setup()
  const pair = '正选中那张卡，调到宽361，高214像素哦。'
  expect(await run(pair, '政选中那张卡调到宽361高214项缩')).toMatch(/退货原因.*361.*214/)
  expect(board.calls.filter((c) => c.method === 'apply').at(-1)?.args).toMatchObject({
    expectedSelection: ['b'],
    changes: [{ op: 'update', id: 'b', fields: { width: 361, height: 214 } }],
  })
  expect(await run('刚才改完的那张现在多大，有没有压住其他的？')).toMatch(/退货原因.*361.*214.*没有重叠/)
  expect(await run('右下那张卡标题改成“春季清单”，其他卡片都别动哈', '右下那张卡标题改成春季清单别的都别动')).toContain(
    '春季清单',
  )
  const renamed = JSON.stringify(board.state)
  const width = '左下和左上那两张宽度都调到356像素哦'
  expect(await run(width)).toMatch(/上周汇总.*356.*门店客流.*356/)
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(3)
  expect(await run('那两张现在宽和高各是多少来着？', '那两张现在宽和高个是多少来着')).toMatch(
    /上周汇总.*356.*180.*门店客流.*356.*260/,
  )
  const changed = JSON.stringify(board.state)
  const undo = '刚才那两张一起调宽的操作撤掉，之前改名别碰。'
  for (const other of [undo.replace('两', '三'), undo.replace('宽', '高'), undo + '再改成300', undo + '，等等']) {
    await expect(run(other)).rejects.toThrow()
    expect(JSON.stringify(board.state)).toBe(changed)
  }
  expect(await run(undo, undo.replace('调宽', '掉宽'))).toMatch(/已撤销.*门店客流.*380.*上周汇总.*340/)
  expect(JSON.stringify(board.state)).toBe(renamed)
  expect(await run('右下卡片的名字，左下那张宽度对不对？')).toMatch(/春季清单.*上周汇总.*340/)
  await expect(run(undo)).rejects.toThrow()
  expect(board.calls.filter((c) => c.method === 'undo')).toHaveLength(1)
  expect(model).not.toHaveBeenCalled()
  expect(navigate).not.toHaveBeenCalled()
})

it('rejects competing measurements, changing selections, overlapping targets, and extra actions before a batch', async () => {
  const { board, run } = setup()
  const single = '正选中那张卡调到宽360高220像素'
  const pair = '左下和左上那两张宽度都调到330像素'
  const bounded = '右下那张卡标题改成日清，其他的都别动'
  const baseline = JSON.stringify(board.state)
  for (const [a, b] of [
    [single, single.replace('220', '2，20')],
    [single, single.replace('220', '210')],
    [single, single.replace('像素', '厘米')],
    [single, single.replace('正选中', '右下')],
    [single + '再打开浏览器'],
    [single + '别动'],
    [bounded + '，等等，取消'],
    [bounded, bounded.replace('日清', '日报')],
    [pair, pair.replace('左上', '右上')],
    [pair.replace('左上', '左下')],
    [pair.replace('330', '610')],
    [pair.replace('330', '33')],
    [pair.replace('两张', '三张')],
    [pair + '，再改名'],
  ]) {
    await expect(run(a!, b), a).rejects.toThrow()
    expect(JSON.stringify(board.state)).toBe(baseline)
  }
  board.state.selection.selectedNodeIds = ['a', 'b']
  await expect(run(single)).rejects.toThrow()
  expect(board.calls.every((c) => c.method === 'inspect')).toBe(true)
  board.beforeCommit = () => {
    board.state.selection.selectedNodeIds = ['c']
  }
  await expect(run('把选中的两张卡片一起调成宽320高210像素')).rejects.toThrow(/选区/)
  expect(board.state.artifacts[1]).toMatchObject({ width: 320, height: 240 })
})

it('compares two live operands by selection, title or position and reports the direction as well as the delta', async () => {
  const { run, board } = setup()
  expect(await run('帮我比较一下选中的那张和左下的卡片，宽度差是多少？')).toMatch(
    /退货原因.*上周汇总.*相差 20 像素.*上周汇总更宽/,
  )
  expect(await run('第一张和退货原因的高度相差多少')).toMatch(/相差 20 像素.*门店客流更高/)
  expect(await run('左下角和右下角的高度相差多少')).toMatch(/相差 0 像素.*等高/)
  await expect(run('第一张和退货原因的高度相差多少', '第一张和上周汇总的高度相差多少')).rejects.toThrow()
  board.state.selection.selectedNodeIds = ['b', 'a']
  await expect(run('选中卡片跟最后一张的高度差多少')).rejects.toThrow()
  expect(board.calls.filter((c) => c.method !== 'inspect')).toHaveLength(0)
})

it('matches dimensions using a live reference in either word order and undoes just that destination', async () => {
  const { run, board } = setup()
  const before = structuredClone(board.state.artifacts)
  const answer = await run('请把左下的宽度调得和选中项一样，高度照旧', '以选中项的宽度为准，把左下设成同宽')
  expect(answer).toMatch(/上周汇总.*320.*180/)
  expect(board.state.artifacts).toEqual(before.map((n) => (n.id === 'c' ? { ...n, width: 320 } : n)))
  expect(board.calls.filter((c) => c.method === 'apply')[0]?.args).toMatchObject({ expectedSelection: ['b'] })
  await expect(run('撤销刚才给右下改尺寸的操作，保留其他修改')).rejects.toThrow()
  expect(await run('只撤销刚才给左下改尺寸的操作，其他内容都保留')).toMatch(/上周汇总.*340.*180/)
  expect(board.state.artifacts).toEqual(before)
  expect(await run('让右上跟第三张一样高')).toMatch(/退货原因.*320.*180/)
  expect(await run('把本周汇总调成和门店客流一样大')).toMatch(/本周汇总.*380.*260/)
})

it('does not infer consent, addresses, or the dimension to copy from the value alone', async () => {
  const { run, board } = setup()
  const before = structuredClone(board.state.artifacts)
  const one = '把门店客流的高度调成和上周汇总一样'
  await expect(run(one, one.replace('上周', '本周'))).rejects.toThrow()
  await expect(run(one, one, true)).rejects.toThrow()
  for (const raw of [
    '把门店客流的高度调成和上周汇总一样，高度别动',
    '把左上的宽度调到和右下的高度一样',
    '让门店客流和汇总一样高',
    '假如让上周汇总和本周汇总一样宽呢',
    '让左上和右上一样高，别，算了',
    '请让左上跟右上同宽，然后右下改名',
    '把左上的高度调成和第一张一样',
    '刚才说让第一张和第二张同高，没说要改',
    '让左上和第二张同高吗', '把左上和右下一起调成一样宽', '把左上和右下改成一样宽',
    '把选中项的标题改成雨水，等等不改了',
  ]) {
    await run(raw).catch(() => {})
  }
  expect(board.calls.filter((c) => c.method !== 'inspect')).toHaveLength(0)
  expect(board.state.artifacts).toEqual(before)
  board.state.artifacts[0]!.width = 620
  await expect(run('让左上和右下一样宽')).rejects.toThrow(/重叠/u)
  board.state.selection.selectedNodeIds = ['c', 'd']
  await expect(run('以选中项的高度为准把左上改成同高')).rejects.toThrow()
})

it('keeps the requested name literal, then joins fields from exactly that receipt', async () => {
  const { run, board } = setup()
  expect(await run('麻烦把我选中那张卡重命名为“往年回访”')).toContain('往年回访')
  expect(await run('刚刚重命名的那张卡目前叫什么？高度是多少呀？')).toMatch(/往年回访.*高 240/)
  expect(board.state.artifacts[1]!.title).toBe('往年回访')
  await expect(run('把选中的卡片改名叫春季', '把选中的卡片改名叫冬季')).rejects.toThrow()
  await expect(run('上次改名的那个组件叫啥？宽度多少？')).rejects.toThrow()
  await expect(run('把选中的卡片改名为归档，然后撤销上一次操作')).rejects.toThrow()
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(1)
})

it('checks both units, the entire source geometry and the complete last transaction', async () => {
  const { board, run } = setup()
  const edit = '把左下角的宽设325高设202像素'
  expect(await run(edit, edit.replace('像素', '项苏'))).toMatch(/325.*202/)
  await expect(run(edit, edit.replace('325', '335').replace('像素', '项苏'))).rejects.toThrow()
  await expect(run(edit, edit.replace('像素', '厘米'))).rejects.toThrow()
  await expect(run('真撤销刚才对左下改尺寸的操作')).rejects.toThrow()
  const before = structuredClone(board.state.artifacts)
  board.beforeCommit = () => {
    board.state.selection.selectedNodeIds = ['d']
  }
  await expect(run('让左下跟选中项同宽')).rejects.toThrow()
  expect(board.state.artifacts).toEqual(before)
  board.beforeCommit = undefined
  await run('把左上和右下的宽度都改为310像素')
  await expect(run('撤销上次给左上调整尺寸的操作')).rejects.toThrow()
  expect(board.calls.filter((c) => c.method === 'undo')).toHaveLength(0)
})


it('builds the outer bands from the current bounds and checks the entire board after a chained change', async () => {
  const { board, run, navigate, model } = setup()
  const [d, b, c, a] = board.state.artifacts
  d!.x = 460
  await run('把选中那张的标题换成雨天预案，其他都保持不变')
  expect(await run('看一下它跟左边那门店客流的宽度哪个更宽，差多少')).toMatch(/雨天预案.*门店客流.*门店客流最宽.*60/)
  await run('帮我把下面的一排的两张的高度都调成和右上角一致，横向不用动')
  expect([c!.id, d!.id].map((id) => board.state.artifacts.find((k) => k.id === id)!.height)).toEqual([240, 240])
  await run('把左下那张加宽四十个像素，纵向不变', '把左下那张加宽40个像素，纵向不变')
  expect(await run('核实下左边一列的这两张宽度相同吗')).toMatch(/门店客流.*380.*上周汇总.*380.*一致/)
  await expect(run('退回刚才那次加高')).rejects.toThrow()
  await run('只撤回刚才那次加宽吧')
  const byID = new Map(board.state.artifacts.map((n) => [n.id, n]))
  expect(byID.get(c!.id)).toMatchObject({ width: 340, height: 240 })
  expect(byID.get(b!.id)).toMatchObject({ title: '雨天预案', height: 240 })
  expect(byID.get(a!.id)).toMatchObject({ title: '门店客流', width: 380, height: 260 })
  expect(await run('核对这四张的名称和各自的尺寸，就不再改了')).toMatch(/门店客流.*雨天预案.*上周汇总.*本周汇总/)
  expect(model).not.toHaveBeenCalled()
  expect(navigate).not.toHaveBeenCalled()
})

it('binds relative changes to a unique, complete band of an uneven 3 by 2 without selecting by insertion order', async () => {
  const { board, run } = setup()
  const rows = board.state.artifacts
  rows[0]!.x = 460
  rows.unshift(
    { ...rows[0]!, id: 'new1', x: 1001, y: 13, title: '候选项', width: 410 },
    { ...rows[2]!, id: 'new2', x: 1005, y: 323, title: '归档记录', width: 280 },
  )
  await run('上边一排三张宽度改成和右下角那张一样')
  const current = board.state.artifacts
  expect(current.filter((n) => n.y < 100).map((n) => n.width)).toEqual([280, 280, 280])
  await run('把右边这两张各加高40像素')
  expect(board.state.artifacts.filter((n) => n.x > 1000).map((n) => n.height)).toEqual([220, 220])
  const before = board.calls.length
  await expect(run('上面这两张高度都改成和左下角一样')).rejects.toThrow()
  await expect(run('把右边两张加高三十像素', '把右边两张加高十三像素')).rejects.toThrow()
  await expect(run('把右边两张加高三十像素', '把右边两张加宽三十像素')).rejects.toThrow()
  await expect(run('把左边这俩加宽60像素', '把右边这俩加宽60像素')).rejects.toThrow()
  await expect(run('把下面一排的三张宽度改成和左下角那张一样')).rejects.toThrow()
  await expect(run('把左边两个加宽一千六百像素')).rejects.toThrow()
  await expect(run('把左边两个加宽两百像素')).rejects.toThrow()
  await expect(run('把左边这两张加宽三十像素', '把左边这两张加宽30像素', true)).rejects.toThrow()
  expect(board.calls.slice(before).some((c) => c.method === 'apply')).toBe(false)
})

it('refuses staircases, selections changed at commit, reused receipts and repeated names', async () => {
  const { board, run } = setup()
  const [d, b, c] = board.state.artifacts
  d!.x = 745
  await expect(run('把右边两张都加宽二十像素')).rejects.toThrow()
  d!.x = 460
  c!.title = d!.title
  await expect(run('看看选中这个跟本周汇总的宽度相差多少')).rejects.toThrow()
  await expect(run('把选中的标题改成流量回顾，其它别动', '把选中的标题改成流量回购，其它别动')).rejects.toThrow()
  board.beforeCommit = () => {
    board.state.selection.selectedNodeIds = ['c']
  }
  await expect(run('把选中那张的名字改成当日客流，其它的都别改')).rejects.toThrow()
  expect(board.state.artifacts.find((n) => n.id === b!.id)!.title).toBe('退货原因')
  board.beforeCommit = undefined
  await run('把左上加宽二十像素')
  board.state.artifacts[0]!.title = '手动修改'
  await expect(run('就回退最后一次加宽')).rejects.toThrow()
  expect(board.state.artifacts[0]!.title).toBe('手动修改')
})

it('never turns an unqualified objection, protected field, conditional, or quoted suggestion into a change', () => {
  for (const text of [
    '如果把左上角加宽40像素就好了',
    '有人建议把右边两张加宽五个像素',
    '把选中的名字改成报表，别动',
    '把左上角加宽10像素，宽度保持不变',
    '把右边两张高度设成跟左上角宽度一样',
    '把右上角加高50像素，算了',
    '退出最后那次调整',
    '把左边栏加宽35像素',
    '我之前说要把左上角加宽二十像素的事，不做了',
    '再把左上角加高10像素，再删掉其他卡片',
    '把选中那张的标题改成大家别动，其他保持原样',
    '把右下这张上下拉宽35个像素，其他不变',
  ])
    expect(canvasIntent(text), text).toBeUndefined()
})

it('ties a homophone clarification to one object, one revision and two matching replies', async () => {
  const first = '帮我把选中这张的标题改成场次交接，其他都不用改'
  const second = '帮我把选中这张的标题改成厂次交接，其他都不用改'
  const { board, run, model } = setup()
  await expect(run(first, second)).rejects.toThrow(/1「场次交接」.*2「厂次交接」/)
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(0)
  await expect(run('刚改好标题的那张多大了')).rejects.toThrow(/两种听法/)
  await expect(run('把刚改完名的那张加宽30像素')).rejects.toThrow(/两种听法/)
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(0)
  await run('那就用第一个吧', '选第1个')
  expect(board.state.artifacts[1]!.title).toBe('场次交接')
  await expect(run('用第二个')).rejects.toThrow()
  await expect(run(first, second)).rejects.toThrow(/两种听法/)
  await expect(run('用第二个', '选第一项')).rejects.toThrow()
  await expect(run(first, second)).rejects.toThrow(/两种听法/)
  board.state.selection.selectedNodeIds = ['d']
  await expect(run('选第二个')).rejects.toThrow(/选区/)
  await expect(run(first, second)).rejects.toThrow(/两种听法/)
  board.state.artifacts[1]!.title = '保留手动更名'
  await expect(run('用第2个')).rejects.toThrow()
  await expect(run(first, second)).rejects.toThrow(/两种听法/)
  await run('看看这四张卡片的尺寸')
  await expect(run('用第二个')).rejects.toThrow()
  await expect(run(first, second)).rejects.toThrow(/两种听法/)
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 30000)
  try {
    await expect(run('用第二个')).rejects.toThrow()
  } finally {
    clock.mockRestore()
  }
  expect(model).not.toHaveBeenCalled()
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(1)
})

it('invalidates a spoken choice when the user changes boards and when returning to the same one', async () => {
  for (const back of [false, true]) {
    const { run, svc, board } = setup()
    await expect(run('把选中这一张的名称改成边界设定', '把选中这一张的名称改成边界设订')).rejects.toThrow(/两种听法/)
    svc.bind({ active: true, sessionId: 'anotherBoard', mode: 'research' })
    if (back) svc.bind({ active: true, sessionId: 'board', mode: 'research' })
    await expect(run('用第二个')).rejects.toThrow()
    expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(0)
  }
})

it('reads a live selection in either word order and never treats that as permission to type', async () => {
  const { board, run } = setup()
  expect(await run('查一下我选的卡片叫什么名字')).toBe('退货原因')
  expect(await run('请把刚才选中的卡片名称和宽高都读出来')).toMatch(/退货原因.*320.*240/)
  expect(board.calls.some((c) => c.method === 'apply')).toBe(false)
  board.state.selection.selectedNodeIds = []
  await expect(run('我选中的标题是什么？')).rejects.toThrow()
})
it('requires a literal geometric command in one reading, an identical address and the same measurement', async () => {
  const { board, run } = setup()
  board.state.artifacts[0]!.x = 460
  const exact = '右边两张高度统一改成跟左上角一致，宽度保持不变'
  const echo = exact.replace('改成', '盖成')
  await expect(run(echo)).rejects.toThrow()
  await expect(run(exact, echo.replace('左上', '左下'))).rejects.toThrow()
  await expect(run(exact, echo.replace('高度', '宽度'))).rejects.toThrow()
  expect(board.calls.some((c) => c.method === 'apply')).toBe(false)
  await run(exact, echo)
  const dims = new Map(board.state.artifacts.map((n) => [n.id, [n.width, n.height]]))
  expect(dims.get('b')).toEqual([320, 260])
  expect(dims.get('d')).toEqual([260, 260])
})
it('resolves title alternatives through the same selection even without a retention clause', async () => {
  const { run, board } = setup()
  await expect(run('把选中这一张的名称改成边界设定', '把选中这一张的名称改成边界设订')).rejects.toThrow(/两种听法/)
  await run('用第一个')
  expect(board.state.artifacts[1]!.title).toBe('边界设定')
})

it('separates the result of a verified edit from the current selection, including a scoped inverse', async () => {
  const { board, run, navigate, model } = setup()
  board.state.artifacts[0]!.x = 460
  const row = (id: string) => board.state.artifacts.find((c) => c.id === id)!
  await run(
    '把上方这俩卡片的高度都统一到二百四十五像素，宽度就维持原样哈',
    '把上方这俩卡片的高度都统一到245像素，宽度就维持原样哈',
  )
  expect([row('a').height, row('b').height, row('d').height]).toEqual([245, 245, 180])
  expect([row('a').width, row('b').width]).toEqual([380, 320])
  expect(
    await run(
      '现在右边这两张卡片，各自的宽度高度还有名字是多少，帮我瞅瞅',
      '现在右边两张这卡片各自的宽度高度还有名字是多少帮我瞅瞅',
    ),
  ).toMatch(/退货原因.*320.*245.*本周汇总.*260.*180/)
  await run('把右下角那张卡片名字改成降水预报，宽高就不动了啊')
  expect(row('d')).toMatchObject({ title: '降水预报', height: 180, width: 260 })
  expect(board.state.selection.selectedNodeIds).toEqual(['b'])
  await run('刚改名字的那张卡片宽度加45像素，高度别变啊')
  expect(row('d')).toMatchObject({ title: '降水预报', width: 305, height: 180 })
  expect(row('b')).toMatchObject({ title: '退货原因', width: 320, height: 245 })
  expect(await run('帮我看下刚调过宽度的那张，现在和之前的宽度分别是多少')).toMatch(/降水预报.*305.*260/)
  await run(
    '就撤回刚才加宽度那步，新名字和上方那排的高度都保留哈',
    '就撤回刚才加宽度那步新名字和上方那牌的高度都保留哈',
  )
  expect(await run('核对下最后这右侧两张卡片的名字和实际尺寸对不对')).toMatch(/退货原因.*320.*245.*降水预报.*260.*180/)
  expect(row('a').height).toBe(245)
  expect(board.state.selection.selectedNodeIds).toEqual(['b'])
  expect(navigate).not.toHaveBeenCalled()
  expect(model).not.toHaveBeenCalled()
})

it.each(['cancel', 'manual', 'wrongField', 'wrongCount', 'unconfirmed', 'swapped', 'readOnly'])(
  'rejects stale or disputed edit references: %s',
  async (reason) => {
    const { board, run, client } = setup()
    board.state.artifacts[0]!.x = 460
    await run('把左下角那张卡片名字改成市场观察，宽度和高度不变')
    if (reason === 'manual') board.state.artifacts[3]!.width -= 2
    if (reason === 'cancel') client.clearChoice()
    if (reason === 'unconfirmed')
      await expect(
        run('把右下角那张卡片名字改成新闻，尺寸不动', '把右上角那张卡片名字改成新闻，尺寸不动'),
      ).rejects.toThrow()
    const before = structuredClone(board.state)
    const text =
      (reason === 'wrongField'
        ? '刚调过高度的那张'
        : reason === 'wrongCount'
          ? '刚改过名字的两张'
          : '刚改过名字的那张') + '卡片宽度增加60像素，高度保持原样'
    await expect(
      run(
        text,
        reason === 'swapped' ? '刚改过名字的那张卡片宽度增加16像素，高度保持原样' : text,
        reason === 'readOnly',
      ),
    ).rejects.toThrow()
    expect(board.state).toEqual(before)
  },
)

it('grounds titles that contain property names, keeping phonetic evidence read-only and edits atomic', async () => {
  const { run, board, model } = setup()
  const node = (id: string) => board.state.artifacts.find((n) => n.id === id)!
  node('a').title = '身高分布'
  node('c').title = '载重'
  expect(
    await run('帮我看看身高分布这个卡片的当前宽度是多少呀？', '帮我看看身高分布这个卡片的当前宽度是多少呀'),
  ).toMatch(/身高分布.*宽 380/)
  expect(await run('查一下载重这张卡片现在的高度是多少', '查一下再种这张卡片现在的高度是多少')).toMatch(/载重.*高 180/)
  await expect(run('把载重的高度调整到一百九十像素', '把再种的高度调整到190像素')).rejects.toThrow()
  expect(node('c').height).toBe(180)
  node('d').title = '再种'
  await expect(run('查一下载重这张卡片现在的高度是多少', '查一下再种这张卡片现在的高度是多少')).rejects.toThrow()
  await expect(run('把载重和身高分布的宽度都调到五百像素')).rejects.toThrow()
  await expect(run('把载重和身高分布的宽度都调到410像素', '把载重的宽度都调到410像素')).rejects.toThrow()
  await expect(
    run('把载重和身高分布的宽度都调到410像素', '把载重和身高分布的宽度都调到410像素', true),
  ).rejects.toThrow()
  expect(await run('把载重和身高分布的宽度都调到410像素', '把载重和身高分布的宽度都调到四百一十像素')).toMatch(
    /载重.*410.*身高分布.*410/,
  )
  expect([node('a').width, node('c').width]).toEqual([410, 410])
  await expect(run('把载。重的高度改成200像素就可以了')).rejects.toThrow()
  await expect(run('把载重的高度改成2，00像素')).rejects.toThrow()
  expect(await run('把载。重的高度改成200像素就可以了', '把载重的高度改成200像素就可以了')).toMatch(/载重.*200/)
  expect(node('c').height).toBe(200)
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(2)
  expect(model).not.toHaveBeenCalled()
})
it('uses the interpreter for a masked spatial question only, calculates the answer locally and rechecks after inference', async () => {
  const { run, board, model } = setup()
  const question = '看板上门店客流和退货原因中间的空隙有多大啊？'
  model.mockResolvedValueOnce('"gap"')
  expect(await run(question)).toMatch(/门店客流.*退货原因.*70 像素/)
  expect(model.mock.calls[0]![0]).not.toMatch(/门店客流|退货原因|380/)
  model.mockResolvedValueOnce('{"op":"set","width":901}')
  await expect(run(question)).rejects.toThrow()
  model.mockImplementationOnce(async () => {
    board.state.artifacts[1]!.x += 20
    return '"alignment"'
  })
  await expect(run('这两张卡片门店客流和退货原因是不是对齐了？')).rejects.toThrow(/变化/)
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(0)
})

it('keeps a verified group for a follow-up inspection, never retargets an edit to the selection after a miss', async () => {
  const { run, board } = setup()
  expect(await run('看看左边这列两张卡片的尺寸')).toMatch(/门店客流.*上周汇总/)
  expect(await run('刚才那两张卡片，标题分别是什么啊')).toBe('门店客流、上周汇总')
  const primary = '下面那排的两张卡片宽度都设成380，高度保持原来的就行。'
  const local = '下面那排的两张卡片宽度都设成380，高度保持原来的旧型'
  expect(await run(primary, local)).toMatch(/上周汇总.*380.*本周汇总.*380/)
  expect(board.state.selection.selectedNodeIds).toEqual(['b'])
  const next = '刚才那两张卡片现在的宽度和高度分别是多少啊？'
  expect(await run(next)).toMatch(/上周汇总.*380.*180.*本周汇总.*380.*180/)
  await expect(run('刚才那两张卡片现在的宽度是多少，再改成四百')).rejects.toThrow()
  await expect(run(next)).rejects.toThrow()
  expect(await run('查一下退货原因这个卡片的高度是多少')).toMatch(/退货原因.*240/)
  expect(await run('刚才那张卡片的高度是多少')).toMatch(/退货原因.*240/)
  expect(await run('那它的高度的具体数值是多少来着？')).toMatch(/退货原因.*240/)
  board.state.selection.selectedNodeIds = ['a']
  await expect(run('它现在的宽度是多少')).rejects.toThrow()
  expect(await run('查一下退货原因这个卡片的高度是多少')).toMatch(/退货原因.*240/)
  board.state.artifacts[1]!.title = '现场改名'
  await expect(run('刚才那张卡片的高度是多少')).rejects.toThrow()
  await expect(run(primary.replace('高度保持原来的', '宽度保持原来的'))).rejects.toThrow()
  await expect(run(primary, local.replace('下面', '上面'))).rejects.toThrow()
  await expect(run(primary, local.replace('380', '390'))).rejects.toThrow()
  await expect(run(local)).rejects.toThrow()
  await expect(run(primary.replace('380', '380%'))).rejects.toThrow()
  await expect(run(next)).rejects.toThrow()
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(1)
})

it('grounds a repeated spoken alias in independent evidence of the sole selection for one dimension only', async () => {
  const { board, run } = setup()
  const node = board.state.artifacts[1]!
  node.title = '巡检进度'
  const read = () => run('查一下巡检进度这个卡片现在的宽度是多少', '查一下巡检近度这个卡片现在的宽度是多少')
  const edit = (word = '近', size = '360') =>
    run('把巡检进度的宽度设成360像素', '把巡检' + word + '度的宽度设成' + size + '像素')
  await expect(edit()).rejects.toThrow()
  expect(await read()).toMatch(/巡检进度.*320/)
  await expect(edit('劲')).rejects.toThrow()
  await read()
  await expect(edit('近', '370')).rejects.toThrow()
  await read()
  board.state.selection.selectedNodeIds = ['d']
  await expect(edit()).rejects.toThrow()
  await read()
  await expect(edit()).rejects.toThrow()
  board.state.selection.selectedNodeIds = ['b']
  await read()
  node.y += 1
  await expect(edit()).rejects.toThrow()
  await read()
  expect(await edit()).toMatch(/巡检进度.*360/)
  await expect(edit()).rejects.toThrow()
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(1)
  expect(board.state.artifacts[1]).toMatchObject({ title: '巡检进度', width: 360, height: 240 })
})

it('uses one complete name and corroborates requested selection, direction and the locked dimension', async () => {
  const { board, run } = setup()
  expect(await run('帮我读下选中的退货原因现在的高度数值是多少？')).toContain('高 240')
  const current = structuredClone(board.state.artifacts)
  const ok = '把选中的退货原因的宽度调大到395，高度就按现在的别动'
  await expect(run(ok, ok.replace('395', '385'))).rejects.toThrow()
  await expect(run(ok, ok.replace('高度', '宽度'))).rejects.toThrow()
  await expect(run(ok.replace('调大', '调小'))).rejects.toThrow()
  await expect(run(ok.replace('退货原因', '门店客流'))).rejects.toThrow()
  await expect(run(ok, ok, true)).rejects.toThrow()
  expect(board.state.artifacts).toEqual(current)
  expect(await run(ok)).toMatch(/宽 395.*高 240/)
  expect(await run('把退货原因的高度调到205，宽度保持原样别改')).toMatch(/宽 395.*高 205/)
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(2)
})

it('grounds a relative resize, a verification and a title change against complete current card names', async () => {
  const { board, run } = setup()
  board.state.artifacts[0]!.title = '吊钩高度'
  board.state.artifacts[1]!.title = '登机口宽度'
  expect(await run('看看吊钩高度和登机口宽度的宽度差是多少？')).toMatch(/宽度相差 60 像素/)
  expect(await run('把吊钩高度的宽度调小一点，高度别动')).toMatch(/宽 234.*高 180/)
  expect(await run('把登机口宽度的高度往上调，别超过高度上限')).toMatch(/宽 320.*高 264/)
  expect(await run('现在四个组件的高度是不是都在允许的范围内？')).toContain('4 张卡片高度均在允许范围内')
  expect(await run('把吊钩高度的名称改成雨季汇总，宽高都别动')).toContain('雨季汇总')
  expect(board.state.artifacts[0]).toMatchObject({ width: 234, height: 180, title: '雨季汇总', x: 840, y: 320 })
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(3)
})
it('verifies real bounds and intervening moves on a qualitative step', async () => {
  const { board, run } = setup()
  board.state.artifacts[1]!.height = 82
  expect(await run('把退货原因的高度调小一点，别低于下限')).toContain('高 80')
  await expect(run('把退货原因的高度再调小一点')).rejects.toThrow()
  board.state.artifacts[1]!.x = 392
  await expect(run('把门店客流的宽度往大调，高度保持不变')).rejects.toThrow(/重叠/)
  board.state.artifacts[2]!.title = '退货原因'
  await expect(run('把退货原因的高度调大一点')).rejects.toThrow()
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(1)
})
it('requires the same target, limits, guard and direction, even for small changes', async () => {
  const { board, run } = setup()
  const valid = '把退货原因的宽度调小一点，高度保持不变'
  for (const other of [
    valid.replace('高度', '宽度'),
    valid.replace('小', '大'),
    valid.replace('退货原因', '门店客流'),
    '把退货原因的宽度调小一点，别低于300像素',
    '把退货原因的宽度调小一点，我刚才说错了',
    '把退货原因的宽度调小一点，别超过给定上限',
    '把退货原因的宽度调小一点',
  ])
    await expect(run(valid, other), other).rejects.toThrow()
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(0)
})

it('clarifies an axis comparison without interpreting the two nouns as an edit', async () => {
  const { run, board } = setup()
  expect(await run('问问门店客流的卡片目前高度有多少像素？')).toContain('高 260')
  const phrase = '对比一下退货和门店客流的高度？我是问哪个更大。'
  expect(await run(phrase)).toMatch(/退货原因.*门店客流.*门店客流最高.*20/)
  await expect(run(phrase, phrase.replace('高度', '宽度'))).rejects.toThrow()
  board.state.artifacts[2]!.title = '退货统计'
  await expect(run(phrase)).rejects.toThrow()
  expect(board.calls.some((c) => c.method === 'apply')).toBe(false)
})
it('allows a unique qualifier to constrain a verified undo but never treats it as a write target', async () => {
  const { run, board } = setup()
  const adjust = '将退货原因的高度改为213，就按这个尺寸'
  const undo = '把刚刚调整退货的那次操作给我还原'
  await expect(run(undo)).rejects.toThrow()
  await expect(run(adjust.replace('退货原因', '退货'))).rejects.toThrow()
  expect(await run(adjust)).toMatch(/退货原因.*高 213/)
  expect(await run(undo)).toContain('撤销')
  expect(board.state.artifacts[1]!.height).toBe(240)
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(1)
})
it.each(['changed', 'ambiguous', 'elsewhere', 'mixed', 'readOnly'])(
  'rejects conflicting references before undo, %s',
  async (condition) => {
    const { run, board } = setup()
    const undo = '将刚才修改退货的那一步撤销了'
    const other = undo.replace('退货', '门店')
    await run('把退货原因的宽度设成351像素')
    if (condition === 'changed') board.state.artifacts[1]!.height = 150
    if (condition === 'ambiguous') board.state.artifacts[2]!.title = '退货数量'
    const text = condition === 'elsewhere' ? other : undo
    await expect(run(text, condition === 'mixed' ? other : text, condition === 'readOnly')).rejects.toThrow()
    expect(board.state.artifacts[1]!.width).toBe(351)
    expect(board.calls.some((c) => c.method === 'undo')).toBe(false)
  },
)

it('carries one measured selection into a conversational follow-up and expires it on manual selection', async () => {
  const { board, run } = setup()
  expect(await run('查下目前选中的这张卡片的高度是多少呀')).toMatch(/退货原因.*240/)
  expect(await run('那它对应的宽度数值现在是多少呢？')).toMatch(/退货原因.*320/)
  expect(await run('那么上周汇总那个组件的宽度现在是多少？')).toMatch(/上周汇总.*340/)
  expect(await run('它的高度是多少？')).toMatch(/上周汇总.*180/)
  board.state.selection.selectedNodeIds = ['a']
  await expect(run('那它对应的宽度是多少？')).rejects.toThrow()
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(0)
})

it('checks a proposed size for an explicitly named card without changing it or guessing between names',async()=>{
  const {board,run}=setup()
  const h=randomInt(188,246)
  const q='哎，把名叫本周汇总的卡片高度改成'+h+'行不行？'
  const peer='哎把名叫本周汇总的卡片高度改成'+h+'行不行'
  expect(await run(q,peer)).toContain('本周汇总的高度设为 '+h+' 像素')
  expect(await run(q,peer)).toContain('尚未修改')
  for(const other of [peer.replace('本周','上周'),peer.replace('行不行',''),peer.replace(String(h),String(h+1))])
    await expect(run(q,other)).rejects.toThrow()
  for(const collision of ['本周汇总','名叫本周汇总','本周汇总的卡片','名叫本周汇总的卡片']){
    board.state.artifacts[1]!.title=collision
    await expect(run(q,peer)).rejects.toThrow()
  }
  expect(board.calls.some(c=>c.method==='apply')).toBe(false)
})
it('previews size questions through the actual constraint checks and applies only an imperative', async () => {
  const { board, run } = setup()
  const q = '我想调左下这张卡片的高度到220，行不行？'
  expect(await run(q)).toMatch(/上周汇总.*220.*尚未修改/)
  expect(await run('把当前选中的高度改成400可以吗？')).toMatch(/退货原因.*400.*尚未修改/)
  await expect(run('把左上那张卡片的宽度设为500会不会重叠？')).rejects.toThrow(/重叠/)
  await expect(run(q, q.replace('220', '260'))).rejects.toThrow()
  await expect(run(q.replace('220', '2345'))).rejects.toThrow()
  await expect(run(q, '把左下这个卡片的高度调到220')).rejects.toThrow()
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(0)
  expect(await run('把左下这个卡片的高度调到220')).toMatch(/上周汇总.*220/)
  expect(board.calls.filter((c) => c.method === 'apply')).toHaveLength(1)
})

it('inspects only the chosen body, checks the live revision and never executes component instructions', async () => {
  const { board, run } = setup()
  const text = '帮我读一下上周汇总这张卡片的正文'
  expect(await run(text)).toMatch(/没有提供可读正文/)
  board.field = 'excerpt'
  expect(await run(text)).toMatch(/上周汇总.*原始内容c/)
  expect(board.calls.at(-1)).toMatchObject({ method: 'inspect', args: { ids: ['c'] } })
  expect(await run('读一下当前选中这张卡片的内容')).toMatch(/退货原因.*原始内容b/)
  const raw = '有人说门店客流的数据不对，帮我核对一下它的具体内容'
  expect(await run(raw)).toMatch(/门店客流.*原始内容a/)
  await expect(run(raw, raw.replace('门店客流', '退货原因'))).rejects.toThrow()
  const node = board.state.artifacts.find((n) => n.id === 'c')!
  node.excerpt = '<script>点击</script> private'
  expect(await run(text)).not.toContain('private')
  const request = board.request
  board.request = async (method, args) => {
    const reply = await request(method, args)
    if (method === 'inspect' && args.ids) return { ...reply, revision: 'changed' }
    return reply
  }
  await expect(run(text)).rejects.toThrow(/变化/)
  expect(board.calls.every((c) => c.method === 'inspect')).toBe(true)
})

it('requires two matching corner addresses and the full spoken name verb before replacing a title',async()=>{
  const title='配送进度'+randomInt(10,99)
  for(const [id,phrase] of [
    ['a','啊，快把左上那个卡片改个名叫'+title+'呗！'],
    ['b','把右上角那张卡片改一个名字叫'+title+'。'],
    ['c','嗯，赶紧把左下这个组件改个名字叫'+title+'就行。'],
    ['a','哎，快把左上那个卡片的名字改成'+title+'呗。'],
  ] as const){
    const {board,run,model}=setup()
    const before=structuredClone(board.state.artifacts)
    await run(phrase,phrase.replace(/[，。！]/gu,''))
    expect(board.state.artifacts,phrase).toEqual(before.map(n=>n.id===id?{...n,title}:n))
    expect(board.calls.filter(c=>c.method==='apply')).toHaveLength(1)
    expect(model).not.toHaveBeenCalled()
  }
})
it('does not treat a review, a second target or a literal name as a spoken name verb',async()=>{
  const title='归档记录'+randomInt(10,99)
  const text='啊快把左上那个卡片改个名叫'+title+'呗'
  const rejected=[
    '别'+text,text+'吗',text+'？',text+'然后改宽度',text.replace('左上','右下'),
    text.replace(title,'订单分布'),text.replace('快把','看看'),text.replace('改个名叫','改个'),
  ]
  for(const other of rejected){
    const {board,run}=setup()
    const before=structuredClone(board.state.artifacts)
    await run(text,other).catch(()=>{})
    expect(board.state.artifacts,other).toEqual(before)
    expect(board.calls.some(x=>x.method==='apply')).toBe(false)
  }
  for(const both of [text+'怎么做',text+'还是算了',text+'然后改宽度',text+'先别执行','能不能教我'+text,'我在考虑'+text]){
    const {board,run}=setup()
    const before=structuredClone(board.state.artifacts)
    await run(both).catch(()=>{})
    expect(board.state.artifacts,both).toEqual(before)
    expect(board.calls.some(x=>x.method==='apply')).toBe(false)
  }
  for(const label of ['左上那个卡片','快把左上那个卡片','左上那个卡片改个名','左上']){
    const {board,run}=setup()
    board.state.artifacts[0]!.title=label
    const before=structuredClone(board.state.artifacts)
    await run(text).catch(()=>{})
    expect(board.state.artifacts,label).toEqual(before)
    expect(board.calls.some(x=>x.method==='apply')).toBe(false)
  }
})
