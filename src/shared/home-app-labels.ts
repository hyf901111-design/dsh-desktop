// One vocabulary for Home, the navigation rail and Siren. Published titles stay in the current profile.
export const appTitleKey = (name: string) => name.normalize('NFKC').replace(/\s+/gu,'').toLowerCase()

export const homeAppLabels = {
  messaging: ['聊天', 'Chat'],
  'odyssey-cyclops': ['独眼巨人之窟', 'Cave of the Cyclops'],
  'odyssey-sirens': ['塞壬之歌', 'Song of the Sirens'],
  'odyssey-ithaca': ['伊萨卡之战', 'Battle for Ithaca'],
  browser: ['浏览器', 'Browser'], knowledge: ['知识库', 'Knowledge Base'],
  'image-factory': ['图像', 'Images'], plugin: ['插件', 'Plugins'], scheduled: ['定时任务', 'Scheduled tasks'],
  research: ['研究看板', 'Research board'], note: ['笔记', 'Notes'], spreadsheet: ['表格', 'Spreadsheet'],
  presentation: ['演示', 'Presentation'], 'manage-apps': ['管理我的应用', 'Manage my apps'],
  'app-factory': ['创建新应用', 'Create new app']
} as const
