import { it, expect, vi } from 'vitest'
import { VoiceIntent, directedSpeech, confirmedTranscript, withoutAddress, finalSpeechHint } from '../src/main/quick-command/voice-intent'
import { readFileSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import { fixedNavigationPhrase, withdrawnRequest } from '../src/shared/spoken-navigation'
import { workAdmission, workCandidate } from '../src/main/quick-command/workspace-intent'
import { interfaceVeto } from '../src/main/quick-command/interface-intent'
import { CommandController } from '../src/main/quick-command/controller'
import { fixedNavigation, samePageRequest } from '../src/main/quick-command/choice-confirmation'
import { choiceSequence } from '../src/main/quick-command/choice-sequence'
import { streamChoicePrefix } from '../src/main/quick-command/interface-activation'
import { disputedSearchVerb } from '../src/main/quick-command/interface-search'
import { ChoiceAudio } from '../src/main/state/choice-audio'

it('requires a full panel noun and keeps conversational lead-ins out of article titles',()=>{
  const pick=(pool:string[])=>pool[randomInt(pool.length)]!
  for(const side of ['左','右']){
    for(const [word,open]of [['拉开',true],['合起来',false],['展开',true],['收起来',false]]as const){
      const lead=pick(['来，来，','来来','来，','来'])+pick(['帮我把','给我把','替我把','请把'])
      const noun=side+pick(['边那一栏','侧的这一栏','边那条侧栏','边的那个边栏','侧边栏'])
      const text=lead+noun+word
      expect(fixedNavigation(text),text).toMatchObject({target:{kind:'panel',panel:side==='左'?'left':'right',open}})
      for(const other of ['来回'+text,'他说'+text,'问'+text,'先别'+text,text+'吗？',text+'然后点开文件',text+'算了',
        text.replace(noun,side+'边那个'),text.replace(noun,side+'边那一列'),text.replace(noun,side+'边那一栏的标题'),
        text.replace(noun,'表格'+side+'边那一栏'),'搜索'+text,'把标题改成'+text]){
        expect(fixedNavigation(other),other).toBeUndefined()
      }
    }
  }
})

it('allows a look at one named page only when an entire reading confirms the homophone',()=>{
  for(const [page,target]of [['定时任务','scheduled'],['插件中心','plugin'],['知识库','knowledge']]as const){
    const phrase=(randomInt(2)?'请你去':'麻烦到')+page+'瞧一眼'
    const uncertain=phrase.replace('瞧','乔')
    expect(fixedNavigation(uncertain)).toBeUndefined()
    for(const [a,b]of [[uncertain,phrase],[phrase,uncertain]]as const){
      expect(samePageRequest(a,b+'。')?.route.target).toBe(target)
    }
    for(const wrong of [uncertain,'他说'+phrase,'先别'+phrase,phrase+'呢？',phrase+'搜市价',phrase+'，算了',
      phrase.replace('瞧一眼','看看'),phrase.replace(page!,'表格'),phrase.replace(page!,page+'目录')]){
      expect(samePageRequest(uncertain,wrong),wrong).toBeUndefined()
      expect(samePageRequest(wrong,uncertain),wrong).toBeUndefined()
    }
  }
})

it('keeps a spoken address or a place suffix on the same built-in page and rejects an extra object',()=>{
  const apps=['图像工厂','定时任务','研究看板','插件中心','知识库']
  const any=[...apps,'表格','笔记','聊天','演示文稿']
  const pick=(pool:string[])=>pool[randomInt(pool.length)]!
  for(let i=0;i<12;i++){
    const page=pick(any),site=pick(apps)
    const where=pick(['那儿','这儿','那边','这里'])
    const go=pick(['切到','切去','切换到','转到','切回'])
    for(const [name,raw] of [
      [page,'喂，'+pick(['帮我','快','赶紧','直接'])+'把当前页面切到'+page+'！'],
      [page,'帮忙，'+go+page+where+'吧。'],
      [page,'把页面切换到'+page+'，现在就办。'],
      [site,site+'，'+pick(['帮我切换过去','带我过去','你给我跳过去'])+'。']
    ] as const){
      const plain=raw.replace(/[，。！]/gu,'')
      for(const phrase of [raw,plain]){
        expect(fixedNavigationPhrase(phrase),phrase).toEqual({kind:'page',phrase:'打开'+name})
        expect(directedSpeech(phrase,false,true),phrase).toBe(true)
        expect(workCandidate(phrase,'spreadsheet'),phrase).toBe(false)
      }
      expect(confirmedTranscript(plain,raw,true),raw).toBeTruthy()
      for(const s of ['他说'+raw,'先别'+raw,plain+'吗？',plain+'等会再办',plain+'再去搜客户',
         raw.replace(name,name+'里的报告'),'发给小林'+raw,'输入'+raw,'不要'+plain+'然后再回来'])
        expect(fixedNavigationPhrase(s),s).toBeUndefined()
    }
  }
  for(const s of ['聊天帮我转过去','表格你带我过去','那个文件帮我转过去','喂我要发给聊天那儿','刚才打开的笔记那儿','喂，别打开右边聊天那儿'])
    expect(fixedNavigationPhrase(s),s).toBeUndefined()
})

it('opens the named application page without enabling a plugin or touching an individual file',()=>{
  const name=['表格','研究看板','笔记','插件中心'][randomInt(4)]!
  expect(fixedNavigationPhrase('我得看'+name+'了，麻烦现在打开。')).toEqual({kind:'page',phrase:'打开'+name})
  expect(fixedNavigationPhrase('去把插件中心给开起来吧。')).toEqual({kind:'page',phrase:'打开插件中心'})
  for(const text of ['把插件给开起来','去把插件中心里第一个给开起来','去把任务给开起来','我得看笔记了，麻烦现在打开收入表',
    '我得看笔记了，麻烦现在打开吗？','先别把插件中心开起来','他想去把插件中心开起来','把插件中心的服务开起来'])
    expect(fixedNavigationPhrase(text),text).toBeUndefined()
})

it('distinguishes short spoken movement to a complete built-in page from an object or a deferred request',()=>{
  const name=['工作首页','研究看板','笔记','知识库','插件中心','定时任务'][randomInt(6)]!
  for(const text of ['快带我去下'+name+'。','转到'+name+'去。','麻烦进下'+name+'吧。','切到'+name+'去看看']){
    expect(fixedNavigationPhrase(text),text).toEqual({kind:'page',phrase:'打开'+name})
    expect(directedSpeech(text,false,true),text).toBe(true)
  }
  for(const text of ['先别带我去下'+name,'麻烦进下'+name+'里的第一条','说了一句进下'+name,
    '快带我去下'+name+'，不去了','明天去下'+name,'去下一个'+name,'能转到'+name+'去吗？','去下'+name+'开个新文件'])
    expect(fixedNavigationPhrase(text),text).toBeUndefined()
})

it('keeps a first person reason separate from the requested page and never uses it as a category or note edit',()=>{
  for(const [text,name] of [
    ['我要检查装过的应用，先去插件中心。','插件中心'],
    ['我想看看已安装的技能，先打开插件中心。','插件中心'],
    ['我得记两行，切到笔记去。','笔记'],
    ['我想写几句，进下笔记。','笔记']
  ] as const){
    expect(fixedNavigationPhrase(text),text).toEqual({kind:'page',phrase:'打开'+name})
    expect(directedSpeech(text,false,true),text).toBe(true)
    expect(workCandidate(text,'spreadsheet'),text).toBe(false)
    expect(workCandidate(text,'presentation'),text).toBe(false)
    expect(workCandidate(text,'note'),text).toBe(false)
  }
  for(const text of ['我要卸载装过的应用，先去插件中心','我要检查装过的应用，先去插件中心再点应用',
    '他想写几句，进下笔记','先别进笔记，我得记两行','我得记两行，切到笔记去吗？','我想写几句，去表格']){
    expect(fixedNavigationPhrase(text),text).toBeUndefined()
  }
})

it('keeps a complete page switch separate from a first-person aside or an immediate request',()=>{
  for(const name of ['工作首页','研究看板','插件中心','笔记','演示文稿','表格','图像工厂']){
    const ask='请帮我切换到'+name+'那边吧'
    for(const text of [
      ask+'，我自己看看。', '去'+name+'我来瞧一眼', '现在就去'+name+'吧，我还有点事要办。',
      '快带我去'+name+'我有事要处理', '你赶紧把当前页面切到'+name+'吧，现在就去做。',
      '麻烦把界面切换到'+name+'立刻做', '去'+name+'里看看，马上就办！',
      '我要看到'+name+'，现在就前往。'
    ]){
      const local=text.replace(/[，。！]/gu,'')
      for(const phrase of [local,text]){
        expect(fixedNavigationPhrase(phrase),phrase).toEqual({kind:'page',phrase:'打开'+name})
        expect(directedSpeech(phrase,false,true),phrase).toBe(true)
        expect(workCandidate(phrase,'spreadsheet'),phrase).toBe(false)
        expect(workCandidate(phrase,'presentation'),phrase).toBe(false)
      }
      expect(confirmedTranscript(local,text,true),text).toBeTruthy()
    }
    for(const words of [
      ask+'我来看看预算',ask+'我来看看你说的那一份',ask+'我自己看看吗',ask+'我自己看看？',
      ask+'我有点事要发给你',ask+'我自己看看然后切回去',ask+'你来看看',ask+'我只是说说',
      '他说'+ask+'我自己看看','别'+ask+'我自己看看','我有事要办'+name,'我正在看'+name+'我有事要处理',
      '把当前页面切到'+name+'等下再做','把当前页面切到'+name+'我自己现在就做',
      '去'+name+'里看看能不能马上办','听见他说去'+name+'我来看看','我想看到'+name+'，以后再去',
      '在输入框里写去'+name+'我来看看','打开'+name+'第一个文件，我来看看'
    ])expect(fixedNavigationPhrase(words),words).toBeUndefined()
  }
})

it('limits spoken requests to visit, return or open a page to a single built-in destination',()=>{
  for(const name of ['工作首页','研究看板','知识库','图像工厂','定时任务','插件中心','表格','演示文稿','笔记','聊天']){
    const center=!['表格','演示文稿','笔记','聊天'].includes(name)
    for(const text of [
      '嘿，搭档，赶紧把当前页面切到'+name+'吧，现在就做。',
      '请搭档赶紧把当前页面切到'+name+'。',
      '麻烦你把界面切换到'+name+'吧，马上做。',
      '我要看到'+name+'界面，马上打开。',
      '帮我切过去看'+name+'呀。',
      '你帮我回'+name+'一趟嘛。',
      '我想去看看'+name+'，你现在帮我打开。',
      ...(center?[
      '给我把'+name+'打开，现在就去做。',
      '麻烦一下，'+name+'那儿你帮我开开。',
      '嘿，我这想去'+name+'，你快给我带过去。'
      ]:[]),
    ]){
      const peer=text.replace(/[，。！]/gu,'')
      for(const spoken of [text,peer]){
        expect(fixedNavigationPhrase(spoken),spoken).toEqual({kind:'page',phrase:'打开'+name})
        expect(directedSpeech(spoken,false,true),spoken).toBe(true)
        expect(workCandidate(spoken,'spreadsheet'),spoken).toBe(false)
        expect(workCandidate(spoken,'presentation'),spoken).toBe(false)
      }
      expect(confirmedTranscript(peer,text,true),text).toBeTruthy()
    }
    for(const s of [
      '帮我回'+name, '你帮我回'+name+'消息', '请回'+name+'等一下',
      '帮我看'+name+'好不好',
      '你帮我回'+name+'一趟，给小李发文件',
      '把'+name+'打开，明天再去做',
      '请搭档解释怎么把当前页面切到'+name,
      '给我切过去看'+name+'里最新的任务',
      '他说给我切过去看'+name,
      '我想去看看'+name,
      '我想去看看'+name+'，你现在帮我打开库存',
      '我还没想好要不要回'+name+'一趟',
      '请搭档不要把当前页面切到'+name,
      '发给搭档赶紧把当前页面切到'+name,
      '在'+name+'里写上现在就去做',
      '我想去'+name+'，你快给我带过去再删掉',
      name+'那儿你帮我开开两个',
      '我想去'+name+'你还没帮我开',
      '给我把'+name+'打开，现在就去做个预算',
      '我想看到'+name+'界面，你能打开哪项？',
      '她说请搭档赶紧把当前页面切到'+name,
      '嘿搭档快切回'+name+'我后面还要做项目',
      '我想去'+name+'，你快帮我把它打开后发出来',
    ])expect(fixedNavigationPhrase(s),s).toBeUndefined()
  }
})

it('accepts an immediate return only to a complete built-in page and keeps a trailing courtesy outside the label',()=>{
  const name=['工作首页','笔记','表格','图像工厂','研究看板','插件中心'][randomInt(6)]!
  const command='快点儿，我得回'+name+'那页。'
  for(const text of [command,'我现在想回'+name+'那儿看看，赶紧的。','先切到'+name+'那边去，麻烦啦。']){
    expect(fixedNavigationPhrase(text)).toEqual({kind:'page',phrase:'打开'+name})
    for(const other of ['他觉得'+text,'别'+text,text+'吗',text.replace(name,name+'的设置'),text+'等下',
        text.replace(name,name+'第三页'),text.replace(name,name+'或主页'),text+'然后帮我搜文件'])
      expect(fixedNavigationPhrase(other),other).toBeUndefined()
  }
})

it('preserves the rejected label and requires a whole replacement after an echoed or clipped tap', async () => {
  const revise = async (parts: readonly string[], final: string, peer = final, cloud = '') => {
    const voice = new ChoiceAudio()
    voice.push(Buffer.alloc(2048), 2048)
    for (const text of parts) voice.observe('local', text)
    if (cloud) voice.observe('remote', cloud)
    return voice.revise({ready: true, prepare(){}, dispose(){}, decode:async()=>peer}, final, new AbortController().signal)
  }
  for (const [parts, final, target, wrong] of [
    [['不是用', '不是用请点', '不是应用请点'], '不是应用请点插件这个选项', '插件', '不是技能请点插件这个选项'],
    [['不要选插件选', '不要选选插件选', '不要选选插件选应'], '不要选插件选应用标签', '应用', '不要选插件选技能标签'],
  ] as const) {
    const heard = [...parts, final]
    expect(await revise(heard, final)).toBe('点击'+target+'标签')
    expect(await revise(parts, final)).toBeUndefined()
    expect(await revise([...parts, wrong], final)).toBeUndefined()
    expect(await revise([...parts, wrong, final], final)).toBeUndefined()
    expect(await revise([...heard, final+'算了', final], final)).toBeUndefined()
    expect(await revise(heard, final, wrong)).toBeUndefined()
    expect(await revise(heard, final, final, wrong)).toBeUndefined()
  }
})

it('permits disagreement only within one lookup verb and only on a complete equal term',()=>{
  expect(disputedSearchVerb('现在查找档案','现在查招档案。')).toEqual({term:'档案',canonical:'device'})
  expect(disputedSearchVerb('接着嗖一下北岸','接着搜一下北岸。')).toEqual({term:'北岸',canonical:'hosted'})
  for (const [a,b] of [
    ['查找档案','查找档案'],['查照档案','查招档案'],['查照档案','查找文档'],
    ['然后搜东区','嗖东区'],['嗖东区','搜一下东区'],['劳驾嗖一下','劳驾搜一下'],
    ['你说搜一下课表','你说嗖一下课表'],['可以搜一下课表吗','可以嗖一下课表吗'],
    ...['东区别动','马上切换','东区并删除','西区。撤销','支付记录','明天等一下','验证码',
        '北岸并点开','收款凭证','家里寄的快递'].map(term=>['帮我搜一下'+term,'帮我收一下'+term]),
  ] as string[][])expect(disputedSearchVerb(a!,b!),a).toBeUndefined()
})

function oneShotSpeech(check: (speak: (words:string)=>boolean)=>void) {
  let sendFinal!: (words:string)=>void
  const panel=new CommandController({startCommand(request,send) {
    sendFinal=text=>send({...request,type:'final',text})
    return {ok:true,source:'cloud'}
  },cancel:vi.fn(),stop:vi.fn()},{run:vi.fn(),dispose:vi.fn(),clientFocused:()=>true},vi.fn())
  const submit=vi.spyOn(panel,'submit').mockImplementation(()=>{})
  try {
    check(words=>{
      submit.mockClear()
      panel.microphone()
      sendFinal(words)
      return submit.mock.calls.length>0
    })
  } finally {panel.dispose()}
}

it('checks whole one-shot speech before typed dispatch and preserves literal payloads',()=>{
  oneShotSpeech(speak=>{
    const destination=['表格','研究看板','定时任务','插件中心'][randomInt(4)]!
    const request='请帮我切到'+destination
    for (const words of [
      request+'，先别切啊',request+'别替我点',request+'，你别操作哈',
      request+'，别给我切页面哦。',request+'不要替我切换窗口',request+'，不用切换页签。',
      request+'。等等，取消，待在这。',destination+'在哪？打开，别提我点。',
      request+'，同事说的。','输入验证码','我就问问'+destination+'怎么打开',
      '搜一下，会场这两个。','查找排班这三个','打开'+destination+'，再点一下',
    ]) expect(speak(words),words).toBe(false)
    for (const words of [
      request,'停止','取消筛选','别动','输入先别切啊','搜索「别切页面」','帮我搜索“等等取消”','搜索「你先别操作」',
      '请在搜索框里输入你别操作哈','搜一下“排班这两个”','把刚搜的字删掉，别改别的',
      '查询两个项目','把类别改成技能','打开百度网页','搜索会场','把左侧栏收起来',
    ]) expect(speak(words),words).toBe(true)
  })
})

const hostedTurns=process.env.EWORK_VERIFY_HOSTED_TURNS
it.runIf(!!hostedTurns)('rejects every withdrawn online transcript before either command dispatcher',()=>{
  const rows=JSON.parse(readFileSync(hostedTurns!,'utf8')) as Array<{negative:boolean;asr:string[]}>
  const held=rows.filter(row=>row.negative).flatMap(row=>row.asr)
  expect(held.length).toBeGreaterThan(0)
  oneShotSpeech(speak=>{
    for(const words of held){
      expect(words.trim()).not.toBe('')
      expect(speak(words),words).toBe(false)
      const intent=new VoiceIntent()
      expect(intent.accept(words,0,undefined,true,undefined,true,()=>true), words).toBeUndefined()
    }
  })
})

it('does not perform an earlier control when the same turn ends in cancellation',()=>{
  const gate = new VoiceIntent()
  for (const [action,tail] of [
    ['把右侧栏收起一下','，取消，保持原样'],['把右边栏展开来','取消, 维持原样吧'],
    ['马上切回工作首页','，取。消，保持原样'],['给我打开表格','取消'],
    ['收起右边栏','，还是别做了'],['请打开图像工厂','，不用了'],['关闭右侧栏','不用了'],
    ['点一下左侧的知识库','，取消，保持原样'],['请点技能标签','取消维持原样'],
    ['好，换到演示文稿','还是别改了'],['现在就调出聊天','取消，保持原样'],
    ['打开笔记','先不要动了'],['调出工作首页','不要再点了'],['先打开表格','暂时不用改了'],
    ['把当前卡片的宽度改成345像素','取消，保持原样'],
  ] as const) {
    const words = action+tail
    for(let i=0;i<6;i++) gate.level(.45)
    expect(withdrawnRequest(words),words).toBe(true)
    expect(gate.canStream(words,true,()=>true),words).toBe(false)
    expect(gate.accept(words,0,undefined,true,undefined,true,()=>true),words).toBeUndefined()
    expect(confirmedTranscript(words,action,true),words).toBeUndefined()
    expect(confirmedTranscript(action,words,true),words).toBeUndefined()
  }
  for (const sample of ['输入“取消保持原样”','搜索取消保持原样','搜索会议取消','点一下取消',
    '点击取消按钮','打开知识库然后取消筛选','把金额改成100，其他保持原样','打开表格，右侧栏保持原样'])
    expect(withdrawnRequest(sample),sample).toBe(false)
})

it('holds a reported, deferred or withdrawn command as a single turn',()=>{
  for(const words of ['领导刚刚在群聊里说帮我打开研究看板','她希望你选中已完成',
    '前面我提到搜索框里面的字清空','请过一会儿再切到笔记','在列表里检索文档的话呢',
    '请明天再把关键词改成例会','你能复述一下先清空搜索框吗','分类改成应用然后检索词设为讨论并运行它',
    '先将搜索栏里输入的内容清掉吧，还是不搜了',
    '搜索栏里面输入的字清空会执行吗','先选中应用再将关键词换成产品然后告诉大家',
    '在这个列表里搜节假日，还是不搜了。']){
    expect(withdrawnRequest(words),words).toBe(true)
    expect(interfaceVeto(words),words).toBe(true)
  }
  for(const words of ['列表里搜「领导说」','输入前面提到的内容','在列表里找「过一会儿再说」',
    '请切到技能分类然后告诉我第三项是否已启用','把任务状态设为已完成然后告诉我结果',
    '在搜索框输入会执行吗','输入他想让你选择应用然后告诉大家','在列表里搜“还是不搜了”'])
    expect(withdrawnRequest(words),words).toBe(false)
})

it('blocks a denial before any action but preserves it inside a lookup or dictation',()=>{
  for (const introduction of ['我没说','哎，刚才我可没。说过','他根本没讲','我们并没让你']) {
    for (const action of ['再找一下上周简报','切到笔记','帮我在列表里搜报表','把搜索框清空'])
      expect(withdrawnRequest(introduction+action),introduction+action).toBe(true)
  }
  for (const verb of ['在列表里搜','检索','输入','在搜索框填入'])
    expect(withdrawnRequest(verb+'「我没说过」'),verb).toBe(false)
})

it('normalizes complete list commands in the client while retaining the entire second action',()=>{
  for (const [request,core] of [
    ['咱赶紧把任务类型筛选切换到全部类型再检索蓝天计划。','把任务类型筛选切换到全部类型再检索蓝天计划'],
    ['哎呀，请你将状态筛选选全部接着再检索报告会。','将状态筛选选全部接着再检索报告会'],
    ['诶，赶快帮我将类型筛选调整为全部类型就行。','将类型筛选调整为全部类型'],
    ['哎，直接请你将任务状态筛选调整为已开启马上执行。','将任务状态筛选调整为已开启'],
    ['嘿搭档，直接把状态换到已完成，接着搜Q4复盘！','把状态换到已完成，接着搜Q4复盘'],
    ['嗯，麻烦你将状态选成全部谢谢。','将状态选成全部'],
    ['好，马上帮我把类型筛选调整为组件任务，现在就切过去。','把类型筛选调整为组件任务'],
  ] as const) {
    expect(withoutAddress(request,true),request).toBe(core)
    expect(withoutAddress(request),request).toBe(request)
  }
  for (const request of [
    '诶，任务马上执行','小赵请你把状态切到已暂停','我说咱赶快把任务状态切到已暂停',
    '过几天搭档请把任务类型调到全局任务','哎呀把状态选成已开启然后停用','嗯，把任务状态换到已完成接着再检索',
    '先别把类型选成全部类型','把类型调到全局任务立刻执行','诶，将状态选已开启然后帮我执行它',
    '喂，把任务类型设为全局任务，然后再搜客户，等下别动','嗯，输入把状态切到已完成谢谢',
  ]) expect(withoutAddress(request,true),request).toBe(request)
})

it('keeps an unfinished reading and a delayed request out of the client',()=>{
  for(const ask of ['把状态选成全部','将任务类型调到组件任务然后搜索客户']) {
    for(const example of [
      '我在读一段话，嘿，赶快请你'+ask+'，还没说完','我正在念这段文字：'+ask,
      '我刚才在朗读例子，'+ask,'这是一个例句，'+ask,'过几天好，马上帮我'+ask,
      '等两小时，嗨搭档，那个你帮我'+ask,'等一会儿，麻烦你'+ask,
    ]) {
      expect(withdrawnRequest(example),example).toBe(true)
      expect(interfaceVeto(example),example).toBe(true)
    }
  }
  for(const text of [
    '我在读一段时间的日志','我在读书，帮我打开文档','在列表里搜我还没讲完',
    '在输入框填写我正在念这段文字','搜索这是一个例句','打开正在读的报告',
  ])expect(withdrawnRequest(text),text).toBe(false)
})

it('defers future requests before applying even the first selector and keeps literal times',()=>{
  for (const words of [
    '过几天嘿搭档，现在帮忙将类型选组件任务接着检索灵感。',
    '过两周把任务状态切到已完成','等15分钟再把右栏展开','下个月麻烦你打开聊天',
    '诶，改天请你给我切到研究看板','Siren，后天帮我选已暂停','过一阵把类型换到全部类型',
  ]) {
    expect(withdrawnRequest(words),words).toBe(true)
    expect(interfaceVeto(words),words).toBe(true)
  }
  for (const words of [
    '在任务里搜索过几天','在编辑框里输入明天帮我打开日历','把类型设成全局任务接着搜下个月计划',
    '给我打开明天的计划','明天的日程帮我打开','下周报告查找进展','回头客帮我搜一下','过几天这几个字怎么写',
  ]) expect(withdrawnRequest(words),words).toBe(false)
})

it('vetoes an attributed instruction with a time or recipient, keeping dictation literal',()=>{
  for (const words of [
    '他当时说把插件中心给打开，我是在复述，你给我保持现在这样。',
    '他当时说把插件中心给打开我是在附属你给我保持现在这样',
    '她昨天还跟我讲，把右边的面板收起来','他们那时候又对我说点技能分类',
    '朋友之前建议把卡片宽度改为330','打开电子表格。我只是在复述。',
  ]) expect(withdrawnRequest(words),words).toBe(true)
  for (const words of ['给我打开插件中心','在输入框里输入他当时说把插件中心给打开',
    '在列表里搜复述课文','查看昨天的任务列表']) expect(withdrawnRequest(words),words).toBe(false)
})

it('distinguishes talking about a command from an imperative, a lookup or a literal',()=>{
  for(const words of ['现在只是。说说选已完成这个事。','啊对，别动，我只是想聊聊打开表格的事',
    '我就提一句，选一下技能','刚才我只是随口说一说，进一下研究看板',
    '只是讲讲把左边的栏收起来','我就是提一下改成七十','打开知识库，我只是随口说说而已',
    '搜一下新产品，我就是随口提一句罢了','把卡片标题改成预订，我刚才只是说说而已']){
    expect(withdrawnRequest(words),words).toBe(true)
  }
  for(const words of ['能不能说说这个组件','帮我讲一讲这里的内容','告诉我怎么切换到已完成',
    '在列表里搜我只是说说','搜索我只是说说而已','把标题改成我只是说说而已',
    '把搜索框里的词换成说说','在输入框里输入我只是说说，打开表格','请切换到已完成']){
    expect(withdrawnRequest(words),words).toBe(false)
  }
})

it('limits the 小助手 address to an exhaustive client panel change',()=>{
  const raw='小助手，请你把右边的栏和左边的栏一起收起'
  expect(withoutAddress(raw,true)).toBe(raw.slice(4))
  for(const text of [raw.replace('小助手','小郑'),raw.replace('左边的栏','图片'),raw+'，然后发给我',
    '小助手，帮我打开文档','找标题叫小助手的记录','小助手，帮我把右边栏收起吗？']){
     expect(withoutAddress(text,true),text).toBe(text)
  }
  expect(withoutAddress(raw,false)).toBe(raw)
})

it('does not extract a live control from a past-tense introduction',()=>{
  for(const text of ['当时我看下已完成的任务状态切好了再搜一搜雨天咖啡','当时帮我切到定时任务状态为已暂停的列表',
    '那时候，我想打开知识库','我那会儿是让你收起右侧栏','嗯当时，帮我把左边的侧栏关掉']){
    const intent=new VoiceIntent()
    for(let i=0;i<6;i++)intent.level(.6)
    expect(withdrawnRequest(text),text).toBe(true)
    expect(interfaceVeto(text),text).toBe(true)
    expect(intent.canStream(text,true,()=>true),text).toBe(false)
    expect(intent.accept(text,0,undefined,true,undefined,true,()=>true),text).toBeUndefined()
    expect(confirmedTranscript(text,'打开知识库',true),text).toBeUndefined()
    expect(confirmedTranscript('打开知识库',text,true),text).toBeUndefined()
  }
  for(const phrase of ['搜索当时的记录','把检索词改成当时的报告','输入那时候我想打开知识库','打开当时的记录','撤销我刚才的编辑'])
    expect(withdrawnRequest(phrase),phrase).toBe(false)
})

it('brakes the entire command on a trailing first-person quotation without stripping the search text',()=>{
  const action='把右边栏展开，然后左侧栏马上收起'
  for(const tail of ['，我在念原话','我刚才在读原文而已','我是在照着读一句台词','我只是在念，例句','我正在引用原话。']){
    const raw=action+tail,gate=new VoiceIntent()
    for(let i=0;i<6;i++)gate.level(.5)
    expect(withdrawnRequest(raw),raw).toBe(true)
    expect(interfaceVeto(raw),raw).toBe(true)
    expect(gate.canStream(raw,true,()=>true),raw).toBe(false)
    expect(gate.accept(raw,0,undefined,true,undefined,true,()=>true),raw).toBeUndefined()
    expect(confirmedTranscript(raw,action,true),raw).toBeUndefined()
    expect(confirmedTranscript(action,raw,true),raw).toBeUndefined()
  }
  for(const prefix of ['输入','搜索','在列表里搜','把标题改成','把检索词换成','在输入框里填写']){
    expect(withdrawnRequest(prefix+'我在念原话'),prefix).toBe(false)
  }
})

it('retains first-person example introductions before hearing a valid command',()=>{
  for (const prefix of ['我现在举个例子','我只是在读这句话','我现在读个例子','我就是念一下这句','嗯，我是在举个例子']) {
    const quote=prefix+'，打开知识库'
    expect(withdrawnRequest(quote),quote).toBe(true)
    expect(withdrawnRequest('在输入框里填写'+quote)).toBe(false)
  }
  for (const actual of ['读这句话','打开知识库','在列表里搜读个例子','搜索我现在举个例子'])
    expect(withdrawnRequest(actual)).toBe(false)
})

it('does not turn a past search into a request or drop the literal beginning of a query',()=>{
  for(const bad of ['昨天就把华北名单搜了呀','他刚刚在列表里搜过会计凭证','我在当前列表里把海报搜了',
    '上回在这页把项目预算搜索了','我今天已经查找过招生简章了','对了，刚才小林把年度会议搜出来了。'])
    expect(interfaceVeto(bad),bad).toBe(true)
  for(const ok of ['帮我搜上周的财务报告','在列表里搜索了解行业','给列表里把北区搜了',
    '在搜索框里输入我昨天搜了财报','请把搜索词改成上周的订单','在列表里搜索“我昨天搜了”'])
    expect(interfaceVeto(ok),ok).toBe(false)
})

it('recognizes a bounded sheet undo while continuing to honor retractions of longer commands',()=>{
  const gate=new VoiceIntent()
  const sheet=(text:string)=>workAdmission(text,'spreadsheet')
  for(const text of ['请把表格里最近那次改动撤回','只撤销最后一步，之前的操作保留']){
    expect(gate.accept(text,1000,undefined,true,undefined,true,sheet)).toBe(text)
    for(const bad of ['撤回','她说'+text,'别'+text,text+'，算了',text+'，再改别的，撤回',text+'，撤回']){
      expect(sheet(bad),bad).toBe(false)
      expect(gate.accept(bad,2000,undefined,true,undefined,true,sheet),bad).toBeUndefined()
    }
  }
})

it('compares the spoken verb before joining a public page name across an ASR comma',()=>{
  const plain='打开计划任务选中已暂停搜索夜间告诉我有多少条'
  const pause='打开计划，任务选中，已暂停搜索，夜间告诉我有多少条？'
  for (const [a,b] of [[plain,pause],[pause,plain]] as const)
    expect(choiceSequence(a,b)).toMatchObject({go:'scheduled',change:{field:'status',value:'paused'},query:'夜间',report:'count'})
  for(const other of [pause.replace('选中','点击'),pause.replace('选中',''),pause.replace('计划','计画'),
    pause.replace('夜间','夜，间'),pause.replace('暂停','完成'),pause.replace('选中','别选中')])
    expect(()=>choiceSequence(other,plain),other).toThrow()
})

it('validates an explicit destination, its own filter and the remaining query as one instruction',()=>{
  for(const [text,page,field,value,query] of [
    ['顺手帮我切换到定时任务那一页，筛选已暂停的任务，再帮我搜索框填上夜间','scheduled','status','paused','夜间'],
    ['去定时任务，状态选已完成，搜一下清点。','scheduled','status','completed','清点'],
    ['劳驾回到定时任务然后把状态切成已完成，再帮我在当前列表里搜下周报告','scheduled','status','completed','下周报告'],
    ['请到任务中心，任务类型改成全局任务，再查找归档','scheduled','type','global','归档'],
    ['把插件中心调出来，再帮我点击应用选项卡，再帮我搜索框填上目录。','plugin','category','apps','目录'],
    ['麻烦你切换到插件中心那一页然后点击MCP选项卡，再搜报表','plugin','category','mcp','报表'],
    ['去插件中心，把分类切换到技能，接着搜排版','plugin','category','skills','排版'],
  ] as const) {
    const peer=text.replace(/[，。]/gu,'')
    expect(choiceSequence(text,peer),text).toMatchObject({go:page,change:{field,value},query})
    for(const other of [peer.replace(query,''),'同事说'+peer,peer+'然后打开它',peer+'先别动',
      peer.replace(/定时任务|插件中心|任务中心/u,page==='scheduled'?'插件中心':'定时任务')])
      expect(()=>choiceSequence(text,other),other).toThrow()
  }
})

it('distinguishes a whole list existence question from a denial of permission',()=>{
  const q='能不能帮我查一下列表里有没有叫西区的？'
  expect(withdrawnRequest(q)).toBe(false)
  expect(interfaceVeto(q)).toBe(false)
  for (const text of ['没叫你改','我没有叫你点那个','列表里没有叫西区的',
    '列表里有没有叫你打开的','列表里有没有叫我操作的','列表里有没有叫',
    '切到应用然后'+q,'他让我问'+q,q+'，算了',q+'别动',q+'然后改成全部']) {
    expect(withdrawnRequest(text),text).toBe(true)
  }
})

it('requires both the field and the literal for a list-scoped find after a selection',()=>{
  const scoped='把状态切到已暂停在这个列表里搜排班'
  expect(withdrawnRequest(scoped)).toBe(false)
  for(const stop of [scoped+'停在这','把状态改成已暂停在这','打开任务然后停在这个列表里搜排班']){
    expect(withdrawnRequest(stop),stop).toBe(true)
  }
  expect(interfaceVeto('先把类别筛成技能，在列表里找翻译')).toBe(false)
  for(const veto of ['把分类别筛成技能','这类别筛成技能','把类别筛成技能，先别找了','麻烦把类别筛成应用，算了']){
    expect(interfaceVeto(veto),veto).toBe(true)
  }
  for(const [text,peer,field,value,query] of [
    ['先把分类换成技能，再在列表里找翻译。','先把分类换成技能在列表里找翻译','category','skills','翻译'],
    ['将任务状态改为已开启，然后在当前列表里查找排班','将任务状态改为已开启然后在当前列表里查找排班','status','enabled','排班'],
    ['把类别调到应用，接着在这个列表中搜一下月刊','把类别调到应用接着在这个列表中搜一下月刊','category','apps','月刊'],
    ['点已暂停，在列表里找展厅','点已暂停在列表里找展厅','status','paused','展厅'],
    ['在分类里挑技能那个，然后在列表里找找手册。','在分类里挑技能那个然后在列表里找找手册','category','skills','手册'],
    ['分类里选应用那个，然后在列表里搜索下周计划','分类里选应用那个然后在列表里搜索下周计划','category','apps','下周计划'],
    ['帮我在分类里面选一下插件，接着在当前列表里找归档','帮我在分类里面选一下插件接着在当前列表里找归档','category','plugins','归档'],
    ['在任务状态里挑已开启，接着在列表中查找校对','在任务状态里挑已开启接着在列表中查找校对','status','enabled','校对'],
    ['在类型里挑组件任务，再在列表中查找周报','在类型里挑组件任务再在列表中查找周报','type','component','周报'],
    ['切换到插件，再在列表里找一下提醒','切换到插件再在列表里找一下提醒','category','plugins','提醒'],
  ] as const)expect(choiceSequence(text,peer),text).toMatchObject({change:{field,value},query})
  const future='分类里选应用那个，然后在列表里搜索下半年安排'
  expect(choiceSequence(future,future.replace('，',''))).toMatchObject({change:{field:'category',value:'apps'},query:'下半年安排'})
  for(const other of [future.replace('下半年','半年'),future.replace('下半年','上半年'),future.replace('在列表','再列表')])
    expect(()=>choiceSequence(future,other),other).toThrow()
  const picked='在分类里挑技能那个然后在列表里找找手册'
  for(const other of [picked.replace('技能','插件'),picked.replace('技能','已完成'),picked.replace('分类','类型'),
    picked.replace('挑','别挑'),picked.replace('找找手册','找找'),picked+'，再启用',picked+'停一下',
    picked.replace('技能那个','技能或者插件'),picked.replace('技能那个','技能那个安装按钮')])
    expect(()=>choiceSequence(picked,other),other).toThrow()
  const request='把分类改成应用，在列表里找通知'
  for(const peer of ['把分类改成应用','把分类改成技能在列表里找通知','把状态改成应用在列表里找通知',
    request+'然后关掉它',request+'算了',request+'怎么样',request+'里的前两项',request.slice(0,-2),'别'+request]){
    expect(()=>choiceSequence(request,peer),peer).toThrow()
  }
})

it('keeps the vocative local until the user asks for a bound action',()=>{
  for(const prefer of [false,true]){
    const gate=new VoiceIntent()
    for(let i=0;i<9;i++)gate.level(.86)
    for(const text of ['奥德赛','奥德赛，','在奥德赛','奥德赛我刚才','奥德赛图鉴','奥德赛，帮我确认']){
      expect(gate.canStream(text,prefer,()=>false),text).toBe(false)
    }
    for(const fragment of ['奥德赛看','奥德赛，我刚才改','奥德赛，帮我'])
      expect(gate.canStream(fragment,prefer,()=>true),fragment).toBe(false)
    expect(gate.canStream('奥德赛，看看刚才改的尺寸有没有生效',prefer,t=>t==='看看刚才改的尺寸有没有生效')).toBe(prefer)
    expect(gate.canStream('奥德赛，撤销刚才的看板修改，不对，算了',prefer,()=>true)).toBe(false)
  }
})

it('removes only a spoken client address before a real request and preserves dictated names',()=>{
  for (const name of ['奥德赛，','奥德。赛。','奥。德。赛，','你好，奥德赛','EWork Odyssey: ','Odyssey ','Siren，奥德赛，']){
    const body='把标题改成奥德赛回忆录'
    expect(withoutAddress(name+body,true)).toBe(body)
  }
  for (const text of ['奥德赛图鉴的宽度是多少','在奥德赛里查一下任务','奥德赛的文档是哪个','奥德赛我说的是昨天的事','EWorker 把侧栏关掉'])
    expect(withoutAddress(text,true)).toBe(text)
  expect(withoutAddress('奥德赛，我刚才改的那高度撤回，别的不动',true)).toBe('我刚才改的那高度撤回，别的不动')
  expect(withoutAddress('奥德赛，打开页面',false)).toBe('奥德赛，打开页面')
  const gate=new VoiceIntent()
  for(let i=0;i<8;i++)gate.level(.8)
  expect(gate.accept('奥德赛，帮我核对选中的卡片，算了',1000,undefined,true,undefined,true,()=>true)).toBeUndefined()
})

it('rejects a third-party progressive report even when a pause drops the following objection', () => {
  const pages=['图像工厂','插件中心','知识库','笔记','定时任务']
  for (const intro of ['他刚才在说', '她。刚才，在，讲', '之前有人正在说', '同事刚刚还在对我讲',
    '刚才他们还在问', '她今天在会上说', '我的同事刚才还在说', '我们领导一直在讲', '朋友昨天在群里跟我提到', '刚才他在说']) {
    const target=pages[randomInt(pages.length)]!
    const quoted=intro+'打开'+target+'来着'
    expect(withdrawnRequest(quoted),intro).toBe(true)
    expect(interfaceVeto(quoted),intro).toBe(true)
    const intent=new VoiceIntent()
    for(let j=0;j<8;j++)intent.level(.8)
    expect(intent.accept(quoted,1000,undefined,true,undefined,true,()=>true),intro).toBeUndefined()
    expect(withdrawnRequest('在输入框里输入'+quoted)).toBe(false)
    expect(withdrawnRequest('查找'+quoted)).toBe(false)
  }
  for (const request of ['打开插件中心','我现在想打开笔记']) {
    expect(withdrawnRequest(request)).toBe(false)
  }
})

it('vetoes a spoken retraction across ASR spacing and prevents a desktop fallback',()=>{
  for (const action of ['打开偏好设置','把右边栏展开','点一下发送','给我打开编号三']) {
    for (const tail of [' 等 等 ，我改主意了','啊，打住','，都别动','，撤回刚才那句话','，先不要了','不对不对','，停在这儿','，并没有让你点','，这回咱不操作哈','，当 我 没 说','我反悔了','，不。执 行这一步','，现在取消了，不弄了','我就不发操作指令了哈','我没有下达任何控制命令']) {
      const words = action + tail
      const intent = new VoiceIntent()
      for (let i=0;i<8;i++) intent.level(.5)
      expect(intent.canStream(words,true),words).toBe(false)
      expect(intent.accept(words,0,undefined,true,undefined,true,()=>true),words).toBeUndefined()
      expect(confirmedTranscript(words,action,true),words).toBeUndefined()
      expect(confirmedTranscript(action,words,true),words).toBeUndefined()
    }
  }
  for(const text of ['我想要看到笔记，但是不去了','打开知识库不过我先不看了吧','切换到插件中心，可 是不。切 了','点开设置还是不点了']){
    const gate=new VoiceIntent()
    for(let i=0;i<8;i++)gate.level(.58)
    expect(gate.canStream(text,true),text).toBe(false)
    expect(gate.accept(text,0,undefined,true,undefined,true,()=>true),text).toBeUndefined()
    expect(confirmedTranscript('打开笔记',text,true),text).toBeUndefined()
  }
  for (const text of ['撤销','输入“等等，先不要了”','在搜索框里输入撤回这条消息','输入等一下我就来','输入但是不去了']) {
    expect(directedSpeech(text,true,true),text).toBe(true)
  }
})

it('repairs dictated control labels only at the boundary of the instruction',()=>{
  const gate = new VoiceIntent()
  expect(gate.accept('在百度的搜索矿里搜索今天的天气。')).toBe('在百度的搜索框里搜索今天的天气。')
  expect(gate.accept('在输入矿里输入搜索矿')).toBe('在输入框里输入搜索矿')
  expect(gate.accept('点击第二的链接。')).toBe('点击第二个链接。')
  expect(gate.accept('搜索矿山')).toBe('搜索矿山')
  expect(gate.accept('输入“点一下搜索矿”')).toBe('输入“点一下搜索矿”')
  for(const words of ['在开会的时候点击发送','打开浏览器就行','点击发送会不会重复','在电脑上他说要打开网页','打开百度了吧'])
    expect(gate.accept(words)).toBeUndefined()
})

it('uses a clear local final for quiet navigation but keeps distance and consequence checks',()=>{
  const gate = new VoiceIntent()
  const hear=(text:string,gain:number,clear:boolean)=>{
    for(let i=0;i<8;i++) gate.level(gain)
    return gate.accept(text,1000,undefined,clear)
  }
  expect(hear('打开网页',.06,false)).toBeUndefined()
  expect(hear('打开网页',.06,true)).toBe('打开网页')
  expect(hear('点击发送',.06,true)).toBeUndefined()
  expect(hear('搜索新闻然后点击确认',.06,true)).toBeUndefined()
  expect(hear('打开网页',.60,true)).toBe('打开网页')
  expect(hear('打开浏览器',.07,true)).toBeUndefined()
})

it.each(['关掉窗户','你点击发送了吗？','眼睛发送，然后关闭豆包','也发送关掉豆包','点击发送后','点发送的时候','嗯嗯','[噪音]','你刚说打开百度吗','你点击第二个了吗','老王说点击按钮就行',
  '我们中午去哪里吃饭','我昨天在这个页面输入了名字','如果打开网页你就能看到了','打开门吧',
  '在搜索框里输入','请在输入框填入：','在这个页面搜索',
  '帮我打开空调','打开百度以后怎么办','打开了网页','点击之后就行了','点击第二个的时候',
  '选择哪个更好呢','打开门通通风','点击率提高了','刚才小王说打开音乐','输入的是我的名字','搜索结果出来了吗','保存了吗','请问怎么打开百度','关闭','然后','搜索',
  'he said open the browser','open the door','Did you click the button?'])('ignores ambient speech even during a task: %s',text=>{
  expect(directedSpeech(text,true)).toBe(false)
})

it.each(['点击发送后关闭豆包','点击发送后，关闭豆包','点发送关掉豆包','点保存然后关闭窗口','打开百度网页','请帮我在浏览器里打开知乎','打开 example.com','搜索星空','点击星空摄影指南',
  '在这个页面的个人备注输入，周五去图书馆不要保存','在搜索框输入上海','输入“停止”','把这个页面往下滚动',
  '请点击第二项','向下滚动','打开另一个网页','按下回车','查看窗口','切换到微信','请帮我打开谷歌浏览器',
  '输入“你下班了吗？”','你帮我打开百度','在网页上搜一下星空','打开客户端里面浏览器','进入当前客户端内的消息',
  '在 EWork 里面打开知识库','click the search box','please type hello','scroll down'])('accepts direct computer requests: %s',text=>{
  expect(directedSpeech(text,false)).toBe(true)
})

it('allows elliptical follow-ups only while context is fresh and clears it on stop',()=>{
  const gate = new VoiceIntent()
  expect(gate.preview('我们中午去哪里吃饭')).toBe('我们中午去哪里吃饭')
  expect(gate.accept('我们中午去哪里吃饭')).toBeUndefined()
  expect(gate.preview('打开')).toBe('打开')
  expect(gate.accept('第二个',1000)).toBeUndefined()
  expect(gate.accept('电脑助手，搜索星空',2000)).toBe('搜索星空')
  expect(gate.accept('第二个',3000)).toBe('第二个')
  expect(gate.accept('继续',3500)).toBe('继续')
  expect(gate.accept('下一个',35000)).toBeUndefined()
  gate.accept('点击第一条',36000)
  expect(gate.accept('停一下',37000)).toBe('停一下')
  expect(gate.accept('下一个',38000)).toBeUndefined()
})

it('repairs narrow recognition mistakes only in complete commands, never inside dictated content',()=>{
  const gate = new VoiceIntent()
  expect(gate.preview('点开第三想')).toBe('点开第三想')
  expect(gate.accept('打开，百度')).toBe('打开百度')
  expect(gate.accept('搜索，星空')).toBe('搜索星空')
  expect(gate.accept('点开第三想')).toBe('点开第三项')
  expect(gate.accept('点击第二')).toBeUndefined()
  expect(gate.accept('点开第四响')).toBe('点开第四项')
  expect(gate.accept('点一下收拾框')).toBe('点一下搜索框')
  expect(gate.accept('点击第一个连接')).toBe('点击第一个链接')
  expect(gate.accept('回到上一页')).toBe('回到上一页')
  expect(gate.accept('然后点击第二像。')).toBe('然后点击第二项。')
  expect(gate.accept('输入“点开第三想”')).toBe('输入“点开第三想”')
  expect(gate.accept('搜索点开第三想')).toBe('搜索点开第三想')
  for(const noise of ['年纪发送后关闭豆包','联机发送后关闭豆包','你刚才说要打开百度吗？','他说点开第二想','点击，发送了吗？','打开，空调','不要点击发送'])
    expect(gate.accept(noise)).toBeUndefined()
})

it('suppresses impulses and distant speech without suppressing an emergency stop',()=>{
  const gate = new VoiceIntent()
  const hear=(text:string,amplitude:number,peaks=8)=>{
    for(let i=0;i<20;i++)gate.level(i<peaks?amplitude:0)
    return gate.accept(text)
  }
  expect(hear('打开网页',.8,2)).toBeUndefined()
  expect(hear('打开网页',.6)).toBe('打开网页')
  expect(hear('点击确认',.15)).toBeUndefined()
  expect(hear('点击第二条',.45)).toBe('点击第二条')
  expect(hear('停止',.01)).toBe('停止')
  expect(hear('停止监听',0)).toBe('停止监听')
})

it('does not forward conversation to a running model, interrupt it or filter typed input',async()=>{
  let say!: (text:string)=>void,release!:()=>void
  const run=vi.fn((_s:string,_a:AbortSignal)=>new Promise<string>(resolve=>{release=()=>resolve('完成')}))
  const steer=vi.fn(()=>true)
  const c=new CommandController({startCommand(req,send){
    say=text=>send({...req,type:'utterance',text})
    return {ok:true}
  },cancel:vi.fn(),stop:vi.fn()},{run,steer,dispose:vi.fn()},vi.fn())
  c.microphone()
  say('我们中午去吃什么')
  await Promise.resolve()
  expect(run).not.toHaveBeenCalled()
  say('搜索星空')
  await Promise.resolve()
  say('他说要点击第二个')
  say('打开门吧')
  expect(steer).not.toHaveBeenCalled()
  expect(run.mock.calls[0]![1].aborted).toBe(false)
  say('点击第二个')
  expect(steer).toHaveBeenCalledExactlyOnceWith('点击第二个',false)
  say('停止监听')
  release()
  c.submit('这个网页讲的是什么')
  await vi.waitFor(()=>expect(run).toHaveBeenCalledTimes(2))
  release()
  c.dispose()
})

it('shows a quick result within a quarter second of acceptance without clearing fresh dictation',async()=>{
  vi.useFakeTimers()
  let emit!: (event:object)=>void
  const draw=vi.fn(), run=vi.fn(async()=> '已打开客户端浏览器')
  const c=new CommandController({startCommand(req,send){
    emit=event=>send({...req,...event} as Parameters<typeof send>[0])
    return {ok:true}
  },cancel:vi.fn(),stop:vi.fn()},{run,dispose:vi.fn()},draw)
  const view=()=>draw.mock.calls.at(-1)![0]
  try {
    c.microphone()
    emit({type:'partial',text:'打开客户端里面'})
    await vi.advanceTimersByTimeAsync(1000)
    expect(view().partial).toBe('打开客户端里面')
    expect(run).not.toHaveBeenCalled()
    emit({type:'utterance',text:'打开客户端里面浏览器'})
    await vi.advanceTimersByTimeAsync(250)
    expect(view()).toMatchObject({partial:'',message:'已打开客户端浏览器',speech:'listening',running:false})
    emit({type:'utterance',text:'搜索星空'})
    await vi.advanceTimersByTimeAsync(75)
    emit({type:'partial',text:'然后点击'})
    await vi.advanceTimersByTimeAsync(1500)
    expect(view().partial).toBe('然后点击')
    expect(run).toHaveBeenCalledTimes(2)
  } finally { c.dispose();vi.useRealTimers() }
})

it('shows new speech over progress, forwards one verified transcript and restores results after the preview',async()=>{
  vi.useFakeTimers()
  let emit!: (event:object)=>void, finish!: (value:string)=>void
  const draw=vi.fn(), steer=vi.fn(()=>true)
  const run=vi.fn(()=>new Promise<string>(resolve=>{finish=resolve}))
  const c=new CommandController({startCommand(req,send){
    emit=event=>send({...req,...event} as Parameters<typeof send>[0])
    return {ok:true}
  },cancel:vi.fn(),stop:vi.fn()},{run,steer,dispose:vi.fn()},draw)
  const view=()=>draw.mock.calls.at(-1)![0]
  const speak=(text:string)=>emit({type:'utterance',text})
  try {
    c.microphone()
    emit({type:'partial',text:'点击发送'})
    emit({type:'input-stalled'})
    expect(view()).toMatchObject({partial:'',speechHint:'未收到声音，请检查麦克风'})
    emit({type:'input-restored'})
    expect(view()).toMatchObject({partial:'',speechHint:undefined})
    expect(run).not.toHaveBeenCalled()
    for(let i=0;i<6;i++)emit({type:'level',level:.7})
    speak('在豆包对话框里输入你好')
    await vi.advanceTimersByTimeAsync(1150)
    for(let i=0;i<6;i++)emit({type:'level',level:.45})
    expect(view().speechHint).toBe('正在聆听…')
    emit({type:'partial',text:'点发'})
    expect(view().partial).toBe('点发')
    expect(steer).not.toHaveBeenCalled()
    speak('点击发送后，关闭豆包')
    expect(steer).toHaveBeenCalledExactlyOnceWith('点击发送后，关闭豆包',false)
    speak('点发送关掉豆包')
    expect(view().speechHint).toContain('未重复')
    expect(steer).toHaveBeenCalledOnce()
    emit({type:'partial',text:'你点击发送了吗'})
    finish('操作结束')
    await vi.advanceTimersByTimeAsync(2000)
    expect(view()).toMatchObject({partial:'你点击发送了吗',message:'操作结束',running:false})
    speak('你点击发送了吗？')
    expect(view().speechHint).toBe('未识别为指令')
    for(let i=0;i<6;i++)emit({type:'level',level:.13})
    speak('点击发送')
    expect(view().speechHint).toContain('声音较轻')
    await vi.advanceTimersByTimeAsync(1500)
    expect(view()).toMatchObject({partial:'',speechHint:undefined,message:'操作结束'})
    expect(run).toHaveBeenCalledOnce()
  } finally { c.dispose();vi.useRealTimers() }
})

it('keeps natural client requests streaming as polite prefixes grow but not after withdrawal',()=>{
  const gate=new VoiceIntent()
  for(let i=0;i<6;i++) gate.level(.4)
  for(const sample of ['麻烦切到笔记','麻烦切到笔记那','麻烦切到笔记那边看看','你能不能帮我展开右侧栏？'])
    expect(gate.canStream(sample,true),sample).toBe(true)
  for(const sample of ['左边的人在开会','知识库有很多资料','告诉我怎么切换到表格','打开空调','能不能别打开表格？','我想看看笔记，算了','打开笔记了吗？','他说要去插件市场'])
    expect(gate.canStream(sample,true),sample).toBe(false)
})

it('starts a focused read on a named destination after a spoken lead-in, never on urgency alone',()=>{
  const gate = new VoiceIntent()
  const visible = (s:string) => streamChoicePrefix(s,'scheduled',[
    {area:'rail',name:'research'}, {area:'rail',name:'spreadsheet'}, {area:'rail',name:'scheduled'},
    {area:'rail',name:'presentation'}, {area:'rail',name:'left'},
    {area:'right',name:'right'}, {area:'right',name:'bottom'},
  ])
  for (const sample of [
    '立刻去研究', '赶紧进入表', '快点切换到电子', '直接跳到定时', '来吧，收起右边',
    '马上显示一下右侧', '顺手展开左侧边', '接下来展开底部面', '请马上前往演示',
  ]) {
    gate.reset()
    expect(gate.canStream(sample,true,visible),sample).toBe(false)
    for(let i=0;i<6;i++) gate.level(.4)
    expect(gate.canStream(sample,false),sample).toBe(false)
    expect(gate.canStream(sample,true,visible),sample).toBe(true)
  }
  for (const sample of [
    '马上去','赶紧进入','立刻去研','顺手把左','接下来展开','马上去研究院','快点打开窗户','快点打开左侧',
    '直接跳到定时就可以了','来吧，收起右边是什么','赶紧进入表格吗？','马上去研究密码',
    '同事说马上去研究','要是马上去研究','先别立刻去研究','我在练习，赶紧进入表',
    '赶紧进入表，算了','赶紧进入表，先别动','马上显示一下右侧的验证码',
  ]) expect(gate.canStream(sample,true,visible),sample).toBe(false)
  for (const sample of ['立刻去研究','快点切换到电子','直接跳到定时','赶紧进入表'])
    expect(directedSpeech(sample,false,true),sample).toBe(false)
})

it('keeps questions about a spoken navigation command out of both reads and fallback actions',()=>{
  const gate = new VoiceIntent()
  for(const sample of ['打开研究看板是什么意思','马上去定时任务是啥意思啊？','来吧，收起右边是什么',
    '麻烦你展开右侧边栏，会怎样','请进入电子表格有什么用','切回聊天是什么？','进入表格什么意思',
    '现在就转到首页是啥意思','直接去定时任务, 会怎么样啊','塞壬，打开表格是什么意思']) {
    for(let i=0;i<6;i++) gate.level(.4)
    expect(gate.canStream(sample,true,()=>true),sample).toBe(false)
    expect(directedSpeech(sample,true,true),sample).toBe(false)
    expect(gate.accept(sample,1000,undefined,false,undefined,true,()=>true),sample).toBeUndefined()
    expect(confirmedTranscript(sample,'打开研究看板',true),sample).toBeUndefined()
  }
  for (const sample of ['输入“打开研究看板是什么意思”','搜索“进入表格有什么用”','麻烦进入知识库'])
    expect(directedSpeech(sample,false,true),sample).toBe(true)
})

it('uses a complete, focused UI request for both streaming and final admission',()=>{
  for (const text of ['咱们去设置瞅一眼吧', '帮我看看刚才编辑过的项目', '查一下我们以前聊过的资产配置的会话',
    '你给我开个空白笔记', '笔记本，您可不可以替我切过去吗？']) {
    const gate=new VoiceIntent()
    for(let i=0;i<6;i++) gate.level(.4)
    expect(gate.canStream(text,true),text).toBe(true)
    const review=vi.fn(()=>true)
    expect(gate.accept(text,1000,undefined,true,undefined,true,review),text).toBe(text)
    expect(review).not.toHaveBeenCalled()
    expect(confirmedTranscript(text,text,true),text).toBe(text)
  }
  expect(directedSpeech('咱们去设置瞅一眼吧',false,false)).toBe(false)
  expect(directedSpeech('搜索会话“昨天 研究”',false,true)).toBe(true)
})

it('vetoes reported, withdrawn and private speech even when late review is available',()=>{
  for (const text of [
    '大家好帮我打开笔记', '小李，帮我打开表格', '有人让我把日历打开', '别人说先把左栏收掉',
    '打开设置，别动了', '打开表格，不是，我想打开日历', '打开设置，算了',
    '输入我的验证码', '打开笔记然后填入密钥', '在备忘录里输入身份证号码',
  ]) {
    const gate=new VoiceIntent()
    for(let i=0;i<6;i++) gate.level(.4)
    const review=vi.fn(()=>true)
    expect(gate.canStream(text,true),text).toBe(false)
    expect(gate.accept(text,1000,undefined,true,undefined,true,review),text).toBeUndefined()
    expect(review).not.toHaveBeenCalled()
  }
  expect(directedSpeech('输入“他说过，算了”',true,true)).toBe(true)
})

it('preserves the whole ordered target sequence and accepts safe single-step corrections',()=>{
  for (const [local,cloud] of [
    ['打开笔记，然后新建一份空白的','打开表格，然后新建一份空白的'],
    ['进入表格并打开最近项目','进入表格'],
    ['打开笔记','打开笔记然后展开右侧栏'],
    ['打开笔记然后打开最近项目选第二个','打开演示然后打开最近项目选第二个'],
    ['打开知识库然后打开笔记','打开笔记然后打开知识库'],
  ] as const) expect(confirmedTranscript(local,cloud,true),local).toBeUndefined()
  const equivalent='切到演示文稿，然后查看最近的项目。'
  expect(confirmedTranscript('打开演示再查看最近项目',equivalent,true)).toBe(equivalent)
  expect(confirmedTranscript('打开插件','打开插件市场',true)).toBe('打开插件市场')
})

it('isolates an interpretation failure from later utterances on the same live queue', async () => {
  let speak!: (text: string, fail?: boolean) => void
  const clientFocused = vi.fn(() => true)
  const run = vi.fn(async () => ''),
    clearContext = vi.fn()
  const ui = vi.fn(async (_: { text: string; readOnly?: boolean }) => '已读取')
  const panel = new CommandController(
    {
      startCommand(request, send) {
        speak = (text, fail) =>
          send({ ...request, type: 'utterance', text }, async () => {
            if (fail)
              clientFocused.mockImplementationOnce(() => {
                throw Error('stale page')
              })
            return text
          })
        return { ok: true, source: 'cloud' }
      },
      stop: vi.fn(),
      cancel: vi.fn(),
    },
    { clientFocused, run, dispose: vi.fn(), clearContext },
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    { run: ui },
  )
  try {
    panel.microphone()
    speak('帮我看下底部面板目前的开合状态', true)
    speak('右侧栏现在展开还是收起来了？')
    await vi.waitFor(() => expect(ui).toHaveBeenCalledTimes(1))
    expect(clearContext).toHaveBeenCalled()
    expect(ui.mock.calls[0]![0]).toMatchObject({ text: expect.stringMatching(/右侧/), readOnly: true })
    speak('工作区目前的主题是深色还是浅色')
    await vi.waitFor(() => expect(ui).toHaveBeenCalledTimes(2))
    expect(run).not.toHaveBeenCalled()
  } finally {
    panel.dispose()
  }
})

it('keeps external sites and desktop controls out of client-only fallback during cloud review',async()=>{
  let speak!: (words:string,cloud?:string)=>void
  const run=vi.fn(async (text:string)=>text),plan=vi.fn(async()=> '["browser"]')
  const panel=new CommandController({startCommand(request,send) {
    speak=(text,cloud)=>send({...request,type:'utterance',text},async()=>cloud)
    return {ok:true,source:'cloud'}
  },cancel:vi.fn(),stop:vi.fn()},{run,dispose:vi.fn(),clientFocused:()=>true},vi.fn(),undefined,undefined,plan)
  try {
    panel.microphone()
    const external=['帮我打开谷歌浏览器','帮我打开百度网页','请在浏览器里打开知乎','帮我切换到微信','帮我关掉网易云音乐']
    for(const text of external) speak(text,text)
    await vi.waitFor(()=>expect(run.mock.calls.map(([text])=>text)).toEqual(external))
    speak('麻烦你把日历打开')
    await vi.waitFor(()=>expect(run.mock.calls.at(-1)?.[0]).toBe('麻烦你把日历打开'))
    expect(plan).not.toHaveBeenCalled()
  } finally { panel.dispose() }
})

it('starts a directed foreground preview without admitting ordinary trips and questions',()=>{
  const gate=new VoiceIntent()
  for(let i=0;i<6;i++) gate.level(.35)
  expect(gate.canStream('帮我调出定时',true)).toBe(true)
  for (const text of ['我要去超市','我想去图书馆','我想看看今天的天气','帮我看看验证码','我刚刚去过设置']) {
    expect(gate.canStream(text,true),text).toBe(false)
  }
})

it('keeps a preservation clause or readback separate from a retraction and reported conversation',()=>{
  for(const text of ['麻烦把正文里周三改成周五，别的照旧。','你帮我把这页左右两个小标题都念给我听一下。']){
    const intent=new VoiceIntent()
    for(let i=0;i<8;i++)intent.level(.6)
    expect(intent.canStream(text,true,()=>true),text).toBe(true)
    expect(intent.accept(text,0,undefined,true,undefined,true,()=>true),text).toBeTruthy()
  }
  for(const text of ['把正文改成秋天，别改了。','把正文改成秋天，别的照旧，等等别动。','我听他说把第三页标题改成东山']){
    expect(new VoiceIntent().accept(text,0,undefined,true,undefined,true,()=>true),text).toBeUndefined()
  }
})

it('keeps a named restriction or a locate-only request without accepting a full retraction',()=>{
  for(const words of [
    '打开左侧栏，下面那栏不用动',
    '大文件排在前面，别的限制别动',
    '帮我把当前卡片的高度改为235像素宽度别动',
    '把右边这两张的宽度调成跟左上角一样纵向不用动',
    '在右边打开的那些叶签里指下文件叶签在哪我自己找别点',
  ]){
    const intent=new VoiceIntent()
    for(let i=0;i<8;i++)intent.level(.6)
    expect(finalSpeechHint(words),words).toBeUndefined()
    expect(intent.canStream(words,true,()=>true),words).toBe(true)
    expect(intent.accept(words,0,undefined,true,undefined,true,()=>true),words).toBeTruthy()
    expect(intent.canStream(words,false,()=>true),words).toBe(false)
    for(const tail of ['，算了','，别动','，先别动','，不要操作','，不用改了']){
      const withdrawn=words+tail
      expect(intent.canStream(withdrawn,true,()=>true),withdrawn).toBe(false)
      expect(intent.accept(withdrawn,0,undefined,true,undefined,true,()=>true),withdrawn).toBeUndefined()
    }
  }
  for(const words of ['打开左侧栏，先别动','把当前卡片的高度改为235像素，别动','点一下文件页签，别点']){
    const intent=new VoiceIntent()
    for(let i=0;i<8;i++)intent.level(.6)
    expect(intent.canStream(words,true,()=>true),words).toBe(false)
    expect(intent.accept(words,0,undefined,true,undefined,true,()=>true),words).toBeUndefined()
  }
})

it('only admits a complete preservation qualification in a confirmed document',()=>{
  const intent=new VoiceIntent()
  for(let i=0;i<8;i++)intent.level(.6)
  const edit='请把正文里邮箱换成信箱，其他文字不用动。'
  expect(intent.canStream(edit,true,()=>true)).toBe(true)
  expect(intent.canStream(edit,false,()=>true)).toBe(false)
  expect(intent.canStream(edit,true,()=>false)).toBe(false)
  for(const text of [edit+'算了',edit+'等等',edit.replace('邮箱','密码'),edit.replace('其他文字',''),edit.replace('信箱','')])
    expect(intent.canStream(text,true,()=>true),text).toBe(false)
})

it('requires a complete preservation clause protecting a different document field',()=>{
  const intent=new VoiceIntent()
  for(let i=0;i<8;i++)intent.level(.6)
  const command='帮我将第四页左栏正文里的胶水换成胶带，'
  for(const tail of ['别把小标题给改了','别将图注也改了','不要把日期也换掉']){
    expect(intent.canStream(command+tail,true,()=>true),tail).toBe(true)
    expect(intent.canStream(command+tail,false,()=>true)).toBe(false)
  }
  for(const tail of ['别','别把正文改了','别把小标','别把小标题改了，算了','别把标题改了，打开文件','别把文件发出去'])
    expect(intent.canStream(command+tail,true,()=>true),tail).toBe(false)
})

it('keeps instructions attributed to another speaker outside client review', () => {
  for (const text of [
    '嗯，刚才小陈说右侧屏现在打开了什么呀',
    '之前，林经理跟我说去知识库只看表格',
    '小宋。问。插件里的几个工具各有什么用',
    '那位同事建议先把任务筛到已完成',
  ]) {
    const review=vi.fn(() => true)
    const intent=new VoiceIntent()
    for(let i=0; i<12; i++)intent.level(.6)
    expect(intent.canStream(text,true,review),text).toBe(false)
    expect(intent.accept(text,Date.now(),vi.fn(),true,undefined,true,review),text).toBeUndefined()
    expect(review).not.toHaveBeenCalled()
  }
})

it('streams a closed, deictic client prefix without admitting it as an operation or accepting arbitrary continuations', () => {
  const s = new VoiceIntent()
  for (let i = 0; i < 6; i++) s.level(0.7)
  const q = '我鼠标指着的这个按钮'
  expect(s.canStream(q, true, () => false)).toBe(true)
  expect(s.canStream('刚才你圈出来的那个', true, () => false)).toBe(true)
  for (const text of [q, '你刚才标出的这个图标']) {
    expect(s.canStream(text, false, () => false)).toBe(false)
  }
  for (const text of [
    q + '后面是验证码',
    '他叫我看' + q,
    '先别管' + q,
    '我鼠标刚动了一下',
    '那刚才你说的是什么',
    '要是' + q + '坏了咋办',
  ]) {
    expect(
      s.canStream(text, true, () => false),
      text,
    ).toBe(false)
  }
  expect(s.accept(q, 1000, undefined, false, undefined, true, () => false)).toBeUndefined()
})

it('suspends a quoted change before it can reach either the office or UI planner', () => {
  for (const text of [
    '先 Hold 住刚才那个筛选',
    'hold 一下表格里刚才改过的编号',
    '把类别筛成全局，前一个操作现在不算数了啊',
  ]) {
    expect(withdrawnRequest(text)).toBe(true)
    expect(interfaceVeto(text)).toBe(true)
    expect(workAdmission(text, 'spreadsheet')).toBe(false)
  }
  expect(withdrawnRequest('查一下 Holdings 的数量')).toBe(false)
  expect(withdrawnRequest('在备注输入前面的操作不算数了')).toBe(false)
})

it.each(['early', 'late', 'save', 'dependent', 'field-note', 'field-relative', 'lost-note'] as const)(
  'bounds recovery to an independently addressed queue item after a scope miss (%s)',
  async (when) => {
    const { UnresolvedWorkScope, UnappliedField } = await import('../src/main/quick-command/workspace-intent')
    const binding = { mode: 'presentation', sessionId: 'open', ownerAccountId: 'user', generation: 'v1' }
    let speak!: (text: string, tail?: Promise<void>) => void, fail!: () => void, release!: () => void
    const ready = new Promise<void>((resolve) => {
      fail = resolve
    })
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    const desktop = vi.fn(async () => '')
    const work = vi.fn(async (r: { text: string; readOnly?: boolean }) => {
      if (r.text.includes('茶园')) {
        await ready
        if (when === 'save' || when === 'lost-note') throw Error('回执未确认')
        if (when.startsWith('field-')) throw new UnappliedField('校验未通过，未写入')
        throw new UnresolvedWorkScope('未确认操作范围')
      }
      return 'ok'
    })
    const prepare = vi.fn()
    const panel = new CommandController(
      {
        startCommand(request, send) {
          speak = (text, tail) =>
            send({ ...request, type: 'utterance', text }, async () => {
              if (tail) await tail
              return text
            })
          return { ok: true, source: 'cloud' }
        },
        stop: vi.fn(),
        cancel: vi.fn(),
      },
      { clientFocused: () => true, run: desktop, dispose: vi.fn() },
      vi.fn(),
      undefined,
      undefined,
      undefined,
      { current: () => binding, run: work, prepare },
    )
    try {
      panel.microphone()
      speak('把第三页的标题改成茶园管理')
      await vi.waitFor(() => expect(work).toHaveBeenCalledTimes(1))
      speak(
        when === 'field-note' || when === 'lost-note' ? '给封面页加个备注写上带好工具' :
        when === 'field-relative' ? '给当前页加个备注写上带好工具' :
        when === 'dependent' ? '把这页的标题改成园艺实习' : '把第四页的标题改成园艺实习',
        when === 'late' ? pending : undefined,
      )
      if (when !== 'late') await vi.waitFor(() => expect(prepare).toHaveBeenCalledTimes(1))
      fail()
      await new Promise((r) => setTimeout(r, 10))
      release()
      await vi.waitFor(() => expect(work).toHaveBeenCalledTimes(2))
      expect(!!work.mock.calls[1]![0].readOnly).toBe(['dependent', 'save', 'field-relative', 'lost-note'].includes(when))
      expect(desktop).not.toHaveBeenCalled()
    } finally {
      fail()
      release()
      panel.dispose()
    }
  },
)
it('requires a fixed document and an absolute corroborated destination after an unresolved request', async () => {
  const { independentWork } = await import('../src/main/quick-command/workspace-intent')
  const binding = { mode: 'spreadsheet', sessionId: 'page', generation: 'v1', ownerAccountId: 'one' }
  const text = '把南郊区的到货量改成二十'
  const q = { binding, text, local: '把南郊区的到货量改成20。' }
  expect(independentWork(q, binding)).toBe(true)
  for (const a of [
    { ...q, readOnly: true },
    { ...q, local: q.local.replace('20', '21') },
    { ...q, local: q.local.replace('南', '北') },
    { ...q, observed: { at: 100, binding: { ...binding, generation: 'v2' } } },
    { ...q, binding: { ...binding, sessionId: 'elsewhere' } },
  ])
    expect(independentWork(a, binding)).toBe(false)
  for (const bad of [
    '把那里的到货量改成二十',
    '把南郊区的到货量再加五',
    '把上一行的到货量改成七',
    '只读一下南郊区的到货量',
    '把南郊区的到货量改成二十然后再关掉窗口',
  ])
    expect(independentWork({ binding, text: bad, local: bad }, binding)).toBe(false)
})

it.each(['question', 'typed-question', 'failed-save', 'qualified', 'other-operand', 'read-late'] as const)(
  'keeps independent, complete commands after a nonmutating lookup failure only %s',
  async (mode) => {
    const { UnansweredRead } = await import('../src/main/quick-command/workspace-intent')
    const binding = { mode: 'spreadsheet', sessionId: 'd', generation: '19', ownerAccountId: 'u' }
    let speak!: (s: string, b?: string, delay?: Promise<void>) => void, stop!: () => void, go!: () => void
    const wait = new Promise<void>((resolve) => (stop = resolve))
    const later = new Promise<void>((resolve) => (go = resolve))
    const desktop = vi.fn(async () => '')
    const work = vi.fn(async (r: { text: string; readOnly?: boolean }) => {
      if (r.text.includes('平均')) {
        if (mode === 'typed-question') expect(r.readOnly).toBe(true)
        await wait
        throw mode === 'failed-save' ? Error('编辑状态变化') : new UnansweredRead('没有匹配的范围')
      }
      return 'ok'
    })
    const prepare = vi.fn()
    const panel = new CommandController(
      {
        startCommand(req, send) {
          speak = (text, other, delay) =>
            send({ ...req, type: 'utterance', text }, async () => {
              await delay
              return other ?? text
            })
          return { ok: true, source: 'cloud' }
        },
        stop: vi.fn(),
        cancel: vi.fn(),
      },
      { clientFocused: () => true, run: desktop, dispose: vi.fn() },
      vi.fn(),
      undefined,
      undefined,
      undefined,
      { current: () => binding, run: work, prepare },
    )
    try {
      panel.microphone()
      speak(mode === 'typed-question' ? '统计下所有小组的人数平均是多少' : '确认一下生产部门的平均人数是多少')
      await vi.waitFor(() => expect(work).toHaveBeenCalledTimes(1))
      const s = '把码头和船坞的用工人数各加两人'
      speak(
        mode === 'qualified' ? '再把码头和船坞的用工人数各加两人' : s,
        mode === 'other-operand' ? s.replace('两人', '三人') : undefined,
        mode === 'read-late' ? later : undefined,
      )
      if (mode !== 'read-late') await vi.waitFor(() => expect(prepare).toHaveBeenCalled())
      stop()
      await new Promise((r) => setTimeout(r, 10))
      go()
      await vi.waitFor(() => expect(work).toHaveBeenCalledTimes(2))
      expect(!!work.mock.calls[1]![0].readOnly).toBe(mode !== 'question' && mode !== 'typed-question' && mode !== 'read-late')
      expect(desktop).not.toHaveBeenCalled()
    } finally {
      go()
      stop()
      panel.dispose()
    }
  },
)

it('does not accept a second operation, private content or an indirect reference as page text', async () => {
  const { inspectionProof, deckCheck } = await import('../src/main/quick-command/editor-inspection')
  expect(inspectionProof('查一下当前页所有文字')).toMatch(/^presentation:/)
  for (const phrase of [
    '检查一下第四页所有文字顺便发给小张',
    '昨天同事说读一下第一页内容',
    '看下第二页的标题是不是密码',
    '第二页是不是要把这些内容改了',
    '核对封面主标题然后打开设置',
    '先别查第三页所有内容',
    '看看第二页右栏的备注正文内容',
    '核对一下这页标题是不是需要改成秋季班',
  ]) {
    expect(deckCheck(phrase), phrase).toBeUndefined()
  }
})

it('resolves an end-relative list position only in a verified unchanged presentation with an absolute page and agreed copy', async () => {
  const { independentWork } = await import('../src/main/quick-command/workspace-intent')
  const binding = { mode: 'presentation', ownerAccountId: 'u', generation: 'g', sessionId: 's' }
  const text = '请把第四页最后一条换成备好32箱物资'
  const req = { binding, text, local: '第四页最后一条换成备好三十二箱物资' }
  expect(independentWork(req, binding)).toBe(false)
  expect(independentWork(req, binding, false, true)).toBe(true)
  for (const q of [
    { ...req, readOnly: true },
    { ...req, local: req.local.replace('十二', '十') },
    { ...req, local: text.replace('第四', '第二') },
    { ...req, local: '这页最后一条改成备好32箱物资', text: '这页最后一条改成备好32箱物资' },
  ])
    expect(independentWork(q, binding, false, true)).toBe(false)
})

it('gives a paired slide creation contract priority over navigation on both readings', async () => {
  const binding = { mode: 'presentation', ownerAccountId: 'one', sessionId: 'dd', generation: '1' }
  const run = vi.fn(async (_request: { text: string }) => 'ok'),
    ui = vi.fn(async () => 'ok'),
    desktop = vi.fn(async () => '')
  const text = '请做三页易方达模板演示文稿主题是港湾志愿者培训'
  let say!: () => void
  const c = new CommandController(
    {
      startCommand(req, send) {
        say = () =>
          send(
            { ...req, type: 'utterance', text: '给我做三业一方达模板演饰文稿，主题是港湾志愿者培训' },
            async () => text,
          )
        return { ok: true, source: 'cloud' }
      },
      stop: vi.fn(),
      cancel: vi.fn(),
    },
    { clientFocused: () => true, run: desktop, dispose: vi.fn() },
    vi.fn(),
    undefined,
    undefined,
    undefined,
    { current: () => binding, run },
    { run: ui },
  )
  try {
    c.microphone()
    say()
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
    expect(run.mock.calls[0]?.[0]).toMatchObject({ text, binding })
    expect(ui).not.toHaveBeenCalled()
    expect(desktop).not.toHaveBeenCalled()
  } finally {
    c.dispose()
  }
})

it('only resumes absolute native style changes after confirmed read failures, never after a failed save', async () => {
  const { independentWork, clearQuestion } = await import('../src/main/quick-command/workspace-intent')
  const binding = { mode: 'presentation', sessionId: 'q', generation: '17', ownerAccountId: 'u' }
  const prompt = '看一下第二页的备注内容'
  expect(clearQuestion({ text: prompt, local: prompt, binding, readOnly: true })).toBe(true)
  const command = '把第三页的左栏小标题加粗'
  const eligible = (text: string, local = text, question = true) =>
    independentWork({ binding, text, local }, binding, question)
  expect(eligible(command)).toBe(true)
  expect(eligible(command, command, false)).toBe(false)
  expect(eligible(command, command.replace('左', '右'))).toBe(false)
  expect(eligible('把这页的左栏小标题加粗')).toBe(false)
  expect(eligible('把第三页的左栏小标题字号调大一点')).toBe(false)
  expect(eligible('按照刚才的样式把第三页的左栏小标题加粗')).toBe(false)
})

it('does not let a finished first step make an unfinished continuation executable', () => {
  for (const words of ['打开定时任务然后。','进入应用之后再','点击已完成按钮，再搜', '打开插件中心，点一下，',
    '进入插件中心选中','打开知识库，接着切到。','打开定时任务，点已暂停，然后告诉我','打开定时任务，再点击']) {
    const gate = new VoiceIntent(), ignored = vi.fn(), review = vi.fn(() => true)
    for (let i=0;i<6;i++) gate.level(.55)
    expect(gate.accept(words,1000,ignored,true,undefined,true,review),words).toBeUndefined()
    expect(ignored).toHaveBeenCalledWith(expect.stringContaining('没听完整'))
    expect(review).not.toHaveBeenCalled()
  }
  for (const words of ['打开会话搜索','打开定时任务然后点击已完成标签','打开插件中心点击技能标签搜索翻译',
    '在输入框中输入打开定时任务然后','搜索九点','点击已暂停按钮然后告诉我有几条']) {
    const gate = new VoiceIntent()
    for (let i=0;i<6;i++) gate.level(.55)
    expect(gate.accept(words,1000,undefined,true,undefined,true,()=>true),words).toBe(words)
  }
})
