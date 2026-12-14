import { authoredInstruction } from './client-web-scope.js'
import { classifyResearchCreationRequest } from './component-delivery-intent.js'

export const chatDeliveryPolicy = '按本轮需求选择交付方式。咨询、查资料、推荐、比较、解读已有附件、列几个选项，默认直接用文字回答。查证可以用工具，查完直接说结果。只有用户要求制作、修改、发送文件或任务本身需要可下载成果时才交付文件。用户说不要文件或只要文字时遵从最新要求。'
export const groupReplyPolicy = '像群里的同事一样接话。简单问题一两句答完，推荐先给首选和最重要的理由，必要时补一句限制。追问只补新增信息。不要复述问题、展开工作过程、罗列能力或例行反问。复杂任务、明确要求详述、约定格式、派单和汇总按需展开，保留必要依据和风险。'

// Quoted material and past messages do not determine this turn's delivery.
export function prefersChatText(raw) {
  const text = authoredInstruction(raw)
  if (/(?:不要|不用|无需|不需要|不必|别|禁止|请勿)\s*(?:再|给我)?(?:生成|制作|做成?|提供|发送?|导出|附上)?(?:任何)?(?:文件|附件|文档)|(?:只要|仅需|只需|直接|就用)(?:文字|文本)(?:回复|回答|说|发给我)?|\b(?:no (?:files?|attachments?)|text only)\b/iu.test(text)) return true
  if (/做成|制作|生成|创建|导出|下载|另存为|保存为|改成|整理成|打包|交付|修订|修改|发到群|发群里|作为附件|\b(?:generate|make|create|export|attach|download)\b/iu.test(text)) return false
  if (/(?:做|写|给我|发我|出)(?:一?[份个张套段]|几页).{0,40}(?:文件|报告|研报|材料|演示|幻灯片|表格|图片|视频|海报|网页|ppt|docx|xlsx|pdf|html)/iu.test(text)) return false
  return /推荐|值得|建议|怎么选|哪个好|买什么|解释|解读|什么意思|讲了什么|告诉我|简单说|一句话|帮我(?:研究|查|了解)一下|\b(?:recommend|explain|which|what|why)\b/iu.test(text) &&
    !classifyResearchCreationRequest(text, 'file')
}
