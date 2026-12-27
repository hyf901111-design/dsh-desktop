import {expect, it} from 'vitest'
import {pageReview, samePageRequest} from '../src/main/quick-command/choice-confirmation'
import {pairedFilterRequest} from '../src/main/quick-command/interface-form'
import {headerWitness, tableRequest} from '../src/main/quick-command/table-request'
import {spokenNavigation} from '../src/shared/spoken-navigation'

it('requires a matching destination and a direct request to go there after a statement of intent',()=>{
  for (const [page,target] of [['表格','spreadsheet'],['演示文稿','presentation'],['工作首页','home'],['知识库','knowledge']] as const){
    for(const text of [
      '嘿，搭档。我得用'+page+'了，从这儿帮我切过去。',
      '我得回'+page+'，快点给我转过去。',
      '我现在要用'+page+'，你切到那儿去。',
    ]){
      const peer=text.replace(/[。，]/gu,'').replace('那儿去','那去')
      expect(pageReview(text),text).toBe(true)
      expect(samePageRequest(text,peer)?.route.target,text).toBe(target)
      expect(samePageRequest(peer,text)?.route.target,text).toBe(target)
      expect(samePageRequest(text,peer.replace(page,'笔记'))).toBeUndefined()
      for(const missed of [peer.replace(page,page+'那份报告'),peer+'吗',
        peer+'你先别切',peer+'再打开聊天','他跟我说'+peer,'明天'+peer,peer.slice(0,-1),peer.replace('我','他')]){
        expect(samePageRequest(text,missed),missed).toBeUndefined()
        expect(samePageRequest(missed,missed),missed).toBeUndefined()
      }
    }
    expect(pageReview('我要用'+page+'帮我切过去')).toBe(false)
    for(const remark of ['我得回'+page,'我现在要用'+page+'了','我明天要用'+page+'你切到那儿去',
      '我得用'+page+'了从那边给小张转过去','我得用'+page+'你切到哪儿去了']){
      expect(pageReview(remark),remark).toBe(false)
    }
  }
})

it('keeps the entire named page and directional suffix ahead of list filters',()=>{
  for(const [page,target] of [['笔记','note'],['知识库','knowledge'],['研究看板','research'],['定时任务','scheduled']] as const){
    const a='快，帮我切换到'+page+'那儿去。'
    const b='快帮我切换到'+page+'那去'
    expect(pageReview(a)).toBe(true)
    expect(samePageRequest(a,b)?.route.target).toBe(target)
    for(const other of [b+'吗',b+'？',b+'再打开聊天','别'+b,'他说'+b,b.replace(page,'首页'),b.replace('快','')]){
      expect(samePageRequest(a,other),other).toBeUndefined()
    }
  }
  const open='去把插件中心点开现在就做'
  const peer='去吧，插件中心点开，现在就做。'
  expect(samePageRequest(open,peer)?.route.target).toBe('plugin')
  expect(samePageRequest(peer,peer)).toBeUndefined()
  expect(samePageRequest(open,open+'算了')).toBeUndefined()
  expect(spokenNavigation('请搭把手，把右边和左边的边栏都展开一下。')).toEqual(['打开右侧栏','打开左侧栏'])
  expect(spokenNavigation('请搭把手，把右边和左边的边栏都别展开。')).toBeUndefined()
})

it('does not infer a reset or selection from a query, a single witness or a different field',()=>{
  const clear='麻烦把搜索框里的字清空'
  const heard=clear.replace('字清','知青')
  for(const mode of ['scheduled','integrations']){
    expect(pairedFilterRequest(clear,heard,mode)).toBe('清空搜索词')
    expect(pairedFilterRequest(heard,clear,mode)).toBe('清空搜索词')
    for(const bad of ['搜索知青','把知青填进搜索框',heard+'吗',heard+'不要了',heard+'再清空任务',heard.replace('搜索','检索')]){
      expect(pairedFilterRequest(clear,bad,mode),bad).toBeUndefined()
    }
    expect(pairedFilterRequest(heard,heard,mode)).toBeUndefined()
  }
  expect(pairedFilterRequest(clear,heard,'spreadsheet')).toBeUndefined()
  const select='麻烦把任务的状态选成已开启给我看下'
  const both='我想看到所有任务，状态选全部，类型也选全部类型吧'
  expect(pairedFilterRequest(select,select.replace('的','').replace('看下','看一下'),'scheduled')).toBe('把任务状态切换到已开启')
  expect(pairedFilterRequest(both,both+'？','scheduled')).toBe('状态选全部，类型选全部类型')
  for(const a of [select,both]){
    expect(pairedFilterRequest(a,a,'integrations')).toBeUndefined()
    for(const bad of [a+'再删掉',a.replace('状态','类型'),a+'并搜索文件','不要'+a])
      expect(pairedFilterRequest(a,bad,'scheduled')).toBeUndefined()
  }
})

