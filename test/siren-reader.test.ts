import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { senseFeatures, zipformerFeatures } from '../src/main/state/mandarin-fbank'
import { maxChoiceBytes, SirenReader } from '../src/main/state/siren-reader'
import zipformer from '../src/main/state/siren-zipformer.json'
import { fixedChoice, fixedNavigation, fixedTaskFilters } from '../src/main/quick-command/choice-confirmation'
import { ChoiceAudio } from '../src/main/state/choice-audio'
import { fixedSearchReset, listedSpelling } from '../src/main/quick-command/interface-form'
import { controlIntent, librarySpelling, pairedControl, streamChoicePrefix } from '../src/main/quick-command/interface-activation'

const means = new Float32Array(560)
const scale = new Float32Array(560).fill(1)
const live = new AbortController().signal

it('keeps keyword field variants local to an explicit search reset with a literal action on both readers',async()=>{
  const command='请你把搜索关键词清除'
  const alternate=command.replace('关键词','关键字')
  const noisy=alternate.replace('清除','清楚')
  for(const [device,other,remote,ok] of [
    [command,alternate,alternate,true],[alternate,command,command,true],
    [command,alternate,noisy,true],[alternate,command,'请你把搜索关键词清',true],
    [command,noisy,alternate,false],[noisy,command,noisy,false],
    [command,alternate,'请你把搜索关键字写入',false],
    [command,alternate,noisy+'吗',false],[command,alternate,noisy+'别动',false],
    [command,alternate.replace('清除','清空'),alternate,false],
    [command,'请你把插件中心搜索关键字清除',alternate,false],
    [command,alternate+'然后点第一项',alternate,false],
    ['搜索关键词','搜索关键字','搜索关键字',false],
    ['把标题改成搜索关键词','把标题改成搜索关键字','把标题改成搜索关键字',false],
    ['清空搜索框再搜索关键词','清空搜索框再搜索关键字','清空搜索框',false],
  ] as const) {
    const turn=new ChoiceAudio()
    const reader={ready:true,decode:vi.fn(async()=>other),prepare:vi.fn(),dispose:vi.fn()}
    turn.push(Buffer.alloc(8000),8000)
    turn.observe('local',device)
    turn.observe('remote',remote)
    expect(await turn.confirm(reader,device,device,live),device+'/'+other+'/'+remote).toBe(ok)
  }
})

it('prepares a complete tab switch, empty-search or two-sidebar request on quiet samples without inventing a keyword or control',()=>{
  for (const [s,ok] of [
    ['麻烦清空搜索栏',true],['请把定时任务搜索框里的关键词清掉',true],
    ['麻烦帮我切到技能那一栏',true],['请切到文件资料这个选项卡',true],
    ['换到已完成那栏',true],['替我切换到应用分类',true],
    ['告诉我怎么切到已完成那栏',false],['切到技能那一栏然后',false],
    ['切到技能那',false],['换到已完成那栏吧不对',false],['切换到技能分类吗',false],
    ['劳驾清掉当前的关键字',true],['麻烦把当前列表的检索词清空',true],
    ['清空关键词天气',false],['清掉关键字之前',false],['清空当前关键词吗',false],
    ['先把左侧栏收起，再打开右侧栏',true],['把右边栏打开然后把左侧栏收起',true],
    ['清空搜索词之后',false],['清空搜索框里的林海',false],['搜索一下',false],
    ['把右边栏打开然后再说',false],['先别把左侧栏收起，再打开右侧栏',false],
  ] as const) {
    const turn=new ChoiceAudio()
    const reader={ready:true,decode:vi.fn(async()=>s),prepare:vi.fn(),dispose:vi.fn()}
    turn.push(Buffer.alloc(8000),8000)
    turn.observe('local',s)
    turn.observe('remote',s.slice(0,2))
    turn.pause(6600,false,s,reader)
    expect(reader.decode,s).toHaveBeenCalledTimes(Number(ok))
    turn.cancelEarly()
  }
})

it('binds a spoken keyword reset to one live list and never fills in an object from a homophone',async()=>{
  const phrase='麻烦清掉当前列表的关键词'
  const alternate='麻烦清掉当前列表的关键字'
  const remote='麻烦青调当前列表的关键词'
  for (const [text,scope,ok] of [
    [phrase,'scheduled',true], [alternate,'integrations',true], [phrase,'knowledge',false],
    ['清掉插件中心的关键词','scheduled',false], ['劳驾清空任务列表的检索词','scheduled',true],
    ['清空工作表关键字','scheduled',false], ['把当前关键词清除再搜用户','integrations',false],
    ['清空关键词','integrations',false], ['把检索词清掉','scheduled',false],
    [remote,'scheduled',false], ['清掉当前的关键字别改','integrations',false],
  ] as const) expect(fixedSearchReset(text,scope),text).toBe(ok)
  for (const [device,other,hosted,ok] of [
    [phrase,alternate,'麻烦轻吊当前列表的关键词',true],
    [phrase,alternate,'麻烦轻吊当前列表的关键词不要',false],
    [phrase,alternate,'麻烦轻吊当前任务的关键词',false],
    [phrase,alternate,'麻烦轻吊当前列表',false],
    [phrase,alternate,'麻烦清空当前列表的关键词',false],
    [phrase,'麻烦轻吊当前列表的关键词',phrase,false],
    [phrase,alternate,'麻烦轻吊当前列表的关键词？',false],
    [phrase,alternate,'麻烦清掉其他列表的关键词',false],
  ] as const){
    const turn=new ChoiceAudio()
    turn.push(Buffer.alloc(4800),4800)
    turn.observe('local',device)
    turn.observe('remote',hosted)
    const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>other)}
    expect(await turn.confirm(reader,device,device,live),hosted).toBe(ok)
  }
})

it('overlaps the second read with an unfinished page name only until the original silence ends',async()=>{
  for (const [full, missing] of [['麻烦打开工作首页',2],['现在切换到图像工厂',2],['带我去演示文稿',3],['打开笔记',1],['请帮我点开笔记那一页',2]] as const) {
    for (const scenario of ['clean','resumed','new speech','no preview','conflict','wrong peer','changed target','withdrawn']) {
      const part=full.slice(0,-missing)
      const turn=new ChoiceAudio()
      const reader={ready:true,decode:vi.fn(async(_pcm:Uint8Array,_signal:AbortSignal)=>scenario==='wrong peer'?'打开表格':full),prepare:vi.fn(),dispose:vi.fn()}
      turn.push(Buffer.alloc(9600),9600)
      turn.observe('local',part)
      turn.observe('remote',part.slice(0,2))
      turn.pause(6000,false,part,reader)
      expect(reader.decode,part).toHaveBeenCalledOnce()
      const signal=reader.decode.mock.calls[0]![1]
      if(scenario==='resumed')turn.pause(undefined,false,part,reader)
      if(scenario==='conflict')turn.observe('remote','请先等等')
      if(scenario==='changed target')turn.observe('local','切到聊天')
      if(scenario!=='no preview') {
        for(let i=part.length+1;i<=full.length;i++)turn.observe('local',full.slice(0,i))
      }
      if(scenario==='withdrawn')turn.observe('local',full+'算了')
      turn.push(Buffer.alloc(2400),12000)
      turn.pause(scenario==='new speech'?7100:6000,true,scenario==='no preview'?part:full,reader)
      const ok=await turn.confirm(reader,full,full,live)
      const reused=scenario==='clean'||scenario==='wrong peer'
      expect(signal.aborted,full+'/'+scenario).toBe(!reused)
      if (reused) expect(reader.decode).toHaveBeenCalledOnce()
      if(['resumed','new speech','no preview'].includes(scenario))
        expect(reader.decode.mock.calls[1]![0].length).toBe(12000)
      expect(ok,full+'/'+scenario).toBe(['clean','resumed','new speech','no preview'].includes(scenario))
    }
  }
})

it('does not precompute from an open verb, blocked form, question, arbitrary term or unfinished assignment',async()=>{
  for (const part of ['打开','请帮我切换到','搜索工作','打开工作报','帮我把标题改成研究','刚刚说打开插件','别打开图像',
    '去插件？','看到哪里去了','能不能打开知识','请打开这个','打开笔记然后','点击第一项','收件人是笔']) {
    const turn=new ChoiceAudio()
    const reader={ready:true,decode:vi.fn(async()=>''),prepare:vi.fn(),dispose:vi.fn()}
    turn.push(Buffer.alloc(8000),8000)
    turn.observe('local',part)
    turn.pause(5100,false,part,reader)
    expect(reader.decode,part).not.toHaveBeenCalled()
  }
})

it('only reuses an in-flight local read after the literal missing role syllable arrives in uninterrupted silence',async()=>{
  for (const word of ['按钮','标签','页签','选项卡','这一栏','那一栏']){
    const action='请选中文件资料', full=action+word, start=full.slice(0,-1)
    for(const scenario of ['clean','resumed','replaced','retracted','new frame','no preview','other final']){
      const turn=new ChoiceAudio()
      const second=scenario==='other final'?full.replace('文件资料','经验记忆'):full
      const reader={ready:true,decode:vi.fn(async(_pcm:Uint8Array,_signal:AbortSignal)=>second),prepare:vi.fn(),dispose:vi.fn()}
      turn.push(Buffer.alloc(8000),8000)
      turn.observe('local',start)
      turn.observe('remote',action)
      turn.pause(7000,false,start,reader)
      expect(reader.decode,word).toHaveBeenCalledOnce()
      const signal=reader.decode.mock.calls[0]![1]
      if(scenario==='replaced')turn.observe('local',full.replace('文件资料','经验记忆'))
      if(scenario==='retracted')turn.observe('local',start+'别动')
      if(scenario!=='no preview')turn.observe('local',full)
      turn.push(Buffer.alloc(3200),11200)
      turn.pause(scenario==='resumed'?undefined:scenario==='new frame'?8500:7000,true,scenario==='no preview'?start:full,reader)
      const ok=await turn.confirm(reader,full,full,live)
      const reuse=scenario==='clean'||scenario==='other final'
      expect(signal.aborted,scenario).toBe(!reuse)
      if(reuse)expect(reader.decode).toHaveBeenCalledOnce()
      if(['resumed','new frame','no preview'].includes(scenario))
        expect(reader.decode.mock.calls[1]![0].length).toBe(11200)
      expect(ok,scenario).toBe(!['replaced','retracted','other final'].includes(scenario))
    }
  }
  for(const text of ['点击已按','请选中按','请选中未知标','搜索文件资料标','先别选中文件资料按','请选中文件资料按？','请选中文件资料按然后']){
    const turn=new ChoiceAudio()
    const reader={ready:true,decode:vi.fn(async()=>''),prepare:vi.fn(),dispose:vi.fn()}
    turn.observe('local',text)
    turn.push(Buffer.alloc(8000),8000)
    turn.pause(7000,false,text,reader)
    expect(reader.decode,text).not.toHaveBeenCalled()
  }
  for(const fragment of ['请选中文件资料按','请选中文件资料那一','请选中文件资料标']){
    const turn=new ChoiceAudio()
    const reader={ready:true,decode:vi.fn(async()=>fragment),prepare:vi.fn(),dispose:vi.fn()}
    turn.observe('local',fragment)
    turn.observe('remote',fragment)
    turn.push(Buffer.alloc(8000),8000)
    turn.pause(7000,false,fragment,reader)
    turn.pause(7000,true,fragment,reader)
    expect(await turn.confirm(reader,fragment,fragment,live),fragment).toBe(false)
  }
})

