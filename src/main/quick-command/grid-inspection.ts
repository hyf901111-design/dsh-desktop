import { withdrawnRequest } from '../../shared/spoken-navigation'
import { tableRequest } from './table-request'

// A guard is a capability on a fully parsed quantitative *question*.
// Keep a disputed comparator, record, operand or operation in the proof.
// Only the matrix resolver can match the nouns, and it cannot issue edits.
const cues = /合计|总[计和数共]|加起来|平均|均值|最[大小多少高低]|多少|几|哪|谁|所有|分别|以上|以下|占比/u
const intent =
  /^(?:[嗯哎,]|那(?=就|现在|再|么|请|帮)|那么|接着|顺手|顺便|再|现在|先|接下来|请你?|能否|劳驾|麻烦你?|帮忙|给我|帮我|替我|我要|我想要?){0,9}(?:[算查找看读念报]|核对|核实|确认|计算|统计|列出|比较|对比|知道|数[数一下]|哪|谁|告诉我)/u
const offTopic =
  /[“”"《》「」‘’\n\r]|https?|他[们说]|她[们说]|有人|同事|领导|客户|别人|说|昨天|上周|以前|刚才|刚刚|已经|之前|提议|提到|想想|讨论|假如|如果|要是|建议|让我|叫我|以后|明天|先停|等[一下等会]|停[一止下]|撤[销回]|取消|算了|打住|改|调[整成到]|新建|制作|操作|控制|指令|删|清空|写|填|设置|格式|画图|插入|换成|标[注记红]|选[中区择]|生成|复制|贴|密码|口令|密钥|私钥|验证码|银行卡|隐私|机密|秘密|身份证|上传|共享|分享|下载|支付|转账|付款|购买|授权|发布|提交|发[送给到群]|打开|回到|按[键钮]|单击|点击|切换|运行|键入|输入|搜索|粘贴|链接|命令|网站|网页|管理|应用|会话|窗口|面板|屏幕|侧栏|页签|浏览器|看板|幻灯|标题|演示|[a-z]\d|列表|[;:]/iu
const conditions = /不(?:够|足|到|超(?:过)?|多于|高于|大于|少于|低于|小于)(?=[负零一二三四五六七八九十两百千点\d.-])/gu
const clean = (text: string) => text.normalize('NFKC').replace(/[\s,。!?、]/gu, '')
function eligible(text: string, partial = false) {
  if (!text || text.length > 112 || !cues.test(text) || /[\r\n]/u.test(text)) return false
  const words = clean(text)
  if (offTopic.test(words)) return false
  const s = words.replace(/对不对[吧呀啊呢嘛]?$/u, '').replace(conditions, '')
  const residual = partial ? s.replace(/对不$|不(?:够|足|到|超(?:过)?|[多高大小少低]于?)?$/u, '') : s
  if (/没|不|勿|(?<![分识类])别|禁止|非要|停下|算了|[再先]等等/u.test(residual) || withdrawnRequest(residual))
    return false
  return (
    intent.test(words) ||
    /^(?:那|那么)?(?:现在|目前)?(?:所有|全部|每个|表格里|整张表).+(?:多少|谁|哪个|几[个家项])$/u.test(words)
  )
}
export function gridInspection(text: string) {
  if (!eligible(text)) return
  const q = tableRequest(text)
  if (q?.kind !== 'inquiry' || q.selection.by === 'previous') return
  return q
}
export function pendingGridInspection(text: string) {
  if (!eligible(text, true)) return false
  const words = clean(text)
  // Only an established subject can hold a partially spoken check. Never
  // authorize a clip or discard an objection while its tail is unknown.
  return /(?:总和|总数|总计|合计|均值|平均|最[小大低高多少]).*对不对?$/u.test(words)
}