it('requires literal old and new names and an explicit column rename in an independent reading',()=>{
  const label='把表格里到货量这一列的名字改成每日到货量'
  const parsed=tableRequest(label)
  expect(parsed).toMatchObject({kind:'label',axis:'column',target:'到货量',value:'每日到货量'})
  const heard=label.replace('把','发').replace('列','例')
  expect(headerWitness(heard,parsed)).toBe(parsed)
  expect(headerWitness(heard,tableRequest(heard))).toBeUndefined()
  for(const other of [heard+'吗',heard+'然后发出去',heard.replace('每日','当日'),heard.replace('例','行'),
    heard.replace('到货','到获'),heard.replace('的名字',''),heard.replace('改成','改为'),'别'+heard])
    expect(headerWitness(other,parsed),other).toBeUndefined()
})

it('requires the whole object marker, public page and matching imperative on independent readings',()=>{
  for(const [page,target] of [['插件中心','plugin'],['知识库','knowledge'],['研究看板','research']] as const){
    const literal='你赶紧去把'+page+'给我打开吧'
    const other=literal.replace('去把','去吧')
    expect(pageReview(other)).toBe(true)
    expect(samePageRequest(literal,other+'。')?.route.target).toBe(target)
    expect(samePageRequest(other,literal)?.exact).toBe(literal)
    for(const text of [other,other+'？',literal+'吗','他说'+literal,'暂时不要'+literal,literal+'然后打开笔记',
        literal.replace(page,'首页'),literal.replace('赶紧',''),literal.replace('打开','重命名')])
      expect(samePageRequest(text,other),text).toBeUndefined()
  }
})

it('binds a named choice inside one visible selector without treating adjacent items as tabs',async()=>{
  const {controlIntent,pairedControl}=await import('../src/main/quick-command/interface-activation')
  const {fixedChoice}=await import('../src/main/quick-command/choice-confirmation')
  const {interfaceFields}=await import('../src/shared/command-interface')
  for(const [field,name] of [['category','插件中心'],['library','知识库']] as const){
    const role=field==='category'?'分类':'页签'
    for(const [id,label] of Object.entries(interfaceFields[field])){
      const choice={names:[field+'.'+id],area:'center'}
      const lines=[
        '请搭档赶紧把'+role+'里'+label+'那个给我点开。',
        '哎，快把'+name+'的'+role+'里叫'+label+'的那个给我点开！',
        '你赶紧在'+role+'里把'+label+'给选上。',
        '帮我把'+role+'里那个叫'+label+'的点选中吧，现在就做。',
        '快，在'+name+role+'里把'+label+'给选中。',
        '帮我在'+name+role+'里把'+label+'给我点开。',
        '请把'+name+role+'里'+label+'那个点一下。',
        role+'那块儿给选'+label+'。',
        role+'这里现在选那个'+label+'吧。',
        role+'那一排点'+label+'，你替我按一下。',
        role+'那儿，就点'+label+'吧，帮我切一下。'
      ]
      for(const line of lines){
        expect(controlIntent(line),line).toEqual(choice)
        expect(fixedChoice(line),line).toBe(true)
      }
      const exact='快在'+name+role+'里把'+label+'给选中'
      const heard=exact.replace('快在','快载')+'。'
      expect(controlIntent(heard)).toBeUndefined()
      expect(pairedControl(exact,heard)).toBe(exact)
      expect(pairedControl(heard,exact)).toBe(exact)
      for(const other of [heard.replace('载','再'),heard+'吗',heard.replace('里','中'),
        '不'+heard,heard.replace(label+'给','那个给'),heard.replace('给选中','给点开'),heard+'先等等']){
        expect(pairedControl(exact,other),other).toBeUndefined()
      }
      for(const bad of ['那块儿叫'+label,'这里我想选'+label,'那一排我想选'+label+'，你替我按一下','里叫'+label+'的那个','里叫'+label+'的文件给我点开',
        '里叫'+label+'的那个给我点开吗','里'+label+'那个给我点开再搜索合同','那一排我想选'+label+'你替我按第二个',
        '那儿就点'+label+'吧帮我切一下页面','里'+label+'那个别点开','里叫'+label+'的那个给我点开，算了']){
        expect(controlIntent(role+bad),bad).toBeUndefined()
      }
      const words=lines[1]!.slice(0,-1)
      for(const bad of ['他说'+words,'先别'+words,words+'？',words+'但不要切换',words.replace('叫','不是叫'),
          words.replace(name,field==='category'?'知识库':'插件中心'),words.replace('那个','旁边那个')]){
        expect(controlIntent(bad),bad).toBeUndefined()
        expect(pairedControl(words,bad),bad).toBeUndefined()
      }
    }
  }
  for(const conflict of ['分类那一排我想选文件资料，你替我按一下','把分类里叫已暂停的那个给我点开',
    '分类里应用插件那个给我点开','在右侧标签里把经验记忆给选上','把应用分类里叫插件的那个给我点开',
    '把标签里叫经验记忆的那个给我点开再选文件资料','替我把分类里的第一项点开']){
    expect(controlIntent(conflict),conflict).toBeUndefined()
  }
})

