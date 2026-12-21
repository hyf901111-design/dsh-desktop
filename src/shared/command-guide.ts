// Public, static names for teach-by-pointing. Never use row titles, the
// page author's aria-labels, text from webviews or a model's selector.
export const guideAreas = { rail: '左侧栏', home: '工作首页', center: '中间工作区', right: '右侧屏', dialog: '弹窗' }
export type GuideArea = keyof typeof guideAreas
export const guideNames = {
  home: '主页',
  messaging: '聊天',
  browser: '浏览器',
  research: '研究看板',
  note: '笔记',
  spreadsheet: '表格',
  presentation: '演示',
  'image-factory': '图像',
  plugin: '插件中心',
  scheduled: '定时任务',
  knowledge: '知识库',
  'odyssey-sirens': '塞壬之歌',
  'odyssey-cyclops': '独眼巨人',
  'odyssey-ithaca': '伊萨卡之战',
  'manage-apps': '管理我的应用',
  'app-factory': '创建应用',
  left: '左侧栏开关',
  bottom: '底部面板开关',
  right: '右侧屏开关',
  order: '会话显示方式',
  'tab.files': '文件页签',
  'tab.work': '工作页签',
  'tab.knowledge': '知识库页签',
  explore: '探索',
  'explore.usage': '管理用量',
  'explore.quick': '快速开始',
  'explore.recent': '最近使用',
  'explore.apps': '应用程序',
  'explore.wallpapers': '主题壁纸',
  'explore.close': '关闭探索',
  search: '搜索会话',
  siren: 'Siren 语音控制',
  new: '新建当前应用会话',
  'recent-projects': '最近项目',
  'back-to-welcome': '返回应用首页',
  create: '新建空白文档',
  import: '导入文件',
  query: '搜索框',
  'scheduled.create': '新建任务',
  'integrations.add': '添加菜单',
  'integrations.market.plugins': '插件市场',
  'integrations.market.skills': '技能市场',
  'integrations.market.apps': '应用市场',
  'integrations.market.mcp': '工具市场',
  'knowledge.filter': '筛选文件',
  'knowledge.add': '添加文件',
  'knowledge.next': '下一页',
  'knowledge.previous': '上一页',
  type: '任务类型',
  'status.paused': '已暂停',
  'status.enabled': '已开启',
  'status.completed': '已完成',
  'status.all': '全部任务',
  'category.plugins': '插件分类',
  'category.apps': '应用分类',
  'category.skills': '技能分类',
  'category.mcp': 'MCP 分类',
  'library.files': '文件资料',
  'library.memory': '经验记忆',
}
// A lookup can request only a fixed client role or a current, locally bound
// pointer. Neither a label supplied by a page nor an index is actionable.
export type ControlLookup =
  | { names: GuideName[]; area?: GuideArea }
  | { reference: GuideReference; expected?: GuideSlot }
export type GuideReference={kind:'hover'|'highlight';heardAt?:number}
export type GuideName = keyof typeof guideNames
export type GuideSlot = { name: GuideName; area: GuideArea }
export const knownGuide = (key: string): key is GuideName => Object.hasOwn(guideNames, key)
