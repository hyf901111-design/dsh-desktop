import {expect, it} from 'vitest'
import {pageReview, samePageRequest} from '../src/main/quick-command/choice-confirmation'
import {pairedFilterRequest} from '../src/main/quick-command/interface-form'
import {headerWitness, tableRequest} from '../src/main/quick-command/table-request'
import {spokenNavigation} from '../src/shared/spoken-navigation'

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