it('can recover one exact-sounding public name in the last device syllables only after seeing its full spelling',async()=>{
  for(const [early,changed,full,remote,second,accept] of [
    ['先把芝士','先把知识','先把知识库打开','先把知识','',true],
    ['先调出支','先调出知识','先调出知识库','先调出','',true],
    ['打开笔季','打开笔记','打开笔记','打开笔','',true],
    ['点一下衣','点一下已完','点一下已完成标签','点一下已','',true],
    ['打开芝士','打开知识','打开知识库','打开知识库','打开芝士库',false],
    ['打开知识','打开笔记','打开笔记','打开笔记','',false],
    ['先把芝士','先把知识','先把知识库打开','先把芝士','',false],
    ['打开芝士','打开知识','打开知识库','打开知识库','打开笔记',false],
    ['打开芝士别','打开知识','打开知识库','打开知识库','',false],
    ['打开支持','打开知识','打开知识库','打开知识库','',false],
    ['打开文件','打开知识','打开知识库','打开知识库','',false],
    ['点一下已暂停','点一下已完成','点一下已完成标签','点一下已完成','',false],
    ['搜索芝士','搜索知识','搜索知识库','搜索知识','',false],
    ['输入笔季','输入笔记','输入笔记','输入笔记','',false],
    ['去芝士','去知识库','去知识库再搜索图文','去知识库','',false],
    ['把芝士','把知识库','把知识库改成默认值','把知识库','',false],
  ] as const) {
    const turn=new ChoiceAudio()
    turn.push(Buffer.alloc(8200),8200)
    for(const p of [early,changed,full])turn.observe('local',p)
    turn.observe('remote',remote)
    const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>second||full)}
    expect(await turn.confirm(reader,full,full,live),early+'→'+full).toBe(accept)
  }
  for(const seen of ['打开知识','打开知识库，等等','打开知识，打开知识库','打开知视库']){
    const turn=new ChoiceAudio()
    turn.push(Buffer.alloc(8200),8200)
    for(const p of ['打开芝士','打开知识',seen])turn.observe('local',p)
    turn.observe('remote','打开知识库')
    const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>'打开知识库')}
    expect(await turn.confirm(reader,'打开知识库','打开知识库',live),seen).toBe(false)
  }
})

it('keeps the entire public selector or role across one local rollback and requires a clean literal reread', async () => {
  for (const [seen, rollback, full, ok] of [
    ['选中技能那一栏一','选中技能那一栏','选中技能那一栏',true],
    ['把状态改成已暂停暂','把状态改成已暂停','把状态改成已暂停',true],
    ['帮我切到切','帮我切到插','帮我切到插件中心',true],
    ['把任务状态','把','把任务状态改成已完成',true],
    ['把标签改成经验记忆','把标签改成经验','把标签改成经验记忆',true],
    ['把状态改成已暂停停','把状态改成已暂停','把状态改成已暂停',false],
    ['把状态改成已暂停暂时','把状态改成已暂停','把状态改成已暂停',false],
    ['帮我切到切别','帮我切到','帮我切到插件中心',false],
    ['把任务状态','把','把任务类型改成全部类型',false],
    ['把任务状态','把','把状态改成已完成',false],
    ['把标签改成经验记忆','把标签改成经验','把标签改成文件资料',false],
    ['先别把任务状态','把','把状态改成已开启',false],
    ['来吧选中全部这一栏一','来吧选中全部这一栏','来吧选中全部这一栏',true],
    ['选中技能这一栏一','选中技能那一栏','选中技能那一栏',false],
  ] as const) for (const mode of ['literal','hosted','short','reader','second','lost']) {
    const turn = new ChoiceAudio()
    turn.push(Buffer.alloc(8400),8400)
    const source = mode === 'hosted' ? 'remote' : 'local'
    turn.observe(source,seen)
    turn.observe(source,rollback)
    if (mode === 'second') {
      turn.observe(source,full)
      turn.observe(source,full.slice(0,-1))
    }
    if (mode !== 'lost' || rollback === full) turn.observe(source,full)
    turn.observe(source === 'local' ? 'remote' : 'local',mode === 'short' ? '帮你' : full)
    const reader = {ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>mode === 'reader' ? '帮我切到笔记' : full)}
    const accepted = await turn.confirm(reader,full,full,AbortSignal.timeout(120),()=>true)
    expect(accepted,[mode,seen,rollback,full].join('/')).toBe(ok && (mode === 'literal' || (mode === 'lost' && rollback === full)))
  }
})

it('holds a middle syllable restored inside a known page or tab until three complete readings agree',async()=>{
  const final='请打开插件中心'
  for(const [parts,remote,second,accepted] of [
    [['请打开插','请打开插中','请打开插件中',final],final,final,true],
    [['请打开插中',final],final,final,true],
    [['请打开插中','请打开插件中'],final,final,false],
    [['请打开插中','请打开插件中',final],'请打开插件中',final,false],
    [['请打开插中',final],final,'请打开插件中心吗',false],
    [['请打开插中',final],'请打开定时任务',final,false],
    [['请打开插件','请打开插中',final],final,final,false],
    [['请打开插中','请打开插',final],final,final,false],
    [['请打开插中','请打开插件中','请打开插件中心别',final],final,final,false],
    [['请打开插别',final],final,final,false],
    [['请打插件中心',final],final,final,false],
    [['请打开插中',final,'请打开插件',final],final,final,false]
  ] as const){
    const turn=new ChoiceAudio()
    turn.push(Buffer.alloc(8400),8400)
    for(const text of parts)turn.observe('local',text)
    turn.observe('remote',remote)
    const reader={ready:true,decode:vi.fn(async()=>second),prepare:vi.fn(),dispose:vi.fn()}
    expect(await turn.confirm(reader,final,final,AbortSignal.timeout(120),()=>true),parts.join('/')).toBe(accepted)
  }
  const turn=new ChoiceAudio()
  turn.push(Buffer.alloc(8400),8400)
  const tab='快文件资料那个标签帮我点开'
  for(const t of ['快文','快文资','快文件资料资','快文件资料那',tab])turn.observe('local',t)
  turn.observe('remote',tab)
  const reader={ready:true,decode:vi.fn(async()=>tab),prepare:vi.fn(),dispose:vi.fn()}
  expect(await turn.confirm(reader,tab,tab,live)).toBe(true)
})

it('only releases a revised page lead after complete device, clip and hosted readings of the same built-in page',async()=>{
  for(const name of ['定时任务','插件中心','研究看板']){
    const target='帮我把页面切到'+name
    const open='快去把'+name+'打开吧'
    const role='帮我把页签',short='帮我把页',restored='帮我把页面'
    const heard='快去吧'+name,correct='快去把'+name
    for(const [words,local,hosted,clip,yes] of [
      [target,[role,short,restored,target],target,target,true],
      [open,['快把','快去把',open],open,open,true],
      [open,[heard,correct,open],open,open,true],
      [open,['快去吧笔记',correct,open],open,open,false],
      [open,[heard,'快去把',open],open,open,false],
      [open,['快别把','快去把',open],open,open,false],
      [target,[role,short,restored],target,target,false],
      [target,[role,short,restored,target],target.slice(0,-1),target,false],
      [target,[role,restored,target],target,open,false],
      [target,[role+'笔记',restored,target],target,target,false],
      [target,[role,short,restored,role,target],target,target,false],
      [target,[role,short,restored,target],target+'再等等',target,false],
      [target,[role,short,restored,target+'不',target],target,target,false],
      [target,[role,short,restored,target],target,target+'吗',false],
    ] as const){
      const turn=new ChoiceAudio(),end=new AbortController()
      turn.push(Buffer.alloc(8400),8400)
      for(const piece of local)turn.observe('local',piece)
      turn.observe('remote',hosted)
      const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>clip)}
      const pending=turn.confirm(reader,words,words,end.signal,()=>true)
      await new Promise(done=>setImmediate(done))
      end.abort()
      expect(await pending,JSON.stringify({words,local,hosted,clip})).toBe(yes)
    }
  }
})

it('requires a restored device preview and complete hosted preview after one repeated control syllable', async () => {
  const request = '帮我切到插件中心'
  for (const [partials, hosted, result, accept] of [
    [['帮我', '帮我我切', '帮我切到', request], request, request, true],
    [['帮我切到插', '帮我切切到插件', request], request, request, true],
    [['帮我切到插', '帮我切切到插件'], request, request, false],
    [['帮我我切', '帮我切到'], request, request, false],
    [['帮我我切', request], '帮我切到笔记', request, false],
    [['帮我我切', request], request, '帮我切到技能', false],
    [['帮我我切别', request], request, request, false],
    [['帮我切到笔记', '帮我我切到插件中心', request], request, request, false],
    [['帮我我切', '帮我切到', '帮我切切到插件', request], request, request, false],
    [['帮我我切', request, request + '等等', request], request, request, false],
  ] as const) {
    const turn = new ChoiceAudio()
    turn.push(Buffer.alloc(8400), 8400)
    for (const part of partials) turn.observe('local', part)
    turn.observe('remote', hosted)
    const reader = {ready:true, prepare:vi.fn(), dispose:vi.fn(), decode:vi.fn(async()=>result)}
    expect(await turn.confirm(reader, request, request, live, () => true), partials.join('/')).toBe(accept)
  }
})

it('keeps both whole readings unchanged and lets cancellation or new evidence end a pending overlap', async () => {
  for (const event of ['abort','restore','retract','suffix']) {
    const turn = new ChoiceAudio()
    const stop = new AbortController()
    const full = '请调出研究看板'
    const reader = {ready:true, prepare:vi.fn(), dispose:vi.fn(), decode:vi.fn(async()=>full)}
    turn.push(Buffer.alloc(8400), 8400)
    turn.observe('local','请调调出')
    turn.observe('local',full)
    turn.observe('remote','请调出')
    let done = false
    const pending = turn.confirm(reader,full,full,stop.signal).then(ok=>{ done=true; return ok })
    await new Promise(resolve=>setImmediate(resolve))
    expect(done).toBe(false)
    turn.observe('remote','请调出研究')
    if (event === 'abort') stop.abort()
    if (event === 'restore') turn.observe('remote',full)
    if (event === 'retract') turn.observe('remote','请调出')
    if (event === 'suffix') turn.observe('remote',full+'先别')
    expect(await pending, event).toBe(event==='restore')
  }
})

it('holds an incomplete repeated modifier or retracted state until all three readings are complete', async()=>{
  for (const [prefix, provisional, full] of [
    ['先去一下定时任务接着选一下一','先去一下定时任务接着选一下','先去一下定时任务接着选一下已暂停那一栏'],
    ['任务状态给我换成已完成','任务状态给我换成已完','任务状态给我换成已完成吧'],
    ['把任务状态设为已开启','把任务状态设为已开','把任务状态设为已开启'],
    ['请把左边栏展开然后显示显示右侧','请把左边栏展开然后显示右侧','请把左边栏展开然后显示右侧边栏'],
  ] as const){
    for (const [local,remote,second,allow] of [
      [[prefix,provisional,full],full,full,true],
      [[prefix,provisional],full,full,false],
      [[prefix,provisional,full],full.slice(0,-1),full,false],
      [[prefix,provisional,full],full+'等等',full,false],
      [[prefix+'别',provisional,full],full,full,false],
      [[prefix,provisional,'先别动',full],full,full,false],
      [[prefix,provisional,full],full,full+'不对',false],
    ] as const) {
      const turn=new ChoiceAudio(), end=new AbortController()
      turn.push(Buffer.alloc(8400),8400)
      for(const text of local)turn.observe('local',text)
      turn.observe('remote',remote)
      const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>second)}
      const pending=turn.confirm(reader,full,full,end.signal)
      await new Promise(r=>setImmediate(r))
      end.abort()
      expect(await pending,JSON.stringify({local,remote,second})).toBe(allow)
    }
  }
})

it('never extends control overlap to editable values, modifiers, corrections or a changed action', async () => {
  for (const full of ['替我搜索年度总结','替我把工作量改成五','替我打开聊天不对打开笔记',
    '替我把左上卡片改成概览','替我点击应用以后不要动','替我把搜索关键词清掉']) {
    const turn = new ChoiceAudio()
    turn.push(Buffer.alloc(9600),9600)
    turn.observe('local','替我我')
    turn.observe('local',full)
    turn.observe('remote',full)
    const reader = {ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>full)}
    expect(await turn.confirm(reader,full,full,live),full).toBe(false)
  }
})

it('only a subsequent literal device preview releases a merged status change',async()=>{
  const stem='别选已暂停'
  const final=stem+'选已完成标签'
  for(const [restore,remote,accept] of [
    ['', '', false],[stem+'选已','',false],[stem+'选已完','',true],
    [final,stem+'悬疑完',false],[final,stem+'选已开启',false],[final,stem+'选已完',true],
  ] as const){
    const turn=new ChoiceAudio()
    const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>final)}
    turn.push(Buffer.alloc(3200),3200)
    for(const p of [stem,stem+'悬疑',stem+'悬疑完'])turn.observe('local',p)
    if(restore)turn.observe('local',restore)
    if(remote)turn.observe('remote',remote)
    expect(await turn.revise(reader,final,live)).toBe(accept?'点击已完成标签':undefined)
    expect(reader.decode).toHaveBeenCalledTimes(Number(accept))
  }
})

