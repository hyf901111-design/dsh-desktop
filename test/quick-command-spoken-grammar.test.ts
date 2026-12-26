import { expect, it } from 'vitest'
import { clientCommands } from '../src/shared/command-navigation'

const targets = (words: string) => clientCommands(words,true)?.map(step=>step.target)

it('composes presentation fillers, chained movement verbs and app descriptions without guessing a file',()=>{
  for(const [noun,app] of [['做投研的工作台','research'],['制表的工具','spreadsheet'],['做演示的页面','presentation'],['写笔记的工具','note']]) {
    for(const verb of ['切到','带我去瞧一眼','给我转过去看看','跳到','进到']) {
      for (const intro of ['这一回，','另外，麻烦你','我有点事要处理，帮我','收尾了，现在']) {
        const text=intro+verb+noun+'吧'
        expect.soft(targets(text),text).toEqual([app])
        expect(clientCommands(text,false)).toBeUndefined()
      }
    }
  }
  for (const [label,target] of [['设置窗口',{kind:'settings',open:false}],['探索面板',{kind:'explore',page:'close'}]] as const) {
    for (const verb of ['先从'+label+'退出来','退出这个'+label,'把'+label+'关掉了吧']) {
      expect.soft(targets(verb),verb).toEqual([target])
    }
  }
  for(const unsafe of ['他刚才提到','老板要我','下班之后','会议上我们在讨论','是不是','他告诉我','我已经','我准备明天','文档里写着','听见你说']) {
    const text=unsafe+'，带我去瞧一眼写笔记的工具'
    expect(targets(text),text).toBeUndefined()
  }
})

it('keeps a blank request intact beside a separate statement of who will fill it',()=>{
  for (const [noun,app] of [['表格','spreadsheet'],['看板','research'],['演示文稿','presentation'],['笔记','note']]) {
    for (const suffix of ['，内容我来填','我自己来写内容','，咱们从头做起','，数据我自己录入']) {
      const words='另外，帮我再起个空白的'+noun+suffix
      expect.soft(targets(words),words).toEqual([{kind:'blank',app}])
    }
    for (const tail of ['，然后填内容','，先拷贝旧数据','，发给我自己','，替我录入数据','，发给他','，我来填，帮我导出']) {
      expect(targets('开一份空白的'+noun+tail)).toBeUndefined()
    }
  }
})
it('independently varies pauses, direction, word order and speaker address', () => {
  for (const [label,panel] of [['左侧的导航菜单','left'],['下边那条工具栏','bottom'],['右手边这个面板','right']]) {
    for (const verb of ['拉出来','展开来','调出来','显示出来','收回去','合上','折叠起来','藏起来']) {
      const open = /拉|展|调|显/u.test(verb)
      for (const request of [
        '帮我'+verb+'，'+label+'吧',
        label+'啊，先给我'+verb+'一下',
        label+'，你能帮我把它'+verb+'吗？',
        '麻烦把'+label+'再'+verb+'呗',
      ]) {
        expect.soft(targets(request),request).toEqual([{kind:'panel',panel,open}])
        expect(clientCommands(request,false)).toBeUndefined()
      }
    }
  }
})

it('keeps movement and viewing attached to a known object', () => {
  for (const [label,target] of [['笔记本','note'],['工作表','spreadsheet'],['幻灯片','presentation']]) {
    for (const request of [
      '我想去'+label+'那边瞧一眼',
      label+'呢，能不能帮我切过去',
      '带我到'+label+'里面逛逛吧',
      '请帮我，跳到，'+label+'这个页面',
      label+'，给我看一下吧',
    ]) expect.soft(targets(request),request).toEqual([target])
  }
  expect(targets('我想去研究看板那边瞅一眼，然后把下面的工具栏收回去，再去笔记里看看')).toEqual([
    'research',{kind:'panel',panel:'bottom',open:false},'note'
  ])
})

