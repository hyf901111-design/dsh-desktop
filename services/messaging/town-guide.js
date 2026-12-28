import { dailyUploads, homeLevels, uploadPoints } from '../../src/shared/town-points.ts'

const [starter, courtyard, villa] = homeLevels
// These values also drive the ledger and the construction market. Supplementary
// notes may describe the process but cannot authorize a purchase or set prices.
export const earningRule = `在知识库成功上传一份新文档可得 ${uploadPoints} 积分。同一账号的相同内容只计一次，改名、删除后重传不重复计分。每天最多计 ${dailyUploads} 份，按北京时间零点重置。文档无需公开共享。`
export const upgradeRule = `一级${starter.name}免费。到建材市场，花 ${courtyard.cost} 积分升到二级${courtyard.name}，再花 ${villa.cost} 积分升到三级${villa.name}。从一级升到三级共需 ${courtyard.cost + villa.cost} 积分，须逐级升级。升级后门牌不变。`
export const defaultGuide = [
  {
    title: '入住和购房',
    content:
      '创建数字分身后，社区会自动分配住宅，无需另行购房。点击“我的家”可以定位自己的住所。住房位置由管理员在本组织的社区地图中调整。',
    enabled: true,
  },
  { title: '上传文档赚积分', content: earningRule, enabled: true },
  { title: '在建材市场升级住宅', content: upgradeRule, enabled: true },
  {
    title: '找人和拜访',
    content:
      '告诉保安住户姓名、分身名或门牌号，也可以在社区中查找。点击住宅进门，点击书房可浏览房主共享给你的知识库分类和文件。其他房间用于展示。',
    enabled: true,
  },
]
export async function readGuide(db, org) {
  const row =
    org &&
    (await db
      .prepare('SELECT revision, entries, updated_at FROM digital_town_guide WHERE organization_id=?')
      .bind(org)
      .first())
  return row
    ? { revision: row.revision, entries: JSON.parse(row.entries), updatedAt: row.updated_at }
    : { revision: 0, entries: defaultGuide, updatedAt: null }
}
