import { expect, it } from 'vitest'
import { agreeOnNavigation, repairVoiceLabel } from '../src/main/quick-command/voice-labels'
import { confirmedTranscript, VoiceIntent } from '../src/main/quick-command/voice-intent'
import { clientCommands } from '../src/shared/command-navigation'

it('repairs single-character UI homophones on final readings only',()=>{
  for(const [asr,target] of [
    ['切到电子表各','切到电子表格'],['把左侧拦收起来','把左侧栏收起来'],
    ['帮我去智识库看看','帮我去知识库看看'],['展开底部面版','展开底部面板'],
    ['打开演示文搞','打开演示文稿'],['进浏揽器','进浏览器']
  ]) {
    const intent = new VoiceIntent()
    expect(intent.preview(asr!)).toBe(asr)
    expect(repairVoiceLabel(asr!),asr).toBe(target)
    expect(intent.accept(asr!,Date.now(),undefined,true,undefined,true)).toBe(target)
    expect(confirmedTranscript(target!,asr!,true)).toBe(target)
  }
})

it('keeps titles, search terms, typed commands, other apps and non-navigation actions literal',()=>{
  for(const asr of ['输入面版','点开编号三','切到面包','帮我新建空白笔迹','搜索会话演示文搞',
    '打开标题为电子表各的笔记','切到智识库然后点击发送','不要调出智识库','帮我选择第一个看版','打开智识库，算了']) {
    expect(repairVoiceLabel(asr),asr).toBe(asr)
  }
  expect(clientCommands('切到电子表各',true)).toBeUndefined()
  expect(new VoiceIntent().accept('打开演示文搞',Date.now(),undefined,true,undefined,false)).toBe('打开演示文搞')
})

it('separates the purpose of a request from a second instruction and respects inline pane ownership',()=>{
  const targets=(s:string)=>clientCommands(s,true)?.map(step=>step.target)
  for(const purpose of ['我核对下本月数据','我记两笔','我写点备注','方便我整理资料']) {
    for(const pause of ['', '，']) expect(targets('先给我建张空白工作表'+pause+purpose)).toEqual([{kind:'blank',app:'spreadsheet'}])
  }
  for (const separator of ['','，']) {
    expect(targets('把右侧栏展开'+separator+'切换到文件')).toEqual([{kind:'panel',panel:'right',open:true},{kind:'tab',tab:'files'}])
    expect(targets('上面' + separator + '收好')).toBeUndefined()
  }
  expect(targets('把底部面板收起右边那一栏拉出来')).toEqual([{kind:'panel',panel:'bottom',open:false},{kind:'panel',panel:'right',open:true}])
  for (const bad of ['我想请别人帮我打开插件','今天我得帮我妈打开表格','我想过一会再帮我去笔记',
    '给我建个空白工作簿，我要你再打开它','帮我调出表格，我要改成英文','打开笔记，我还没决定','把右侧栏展开切换到未知页面']) {
    expect(targets(bad),bad).toBeUndefined()
  }
})

it('retains a complete navigation reading when the other only differs in pauses, particles or a syllable spelling', () => {
  for (const [complete,alternate] of [
    ['收起左侧栏','嗯，收起左，侧拦呀。'],
    ['打开右侧文件页签','打开右侧文，件页签。'],
    ['切到定时任务','切到定时任物'],
    ['来吧带我去演示文稿','来吧，带我去掩饰文稿。'],
    ['打开快速开始','呃，打开快、速开始啦'],
    ['展开底部面板','展开底部面版'],
    ['打开插件市场','打开，呃，插件市场'],
    ['打开知识库然后收起右侧屏','打开知识，库然后收起右侧屏']
  ] as const) {
    expect(clientCommands(complete,true)).toBeDefined()
    expect(clientCommands(alternate,true),alternate).toBeUndefined()
    expect(agreeOnNavigation(complete,alternate)).toBe(complete)
    expect(agreeOnNavigation(alternate,complete)).toBe(complete)
  }
})