it('requires an imperative pointing to the same built-in destination as a spoken intention',()=>{
  for(const [page,to] of [['表格','spreadsheet'],['笔记','note'],['演示文稿','presentation'],['知识库','knowledge'],['研究看板','research']]){
    for(const text of ['这会儿我要用'+page+'，直接帮我切过去。','我现在想用'+page+'应用帮我跳过去',
      '去把'+page+'那个打开，顺便给我拉出来呗','此刻，我得用'+page+'，请切换过去']){
      expect(targets(text),text).toEqual([to])
      expect(clientCommands(text,false),text).toBeUndefined()
    }
    for(const other of ['帮我把'+page+'那份报告打开','我明天要用'+page+'，帮我切过去',
      '同事说这会我要用'+page+'直接帮我切过去','我要用'+page+'处理报销，直接帮我切过去',
      '我要用'+page+'，不用切过去','这会儿我要用'+page+'，帮我切过去吗？','这会我要用'+page+'，先别切过去',
      '去把'+page+'那个打开，顺便帮我把文件拉出来','我要用'+page+'，帮我切过去，算了',
      '去把'+page+'那个打开，顺便给我拉出来先等等']){
      expect(targets(other),other).toBeUndefined()
    }
  }
})

it('keeps stated personal intent distinct from an added document operation',()=>{
  for(const [page,target] of [['笔记','note'],['表格','spreadsheet'],['研究看板','research'],['图像工厂','image-factory']]){
    for(const text of ['帮我赶紧去'+page+'里看看，现在就做','去把'+page+'打开，我要整理下思路',
      '先将'+page+'页面调出来我需要梳理一下想法','请进'+page+'里面看一眼马上进去']){
      expect(targets(text),text).toEqual([target])
      expect(clientCommands(text,false),text).toBeUndefined()
      for(const extra of ['吗？','，先别动','，把标题发给他','，然后把那份表调出来']){
        expect(targets(text+extra),text+extra).not.toEqual([target])
      }
    }
    for(const phrase of ['有人说去把'+page+'打开，我要整理下思路','把'+page+'那份文件打开我要整理思路',
      '帮我去'+page+'里看看余额，现在就做','去把'+page+'打开，我要整理下第二页'])
      expect(targets(phrase),phrase).toBeUndefined()
  }
})

it('binds an urgent final aside only to a complete request to enter one workspace',()=>{
 for(const [page,target] of [['研究看板','research'],['插件中心','plugin'],['定时任务','scheduled'],['知识库','knowledge']] as const){
  for(const word of ['麻烦你去','帮我转到','请进入','带我打开']){
   const speech=word+page+'看一眼，现在就弄。'
   expect(targets(speech),speech).toEqual([target])
  }
  for(const ask of ['别帮我','有人说帮我','刚才我说请','请问怎么','如果你愿意就帮我']){
   expect(targets(ask+'去'+page+'看看现在就弄')).toBeUndefined()
  }
  for(const tail of ['看看现在就弄吗？','看看现在就弄完发给他','看看，先别进去','搜一下采购','现在就做，不用了']){
   const speech='帮我去'+page+tail
   expect(targets(speech),speech).toBeUndefined()
  }
 }
})

it('accepts opening directly to a named workspace without guessing places, titles or follow-ups',()=>{
  for(const [page,target] of [['研究看板','research'],['插件中心','plugin'],['定时任务','scheduled'],['知识库','knowledge']]){
    for(const ask of ['哎，现在给我','诶，直接','帮我','麻烦你再']){
      const speech=ask+'开到'+page+'呗。'
      expect.soft(targets(speech),speech).toEqual([target])
    }
    for(const frame of ['车开到','先别开到','听说开到','我刚才说开到','请问怎么开到']){
      expect.soft(targets(frame+page)).toBeUndefined()
    }
  }
  for(const speech of ['开到笔记','开到表格第三页','直接开到插件中心升级插件','开到图像工厂吗？','开到知识库站','把页面开到聊天里发给同事']){
    expect.soft(targets(speech),speech).toBeUndefined()
  }
})