it('requires a unique status across overlapping prefixes and two unmodified final corrections',async()=>{
  for (const status of ['已开启','已完成','已暂停']){
    const start='帮我点',first=start+status
    const change=first+'标签说错了点一下全部那个标签'
    for (const [middle,next,remote,peer,ok] of [
      [status[1]!,first,first,change,true],[status[1]!,'',first,change,false],
      [status[1]!,start+'全部',first,change,false],[status[1]!,first,start+status[1],change,false],
      [status[1]!,first,first,change.replace('全部','技能'),false],
      ['取消',first,first,change,false],['别',first,first,change,false],
      ['已完了',first,first,change,false],
    ] as const) {
      const turn=new ChoiceAudio()
      turn.push(Buffer.alloc(4800),4800)
      const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>peer)}
      for (const p of [start,start+'已',start+middle,next]) if(p)turn.observe('local',p)
      turn.observe('remote',remote)
      expect(await turn.revise(reader,change,live),change+'/'+middle+'/'+next).toBe(ok?'点击全部标签':undefined)
    }
  }
})

it('reserves a resegmented action for a complete restored correction on the same selector',async()=>{
  const scenarios = [
    ['帮我接','帮我切到','帮我切到文件资料这一栏说错了点一下经验记忆按钮','经验记忆'],
    ['麻烦你接','麻烦你切到','麻烦你切到应用口误选技能标签页','技能'],
    ['麻烦选中选文件','麻烦选文件','麻烦选文件资料口误点经验记忆标签','经验记忆'],
    ['请点击点技能','请点技能','请点技能说反了点应用按钮','应用'],
    ['选应用不对切插','选应用不对切到插','选应用不对切到插件标签页','插件'],
    ['切到已暂停口误换已开','切到已暂停口误换成已开','切到已暂停口误换成已开启那一栏','已开启'],
    ['选已开启不对点已完成','选已开启不对点已完','选已开启不对点已完成按钮','已完成'],
  ] as const
  for (const [earlier,restored,whole,target] of scenarios) {
    for (const [sequence,remote,peer,ok] of [
      [[earlier,restored,whole],'',whole,true],
      [[earlier,restored],'',whole,false],
      [[earlier+'别',restored,whole],'',whole,false],
      [[earlier,restored,'等一下',whole],'',whole,false],
      [[earlier,restored,whole],earlier+'等',whole,false],
      [[earlier,restored,whole],'',whole+'算了',false],
      [[earlier,restored,whole],'',whole.replace(target,'全部'),false],
    ] as const) {
      const turn=new ChoiceAudio()
      turn.push(Buffer.alloc(5200),5200)
      for (const p of sequence) turn.observe('local',p)
      if (remote) turn.observe('remote',remote)
      const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>peer)}
      expect(await turn.revise(reader,whole,live),sequence.join('/')).toBe(ok?'点击'+target+'标签':undefined)
    }
  }
})

it('only holds a provisional switch before either preview has a target', async()=>{
  const whole='给我切到已开启口误选已暂停标签'
  for(const [first,second] of [
    ['给我接到','给我切到'],['给我接已开启','给我切到'],
    ['给我接','给我切到已开启'],['给我接','给我换到'],
    ['给我别接','给我切到'],['给我接','给我先切到'],
    ['给我接','帮我切到'],['给我接','给我切到已完成'],
  ] as const){
    const turn=new ChoiceAudio()
    turn.push(Buffer.alloc(5200),5200)
    for(const p of [first,second,whole])turn.observe('local',p)
    const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>whole)}
    expect(await turn.revise(reader,whole,live),first+'/'+second).toBeUndefined()
    expect(reader.decode).not.toHaveBeenCalled()
  }
  const turn=new ChoiceAudio(),ordinary='请切到插件'
  turn.push(Buffer.alloc(6400),6400)
  for(const p of ['请接','请切到',ordinary])turn.observe('local',p)
  turn.observe('remote',ordinary)
  const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>ordinary)}
  turn.pause(16384,false,ordinary,reader)
  expect(await turn.confirm(reader,ordinary,ordinary,live)).toBe(false)
  expect(turn.lateCandidate(ordinary,ordinary)).toBe(false)
  expect(reader.decode).not.toHaveBeenCalled()
})

it('does not use a restarted correction verb to accelerate an ordinary action or overwrite an objection', async()=>{
  for (const [early,restored] of [['帮我点击点插件','帮我点插件'],['选中选经验','选经验记忆']] as const) {
    const turn=new ChoiceAudio()
    turn.push(Buffer.alloc(4400),4400)
    for (const p of [early,restored]) turn.observe('local',p)
    turn.observe('remote',restored)
    const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>restored)}
    expect(await turn.confirm(reader,restored,restored,live)).toBe(false)
    expect(reader.decode).not.toHaveBeenCalled()
  }
  const whole='点击技能不对点应用'
  for (const [side,late] of [['local',whole+'取消'],['remote','点击插件']] as const) {
    const turn=new ChoiceAudio()
    turn.push(Buffer.alloc(4300),4300)
    turn.observe('local',whole)
    const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>whole)}
    const pending=turn.revise(reader,whole,live)
    turn.observe(side,late)
    expect(await pending).toBeUndefined()
  }
})

it('permits an overlapped public correction only with an intact objection and matching first remote option',async()=>{
  for(const [from,to] of [['文件资料','经验记忆'],['经验记忆','文件资料'],['应用','技能'],['已开启','已完成']] as const){
    const old='请选'+from
    const role=old+'这一栏'
    const corrected=role+'刚才那个说错了选一下'
    const final=corrected+to+'标签页'
    const parts=[old,old+'正',old+'正义',role,role+'一栏刚才',role+'刚才那那个',corrected,
      corrected+'一下'+to[0],corrected+to+to+'标签',final]
    for(const fault of ['ok','cancel','changed target','different verb','different objection','missing objection',
        'remote','short remote','partial','different reader','late reversal','other page','replaced page','abort']){
      const turn=new ChoiceAudio()
      const signal=new AbortController()
      const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>{
        if(fault==='abort')signal.abort()
        if(fault==='late reversal')turn.observe('local',final+'不对')
        if(fault==='replaced page')turn.observe('remote','切到知识库')
        return fault==='different reader'?final.replace('说错了','说反了'):final+'。'
      })}
      turn.push(Buffer.alloc(8600),8600)
      turn.observe('remote',fault==='remote'?role.replace(from,to):fault==='short remote'?old:role)
      for(const part of parts){
        if(fault==='partial'&&part===final)continue
        if(part===corrected){
          if(fault==='cancel')turn.observe('local',role+'刚才那个说错了取消')
          if(fault==='changed target')turn.observe('local',corrected+from)
          if(fault==='different verb')turn.observe('local',corrected.replace('选一下','点一下')+to)
          if(fault==='different objection')turn.observe('local',corrected.replace('说错了','说反了'))
          if(fault==='missing objection')turn.observe('local',role+'选一下'+to)
          if(fault==='other page')turn.observe('local','去插件中心')
        }
        turn.observe('local',part)
      }
      expect(await turn.revise(reader,final,signal.signal),fault).toBe(fault==='ok'?'点击'+to+'标签':undefined)
    }
  }
})

it('requires a clean local preview after overlaps in a selector role, correction and repeated verb',async()=>{
  const tab='请切到经验记忆那一栏'
  const fix=tab+'刚才那个说反了'
  const action=fix+'选一下'
  const full=action+'文件资料按钮'
  for (const [sequence,peer,ok] of [
    [[tab+'那一',tab,fix.slice(0,-2)+'说反',fix,action+'一',action+'文',action+'文文件',action+'一下文件',full],full,true],
    [[tab+'栏',tab,fix,action+'一下文件',full],full,true],
    [[tab+'一'],full,false],[[tab+'一',tab+'先别',full],full,false],
    [[tab,fix.slice(0,-2)+'说错',fix,full],full,false],
    [[tab,fix,action+'一',fix+'点一下文件资料',full],full,false],
    [[tab,fix,action+'一下文件'],full,false],
    [[tab,fix,action+'一下经验',full],full,false],
    [[tab,fix,action+'一下文件',full],action+'一下文件资料按钮',false],
  ] as const) {
    const turn=new ChoiceAudio()
    turn.push(Buffer.alloc(4800),4800)
    const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>peer)}
    for (const p of sequence)turn.observe('local',p)
    expect(await turn.revise(reader,full,live),sequence.join('/')).toBe(ok?'点击文件资料标签':undefined)
  }
})

describe('Siren numeric veto', () => {
  it.each([
    ['把数量改成52吧快点','把数量改成五百二十八，快点。',true],
    ['把数量改成528快点','把数量改成五十二吧，快点',true],
    ['把数量改成528吧，快点','把数量改成五百二十八吧快点',false],
  ] as const)('keeps numeric vetoes before a closing urgency cue %s',async (final,other,conflict)=>{
    const turn=new ChoiceAudio()
    const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>other)}
    turn.push(Buffer.alloc(7200),7200)
    expect(await turn.amountConflict(reader,final,live)).toBe(conflict)
    expect(reader.decode).toHaveBeenCalledOnce()
  })

  it('checks the complete disputed row cue against one independent decode without borrowing a number or a label',async()=>{
    const local='我想要把河西镇一行的耗用量改成62'
    const hosted='我想要把河西这一行的耗用量改成62。'
    const exact='我想要把河西这一行的耗用量改成六十二。'
    for(const heard of [exact,local,exact.replace('河西','河东'),exact.replace('这一行','这一列'),exact.replace('改成','增加'),exact.replace('六十二','六十三'),exact+'先等等','听说'+exact]){
      const turn=new ChoiceAudio()
      const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>heard)}
      turn.push(Buffer.alloc(7200),7200)
      turn.observe('local',local)
      expect(await turn.amountConflict(reader,local,live)).toBe(heard.includes('六十三'))
      expect(turn.rowConfirmed(local,hosted)).toBe(heard===exact)
      expect(turn.rowConfirmed(local,hosted.replace('62','63'))).toBe(false)
      expect(turn.rowConfirmed(local,hosted.replace('这一行','这列'))).toBe(false)
      expect(reader.decode).toHaveBeenCalledOnce()
    }
  })

  it('requires the same complete polite request on a disputed row and stops on a different field or digit',async()=>{
    const device='麻烦帮忙把金桥镇银行的发货量改成124吧'
    const hosted='麻烦帮忙把金桥这一行的发货量改成124吧。'
    const spoken=hosted.replace('124吧','一百二十四')
    for(const witness of [spoken,spoken.replace('麻烦帮忙',''),spoken.replace('金桥','银桥'),spoken.replace('发货','到货'),
      spoken.replace('四','八'),spoken+'别动',spoken.replace('。','吗？')]){
      const turn=new ChoiceAudio()
      const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>witness)}
      turn.push(Buffer.alloc(6400),6400)
      turn.observe('local',device)
      await turn.amountConflict(reader,device,live)
      expect(turn.rowConfirmed(device,hosted),witness).toBe(witness===spoken)
      expect(turn.rowConfirmed(device,hosted.replace('124','142'))).toBe(false)
      expect(reader.decode).toHaveBeenCalledOnce()
    }
  })

  it('requires the complete spoken table assignment even while an intermediate numeral is reformatted',async()=>{
    const local='看这张表格把西港这一行的签收量改成207'
    const hosted='看这张表格，把西港这一行的签收量改成207。'
    const whole=hosted.replace('207','二百零七')
    const turn=async(witness:string,preview?:string)=>{
      const audio=new ChoiceAudio()
      const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>witness)}
      audio.push(Buffer.alloc(8200),8200)
      for(const partial of ['二','200','200零','207'])audio.observe('local',local.replace('207',partial))
      audio.observe('remote',hosted)
      expect(audio.rowConfirmed(local,hosted)).toBe(false)
      await audio.amountConflict(reader,local,live)
      if(preview)audio.observe('remote',preview)
      return audio
    }
    const yes=await turn(whole)
    expect(yes.rowConfirmed(local,hosted)).toBe(true)
    expect(yes.rowConfirmed(local,hosted.replace('207','270'))).toBe(false)
    for(const other of ['','看表格',whole.replace('西港','西郊'),whole.replace('这一行','那一行'),
        whole.replace('签收量','发货量'),whole.replace('七','八'),whole.replace('把','将'),whole.replace('看','先看'),
        '他说'+whole,whole+'等等',whole.replace('。','了吗？')]){
      expect((await turn(other)).rowConfirmed(local,hosted),other).toBe(false)
    }
    for(const earlier of ['先不要改','检查一下','我听说',local.replace('西港','西郊'),
        local.replace('207','205'),local.replace('207','220'),local.replace('207','200八'),
        local.replace('行','列'),local.replace('签收量','库存'),hosted+'算了']){
      expect((await turn(whole,earlier)).rowConfirmed(local,hosted),earlier).toBe(false)
    }
  })

  it('keeps an earlier disputed row, operand or stop as a veto even during late recognition', async () => {
    const device = '把溪口镇一行的访问量改成436'
    const cloud = '把溪口这一行的访问量改成436。'
    for (const [earlier, ok] of [
      ['把溪口这一行的访问量改成430', true],
      ['把溪口这一行的访问量改成420', false],
      ['把溪口这一行的访问量改成435', false],
      ['把溪口这一行的阅读量改成436', false],
      ['把西口镇一行的访问量改成', false],
      ['不要改', false], ['先等一下', false], ['撤销刚才的修改', false]
    ] as const) {
      const turn = new ChoiceAudio()
      const reader = { ready:true, prepare:vi.fn(), dispose:vi.fn(), decode:vi.fn(async () => cloud) }
      turn.push(Buffer.alloc(7400), 7400)
      turn.observe('local', device)
      turn.observe('remote', '把溪口这一行的访问量改成400')
      await turn.amountConflict(reader, device, live)
      turn.observe('remote', earlier)
      expect(turn.rowConfirmed(device, cloud), earlier).toBe(ok)
    }
  })

  it('uses the whole clip after a rollback for a veto only, then releases the audio', async () => {
    const turn = new ChoiceAudio()
    const text = '把销量改成588'
    const reader = {ready:true, prepare:vi.fn(), dispose:vi.fn(), decode:vi.fn(async (_pcm: Uint8Array) => '把销量改成五八吧')}
    turn.push(Buffer.alloc(3200,1), 3200)
    turn.observe('local', '把销量改成580')
    turn.observe('local', text)
    turn.push(Buffer.alloc(3200,2), 6400)
    turn.observe('remote', text)
    expect(await turn.confirm(reader, text, text, live)).toBe(false)
    expect(reader.decode).not.toHaveBeenCalled()
    expect(await turn.amountConflict(reader, text, live)).toBe(true)
    expect(reader.decode.mock.calls[0]?.[0]).toEqual(Buffer.concat([Buffer.alloc(3200,1),Buffer.alloc(3200,2)]))
    expect(await turn.amountConflict(reader, text, live)).toBe(false)
    expect(reader.decode).toHaveBeenCalledOnce()
  })

  it('skips unrelated operands, explicit units, cancelled clips and the entire oversized turn', async () => {
    const reader = {ready:true, prepare:vi.fn(), dispose:vi.fn(), decode:vi.fn(async () => '把宽度改为二十吧')}
    const turn = new ChoiceAudio()
    turn.push(Buffer.alloc(7200),7200)
    for (const text of ['打开第8项','把宽度改为208像素', '改为20.8', '把订单量改成28吗？','把进度改到28%','改为250','把备注改成“八”'])
      expect(await turn.amountConflict(reader, text, live)).toBe(false)
    expect(await turn.amountConflict(reader, '把宽度改成28', AbortSignal.abort())).toBe(false)
    turn.push(Buffer.alloc(maxChoiceBytes),maxChoiceBytes + 7200)
    expect(await turn.amountConflict(reader, '把宽度改成28', live)).toBe(false)
    expect(reader.decode).not.toHaveBeenCalled()
  })
})

