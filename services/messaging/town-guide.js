import { dailyUploads, homeLevels, uploadPoints } from '../../src/shared/town-points.ts'

const [starter, courtyard, villa] = homeLevels
// These values also drive the ledger and the construction market. Supplementary
// notes may describe the process but cannot authorize a purchase or set prices.
export const earningRule = `在知识库成功上传一份新文档可得 ${uploadPoints} 积分。同一账号的相同内容只计一次，改名、删除后重传不重复计分。每天最多计 ${dailyUploads} 份，按北京时间零点重置。文档无需公开共享。`
export const upgradeRule = `一级${starter.name}免费。在小镇地图点击市场，花 ${courtyard.cost} 积分升到二级${courtyard.name}，再花 ${villa.cost} 积分升到三级${villa.name}。从一级升到三级共需 ${courtyard.cost + villa.cost} 积分，须逐级升级。升级后门牌不变。首套房型免费，增购其他房型每套 30 积分。屋顶配色 10 积分，庭院摆设、室内软装和家具套组每款 20 积分。已购商品可免费换用。`
export const constructionRule =
  '创建数字分身后，点击小镇地图的住宅用地，移到沿街草地上查看门牌，或用“选地建房”查找。点击空地，选择喜欢的房型，核对位置后选择“确认建房”。首次建房免费，每个组织可建一栋。建好后点击“我的家”定位，调换位置请联系本组织管理员。'
export const defaultGuide = [
  {
    title: '入住和购房',
    content: constructionRule,
    enabled: true,
  },
  { title: '上传文档赚积分', content: earningRule, enabled: true },
  { title: '在市场升级住宅', content: upgradeRule, enabled: true },
  {
    title: '找人和拜访',
    content:
      '在住宅用地选择“查找住户”，输入姓名或门牌号。点击住宅进门，点击书房可浏览房主共享给你的知识库分类和文件。在自己的书房可以上传文件、选择分类并确认共享，也可以在“我的共享”中撤回。在家选择“布置房间”，可调整隔断和家具。管理员为你开通住宅荣誉墙后，可在“布置房间”中免费摆放荣誉柜，陈列组织颁发的奖杯、奖牌和奖状，也可以写个人记录。仅陈列的内容对可见该住宅的同事开放。',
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
