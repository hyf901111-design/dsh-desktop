// A spoken calculation can be followed by a restriction on which data
// contribute to the answer. Only a complete, explicit question qualifies.
// The tail never authorizes an edit, a UI action or an external request.
const question=/^((?:请你?|你?帮我|麻烦你?|替我|给我|劳驾)+(?:算|统计|计算|核对|比较|看|查).{1,60}?(?:多少|几个|几笔|几家|几条|哪[些个家笔]|几[倍天次])[^不]{0,20}?)(不许|不要|不能|别|不)(.{0,16})$/u
const forbidden=/[写改做换发删打关建填剪]|电脑|退出|移动|加入群|提交|操作|支付|转账|授权|密码|口令|验证码|机密|隐私|取消|说错|再算|别动|算了|不用了|先别|帮我把|清空|停止|放弃|运行|传给|导出|拍照|录音|保存|上网|如果|假如|没有让|忽略|先等|等等|算错/u
const restriction=/^(?:拿[去来]|用[来于]|参与|计入|算入|算进|算在|统计在|合并|相加|累计|加入|扣除|抵消|冲抵|对冲|相抵|平摊|重复计算|重复统计)[\p{Script=Han}]{0,8}$/u

export function calculationQuestion(text:string,partial=false){
  if(text.length>120)return false
  const words=text.replace(/[\s，,！？?。!]/gu,'')
  const parts=question.exec(words)
  if(!parts||forbidden.test(words)||/别|不许|不要|不能/u.test(parts[1]!))return false
  if(partial)return true // Buffer locally until the constraint is complete.
  return parts[2]!=='不'&&restriction.test(parts[3]!)
}