describe('Siren local features', () => {
  it('matches the k2 reflected frames and the independent Povey window at both audio edges', () => {
    let seed = 1
    const samples = Int16Array.from({length:3461}, () => {
      seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
      return (seed >>> 16) - 32768
    })
    // kaldi-native-fbank 1.24.0, PCM / 32768, no dither, no edge
    // trimming, 25/10 ms frames and 80 bands from 20 to 7600 Hz.
    const {data,length} = zipformerFeatures(samples)
    expect(length).toBe(22)
    expect(data.length).toBe(22 * 80)
    for (const [index,value] of [
      [0,-5.936214], [7,-2.204716], [42,3.286992], [79,7.268436],
      [80,-3.447536], [159,7.487213], [318,7.010497], [323,-2.397908],
      [555,7.024322], [708,5.797846], [1205,-2.136608], [1600,-5.444351],
      [1652,5.471307], [1680,-7.190556], [1699,2.291906], [1759,7.561789],
    ] as const) expect(Math.abs(data[index]! - value), String(index)).toBeLessThan(.001)
  })
  it('rounds untrimmed hops by the nearest centre and bounds silent clips', () => {
    for(const [n,frames] of [[3200,20],[3279,20],[3280,21],[128000,800]] as const) {
      const {data,length} = zipformerFeatures(new Int16Array(n).fill(221))
      expect(length).toBe(frames)
      expect(data.every(x=>x===Math.fround(Math.log(2**-23)))).toBe(true)
    }
    for (const n of [0,3199,128001]) expect(()=>zipformerFeatures(new Int16Array(n))).toThrow()
  })

  it('handles the first and last frames without adding silence or NaNs', () => {
    const clip = new Int16Array(400).fill(417)
    const { data, length } = senseFeatures(clip, means, scale)
    expect(length).toBe(1)
    expect(data.length).toBe(560)
    expect(data.every((x) => x === Math.fround(Math.log(2 ** -23)))).toBe(true)
    expect(() => senseFeatures(clip.subarray(1), means, scale)).toThrow()
    expect(() => senseFeatures(new Int16Array(132000), means, scale)).toThrow()
  })
  it('matches a pinned Kaldi front end on deterministic broadband PCM across both edges', () => {
    // kaldi-native-fbank 1.24.0, dither=0, Hamming window, snip_edges,
    // 16 kHz, 80 mel bins from 20 Hz to Nyquist, 7 frames every 6 hops.
    // Absolute tolerance allows float32 FFT rounding, not a shifted bin.
    let seed = 1
    const samples = Int16Array.from({ length: 2640 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return (seed >>> 16) - 32768
    })
    const { data, length } = senseFeatures(samples, means, scale)
    expect(length).toBe(3)
    const reference = [
      [0, 17.484747],
      [7, 18.262617],
      [26, 21.984533],
      [79, 28.500525],
      [82, 17.579414],
      [239, 28.500525],
      [320, 17.207747],
      [391, 27.153555],
      [559, 28.148048],
      [560, 18.131039],
      [617, 25.956419],
      [800, 15.551678],
      [920, 23.966705],
      [1047, 20.135811],
      [1119, 28.732862],
      [1120, 17.958054],
      [1360, 17.941946],
      [1500, 27.606865],
      [1600, 16.134912],
      [1679, 27.80455],
    ] as const
    for (const [index, value] of reference)
      expect(Math.abs(data[index]! - value), String(index)).toBeLessThan(0.0003)
  })
  it('preserves the dominant mel band and applies normalization for each position', () => {
    const clip = Int16Array.from({ length: 16000 }, (_, i) => Math.round(12000 * Math.sin((2 * Math.PI * i) / 16)))
    const { data, length } = senseFeatures(clip, means, scale)
    expect(length).toBe(17)
    const peak = data.indexOf(Math.max(...data.subarray(0, 80)))
    expect(peak).toBeCloseTo(27, 0)
    const offsets = Float32Array.from(means, (_, i) => i / 560)
    const more = senseFeatures(clip, offsets, new Float32Array(560).fill(2))
    expect(more.data.every((val, i) => val === Math.fround((data[i]! + offsets[i % 560]!) * 2))).toBe(true)
  })
})

describe('Siren isolated reader', () => {
  const folders: string[] = []
  const readers: SirenReader[] = []
  function create(source: string, files = true) {
    const dir = mkdtempSync(join(tmpdir(), 'siren-reader-'))
    folders.push(dir)
    const entry = join(dir, 'reader.cjs')
    writeFileSync(entry, source)
    if (files) for (const file of ['model.int8.onnx', 'tokens.txt']) writeFileSync(join(dir, file), 'placeholder')
    const reader = new SirenReader(entry, process.execPath, dir)
    readers.push(reader)
    reader.prepare()
    return reader
  }
  afterEach(() => {
    for (const item of readers.splice(0)) item.dispose()
    for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true })
  })
  it('never requires a decoder at startup and declines incomplete, oversized or stale audio', async () => {
    const absent = create('process.exit(1)', false)
    expect(await absent.decode(Buffer.alloc(8000), live)).toBeUndefined()
    const reader = create(`
      process.on('message', ({id,samples})=>{
        const pcm=Buffer.from(samples,'base64')
        process.send({id:id-1,words:'stale'})
        process.send({id,words:[pcm.length,pcm[0],pcm.at(-1)].join(',')})
      })
      process.send('ready')
    `)
    reader.prepare()
    await vi.waitFor(() => expect(reader.ready).toBe(true))
    expect(reader.model).toBe('sensevoice')
    for (const n of [0, 6300, 8301, maxChoiceBytes + 2])
      expect(await reader.decode(Buffer.alloc(n), live)).toBeUndefined()
    expect(await reader.decode(Buffer.alloc(8000), AbortSignal.abort())).toBeUndefined()
    const block = Buffer.alloc(10000, 32)
    const audio = block.subarray(23, 8023)
    audio[0] = 7
    audio[7999] = 80
    expect(await reader.decode(audio, live)).toBe('8000,7,80')
    reader.dispose()
    expect(reader.ready).toBe(false)
    expect(reader.model).toBeUndefined()
  })
  it('checks all transducer pieces before forking and accepts a standalone verified reader', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'siren-standalone-'))
    folders.push(dir)
    const entry = join(dir, 'entry.cjs')
    writeFileSync(entry, `
      process.on('message', ({id})=>process.send({id,words:'test'}))
      if (require('node:fs').realpathSync(process.argv[3]) === __dirname) process.send('ready-x-asr')
    `)
    const reader = new SirenReader(entry, process.execPath, join(dir, 'absent'), dir)
    readers.push(reader)
    const files = Object.keys(zipformer.files)
    for (const name of files.slice(0,-1)) writeFileSync(join(dir,name),'test')
    reader.prepare()
    expect(reader.loadingModel).toBe(false)
    expect(reader.ready).toBe(false)
    writeFileSync(join(dir, files.at(-1)!), 'test')
    const fresh = new SirenReader(entry, process.execPath, join(dir, 'absent'), dir)
    readers.push(fresh)
    fresh.prepare()
    await vi.waitFor(() => expect(fresh.ready).toBe(true))
    expect(fresh.model).toBe('x-asr')
    expect(await fresh.decode(Buffer.alloc(8000),live)).toBe('test')
    fresh.dispose()
    expect(fresh.model).toBeUndefined()
  })
  it.each([false,true])('discards a late answer without reloading a responsive worker (cancelled %s)', async cancelled => {
    const reader = create("process.on('message',()=>{});process.send('ready')")
    await vi.waitFor(() => expect(reader.ready).toBe(true))
    const child = Reflect.get(reader, 'child')
    const stop = new AbortController()
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout','performance']})
    try {
      let settled = false
      const reply = reader.decode(Buffer.alloc(8000), stop.signal).then(words => {
        settled = true
        return words
      })
      if (cancelled) stop.abort()
      await vi.advanceTimersByTimeAsync(259)
      expect(settled).toBe(cancelled)
      await vi.advanceTimersByTimeAsync(1)
      expect(settled).toBe(true)
      expect(await reply).toBeUndefined()
      expect(reader.ready).toBe(false)
      reader.prepare()
      expect(Reflect.get(reader, 'child')).toBe(child)
      expect(await reader.decode(Buffer.alloc(8000), live)).toBeUndefined()
      await vi.advanceTimersByTimeAsync(128)
      child.emit('message', { id: 1, words: '过期的旧指令' })
      expect(reader.ready).toBe(true)
      const fresh = reader.decode(Buffer.alloc(8800), live)
      child.emit('message', { id: 1, words: '重复的旧指令' })
      child.emit('message', { id: 2, words: '下一句' })
      expect(await fresh).toBe('下一句')
      await vi.advanceTimersByTimeAsync(2000)
      expect(Reflect.get(reader,'child')).toBe(child)
      expect(reader.ready).toBe(true)
    } finally { vi.useRealTimers() }
  })
  it('retires a hung child after abort without letting more audio queue up', async () => {
    const reader = create("process.on('message',()=>{});process.send('ready')")
    await vi.waitFor(() => expect(reader.ready).toBe(true))
    const cancel = new AbortController()
    const pending = reader.decode(Buffer.alloc(8000), cancel.signal)
    cancel.abort()
    expect(await pending).toBeUndefined()
    expect(await reader.decode(Buffer.alloc(8000), live)).toBeUndefined()
    expect(reader.ready).toBe(false)
    await vi.waitFor(() => expect(!!Reflect.get(reader, 'child')).toBe(false))
  })
  it('refuses late IPC even when the main thread runs the message before its timer', async () => {
    const reader = create("process.on('message',()=>{});process.send('ready')")
    await vi.waitFor(() => expect(reader.ready).toBe(true))
    const child = Reflect.get(reader, 'child')
    const clock = vi.spyOn(performance,'now')
    try {
      clock.mockReturnValue(3000)
      const reply = reader.decode(Buffer.alloc(8000), live)
      clock.mockReturnValue(3261)
      child.emit('message', { id: 1, words: '迟到的回执' })
      expect(await reply).toBeUndefined()
      expect(reader.ready).toBe(true)
    } finally { clock.mockRestore() }
  })
  it('forgets a preparation request if listening stops before a slow decoder replies', async () => {
    const reader = create("process.on('message',()=>{});process.send('ready')")
    await vi.waitFor(() => expect(reader.ready).toBe(true))
    const child = Reflect.get(reader, 'child')
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout','performance']})
    try {
      const reply = reader.decode(Buffer.alloc(8000), live)
      await vi.advanceTimersByTimeAsync(270)
      expect(await reply).toBeUndefined()
      reader.prepare()
      reader.dispose()
      child.emit('message', { id: 1, words: '迟到的回执' })
      await vi.advanceTimersByTimeAsync(900)
      expect(Reflect.get(reader,'child')).toBeUndefined()
      expect(reader.ready).toBe(false)
    } finally { vi.useRealTimers() }
  })
  it.each(['process.exit(2)', 'return', 'process.disconnect()'])(
    'starts a fresh reader on demand without retrying the failed recording (%s)',
    async fault => {
      const reader = create("process.on('message',()=>{" + fault + "});process.send('ready')")
      await vi.waitFor(() => expect(reader.ready).toBe(true))
      const old = Reflect.get(reader, 'child')
      const pending = reader.decode(Buffer.alloc(8000, 3), live)
      writeFileSync(join(folders[0]!, 'reader.cjs'),
        "let calls=0;process.on('message',({id,samples})=>process.send({id,words:String(++calls)+'/'+Buffer.from(samples,'base64')[0]}));process.send('ready')")
      expect(await pending).toBeUndefined()
      expect(reader.loadingModel).toBe(false)
      expect(await reader.decode(Buffer.alloc(8000, 4), live)).toBeUndefined()
      reader.prepare()
      await vi.waitFor(() => expect(reader.ready).toBe(true))
      expect(Reflect.get(reader, 'child')).not.toBe(old)
      const next = reader.decode(Buffer.alloc(8000, 5), live)
      old.emit('message', { id: 2, words: 'late' })
      old.emit('error', new Error('delayed error'))
      expect(await next).toBe('1/5')
      reader.dispose()
      reader.prepare()
      expect(Reflect.get(reader, 'child')).toBeUndefined()
    },
  )
  it('backs off when consecutive workers fail and never restarts on an idle timer', async () => {
    const reader = create("process.on('message',()=>process.exit(1));process.send('ready')")
    for (let attempt = 0; attempt < 2; attempt++) {
      reader.prepare()
      await vi.waitFor(() => expect(reader.ready).toBe(true))
      expect(await reader.decode(Buffer.alloc(8000), live)).toBeUndefined()
    }
    reader.prepare()
    expect(Reflect.get(reader, 'child')).toBeUndefined()
    await new Promise(resolve => setTimeout(resolve, 1100))
    expect(Reflect.get(reader, 'child')).toBeUndefined()
    reader.prepare()
    await vi.waitFor(() => expect(reader.ready).toBe(true))
  })
  it.each(['process.exit(1)', 'process.send({id,words:"late"})'])(
    'drops a dying or stopped decoder without failing the capture (%s)',
    async (response) => {
      const reader = create("process.on('message',({id})=>{" + response + "});process.send('ready')")
      await vi.waitFor(() => expect(reader.ready).toBe(true))
      const job = reader.decode(Buffer.alloc(8000), live)
      if (response.includes('send')) reader.dispose()
      expect(await job).toBeUndefined()
      expect(reader.ready).toBe(false)
    },
  )
})