it('requires an action and resolves all clauses including the last one', () => {
  for (const text of [
    '右面那条侧边栏', '右侧的面板，我刚才让你展开了吗', '别把下方那条工具栏收回去',
    '把左边那一栏折叠起来，算了，先别动', '这个笔记本好用吗', '考虑一下再打开表格',
    '去工作表里看看，再发给别人', '麻烦调出对话搜索，然后我还没想好', '帮我看一下左边，然后',
    '麻烦你把设置调出来，打开', '把设置拉出来，关掉', '我说的是把它涵盖进去', '记住我这句指令，帮我打开首页',
  ]) expect.soft(targets(text),text).toBeUndefined()
  expect(targets('帮我查找关于产品  Q2 A的对话')).toEqual([{kind:'search',query:'产品  Q2 A'}])
})

it('binds separated locations, numbered controls and explicit creation verbs', () => {
  expect(targets('右手边那个面板，切到文件')).toEqual([{kind:'tab',tab:'files'}])
  expect(targets('在右边栏里，帮我打开知识库那一页')).toEqual([{kind:'tab',tab:'knowledge'}])
  expect(targets('空白笔记，帮我建一篇')).toEqual([{kind:'blank',app:'note'}])
  expect(targets('表格，给我开张空白的')).toEqual([{kind:'blank',app:'spreadsheet'}])
  expect(targets('八号那个，点一下吧')).toEqual([{kind:'numbers',value:8}])
  expect(targets('在聊天记录里搜季度分析，关掉')).toBeUndefined()
})

it('separates named blank creation, shorthand on a welcome screen, and viewing existing files', () => {
  for (const text of ['来份空白的','请给我开一个空白的吧','在这里新建一份空白的','帮我起个空的','再建张空白文档']) {
    expect(targets(text),text).toEqual([{kind:'blank',app:'current'}])
    expect(clientCommands(text,false)).toBeUndefined()
  }
  expect(targets('切到笔记，接着给我起草一篇空白的')).toEqual(['note',{kind:'blank',app:'current'}])
  for (const [label,app] of [['笔记','note'],['研究看板','research'],['工作簿','spreadsheet'],['幻灯片','presentation']]) {
    for (const template of ['建一份空白的','起草篇空白','帮我起一套空白','开个空的','新开一本空白']) {
      expect(targets(template+label),template+label).toEqual([{kind:'blank',app}])
    }
    for (const template of ['看看','帮我打开','找找之前那份','去','点开']) {
      expect(targets(template+'空白'+label)?.some(item=>typeof item==='object' && item.kind==='blank')).toBeFalsy()
    }
  }
  for (const text of ['开一个', '空白的', '新建空白', '起个空', '打开空白的', '我说的是新建一份空白的',
    '查看空白的项目', '新建一份空白的，然后别点了', '新开一张空白的，发给别人'])
    expect(targets(text),text).toBeUndefined()
})

it('expands only both explicit side panels, retaining every subsequent action and the step limit',()=>{
  for (const request of ['把左右两栏一起收起来','左右两边的面板都合上吧','麻烦关掉左侧栏和右侧栏',
    '把左侧、右侧面板全都收起来','左右边栏全收起']) {
    expect(targets(request),request).toEqual([
      {kind:'panel',panel:'left',open:false}, {kind:'panel',panel:'right',open:false}
    ])
  }
  expect(targets('请把右侧左侧边栏都关闭')).toEqual([
    {kind:'panel',panel:'right',open:false}, {kind:'panel',panel:'left',open:false}
  ])
  for (const request of ['给我把左侧右侧边栏全打开','给我把左侧，右侧边栏打开。','将右边和左边的面板全部展开']) {
    const steps = targets(request)
    expect(steps,request).toHaveLength(2)
    expect(steps,request).toEqual(expect.arrayContaining([
      {kind:'panel',panel:'left',open:true}, {kind:'panel',panel:'right',open:true}
    ]))
  }
  expect(targets('展开左右两个侧栏，接着去表格')).toEqual([
    {kind:'panel',panel:'left',open:true}, {kind:'panel',panel:'right',open:true}, 'spreadsheet'
  ])
  for (const text of ['收起两边','展开左右窗户','看看左右两栏','展开左右两栏，然后删除文件',
    '左侧右侧全打开','把左侧左侧边栏全打开','把左侧，右侧边栏全打开吗','左侧右侧边栏全打开再删文件',
    '先别把左侧右侧边栏全打开','把左侧右侧边栏里的网页全打开','如果把左侧，右侧边栏全打开就好了',
    '展开左右两栏，然后回到首页，打开浏览器，切到笔记，进入演示'])
    expect(targets(text),text).toBeUndefined()
})

