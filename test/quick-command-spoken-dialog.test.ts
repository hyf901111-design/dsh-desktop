import { expect, it } from 'vitest'
import { clientCommands, type ClientList } from '../src/shared/command-navigation'

const targets = (text: string, owner?: ClientList) =>
  clientCommands(text, true, owner)?.map(step => step.target)

it('accepts polite requests at either end and object-first commands across panels', () => {
  for (const [description, panel] of [['下边那块工具栏','bottom'], ['右手边的栏','right'], ['左边那个导航栏','left']]) {
    for (const [verb, open] of [['拉出来',true], ['合上',false], ['收回去',false], ['展开',true]] as const) {
      for (const request of [
        '能不能帮我'+verb+description+'呀？',
        '把'+description+'给我'+verb+'一下，行吗？',
        '麻烦你，'+description+'再'+verb+'吧。',
      ]) {
        expect(targets(request),request).toEqual([{kind:'panel',panel,open}])
        expect(clientCommands(request,false)).toBeUndefined()
      }
    }
  }
})

it('resolves the full sequence including a newly owned list and a change of mode', () => {
  expect(targets('我想切回到幻灯片模式，再列出我近期编辑过的项目，然后把最后一份打开看看')).toEqual([
    'presentation', {kind:'recent-projects'}, {kind:'pick',list:'projects',position:-1}
  ])
  expect(targets('先去探索里看看，接下来帮我换到主题和壁纸，再把探索菜单收掉')).toEqual([
    {kind:'explore',page:'quick'}, {kind:'explore',page:'wallpapers'}, {kind:'explore',page:'close'}
  ])
  expect(targets('先切到电子表模式，接着帮我看看右侧栏里的文件列表')).toEqual([
    'spreadsheet', {kind:'tab',tab:'files'}
  ])
  expect(targets('把左侧的对话列表改成按时间先后排列吧')).toEqual([{kind:'order',recent:true}])
  expect(targets('帮我把会话按项目归类')).toEqual([{kind:'order',recent:false}])
})

it('keeps query whitespace, action words and the exact owner in spoken follow-ups', () => {
  const query = 'Q3  开启研究 A'
  expect(targets('能不能查找关于'+query+'的那次对话吗？')).toEqual([{kind:'search',query}])
  expect(targets('在历史聊天记录里搜一搜打开笔记打开表格')).toEqual([{kind:'search',query:'打开笔记打开表格'}])
  expect(targets('帮我把对话搜索框调出来，再把搜索框关上')).toEqual([
    {kind:'search',query:''}, {kind:'close-search'}
  ])
  const owner = {list:'search',query} as const
  expect(targets('第三条，点开看看', owner)).toEqual([{kind:'pick',position:3,...owner}])
  expect(targets('第三条，点开看看')).toBeUndefined()
  expect(targets('先回到主界面')).toEqual(['home'])
  expect(targets('先去主界面，然后把第三条点开', owner)).toBeUndefined()
  expect(targets('打开第二个项目', owner)).toBeUndefined()
})

it('requires a creation instruction with explicit blank intent to create a document', () => {
  expect(targets('先切回投研看板，再帮我新开一份空白的演示稿')).toEqual([
    'research', {kind:'blank',app:'presentation'}
  ])
  expect(targets('劳驾，来一张空表')).toEqual([{kind:'blank',app:'spreadsheet'}])
  expect(targets('帮我建一篇笔记')).toEqual(['note'])
  expect(targets('我想建个新的应用')).toEqual([{kind:'factory',page:'app-factory'}])
  expect(targets('给我开个新会话吧')).toEqual([{kind:'new-session'}])
})

it('keeps screen numbers separate from list positions', () => {
  expect(targets('给屏幕上所有可点击的地方标上序号')).toEqual([{kind:'numbers',value:'show'}])
  expect(targets('帮我选十三号那个按钮',{list:'projects'})).toEqual([{kind:'numbers',value:13}])
  expect(targets('把屏幕上的序号收掉')).toEqual([{kind:'numbers',value:'hide'}])
  expect(targets('编号')).toBeUndefined()
  expect(targets('点击编号0')).toBeUndefined()
})

it.each([
  '上次叫你打开笔记的时候你没听见', '旁边的人说能不能把右手边的栏给我收一下',
  '能告诉我怎么进入笔记本吗？', '我想先问问怎么点开右侧面板', '显示编号吗？',
  '把左边关掉，不对，等一等', '投研看板', '要是打开设置会发生什么', '右边那个我还没想好',
  '我刚才说的是打开搜索框', '打开左边的栏，然后改密码', '看到他帮我新建空白笔记',
  '回到主界面并提交申请', '进入浏览器，再把这个转发给同事', '帮我输入“新建一份空白的表格”',
  '查找关于Q3的会话，接着删除最旧的一条', '切回研究看板，再去一个不存在的地方',
  '在聊天记录里找一下开会然后打开设置', '能帮我打开设置吗，然后关掉吗', '我想看的是标题为打开浏览器的笔记', '这个月还有多少额度你知道吗',
])('rejects the whole ambiguous, withdrawn, or unsafe utterance %s', text => {
  expect(targets(text,{list:'projects'})).toBeUndefined()
})