describe('Siren early choice boundary', () => {
  it('resolves selector-first requests only to one option on its own visible selector', () => {
    for (const [words,name] of [
      ['快！在标签里点开文件资料。','library.files'],
      ['赶紧把标签切到经验记忆！','library.memory'],
      ['请将选项卡换成文件资料','library.files'],
      ['帮我把分类里那个MCP点开吧，就这一个。','category.mcp'],
      ['把插件中心分类里选中技能。','category.skills'],
      ['在分类里面选一下应用','category.apps'],
      ['把标签改成经验记忆','library.memory'],
      ['请在页签里选一下已暂停','status.paused'],
      ['把知识库的标签换到文件资料','library.files'],
      ['嘿助手，赶紧把标签换成经验记忆吧！','library.memory'],
      ['来，把标签换成经验记忆吧。','library.memory'],
      ['快把标签里叫文件资料的那个点选中','library.files'],
      ['把知识库里的标签调到文件资料','library.files'],
      ['把分类里面名叫应用的那个点一下','category.apps'],
    ] as const) {
      expect(fixedChoice(words),words).toBe(true)
      expect(controlIntent(words),words).toMatchObject({names:[name],area:'center'})
    }
    for (const words of [
      '分类里面选文件资料','在标签里选已暂停，然后已完成','把插件中心的标签换到文件资料',
      '把知识库分类改成技能','请问在标签里怎么点开经验记忆','把搜索词改成文件资料',
      '在标签里点开文件资料，别动','把标签换成经验记忆吗','听他说在标签里点开已完成',
      '在分类里点击应用里的第二个','给项目标签改名成经验记忆','把标签改成“文件资料”',
      '把标签改成已暂停，然后把所有任务停掉','快在标签里点开文件','把分类里那个MCP开关打开',
      '选项卡改为应用还是技能','在标签里点开文件资料？','把右侧页签换成技能','给我在分类里选全部类型',
    ]) expect(fixedChoice(words),words).toBe(false)
    const targets = [{name:'library.files',area:'center'}] as const
    expect(controlIntent('帮我把标签改成文件资料行不行？')).toMatchObject({names:['library.files'],area:'center'})
    for (const bad of ['这个标签行不行？','把标签改成文件资料行不行？','帮我把右侧标签改成文件资料行不行？',
      '把分类里叫已完成的那个点选中','看看标签里叫经验记忆的那个行不行？','帮我把标签改成文件资料然后搜索好不好？',
      '帮我把知识库的标签改成应用行不行','来，把标签里叫文件资料的那个点开再删掉']) expect(controlIntent(bad),bad).toBeUndefined()
    const part='快在标签里点开文件'
    expect(streamChoicePrefix(part,'knowledge',targets)).toBe(true)
    expect(streamChoicePrefix(part,'integrations',targets)).toBe(false)
    expect(streamChoicePrefix(part,'knowledge',[...targets,...targets])).toBe(false)
    expect(streamChoicePrefix('别'+part,'knowledge',targets)).toBe(false)
  })

  it('uses a complete spoken request for a single public destination or reversible pane', () => {
    for (const [phrase, target] of [
      ['先帮我把图像工厂打开', 'image-factory'],
      ['我想去插件中心。', 'plugin'],
      ['请带我到定时任务', 'scheduled'],
      ['麻烦帮我回到工作首页', 'home'],
      ['劳驾，转到电子表格', 'spreadsheet'],
      ['给我显示一下左侧边栏', { kind: 'panel', panel: 'left', open: true }],
      ['请把右边栏隐藏一下', { kind: 'panel', panel: 'right', open: false }],
      ['帮忙切去知识库', 'knowledge'],
      ['切回表格', 'spreadsheet'],
      ['跳到插件中心', 'plugin'],
      ['顺手调出图像工厂', 'image-factory'],
      ['点开研究看板那一页', 'research'],
      ['接下来把右边栏收起来', {kind:'panel',panel:'right',open:false}],
      ['嘿，快把我带到聊天里去！','messaging'],
      ['请把我带去知识库看看','knowledge'],
      ['咱现在直接去演示文稿吧。','presentation'],
      ['来吧，带我去知识库','knowledge'],
      ['来帮我切换到电子表格','spreadsheet'],
      ['来，直接去研究看板','research'],
      ['帮我赶紧去插件中心，现在就进。','plugin'],
      ['你赶紧把当前页面切到知识库吧。','knowledge'],
      ['你马上把左边栏折叠起来。',{kind:'panel',panel:'left',open:false}],
      ['你立刻带我到聊天页面。','messaging'],
      ['你现在就帮我跳到演示文稿呀。','presentation'],
      ['赶快给我打开图像工厂吧！','image-factory'],
      ['快去把研究看板调出来，现在就过去。','research'],
      ['去把定时任务打开吧，现在就去！','scheduled'],
      ['我想去笔记那边，现在带我过去。','note'],
      ['把我切到笔记页面','note'],
      ['你帮我把研究看板那一页打开','research'],
      ['麻烦，把页面切换到定时任务那里去','scheduled'],
      ['离开现在这个页面，直接去工作首页。','home'],
      ['从当前页切换到电子表格','spreadsheet'],
      ['先离开当前界面，然后转到研究看板那一页','research'],
      ['我要看到演示文稿，直接打开它。','presentation'],
      ['带我去图像工厂，我现在要看那个页面。','image-factory'],
      ['请将工作首页调出来，我想看一下这一页','home'],
      ['切换到知识库我现在想看看那一页','knowledge'],
      ['我想看插件中心那个页面，帮我打开一下','plugin'],
      ['我想看看笔记，现在就切过去','note'],
      ['我要看到知识库页面，立刻执行跳转操作。','knowledge'],
      ['我想看电子表格，马上跳转过去','spreadsheet'],
    ] as const) expect(fixedNavigation(phrase)?.target, phrase).toEqual(target)
  })

  it('matches an explicit page request with a time cue or a fully named current view',()=>{
    for (const [text,target] of [
      ['嘿，快把当前页面换成定时任务吧。','scheduled'],
      ['麻烦把当前界面改成插件中心','plugin'],
      ['麻烦把图像工厂的页面打开','image-factory'],
      ['请帮我把当前页面转到工作首页','home'],
      ['将当前界面换到定时任务的页面','scheduled'],
      ['把知识库的界面调出来','knowledge'],
      ['进插件中心的页面','plugin'],
      ['去下研究看板那个页面','research'],
      ['嘿，赶紧去定时任务里头看看','scheduled'],
      ['给我打开那个工作首页。','home'],
      ['过去看看知识库','knowledge'],
      ['帮我过去看看定时任务呗。','scheduled'],
      ['好，切到聊天','messaging'],
      ['好的帮我去研究看板','research'],
      ['嘿，快去把研究看板打开，现在就做！','research'],
      ['麻烦把插件中心调出来吧，马上做','plugin'],
    ] as const){
      for(const phrase of [text,text.replace(/[，。！]/gu,'')]){
        expect(fixedNavigation(phrase)?.target,phrase).toBe(target)
        for(const extra of ['之前','先别动','，再搜索文件','，我念给你听','，不对','一下删除','吗','？'])
          expect(fixedNavigation(phrase+extra),phrase+extra).toBeUndefined()
        for(const prefix of ['刚才说','不要','我在想是不是','假如','你还记得','搜索'])
          expect(fixedNavigation(prefix+phrase),prefix+phrase).toBeUndefined()
      }
    }
    for(const text of ['把当前页换成表格','把当前页面改成笔记','把当前界面换成演示文稿','那个工作首页',
      '把当前页面转到笔记','把当前页换到新建表格','调出笔记的页面','去报告的页面',
      '在工作首页的页面打开设置','把研究看板的页面标题打开','去下知识库那个页面查资料',
      '想过把当前界面转到插件中心','切到图像工厂的界面能干什么','去知识库里头看看有没有文档',
      '打开那个笔记','过去看看表格','帮我过去看看工作首页的内容','把页面改成知识库','打开笔记现在就做',
      '去把插件中心打开，现在就做个插件','打开那个工作首页的项目','我过去看看研究看板','好不好切到知识库'])
      expect(fixedNavigation(text),text).toBeUndefined()
  })

  it('keeps the named side and intent in addressed sidebar requests, excluding reports and second actions',()=>{
    for(const [edge,panel] of [['左','left'],['右','right']] as const){
      for(const [phrase,open]of [
        ['嘿，快把'+edge+'边的边栏给我展开一下！',true],
        ['嘿，赶紧把'+edge+'边那个边栏收起来呗。',false],
        ['请把'+edge+'侧的这个侧边栏给展开一下吧',true],
        ['麻烦把'+edge+'边边栏给展开一下',true],
        ['帮我打开'+edge+'侧的侧边栏吧',true],
        ['麻烦把'+edge+'边的侧栏先折叠起来',false],
        ['赶紧把'+edge+'侧边栏收了，我现在要赶工。',false],
        ['快点将'+edge+'侧栏收起来我得接着干活',false],
        ['给我把'+edge+'边栏收了吧，我要赶时间',false],
      ] as const){
        expect(fixedNavigation(phrase)?.target,phrase).toEqual({kind:'panel',panel,open})
        for (const text of [phrase+'吧？','他说'+phrase,phrase+'先别动',phrase+'然后去插件中心','别'+phrase])
          expect(fixedNavigation(text),text).toBeUndefined()
      }
      for(const text of ['我把'+edge+'侧栏收了，我要赶工',edge+'边栏收了，我得接着干活',
        '你快把'+edge+'侧栏收了没有','赶紧把'+edge+'侧栏收了，我现在要搜索',
        '赶紧把'+edge+'侧栏收了，我现在要赶工你别动','赶紧把'+edge+'侧栏收了我现在要赶工吗',
        '请把'+edge+'边的边栏里的消息给我展开','我刚把'+edge+'边的边栏展开了','请把'+edge+'侧的边栏和底部面板展开'])
        expect(fixedNavigation(text),text).toBeUndefined()
    }
  })

  it('cannot turn a bare name, title, creation, browser, condition or an extra step into an early destination', () => {
    for (const text of [
      '表格',
      '打开笔记然后',
      '打开笔记再新建空白笔记',
      '打开笔记本',
      '搜索打开笔记',
      '打开名为笔记的项目',
      '如果打开笔记',
      '从定时任务看看知识库','从定时任务过去看看知识库',
      '你赶紧去笔记，会发给谁','你赶快把图像工厂打开吗？','现在他带我去知识库',
      '她说你立刻带我到聊天','你现在就帮我跳到演示文稿再撤回','你别马上切到知识库',
      '你说你赶紧打开首页','你打开聊天','去把定时任务打开吧，现在就去知识库',
      '快去把定时任务打开吧，等一下','去笔记那边，现在带我过去修改','去表格，现在就去保存',
      '我想去表格那边，现在带我过去吗？','你直接开购物页面','去笔记那边，现在不要带我过去',
      '别打开知识库',
      '打开图像工厂算了',
      '打开浏览器',
      '打开微信',
      '打开系统设置',
      '打开Safari',
      '点击编号一',
      '收起右侧栏，打开设置',
      '打开定时任务，已暂停',
      '打开知识库？',
      '打开表格并发送',
      '打开聊天输入文字',
      '打开管理我的应用',
      '打开表格里的第一个项目',
      '新建表格',
      '打开表格然后删除',
      '打开项目标题为笔记',
      '现在去笔记，',
      '请带我到定时任务然后',
      '我想去知识库里搜索合同',
      '请把右边栏隐藏一下好不好',
      '麻烦你先别切到研究看板',
      '我想去文件页签',
      '点击左侧栏笔记',
      '给我展开左边栏再收起右边栏',
      '刚才说快点切换到研究看板',
      '帮我去知识库看看吧，算了',
      '我想去定时任务那页看一下结果',
      '麻烦先去插件中心看看最近的插件',
      '赶紧把当前界面切换到表格再全部选中',
      '我想去表格看一下行吗',
      '帮我把当前页换成表格',
      '把左侧栏收起来也不要打开',
      '右侧边栏赶紧收起来了吗',
      '马上去笔记看看吧然后搜索电子表格',
      '我想看看“知识库”',
      '去定时任务那一页看一下吧，要不还是去主页',
      '嘿我想要看定时任务那页就是列表里那个',
      '现在就把当前页面切换到',
      '把我带到聊天里去告诉他','你能把我带到聊天里去吗','把我带到会议室去',
      '他把我带到知识库里去','嘿，快把文件带到聊天里去','把我带到知识库里去搜一下账单',
      '切到表格，马上进去输入三','去插件中心现在就','咱现在把我切到笔记吧等等',
      '把我带到新建表格那页去','去聊天里去把消息发给她','把页面切到笔记还是表格',
      '打开表格去','我想去笔记去','进入插件中心再','我刚才说把我带到聊天那里',
      '离开现在这个页面','关闭当前页面去笔记','退出账号去笔记','离开当前页面直接去笔记删掉它',
      '他说离开当前页，直接去首页','不要离开当前页面，直接去表格','当前界面怎么去表格',
      '我要看到演示文稿','我要看到演示文稿里的第一页，直接打开它','想看笔记吗，打开它',
      '我现在想看那个页面','去知识库，我想看首页','去知识库，我想看那个页面的文件',
      '去图像工厂我不想看那个页面','他说去图像工厂，我要看这个页面','去图像工厂我要看那个页面吗？',
      '去电子表格我要看这一页然后改名字','去图像工厂，我要看下一页','把笔记打开，我要看上一页',
      '他刚说来吧带我去演示文稿','来回到表格','来吧，去知识库然后搜文件','来打开新文档','来吧，带我去笔记吗',
      '我想看插件中心那个按钮，给我打开一下','我要看到笔记直接打开它再输入内容',
      '我要看到知识库，直接打开它吗','我要看到工作首页，直接打开笔记','我想看表格，能不能打开它',
      '我要看知识库，执行任务','我想看聊天页面，跳转到链接','我想看笔记，帮我执行跳转操作再删除',
      '我想看聊天页面，先不要跳转','我想看插件中心，能执行跳转操作吗',
    ])
      expect(fixedNavigation(text), text).toBeUndefined()
  })

  it('matches one or two literal public task fields and never a report, edit or ambiguous operand', () => {
    for (const s of ['把任务类型改成组件任务','劳驾把类型切到全部类型','先帮我把任务类型调整为全部类型',
      '类型那个下拉框换成全局任务','任务类型这个下拉菜单调整为组件任务',
      '状态选已完成，再把类型改成组件任务','把任务类型选成全局任务然后把状态调到已开启',
      '先把任务类型改成组件任务然后再把任务状态调成已完成','把任务类型改成组件任务然后任务状态改为已暂停',
      '来，任务列表里状态选全部，类型那里选全部类型吧。','来任务列表里状态选全部类型，那里选全部类型吧。',
      '在定时任务列表里，类型这里选组件任务，状态那儿选已开启','状态选全部类型选组件任务',
      '帮我先把类型改成组件任务再帮我任务状态改为全部'])
      expect(fixedTaskFilters(s),s).toBe(true)
    for (const s of ['把类型改成已完成','状态切到组件任务','打开任务列表然后把状态切到已完成',
      '那个下拉框换成全局任务','类型框换成全局任务吗','类型那个下拉框换成全局任务再删掉',
      '帮我把任务类型调到全局任务然后','类型选全局任务然后再选组件任务','状态改成已暂停再告诉我名字',
      '把任务类型改成组件任务再搜索晨报','把状态改为已开启，算了','状态全部暂停','叫他把任务类型改为组件任务',
      '把类型改成全部类型再把类型改成全局任务','类型选组件任务？','把类型改成全部类型，','把任务类型改成组建任务',
      '请你任务状态改为已暂停，然后把任务类型选成组建任务。','请你任务状态改为已暂停然后把任务类型选乘组件任务',
      '任务类型设成组件任务状态塞出来已开启',
      '状态选全部类型','状态那里选全部，类型全局任务','任务列表里状态选全部类型那里选','状态这里选全部类型那里选全部类型别改',
      '状态这里选全部类型那里选全部类型，然后','状态那里选已开启，类型选全局任务吧？','状态改成全部，类型那里选全局任务吗',
      '先把类型改成组件任务再保留已完成','状态改成已开启然后把类型改成全局任务再删掉',
      '把类型改成全局任务然后把任务状态改为已完成吗','把类型改成组件任务再把任务状态改为以暂停'])
      expect(fixedTaskFilters(s),s).toBe(false)
  })

  it('permits a fixed control but never a query, readback, instruction, variable target or incomplete phrase', () => {
    for (const text of [
      '点击已完成标签',
      '打开知识库，然后点击经验记忆选项卡',
      '进入计划任务再点已暂停按钮',
      '劳驾进入知识库，接着点一下经验记忆这个页签',
      '请帮我切到插件中心，然后选技能这一类',
      '麻烦回到插件中心然后选中MCP按钮',
      '点开知识库那一页然后点一下经验记忆',
      '帮我打开知识库然后切到经验记忆',
      '去定时任务后选已完成这个标签',
      '麻烦帮我把计划任务打开，再帮我只看已开启的任务',
      '先调出知识库接着切到文件资料那一栏',
      '请把插件中心打开然后点一下应用这个标签',
      '麻烦帮我进一下插件中心再给我点技能分类',
      '我想去定时任务，然后把状态切成已完成',
      '打开插件中心切到技能分类',
      '打开定时任务，只看已暂停的任务',
      '顺手切到已开启这个标签',
      '帮忙切换到经验记忆那一栏',
    ])
      expect(fixedChoice(text), text).toBe(true)
    for (const text of [
      '打开插件中心',
      '关闭插件中心',
      '点击已暂',
      '点击已完成标签然后',
      '点击已完成标签？',
      '点击已完成按钮，算了',
      '打开定时任务，点击已完成标签，搜城堡',
      '点击已暂停按钮搜晨报',
      '点第一个',
      '点一下它',
      '点击当前项目',
      '打开插件中心，点应用，然后告诉我名字',
      '打开知识库，别点击经验记忆选项卡',
      '打开定时任务然后把搜索框清空',
      '点击发送按钮',
      '去设置点按钮',
      '打开聊天点击已完成按钮',
      '打开定时任务，点击已完成标签，再删除',
      '不必点已完成',
      '如果打开定时任务再点已暂停按钮',
      '点鼠标指着的那个',
      '“点击已完成标签”',
      '点击左侧已完成标签',
      '点击已完成按钮并切换到知识库',
      '打开定时任务只看已暂停的任务然后提交',
      '把标题改成点击已完成标签',
      '切到全部会话',
      '切到已暂停这一栏再清空搜索词',
      '切回表格再选一下全部按钮',
      '先调出知识库接着切到已完成那一栏','先调出知识库再点技能分类',
      '请把插件中心打开然后点一下技能这个标签再搜索',
      '麻烦帮我把计划任务打开，再帮我只看已开启的任务有多少条',
      '我想去定时任务，然后把状态切成已完成，先等等',
      '先调出知识库然后输入点一下文件资料','有人说请把插件中心打开然后选一下应用',
      '先调出知识库接着切到文件资料那一栏，算了不用了',
      '回到定时任务然后选中应用按钮','点开知识库那一页然后点一下技能','去知识库后选经验记忆分类',
      '打开插件中心然后选插件中心','插件中心，然后选应用','我说劳驾进入知识库接着点一下经验记忆这个页签',
      '请帮我切到插件中心然后选技能这一类再搜索文件','去定时任务后选已完成这个标签，还是算了',
    ])
      expect(fixedChoice(text), text).toBe(false)
  })
  it('allows MCP casing and partial honorifics without normalizing the final speech or accepting a different label',async()=>{
    const phrase='麻烦你选择MCP这个标签'
    for(const [part,final,expected] of [
      ['麻烦您选择 m c p', '麻烦你选择 mcp 这个标签',true],
      ['麻烦你选择MCP MC', phrase,true],
      ['麻烦你选择MCP MCT',phrase,false],
      ['麻烦你选择MCP MC 算了',phrase,false],
      ['麻烦你选择MCP MC', '麻烦你选择MCP MC这个标签',false],
      ['麻烦你选择MCP','麻烦您选择MCP这个标签',false],
      ['麻烦您选择MCP算了',phrase,false],
      ['麻烦您选择技能',phrase,false],
    ] as const) {
      const turn = new ChoiceAudio()
      const reader = {ready:true,decode:vi.fn(async()=>final),prepare:vi.fn(),dispose:vi.fn()}
      turn.observe('local',part)
      turn.observe('local',phrase)
      turn.observe('remote','麻烦你选择 m')
      turn.observe('remote','麻烦你选择 MC p')
      turn.push(Buffer.alloc(8200),8200)
      expect(await turn.confirm(reader,phrase,phrase,live),part).toBe(expected)
    }
  })

  it('requires a literal action, scope and role to corroborate a single differently spelled tab',()=>{
    const text='帮我选择文件资料标签页'
    const sound='帮我选择文键，资料标签页。'
    expect(pairedControl(text,sound)).toBe(text)
    expect(pairedControl(sound,text)).toBe(text)
    for (const wrong of ['帮我选择闻见，资料标签页','帮我选择经验记忆标签页', '帮我选择文档资料标签页',
      sound.replace('选择','选中'),sound.replace('标签页','按钮'), '先别'+sound, sound+'不对',
      sound.replace('文键','左边的文键'),sound.replace('文键','不要文键'),sound+'再搜清单',sound+'？',
    ]) {
      expect(pairedControl(text,wrong),wrong).toBeUndefined()
      expect(pairedControl(wrong,text),wrong).toBeUndefined()
    }
    expect(pairedControl('然后切到经验记忆按钮','然后切到惊艳记忆按钮')).toBeUndefined()
  })

  it('keeps the entire option literal while corroborating a single nonessential sound',()=>{
    const words='帮我换到经验记忆那个标签'
    const accept=listedSpelling(words,'knowledge')!
    expect(accept('帮我换道经验记忆那个标签。')).toBe(true)
    expect(accept('帮我换到经验记忆那个标千。')).toBe(true)
    for(const text of ['帮我换道经验技艺那个标签','帮我换到经验技艺那个标签','帮我唤道经验记忆那个标签',
      '帮我换道经验记忆那个标千','帮我换到经验记忆哪个标签','帮我换道经验记忆那个标签？',
      '帮我换道经验记忆那个标签算了','不要换道经验记忆那个标签','帮我换到经验记忆那个标签再看',
      '帮我换道文件资料那个标签','帮我换道经验记忆那个按钮','帮我换道经验记忆那个标签页',
      '帮我换到经验记忆那个标','这里换到经验记忆那个标签','帮我换成经验记忆那个标签']){
      expect(accept(text),text).toBe(false)
    }
    for (const local of ['帮我换道经验记忆那个标签','帮我切到经验记忆','请换到经验记忆那个标签吗',
      '不要换到经验记忆那个标签','同事说'+words,'搜索'+words,'标题改成'+words,'念一下'+words]){
      expect(listedSpelling(local,'knowledge'),local).toBeUndefined()
    }
    for(const scope of ['scheduled','integrations','note','spreadsheet',undefined])
      expect(listedSpelling(words,scope)).toBeUndefined()
    expect(listedSpelling('切回已暂停那个标签','scheduled')?.('撤回已暂停那个标签')).toBe(false)
  })

  it('keeps two local readings until the last hosted tab syllable without supplying that syllable',async()=>{
    const text='切到经验记忆这个选项卡',peer='切到经验技艺这个选项'
    const suffixes=['卡','卡，算了','吗','开','卡然后搜索','项卡','abort','卡？']
    const accept=librarySpelling(text)!
    for(const suffix of suffixes){
      const turn=new ChoiceAudio(),end=new AbortController()
      turn.push(Buffer.alloc(9000),9000)
      turn.observe('local',text)
      turn.observe('remote',peer)
      const reader={ready:true,decode:vi.fn(async()=>text),prepare:vi.fn(),dispose:vi.fn()}
      let settled=false
      const pending=turn.confirm(reader,text,text,end.signal,accept).finally(()=>{settled=true})
      await new Promise(r=>setImmediate(r))
      expect(settled,suffix).toBe(false)
      if(suffix==='abort')end.abort()
      else turn.observe('remote',peer+suffix)
      await new Promise(r=>setImmediate(r))
      expect(settled,suffix).toBe(true)
      end.abort()
      expect(await pending,suffix).toBe(suffix==='卡')
      expect(reader.decode).toHaveBeenCalledTimes(1)
    }
  })

  it('tolerates only an entire visible tab homophone after both complete local readings agree',async()=>{
    const request='然后切到经验记忆按钮'
    const changed='然后切到惊艳记忆按钮'
    const tab=librarySpelling(request)!
    expect(librarySpelling('请选择文件资料选项卡')?.('请选择闻见资料选项卡')).toBe(true)
    for (const other of [changed,'然后切到经验记忆','点击应用标签','不要点击经验记忆标签','搜索经验记忆按钮',
      request+'吗','他说'+request,request+'再搜索图像','先打开知识库'+request,'点击右边的经验记忆标签',
    ]) expect(librarySpelling(other),other).toBeUndefined()
    for (const [remote,local,other,grant,ok] of [
      [[changed],request,request,true,true],
      [['然后切到惊艳',changed],request,request+'。',true,true],
      [[changed],request,request,false,false],
      [[changed],request,changed,true,false],
      [[changed],changed,request,true,false],
      [['然后切到惊艳记忆'],request,request,true,false],
      [['然后切到文件资料',changed],request,request,true,false],
      [[changed+'算了'],request,request,true,false],
      [[changed.replace('切到','别点')],request,request,true,false],
      [[changed.replace('按钮','标签')],request,request,true,false],
      [[changed.replace('记忆','记录')],request,request,true,false],
      [[changed.replace('记忆','技艺')],request,request,true,false],
    ] as const) {
      const turn=new ChoiceAudio()
      turn.push(Buffer.alloc(8000),8000)
      turn.observe('local',local)
      for (const part of remote) turn.observe('remote',part)
      const reader={ready:true,decode:vi.fn(async()=>other),prepare:vi.fn(),dispose:vi.fn()}
      expect(await turn.confirm(reader,request,request,live,grant?tab:undefined),remote.join('/')).toBe(ok)
    }
  })

  it('keeps local corrections, overlong speech and incomplete new turns off the decoder', async () => {
    const text = '点击已完成标签'
    const reader = { ready: true, decode: vi.fn(async () => text), prepare: vi.fn(), dispose: vi.fn() }
    for (const kind of ['withdrawn', 'oversized', 'repaired', 'truncated', 'empty', 'aborted']) {
      const turn = new ChoiceAudio()
      if (kind === 'withdrawn') turn.observe('local', '点击已暂停')
      if (kind !== 'empty') turn.observe('local', kind === 'truncated' ? text + '然后' : text)
      turn.observe('remote', text)
      turn.push(Buffer.alloc(9000), kind === 'oversized' ? maxChoiceBytes + 2 : 9000)
      expect(
        await turn.confirm(
          reader,
          kind === 'repaired' ? '点击以完成标签' : text,
          text,
          kind === 'aborted' ? AbortSignal.abort() : live,
        ),
      ).toBe(false)
    }
    expect(reader.decode).not.toHaveBeenCalled()
  })

  it('requires a complete restored selector after an overlap in 一下 before racing the cloud',async()=>{
    for (const [part,final,alias,hosted,ok] of [
      [['点一下','点一','点一下一','点一下文','点一下文件文件资料','点一下文件资料'],'点一下文件资料','','点一下',true],
      [['再选一','再选一下一','再选一下已暂停'],'再选一下已暂停标签','','再选一下',true],
      [['点一下','点一','点一下经验记忆'],'点一下经验记忆','','点一',true],
      [['点一下','点一','点一下一','点一下经'],'点一下经验记忆','','点一下',false],
      [['点一下','点一','点一下一','点一下第一项'],'点一下第一项','','点一下',false],
      [['点一下','点一','点一下一','点一下文件资料'],'点一下文件资料','点一下经验记忆','点一下',false],
      [['点一下','点一','点一下别','点一下文件资料'],'点一下文件资料','','点一下',false],
      [['点一下','点一','点一下文件资料','点一下经验记忆'],'点一下经验记忆','','点一下',false],
      [['点一下','点一下一','点一下文件资料'],'点一下文件资料','','点一下一',false],
      [['搜索一下','搜索一','搜索一下技能'],'搜索一下技能','','搜索一下',false],
      [['点一下一','点一下文件资料','点一下文件'],'点一下文件资料','','点一下',false],
      [['给我折叠一下','给我折叠一','给我折叠一下右侧','给我折叠一下右侧边栏'],'给我折叠一下右侧边栏','','给我',true],
      [['给我折叠一下','给我折叠一','给我折叠一下右侧'],'给我折叠一下右侧边栏','','给我',false],
      [['显示一下','显示一','显示一下插件'],'显示一下插件','','显示',false],
      [['请你切换','请你切换到切换','请你切换到','请你切换到知识库'],'请你切换到知识库','','请你切换',true],
      [['切换到','切换到切','切换到','切换到笔记'],'切换到笔记','','切换',true],
      [['切换到','切换到切','切换到笔'],'切换到笔记','','切换',false],
      [['切换到','切换到切','切换到桌面'],'切换到桌面','','切换',false],
      [['切换到','切换到切','切换到定时任务'],'切换到知识库','','切换',false],
      [['切换到','切换到切','切换到定时任务'],'切换到定时任务','切换到知识库','切换',false],
      [['替我打开','替我打开打开','替我打开一下','替我打开一下左侧栏'],'替我打开一下左侧栏','','替我打开',true],
      [['请打开','请打开打开','请打开笔记'],'请打开笔记','','请打开',true],
      [['请打开','请打开打开','请打开笔'],'请打开笔记','','请打开',false],
      [['请打开','请打开打开','请打开昨天的文件'],'请打开昨天的文件','','请打开',false],
      [['请打开','请打开打开','请打开一下左侧栏'],'请打开一下右侧栏','','请打开',false],
      [['请打开','请打开打开别','请打开笔记'],'请打开笔记','','请打开',false],
      [['请帮','请帮我帮','请帮我把','请帮我把状态换成已开启'],'请帮我把状态换成已开启','','请帮',true],
      [['请帮','请帮我帮','请帮我把','请帮我把名字换成已开启'],'请帮我把名字换成已开启','','请帮',false],
      [['再','再把','再把把','再把状态','再把状态切成','再把状态切成成已','再把状态切成已','再把状态切成已开启'],'再把状态切成已开启','','再把',true],
      [['然后把类型改成','然后把类型改成成组','然后把类型改成组件任务'],'然后把类型改成组件任务','','然后把',true],
      [['再把','再把把','再把状态切成成已'],'再把状态切成已开启','','再把',false],
      [['再把','再把把','再把状态切成成已暂','再把状态切成已开启'],'再把状态切成已开启','','再把',false],
      [['再把','再把把','再把状态切成成别','再把状态切成已开启'],'再把状态切成已开启','','再把',false],
      [['再把','再把把','再把状态切成成已','再把状态切成已开启'],'再把状态切成已开启','再把状态切成已暂停','再把',false],
      [['再把','再把把','再把状态切成成已','再把状态切成已开启'],'再把状态切成已开启','','再把把',false],
      [['再把','再把把','再把状态切成成已','再把状态切成已开启'],'再把状态切成成已开启','','再把',false],
      [['再把','再把把','再把名称切成已开启'],'再把名称切成已开启','','再把',false],
      [['再把','再把状态切成成已','再把状态切成已'],'再把状态切成已开启','','再把',false],
      [['再把','再把状态切成成已','再把状态切成全部'],'再把状态切成全部','','再把',false],
      [['选中已暂停这','选中已暂停','选中已暂停这'],'选中已暂停这一栏','','选中',true],
      [['选中已暂停这','选中已暂停'],'选中已暂停这一栏','','选中',false],
      [['选中已暂停这','选中已暂停','选中已完成这'],'选中已完成这一栏','','选中',false],
      [['选中已暂停别','选中已暂停','选中已暂停这一栏'],'选中已暂停这一栏','','选中',false],
      [['切换到知识库那一页','切换到知识库那','切换到知识库那一页点'],'切换到知识库那一页点文件资料','','切换',true],
      [['切换到知识库那一页','切换到知识库那','切换到知识库那一点'],'切换到知识库那一点','','切换',false],
      [['切换到知识库那一页','切换到知识库那'],'切换到知识库那一页','','切换',false],
      [['折叠一','折叠一下一','折叠一下左侧栏'],'折叠一下左侧栏','','折叠一下一',false],
    ] as const) {
      const reader={ready:true,decode:vi.fn(async()=>alias||final),prepare:vi.fn(),dispose:vi.fn()}
      const turn=new ChoiceAudio()
      for(const preview of part)turn.observe('local',preview)
      turn.observe('remote',hosted)
      turn.push(Buffer.alloc(9000),9000)
      expect(await turn.confirm(reader,final,final,live),part.join(' / ')).toBe(ok)
    }
  })
  it('keeps a restored request subject to both vetoes as decoding finishes',async()=>{
    const phrase = '显示一下左侧栏'
    for (const source of ['local','remote'] as const) {
      const turn = new ChoiceAudio()
      turn.observe('local',phrase)
      turn.observe('remote','显示一下')
      turn.push(Buffer.alloc(9000),9000)
      const reader = {ready:true,decode:vi.fn(async()=>phrase),prepare:vi.fn(),dispose:vi.fn()}
      const decision = turn.confirm(reader,phrase,phrase,live)
      turn.observe(source,source === 'local' ? '显示一下左侧' : '显示一下右侧栏')
      expect(await decision).toBe(false)
    }
  })
  it('holds an unfinished selector role until a preview names the same role and a literal public option',async()=>{
    for (const [prefix,final] of [
      ['把标签页','把标签改成经验记忆'],['赶紧把标签页','赶紧把标签切到文件资料'],
      ['请在标签页','请在标签里选中文件资料'],['在标签页','在标签页里点已暂停']
    ] as const){
      const short=prefix.slice(0,-2), role=prefix.slice(0,-1)
      const other=final.replace(/文件资料|经验记忆|已暂停/u,s=>s==='文件资料'?'经验记忆':'文件资料')
      for(const [steps,peer,cloud,ok] of [
        [[short,role,final],final,role,true],[[role,final],final,final,true],
        [[short,role],final,final,false],[[short,final.slice(0,-1)],final,final,false],
        [[short,final],other,final,false],[[short,other,final],final,final,false],
        [[short,role+'不要',final],final,final,false],[[role+'先别',role,final],final,final,false],
        [[short,final],final,other,false],[[short,role+'里搜报表',final],final,final,false],
      ] as const){
        const turn=new ChoiceAudio()
        const reader={ready:true,decode:vi.fn(async()=>peer),prepare:vi.fn(),dispose:vi.fn()}
        turn.push(Buffer.alloc(8200),8200)
        turn.observe('local',prefix)
        for(const part of steps)turn.observe('local',part)
        turn.observe('remote',cloud)
        expect(await turn.confirm(reader,final,final,live),steps.join('/')).toBe(ok)
      }
    }
  })
  it('reinstates the exact public name only after a full preview restores both lost syllables',async()=>{
    for (const [before,shorter,final,expected] of [
      ['然后选中经验记忆','然后选中经验','然后选中经验记忆标签页',true],
      ['麻烦选中文件资料','麻烦选中中文','麻烦选中文件资料这一栏',true],
      ['顺手帮我选中','顺手帮我选中中文','顺手帮我选中文件资料',true],
      ['嗯选中','嗯选中中文','嗯选中文件资料按钮',true],
      ['好选中','好选中中经','好选中经验记忆',true],
      ['嗯选中','嗯选中中文','嗯选中经验记忆',false],
      ['嗯选中','嗯选中中文等一下','嗯选中文件资料',false],
      ['选中','选中中文','选中经验记忆',false],
      ['选中','选中中已','选中已完成',false],
      ['选中','选中中文别动','选中文件资料',false],
      ['点一下文件资料','点一下文件','点一下文件资料',true],
      ['转到演示文稿','转到演示','转到演示文稿',true],
      ['请切到图像工厂','请切到图像','请切到图像工厂',true],
      ['选一下已暂停','选一下已暂','选一下已暂停按钮',true],
      ['选一下已暂停','选一下已暂','选一下已开启按钮',false],
      ['选一下已暂停停','选一下已暂停','选一下已暂停按钮',false],
      ['点开演示文稿先别','点开演示文稿','点开演示文稿',false],
      ['转到演示文稿','转到演','转到演示文稿',false],
      ['转到演示文稿','转到演示','转到表格',false],
      ['搜索文件资料','搜索文件','搜索文件资料',false],
    ] as const)for(const source of ['local','remote','unrestored'] as const){
      const reader={ready:true,decode:vi.fn(async()=>final),prepare:vi.fn(),dispose:vi.fn()}
      const turn=new ChoiceAudio()
      const target=source==='remote'?'remote':'local'
      turn.push(Buffer.alloc(7800),7800)
      turn.observe(target,before)
      turn.observe(target,shorter)
      if(source!=='unrestored')turn.observe(target,final)
      turn.observe(target==='remote'?'local':'remote',final)
      expect(await turn.confirm(reader,final,final,live),source+shorter).toBe(expected&&source==='local')
    }
  })
  it('preserves an observed objection across a dropped syllable until the entire replacement returns',async()=>{
    for(const [a,b] of [['文件资料','经验记忆'],['经验记忆','文件资料']] as const){
      const first='先选'+a, stem=first+'不对切到', lost=first+'对切到', full=stem+b+'那个标签'
      for (const [series,final,readerText,ok] of [
        [[stem,lost,lost+b[0],lost+b,full],full,full,true],
        [[stem,lost+b.slice(0,2),stem+b,full],full,full,true],
        [[stem,lost+b],full,full,false],[[stem,lost+b,full],full,full.replace('不',''),false],
        [[stem,lost+b,full],full.replace('不',''),full,false],[[lost+b,full],full,full,false],
        [[stem,lost+a,full],full,full,false],[[stem,lost+'别动',full],full,full,false],
        [[stem,lost+b+'先别',full],full,full,false],[[stem,lost+'插件',full],full,full,false],
        [[stem,lost,first],first,first,false],
      ] as const) {
        const reader={ready:true,decode:vi.fn(async()=>readerText),prepare:vi.fn(),dispose:vi.fn()}
        const turn=new ChoiceAudio()
        turn.push(Buffer.alloc(8100),8100)
        turn.observe('local',first)
        for(const text of series)turn.observe('local',text)
        expect(await turn.revise(reader,final,live),series.join('/')).toEqual(ok?'点击'+b+'标签':undefined)
      }
    }
  })
  it('requires a full preview after the first syllable of a public name was duplicated',async()=>{
    for(const [name,other] of [['文件资料','经验记忆'],['经验记忆','文件资料']] as const){
      const start='嗯选中', first=name.slice(0,1), last=start+name+'按钮'
      for(const [updates,ok] of [
        [[first,name.slice(0,2),name+'按钮'],true],[[first,name+'按钮'],true],
        [[first],false],[[first,name.slice(0,2)],false],
        [[first,other.slice(0,1),name+'按钮'],false],[[first+'别',name+'按钮'],false],
        [[name.slice(0,2),first,name+'按钮'],false],
      ] as const) {
        const turn=new ChoiceAudio()
        turn.push(Buffer.alloc(8200),8200)
        const reader={ready:true,decode:vi.fn(async()=>last),prepare:vi.fn(),dispose:vi.fn()}
        turn.observe('local',start)
        turn.observe('local',start+'中'+first)
        for(const word of updates)turn.observe('local',start+word)
        turn.observe('remote',last)
        expect(await turn.confirm(reader,last,last,live),updates.join('/')).toBe(ok)
      }
    }
  })
  it('keeps a public label constraint while the device restores a long corrected name one word at a time',async()=>{
    for(const [first,other] of [['经验记忆','文件资料'],['文件资料','经验记忆']] as const){
      const head='请选'+first+'这一栏说错了选中'
      const full=head+other+'那一栏'
      const prefix=head+other[0]
      for(const [next,ok] of [
        [[head+other.slice(0,2),head+other.slice(0,3),full],true],
        [[head+other.slice(0,2),full],true],
        [[head+other.slice(0,2)],false],
        [[head+other.slice(0,2),head+first.slice(0,2),full],false],
        [[head+other.slice(0,2)+'不',full],false],
        [[head+other.slice(0,2),head+other[0],full],false],
      ] as const){
        const turn=new ChoiceAudio()
        turn.push(Buffer.alloc(8200),8200)
        const reader={ready:true,decode:vi.fn(async()=>full),prepare:vi.fn(),dispose:vi.fn()}
        turn.observe('local',prefix)
        turn.observe('local',head+'中'+other[0])
        for(const text of next)turn.observe('local',text)
        expect(await turn.revise(reader,full,live),next.join('/')).toEqual(ok?'点击'+other+'标签':undefined)
      }
    }
  })

  it('keeps the longer device evidence across a one-character public noun dropout only after it returns',async()=>{
    const phrase = '折叠左侧栏'
    for (const [before,shorter,after,ok] of [
      ['折叠左侧栏左','折叠左侧左',phrase,true],
      [phrase,'折叠左侧',phrase,true],
      [phrase,'折叠左侧','',false],
      [phrase,'折叠左',phrase,false],
      [phrase,'折叠右侧',phrase,false],
      ['折叠左侧栏先别',phrase,phrase,false],
      ['展开左侧栏','展开左侧',phrase,false],
      ['点已暂停','点已暂',phrase,false],
    ] as const) {
      for(const source of ['local','remote'] as const) {
        const reader={ready:true,decode:vi.fn(async()=>phrase),prepare:vi.fn(),dispose:vi.fn()}
        const turn=new ChoiceAudio()
        turn.observe(source,before)
        turn.observe(source,shorter)
        if(after)turn.observe(source,after)
        turn.observe(source==='local'?'remote':'local',phrase)
        turn.push(Buffer.alloc(9000),9000)
        expect(await turn.confirm(reader,phrase,phrase,live),source+shorter).toBe(source==='local'&&ok)
      }
    }
  })
  it('retains the entire revised choice through a doubled tap only after the correction verb was heard', async () => {
    for (const [head, fragment, target, other] of [
      ['点技能不对改点','M','MCP','应用'],
      ['选应用说错了改选','插','插件','技能'],
      ['切到经验记忆口误点','文件','文件资料','经验记忆'],
      ['点全部不对改选','已暂','已暂停','已开启'],
    ] as const) {
      const final = head + target + '标签'
      const echo = head + head.at(-1)! + fragment
      for (const [parts, second, remote, ok] of [
        [[head, echo, final], final, '', true],
        [[echo, final], final, '', false],
        [[head, echo], final, '', false],
        [[head, echo, head + other, final], final, '', false],
        [[head, echo + '别动', final], final, '', false],
        [[head, echo, final], final + '算了', '', false],
        [[head, echo, final], head + other + '标签', '', false],
        [[head, echo, final], final, echo, false],
        [[head, echo, final], final, head + other, false],
      ] as const) {
        const turn = new ChoiceAudio()
        turn.push(Buffer.alloc(8000),8000)
        for(const part of parts) turn.observe('local', part)
        if(remote) turn.observe('remote',remote)
        const reader={ready:true,decode:vi.fn(async()=>second),prepare:vi.fn(),dispose:vi.fn()}
        expect(await turn.revise(reader,final,live),JSON.stringify({parts,second,remote}))
          .toBe(ok ? '点击' + target + '标签' : undefined)
      }
    }
  })
  it('tolerates a repeated fragment of a UI noun only in a device preview, never in a final, stop or remote revision', async () => {
    for (const [phrase, preview, allow] of [
      ['去插件中心', '去插件中心中', true],
      ['打开工作首页', '打开工作首页首', true],
      ['打开工作首页', '打开工作首页首别', false],
      ['打开工作首页', '打开工作首页停', false],
      ['点击已完成标签', '点击已完成完标标签', true],
      ['展开底部面板', '展开底部面板面', true],
      ['折叠右侧边栏', '折叠右侧侧边栏', true],
      ['折叠右侧边栏', '折叠右侧边栏侧边', true],
      ['请把左侧栏收起', '请把左侧栏左收起', true],
      ['点一下左边的知识库', '点一下左边的知识库知识', true],
      ['点一下左边的知识库', '点一下左边的知识库别', false],
      ['收起右侧边栏', '收起右侧边栏左', false],
      ['展开左侧栏', '展开左侧右侧栏', false],
      ['收起左侧栏', '收起左侧栏先停', false],
      ['点击已开启按钮', '点击已开启开启按钮', true],
      ['点击已暂停标签', '点击已暂停停标签', false],
      ['切到笔记', '切到笔记别', false],
      ['打开图像工厂', '打开图像工厂然后', false],
      ['切到表格', '切到表格笔记', false],
    ] as const) {
      for (const location of ['local', 'remote', 'final', 'model']) {
        const turn = new ChoiceAudio()
        const reader = {ready: true, decode: vi.fn(async () => location==='model'?preview:phrase), prepare:vi.fn(),dispose:vi.fn()}
        if (location==='remote' || location==='local') turn.observe(location,preview)
        turn.observe('local', phrase)
        turn.observe('remote', phrase)
        turn.push(Buffer.alloc(8200), 8200)
        expect(await turn.confirm(reader,location==='final'?preview:phrase,phrase,live),location + preview)
          .toBe(location==='local' && allow)
      }
    }
  })
})
