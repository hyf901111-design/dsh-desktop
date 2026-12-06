import { makeDocument, type BlockDraft } from './compare'

const sharedStart: BlockDraft[] = [
  { text: '研究数据使用规范', style: 'title' },
  { text: '为规范研究数据的报送、使用、留存与共享，保障数据安全与合规使用，特制定本规范。' },
  { text: '一、适用范围', style: 'heading' },
  { text: '本规范适用于各业务团队在研究项目中产生、获取、处理和使用的各类研究数据。' },
  { text: '二、数据报送', style: 'heading' },
  { text: '2.1　项目负责人应在研究任务完成后，及时整理并报送研究数据及相关说明材料。' }
]
const attachment = { text: '2.3　报送材料包括数据文件、数据说明、处理脚本（如有）及必要的元数据信息。' }
const sharing = { text: '三、留存与共享', style: 'heading' } as const

const old: BlockDraft[] = [
  ...sharedStart,
  { label: '报送时限', text: '2.2　数据报送时限为 5 个工作日，自研究任务完成之日起计算。' },
  attachment,
  { label: '延期报送说明', text: '2.4　如因特殊情况无法按时报送，应提前向数据管理部门说明并提交申请。' },
  sharing,
  { label: '留存期限', text: '3.1　研究数据应在公司指定的存储环境中留存，留存期限不少于 30 天。' },
  { label: '对外共享', text: '3.2　未经审批，研究数据不得对外共享。如确需对外提供，应按公司数据管理流程履行审批手续。' },
  { label: '留存责任', text: '3.3　项目负责人负责维护数据留存记录。' },
  { text: '四、附则', style: 'heading' },
  { text: '本规范自发布之日起施行。' }
]
const updated: BlockDraft[] = [
  ...sharedStart,
  { label: '报送时限', text: '2.2　数据报送时限为 2 个工作日，自研究任务完成之日起计算。' },
  attachment,
  { label: '数据质量要求', text: '2.4　报送的数据应确保完整、准确，并符合公司数据质量要求。' },
  sharing,
  { label: '留存期限', text: '3.1　研究数据应在公司指定的存储环境中留存，留存期限不少于 90 天。' },
  { label: '对外共享', text: '3.2　研究数据原则上不得对外共享。如确需对外提供，应按公司数据管理流程履行审批手续，并签署相应的保密协议。' },
  { label: '留存责任', text: '3.3　项目负责人负责维护数据留存记录，并在项目结束时完成复核。' },
  { text: '四、附则', style: 'heading' },
  { text: '本规范自发布之日起施行。' }
]
export const exampleLeft = makeDocument('研究数据使用规范（V1.0）.docx', old)
export const exampleRight = makeDocument('研究数据使用规范（V2.0）.docx', updated)

export const exampleInsights = new Map([
  ['报送时限', '报送窗口从 5 个工作日缩短为 2 个工作日。建议确认项目负责人和报送流程能否适应更短的周期。'],
  ['延期报送说明', '旧稿中提前说明与提交延期申请的要求已删除。建议核对延期事项由哪条流程覆盖。'],
  ['数据质量要求', '新稿明确要求报送数据完整、准确，并符合公司质量要求。'],
  ['留存期限', '最低留存期限从 30 天延长至 90 天。建议检查存储清理规则与留存周期是否匹配。'],
  ['对外共享', '新稿在既有审批流程上增加保密协议要求。对外提供前需要核对审批和签署材料。'],
  ['留存责任', '项目负责人新增在项目结束时复核留存记录的动作。']
])