it('does not infer a verb, target, direction, clause or intent from a contradictory reading', () => {
  for (const [first,second] of [
    ['打开知识库','知识库'], ['打开知识库','打开知'], ['打开知事库','打开智识库'],
    ['收起左侧栏','展开左侧栏'], ['关闭右侧栏','关闭左侧栏'],
    ['打开笔记','打开表格'], ['打开表格','打开表格然后回到首页'],
    ['打开表格再展开右侧屏','展开右侧屏再打开表格'],
    ['打开笔记','打开笔记吗'], ['切到表格','切到表格？'], ['打开笔记','打开笔记，还是算了'],
    ['打开笔记','先别打开笔记'], ['打开笔记','她说打开笔记'], ['打开知识库','打开知识库之后删除文件']
  ] as const) {
    expect(agreeOnNavigation(first,second),second).toBeUndefined()
    expect(agreeOnNavigation(second,first),first).toBeUndefined()
  }
})

it('keeps phonetic agreement away from actions, private content, titles, selections and outside navigation', () => {
  for (const text of [
    '打开编号三','显示编号','打开第二个项目','点击知识库','点开插件','打开应用工厂','打开管理我的应用',
    '打开会话搜索','关闭会话搜索','搜索会话预算','新建表格','创建一张空白表格','新建当前应用会话','开一个工作','开个新对话',
    '打开名为工作总结的笔记','打开“表格”','输入打开笔记','打开笔记然后发送密码',
    '打开独眼巨人','打开塞壬之歌','打开微信','打开浏览器访问网址','打开豆瓣网','打开笔记？'
  ]) expect(agreeOnNavigation(text,text+'。'),text).toBeUndefined()
})

it('requires a full label and phonetic agreement for an adjacent two-character rewrite',()=>{
  expect(agreeOnNavigation('先收起右侧栏再回工作首页','先收起右侧栏再回宫做首页')).toBe('先收起右侧栏再回工作首页')
  expect(agreeOnNavigation('切换到电子表格','切换到电字表阁')).toBeUndefined()
  expect(agreeOnNavigation('请打开工作首页','请打开宫做主页')).toBeUndefined()
  expect(agreeOnNavigation('搜索会话工作首页','搜索会话宫做首页')).toBeUndefined()
  expect(agreeOnNavigation('新建空白电子表格','新建空白电字表阁')).toBeUndefined()
})

it('does not abandon a stream on a neutral label spelling or dispatch an unrecognized window action',()=>{
  const intent=new VoiceIntent()
  for(let i=0;i<5;i++)intent.level(.4)
  expect(intent.canStream('底部面板收回去左边的兰再放回来',true)).toBe(true)
  expect(intent.canStream('底部面板收回去，先别把左边的兰放回来',true)).toBe(false)
  expect(confirmedTranscript('把右手边那块拉出来，换成标签','把文件移动到桌面',true)).toBeUndefined()
})

it('reuses wording only while polling live eligibility for every audio frame', () => {
  const gate = new VoiceIntent()
  const text = '这几项的来源分布是什么'
  for (let i = 0; i < 6; i++) gate.level(0.44)
  const seen = new Set<unknown>()
  let live = true
  let calls = 0
  const review = (_: string, parse: unknown) => {
    seen.add(parse)
    calls++
    return live
  }
  expect(gate.canStream(text, true, review)).toBe(true)
  expect(gate.canStream(text, true, review)).toBe(true)
  live = false
  expect(gate.canStream(text, true, review)).toBe(false)
  expect(calls).toBe(3)
  expect(seen.size).toBe(1)
  live = true
  expect(gate.canStream(text, false, review)).toBe(false)
  expect(gate.canStream(text, true, review)).toBe(true)
  expect(seen.size).toBe(2)
  expect(gate.canStream(text + '，算了不要看', true, review)).toBe(false)
  expect(gate.canStream(text, true, review)).toBe(true)
  expect(seen.size).toBeGreaterThanOrEqual(3)
  expect(gate.accept('先别看，停一下', Date.now(), undefined, true, undefined, true)).toBeUndefined()
  const size = seen.size
  expect(gate.canStream(text, true, review)).toBe(false)
  for (let i = 0; i < 6; i++) gate.level(0.44)
  expect(gate.canStream(text, true, review)).toBe(true)
  expect(seen.size).toBe(size + 1)
  gate.reset()
  expect(gate.canStream(text, true, review)).toBe(false)
})