it('keeps the app binding through history and selection and rejects unrelated qualifiers',()=>{
  expect(targets('翻翻之前做过的表格，然后打开最上面那个')).toEqual([
    'spreadsheet',{kind:'recent-projects'},{kind:'pick',list:'projects',position:1}
  ])
  expect(targets('我想整理提纲，给我切换到幻灯片去')).toEqual(['presentation'])
  expect(targets('帮我回首页，我好继续想想')).toEqual(['home'])
  for(const text of ['我想听他说，给我切换到幻灯片','我想告诉你，帮我开设置','给我开表格，我想转发给同事','我想下次再看，先不用帮我开笔记'])
    expect(targets(text),text).toBeUndefined()
})

it('lets an explicit request point back to its page while retaining a second requested page',()=>{
  expect(targets('麻烦你去图像工厂，我现在要看那个页面。')).toEqual(['image-factory'])
  expect(targets('切到研究看板我想看看这一页')).toEqual(['research'])
  for (const other of ['上一页','下一页','第十页','第15页的内容']) {
    expect(targets('打开表格，我要看'+other),other).toBeUndefined()
    expect(targets('把笔记打开我想看一下'+other),other).toBeUndefined()
  }
})
it('separates a brief purpose from an explicit destination without dropping other actions',()=>{
  for(const label of ['研究看板','知识库','演示文稿','插件中心']) {
    for(const reason of ['留着晚上开会用','我找份材料','我先对照数据','方便下午讨论']) {
      const cmd='帮我去一趟'+label
      expect(targets(cmd),cmd).toBeDefined()
      expect(targets(cmd+'，'+reason)).toEqual(targets(cmd))
      expect(targets(cmd+reason)).toEqual(targets(cmd))
    }
  }
  for (const text of ['去一趟表格，留着删除文件','去知识库，我想打开你的资料','去研究看板，我要先搜索结果',
    '去一趟设置，我先不看','打开插件中心，方便转发资料','去一趟笔记，等会儿再看']) {
    expect(targets(text),text).toBeUndefined()
  }
})

it('retains each pane owner and rejects a dangling or contradictory tail',()=>{
  for (const [prefix,first] of [['左边那栏','left'],['底下这块','bottom']] as const) {
    for (const [object,tab] of [['工作','work'],['文件','files']] as const) {
      for (const join of ['，','然后','']) {
        const open='把右手边那块拉出来'+join+'落在'+object+'那个标签上'
        expect(targets(open),open).toEqual([{kind:'panel',panel:'right',open:true},{kind:'tab',tab}])
        expect(targets(open+'，然后点错的那个')).toBeUndefined()
      }
    }
    expect(targets('把'+prefix+'和右侧栏一起藏起来')).toEqual([
      {kind:'panel',panel:first,open:false},{kind:'panel',panel:'right',open:false}])
  }
})

it('resolves the requested subsection without opening its parent as a separate step',()=>{
  for (const [label,result] of [
    ['插件中心里的应用列表',{kind:'plugin',page:'apps'}],
    ['插件中心里面的技能列表',{kind:'plugin',page:'skills'}],
    ['知识库下面的经验记忆',{kind:'knowledge',section:'memory'}],
    ['知识库里的文件资料',{kind:'knowledge',section:'files'}],
    ['挑壁纸的那个页面',{kind:'explore',page:'wallpapers'}],
    ['制作幻灯片的那个工具','presentation'],
  ]) {
    const text='麻烦你切到'+label
    expect(targets(text),text).toEqual([result])
    for(const wrapper of ['同事说','不好意思先别','如果','请在消息框里输入'])
      expect(targets(wrapper+text)).toBeUndefined()
  }
  expect(targets('翻一翻对话，搜一搜月球漫游车')).toEqual([{kind:'search',query:'月球漫游车'}])
  expect(targets('去插件中心里的技能列表帮我点开然后删了第五个')).toBeUndefined()
})