it('binds a spoken category to its own list and requires duplicate words for disputed punctuation',async()=>{
  const {pairedControl,controlIntent}=await import('../src/main/quick-command/interface-activation')
  const {publicTabPair}=await import('../src/main/quick-command/choice-sequence')
  for(const [label,value] of [['技能','skills'],['应用','apps']] as const){
    const tab='帮我把分类里那个'+label+'点开吧'
    const request='快，分类那里我要看'+label+'这一类'
    const step='我这会儿就去插件中心，然后点'+label+'那类'
    expect(controlIntent(request)).toEqual({names:['category.'+value],area:'center'})
    expect(pairedControl(tab,tab+'？')).toBe(tab)
    expect(publicTabPair(step)).toEqual({go:'plugin',change:{field:'category',value}})
    for(const suffix of ['有多少个','行不行','，算了','但别点','还是别开了']){
      expect(controlIntent(request+suffix)).toBeUndefined()
      expect(publicTabPair(step+suffix)).toBeFalsy()
      expect(pairedControl(tab,tab+suffix+'？')).toBeUndefined()
    }
    for(const other of [tab.replace(label,'插件'),tab.replace('分类','文件夹'),'别'+tab,'他说'+tab,tab+'？'])
      expect(pairedControl(other,tab+'？')).toBeUndefined()
    for(const denied of ['我等会儿就去','如果我现在就去','他说我现在就去','我刚才去过'])
      expect(publicTabPair(step.replace('我这会儿就去',denied))).toBeFalsy()
    expect(publicTabPair(step.replace('插件中心','定时任务'))).toBeFalsy()
    expect(controlIntent(request.replace('分类','知识库分类'))).toBeUndefined()
  }
})

it('binds fronted public labels and status selections to the stated selector only', async()=>{
  const {controlIntent}=await import('../src/main/quick-command/interface-activation')
  const {fixedChoice,fixedTaskFilters}=await import('../src/main/quick-command/choice-confirmation')
  const {literalFilter}=await import('../src/main/quick-command/interface-form')
  const {interfaceFields}=await import('../src/shared/command-interface')
  for(const field of ['category','library','status'] as const){
    for(const [id,label] of Object.entries(interfaceFields[field])){
      const lines=field==='status' ? [
        '嘿，帮我把任务状态里'+label+'那个给勾上呗。',
        '来，把任务状态里那个'+label+'给选上',
        '在状态里面把'+label+'帮我选中'
      ] : [
        '快，'+label+'那个标签帮我点开。',
        label+'这一个选项卡，替我选中吧',
        ...(field==='category' ? ['快插件中心的分类直接给我点'+label,'请在插件中心的类别给我点开'+label] : [])
      ]
      for(const line of lines){
        if(field==='status'){
          expect(literalFilter(line),line).toEqual({field,id})
          expect(fixedTaskFilters(line),line).toBe(true)
        }else{
          expect(controlIntent(line),line).toEqual({names:[field+'.'+id],area:'center'})
          expect(fixedChoice(line),line).toBe(true)
        }
        const words=line.replace(/[。吧呗]+$/u,'')
        for(const bad of [words+'吗',words+'，算了',words+'再点第一行','我说'+line,'别'+line,words+'下次再弄',line.replace(label,label+'的任务'),words+'？']){
          expect(controlIntent(bad),bad).toBeUndefined()
          expect(fixedTaskFilters(bad),bad).toBe(false)
        }
      }
    }
  }
  for(const bad of ['知识库的分类直接给我点应用','插件中心的分类直接给我点文件资料','文件资料那个标签帮我点开后取消','我把任务状态里的那个任务给勾上','给已暂停任务勾上','把任务状态里已开启那个给取消勾选','把状态里已开启那个给关了','任务状态里那条任务帮我开启']){
    expect(controlIntent(bad),bad).toBeUndefined()
    expect(literalFilter(bad),bad).toBeFalsy()
  }
})
