// This module runs inside Electron's main process. Keeping AppKit and Speech in
// that process makes both local keyboard events and privacy prompts belong to
// Sherlock. Signed-in commands hand bounded PCM chunks to the main process.
// The native module does no network I/O.
#import <AppKit/AppKit.h>
#import <Carbon/Carbon.h>
#import <AVFoundation/AVFoundation.h>
#import <Speech/Speech.h>
#import <os/lock.h>
#include <node_api.h>
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <iterator>
#include <memory>
#include <string>
#include "command-audio.hpp"

#if SV_ANALYZER
@interface SVCommandAnalyzer : NSObject
+ (void)check:(void (^)(BOOL))complete;
- (void)analyze:(NSData *)samples rate:(double)rate complete:(void (^)(NSString *, double))complete;
- (void)cancel;
@end
#endif

static double Now() {
  return std::chrono::duration<double>(std::chrono::steady_clock::now().time_since_epoch()).count();
}

// The native pause may precede the last few words. A partial can only
// retain the current clip for a quantitative question, not for an
// imperative. The controller additionally checks the workbook and topic.
static bool WorkbookInspection(NSString *text, bool partial) {
  NSString *s = [[text componentsSeparatedByCharactersInSet:
      [NSCharacterSet characterSetWithCharactersInString:@"，,。"]] componentsJoinedByString:@""];
  if ([s rangeOfString:@"写|做|换|发|删|打|关|建|填|剪|退出|移动|取消|再算|说|先等|停止|保存|导出|上传|分享|密码|验证码|授权|转账|付款|支付|稍等|等等|算了|不对|撤回|如果|假如|不需要|点|提交|清空|安装|隐私|告诉|执行|终止"
               options:NSRegularExpressionSearch].location != NSNotFound) return false;
  // A closed threshold + aggregate question can end with punctuation
  // even when the provisional reading stops just before "how many".
  // CalculationLimit keeps the final turn read-only. A revision into
  // a command or a retraction must discard the clip.
  if (s.length <= 68 &&
      [s rangeOfString:@"改|别|不要|不许|不查|暂|不想|先停|先等|先不|换成|重新|等下|一下再|不算|停一|撤|失误|有人|不必|机密|登录|密钥|账号|口令|下达|填入|点击|关闭|安装|切换|调整|复制|录音|运行"
              options:NSRegularExpressionSearch].location == NSNotFound &&
      [s rangeOfString:@"^[\\p{Han}]{1,22}?(?:(?:超过|大于|小于|高于|低于|多于|少于|不低于|不高于|至少|不足)[0-9零〇一二两三四五六七八九十百千万]{1,9}|[0-9零〇一二两三四五六七八九十百千万]{1,9}(?:以上|以下))[%％\\p{Han}]{1,20}(?:合计|总计|一共|总和|加起来|平均(?:值)?|均值|总额|最大值|最小值|占比|总共)(?:是|有|为|占)?(?:多少|几个|几条|几项|几行)(?:呀|啊|呢)?[?？]?$"
              options:NSRegularExpressionSearch].location != NSNotFound) return true;
  if ([s hasPrefix:@"刚"] || [s hasPrefix:@"上一步"]) {
    if ([s rangeOfString:@"改|别|不要|不许|禁止|先停" options:NSRegularExpressionSearch].location != NSNotFound) return false;
    // A live reading can briefly retain the unit but drop the
    // interrogative between the quantity verb and the unit.
    NSString *quantity = partial ? @"(?:(?:还|剩下?|有|还剩|具体是?)*(?:(?:几|多[少]?)[\\p{Han}]{0,5})?|(?:剩下|还剩|还有)[\\p{Han}]{1,2})[?？]?$"
                                 : @"(?:还|剩下?|有|还剩|具体是)*(?:几|多少)[\\p{Han}]{0,5}[?？]?$";
    NSString *pattern = [@"^(?:刚才|刚刚|上一步)(?:算|加)(?:出|出来|上|入|好)?的[\\p{Han}A-Za-z]{2,19}最[高低多少大小]的[\\p{Han}]{1,8}(?:是[哪个谁]|是哪[个家条]|叫什么|叫啥)[?？]?"
        stringByAppendingString:quantity];
    return [s rangeOfString:pattern options:NSRegularExpressionSearch].location != NSNotFound;
  }
  NSRange prefix = [s rangeOfString:@"^(?:这(?:些|几[个家条笔座种项批台组])|这[张个份]表[格里中上]*|表[格里中上]+)[\\p{Han}A-Za-z]{1,26}?(?:总共|一共|总计|合计|加在一起|加起来|平均)(?:是|为|还|大概|大约|有|共|能|约|等于)*(?:多少|几)"
                     options:NSRegularExpressionSearch];
  if (prefix.location == NSNotFound ||
      [[s substringToIndex:NSMaxRange(prefix)] rangeOfString:@"改|别|不|禁止|先停" options:NSRegularExpressionSearch].location != NSNotFound) return false;
  NSString *tail = [s substringFromIndex:NSMaxRange(prefix)];
  if ([tail rangeOfString:@"^[^?？别不改停动禁止]{0,5}[?？]?(?:(?:先|暂时|请)?(?:不要|别|不许|不用)(?:改动?|动|修改|更改)(?:里面|里头|表里|原来|原有|表格中)?的?(?:数[字值据]?|内容|表格?|单元格|公式|原始数据)(?:了|啊|哦|吧)?[！!]?)?$"
                  options:NSRegularExpressionSearch].location != NSNotFound) return true;
  return partial && [tail rangeOfString:@"^[^?？别不改停动禁止]{0,5}[?？]?(?:先|暂时|请)?(?:不[要许用]?|别)(?:改动?|动|修改?|更改?)?(?:里[面头]?|表[里格]?中?|原[来有]?)?的?$"
                                  options:NSRegularExpressionSearch].location != NSNotFound;
}

// A bounded numerical question can finish with a restriction on the data.
// A partial restriction can retain buffered audio only for such a question.
// It can never turn into a positive command when final transcription arrives.
static bool CalculationLimit(NSString *text, bool partial) {
  if (!text.length || text.length > 120) return false;
  NSString *words = [[text componentsSeparatedByCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet]
      componentsJoinedByString:@""];
  if (WorkbookInspection(words, partial)) return true;
  if ([words rangeOfString:@"[写改做换发删打关建填剪]|退出|移动|取消|再算|说错|先等|停止|汇款|保存|导出|上传|分享|密码|验证码|授权|转账|付款|支付|先别|别动|稍等|等等|算了|不对|撤回|我说|如果|假如|不需要"
                  options:NSRegularExpressionSearch].location != NSNotFound) return false;
  NSRange prefix = [words rangeOfString:@"^(?:请你?|你?帮我|麻烦你?|替我|给我|劳驾)+(?:算|统计|计算|核对|比较|看|查)[^别不]{1,60}(?:多少|几个|几笔|几家|几条|哪[些个家笔]|几[倍天次])[^别不]{0,20}(?:不许|不要|不能|别)"
                                options:NSRegularExpressionSearch];
  if (prefix.location == NSNotFound) return false;
  NSString *tail = [words substringFromIndex:NSMaxRange(prefix)];
  if (partial && (!tail.length || [tail rangeOfString:@"^[拿用参计算统合相累加扣抵冲对平重]$"
                                       options:NSRegularExpressionSearch].location != NSNotFound)) return true;
  return [tail rangeOfString:@"^(?:拿[去来]|用[来于]|参与|计入|算入|算进|算在|统计在|合并|相加|累计|加入|扣除|抵消|冲抵|对冲|相抵|平摊|重复计算|重复统计)[^别不]{0,10}$"
                     options:NSRegularExpressionSearch].location != NSNotFound;
}

// Keep each local reading independent. A polite request can end in a
// question mark, but it must not exempt another reading or a withdrawal.
static bool PendingObjection(NSString *words) {
  return words.length &&
    [words rangeOfString:@"(?:(?<![分区差级特识])别(?:加|动|改|碰|换|写|发)|不用|不要|不许|算了|先停).{0,8}的[，,、：: ]*$"
                 options:NSRegularExpressionSearch].location != NSNotFound;
}

static bool KeepRightTabOnly(NSString *intent) {
  return intent.length <= 64 &&
      [intent rangeOfString:@"^(?:请你?|先|再|帮我|给我|替我|把|将){0,5}(?:换到?|切换?到|切回|选中|调出|显示|打开)(?:右侧|右边|右手边)(?:栏|面板|屏)?的?(知识库|文件|工作)(?:这个|那个)?(?:[页叶]签|标签页|标签|选项卡)(?:就行|就好)?(?:不要|别|不用)(?:打开|跳到|换到|切到|进入)(?:整个|完整的?|全部的?)?\\1(?:模式|应用|界面|页面|主页)?(?:啊|呀|哈|就行)?$"
                   options:NSRegularExpressionSearch].location != NSNotFound;
}

static bool ConstrainedDimensionUndo(NSString *words) {
  return words.length<=90 && [words rangeOfString:@"^(?:奥德赛|塞壬|[Ss]iren)?[，,]?(?:请你?|麻烦你?|帮我|替我|我|把|将|给我|只|先){0,5}(?:刚才|刚刚|上次|上一步)(?:改|修改|调|调整|设(?:置)?)(?:过|好|完)?的(?:那|这)?(?:一?[个项])?(宽度?|高度?)(?:给我|给)?(?:撤回|撤销|还原|恢复原样)(?:掉|一下)?[，,]?(?:别的|其[他它]的?)(?:内容|字段|编辑|修改|改动)?(?:都)?(?:不动|不变|保留|保持不变|留着)(?:哈|吧|呀|哦)?[。!！]*$"
      options:NSRegularExpressionSearch].location!=NSNotFound;
}

static bool RecentObjectCheck(NSString *uiQuestion) {
  if (!uiQuestion.length || uiQuestion.length > 98) return false;
  // A recent edit may identify an object while the user is checking
  // another field. Only classify the fully closed question as a read.
  // An explicit question can project several fields from one receipt.
  // Only simplify the question for audio admission, never the edit verb.
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"([那这]一?[张个块])(?:卡片|卡|组件|卡块)?(?:它|他|的|目前|现在|当前)*(?:叫啥|叫什么|标题是啥|名字是什么)(?:名字)?[?？,，。]*(?:还有|和|以及|跟|它|它的){0,3}(?=(?:宽度?|高度?|尺寸|大小))" withString:@"$1卡片的"
      options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  // Preserve the original transcript for the receipt and revision checks.
  return uiQuestion.length <= 82 &&
      [uiQuestion rangeOfString:@"^(?:我|请你?|帮我|给我|麻烦你?|看看|确认一?下|检查|核对一?下){0,5}(?:刚(?:刚|才)?|上次|上一步)(?:我|你|帮我|给我|已经|才|被){0,3}(?:更名|改名|重命名|改过名|[刚更][明名]|改(?:过|了)?(?:标题|名称|名字|宽度?|高度?)|调整?(?:过|了)?(?:宽度?|高度?)|编辑|调整|修改|改)(?:的|好|完|过|了){0,3}(?:那|这)一?[张个块](?:组件|卡片|卡块)?[，,]?(?:你|请|帮我|给我|核对一?下|看看|看一?下|检查一?下|确认一?下|查一下|[它他]|的|现在|目前|当前){0,6}(?:宽度?|高度?|宽高|尺寸|大小|标题|名称|名字)(?:现在|是不是|是|有|改得|改的)?(?:对不对|正确吗|没错吧|是多少|多少|多大|多高|多宽|叫什么|是什么|怎么样|合适吗|核对一下)(?:呢|吧|呀|哦|呗|哈|啊|[。？?！!]){0,4}$"
          options:NSRegularExpressionSearch].location != NSNotFound;
}

// The on-device transcript is provisional. Keep a bounded fragment for
// spoken questions about the UI, especially "show me, don't click". This
// only decides whether to finish a clip already accepted by the app. No
// screen content or corrected imperative is passed to the executor.
static bool ClientObservationCandidate(NSString *intent) {
  // The original complete transcript must reach the read-only path.
  // Only test the leading brake separately for an explicit hand-off to
  // guidance. Keep every veto in the remainder of the utterance.
  if (intent.length > 108) return false;
  intent = [intent stringByReplacingOccurrencesOfString:
      @"^(?:哎呀?|诶|欸|唉|嗯|喂){0,2}(?:麻烦你?|请你?|你)?先?(?:停一下|停下来|等一下|等等|打住|别动了?)(?=教我|我想自己|我自己|帮我指|给我指|你指)"
      withString:@"" options:NSRegularExpressionSearch range:NSMakeRange(0,intent.length)];
  intent = [intent stringByReplacingOccurrencesOfString:@"能说(?=过滤(?:条件|词))"
      withString:@"可用" options:NSRegularExpressionSearch range:NSMakeRange(0,intent.length)];
  if (intent.length < 4 ||
      [intent rangeOfString:@"网页|网址|微信|飞书|桌面|浏览器里|验证码|密码|密钥|付款|转账|授权|发送|发出|提交|删除|删掉|账号|账户|身份证|银行卡|机密|隐私|私钥|支付|下载|上传(?!的)|安装|复制|粘贴|口述|键入|输入(?!框)|如果|假如|假设|比如|[他她你我]们?说|我刚说|人家|有人|同事|朋友说|说过|转述|说错|口误|算了|取消|撤回|暂停操作|等会|等下再|不对|别动了|不要继续|打住|停一下|禁止|不许|[“”「」《》]" options:NSRegularExpressionSearch].location != NSNotFound)
    return false;
  if ([intent rangeOfString:@"指[下一个给]|教我|标出|圈出|圈一|给我指|指位置" options:NSRegularExpressionSearch].location!=NSNotFound)
    intent=[intent stringByReplacingOccurrencesOfString:@"叶签" withString:@"页签"];
  // A complete question followed by a control-specific restriction
  // only admits the audio for readback. Keep the original words intact.
  if (intent.length<=88 &&
      [intent rangeOfString:@"切[到换回]|改[成为]|设[成为]|关闭|打开|算了|停一下|先停|没让|等一下|等等|取消|先别|你说过|同时|如果|假设|跳到|编辑|写入|执行|添加|调整到|开通|关掉|停掉|清空|然后|转述|[他她我]说" options:NSRegularExpressionSearch].location==NSNotFound &&
      ([intent rangeOfString:@"(?:插件|应用|技能|MCP|分类|列表|任务|结果|条目).{0,35}(?:几[条个项]|多少|哪些|名字|名称|状态).{0,24}(?:只|就|仅)(?:看看?|核对|查查?|了解|数数?)(?:一?下|一眼)?(?:就行|就好)?也?(?:别|不用|不要)(?:去|帮我)?(?:碰|点|动|调整|修改|改动)(?:这些?|那些?|任何|所有)?(?:开关|按钮|控件|选项|设置|筛选条件|筛选器)[了啊哈哦呀吧]?$" options:NSRegularExpressionSearch].location!=NSNotFound ||
       [intent rangeOfString:@"^(?:这[页夜边]|这里|当前|现在|这个|插件|技能|MCP|应用|已启用|启用|未启用)(?:里|的|面|上|中|列表|结果|分别|条目|分类|已经|开着|关着|已|和|跟|与|未|没|有|启用|停用|禁用|多少|各|几[条项个]|哪[边类种个]|最|更|比较|比|多|少|相|差|[呀啊呢哦哈]){3,32}(?:相差|差)(?:多少|几)[个项条]?[啊哈呀呢]?$" options:NSRegularExpressionSearch].location!=NSNotFound))
    return true;
  const bool control=[intent rangeOfString:@"(?:鼠标|指针|光标).{0,4}(?:指|悬停|停在|所在|下面|底下)|(?:刚才|刚刚|之前|上次).{0,8}(?:圈|标记|标出|指出|高亮)|蓝色?[圈框]|按钮|图标|下拉框|输入框|搜索框|标签|选项|入口|开关|页签|面板|控件|侧栏|边栏|界面|客户端|知识库|工作区|任务类型|分组"
                                  options:NSRegularExpressionSearch].location != NSNotFound;
  if (control && [intent rangeOfString:@"哪[一几]?个?(?:图标|入口|按钮|开关|下拉框)|哪[边儿里]|在[哪那]|怎么找|咋找|教我|指[下一个给]|给我指|帮我指|圈[下一起出给]|标[下一出给]|标记位置|啥用|什么用|做什么|干嘛|干什么|用途|怎么用|什么意思|我自己来|(?:选[了的中项]|可选|能选|可以选|当前值|现在是|目前是).{0,9}(?:哪|什么|啥|几个|多少|吗|呢)"
                              options:NSRegularExpressionSearch].location != NSNotFound) {
    NSString *check = [intent stringByReplacingOccurrencesOfString:@"^(?:请你?|先)?(?:等一下|停下来|等等)" withString:@"" options:NSRegularExpressionSearch range:NSMakeRange(0,intent.length)];
    check = [check stringByReplacingOccurrencesOfString:@"(?:别|不用|不要)(?:帮我|替我|给我)?(?:点(?:击|进去)?|操作|动手|执行)(?=[哦啊呀哈吧呢哟]|$)" withString:@"" options:NSRegularExpressionSearch range:NSMakeRange(0,check.length)];
    if ([check rangeOfString:@"别(?!的|为)|不要|不想|不用|不必|没让|先不|等等|等一下|修改|改成|改为|点击|点一下|写入|再去|然后|接着" options:NSRegularExpressionSearch].location==NSNotFound)return true;
  }
  // The answer may change a list or panel only after both final readings
  // independently agree on an actual, visible field and its destination.
  if (control && [intent rangeOfString:@"(?:切[到成回换]|换[到成回]|收起|展开|折叠|显示|改为|调到|筛选|打开).{0,40}(?:行不|成不|可以不|好不|好嘛|行么|好吗|可以么|行吗|可以吗)$" options:NSRegularExpressionSearch].location != NSNotFound) {
    return [intent rangeOfString:@"别(?!的|为)|不(?![啊呀哈哦]?$)|没让|等等|等一下|是否|怎么|要不要|假如|为何|为什么|先停" options:NSRegularExpressionSearch].location==NSNotFound;
  }
  return false;
}

static bool CanvasObservationCandidate(NSString *intent) {
  // The native recognizer is provisional. Keep complete object/property
  // observations and explicitly *other* field guards for the main process.
  // This only keeps audio. Do not strip a guard from the transcript or let
  // a late veto on either recognizer turn into the earlier imperative.
  if (intent.length<=100 &&
      [intent rangeOfString:@"发送|付款|私钥|密码|转账|验证码|授权|删除|如果|算了|不对|上次说|刚才说|没让|建议|先停|停一下|等[一会下]|[他她你我]们?说|先别|取消|放弃|说错|不用了|不要了|别动了|重来|输入|复制|粘贴|提交"
                    options:NSRegularExpressionSearch].location==NSNotFound &&
      [intent rangeOfString:@"宽|高度|尺寸|标题|名字|名称|拉高|加高|变矮|增高|降低" options:NSRegularExpressionSearch].location!=NSNotFound) {
    if ([intent rangeOfString:@"^(?:请你?|帮我|给我|麻烦你?|先|再|就|哎|哦){0,5}(?:看[一看下]|确认|检查|核[实对]|查[查一下]|念|读|报)"
                  options:NSRegularExpressionSearch].location!=NSNotFound &&
        [intent rangeOfString:@"(?:哪|相同|一致|一样|相差|差几|差多少|各自|分别|[左右上下]边|[一二两三四五六1-6][张个块])"
                  options:NSRegularExpressionSearch].location!=NSNotFound) {
      NSString *query=[intent stringByReplacingOccurrencesOfString:@"(?:(?:就|先)?不(?:再|用)?(?:改动?|修改|动|调整))?了?[哦啊哈呀呗吧]{0,3}$" withString:@"" options:NSRegularExpressionSearch range:NSMakeRange(0,intent.length)];
      if ([query rangeOfString:@"改|换成|调[整成为]|设置|别(?![的]|$|[说读报]|[几有是])|不(?!是)|撤[销消回]|退回|点击|按下|打开|关闭|关掉|挪|增加|拉高|加宽|加高|然后|再把" options:NSRegularExpressionSearch].location==NSNotFound)
        return true;
    }
    // Keep a property guard after an explicit canvas edit. No address,
    // literal or constraint is resolved from provisional speech here.
    if ([intent rangeOfString:@"^(?:(?!别|不|没|怎么|要不要|等等|是否|考虑|或者).){0,14}(?:[上下左右](?:边|侧|面|方|角|上|下|那|这)|(?:刚刚?|刚才|上一步|上次)(?:改|调整?|修改|换|设置?)(?:了|过)?(?:主?标题|名字|名称|宽度?|高度?))(?:(?!别|不|没|是否|等等).){0,22}(?:改为|改成|设成|设为|统一到|统一为|调到|调整到|加|增加|减|减少)(?:(?!别|不|没|是否|等等).){1,25}(?:宽高|宽度和高度|尺寸|宽度?|高度?|横向|纵向|位置|名称|标题)(?:的)?(?:都|可|也|就|全){0,3}(?:(?:别|不用|不必|无需|不要|不)(?:再)?(?:动|改动?|变动?|调整)|(?:保持|维持)(?:不变|原样)|照旧|保留)了?[啊呀吧哦哈]{0,3}$"
                  options:NSRegularExpressionSearch].location!=NSNotFound)
      return true;
    if ([intent rangeOfString:@"^(?:就|只|帮我|请|先){0,4}(?:撤[销消回]|退回|回退|还原)(?:上一步|刚才|刚刚|上次)的?(?:那次)?(?:加宽|增宽|缩窄|加高|增高|降低|增加宽|增加高|减小宽|减小高)度?的?(?:那|这)?一?(?:步|次|下|操作)(?:(?:新|原来|刚改的)?(?:名字|标题|名称)(?:跟|和|与|还有))?(?:[上下左右](?:方|边|面|侧)?的?(?:那|这)?一?[行列排牌])?的?(?:宽度|高度)(?:都|也|得|要|给我){0,3}(?:保留|留着|不动|保持原样)[啊呀哦哈吧]*$" options:NSRegularExpressionSearch].location!=NSNotFound)
      return true;
    if ([intent rangeOfString:@"^(?:帮我|请你?|给我|麻烦你?|就|先|只|再|把|将){0,6}(?:当前|现在|我|已)?(?:选中|圈选|[左右上下][上下角边面头侧方的那这一排一行列1]).{1,28}(?:改成|设成|调整?成|改为|换成|加高|拉高|加宽|降低|缩窄|增宽|增高).{1,28}(?:宽度|高度|纵向|横向|位置|名称|标题|其他|其它|其余|剩下)(?:的)?(?:内容|卡片|字段)?(?:都|可|也|啥|全|什么){0,3}(?:别|不用|不必|无需|不要|不)(?:动|改动?|变动?|调整)了?[啊呀吧哦哈]{0,3}$"
                  options:NSRegularExpressionSearch].location!=NSNotFound &&
        [intent rangeOfString:@"^(?:(?!别|不|没|怎么|要不要|等等|是否|考虑).)+(?:别|不(?:用|必|要)?|无需)(?:动|改动?|变动?|调整)了?[啊呀吧哦哈]{0,3}$" options:NSRegularExpressionSearch].location!=NSNotFound)
      return true;
    if ([intent rangeOfString:@"^(?:上次|上一步|刚刚|刚才|刚才那次)(?:的|把卡片)?(?:加高|拉高|增高|加宽|增宽|变窄|缩窄|降低|变矮)(?:的)?(?:操作|这一步|那一步)?(?:还是|帮我|给我|请)?(?:撤回|退回|还原|撤销|撤消)(?:掉)?[啊呀哦哈吧]*$" options:NSRegularExpressionSearch].location!=NSNotFound)
      return true;
    if ([intent rangeOfString:@"^(?:就|只|帮我|请|先){0,4}(?:撤[消销回]|退回|回退|还原)(?:上|最后|刚才|刚刚)(?:一|那|这)?(?:次|步|下)的?(?:加高|拉高|增高|加宽|增宽|变窄|缩窄|降低|变矮)(?:操作)?(?:就行|就好)?(?:(?:之前|原来|先前)的?(?:改名|等高|等宽|宽度|高度|尺寸|位置|改动|修改|名称|和|与|跟|何){1,8}的?都?(?:要|得|给我)?(?:保留|留着))?[啊呀哦哈吧]*$" options:NSRegularExpressionSearch].location!=NSNotFound)
      return true;
  }
  return false;
}

static NSUInteger SelectorLength(NSString *words);

// A first-person reading or example announces a quote. A later ASR
// revision may delete that lead-in and leave only the quoted command.
// Keep the form bounded to the start of the turn, outside dictation.
static bool ExampleLead(NSString *compact, bool only) {
  if (![compact containsString:@"我"]) return false;
  static NSRegularExpression *const lead = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:啊|哎|嗯|那个|对了){0,3}(?:先?(?:别动|别操作|不要执行|不用操作))?"
       "我(?:现在|(?:只|就)?是[在再]?|先|在)?(?:(?:读|念)(?:一下)?(?:这句(?:话)?|那句(?:话)?|一?个例子)|举一?个例子)"
      options:0 error:nil];
  NSTextCheckingResult *hit = [lead firstMatchInString:compact options:0 range:NSMakeRange(0, compact.length)];
  return hit && (!only || hit.range.length == compact.length);
}

static bool CommandCaution(NSString *words) {
  if (!words.length) return false;
  // On-device recognition may put whitespace between a modal and its
  // punctuation, or even between syllables of a withdrawal.
  words = [[words componentsSeparatedByCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet]
      componentsJoinedByString:@""];
  // A correction can arrive after a valid action prefix. Preserve literal
  // dictation, but do not promote the prefix if the speaker retracts it.
  NSString *intent = [words stringByReplacingOccurrencesOfString:@"(?:输入(?!框)|填写|键入|填入|粘贴).*$"
      withString:@"" options:NSRegularExpressionSearch range:NSMakeRange(0, words.length)];
  intent = [intent stringByReplacingOccurrencesOfString:@"[，,。！？!?、；;]" withString:@""
      options:NSRegularExpressionSearch range:NSMakeRange(0, intent.length)];
  if (PendingObjection(words) || ExampleLead(intent, false)) return true;
  // A time or an indirect object can separate the speaker from 说.
  // Keep the attribution on the device even if a later update drops it.
  if ([intent rangeOfString:
      @"^(?:啊|哎|嗯|那个|对了){0,3}(?:同事|朋友|有人|别人|对方|[他她]们?)(?:刚才|刚刚?|之前|当时|那时候|那会儿?|昨天|上午|上次|曾经|原来)?"
       "(?:也|还|又|特意)?(?:(?:跟|对)[我你他她]们?)?(?:说|讲|让|叫|建议|提到|提议|要求)|我(?:只|就)?是(?:在)?(?:复述|转述|引用)"
      options:NSRegularExpressionSearch].location != NSNotFound) return true;
  // A short cancellation after a complete selection belongs to the
  // whole turn, even if the final recognition loses the last word.
  if (intent.length <= 48 && [intent hasSuffix:@"取消"] &&
      SelectorLength([intent substringToIndex:intent.length - 2])) return true;
  // 取消 plus a request to leave the current state intact still vetoes
  // the first clause. Do not treat 取消筛选 or a quoted field as a stop.
  if ([intent containsString:@"取消"] && [intent rangeOfString:
      @"取消(?:了|吧|掉|这步|这个操作|刚才的操作)?(?:先|就|还是|请)?(?:保持|保留|维持)(?:原样|原状|现状|不变)(?:就好|就行|吧|啊|呀)?$"
      options:NSRegularExpressionSearch].location != NSNotFound) return true;
  // A spoken stop can follow a complete task filter. Keep this ahead
  // of the closed-list exceptions. Explicit dictation was split above.
  if ([intent containsString:@"别"] && [intent rangeOfString:
      @"(?<![分差类级特区识个])别(?:再|真的?|给我|帮我)?(?:执行|操作|做了|动手)(?:了|吧|啊|哈|呀)?$"
      options:NSRegularExpressionSearch].location != NSNotFound) return true;
  // A change of mind can follow a valid navigation, with or without
  // punctuation. The object of a dictation was excluded above.
  if ([intent containsString:@"不"] && [intent rangeOfString:
      @"(?:^|但是?|不过|可是|还是)我?(?:先|暂时|就|还是)?不(?:去|过去|切换?|跳|进|打开|开|看|点|选|改|做|弄|用)了[吧啊呀]?$"
      options:NSRegularExpressionSearch].location != NSNotFound) return true;
  // An abandoned option can be followed by a new label. Keep the
  // objection local even when Speech uses 弄 instead of 点 or 选.
  if (intent.length <= 64 && [intent rangeOfString:
      @"^(?:现在|麻烦你?|劳驾|给我|请你?|帮我|替我|先){0,4}(?:别|不要?)弄"
      options:NSRegularExpressionSearch].location != NSNotFound) return true;
  // Withhold a dismissed library tab even when the user follows
  // it with a complete replacement. Only the local readers can agree.
  if (intent.length <= 64 && [intent rangeOfString:
      @"^(?:现在|麻烦你?|劳驾|给我|请你?|帮我|替我|先){0,4}(?:别|不要)管(?:[这那](?:些|个))?(?:文件资料|经验记忆)"
      options:NSRegularExpressionSearch].location != NSNotFound) return true;
  // A correction may lack a standalone cancellation verb. Keep it
  // under the same local veto as “别点 A”, even before the second noun.
  // This only withholds audio; the native layer cannot select a label.
  if (intent.length <= 64 && [intent rangeOfString:
      @"^(?:现在|麻烦你?|劳驾|给我|请你?|帮我|替我|嘿|助手|搭档){0,5}(?:全部|已开启|已完成|已暂停|应用|插件|技能|[mM][cC][pP]|文件资料|经验记忆)(?:这个|那个)?(?:说错|口误|不点了|不选了)"
      options:NSRegularExpressionSearch].location != NSNotFound) return true;
  if (intent.length <= 64 && [intent rangeOfString:
      @"^(?:现在|麻烦你?|劳驾|给我|请你?|帮我|替我){0,3}(?:不是.{2,14}(?:点|选|我想?要的是)|(?:先?(?:点|选|切换?[到至成]|换[到成])|我(?:想|要)看).{1,20}?(?:说[错反]|口误))"
      options:NSRegularExpressionSearch].location != NSNotFound) return true;
  if (intent.length <= 64 && [intent rangeOfString:
      @"^(?:现在|麻烦你?|劳驾|给我|请你?|帮我|替我|嘿|助手|搭档){0,5}[把将]?(?:任务状态|状态|分类|类别|标签页?|页签|选项卡)(?:先|帮我|给我|替我)?(?:我刚(?:才|刚)?说|选|改成|换成|调到|切换?到).{1,16}?(?:说[错反]|口误)"
      options:NSRegularExpressionSearch].location != NSNotFound) return true;
  if ([intent rangeOfString:@"(?:没(?:有)?|不(?:打算|准备|是要)?)(?:发出?|发送|下达|下|给你下|提)(?:任何|什么|这个|这条)?(?:操作|控制|执行|语音)?(?:指令|命令)"
                    options:NSRegularExpressionSearch].location != NSNotFound) return true;
  // Preserve an independent stop after a complete question. It must
  // not disappear when the following word looks like a field guard.
  if ([words rangeOfString:@"[?？][，,]?(?:先)?别动[啊呀哈。！!]*$" options:NSRegularExpressionSearch].location != NSNotFound) return true;
  // Keep reported speech inert if only the alternate recognizer retained
  // the speaker attribution. Dictation payloads have already been split off.
  if ([intent rangeOfString:@"(?:^(?:哎|啊|嗯|诶|那个|对了){0,3}|刚刚?|刚才|之前|方才|上次|昨天|上午|前面)(?:那个|这位|那位)?(?:(?:小|老)[\\u3400-\\u9fff]{1,2}|[\\u3400-\\u9fff]{0,3}(?:老师|经理|主管|同事|组长|总监|同学|主任|同伴|同桌|总)|有人|别人|对方)(?:刚才|刚刚?|还|又|特意|也|之前|曾经)?(?:跟[我你他她]|对[我你他她])?(?:说|问|要求|建议|提到|提议|让[我你]|叫[我你])"
                    options:NSRegularExpressionSearch].location != NSNotFound) return true;
  if ([intent rangeOfString:@"^(?:刚刚?|刚才|之前)?(?:朋友|同学|客户|家人)(?:说|问|让我|要我)" options:NSRegularExpressionSearch].location != NSNotFound)return true;
  if (ClientObservationCandidate(intent)||CanvasObservationCandidate(intent)) return false;
  // Only an explicit request to explain or point can accompany a brake.
  // An unrelated operation later in the breath cannot restart automation.
  if ([intent rangeOfString:@"^(?:哎呀?|诶|欸|唉|嗯|喂){0,2}(?:麻烦你?|请你?|你)?先?(?:等一下|停一下|打住|等等|停下来).*(?:再|然后|接着|继续|直接|打开|关闭|点击|跳到|切到|切换|帮我|输入|写入)"
                  options:NSRegularExpressionSearch].location != NSNotFound) return true;
  // A trailing destructive operation cannot become a page inspection.
  if ([intent rangeOfString:@"删(?:除|掉)?了?(?:这个|那个|全部|所有|选中的|这些|那些)?(?:文件|文档|插件|任务|应用|账户|账号)"
                    options:NSRegularExpressionSearch].location != NSNotFound) return true;
  // A read-only qualification can trail a complete question. Do not
  // discard its audio as a command retraction. A suffix on an action,
  // a standalone stop and the original wording still reach the vetoes.
  if (intent.length <= 96 &&
      [intent rangeOfString:@"(?:多少|哪些|什么|几[份个项条]|哪几|叫啥|叫什么|有没有|是否).{0,12}(?:就|只)(?:看看|查查|问问|看一下)先?不操作[啊呀哈吧]?$"
                    options:NSRegularExpressionSearch].location != NSNotFound)
    intent = [intent stringByReplacingOccurrencesOfString:@"不操作[啊呀哈吧]?$" withString:@""
      options:NSRegularExpressionSearch range:NSMakeRange(0,intent.length)];
  if ([intent rangeOfString:@"不(?:再|要再|用再|要|用)?(?:给我|帮我)?(?:操作|执行|动手|弄了|做了|干了|改了|换了|开了|去做)|(?:不必|不用|无需)(?:真的?|再)?(?:去|做|执行|处理)|(?:刚[刚才]|之前|方才|上次)(?:我们?|他说|她说|你)?说(?:过|的|要|让|把|帮|请|清|切|打|关|改|换|搜|收|删|设)|本来(?:想|是要|打算)|反悔|(?:当|就当)(?:我)?没说|没(?:有)?(?:叫|要求|同意|批准)(?:你|真|要|去|执行|操作)?|(?:先|现在|还是|这次|就)?取消(?:了|吧|哈|呗|命令|这次|刚刚|我的请求)|作废|收回(?:我|刚[刚才]|上[一条])" options:NSRegularExpressionSearch].location != NSNotFound) return true;
  // Optional second-person address has the same scope as “帮我”.
  // Leave the rest of the utterance intact for the independent vetoes.
  if ([words hasPrefix:@"你帮我"] || [words hasPrefix:@"您帮我"] ||
      [words hasPrefix:@"你替我"] || [words hasPrefix:@"您替我"]) words = [words substringFromIndex:1];
  // A fully named reset can preserve other facets. An omitted target
  // or generic "别动" is still a stop. The app also verifies the fields
  // are distinct and that the page still owns both controls.
  // A tab name embedded in a preservation clause is sometimes spelt
  // phonetically. Compare only that noun, with tones, on a local copy.
  // The original text and both verbs still go to the controller.
  NSString *resetWords = words;
  if (words.length <= 72 && [words containsString:@"搜"]) {
    NSRange noun = [words rangeOfString:
        @"\\p{Han}{2}(?=(?:就|都|也)?(?:别|不要|不用)(?:动|改|换|切换)(?:哈|啊|呀)?[。!！]*$)"
        options:NSRegularExpressionSearch];
    if (noun.location != NSNotFound) {
      NSString *label = [words substringWithRange:noun];
      if ([[label stringByApplyingTransform:NSStringTransformMandarinToLatin reverse:NO]
            isEqualToString:[@"页签" stringByApplyingTransform:NSStringTransformMandarinToLatin reverse:NO]])
        resetWords = [words stringByReplacingCharactersInRange:noun withString:@"页签"];
    }
  }
  // A sort may be restricted to order alone. Require the field,
  // direction and an explicit, separate set of preserved facets.
  // The main process rechecks both readings and the live list.
  if (intent.length <= 58 && [intent rangeOfString:
      @"^(?:哎|请你?|麻烦你?|帮我|给我|把|将|先|再|这[些批]|当前|的|文件|列表){0,6}(?:排序(?:方式|顺序)?)?(?:改[成为]|换[成为]|切[到回]|设[成为]|调整?到|按){1,2}(?:文件名(?:称)?|名称|更新时间|修改时间|文件大小)(?:按|用)?(?:[升生声降]序|从?小到大|从?大到小)(?:排列?|排序)?(?:其[它他余]|别的)(?:的)?(?:条件|筛选(?:条件)?|选项)(?:就|都|也)?(?:别|不要|不用)(?:动|换|改|碰|改动)[哈啊呀吧]?$"
      options:NSRegularExpressionSearch].location != NSNotFound) return false;
  // Relative file ordering may name the edge instead of the direction.
  // Keep this gate structural: an explicit key, a destination edge, and
  // only a preservation clause. Changing a file itself never qualifies.
  if (intent.length<=68 && [intent rangeOfString:
      @"^(?:请你?|帮我|把|将|给我|先|再|当前|文件|列表){0,6}(?:(?:排序|顺序)(?:方式)?(?:调一?下|调整一?下|换一?换|改一?改)?)?(?:按(?:照)?(?:文件)?(?:大小|体积|更新(?:时间)?|日期)(?:排序|排列|排)?)?(?:让|把|给我)?(?:文件)?(?:最|较|比较|更)?[大小新旧]的?(?:文件|资料|文档)?(?:优先)?(?:放|排|靠|摆)(?:在|到)?最?[前后](?:头|面|边)?去?(?:别的|其[他它余])的?(?:条件|限制|选项|筛选(?:条件)?)(?:先|都|也)?(?:别动|别改|不动|不要动|不用动|保持不变|不变|保留|照旧)[哈哦啊]?$"
      options:NSRegularExpressionSearch].location != NSNotFound) return false;
  if (intent.length<=64 && [intent rangeOfString:
      @"^(?:请你?|帮我|把|将|给我|先|再|就|刚才|之前|当前|现在|那|这|个|的){0,7}(?:关键[字词]|搜索框|搜索词)(?:清[空除掉理了]|去掉|拿掉)(?:别|不用|不要)(?:动|碰|改)(?:(?:刚才|原来|当前|现有)的?)?(?:格式(?:[和及跟]?来源)?|来源(?:[和及跟]?格式)?)[哈啊哦]?$"
      options:NSRegularExpressionSearch].location != NSNotFound) return false;
  // A previous search, not the underlying data. Both clauses and
  // their distinct fields must be present.
  if (words.length <= 72 && [resetWords rangeOfString:
      @"^(?:请|把|将|帮我|给我|就|先)*(?:刚才|之前|当前|现在)?(?:(?:搜(?:索)?|收)(?:过)?的)?(?:这|那)?个?(?:关键[词字]|搜索词)(?:清[空除掉理]|删掉|去掉)(?:就好|就行|吧|呀|哈)?[，,]?(?:现在|之前|当前|刚才)?的?(?:任务)?(?:状态|分类|类型|排序|格式|页签)(?:也|先|都)?(?:别|不要|不用)(?:动|换|改|切换)[哈啊呀]?[。!！]*$"
      options:NSRegularExpressionSearch].location != NSNotFound) return false;
  if (words.length <= 72 && [resetWords rangeOfString:
      @"^(?:哎|唉|嗯|那|请|帮我|给我|替我|把|将|先|再|现在|当前|的|[，,])*(?:搜索(?:栏|框|词|条件)?(?:里的?)?|关键[字词]|(?:任务)?(?:类型|状态)(?:的选择)?)(?:给我|帮我)?(?:清[空除掉理了]|重置|去掉|抹掉|拿掉)[呗吧哈呀]?[，,]?(?:(?:当前|现在)(?:的|这个)?)?(?:其[他它余](?:条件|筛选|选项)|状态|类型|分类|排序|页签)(?:就|都|也)?(?:别|不要|不用)(?:动|改|换|切换)(?:哈|啊|呀)?[。!！]*$"
      options:NSRegularExpressionSearch].location != NSNotFound) return false;
  if (words.length <= 72 && [words rangeOfString:
      @"^(?!.*(?:等等|说|转述|刚才|不对|如果|撤回|算了|删除|先别|改主意|取消|不看|不是)).{0,12}(?:只|仅)(?:看|显示|留|保留).{0,15}(?:组件|全局|开启|完成|暂停).{0,8}(?:状态|类型)(?:就|先|暂时)?(?:不用管|不用改|别改)[吧哈呀]?[。!！]*$"
      options:NSRegularExpressionSearch].location != NSNotFound) return false;
  if (words.length <= 64 &&
      [words rangeOfString:@"^(?:请你?|麻烦你?|帮我|能不能帮我)(?!(?:.*(?:先别|不要|不许|没有|取消|删除|密码|支付|发给|打开|关闭|哪|什么|安装|执行|确认|说|算了|提交)))\\p{Han}{2,3}(?:技能|应用|插件|[mM][cC][pP])(?:那个|这个|那一|这一)?(?:分类|页签|栏目|栏)(?:行不|型不|行不行|可以吗|好不好|行吗)[啊呀]?[?？]?$" options:NSRegularExpressionSearch].location != NSNotFound) return false;
  // A negative scoped exclusively to the unaddressed cards can accompany
  // an explicit rename. Keep punctuation at the value boundary. A
  // separate correction inside the value must not be swallowed here.
  if (words.length <= 112 && [words rangeOfString:
      @"^(?:请你?|帮我|就|给我|先|只|把|将){0,6}(?:[左右][上下](?:角|方|边)?|(?:当前|正|已经?)?(?:选中|圈选)|第[一二两三四五六七八九十0-9]{1,2})的?[，,]?(?:那|这)?(?:一?[个张块])?(?:卡片|卡块|组件|卡)?的?[，,]?(?:标题|名称|名字)(?:改成|改为|换成|设为|改叫|设置为)[：:]?(?!(?:.*(?:如果|假如|撤销|撤回|不对|删除|密码|执行|付款|转账|发送|等等|改口|算了|先停|停一下|取消|放弃|说|先别|别改了|别动了|别碰了|不改|然后|并且|同时)))[“「《\"]?[\\p{L}\\p{N}·_-]{1,54}?[”」》\"]?[，,。]?(?:别的|其[他它余])的?(?:卡片|组件|内容|地方|部分|设置|尺寸|字段)?(?:也|都|先|一律)?(?:别动|不用动|别碰|别改|不变|保留|不动|保持不变|照旧|不要改|不要动)[啊哦哈呀吧]?[。!！]*$"
      options:NSRegularExpressionSearch].location != NSNotFound) return false;
  // A retained dimension in an explicit size match is a field
  // constraint. Keep audio only for a closed pair of board roles.
  // The host must resolve both of them against the visible board.
  if (intent.length <= 88 && [words rangeOfString:@"[?？]" options:NSRegularExpressionSearch].location == NSNotFound &&
      [intent rangeOfString:@"(?:同[宽高]|一样|相同|一致|相等)(?:的?[宽高]度?)?(?:宽度?|高度?)(?:保持不变|别动|不变|不动|不要改)[吧哈啊哦]?$"
                    options:NSRegularExpressionSearch].location != NSNotFound) {
    NSString *role=@"(?:[左右][上下](?:角|方|边)?|(?:当前|我|现在)?(?:圈选|选中)(?:项)?|(?:倒数)?第[一二两三四五六七八九十0-9]{1,3})(?:的|这个|那个|这张|那张|张|个|块|卡片|卡块|卡|组件){0,4}";
    NSString *pair=[NSString stringWithFormat:@"^(?:请你?|帮我|给我|先|再|只|就){0,4}(?:把|将|让|按(?:照)?|照着|参考|参照|以)?%@(宽度?|高度?|尺寸|大小)?(?:来|为准|把|将|让|和|跟|与|改|调|调整|设|设置|成|得|到|为){1,6}%@(宽度?|高度?)?(?:改|调|调整|设|设置|保持|成|到|为){0,4}(?:同[宽高]|一样|相同|一致|相等)(?:的?[宽高]度?)?(?:宽度?|高度?)(?:保持不变|别动|不变|不动|不要改)[吧哈啊哦]?$",role,role];
    if ([intent rangeOfString:pair options:NSRegularExpressionSearch].location != NSNotFound) return false;
  }
  // Preserve bounded board field changes and their typed undo through
  // segmentation. The host still compares the two final actions against
  // the live target, capability permissions and last change receipt.
  if (intent.length <= 90 &&
      ([intent rangeOfString:@"^(?:请你?|先|麻烦你?|帮我|把|给我|将|当前|现在|我|刚才){0,6}(?:选中的?|选的|圈选的?|[左右][上下]角?|第[一二两三四五六七八九十0-9]{1,3})(?:那|这)?(?:个|张|块)?(?:组件|卡片)的?(?:宽度?|高度?)(?:给我|帮我)?(?:调|调整|改|变|设|设置)(?:成|到|为)[一二两三四五六七八九十百千零0-9]{1,9}(?:个)?(?:像[素速]|px)(?:就好|就行|即可)?(?:其它|其他|其余|别的)(?:的|部分|地方|内容)?(?:都)?(?:不变|照旧|不用改动?|别动|不要动|保持原样)[啊哈呀吧]?$"
                   options:NSRegularExpressionSearch].location != NSNotFound ||
       [intent rangeOfString:@"^(?:请你?|麻烦你?|帮我|替我|我想|先|把|给我|就){0,4}撤[回消销掉](?:一下)?(?:上一?[步次轮回]|刚才|刚刚)(?:的|那次|那步|给|对|把){0,3}(?:看板上?的?|画布上?的?)?(?:卡片|组件)的?(?:修改|改|更改|调整|调|换)?(?:名字?|名称|标题|宽度?|高度?)的?(?:那一?步|那次)?(?:操作|修改|调整|变更)?(?:就好|就行|吧|哈)?$"
                   options:NSRegularExpressionSearch].location != NSNotFound)) return false;
  if(intent.length<=90&&[intent rangeOfString:@"^(?:请你?|帮我|把|给我|先|再|麻烦你?){0,4}(?:撤[回消销掉]|还原)(?:一下)?(?:刚才|刚刚|上一步|上次)的?[左右][上下](?:角|方|边)?(?:的|那|这|一|张|块|个|卡片|组件){0,6}(?:的)?(?:更名|改名|标题|名称|名字|宽度?|高度?)(?:操作|调整|改动|修改)?(?:(?:然后|再|顺便)?(?:看看|看下|读出|核对|确认)(?:一下|下)?(?:名字|标题|名称|尺寸|宽度?|高度?)(?:回去没|恢复了没|还原了没|是什么|是多少|对不对|正确吗)?)?[呀哈吧啊]?[?？]?$"
      options:NSRegularExpressionSearch].location != NSNotFound)return false;
  // Only this dimension of the last edit. The command layer checks the undo receipt.
  if(ConstrainedDimensionUndo(words))return false;
  // A tab with an explicit "stay out of the full app" constraint.
  // The main process must still verify the same two labels and context.
  if (KeepRightTabOnly(intent)) return false;
  // Only a complete side-list preference can carry a "leave the rest"
  // suffix. An independent withdrawal, an unrelated domain or any text
  // after the suffix must retain the normal native veto.
  if (words.length<=82 && [words rangeOfString:@"^(?:请你?|先|再|帮我|把|将|麻烦你?|现在){0,6}左[侧边](?:边?栏)?的?(?:会话|绘画)(?:列表)?的?(?:顺序|排列|分组|显示方式)?(?:改|切换?|调整?|换|设置?)(?:成|回|为|到)?(?:按(?:照)?)?(工作区|目录|时间|最近(?:使用)?)(?:来)?(?:分组|显示|排列|排序|排)?[，,]?(?:别的|其他|其余|其它)(?:的|地方|部分|设置|条件)?(?:全部|都)?(?:别动|不变|保留|照旧|不动|保持原样)[吧啊哦。!！]*$" options:NSRegularExpressionSearch].location != NSNotFound) return false;
  if (words.length<=86 && [words rangeOfString:@"^(?:看看|核对一?下|确认一?下|检查一?下)?(?:刚才|刚刚|上一步)(?:的|改的|改完|调的|修改的|换的|切换的|调整的|操作的?)(?:有没有生效|生效了?没|有没有变化|怎么样了?|对不对)[,，。]?(?:(?:核对|确认|检查|看)一?下(?:[左右底][侧部边下]|[左右底][侧部边下][栏屏]|会话|分组|[叶页]签|排序|显示|状态|面板|选的|选中|打开的|的|和|跟|与|还有|、){1,14}(?:对不对|对了没|是不是对的|有没有变))?[呀哈啊。?？]*$" options:NSRegularExpressionSearch].location != NSNotFound) return false;
  // Page-state questions are answered by the client. This gate admits
  // audio only; both transcripts must still pass the controller's vetoes.
  NSString *uiQuestion = [words stringByReplacingOccurrencesOfString:
      @"(?:请|也|就|先)?(?:别|不用|不要|不想)(?:给我)?(?:改动?|动|修改|变动|更改|换|切换?|跳转)(?:(?:当前|现在|刚才|原来|已有|现有|我)的?)?(?:页(?:面|签)?|(?<=切)叶|界面|见面|设置|筛选(?:条件)?|条件|状态|排序|分类|列表|选项|主题|内容|位置|标签页|什么|啥)(?:哈|啊|哦|了|呀|吧)?"
      withString:@"" options:NSRegularExpressionSearch range:NSMakeRange(0, words.length)];
  // The on-device prefix may end halfway through a read-only qualifier.
  // A complete final still has to be admitted by the controller.
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:
      @"^(?:先|请)?(?:别|不要|不用)(?:乱)?(?:改动?|动|换|操作)[呀啊哈哦]?[，,]?(?=(?:只|就|告诉|帮我|跟我|给我|替我|我只|我想|我就))"
      withString:@"" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:
      @"^((?:研究)?(?:画布|画板|看板|卡片|列表|页面|屏幕|界面|筛选|分类|排序|内容|条件))(?:请|先)?(?:别|不要|不用)(?:乱)?(?:改动?|动|碰|变化?)[啊呀哈哦]?"
      withString:@"$1" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  if ([uiQuestion rangeOfString:@"(?:名称|名字|数量|多少|哪些|几[项条个]).{0,14}(?<!先)别动$"
        options:NSRegularExpressionSearch].location != NSNotFound)
    uiQuestion = [uiQuestion substringToIndex:uiQuestion.length-2];
  // Only normalize a description inside the question gate. The
  // controller receives both original readings for final verification.
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"(?:别乱(?:动|改|碰)?|别动(?:它们?|他们?|这些)|(?:就|只)(?:看看|查查|问问|看一下)先?不操作)(?:啊|了|呀|哈)?[。!?！？]*$"
      withString:@"" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  // A trailing request for a spoken answer is not attribution. No action
  // suffix is accepted and the ordinary question exclusions still apply.
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"((?:多少(?:[个项份条张页]|字节)?|几[个项条份成张页]|什么|啥|哪些|名称|名字|比例|占比)(?:插件|文件|技能|任务|条目|结果|卡片|文档|资料)?)[呢呀啊]?[，,]?你说(?:下|一下|说)(?:呗|吧|哈|呀|啊)?[。！!?？]?$"
      withString:@"$1报一下" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"(?:给我|跟我|帮我|替我)说(?:下|一下|说)"
      withString:@"报一下" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"(?<!不)对不对(?=.{0,12}(?:或|还有|以及)|[?？呀啊]?$)"
      withString:@"是否正确" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  // In a retrospective check, the adjustment describes a completed action.
  // Limit the rewrite to a named setting followed by a check of its result.
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"(排序|分组|筛选|主题|分类|尺寸|高度|宽度)调整[得的地]?(?=是否正确)"
      withString:@"$1" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"(?:没(?:有)?|未)打开的|(?:有没[有]?|是否)打开"
      withString:@"是否开着" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"^(?:请|先)?(?:不用|不要|别)(?:点开|打开|展开|进去)(?:这(?:个|条)|任何|那个)?(?:任务|项目|文件|条目|页面|详情|插件|技能)(?:详情)?(?=.{0,42}(?:名字|名称|状态|多少|第))"
      withString:@"" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"(?:名字|名称|开关状态|数量|排序方向)(?:帮我|给我)?(?:念|读)?(?:一下|一遍|下)?[，,]?(?:请|先)?别改[。!！]*$"
      withString:@"名称" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"同事分享(?:给我|过来|来)?的(?=(?:那个|这个)?(?:研究)?看板.{0,19}(?:能编辑|可编辑|只读|锁住|锁定))"
      withString:@"" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"(?:念|读|报)(?:一下|一遍|出来)?[，,]?我?(?:核对|和对|确认|检查)(?:一下|下)?(?:改名|标题|名称)(?:对不对|对了没|是否正确)[呀啊哈]?[。?？]*$"
      withString:@"核对名称" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  // "刚调整的…" is an antecedent for inspection, not a second edit.
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"刚(?:才|刚)?(?:调(?:整)?|改|修改)(?:好|过|完)?的(?=(?:那|这)?(?:些|[一二三四五六两1-6]?[个块张])?(?:卡片|组件|条目)(?:的)?(?:状态|尺寸|标题|大小|位置))"
      withString:@"当前的" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  // Result references name a set that is already displayed. The main
  // process checks the ordinal and the exact cardinality in that window.
  // Do this only inside the question gate, leaving every veto intact.
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"(?:搜(?:索)?|筛选?|查找?|检索|过滤)(?:出来的?|到了?的?|出的)[，,]?(?:这|那)(?:[一二两三四五六1-6])?[个项条]"
      withString:@"结果" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"刚(?:才|刚)?(?:调整?|改|修改)(?:好|过|完)?的(?=(?:那|这)(?:些|[一二三四五六两1-6]?[张个块])(?:现在|目前|当前)?(?:多大|尺寸|大小|宽|高|占用|标题|位置))"
      withString:@"卡片的" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  // The local recognizer can stop on the first syllable of the noun.
  // Treat state verification separately from a standalone correction.
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"((?:卡片|组件|看板|张卡).{0,38}?)会不会(?=有?(?:重|遮|叠|盖))"
      withString:@"$1是否" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"((?:卡片|组件|看板|列表|面板|条目|任务|工具).{0,28}?(?:状态|结果|尺寸|位置|类型|数量|设置))对不对(?=[，,。]*(?:有没有|是否|还有|[。?？]*$))"
      withString:@"$1是否正确" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  if (RecentObjectCheck(uiQuestion)) return false;
  // Distinguish an observed state from an imperative to open a panel.
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"打开的(?=是|哪|什么|啥)|打开了没(?:有)?" withString:@"显示的"
      options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  // In a read-only question a participle can identify the result set
  // without explicitly naming its list. Do not rewrite imperatives.
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"(?:搜(?:索)?|筛选?|查找?|检索|过滤)(?:出来|出|到)的(?=.{0,18}(?:叫|哪|有几|多少|名称|名字|状态|大小))"
      withString:@"列表的" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"(?:启用|停用|禁用|开启|关闭|暂停|完成)(?:的)?(?:和|与|跟|还有|以及)没(?:有)?(?:启用|停用|禁用|开启|关闭|暂停|完成)的(?=.{0,9}(?:几|哪|有啥|多少|名字|名称))"
      withString:@"列表的" options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  // Explicit state checks are candidate reads, including cross-panel
  // questions. Keep the full raw utterance for the client-side validator.
  uiQuestion = [uiQuestion stringByReplacingOccurrencesOfString:@"((?:都|是|已经|现在|是否))收起来了(?=吗|没|对吧)" withString:@"$1折叠了"
      options:NSRegularExpressionSearch range:NSMakeRange(0,uiQuestion.length)];
  if (words.length <= 96 &&
      [uiQuestion rangeOfString:@"(?:现在|目前|这里|这边|这几条|当前).{0,10}(?:多少|几)[条项个](?:.{0,8}(?:叫|名称|名字|已[经完启暂]|状态|完成|做完))|(?:刚才|刚刚|上一句)(?:你|报|读|念|过|提|出|列|到|的|了){0,7}(?:那|这)?[一二三四五六两1-6几]?(?:条|项|个|些)|(?:前|后|头)(?:面|边|头|排)?的?那?[一二三四五六两1-6][条项个](?:当中|里|中)|(?:名称|标题|名字)(?:里[头边面]?|中|上)?(?:是)?(?:带|含|包含|有|以).{1,28}的|[左右][上下].{0,32}(?:选中|像素|尺寸|宽|高|标题|名称)|右侧[平评屏](?:(?:现|线)在.{0,12}|(?:当前|目前)?)(?:选中|开了|显示|停在|激活)|侧边栏|边栏|面板|体积|文件大小|语音(?:指令|控制)(?=.{0,16}(?:能|支持|可以).{0,8}(?:做|干|些|什么|啥))|左右两?[边侧]|[左右](?:边|侧|手边|面)(?:那块|那栏|面板|当前|现在|正|开着|显示|停在)|[左右底](?:边|侧|部|下|手边?)(?:的)?(?:[栏蓝兰拦]|屏|面板|窗口|那块)|[页夜叶]签|标签页|[左右](?:侧|边)(?:的|现在|当前)?选中|(?:用量|配额|额度)(?=.{0,15}(?:重置|恢复|刷新|到期))|会话列表|页面|界面|应用|任务|插件|技能|(?i:MCP)|侧边[兰蓝拦]|知识库|文件|资料(?=.{0,8}(?:多少|几份|哪些|有没有|几条))|卡片|张卡|卡的?(?:宽高|尺寸|高度|宽度)|看板|画板|画布|组件|结果|条件|匹配项|排序|分类|条目|筛选|状态|类型|主题|会话|工作区|深色|浅色|当前页|几类|列表|(?:排在?|位于)(?:第[一二三四五六七八九十两0-9]{1,3}|最后|最前)(?:面)?的?[这那]?[项份个条]|(?:这|那)[一二三四五六两1-6]?张(?:现在|当前|目前)?(?:宽|高|标题|尺寸)|(?:这里|这边|当前|总共|一共).{0,12}几[条项个].{0,5}(?:启用|停用|禁用|开着|关着|开关)的|已(?:暂停|完成|开启|启用)|按.{0,6}(?:排|分组)"
                  options:NSRegularExpressionSearch].location != NSNotFound &&
      [uiQuestion rangeOfString:@"(?:[是事][开关]的|(?:展开|收起|折叠|合上|隐藏)(?:着|了|的|状态)*)对吧|没错吧|什么|何时|多久|几点|哪天|哪[个一几里儿种类页些条项]|啥|多少|几[条项个类种份]|是否|是不是|有没有|怎么排|怎么分|还[有剩]|开着|还是|展开了没|收起来了没|收好(?:了)?[没不]|名字|名称|数量|排序方向|(?:启用|开启|完成|暂停|运行)了?没|多大|会不会(?:重叠|压到|挡住)|读[给一出下]|念[给一出下]|报一下|列出|(?:帮我|请|替我|给我)(?:看看|看下|检查|核对)|[吗呢][呀啊]?[?？]$"
                  options:NSRegularExpressionSearch].location != NSNotFound &&
      [uiQuestion rangeOfString:@"整理|调整|改名|重命名|变成|调成|调到|重排|(?<![分差类级特区识个])别(?!的|为)|不要|不许|禁止|先不|没让|如果|要不要|假如|说过|他说|她说|我说|你说|转述|有人|同事|算了|等等|等一|稍等|打住|撤回|取消|不对|改主意|先停|密码|验证码|密钥|隐私|付款|支付|转账|发[送给到]|授权|安装|下载|上传(?!的|过的|来源|文件)|保存|提交|复制|粘贴|写入|填入|修改|改成|换到|切换|打开|关闭|点开|点击|展开一下|收起来|清空|删|新建|创建|切到|执行|启动|添加|移动|挪|操作|只看|只显示|只留|筛出(?!来?的)|筛一下|搜一下|输入"
                  options:NSRegularExpressionSearch].location == NSNotFound) return false;
  // “帮我检查这页是不是…” asks for a document inspection. Keep all the
  // other vetoes; in particular an embedded cancellation still wins.
  if ([words rangeOfString:@"^(?:先|再|在|接着)?(?:请你?|麻烦你?|帮我|帮忙|替我|你(?=看一下|看下|看看|查一下|查查|核对|检查))+(?:看|查|核对|检查|读).{0,32}(?:页|幻灯片|表格|行|列|单元格|正文|标题|图表|图注|栏)"
                  options:NSRegularExpressionSearch].location != NSNotFound &&
      [words rangeOfString:@"(?:修改|改成|替换|换成|填入|打开|关闭|挪到|移到|点击|生成|添加|写入|发送|提交|转发|删除|清空|付款|支付|购买|安装|授权|密码|验证码)"
                  options:NSRegularExpressionSearch].location == NSNotFound) {
    if ([words hasPrefix:@"在帮我"]) words = [words substringFromIndex:1];
    if ([words hasPrefix:@"你看"] || [words hasPrefix:@"你查"] ||
        [words hasPrefix:@"你核对"] || [words hasPrefix:@"你检查"])
      words = [@"请" stringByAppendingString:words];
    words = [[words stringByReplacingOccurrencesOfString:@"是不是" withString:@"是"]
        stringByReplacingOccurrencesOfString:@"是否" withString:@"是"];
  }
  // A positive change on a named client control can end in a request to
  // check its postcondition. Mask only the interrogative inside that
  // suffix. In particular, a standalone “不对” must still cancel the turn.
  if (intent.length <= 110 &&
      [intent rangeOfString:@"筛选|状态|类型|任务|列表|搜索|全局|组件|[左右][上下].{0,20}[宽高]|卡片|标题|面板|侧屏|侧栏|页签|分类|工作区|知识库|格式|文件|排序|最近使用"
                    options:NSRegularExpressionSearch].location != NSNotFound &&
      [intent rangeOfString:@"(?:筛|清空|重置|搜索|调[成为到]|调[左右][上下]|[宽高]调|改成|切[换回到]|换到|设[成为]|打开|展开|收起|排序|关闭).{0,35}(?:(?:核对|和对|和对象|检查|看看|看下|确认|验证|状态是不是).{1,35}|设置对[不部][?？。!！]*)$"
                    options:NSRegularExpressionSearch].location != NSNotFound &&
      [intent rangeOfString:@"建议|能不能|密码|验证码|许可|允许|转账|假如|如果|[他她我你]们?说|上次说|别人|付款|提交|支付|发送|授权|改口|取消|口误|停一下|先停|等一等|怎么|为什么"
                    options:NSRegularExpressionSearch].location == NSNotFound) {
    words = [words stringByReplacingOccurrencesOfString:@"((?:核对|和对|和对象|检查|看看|看下|确认|验证|状态)[^?？不别]{0,24})(?:是不是|(?<![不，,。])对不对(?=[呀啊呢吧。?？!！]*$))"
        withString:@"$1核验" options:NSRegularExpressionSearch range:NSMakeRange(0,words.length)];
    // Keep all hard vetoes below, including a cancellation after a check.
    words = [words stringByReplacingOccurrencesOfString:@"[?？]$" withString:@"" options:NSRegularExpressionSearch range:NSMakeRange(0,words.length)];
  }
  // A temporal expression can be the literal content of a speaker note.
  // Only remove this one narration cue. All withdrawals still win.
  if ([words rangeOfString:@"^(?:请你?|麻烦你?|替我|帮我|给我|先|再|接着)*(?:为|往|在|给)?(?:最后一页|末页|这一?页|当前页|本页|第[一二三四五六七八九十两0-9]+页|封面|封底).{0,6}(?:添|补|加|写).{0,8}备注[，,：:]*(?:[\\p{Han}0-9]{2,24}(?:的时候|之后|之前|时)[，,]*)?(?:提醒|记得|别忘|注意|请记住|务必)"
                  options:NSRegularExpressionSearch].location != NSNotFound)
    words = [words stringByReplacingOccurrencesOfString:@"的时候" withString:@"时"];
  // Keep a literal cover assignment only when the restriction names
  // the opposite field. Both final readings must independently match
  // in the editor. No general exemption for a negative instruction.
  if ([words rangeOfString:@"^(?:请你?|帮我|给我|替我|麻烦你?)*(?:把|将)?封[面免]的?(副|主)标题(?:改成|改为|换成|修改为|写成|替换为)[，,：:]?(?:(?!不|别|说|停|取消|稍等|等等|算了|点击|发送|密码|删除)[\\p{Han}A-Za-z0-9]){1,32}[，,]?(?!\\1)[主副]标题不[要用](?:改|动|碰)[。.]*$"
                  options:NSRegularExpressionSearch].location != NSNotFound)
    words = [words stringByReplacingOccurrencesOfString:@"不要" withString:@"保留"];
  if ([words rangeOfString:@"(?:文件|资料|文档)(?:都|全部|直接|马上)?上传(?!的|过的|来源|文件)|先放一放|不想换页面|不用打开|别改|别打开|同事说|不要|不许|禁止|别点|别开|别展开|别收起|别切换|别新建|不需要|先别|没让|他说|她说|你说|我说|说过|是不是|要不要|会不会|如果|假如|的时候|算了|不对|等等|等一等|稍等|打住|改主意|撤回|别动|停在这|先停"
                  options:NSRegularExpressionSearch].location != NSNotFound) return true;
  // Questions can be the content of an authored page, note or cell. Keep
  // the hard vetoes above, including when the speaker changes their mind.
  NSRange question = [words rangeOfString:@"为什么|是否|怎么" options:NSRegularExpressionSearch];
  if (question.location != NSNotFound) {
    NSString *prefix = [words substringToIndex:question.location];
    if ([prefix rangeOfString:@"(?:写|加|做|建|补|插入|制作|生成).{0,12}(?:页|演示|幻灯片|笔记|单元格|表格|备注)|(?:页|演示|幻灯片|单元格|备注|标题|正文|笔记).{0,20}(?:写|加|补|改成|换成|介绍|说明|讲清|解释|描述|讨论)"
                    options:NSRegularExpressionSearch].location == NSNotFound) return true;
  }
  if ([words rangeOfString:@"[?？]" options:NSRegularExpressionSearch].location == NSNotFound) return false;
  // Interrogative copy after an explicit document target and replacement
  // verb belongs to the document. An undecided edit ("...改成红色吗")
  // still stops here, as do questions asked before the replacement.
  if ([words rangeOfString:@"^(?:(?:请你?|麻烦你?|帮我|替我|给我|把|将|再|接着|然后)[，,]*)*(?:第[一二两三四五六七八九十0-9]+页|这一?页|封面|标题|正文|备注|副标题|单元格|小标题)[^?？]{0,24}(?:换成|改成|改为|写成|写上|替换为)[，,：:]*[^?？]*(?:谁|哪[个里儿边些天]|何时|什么|几[点个天年]|多少|为什么|怎么|如何)[^?？吗呢]*[?？]$"
                   options:NSRegularExpressionSearch].location != NSNotFound) return false;
  // Explicit page + field questions can omit a spoken prefix.
  if ([words rangeOfString:@"^(?:第[一二两三四五六七八九十0-9]+页|封面|当前页|这一?页)(?:的)?(?:两个|2个|左右两?(?:栏|列)|两[栏列])?(?:主标题|副标题|小标题|栏目标题|页标题|标题|正文)[，,]?(?:现在|目前)?(?:分别|各自|都)?(?:写的?是|是|叫|叫做|用了?)(?:什么|啥|多少|几)(?:内容|磅|号|个字)?[?？]$"
                  options:NSRegularExpressionSearch].location != NSNotFound) return false;
  // Short quantitative follow-ups may omit “please check”. Only the
  // controller may admit them, with a matching recent sheet context.
  if ([words rangeOfString:@"^(?:(?:请你?|麻烦你?|帮我|替我)(?:找找|找一下|找)[，,]?)?哪[一1]?[个项组家行列笔类次场道种条位批站轮台][^?？]{1,24}最[高低多少大小][^?？]{0,22}[?？]$"
                  options:NSRegularExpressionSearch].location != NSNotFound &&
      [words rangeOfString:@"改|做|写|算了|开|关|点|剪|建|设|挪|切换|发|提交|删|清空|支付|安装|授权|密码|验证码|隐私|告诉|他说|有人"
                  options:NSRegularExpressionSearch].location == NSNotFound) return false;
  // Topic-first document inspections are still questions. This exemption
  // only admits audio, with an explicit addressee and a document reference.
  if ([words rangeOfString:@"^(?:这|那|当前|第)[^?？]{0,7}(?:请你?|麻烦你?|你?帮我|帮忙|替我)+(?:看|查|核对|检查|读)[^?？]{0,42}(?:页|幻灯片|列|行|表格|表里|字号|单元格|正文|标题|图表|图注|栏)[^?？]*[?？]$"
                  options:NSRegularExpressionSearch].location != NSNotFound &&
      [words rangeOfString:@"修改|改成|换成|填入|挪到|移到|打开|关闭|点击|生成|添加|写入|发送|提交|删除|清空|支付|安装|授权|密码|验证码"
                  options:NSRegularExpressionSearch].location == NSNotFound) return false;
  // An explicitly addressed document inquiry can compare fields. Only
  // let a bounded measurement question through, never an embedded action.
  if ([words rangeOfString:@"^(?:请问|我想问(?:一下|下)?|想请教(?:一下)?|我想了解)[^?？]{0,18}(?:页|封面|图表|表格|正文|标题|单元格|行|列)[^?？]{0,56}(?:多大|几号|几磅|多少|什么|哪个|几栏|几列|几行)[^?？]{0,8}[?？]$"
                  options:NSRegularExpressionSearch].location != NSNotFound &&
      [words rangeOfString:@"改|换|加|补|写|做|填|设为|恢复|打开|关闭|切换|点击|生成|删除|清空|上传|保存|导出|发[给送群至到]|转发|分享|提交|授权|密码|验证码|付款|支付|取消|别|等一下|建议|他说|有人"
                  options:NSRegularExpressionSearch].location == NSNotFound) return false;
  // A direct request for information can end with a question mark. Keep
  // all preceding withdrawal checks and both independent local readings.
  if ([words rangeOfString:@"^(?:请你?|麻烦你?|帮我|替我|我想知道).{0,20}(?:页|幻灯片|行|列|单元格|正文|标题|栏).{0,30}(?:是|叫|有|用|差|占)(?:什么|几|哪个|哪些|多少)[^?？]*[?？]$"
                   options:NSRegularExpressionSearch].location != NSNotFound) return false;
  if ([words rangeOfString:@"^(?:先|再|接着)?(?:请你?|麻烦你?|帮我|帮忙|替我)(?:帮我)?(?:看|查|分析|比较|对比|核对|检查|总结|概括|解释|读)[^?？]+[?？]$"
                   options:NSRegularExpressionSearch].location != NSNotFound) return false;
  return [words rangeOfString:@"^(?:(?:请问)?(?:你|您)?(?:能不能|可不可以|能否|能|可以|方便)(?:帮我|给我|替我|把|打开|切换|去|看|收起|展开|进入)[^?？]+|[^?？]+(?:好吗|行吗|好不好|行不行|可以吗))[?？]$"
                      options:NSRegularExpressionSearch].location == NSNotFound;
}

// A provisional recognizer may hear a transit noun for the replacement
// verb in a dictated question. Require the other local reading to already
// have the exact field address and the real verb. This only preserves a
// stream, never edits either final transcript or dismisses a withdrawal.
// During the silence boundary the last preservation clause can
// still lack its final verb. Hold only a literal prefix which already
// contains the complete operation. A replacement or omitted clause
// in the final MUST NOT consume that permission.
static NSString *PendingCanvasLimit(NSString *draft) {
  if (!draft.length || draft.length>100) return nil;
  NSCharacterSet *pauses=[NSCharacterSet characterSetWithCharactersInString:@"，,、。 \t\n"];
  NSString *s=[[draft componentsSeparatedByCharactersInSet:pauses] componentsJoinedByString:@""];
  if ([s rangeOfString:@"[宽高]度(?:都|也|得|要|给我){0,3}(?:保(?:持原?)?|留)?$" options:NSRegularExpressionSearch].location==NSNotFound) return nil;
  for (NSString *tail in @[@"保留",@"留着",@"留",@"着",@"保持原样",@"原样",@"样"]) {
    NSString *full=[s stringByAppendingString:tail];
    if (CanvasObservationCandidate(full) && !CommandCaution(full)) return s;
  }
  return nil;
}

static bool FulfilledCanvasLimit(NSString *draft, NSString *final) {
  if (!draft.length) return true;
  NSCharacterSet *pauses=[NSCharacterSet characterSetWithCharactersInString:@"，,、。 \t\n!！"];
  NSString *s=[[final componentsSeparatedByCharactersInSet:pauses] componentsJoinedByString:@""];
  return [s hasPrefix:draft] && s.length>draft.length && CanvasObservationCandidate(s) && !CommandCaution(final);
}

// These rules only adjust the endpoint. No text or UI action is
// synthesized here. Both recognizers must still return their finals.
static NSString *const NavigationPage = @"(?:工作首页|首页|笔记|电子表格|表格|演示文稿|研究看板|知识库|插件中心|定时任务|计划任务|图像工厂|聊天)";

static bool ClosedNavigation(NSString *words) {
  if (!words.length || words.length > 36) return false;
  // “把…打开” already has an object. An open-ended “打开” must retain
  // the usual long pause. Keep commas at the end and extra clauses out.
  static NSRegularExpression *const pattern = [] {
    NSString *pane = @"(?:[左右](?:侧边?栏|边栏)|右侧屏|底部面板)";
    NSString *workspace = @"(?:工作首页|研究看板|知识库|插件中心|定时任务|计划任务|图像工厂)";
    NSString *view = @"(?:的|[这那]个)(?:页面|界面)";
    NSString *action = @"(?:展开来?|打开|显示|折叠(?:起来)?|隐藏(?:起来)?|收起来?)";
    NSString *request = [NSString stringWithFormat:
        @"^(?:(?:请你?|帮我|给我|替我|劳驾|麻烦你?|顺手|帮忙|带我|我想|我要|先|再|(?:咱们?)?现在就?|接下来|然后|接着|马上|直接|赶紧|立刻|快点?)[，,]?){0,4}"
         "(?:(?:打开|点开|调出|进入?|去|到|转到|前往|切换?[到去回]|跳到|回到|返回到?)(?:一下)?%@(?:[这那]一?页|页面)?|"
         "(?:打开|调出|进入?|前往|转到|切换?到|去)(?:一下|下)?%@%@|"
         "[把将]当前(?:页面|界面)(?:转到|换到|切换?到|跳到)%@(?:%@)?|"
         "去?[把将]%@%@(?:给我)?(?:打开|调出来)(?:一下)?|"
         "(?:把|将)%@(?:打开|调出来)|%@(?:一下)?%@|(?:把|将)%@%@(?:一下)?)[吧呀啊呗]?[。！!]?$",
        NavigationPage, workspace, view, workspace, view, workspace, view, NavigationPage, action, pane, pane, action];
    return [NSRegularExpression regularExpressionWithPattern:request options:0 error:nil];
  }();
  NSString *s = [words stringByReplacingOccurrencesOfString:@" " withString:@""];
  if ([pattern firstMatchInString:s options:0 range:NSMakeRange(0,s.length)]) return true;
  // A directed pane can include a demonstrative. Keep the same quiet
  // sample requirement and the same withdrawal budget as a short name.
  if (![s containsString:@"栏"]) return false;
  static NSRegularExpression *const assigned = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:(?:嗯|哎|诶|欸|嘿|请你?|麻烦你?|劳驾|帮我|给我|替我|顺手|先|再|现在就?|赶紧|马上|立刻|快点?|直接)[，,]?){0,4}"
       "(?:把|将)[左右][边侧]的?(?:[这那]一?个)?(?:侧边?栏|边栏)(?:给我?|替我|帮我|马上|赶紧|直接|快点|先)?"
       "(?:展开来?|打开|显示|折叠(?:起来)?|隐藏(?:起来)?|收起来?)(?:一下)?[吧呀啊呗]?[。！!]?$"
      options:0 error:nil];
  return [assigned firstMatchInString:s options:0 range:NSMakeRange(0,s.length)] != nil;
}

// Keep left-rail location and page together. Only the final may ask
// for remaining time. Never shorten the endpoint for a partial rail
// name or turn it into an unqualified shortcut.
static bool RailNavigation(NSString *words) {
  if (words.length > 52 || ![words containsString:@"左"]) return false;
  static NSRegularExpression *const pattern = [] {
    NSString *request = [NSString stringWithFormat:
        @"^(?:(?:好[的了]?|嗯|那|现在|接下来|然后|接着|再|先|就|请你?|麻烦你?|劳驾|替我|帮我|给我|顺手|帮忙|你|在客户端|客户端)[，,]?){0,6}"
         "(?:打开|点开|切换?到|点击|轻点|点按|点)(?:一下|下)?[，,]?左(?:侧边?栏|边栏|侧|边)(?:上|里)?的?"
         "(?:%@|主页|演示|图像)(?:的?(?:入口|按钮|图标))?(?:吧|谢谢)?[。.!！]?$",NavigationPage];
    return [NSRegularExpression regularExpressionWithPattern:request options:0 error:nil];
  }();
  NSString *s = [words stringByReplacingOccurrencesOfString:@" " withString:@""];
  return [pattern firstMatchInString:s options:0 range:NSMakeRange(0,s.length)] != nil;
}

// A verb at the end normally waits for an object. In two complete
// 把… clauses the objects have both been named. This only sets the
// silence budget. Final transcripts still go through the UI planner.
static bool AssignedSidebars(NSString *words) {
  if (words.length < 12 || words.length > 60 ||
      ![words containsString:@"左"] || ![words containsString:@"右"]) return false;
  static NSRegularExpression *const pair = [] {
    NSString *subject = @"(?:把|将)([左右])(?:侧边?栏|边栏)";
    NSString *command = [NSString stringWithFormat:
        @"^(?:(?:请你?|麻烦你?|帮我|给我|替我|劳驾|顺手|先|现在)[，,]?){0,4}"
         "%@(?:展开来?|打开|显示|收起来?|隐藏|折叠|关掉|关闭)(?:一下)?"
         "[，,]?(?:然后再?|再|接着|同时|并且)?[，,]?(?:帮我|给我|替我)?"
         "%@(?:展开|打开|收起|折叠|关掉|关闭)$",subject,subject];
    return [NSRegularExpression regularExpressionWithPattern:command options:0 error:nil];
  }();
  NSString *s = [words stringByReplacingOccurrencesOfString:@" " withString:@""];
  NSTextCheckingResult *hit = [pair firstMatchInString:s options:0 range:NSMakeRange(0,s.length)];
  return hit && [s characterAtIndex:[hit rangeAtIndex:1].location] != [s characterAtIndex:[hit rangeAtIndex:2].location];
}

// Only detect a possible boundary after complete filter assignments.
// Never consume just the first half of an unfinished second condition.
static bool ClosedTaskFilters(NSString *words) {
  if (words.length > 56 || (![words containsString:@"类型"] && ![words containsString:@"状态"])) return false;
  static NSRegularExpression *const pattern = [] {
    NSString *lead = @"(?:请你?|麻烦你?|劳驾|替我|给我|帮我|先|现在|顺手|帮忙){0,4}(?:把|将)?(?:任务)?";
    NSString *verb = @"(?:就|先|直接)?(?:切换?[成到为回]|改[成为到]|换[成到]|调整?[到为成]|设(?:置)?[为成]|选择?|选成)";
    NSString *status = [NSString stringWithFormat:@"%@状态%@(?:全部|已开启|已完成|已暂停)",lead,verb];
    NSString *type = [NSString stringWithFormat:@"%@类型%@(?:全部类型|全局任务|组件任务)",lead,verb];
    // Speech often omits punctuation between conditions. A second
    // explicit field, verb and matching value still have to be present.
    NSString *link = @"(?:[，,]?(?:然后再?|再|接着|同时|并且)[，,]?|[，,])?";
    NSString *request = [NSString stringWithFormat:@"^(?:%@(?:%@%@)?|%@(?:%@%@)?)[。！!]?$",
                         status,link,type,type,link,status];
    return [NSRegularExpression regularExpressionWithPattern:request options:0 error:nil];
  }();
  return [pattern firstMatchInString:words options:0 range:NSMakeRange(0,words.length)] != nil;
}

// A category change can end on the literal option itself. No queries,
// arbitrary names or single verbs. This controls only the pause timer.
static bool ClosedCategory(NSString *words) {
  if (words.length > 36 || (![words containsString:@"分类"] && ![words containsString:@"类别"])) return false;
  static NSRegularExpression *const pattern = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:(?:请你?|麻烦你?|劳驾|给我|帮我|替我|先|现在|赶紧|快点?|立刻|马上|直接)[，,]?){0,4}"
       "(?:把|将)?(?:(?:分类|类别)(?:改[成为]|换[成为]|调整?[到成为]|设(?:置)?[为成]|切换?[到成为]|选[中为成择]?)|"
       "(?:在|从)?(?:分类|类别)(?:里(?:面)?|中)(?:挑|选择|选中|选)(?:一下)?)"
       "(?:技能|应用|插件|MCP)(?:[那这]个)?[吧呗呀啊]?[。！!]?$"
      options:NSRegularExpressionCaseInsensitive error:nil];
  return [pattern firstMatchInString:words options:0 range:NSMakeRange(0,words.length)] != nil;
}

static NSString *ClauseWords(NSString *words);

// A final 的 or 点开 can complete a constrained filter. Match the
// whole public field and value, never a row title or a partial name.
static bool ClosedSelectorTail(NSString *words) {
  if (words.length > 40 || (![words hasSuffix:@"的"] && ![words hasSuffix:@"点开"])) return false;
  static NSRegularExpression *const pattern = [NSRegularExpression regularExpressionWithPattern:
    @"^(?:请你?|帮我|给我|替我|先|现在|直接|赶紧|快点?){0,3}(?:"
     "(?:在)?(?:任务)?状态(?:[这那]一?栏|筛选栏)(?:给我看|只看|只显示|筛出)已(?:开启|暂停|完成)的|"
     "(?:在)?(?:任务)?类型(?:[这那]一?栏|筛选栏)(?:给我看|只看|只显示|筛出)(?:组件|全局)任务的|"
     "(?:把|将)?(?:分类|类别)(?:里[面头]?|中|内)的(?:应用|技能|插件|MCP)(?:给我|帮我|替我)?点开)$"
    options:NSRegularExpressionCaseInsensitive error:nil];
  NSString *s = ClauseWords(words);
  return [pattern firstMatchInString:s options:0 range:NSMakeRange(0,s.length)] != nil;
}

// A speaker can pause between a filter and a query, a dimension and its
// counterpart, or a named cell and the next row. Only hold an initial,
// unqualified stem. The recognizers still have to confirm all targets and
// values. Never extend the deadline again for the next assignment.
static double FirstFieldPause(NSString *s, double span) {
  if (s.length < 4 || s.length > 32 || span < .14 * s.length) return 0;
  const double pace = span / s.length;
  // A partial public option may not yet name a valid target (a
  // single letter, syllable or a second selector without its value).
  // Let the recognizer finish it, without completing any text here.
  static NSRegularExpression *const pending = [NSRegularExpression regularExpressionWithPattern:
      @"^[嗯诶哎啊嘿]?(?:请你?|你|先|帮我|给我|赶紧|现在){0,3}(?:"
       "[把将]?(?:任务)?(?:分类|类别|类型|状态)(?:改[为成到]|设[为成]|换成|选中?|要)(?:已[开暂完]?|全(?:部类|局任?)?|组件任?|[Mm])?|"
       "(?:在|选)?(?:分类|类别)(?:里面?|中|内)的?(?:应|技|插|[Mm])|"
       "(?:全局|组件)任务(?:[这那]个)?类型(?:任务)?状态|"
       "[把将][左右]侧?边?栏(?:收[齐集]?|展|打))$" options:0 error:nil];
  if ([pending firstMatchInString:s options:0 range:NSMakeRange(0,s.length)])
    return std::min(.68, 3.5 * pace);
  static NSRegularExpression *const field = [NSRegularExpression regularExpressionWithPattern:
      @"^[嗯诶哎啊嘿]?(?:快点?|请你?|麻烦你?|帮我|替我|给我|先|现在|直接){0,2}(?:"
       "(?:(?:[把将]?(?:插件中心的?)?(?:分类|类别)(?:里|中)?(?:改[为成到]|选中?|点选?|设[为成]|换成|切换?到)|"
       "(?:分类|类别)我想看)(?:技能?|应用?|插件?|[Mm][Cc][Pp]?))|"
       "(?:我要看(?:到|的是)?(?:定时任务里)?|去定时任务里?[把将]?状态(?:选|调到|改成|里)?)"
       "已(?:暂停|完成|开启)(?:状态)?(?:的(?:条目?|项目?|任务))?|"
       "([把将](?:左[上下]|右[上下]|当前|选中)的?(?:[这那]一?[个张块])?(?:卡片|组件)的?"
       "[宽高]度?[\\p{Han}]{0,2}[到为成][0-9]{2,4})|"
       "(?:改|换)一?下表头)$" options:0 error:nil];
  NSTextCheckingResult *first = [field firstMatchInString:s options:0 range:NSMakeRange(0,s.length)];
  if (first) {
    // A slow first dimension can be followed by its counterpart.
    // A unit, final particle or second assignment ends the grace.
    if ([first rangeAtIndex:1].location != NSNotFound && pace > .24)
      return std::min(.90, 3 * pace);
    return std::min(.70, 3.8 * pace);
  }
  // An explicit row/column scope or a card dimension can govern two
  // assignments. A recognizer may still be revising the measure or 里
  // at the pause. Only reserve audio time here. No transcript is
  // repaired and a second value, a unit or a final particle ends it.
  if ([s containsString:@"把"] || [s containsString:@"将"]) {
    static NSRegularExpression *const scoped = [] {
      NSString *lead = @"^(?:[嗯诶哎啊嘿]对?|那对|对了?)?(?:快点?|请你?|麻烦你?|帮我|替我|给我|先|现在|马上|赶紧|直接){0,3}";
      NSString *subject =
        @"(?:[把将](?:[\\p{Han}]{2,8}(?:(?:[这那]一?)?(?:[列栏](?:里面?|中|内|离)|列表)|[这那]一?(?:行|项|条(?:记录)?)的?|对应的)"
         "[\\p{Han}]{2,10}|[\\p{Han}]{2,7}里[\\p{Han}]{2,8}|"
         "[\\p{Han}]{1,6}[量额数率价值][中内立力李][\\p{Han}]{2,8}|"
         "[\\p{Han}]{0,12}(?:卡片|组件)的?[\\p{Han}]{1,2})|"
         "我?看(?:着|看|一下|下)?(?:[这那]张?)?表格?呢?[把将][\\p{Han}]{4,16})";
      NSString *verb = @"(?:改[成为到]|调整?[到成为]|设(?:置)?[为成]|换成)";
      NSString *request = [NSString stringWithFormat:
          @"%@(?!.*(?:说|如果|输入|搜索|只|仅|再把|再将|然后|接着|%@.+%@))"
           "%@%@[0-9一二三四五六七八九十百千零两]{1,8}$",lead,verb,verb,subject,verb];
      return [NSRegularExpression regularExpressionWithPattern:request options:0 error:nil];
    }();
    if ([scoped firstMatchInString:s options:0 range:NSMakeRange(0,s.length)]) {
      // A first-person table preface can introduce just one value.
      // Keep that weaker cue shorter than an explicit shared column.
      if ([s hasPrefix:@"我看"]) return std::min(.64, 3.25 * pace);
      return std::min(.82, 4.8 * pace);
    }
  }
  if (pace < .175 || ![s containsString:@"的"]) return 0;
  static NSRegularExpression *const measure = [NSRegularExpression regularExpressionWithPattern:
      @"^[嗯诶哎啊嘿]?(?:请你?|帮我|麻烦你?|替我|给我)[把将]"
       "(?!.*(?:说|如果|输入|搜索|再把|再将|然后|接着|[改调设换][到为成].+[改调设换]))"
       "[\\p{Han}]{2,8}的[\\p{Han}]{2,8}(?:改[成为到]|调到|设[为成]|换成)[0-9]{1,8}$"
      options:0 error:nil];
  return [measure firstMatchInString:s options:0 range:NSMakeRange(0,s.length)] ?
      std::min(.70, 3.35 * pace) : 0;
}

// The Apple partial can jump from e.g. 190 to 19,000,000,000
// before the last syllable (一) or the next row arrives. Use the
// original separators as evidence, never as permission to change a
// digit. No extra grace after a second assignment or an explicit unit.
static bool UnsettledEdit(NSString *words, NSString *compact) {
  if ([words containsString:@"000"] && ([words containsString:@","] || [words containsString:@"，"])) {
    static NSRegularExpression *const amount = [NSRegularExpression regularExpressionWithPattern:
        @"^(?!.*(?:说|如果|输入|搜索|然后|接着|只改|仅改|[改调设换][为到成].+[改调设换][为到成]))"
         "[\\p{Han}，,]{0,12}[把将][\\p{Han}]{2,16}(?:行|列|列表|对应的|那项|这项)[\\p{Han}]{0,10}"
         "(?:改[成为到]|调整?[成为到]|换成|设(?:置)?[为成])[1-9][0-9]{0,2}(?:[,，]000){2,4}[。！!]?$"
        options:0 error:nil];
    NSString *s = [words stringByReplacingOccurrencesOfString:@" " withString:@""];
    if ([amount firstMatchInString:s options:0 range:NSMakeRange(0,s.length)]) return true;
  }
  // The role is the object of "改一下", not the supplied replacement.
  if (![compact hasSuffix:@"标题"] && ![compact hasSuffix:@"名字"] &&
      ![compact hasSuffix:@"名称"] && ![compact hasSuffix:@"表头"]) return false;
  static NSRegularExpression *const role = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:请你?|帮我|给我|替我|麻烦你?|现在|先|快点?){0,3}(?:改|修改|改动|换)(?:一下|一改|下)"
       "(?!.*(?:改[成为到]|换成|变成|命名为|设置?[为成]|然后|接着|取消|别改|不要|算了))"
       "[\\p{Han}A-Za-z0-9]{0,16}(?:卡片|组件|[这那]?一?列)的?(?:主?标题|名称|名字|表头)$"
      options:0 error:nil];
  return [role firstMatchInString:compact options:0 range:NSMakeRange(0,compact.length)] != nil;
}

// A slow request can pause after its source and destination, before
// a question ending or a qualification. A sheet reference can precede
// the actual cell or another amount. Count only the recorded speech
// span, and never add this allowance on top of another silence timer.
static double AddressedPause(NSString *words, double span) {
  if (span < .45 || words.length < 2 || words.length > 44) return 0;
  NSString *s = ClauseWords(words);
  if (s.length < 2) return 0;
  if (UnsettledEdit(words, s)) return .90;
  const double fieldPause = FirstFieldPause(s, span);
  if (span < .21 * s.length) return fieldPause;
  const double pace = span / s.length;
  // A topic can precede its predicate by a full pause. Apple may still
  // be finalizing the role noun (状态那… / 关键词…) at the first quiet
  // sample. Limit the extra budget to unassigned roles and vocatives.
  // A selected card or metric can be named before any property,
  // row or amount. Once the predicate starts it owns its own timing.
  // Never turn a fragment into a command or match inside a literal.
  static NSRegularExpression *const topic = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:[嘿喂诶哎]?(?:小助手|搭档|助理|塞壬)|"
       "(?:请你?|帮我|麻烦你?|给我|替我|先|把|将|在){0,3}(?:"
       "(?:任务)?(?:状态|类型|分类|类别)(?:[这那]一?[栏项列个]?|筛选栏)|"
       "[左右](?:侧|边|侧边|边栏|侧边栏)[这那](?:里|边|一?[栏块列])?|"
       "(?:改|换)(?:一?下|一?个)(?:关键[词字]?|(?:搜索|检索|查询)[词字])|"
       "(?:现在|当前|已经)选(?:中|定)的?[这那](?:[一1]?[张个块](?:卡片?|组件)?)?|"
       "改一?下(?:库存|单价|预算|(?!.*(?:改|设|换|调|说|输入|不要|别|取消|搜索))[\\p{Han}]{1,6}[量额数率值])|"
       "(?:刚才|刚刚|上一步)的?[那这](?:一?[个次处步])?(?:编辑?|修改|操作)))$"
      options:0 error:nil];
  if (s.length <= 22 && [topic firstMatchInString:s options:0 range:NSMakeRange(0,s.length)])
    return std::min(.82, 3.8 * pace);
  static NSRegularExpression *const table = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:我(?:正在|正|在)?)?看(?:看|着|一下|下)?(?:这[张个]?)?表格?呢?$" options:0 error:nil];
  if (s.length <= 10 && [table firstMatchInString:s options:0 range:NSMakeRange(0,s.length)])
    return std::min(.8, 3 * pace);

  // Speech can emit 那 / 这一 just before committing a row reference.
  // The fragment cannot name a target and buys no time for a complete
  // question, a quotation or any text after the reference.
  if (s.length <= 24 && [s containsString:@"看"]) {
    static NSRegularExpression *const stem = [NSRegularExpression regularExpressionWithPattern:
        @"^(?:我|请你?|麻烦你?|帮我|给我|先|再){0,3}看(?:看|一下|下)?"
         "(?!.*(?:说|输入|搜索|改|多少|哪|别|不|取消|设|调|然后|是否))"
         "[\\p{Han}a-zA-Z0-9]{2,10}[这那]一?$" options:0 error:nil];
    if ([stem firstMatchInString:s options:0 range:NSMakeRange(0,s.length)])
      return std::min(.82, 3.8 * pace);
  }

  // A row or cell can be the topic of a question or of an edit.
  // Keep the actual audio together. The eventual predicate and target
  // still have to be established by both readers in the open sheet.
  if (s.length <= 32 && ([s hasSuffix:@"行"] || [s hasSuffix:@"列"] ||
                          [s hasSuffix:@"格"] || [s hasSuffix:@"格子"])) {
    static NSRegularExpression *const reference = [NSRegularExpression regularExpressionWithPattern:
        @"^(?:我|请你?|麻烦你?|帮我|给我|先|再){0,3}看(?:看|一下|下)?"
         "(?:(?:当前|这张)?表格?[里中内]面?)?"
         "(?!.*(?:是否|怎么|哪|需要|如果|可以|吗|然后|不要|别|取消|输入|改成|改为|换成|设为|搜索))"
         "[\\p{Han}a-zA-Z0-9]{2,16}的?[这那]一?(?:行|列|个?格子?)$"
        options:0 error:nil];
    if ([reference firstMatchInString:s options:0 range:NSMakeRange(0,s.length)])
      return std::min(.82, 3.8 * pace);
  }

  static NSRegularExpression *const transfer = [] {
    NSString *page = @"(?:定时任务|计划任务|知识库|插件中心|研究看板|工作首页|笔记|电子表格|表格|演示文稿|图像工厂|聊天)(?:页面?|[这那]一?页)?";
    NSString *verb = @"(?:打开|点开|去|进入?|前往|转[到去]|跳到|回到?|切换?[到去]|换到)(?:一下)?";
    NSString *lead = @"(?:请你?|帮我|带我|替我|麻烦你?|给我|帮忙)";
    NSString *modal = @"(?:你|您)?(?:能不能|能否|可不可以|可以|能)";
    NSString *pattern = [NSString stringWithFormat:
        @"^(?:(?:%@)?%@{1,3}先?(?:离开|切出|从)%@(?:然后|接着|再)?(?:直接|马上|现在就|立刻)?(?:带我|帮我)?%@%@|"
         "%@%@{1,3}%@%@[吗么]?[？?]?)$",modal,lead,page,verb,page,modal,lead,verb,page];
    return [NSRegularExpression regularExpressionWithPattern:pattern options:0 error:nil];
  }();
  if ([transfer firstMatchInString:s options:0 range:NSMakeRange(0,s.length)])
    return std::min(.82, 3.6 * pace);

  // Speech can render “三百一十…五” as 310 while the ones digit is
  // still to come. A slow, single assignment ending at a place-value
  // boundary gets a short grace period. Never supply a digit or change
  // the transcript. Units, particles and completed pairs need no grace.
  if (([s hasSuffix:@"0"] || [s hasSuffix:@"十"] || [s hasSuffix:@"百"] || [s hasSuffix:@"千"]) &&
      ([s containsString:@"把"] || [s containsString:@"将"])) {
    static NSRegularExpression *const roundValue = [NSRegularExpression regularExpressionWithPattern:
        @"^(?:请你?|麻烦你?|帮忙|帮我|替我|给我|快点?|马上|赶紧|立刻|先|现在){0,4}[把将]"
         "(?:[A-Za-z]{1,3}[1-9][0-9]{0,6}|(?!.*(?:再把|再将|然后|接着|[改调设换][为成到].+[改调设换]|搜索|输入))"
         "[\\p{Han}]{2,22})(?:改[成为到]|调整?[到成为]|设(?:置)?[为成]|换成)"
         "(?:[1-9][0-9]{0,7}0|[一二三四五六七八九零两百十千]{0,8}[十百千])$" options:0 error:nil];
    if ([roundValue firstMatchInString:s options:0 range:NSMakeRange(0,s.length)])
      return std::max(fieldPause, std::min(.76, 3 * pace));
  }
  if (fieldPause > 0) return fieldPause;

  // Only the first explicitly addressed assignment can reserve a
  // beat for a second one. A bare option or a rapid edit ends normally.
  if (pace < .25 || !([s containsString:@"把"] || [s containsString:@"将"])) return 0;
  static NSRegularExpression *const first = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:请你?|帮我|麻烦你?|替我|给我|快点?|马上|赶紧|立刻){1,3}[把将](?:"
       "任务(?:类型|状态)(?:就|先|直接)?(?:改[为成到]|换成|切换?到|设(?:置)?[为成]|调整?[到成为]|筛选?成)"
       "(?:已开启|已完成|已暂停|全部(?:类型)?|组件任务|全局任务)[吧呗]?|"
       "[\\p{Han}]{2,12}[这那]一?[行列]的[\\p{Han}]{2,12}(?:改[成为到]|调到|设[为成])"
       "[零一二三四五六七八九十两百千0-9]{1,10})$" options:0 error:nil];
  if ([first firstMatchInString:s options:0 range:NSMakeRange(0,s.length)])
    return std::min(.68, 2.6 * pace);
  return 0;
}

// The last syllable of a list destination is often still missing at a
// clause break. A slower "带我到 …" or a trailing page modifier can
// precede the actual selection. Base this small extension on the input
// samples, never on how long the recognizer took to deliver its prefix.
static double ListLeadPause(NSString *words, double span, bool closedNavigation) {
  if (span < .45 || words.length < 3 || words.length > 30) return 0;
  static NSRegularExpression *const lead = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:请你?|帮我|替我|给我|麻烦你?|现在|先|再|劳驾|顺手){0,4}(?:"
       "(?:带我)?(?:打开|点开|进入?|回到|转到|去|到|切换?[到去回])(?:一下)?"
       "(?:知识?|芝士|定时任?|计划任?|插件中|(?:定时任务|计划任务|知识库|插件中心)[这那](?:一?页?|个页?面?))|"
       "带我(?:去|到|进入|回到|切换?到)(?:一下)?(?:定时任务|计划任务|知识库|插件中心))$"
      options:0 error:nil];
  NSString *compact = ClauseWords(words);
  if (!compact.length) return 0;
  if ([lead firstMatchInString:compact options:0 range:NSMakeRange(0, compact.length)]) {
    // A missing final syllable can be followed immediately by an
    // option. Leave one more beat only for an incomplete public name.
    const bool partial = [compact hasSuffix:@"插件中"] || [compact hasSuffix:@"知识"] ||
      [compact hasSuffix:@"定时任"] || [compact hasSuffix:@"计划任"];
    return std::min(.68, (partial ? 3.5 : 2.6) * span / compact.length);
  }
  // A complete page name can still lead a selection or a search.
  // Keep the shorter allowance for a spoken ending, and never wait
  // again after the following selection itself is complete.
  if (closedNavigation && ([compact hasSuffix:@"插件中心"] || [compact hasSuffix:@"知识库"] ||
                           [compact hasSuffix:@"定时任务"] || [compact hasSuffix:@"计划任务"]))
    return std::min(.68, 2.4 * span / compact.length);
  // The last recognition window can overlap the page name just
  // before a second clause. Preserve the cadence of the actual name.
  static NSRegularExpression *const repeated = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:请你?|帮我|替我|给我|麻烦你?|现在|先|再|劳驾|顺手|快点?|赶紧){0,4}(?:带我)?"
       "(?:打开|调出|点开|进入?|回到|转到|去|到|切换?[到去回])(?:一下)?"
       "(知识库|定时任务|计划任务|插件中心)([\\p{Han}]{1,3})$"
      options:0 error:nil];
  NSTextCheckingResult *hit = [repeated firstMatchInString:compact options:0 range:NSMakeRange(0,compact.length)];
  if (hit) {
    NSString *page = [compact substringWithRange:[hit rangeAtIndex:1]];
    const NSRange echo = [hit rangeAtIndex:2];
    if ([page containsString:[compact substringWithRange:echo]])
      return std::min(.68, 2.6 * span / (compact.length - echo.length));
  }
  // In slow, addressed speech the speaker may still qualify a list
  // change. Only reserve this time for one list operation. Do not
  // extend ordinary fast navigation, document edits or a second step.
  if (span < .19 * compact.length) return 0;
  // Slow navigation followed by a task filter can still carry a
  // query for the new list. A search or a spoken ending closes it.
  if ([compact hasSuffix:@"任务"]) {
    static NSRegularExpression *const listFilter = [NSRegularExpression regularExpressionWithPattern:
        @"^(?:[你您]?(?:能不能|可不可以|能否))?(?:请你?|帮我|替我|给我|麻烦你?|劳驾|现在|先|再|顺手){0,4}"
         "(?:(?:打开|进入|切换?到|去|回到|转到|前往)(?:定时任务|计划任务|任务中心)|"
         "(?:把|将)(?:定时任务|计划任务|任务中心)(?:打开|调出来))"
         "(?:然后再?|接着|再|并且)?(?:帮我|给我|请你?)?(?:只看|只显示|筛选出?)"
         "(?:已开启|已完成|已暂停|全部)的?(?:定时)?任务$"
        options:0 error:nil];
    if ([listFilter firstMatchInString:compact options:0 range:NSMakeRange(0,compact.length)])
      return std::min(.68, 3 * span / compact.length);
  }
  static NSRegularExpression *const spoken = [NSRegularExpression regularExpressionWithPattern:
      @"^[嗯诶哎嘿哦]?(?:[你您]?(?:能不能|可不可以|能否|能))?"
       "(?:请你?|顺手|给我|帮我|麻烦你?|帮忙|马上|快点?|赶紧|现在|先|再|去){1,4}(?:"
       "(?:把|将)(?:定时任务|计划任务|知识库|插件中心)(?:打开?|调出?|点开?|看看?)吧?|"
       "(?:把|将)?(?:分类|类别)(?:就|先|直接)?(?:改[成为到]|换成|调整?[到成为]|设(?:置)?[为成]|切换?[到成]|选择?)"
       "(?:插件|应用|技能|MCP)[吧呗]?|"
       "(?:把|将)(?:当前|这个)?列表(?:里|中|上)?的(?:[\\p{Han}]{1,3}[词字]|(?:搜索|检索|筛选)(?:条件|框|栏)?)"
       "(?:改[为成]|换成|调整到|设为)[^改换撤再并接然后]{1,14}[吗吧呗])$"
      options:NSRegularExpressionCaseInsensitive error:nil];
  if ([spoken firstMatchInString:compact options:0 range:NSMakeRange(0,compact.length)])
    return std::min(.68, 3 * span / compact.length);
  return 0;
}

static NSUInteger SelectorLength(NSString *s) {
  // A rolling partial can echo the tab role or filter value at the
  // acoustic boundary. Only discount this in the speaking-rate estimate.
  static NSRegularExpression *const single = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:[你您]?(?:能不能|可不可以|能否))?(?:请你?|麻烦你?|给我|帮我|替我|劳驾|顺手|帮忙|现在|先|再|接着|然后){0,4}(?:"
       "(?:点[击按]?|选择?|选中|切换?[到回])(?:一下|下)?"
       "(?:全部|已开启|已完成|已暂停|经验记忆记?|文件资料资?|应用|技能|插件|MCP)"
       "(?:的?(?:[这那]个)?(标签页?|页签|选项卡?|分类|[这那]一栏)([\\p{Han}]{1,3})?)?|"
       "(?:把|将)?(?:任务)?(?:状态|类型)(?:就|先|直接|帮我|给我|替我)?(?:切换?[到回成]|选[择中为]?|调整?[到成为]|改[成为到]|设(?:置)?[为成]|换成|筛成|筛选成?)"
       "(已开启|已完成|已暂停|全部(?:类型)?|组件任务|全局任务)([\\p{Han}]{1,3})?|"
       "(?:把|将)[左右](?:侧边?栏|边栏)(?:收起(?:来)?|展开来?|折叠(?:起来)?|隐藏(?:起来)?|显示出来))$"
      options:NSRegularExpressionCaseInsensitive error:nil];
  NSTextCheckingResult *match = [single firstMatchInString:s options:0 range:NSMakeRange(0,s.length)];
  if (!match) return 0;
  const NSUInteger noun = [match rangeAtIndex:3].length ? 3 : 1;
  NSRange repeat = [match rangeAtIndex:noun + 1];
  if (!repeat.length) return s.length;
  // Count a repeated fragment only once in the rate estimate. A
  // different word or a terminal particle ends this special case.
  NSString *label = [s substringWithRange:[match rangeAtIndex:noun]];
  return [label containsString:[s substringWithRange:repeat]] ? s.length - repeat.length : 0;
}

// A standalone tab choice, a single task filter or “把…收起来” can
// sound complete just before an objection. Give the speaker up to
// three syllables to continue at their own pace. Do not extend explicit
// endings, a second filter, a full report or a different kind of action.
// This function can only postpone endAudio. It never rewrites speech.
static double SelectorGrace(NSString *words, double span) {
  if (span <= .32 || words.length < 3 || words.length > 46) return 0;
  NSString *s = ClauseWords(words);
  if (s.length < 3) return 0;
  const NSUInteger syllables = SelectorLength(s);
  if (!syllables) {
    // In slower conversational speech a pane request often precedes
    // another one on the opposite side. Keep the fast endpoint for a
    // bare verb + pane, a terminal particle or an already complete pair.
    if (span <= .20 * s.length || ![s containsString:@"栏"]) return 0;
    static NSRegularExpression *const pane = [NSRegularExpression regularExpressionWithPattern:
        @"^(?:请你?|麻烦你?|给我|帮我|替我|劳驾|顺手|帮忙|现在|先|再){0,4}(?:"
         "(?:把|将)[左右](?:侧边?栏|边栏)(?:打开|展开|收起|折叠|隐藏)(?:一下)?|"
         "(?:打开|展开|收起|折叠|隐藏)(?:一下)?[左右](?:侧边?栏|边栏))$"
        options:0 error:nil];
    if (![pane firstMatchInString:s options:0 range:NSMakeRange(0,s.length)] ||
        (![s containsString:@"一下"] && [s rangeOfString:@"^(?:打开|展开|收起|折叠|隐藏)"
                                     options:NSRegularExpressionSearch].location != NSNotFound)) return 0;
  }
  return std::min(.68, 3 * span / (syllables ? syllables : s.length));
}

// A pause after the rejected option can precede an explicit correction.
// A clipped status or type may have its final syllable revised by Speech.
// Neither pattern supplies text or releases a vetoed recording.
static bool HesitantCommand(NSString *words) {
  if (words.length < 2 || words.length > 42) return false;
  // A field location or an invitation to replace a keyword does not
  // identify a value yet. Only extend the current audio segment. The
  // normal deadline still applies once a value or a veto is present.
  if ([words containsString:@"栏"] || [words containsString:@"分类"] ||
      [words containsString:@"类别"] || [words containsString:@"词"] || [words containsString:@"字"]) {
    static NSRegularExpression *const field = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:[嗯诶嘿哎]|请你?|麻烦你?|帮我|给我|替我|先|再|接着|然后){0,4}(?:"
       "(?:在|把|将)?(?:任务)?(?:状态|类型)(?:[这那]一?栏|筛选栏)|"
       "(?:把|将)?(?:分类|类别)(?:里[面头]?|中|内)|"
       "(?:改|换)(?:一?下|一?个)(?:关键[词字]|搜索词|检索词|查询词))$"
      options:0 error:nil];
    NSString *s = ClauseWords(words);
    if ([field firstMatchInString:s options:0 range:NSMakeRange(0,s.length)]) return true;
  }
  // Keep the subject and any protection of earlier edits in this turn.
  // An aside without an object is not a separate command. A full undo
  // with its qualification has no extra wait.
  if ([words containsString:@"撤"] || [words containsString:@"看"] || [words containsString:@"问"]) {
    static NSRegularExpression *const aside = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:(?:[嗯哎哦啊])?(?:那|让我|请|先|我先?)?(?:想)?(?:问一下|问下|看看|看一下|正?在?看着(?:这张)?表格?呢?)|"
       "(?:[嗯诶哎嘿哦])?(?:请你?|帮我|给我|麻烦你?|替我|赶紧|快点?|马上|只|就|把|将){0,5}"
       "(?:在?(?:看板|画布|画板)[上里中]?)?(?:刚才|刚刚|上一步|刚)"
       "[^撤别不等]{1,19}撤(?:了|销掉?|掉|回(?:来)?)?)$"
      options:0 error:nil];
    NSString *s = ClauseWords(words);
    if ([aside firstMatchInString:s options:0 range:NSMakeRange(0,s.length)]) return true;
  }
  // The recognizer may lag by the last verb or the last syllable of
  // 全部 when a list or pane request reaches a quiet interval. Limit
  // this to a single incomplete subject. A complete standalone filter
  // or panel action still uses the shorter, closed-command timer.
  if ([words containsString:@"把"] || [words containsString:@"将"] ||
      [words containsString:@"状态"] || [words containsString:@"类型"]) {
    static NSRegularExpression *const incomplete = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:请你?|麻烦你?|帮我|给我|替我|劳驾|现在|顺手|帮忙|首先|先|再|接着|然后){0,5}(?:"
       "(?:把|将)[左右](?:侧边?栏?|边边?栏?|栏)(?:展|显|收|隐|折|打|关)?|"
       "(?:把|将)?(?:任务)?(?:状态|类型)(?:(?:就|直接|先)?(?:切换?[到回成]|改[成到为]|调整?[到成为]|设(?:置)?[成为]|换成|选[择中为]?|筛选?成)"
       "(?:全|已[开完暂]?|组(?:件任?)?|全局任?|全部类)|筛选?|悬疑?)?)$"
      options:0 error:nil];
    NSString *compact = ClauseWords(words);
    if ([incomplete firstMatchInString:compact options:0 range:NSMakeRange(0,compact.length)]) return true;
  }
  // A bare public option (or its unfinished name) can still acquire
  // a role, a second clause or an explicit self-correction. This only
  // changes the pause. A complete button/selector uses its usual path.
  if ([words containsString:@"点"] || [words containsString:@"选"] ||
      [words containsString:@"切"] || [words containsString:@"看"]) {
    static NSRegularExpression *const bare = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:(?:请你?|麻烦你?|帮我|给我|替我|劳驾|先){0,3}(?:点[击按]?|选[择中]?|切换?到)(?:一下|下)?"
       "(?:全部?|已(?:开启?|完成?|暂停?)?|经(?:验(?:记忆?)?)?|文(?:件(?:资料?)?)?|插件?|应用?|技能?|M(?:CP?)?)"
       "(?:[这那](?:一?个|一)?[页标按选]?)?|"
       "(?:先)?(?:别|不要)(?:点[击按]?|选[择中]?)(?:一下)?(?:经验记忆记|文件资料资)|"
       "我(?:想|要)看(?:插件|应用|技能|MCP)|"
       "(?:全部|已开启|已完成|已暂停|经验记忆|文件资料|应用|技能|插件|MCP)(?:这个|那个)?不(?:点|选)了|"
       "我(?:想要?|要)看[看到]?(?:(?:应用|技能|插件|MCP)(?:分类|类别)|(?:已开启|已完成|已暂停|全部)的?任务|(?:经验记忆|文件资料)(?:页签|标签页?)))$"
      options:NSRegularExpressionCaseInsensitive error:nil];
    NSString *compact = ClauseWords(words);
    if ([bare firstMatchInString:compact options:0 range:NSMakeRange(0, compact.length)]) return true;
    // A speaker can pause on the correction itself, before naming the
    // replacement. Retain the complete veto for the local review.
    // “核对…对不对” ends a question. It is not a dangling “不对”.
    // Still apply the ordinary caution and read-only checks at the end.
    const bool checking = [compact hasSuffix:@"对不对"];
    if (([compact hasSuffix:@"不对"] && !checking) || [compact hasSuffix:@"口误"] ||
        [compact hasSuffix:@"说错了"] || [compact hasSuffix:@"说反了"]) return true;
  }
  // A pause between card dimensions can otherwise commit the first
  // resize and detach the second from its target. Never extend a pair,
  // "only", or an instruction explicitly ending with a final particle.
  if ([words containsString:@"宽"] || [words containsString:@"高"] || [words containsString:@"表头"]) {
    static NSRegularExpression *const editLead = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:请你?|麻烦你?|帮我|帮忙|替我|给我|先){0,3}(?:"
       "(?:把|将)?[^宽高只仅]{0,14}(?:卡片?|卡块|组件)的?[宽高]度?(?:改[成为到]|调整?[到成]|设(?:置)?[成为])"
       // A partial 像 or a provisional 项 after the number has not
       // finished the unit. Only buy time, never infer a size or unit.
       "[0-9零一二两三四五六七八九十百千]{1,10}(?:个?(?:像素?|项|象)|个)?|(?:改|改动|修改|换)(?:一下|一改|下)?(?:这[个列]的?)?表头)$"
      options:0 error:nil];
    NSString *compact = ClauseWords(words);
    if ([editLead firstMatchInString:compact options:0 range:NSMakeRange(0, compact.length)]) return true;
  }
  // A request to see a named page or leave the current view can be
  // followed by the actual imperative. Do not extend "open <page>".
  if ([words containsString:@"看"] || [words containsString:@"离开"] || [words containsString:@"从"]) {
    // A speaker can pause between naming a cell and telling us what
    // to do. This buys time only for the two nouns, never a number,
    // the actual assignment, a question or a second separate command.
    static NSRegularExpression *const looking = [NSRegularExpression regularExpressionWithPattern:
      @"^我(?:看一下|正?在看|正?看着|刚看到)(?!.*(?:改|设|调|多少|哪|吗|怎么|是否|打开|点击|切换|然后|撤销|别|不))"
       "\\p{Han}{2,14}的\\p{Han}{1,14}$" options:0 error:nil];
    // The last syllable can arrive only at the endpoint. A clipped
    // wish names neither a complete destination nor an imperative.
    static NSRegularExpression *const wish = [NSRegularExpression regularExpressionWithPattern:
      @"^我(?:想要?|要)(?:看[看到]?|看一下)(?:工(?:作首?)?|首|笔|电(?:子表?)?|表|演(?:示文?)?|研(?:究看?)?|"
       "知识?|插(?:件中?)?|定(?:时任?)?|计(?:划任?)?|图(?:像工?)?|聊)$"
      options:0 error:nil];
    static NSRegularExpression *const pageLead = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:我(?:想要?|要)(?:看[看到]?|看一下)(?:工作首页|首页|笔记|电子表格|表格|演示文稿|研究看板|知识库|插件中心|定时任务|计划任务|图像工厂|聊天)"
       "(?:[这那](?:一?页|个页面)|页面)?|(?:请你?|帮我|给我|麻烦你?)?(?:先)?(?:离开|从)"
       "(?:(?:当前|现在的?|现在这个|这一个|这个)(?:页面?|界面)|"
       "(?:工作首页|首页|笔记|电子表格|表格|演示文稿|研究看板|知识库|插件中心|定时任务|计划任务|图像工厂|聊天)(?:页面?)?))$"
      options:0 error:nil];
    NSString *compact = ClauseWords(words);
    const NSRange range = NSMakeRange(0, compact.length);
    if ([looking firstMatchInString:compact options:0 range:range] ||
        [pageLead firstMatchInString:compact options:0 range:range] ||
        [wish firstMatchInString:compact options:0 range:range]) return true;
  }
  // The first of two controls can already be grammatically complete.
  // Only extend a *single* list step with an ordering cue, not an
  // ordinary standalone filter or a finished pair. A provisional 向 or
  // 悬 cannot select anything: these spellings affect the pause only.
  static NSRegularExpression *const firstStep = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:请你?|麻烦你?|帮我|给我|替我|劳驾|现在|顺手){0,4}(?:首先|先|向)(?:请你?|帮我|给我|把|将){0,2}"
       "(?:(?:任务)?(?:状态|类型|分类|类别)(?:(?:选[择中]?|悬|切换?[到回]|改[成为]|换[成为]|设[成为]|调[到为])"
       "(?:全部(?:类型?)?|组件任务?|全局任务?|[已疑](?:开启|完成|暂停)?|插件|技能|应用|[mM][cC][pP])?)?|"
       "(?:点[击按]?|选[择中]?|切换?[到回])(?:一下)?(?:全部|已开启|已完成|已暂停|经验记忆|文件资料|插件|应用|技能|[mM][cC][pP])"
       "(?:标签页?|分类|按钮|页签|选项卡?)?|(?:打开|去|进入|切换?[到回])(?:定时任务|计划任务|知识库|插件中心))$"
      options:0 error:nil];
  if ([words containsString:@"先"] || [words containsString:@"向"]) {
    NSString *compact = ClauseWords(words);
    if ([firstStep firstMatchInString:compact options:0 range:NSMakeRange(0, compact.length)]) return true;
  }
  static NSRegularExpression *const pattern = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:(?:请你?|麻烦你?|帮我|给我|替我|劳驾|现在|顺手)[，,]?){0,4}"
       "(?:(?:先)?(?:(?:别|不要)(?:点[击按]?|选[择中]?|弄)|不弄)(?:一下)?[\\p{Han}a-zA-Z]{1,4}了?|"
       "(?:把|将)?(?:任务)?(?:状态(?:(?:悬疑|选[择中]?已|(?:设[为成]|改[为成]|调到|切换?到|换成)已)[暂完开]?|(?:筛选?|删)成(?:全|已[暂完开]?)?)|"
       "类型(?:选择?|设[为成]|改[为成]|调到|切换?到|换成)(?:组件任?|全局任?|全部类?)))$"
      options:0 error:nil];
  return [pattern firstMatchInString:words options:0 range:NSMakeRange(0,words.length)] != nil;
}

static bool ClosedListChoice(NSString *words) {
  if (!words.length || words.length > 90) return false;
  static NSRegularExpression *const pattern = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:(?:请你?|麻烦你?|劳驾|替我|帮我|给我|先|再|然后|接着|接下来|现在|顺手|帮忙)[，,]?){0,4}"
       "(?:(?:打开|进入|去)(定时任务|计划任务|插件中心|知识库)(?:之后|后)?[，,]?(?:然后|再|接着)?[，,]?)?"
       "(?:帮我|给我)?(?:点击|点按|按下|点|选中|选择|选|切换?到)(?:一下|下)?[，,]?"
       "(全部|已暂停|已完成|已开启|技能|应用|插件|MCP|文件资料|经验记忆)"
       "(?:的?(?:这个|那个)?(按钮|标签页?|页签|选项卡?|分类|这一栏|那一栏))?"
       "(?:[，,]?(?:然后|再|接着)?[，,]?(?:给我|帮我)?(?:告诉我|报一下|念一下|读出|列出)"
       "(?:结果的?|这几(?:个|条|项)(?:任务|工具)?的?)?(名字|名称|有哪些|有几[个条项]|数量|总数))?[。！!]?$"
      options:0 error:nil];
  NSString *s = [words stringByReplacingOccurrencesOfString:@" " withString:@""];
  if (ClosedTaskFilters(s) || ClosedCategory(s)) return true;
  NSTextCheckingResult *match = [pattern firstMatchInString:s options:0 range:NSMakeRange(0,s.length)];
  if (!match || ([match rangeAtIndex:3].location==NSNotFound && [match rangeAtIndex:4].location==NSNotFound)) return false;
  // “全部” alone can be a bulk action. It needs a named tab.
  NSString *choice = [s substringWithRange:[match rangeAtIndex:2]];
  const BOOL all = [choice isEqualToString:@"全部"];
  if (all && ([match rangeAtIndex:3].location == NSNotFound ||
      ![@[@"标签",@"标签页",@"页签",@"选项卡",@"这一栏",@"那一栏"] containsObject:[s substringWithRange:[match rangeAtIndex:3]]])) return false;
  if ([match rangeAtIndex:1].location==NSNotFound) return true;
  NSString *page = [s substringWithRange:[match rangeAtIndex:1]];
  if ([page hasSuffix:@"任务"]) return all || [choice hasPrefix:@"已"];
  if ([page isEqualToString:@"知识库"])
    return [match rangeAtIndex:4].location==NSNotFound && [@[@"文件资料",@"经验记忆"] containsObject:choice];
  return [@[@"技能",@"应用",@"插件",@"MCP"] containsObject:choice];
}

static NSString *ClauseWords(NSString *words) {
  NSCharacterSet *stops = [NSCharacterSet characterSetWithCharactersInString:@" ，,、。!！；;：:\t\n"];
  return [[words componentsSeparatedByCharactersInSet:stops] componentsJoinedByString:@""];
}

// Only a timing hint after recognition. Never mark a command complete,
// start transmission or choose a destination on the basis of this match.
// The controller independently checks the visible option and the scene.
static bool NamedListPause(NSString *words) {
  if (!words.length || words.length > 56) return false;
  static NSRegularExpression *const named = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:请你?|帮我|帮忙|替我|给我|麻烦你?|劳驾|先|再|然后|现在|接着|接下来|顺手|来吧|赶紧){0,4}"
       "(?:切换?[到回]|换[到回]|选回|调成|我要看|把|将|(?:点击|点按|按下|点|选中|选择|选)(?:一下|下)?)"
       "(?:全部|已暂停|已完成|已开启|技能|应用|插件|MCP|文件资料|经验记忆)"
       "(?:[这那](?:一?个|一)?)?(?:按钮|标签页?|页签|选项卡?|分类|栏|页|项)?(?:打开)?$"
      options:NSRegularExpressionCaseInsensitive error:nil];
  NSString *s = ClauseWords(words);
  return [named firstMatchInString:s options:0 range:NSMakeRange(0,s.length)] != nil;
}

// Speech may insert a full stop mid-command and delete the entire
// dangling clause on endAudio. Keep it as a constraint until the final.
// Deliberately exclude titles, dictation and mere occurrences of 点.
static NSString *PendingContinuation(NSString *words) {
  if (!words.length || words.length > 160) return nil;
  static NSRegularExpression *const pending = [NSRegularExpression regularExpressionWithPattern:
      @"^(?:请你?|麻烦你?|帮我|给我|替我|劳驾|顺手|帮忙|先|再|现在|奥德赛|塞壬|Siren){0,5}"
       "(?:打开|点开|调出|进入|回到|转到|前往|去|切换?到|点击|点按|点一下|点|选中|按下|展开|收起|折叠|把)"
       "(?:(?!输入|写入|填写|键入|名为|标题|改成|替换|粘贴|叫做|听写).){0,125}"
       "(?:(?:然后|接着|并且|再)(?:帮我|给我)?(?:点(?:击|一下|按)?|选(?:中|择|一下)?|按下|切换?到|搜(?:索|一下)?|查找|打开|进入|告诉我|念一下|报一下|读出|列出)?|"
       "(?:定时任务|计划任务|插件中心|知识库)(?:后)?(?:点(?:击|一下|按)?|按下|选中|切换?到)|"
       "(?:按钮|页签|选项卡|标签页?|分类|已暂停|已开启|已完成|应用|技能|插件)(?:搜(?:索|一下)?|查找|告诉我|念一下|读出|报一下))"
       "$"
      options:0 error:nil];
  NSString *s = ClauseWords(words);
  return [pending firstMatchInString:s options:0 range:NSMakeRange(0,s.length)] ? s : nil;
}

static bool PreservesContinuation(NSString *prefix, NSString *text) {
  if (!prefix.length) return true;
  NSString *full = ClauseWords(text);
  // Leave the unchanged transcript intact for the main-process final
  // gate. In particular a partial is never allowed to replace the final.
  return [full hasPrefix:prefix];
}

static bool ConflictingCommand(NSString *text, NSString *witness) {
  if (!CommandCaution(text)) return false;
  if (!witness.length || text.length > 140 || witness.length > 140) return true;
  NSCharacterSet *breaks = [NSCharacterSet characterSetWithCharactersInString:@"，, \t\n"];
  NSString *s = [[text componentsSeparatedByCharactersInSet:breaks] componentsJoinedByString:@""];
  NSString *other = [[witness componentsSeparatedByCharactersInSet:breaks] componentsJoinedByString:@""];
  // One UI question can end in the middle of another subject in the
  // live pass ("…? <second card>"). The second reading must supply
  // the missing property, complete the same prefix and contain only
  // observations. An action, quoted request or objection never qualifies.
  if (s.length <= 86 && other.length <= 98 &&
      [s rangeOfString:@"[?？]" options:NSRegularExpressionSearch].location != NSNotFound &&
      (RecentObjectCheck(other) || [other rangeOfString:@"^(?:当前|目前|现在|请问|看看|核对|查一下){0,3}(?:[左右][上下](?:方|角|边)?的?[那这]?一?[个张块]?(?:卡片|卡|组件)?的?(?:叫啥|叫什么|名字|标题|名称|宽度?|高度?|尺寸|大小)(?:呢|啊|多少|是多少|是啥)?[?？]?){2,3}(?:对不对|是多少|分别是多少|是什么|多少|叫什么)?[?？。]*$"
          options:NSRegularExpressionSearch].location != NSNotFound) && !CommandCaution(other)) {
    NSCharacterSet *pauses = [NSCharacterSet characterSetWithCharactersInString:@"?？。"];
    NSString *draft = [[s componentsSeparatedByCharactersInSet:pauses] componentsJoinedByString:@""];
    NSString *full = [[other componentsSeparatedByCharactersInSet:pauses] componentsJoinedByString:@""];
    if (draft.length >= 6 && [full hasPrefix:draft] && full.length - draft.length <= 16) return false;
  }
  // During the pause the short on-device reading can stop inside a
  // read-only boundary. Both readings must name the same question, and
  // the longer one must end at the complete boundary, not an instruction.
  if (other.length <= 96 && [s rangeOfString:@"(?:别|不用|不要)改[界见页筛条]?$"
      options:NSRegularExpressionSearch].location != NSNotFound &&
      [other rangeOfString:@"(?:多少|几[项条个]|哪[些几]|名称|名字|状态|数量|什么|啥)[呀啊哈哦]?(?:别|不用|不要)改(?:界面|见面|页面|筛选(?:条件)?|条件)[呀啊哈哦]?[。!！?？]*$"
      options:NSRegularExpressionSearch].location != NSNotFound &&
      [other rangeOfString:@"设为|改成|切到|清空|启动|打开|关闭|撤销|不要查|别查|不想|算了|先停|取消|撤回|发送|提交"
      options:NSRegularExpressionSearch].location == NSNotFound && !CommandCaution(other)) {
    auto question = [](NSString *value) {
      NSString *normalized = [value stringByReplacingOccurrencesOfString:@"以完成" withString:@"已完成"];
      return [normalized stringByReplacingOccurrencesOfString:@"改见" withString:@"改界"];
    };
    if ([question(other) hasPrefix:question(s)]) return false;
  }
  // Near-identical "set"/"said" readings can disagree inside a
  // reference to a prior dimension. Require the independent reading
  // to agree verbatim on the field, undo and preservation constraint.
  // Neither reading supplies the final action to the executor here.
  if (s.length<=90 && [s containsString:@"说的"] && ConstrainedDimensionUndo(other)) {
    NSString *asSet = [s stringByReplacingOccurrencesOfString:@"说的" withString:@"设的"];
    NSCharacterSet *ends = [NSCharacterSet characterSetWithCharactersInString:@"。!！"];
    if ([[asSet stringByTrimmingCharactersInSet:ends] isEqualToString:[other stringByTrimmingCharactersInSet:ends]]) return false;
  }
  if ([s hasSuffix:@"别的"] && [other hasPrefix:s] && ConstrainedDimensionUndo(other)) return false;
  // At a pause the live reading may still be a strict prefix of the
  // high-confidence analysis. Preserve the stream only if the latter is
  // a complete scoped tab request, with an identical, truncated qualifier.
  if (other.length <= 68 && [s rangeOfString:@"(?:别|不用|不要)(?:打开|切到|换到|跳到|进入)" options:NSRegularExpressionSearch].location != NSNotFound) {
    NSString *full = [[other stringByTrimmingCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"。！!"]]
      stringByReplacingOccurrencesOfString:@"叶签" withString:@"页签"];
    NSString *prefix = [s stringByReplacingOccurrencesOfString:@"叶签" withString:@"页签"];
    if (full.length > prefix.length && full.length - prefix.length <= 9 && [full hasPrefix:prefix] &&
        KeepRightTabOnly(full)) return false;
  }
  NSRange verb = [s rangeOfString:@"换乘"];
  if (verb.location == NSNotFound || !verb.location) return true;
  NSString *address = [s substringToIndex:verb.location];
  if (![other hasPrefix:[address stringByAppendingString:@"换成"]] ||
      [address rangeOfString:@"(?:标题|题目|正文|内文|图注|页脚|备注)$"
                     options:NSRegularExpressionSearch].location == NSNotFound) return true;
  return CommandCaution([s stringByReplacingCharactersInRange:verb withString:@"换成"]);
}

struct VoiceEvent {
  std::string type, requestID, state, text, code, message, witness, peer, reviewText;
  double level = 0;
  size_t quietAfterSample = 0;
  unsigned continuationMs = 0;
  bool sustainedSpeech = false;
  bool clearSpeech = false;
  std::vector<int16_t> commandPcm;
};

static void SetString(napi_env env, napi_value object, const char *key, const std::string &value) {
  napi_value string;
  if (napi_create_string_utf8(env, value.data(), value.size(), &string) == napi_ok)
    napi_set_named_property(env, object, key, string);
}

static void DeliverEvent(napi_env env, napi_value callback, void *, void *data) {
  std::unique_ptr<VoiceEvent> event(static_cast<VoiceEvent *>(data));
  if (!env || !callback) return;
  napi_value object, receiver, ignored;
  if (napi_create_object(env, &object) != napi_ok) return;
  SetString(env, object, "type", event->type);
  if (!event->requestID.empty()) SetString(env, object, "requestId", event->requestID);
  if (event->quietAfterSample) {
    napi_value sample;
    if (napi_create_double(env, event->quietAfterSample, &sample) == napi_ok)
      napi_set_named_property(env, object, "quietAfterSample", sample);
  }
  if (event->type == "state") SetString(env, object, "state", event->state);
  if (event->type == "partial" || event->type == "final" || event->type == "utterance") SetString(env, object, "text", event->text);
  if (!event->reviewText.empty()) SetString(env, object, "reviewText", event->reviewText);
  if (!event->witness.empty()) {
    SetString(env, object, "witness", event->witness);
    SetString(env, object, "peer", event->peer);
  }
  if (!event->commandPcm.empty()) {
    napi_value bytes;
    if (napi_create_buffer_copy(env, event->commandPcm.size()*sizeof(int16_t), event->commandPcm.data(), nullptr, &bytes) == napi_ok)
      napi_set_named_property(env,object,event->witness.empty() ? "commandPcm" : "reviewTail",bytes);
  }
  if (event->sustainedSpeech) {
    napi_value flag;
    if (napi_get_boolean(env,true,&flag) == napi_ok)
      napi_set_named_property(env,object,"sustainedSpeech",flag);
  }
  if (event->clearSpeech) {
    napi_value clear;
    napi_get_boolean(env,true,&clear);
    napi_set_named_property(env,object,"clearSpeech",clear);
  }
  if (event->continuationMs) {
    napi_value remaining;
    if (napi_create_uint32(env, event->continuationMs, &remaining) == napi_ok)
      napi_set_named_property(env,object,"continuationMs",remaining);
  }
  if (event->type == "error") {
    SetString(env, object, "code", event->code);
    SetString(env, object, "message", event->message);
  }
  if (event->type == "level") {
    napi_value level;
    if (napi_create_double(env, event->level, &level) == napi_ok)
      napi_set_named_property(env, object, "level", level);
  }
  napi_get_undefined(env, &receiver);
  napi_call_function(env, receiver, callback, 1, &object, &ignored);
}

// Main-thread meter samples only. A low, steady fan can stay above the
// fixed silence threshold indefinitely. Require a sustained flat band well
// below the preceding utterance, never just a pause in text callbacks.
struct CommandBackground {
  double since = 0, low = 0, high = 0, peak = 0;
  double floor = 0.0035, lastSample = 0, lastTail = 0;
  unsigned samples = 0;

  // A 100 ms hardware buffer may span multiple meter ticks. Empty ticks
  // aren't silence samples. Soft syllables can defer an endpoint, never
  // establish speech, change the level gate, or dispatch an instruction.
  void trackTail(double rms, double now) {
    if (rms <= 0) return;
    const double dt = lastSample ? std::clamp(now-lastSample, 0.0, 0.12) : 0;
    lastSample = now;
    const double threshold = std::clamp(floor * 1.55, 0.0045, 0.009);
    if (rms >= threshold) lastTail = now;
    const double sample = std::min(rms, 0.009);
    floor += (sample-floor) * (1-std::exp(-dt / (sample < floor ? 0.22 : 1.6)));
  }

  bool settled(double rms, double now) {
    if (rms <= 0) return false;
    peak = std::max(peak, rms);
    if (rms < 0.004 || rms > 0.028 || low == 0 || rms > low * 1.25 || high > rms * 1.25) {
      since = now;
      low = high = rms;
      samples = 1;
      return false;
    }
    low = std::min(low, rms);
    high = std::max(high, rms);
    return ++samples >= 6 && now - since >= 0.50;
  }
};

// Compensate for quiet mono microphones in the local Mandarin command
// recognizer. Reduce the low-frequency component before applying soft gain.
// All activity, meter and intent checks continue to use the original PCM.
struct CommandSpeech {
  double low = 0;
  double recent = 0;
  AVAudioPCMBuffer *buffer(AVAudioPCMBuffer *raw, double rms) {
    // Don't keep amplifying the quiet gaps between louder syllables or
    // bursts of background speech. Back off immediately, recover slowly.
    const double seconds = raw.frameLength / std::max(1.0,raw.format.sampleRate);
    recent = std::max(rms, recent * std::exp(-seconds/0.55));
    const double mix = std::clamp((0.009-recent)/0.003, 0.0, 1.0);
    if (mix<=0 || !raw.floatChannelData || raw.format.channelCount!=1 ||
        !raw.frameLength || raw.format.sampleRate<16000) {
      low = 0;
      return raw;
    }
    AVAudioPCMBuffer *result = [[AVAudioPCMBuffer alloc] initWithPCMFormat:raw.format frameCapacity:raw.frameLength];
    if (!result.floatChannelData) return raw;
    result.frameLength = raw.frameLength;
    const float *source = raw.floatChannelData[0];
    float *output = result.floatChannelData[0];
    // A one-pole low pass at ~977 Hz, independent of the tap's sample rate.
    const double alpha = 1 - std::exp(-6136.0 / raw.format.sampleRate);
    for (AVAudioFrameCount i=0; i<raw.frameLength; ++i) {
      const double x = source[i];
      low += alpha * (x-low);
      output[i] = static_cast<float>(x + mix * (std::tanh((x-0.72*low)*6)-x));
    }
    return result;
  }
};

// Convert after releasing the audio lock. The next phrase is already being
// captured. Preserve the original microphone samples, not the local AGC mix.
@interface SVVoiceSession : NSObject {
@public
  CommandBackground background;
  CommandSpeech commandSpeech;
  CommandAudio clip;
  double segmentSpan, segmentVoiceEnd;
  size_t streamed;
  BOOL streamFailed;
  size_t analyzed;
  os_unfair_lock audioLock;
  dispatch_queue_t deferredAudio;
  std::atomic<unsigned> deferredFrames;
  BOOL acceptsAudio;
  std::atomic<double> peakRMS;
  std::atomic<double> lastSoundTime;
  std::atomic<double> lastPCM;
#if SHERLOCK_VOICE_PCM_LAB
  std::atomic<double> fileLag;
#endif
  bool stalled;
  std::atomic<bool> heardAudio;
  std::atomic<bool> audioFailed;
  double soundRunSeconds;
}
@property(nonatomic, copy) NSString *requestID;
@property(nonatomic, copy) NSString *locale;
@property(nonatomic) BOOL onlineOnly;
@property(nonatomic, copy) NSString *transcript;
@property(nonatomic) BOOL pauseAfterRewrite;
@property(nonatomic, strong) AVAudioConverter *commandConverter;
#if SV_ANALYZER
@property(nonatomic, strong) SVCommandAnalyzer *analyzer;
#endif
@property(nonatomic, copy) NSString *candidate;
@property(nonatomic) double confidence;
@property(nonatomic) BOOL clearSpeech;
@property(nonatomic) BOOL caution;
@property(nonatomic) BOOL calculationOnly;
@property(nonatomic,copy) NSString *reviewPeer;
@property(nonatomic) BOOL questionReview;
@property(nonatomic,copy) NSString *continuation;
@property(nonatomic,copy) NSString *limitDraft;
@property(nonatomic,copy) NSString *limitAlternate;
@property(nonatomic, copy) NSString *state;
@property(nonatomic) BOOL finished;
@property(nonatomic) BOOL tapInstalled;
@property(nonatomic) BOOL audioEnded;
@property(nonatomic) BOOL heardSpeech;
@property(nonatomic) BOOL segmentPending;
@property(nonatomic) NSUInteger generation;
@property(nonatomic) double startedAt;
@property(nonatomic) double lastSpeechAt;
@property(nonatomic) BOOL retriedIdle;
@property(nonatomic) double stoppedAt;
@property(nonatomic, strong) AVAudioEngine *engine;
#if SHERLOCK_VOICE_PCM_LAB
@property(nonatomic, copy) AVAudioNodeTapBlock fileInput;
#endif
@property(nonatomic, strong) SFSpeechRecognizer *recognizer;
@property(nonatomic, strong) SFSpeechAudioBufferRecognitionRequest *request;
@property(nonatomic, strong) SFSpeechRecognitionTask *task;
@property(nonatomic, strong) dispatch_source_t timer;
@end

@implementation SVVoiceSession
- (instancetype)init {
  if ((self = [super init])) {
    audioLock = OS_UNFAIR_LOCK_INIT;
    deferredFrames.store(0);
    deferredAudio = dispatch_queue_create("sherlock.voice.contended",
      dispatch_queue_attr_make_with_qos_class(DISPATCH_QUEUE_SERIAL, QOS_CLASS_USER_INITIATED, 0));
    acceptsAudio = NO;
    peakRMS.store(0);
    lastSoundTime.store(0);
    lastPCM.store(0);
#if SHERLOCK_VOICE_PCM_LAB
    fileLag.store(0);
#endif
    stalled = false;
    heardAudio.store(false);
    audioFailed.store(false);
    soundRunSeconds = 0;
    _transcript = @"";
    _state = @"authorizing";
  }
  return self;
}
@end

// The tap is the single producer. A snapshot of the current phrase can
// briefly own audioLock. Preserve a contended frame without waiting on
// the audio thread or retaining a buffer that the engine may reuse.
static void AppendVoiceFrame(SVVoiceSession *current, AVAudioPCMBuffer *buffer, BOOL enhance) {
  if (!current->acceptsAudio || current->audioFailed.load()) return;
  @try {
    if (buffer.frameLength) current->lastPCM.store(Now());
    AVAudioPCMBuffer *audio = buffer;
    double squares = 0;
    const AVAudioFrameCount frames = buffer.frameLength;
    const AVAudioChannelCount channels = buffer.format.channelCount;
    if (buffer.floatChannelData && frames && channels) {
      const BOOL interleaved = buffer.format.interleaved;
      for (AVAudioChannelCount channel = 0; channel < channels; channel++) {
        const float *values = buffer.floatChannelData[interleaved ? 0 : channel];
        for (AVAudioFrameCount frame = 0; frame < frames; frame++) {
          const double value = values[interleaved ? frame * channels + channel : frame];
          squares += value * value;
        }
      }
      const double rms = std::sqrt(squares / (static_cast<double>(frames) * channels));
      if (buffer.format.sampleRate == current->clip.rate)
        current->clip.append(buffer.floatChannelData[0],frames,interleaved ? channels : 1);
      if (enhance) audio = current->commandSpeech.buffer(buffer,rms);
      double prior = current->peakRMS.load();
      while (rms > prior && !current->peakRMS.compare_exchange_weak(prior, rms)) {}
      if (rms >= 0.009) {
        current->soundRunSeconds += frames / buffer.format.sampleRate;
        if (current->soundRunSeconds >= 0.12) {
          current->heardAudio.store(true);
          current->lastSoundTime.store(Now());
        }
      } else current->soundRunSeconds = 0;
    }
    if (!current.onlineOnly) [current.request appendAudioPCMBuffer:audio];
  } @catch (__unused NSException *exception) {
    current->acceptsAudio = NO;
    current->audioFailed.store(true);
  }
}

static void ReceiveVoiceFrame(SVVoiceSession *session, AVAudioPCMBuffer *buffer, BOOL enhance) {
  if (!session || !buffer.frameLength || session->audioFailed.load()) return;
  // Once a frame has been handed off, later buffers must not jump the queue.
  if (!session->deferredFrames.load() && os_unfair_lock_trylock(&session->audioLock)) {
    AppendVoiceFrame(session, buffer, enhance);
    os_unfair_lock_unlock(&session->audioLock);
    return;
  }
  if (session->deferredFrames.load() >= 4) {
    // Treat sustained pressure as a broken input, never as a shortened phrase.
    session->audioFailed.store(true);
    return;
  }
  AVAudioPCMBuffer *saved = nil;
  @try { saved = [buffer copy]; }
  @catch (__unused NSException *exception) {}
  if (!saved || saved.frameLength != buffer.frameLength) {
    session->audioFailed.store(true);
    return;
  }
  session->deferredFrames.fetch_add(1);
  dispatch_async(session->deferredAudio, ^{
    os_unfair_lock_lock(&session->audioLock);
    AppendVoiceFrame(session, saved, enhance);
    os_unfair_lock_unlock(&session->audioLock);
    session->deferredFrames.fetch_sub(1);
  });
}

// Only the controller or the file-clock observer may wait. Never call this
// from a tap, a delivery block, or while holding audioLock.
static void DrainVoiceFrames(SVVoiceSession *session) {
  if (session->deferredFrames.load()) dispatch_sync(session->deferredAudio, ^{});
}

@interface SVVoiceController : NSObject
@property(nonatomic) napi_threadsafe_function callback;
@property(nonatomic) BOOL enabled;
@property(nonatomic) EventHotKeyRef commandKey;
@property(nonatomic) EventHandlerRef commandHandler;
@property(nonatomic, copy) NSString *commandOwner;
- (BOOL)bindCommand:(NSString *)owner;
- (void)emit:(VoiceEvent)event;
@property(nonatomic) BOOL disposed;
@property(nonatomic, strong) id monitor;
@property(nonatomic, strong) id blurObserver;
@property(nonatomic, strong) SVVoiceSession *session;
@property(nonatomic) BOOL fnDown;
@property(nonatomic) BOOL fnChord;
@property(nonatomic) BOOL fnHolding;
@property(nonatomic) NSUInteger fnGeneration;
@property(nonatomic) double fnPressedAt;
@property(nonatomic) double fnLastTapAt;
- (void)installMonitor;
- (void)dispose;
- (void)resetFn;
- (void)activateHold:(NSUInteger)generation;
- (BOOL)handleFn:(BOOL)down modifiers:(BOOL)modifiers keyDown:(BOOL)keyDown time:(double)time active:(BOOL)active;
- (void)emit:(VoiceEvent)event;
- (void)start:(NSString *)requestID locale:(NSString *)locale online:(BOOL)online;
- (void)stop:(NSString *)requestID;
- (void)cancel:(NSString *)requestID;
- (void)beginListening:(SVVoiceSession *)session;
- (void)result:(SVVoiceSession *)session text:(NSString *)text final:(BOOL)final failed:(BOOL)failed;
- (void)tick:(SVVoiceSession *)session now:(double)now;
@end

// Only the registered chord is delivered. No global keyboard monitor or input permission.
static OSStatus CommandKeyEvent(EventHandlerCallRef, EventRef event, void *context) {
  EventHotKeyID key;
  if (GetEventParameter(event, kEventParamDirectObject, typeEventHotKeyID, nullptr,
                        sizeof(key), nullptr, &key) != noErr || key.signature != 'EwVC') return eventNotHandledErr;
  SVVoiceController *owner = (__bridge SVVoiceController *)context;
  if (!owner.commandOwner) return eventNotHandledErr;
  if (GetEventKind(event) == kEventHotKeyPressed) [owner resetFn];
  VoiceEvent value;
  value.type = GetEventKind(event) == kEventHotKeyPressed ? "command-down" : "command-up";
  value.requestID = owner.commandOwner.UTF8String;
  [owner emit:std::move(value)];
  return noErr;
}

@implementation SVVoiceController
- (BOOL)bindCommand:(NSString *)owner {
  _commandOwner = nil;
  if (_commandKey) { UnregisterEventHotKey(_commandKey); _commandKey = nullptr; }
  if (_commandHandler) { RemoveEventHandler(_commandHandler); _commandHandler = nullptr; }
  if (!owner || !NSApp || _disposed) return NO;
  EventTypeSpec events[] = {{kEventClassKeyboard, kEventHotKeyPressed}, {kEventClassKeyboard, kEventHotKeyReleased}};
  if (InstallApplicationEventHandler(CommandKeyEvent, 2, events, (__bridge void *)self, &_commandHandler) != noErr) return NO;
  EventHotKeyID key = {'EwVC', 1};
  if (RegisterEventHotKey(kVK_Space, kEventKeyModifierFnMask, key, GetApplicationEventTarget(), 0, &_commandKey) != noErr) {
    [self bindCommand:nil];
    return NO;
  }
  _commandOwner = owner;
  return YES;
}


- (void)emit:(VoiceEvent)event {
  if (_disposed || !_callback) return;
  auto value = std::make_unique<VoiceEvent>(std::move(event));
  if (napi_call_threadsafe_function(_callback, value.get(), napi_tsfn_nonblocking) == napi_ok) value.release();
}

- (void)state:(NSString *)state session:(SVVoiceSession *)session {
  session.state = state;
  VoiceEvent event;
  event.type = "state"; event.requestID = session.requestID.UTF8String; event.state = state.UTF8String;
  [self emit:std::move(event)];
}

- (BOOL)current:(SVVoiceSession *)session {
  return !_disposed && session && _session == session && !session.finished;
}

- (void)error:(NSString *)code message:(NSString *)message session:(SVVoiceSession *)session {
  if (![self current:session]) return;
  VoiceEvent event;
  event.type = "error"; event.requestID = session.requestID.UTF8String;
  event.code = code.UTF8String; event.message = message.UTF8String;
  [self finish:session];
  [self emit:std::move(event)];
}

- (BOOL)inputHealthy:(SVVoiceSession *)session {
  if (!session->audioFailed.load()) return YES;
  [self error:@"audio_error" message:@"语音输入中断，请检查麦克风后重试。" session:session];
  return NO;
}

- (void)stopAudio:(SVVoiceSession *)session {
  // Audio callbacks only try this lock. The main thread can briefly wait for an
  // append, but the real-time callback never waits for main-thread cleanup.
  os_unfair_lock_lock(&session->audioLock);
  session->acceptsAudio = NO;
  os_unfair_lock_unlock(&session->audioLock);
  @try {
    [session.engine stop];
    if (session.tapInstalled) {
      session.tapInstalled = NO;
      [session.engine.inputNode removeTapOnBus:0];
    }
  } @catch (__unused NSException *exception) {
    session.tapInstalled = NO;
  }
}

- (void)finish:(SVVoiceSession *)session {
  if (session.finished) return;
  session.finished = YES;
  if (_session == session) _session = nil;
  [self stopAudio:session];
#if SV_ANALYZER
  [session.analyzer cancel];
#endif
  if (session.timer) { dispatch_source_cancel(session.timer); session.timer = nil; }
  if (!session.audioEnded) { session.audioEnded = YES; [session.request endAudio]; }
  [session.task cancel];
  session.task = nil;
  session.request = nil;
  session.engine = nil;
  session.recognizer = nil;
}

- (void)finishText:(SVVoiceSession *)session {
  if (![self current:session]) return;
  NSString *text = [session.transcript stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
  if (!text.length) {
    [self error:@"no_speech" message:@"没有识别到语音，请重试。" session:session];
    return;
  }
  VoiceEvent event;
  event.type = "final"; event.requestID = session.requestID.UTF8String; event.text = text.UTF8String;
  [self finish:session];
  [self emit:std::move(event)];
}

- (void)start:(NSString *)requestID locale:(NSString *)locale online:(BOOL)online {
  if (_session) [self cancel:_session.requestID];
  SVVoiceSession *session = [SVVoiceSession new];
  session.requestID = requestID; session.locale = locale;
  session.onlineOnly = online;
  _session = session;
  [self state:@"authorizing" session:session];
#if SHERLOCK_VOICE_TESTING
  // The test artifact never requests privacy permissions or opens audio.
  return;
#elif SHERLOCK_VOICE_PCM_LAB
  // A diagnostic file is not microphone input. Never open an audio device,
  // present a consent dialog, or replace a missing recognition permission.
  if (!online && (![requestID hasPrefix:@"command-cloud-"] ||
      SFSpeechRecognizer.authorizationStatus != SFSpeechRecognizerAuthorizationStatusAuthorized)) {
    [self error:@"speech_denied" message:@"录音诊断要求已有本机语音识别授权和已登录的指令服务。" session:session];
    return;
  }
  [self beginListening:session];
#else
  NSDictionary *info = NSBundle.mainBundle.infoDictionary;
  if (![info[@"NSMicrophoneUsageDescription"] isKindOfClass:NSString.class] ||
      ![info[@"NSMicrophoneUsageDescription"] length] ||
      ![info[@"NSSpeechRecognitionUsageDescription"] isKindOfClass:NSString.class] ||
      ![info[@"NSSpeechRecognitionUsageDescription"] length]) {
    [self error:@"configuration_error" message:@"此测试包缺少语音权限说明，请重新构建 Sherlock。" session:session];
    return;
  }
  __weak SVVoiceController *weakSelf = self;
  AVAuthorizationStatus status = [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio];
  if (status == AVAuthorizationStatusAuthorized) {
    [self authorizeSpeech:session];
  } else if (status == AVAuthorizationStatusNotDetermined) {
    [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL granted) {
      dispatch_async(dispatch_get_main_queue(), ^{
        SVVoiceController *owner = weakSelf;
        if (![owner current:session]) return;
        if (granted) [owner authorizeSpeech:session];
        else [owner error:@"microphone_denied" message:@"请在系统设置中允许 Sherlock 使用麦克风。" session:session];
      });
    }];
  } else {
    [self error:@"microphone_denied" message:@"请在系统设置中允许 Sherlock 使用麦克风。" session:session];
  }
#endif
}

- (void)authorizeSpeech:(SVVoiceSession *)session {
  if (![self current:session]) return;
  if (session.onlineOnly) { [self beginListening:session]; return; }
  SFSpeechRecognizerAuthorizationStatus status = SFSpeechRecognizer.authorizationStatus;
  if (status == SFSpeechRecognizerAuthorizationStatusAuthorized) {
    [self beginListening:session];
  } else if (status == SFSpeechRecognizerAuthorizationStatusNotDetermined) {
    __weak SVVoiceController *weakSelf = self;
    [SFSpeechRecognizer requestAuthorization:^(SFSpeechRecognizerAuthorizationStatus authorization) {
      dispatch_async(dispatch_get_main_queue(), ^{
        SVVoiceController *owner = weakSelf;
        if (![owner current:session]) return;
        if (authorization == SFSpeechRecognizerAuthorizationStatusAuthorized) [owner beginListening:session];
        else [owner error:@"speech_denied" message:@"请在系统设置中允许 Sherlock 使用语音识别。" session:session];
      });
    }];
  } else {
    [self error:@"speech_denied" message:@"请在系统设置中允许 Sherlock 使用语音识别。" session:session];
  }
}

- (SFSpeechAudioBufferRecognitionRequest *)newAudioRequest:(SVVoiceSession *)session {
#if SHERLOCK_VOICE_TESTING
  return nil;
#else
  SFSpeechAudioBufferRecognitionRequest *request = [SFSpeechAudioBufferRecognitionRequest new];
  request.requiresOnDeviceRecognition = YES;
  request.shouldReportPartialResults = YES;
  // Short Mandarin control phrases use the on-device query recognizer.
  // Long-form chat dictation retains its own language model on every turn.
  if ([session.requestID hasPrefix:@"command-"] && [session.locale hasPrefix:@"zh"]) {
    request.taskHint = SFSpeechRecognitionTaskHintSearch;
    // Bias the recognizer toward UI terms, without rewriting the user's
    // words or turning ambiguous transcripts into potentially unsafe clicks.
    // Keep the 100-entry budget for public vocabulary only. Never insert
    // a row name, a search value or data from the user's documents.
    // A corner name with 角 does not cover the shorter spoken position.
    // Keep both, especially for card edits where the side must be literal.
    static NSString *const terms[] = {@"点击", @"打开", @"点开", @"点一下", @"搜索框",
                                  @"输入框", @"链接", @"按钮", @"输入", @"搜索", @"查询", @"查看",
                                  @"劳驾",
                                  @"第一项", @"第二项", @"第三项", @"奥德赛", @"研究看板", @"知识库",
                                  @"经验记忆", @"工作首页", @"图像", @"演示文稿", @"插件市场",
                                  @"定时任务", @"工作区", @"最近项目", @"新建会话", @"搜索会话",
                                  @"侧边栏", @"左侧栏", @"底部面板", @"页签",
                                  @"Siren", @"塞壬", @"选中", @"已暂停", @"已完成", @"已开启", @"技能", @"选项卡",
                                  @"切到", @"切换到", @"展开", @"收起来", @"插件中心", @"MCP",
                                  @"任务状态", @"任务类型", @"全局任务", @"组件任务", @"全部类型", @"只看",
                                  @"文件资料", @"应用分类", @"技能分类", @"MCP分类", @"任务列表",
                                  @"搜索词", @"检索词", @"搜索栏", @"右侧栏", @"收起", @"折叠",
                                  @"选一下", @"标签页", @"图像工厂", @"左侧边栏", @"右侧边栏",
                                  @"搜一下", @"搜一搜", @"先别点", @"不要选", @"不对", @"改点", @"取消", @"算了",
                                  @"筛选", @"关键词", @"升序", @"降序", @"会话生成", @"手动上传",
                                  @"研究画布", @"画布", @"卡片", @"组件", @"右上角", @"左上角",
                                  @"右下角", @"左下角", @"像素", @"撤销", @"模板", @"副标题",
                                  @"左上", @"左下", @"右上", @"右下", @"切回"};
    static_assert(std::size(terms) <= 100, "Too many on-device speech hints");
    static NSArray<NSString *> *const hints = [NSArray arrayWithObjects:terms count:std::size(terms)];
    request.contextualStrings = hints;
  } else {
    request.taskHint = SFSpeechRecognitionTaskHintDictation;
  }
  if (@available(macOS 13.0, *)) request.addsPunctuation = YES;
  return request;
#endif
}

- (void)recognize:(SVVoiceSession *)session {
    const NSUInteger generation = ++session.generation;
    __weak SVVoiceController *weakSelf = self;
    __weak SVVoiceSession *weakSession = session;
    session.task = [session.recognizer recognitionTaskWithRequest:session.request resultHandler:^(SFSpeechRecognitionResult *result, NSError *error) {
      // Speech normally uses the configured queue, but explicitly serialize all
      // state changes with cancellation and the main-process keyboard monitor.
      dispatch_async(dispatch_get_main_queue(), ^{
        SVVoiceController *owner = weakSelf;
        SVVoiceSession *current = weakSession;
        if (current.generation != generation) return;
        [owner result:current text:result.bestTranscription.formattedString final:result.isFinal failed:error != nil];
      });
    }];
}

// Reuse the resampler for the whole utterance. Neither conversion nor N-API
// calls belong on the audio tap. A failed frame invalidates the entire stream.
- (void)commandFrame:(const std::vector<float>&)samples session:(SVVoiceSession *)session
                last:(BOOL)last quietAfterSample:(size_t)mark sustained:(bool)sustained {
  if (session->streamFailed || (samples.empty() && !last)) return;
  VoiceEvent event;
  event.type = last ? "command-end" : "command-frame";
  event.sustainedSpeech = sustained && !last;
  if (!session.caution) event.quietAfterSample = mark;
  if (last && session.caution) {
    // This is still a reset. Only the main process can validate a closed
    // client grammar against *both* on-device readings. Never finish a
    // normal stream here or expose the held PCM to a renderer.
    event.type = "command-reset";
    event.witness = session.transcript.UTF8String;
    if (session.reviewPeer.length) event.peer = session.reviewPeer.UTF8String;
  }
  event.requestID = session.requestID.UTF8String;
  @try {
    const double rate = session->clip.rate;
    if (!session.commandConverter) {
      AVAudioFormat *source = [[AVAudioFormat alloc] initStandardFormatWithSampleRate:rate channels:1];
      AVAudioFormat *target = [[AVAudioFormat alloc] initWithCommonFormat:AVAudioPCMFormatInt16
        sampleRate:16000 channels:1 interleaved:NO];
      session.commandConverter = [[AVAudioConverter alloc] initFromFormat:source toFormat:target];
      session.commandConverter.primeMethod = AVAudioConverterPrimeMethod_None;
    }
    AVAudioConverter *converter = session.commandConverter;
    AVAudioPCMBuffer *raw = [[AVAudioPCMBuffer alloc] initWithPCMFormat:converter.inputFormat
      frameCapacity:static_cast<AVAudioFrameCount>(std::max<size_t>(1,samples.size()))];
    AVAudioPCMBuffer *out = [[AVAudioPCMBuffer alloc] initWithPCMFormat:converter.outputFormat
      frameCapacity:static_cast<AVAudioFrameCount>(std::ceil(samples.size()*16000/rate))+4096];
    if (!converter || !raw.floatChannelData || !out.int16ChannelData) { session->streamFailed = YES; return; }
    raw.frameLength = static_cast<AVAudioFrameCount>(samples.size());
    std::copy(samples.begin(),samples.end(),raw.floatChannelData[0]);
    __block BOOL fed = samples.empty();
    AVAudioConverterOutputStatus status = [converter convertToBuffer:out error:nil
      withInputFromBlock:^AVAudioBuffer *(__unused AVAudioPacketCount count, AVAudioConverterInputStatus *state) {
        if (fed) {
          *state = last ? AVAudioConverterInputStatus_EndOfStream : AVAudioConverterInputStatus_NoDataNow;
          return nil;
        }
        fed = YES;
        *state = AVAudioConverterInputStatus_HaveData;
        return raw;
      }];
    if (status == AVAudioConverterOutputStatus_Error || (!last && !out.frameLength)) { session->streamFailed = YES; return; }
    event.commandPcm.assign(out.int16ChannelData[0],out.int16ChannelData[0]+out.frameLength);
    [self emit:std::move(event)];
  } @catch (__unused NSException *exception) { session->streamFailed = YES; }
}

- (void)streamCommand:(SVVoiceSession *)session {
  if (session->streamFailed || (!session.onlineOnly && ![session.requestID hasPrefix:@"command-cloud-"])) return;
  CommandAudio &clip = session->clip;
  os_unfair_lock_lock(&session->audioLock);
  const bool ready = clip.eligible() && clip.total-clip.beginning() >= session->streamed + clip.rate*.10;
  const bool lead = !ready && !session->streamed && clip.takeLead();
  const size_t mark = ready ? (session.onlineOnly ? clip.onlinePause() : clip.quietAfterSample()) : 0;
  // A quiet speaker can stay below the UI meter threshold. Count
  // only frames that cleared the adaptive floor, never the initial
  // lookback, a silent tail or elapsed time since the first onset.
  const bool sustained = ready && clip.voiced >= clip.rate*.26 && clip.total - clip.lastStrong <= clip.rate*.08;
  auto samples = ready ? clip.clip(session->streamed) : std::vector<float>();
  os_unfair_lock_unlock(&session->audioLock);
  session->streamed += samples.size();
  if (lead && !session.onlineOnly) {
    VoiceEvent event;
    event.type = "command-lead";
    event.requestID = session.requestID.UTF8String;
    [self emit:std::move(event)];
  }
  if (ready) [self commandFrame:samples session:session last:NO quietAfterSample:mark sustained:sustained];
}

- (void)resetStream:(SVVoiceSession *)session {
  session.commandConverter = nil;
  session->streamed = 0;
  session->streamFailed = NO;
}

// Keep the engine and tap alive. While Speech finalizes the previous phrase,
// the next on-device request already accepts audio, bounded by the final timeout.
- (void)rotateCommand:(SVVoiceSession *)session submit:(BOOL)submit {
  DrainVoiceFrames(session);
  if (![self inputHealthy:session]) return;
  session->background = {};
#if SV_ANALYZER
  [session.analyzer cancel];
#endif
  const bool qualified = CalculationLimit(session.transcript,true);
  const bool candidate = session.confidence >= .60 && CalculationLimit(session.candidate,true);
  session.calculationOnly = submit && (qualified || candidate);
  const bool warned = submit && !qualified && ConflictingCommand(session.transcript, session.confidence >= .60 ? session.candidate : nil);
  const bool alternate = submit && session.confidence >= .60 && !candidate && ConflictingCommand(session.candidate, session.transcript);
  session.continuation = submit ? PendingContinuation(session.transcript) : nil;
  session.limitDraft = warned ? PendingCanvasLimit(session.transcript) : nil;
  session.limitAlternate = alternate ? PendingCanvasLimit(session.candidate) : nil;
  session.caution = (warned && !session.limitDraft) || (alternate && !session.limitAlternate);
  session.reviewPeer = session.caution && session.confidence >= .60 ? session.candidate : nil;
  session.candidate = nil;
  session.confidence = 0;
  session.clearSpeech = NO;
  session->analyzed = 0;
  SFSpeechAudioBufferRecognitionRequest *next = [self newAudioRequest:session];
  SFSpeechAudioBufferRecognitionRequest *previous = session.request;
  const bool review = session.caution && session.transcript.length && session.transcript.length <= 120 &&
      session.reviewPeer.length <= 120 && !session.limitDraft && !session.limitAlternate && !session.calculationOnly;
  const bool collect = submit && (!session.caution || review) && [session.requestID hasPrefix:@"command-cloud-"];
  std::vector<float> samples;
  os_unfair_lock_lock(&session->audioLock);
  session.request = next;
  const bool eligible = collect && session->clip.eligible();
  const size_t mark = eligible ? session->clip.quietAfterSample() : 0;
  // Snapshot the same phrase as the final packet, before the tap starts
  // the next one. Pre-roll and recognition latency are not speech.
  const auto &clip = session->clip;
  session->segmentSpan = eligible ? (clip.last - clip.first) / clip.rate : 0;
  session->segmentVoiceEnd = eligible ? Now() - clip.quiet() : 0;
  if (eligible) samples = session->clip.clip(session->streamed);
  session->clip.reset();
  session->heardAudio.store(false);
  session->soundRunSeconds = 0;
  os_unfair_lock_unlock(&session->audioLock);
  // Preserve a possible punctuation-only revision for a main-process
  // read check. The native event remains incomplete, never an utterance.
  session.questionReview = review && eligible && !session->streamFailed && session.reviewPeer.length &&
      ([session.reviewPeer rangeOfString:@"[?？]\\s*$" options:NSRegularExpressionSearch].location != NSNotFound ||
       [session.transcript rangeOfString:@"[?？]\\s*$" options:NSRegularExpressionSearch].location != NSNotFound);
  if (eligible) [self commandFrame:samples session:session last:YES quietAfterSample:mark sustained:false];
  session.reviewPeer = nil;
  if ((!eligible && session->streamed) || session->streamFailed) {
    VoiceEvent reset;
    reset.type = "command-reset"; reset.requestID = session.requestID.UTF8String;
    [self emit:std::move(reset)];
  }
  [self resetStream:session];
  if (submit) {
    session.segmentPending = YES;
    session.stoppedAt = Now();
    [self state:@"transcribing" session:session];
  } else {
    session.generation++;
    [session.task cancel];
    session.startedAt = Now();
    session.lastSpeechAt = session.startedAt;
    session.heardSpeech = NO;
    [self recognize:session];
  }
  [previous endAudio];
}

- (void)beginListening:(SVVoiceSession *)session {
  if (![self current:session] || ![session.state isEqualToString:@"authorizing"]) return;
  session.startedAt = Now();
  session.lastSpeechAt = session.startedAt;
  session->lastSoundTime.store(session.startedAt);
  session->lastPCM.store(session.startedAt);
#if SHERLOCK_VOICE_TESTING
  [self state:@"listening" session:session];
  return;
#else
  @try {
    if (!session.onlineOnly) {
      session.recognizer = [[SFSpeechRecognizer alloc] initWithLocale:[NSLocale localeWithLocaleIdentifier:session.locale]];
      if (!session.recognizer || !session.recognizer.supportsOnDeviceRecognition) {
        [self error:@"on_device_unavailable" message:@"当前设备尚不支持该语言的本地语音识别。" session:session];
        return;
      }
      if (!session.recognizer.available) {
        [self error:@"recognizer_unavailable" message:@"本地语音识别暂时不可用，请稍后重试。" session:session];
        return;
      }
      session.recognizer.queue = NSOperationQueue.mainQueue;
      session.request = [self newAudioRequest:session];
    }
#if SHERLOCK_VOICE_PCM_LAB
    AVAudioFormat *format = [[AVAudioFormat alloc] initStandardFormatWithSampleRate:44100 channels:1];
#else
    session.engine = [AVAudioEngine new];
    AVAudioInputNode *input = session.engine.inputNode;
    // Freefall v0.3.0 (8fc22dd), Audio.swift: after a device switch the
    // node can still report the output rate (44.1 kHz vs a 48 kHz mic).
    AVAudioFormat *format = [input inputFormatForBus:0];
    if (!(format.sampleRate > 0 && format.channelCount > 0)) format = [input outputFormatForBus:0];
    if (format.sampleRate <= 0 || format.channelCount == 0) {
      [self error:@"microphone_unavailable" message:@"没有可用的麦克风，请检查声音输入设备。" session:session];
      return;
    }
#endif
    __weak SVVoiceController *weakSelf = self;
    __weak SVVoiceSession *weakSession = session;
    if (!session.onlineOnly) [self recognize:session];
    const BOOL enhance = !session.onlineOnly && [session.requestID hasPrefix:@"command-"] && [session.locale hasPrefix:@"zh"];
    if ((session.onlineOnly || [session.requestID hasPrefix:@"command-cloud-"]) && format.sampleRate >= 8000 && format.sampleRate <= 96000)
      session->clip.prepare(format.sampleRate);
    if (session.onlineOnly && !session->clip.rate) {
      [self error:@"microphone_unavailable" message:@"此麦克风的采样率不支持在线指令。" session:session];
      return;
    }
#if SV_ANALYZER
    if (@available(macOS 26.0, *)) {
      if (enhance && [session.locale isEqualToString:@"zh-CN"] && format.channelCount == 1 &&
          format.sampleRate >= 16000 && format.sampleRate <= 96000) {
        if (!session->clip.rate) session->clip.prepare(format.sampleRate);
        [SVCommandAnalyzer check:^(BOOL ready) {
          SVVoiceSession *current = weakSession;
          if (ready && current && !current.finished) current.analyzer = [SVCommandAnalyzer new];
        }];
      }
    }
#endif
    session->acceptsAudio = YES;
    AVAudioNodeTapBlock consume = ^(AVAudioPCMBuffer *buffer, __unused AVAudioTime *time) {
      ReceiveVoiceFrame(weakSession, buffer, enhance);
    };
#if SHERLOCK_VOICE_PCM_LAB
    session.fileInput = consume;
#else
    [input installTapOnBus:0 bufferSize:1024 format:format block:consume];
    session.tapInstalled = YES;
    [session.engine prepare];
    NSError *error = nil;
    if (![session.engine startAndReturnError:&error]) {
      [self error:@"microphone_unavailable" message:@"无法启动麦克风，请检查声音输入设备后重试。" session:session];
      return;
    }
#endif
    [self state:@"listening" session:session];
    session.timer = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, dispatch_get_main_queue());
    dispatch_source_set_timer(session.timer, dispatch_time(DISPATCH_TIME_NOW, 0), NSEC_PER_SEC / 30, NSEC_PER_MSEC * 5);
    dispatch_source_set_event_handler(session.timer, ^{
      [weakSelf tick:weakSession now:Now()];
    });
    dispatch_resume(session.timer);
  } @catch (__unused NSException *exception) {
    [self error:@"audio_error" message:@"语音输入启动失败，请检查麦克风后重试。" session:session];
  }
#endif
}

- (void)result:(SVVoiceSession *)session text:(NSString *)text final:(BOOL)final failed:(BOOL)failed {
  if (![self current:session] || [session.state isEqualToString:@"authorizing"]) return;
  if (session->stalled) return;
  if (![self inputHealthy:session]) return;
  // During automatic segmentation the next request is already recording.
  // Discard a failed final instead of replaying its partial or losing the
  // next command. A second consecutive failure still surfaces an error.
  if (session.segmentPending && !session.retriedIdle && (failed || (final &&
      ![text stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length))) {
    session.retriedIdle = YES;
    session.segmentPending = NO;
    session.transcript = @"";
    session.heardSpeech = NO;
    session.startedAt = Now();
    session.lastSpeechAt = session.startedAt;
    [self recognize:session];
    VoiceEvent notice;
    notice.type = "input-incomplete"; notice.requestID = session.requestID.UTF8String;
    [self emit:std::move(notice)];
    [self state:@"listening" session:session];
    return;
  }
  // Speech can end an idle recognition request independently of the audio
  // engine. Replace it once, without treating silence as a spoken command.
  if ([session.requestID hasPrefix:@"command-"] && [session.state isEqualToString:@"listening"] &&
      (failed || final) && !session.retriedIdle && !session.transcript.length &&
      ![text stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length) {
    session.retriedIdle = YES;
    [self rotateCommand:session submit:NO];
    return;
  }
  if ([session.requestID hasPrefix:@"command-"] && (failed || (final &&
      (![session.state isEqualToString:@"transcribing"] ||
       ![text stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length)))) {
    [self error:@"incomplete" message:@"语音意外中断，未执行指令。请重试。" session:session];
    return;
  }
  // Speech may emit an empty terminal result after endAudio. It must not
  // erase a usable partial transcript already shown to the user.
  if ([text stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length &&
      ![text isEqualToString:session.transcript]) {
    // A decoder can replace the first syllable of an option while the
    // rest of the label is still on screen. Retain only the pause, never
    // copy the old verb or label back into a transcript. Recompute on
    // every update, including the first after a recognition reset.
    NSString *previous = session.transcript;
    session.pauseAfterRewrite = !final && previous.length >= 3 && previous.length <= 42 &&
      [session.requestID hasPrefix:@"command-cloud-"] && text.length <= previous.length &&
      [text hasSuffix:[previous substringFromIndex:previous.length-2]] && HesitantCommand(previous);
    session.transcript = text;
    if ([text stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length) {
      session.heardSpeech = YES;
      session.lastSpeechAt = Now();
    }
    if (!final) {
      VoiceEvent event;
      event.type = "partial"; event.requestID = session.requestID.UTF8String; event.text = text.UTF8String;
      [self emit:std::move(event)];
    }
  }
  if (final && session.segmentPending) {
    VoiceEvent event;
    // Once the provisional transcript vetoes this clip, a revised local
    // final must not revive it simply by changing the leading verb.
    const BOOL conflict = (!PreservesContinuation(session.continuation,text) ||
        !FulfilledCanvasLimit(session.limitDraft,text) ||
        !FulfilledCanvasLimit(session.limitAlternate,text) ||
        (session.caution && !CommandCaution(text)) ||
        (session.calculationOnly && !CalculationLimit(text,false))) &&
        [text rangeOfString:@"^(?:停止监听|别听了|停止|取消|停一下)[。！!]*$"
                    options:NSRegularExpressionSearch].location == NSNotFound;
    event.type = conflict ? "input-incomplete" : "utterance";
    // An unusually early local pair can finish before a speaker has
    // time to say “先别”. Keep listening and decoding immediately.
    // Credit both measured silence and time spent waiting for the final.
    // This hint cannot extend the recognition deadline or enable a route.
    const bool timed = !conflict && !session.caution && session->segmentSpan > 0;
    const bool listOption = timed && NamedListPause(text);
    if (timed && (listOption || ClosedNavigation(text) || RailNavigation(text))) {
      NSString *clause = ClauseWords(text);
      const double cadence = session->segmentSpan / std::max<NSUInteger>(1, clause.length);
      // A pane can close before the first frames of a withdrawal arrive.
      // A short first verb is a poor predictor of this pause. Give a single
      // pane the measured-silence budget including the next audio callback.
      // A page named in the left rail is still ordinary page navigation.
      const bool first = [clause containsString:@"先"];
      const bool pane = ([clause containsString:@"栏"] || [clause containsString:@"右侧屏"] ||
                         [clause containsString:@"底部面板"]) && ClosedNavigation(text);
      // A list switch can finish a full audio callback ahead of a
      // retraction. Credit time already spent in silence and on ASR.
      const double budget = first ? .76 : listOption ? .74 : pane ? .72 :
          (cadence >= .17 ? std::min(.68, 2.7 * cadence) : 0);
      const double rest = budget - (Now() - session->segmentVoiceEnd);
      if (rest > 0)
        event.continuationMs = static_cast<unsigned>(1000 * std::min(.36, rest));
    }
    if (conflict && !session.continuation && session.questionReview && session.caution && !CommandCaution(text) &&
        text.length && text.length <= 120) event.reviewText = text.UTF8String;
    session.questionReview = NO;
    session.continuation = nil;
    event.requestID = session.requestID.UTF8String;
    event.text = text.UTF8String;
    event.clearSpeech = session.clearSpeech;
    session.clearSpeech = NO;
    session.retriedIdle = NO;
    session.segmentPending = NO;
    session.transcript = @"";
    session.heardSpeech = NO;
    session.startedAt = Now();
    session.lastSpeechAt = session.startedAt;
    [self recognize:session];
    [self emit:std::move(event)];
    [self state:@"listening" session:session];
  } else if (final) [self finishText:session];
  else if (failed) {
    if ([session.state isEqualToString:@"transcribing"] && session.transcript.length) [self finishText:session];
    else [self error:@"speech_error" message:@"语音识别中断，请重试。" session:session];
  }
}

// The online button records exactly one utterance, stopping the tap
// before the final packet. A timer tick alone is never evidence of
// silence. Audio conversion, ownership or capture loss vetoes the clip.
- (void)endOnline:(SVVoiceSession *)session afterPause:(BOOL)automatic {
  DrainVoiceFrames(session);
  if (![self current:session] || ![self inputHealthy:session]) return;
  CommandAudio &clip = session->clip;
  os_unfair_lock_lock(&session->audioLock);
  if (automatic && (!clip.onlineEnded() || session->deferredFrames.load())) {
    os_unfair_lock_unlock(&session->audioLock);
    return;
  }
  session->acceptsAudio = NO;
  const double at = Now();
  const bool complete = clip.eligible() && !session->streamFailed && !session->deferredFrames.load() &&
    at - session->lastPCM.load() < .9 && at - session.startedAt <= 22;
  const size_t mark = clip.onlinePause();
  auto tail = complete ? clip.clip(session->streamed) : std::vector<float>();
  os_unfair_lock_unlock(&session->audioLock);
  [self stopAudio:session];
  if (!complete) {
    [self error:@"incomplete" message:@"未收到完整语音，请重新说一次。" session:session];
    return;
  }
  [self commandFrame:tail session:session last:YES quietAfterSample:mark sustained:false];
  if (session->streamFailed) {
    [self error:@"audio_error" message:@"录音转换失败，未执行指令。" session:session];
    return;
  }
  [self finish:session];
}

- (void)onlineTick:(SVVoiceSession *)session elapsed:(double)elapsed {
  if (Now() - session->lastPCM.load() >= .9 || elapsed > 22 || session->streamFailed) {
    [self error:@"incomplete" message:@"录音已中断或超时，未执行指令。" session:session];
    return;
  }
  [self streamCommand:session];
  os_unfair_lock_lock(&session->audioLock);
  const bool stopped = session->clip.onlineEnded();
  os_unfair_lock_unlock(&session->audioLock);
  if (stopped) [self endOnline:session afterPause:YES];
}

- (void)stop:(NSString *)requestID {
  SVVoiceSession *session = _session;
  if (![self current:session] || ![session.requestID isEqualToString:requestID]) return;
  if ([session.state isEqualToString:@"authorizing"]) { [self cancel:requestID]; return; }
  if (![session.state isEqualToString:@"listening"]) return;
  if (session.onlineOnly) { [self endOnline:session afterPause:NO]; return; }
  session.stoppedAt = Now();
  [self state:@"transcribing" session:session];
  DrainVoiceFrames(session);
  [self stopAudio:session];
  if (!session.audioEnded) { session.audioEnded = YES; [session.request endAudio]; }
}

#if SV_ANALYZER
// Start a second, final-only decode inside the existing pause. A new
// syllable, rotation, stalled tap or cancellation invalidates the result.
- (BOOL)commandPause:(SVVoiceSession *)session unfinished:(BOOL)unfinished {
  if (!session.analyzer) return NO;
  CommandAudio &clip = session->clip;
  os_unfair_lock_lock(&session->audioLock);
  const size_t tail = clip.last;
  const double quiet = clip.quiet();
  const BOOL eligible = clip.eligible();
  // Weak final fricatives can sit below a noisy room's activity threshold.
  // Include an extra hardware buffer in the decode, inside the same pause.
  const BOOL start = eligible && tail != session->analyzed && quiet >= .23;
  auto samples = start ? clip.clip() : std::vector<float>();
  os_unfair_lock_unlock(&session->audioLock);
  if (!eligible) return NO;
  if (start) {
    session->analyzed = tail;
    session.candidate = nil;
    session.confidence = 0;
    const NSUInteger generation = session.generation;
    __weak SVVoiceSession *weakSession = session;
    NSData *data = [NSData dataWithBytes:samples.data() length:samples.size()*sizeof(float)];
    [session.analyzer analyze:data rate:clip.rate complete:^(NSString *words, double confidence) {
      SVVoiceSession *current = weakSession;
      if (!current || current.finished || current.generation != generation || current->analyzed != tail) return;
      current.candidate = words;
      current.confidence = confidence;
    }];
  }
  // The streaming recognizer sometimes stops revising the text in the
  // middle of a quiet sentence. Keep its request open through soft syllables.
  NSString *words = session.candidate;
  const BOOL shortMove = words.length && session.confidence >= .85 &&
    [words rangeOfString:@"^(?:(?:向|往)[前后左右上下]{1,2}(?:走|跑|移动)?|前进|后退|跳跃|跳一下|停下|停)[。！]?$"
                 options:NSRegularExpressionSearch].location != NSNotFound;
  if (quiet < (shortMove ? .26 : .39)) return YES;
  if (session->analyzed != tail || !words.length || session.confidence < .73) return NO;
  // Never turn a caution, quoted command or question in either reading into
  // an imperative. Sensitive operations still require the normal final.
  NSString *both = [NSString stringWithFormat:@"%@\n%@",session.transcript,words];
  if ([both rangeOfString:@"不要|不用|不能|别|不许|禁止|如果|假如|说|[?？]|吗|怎么|是否|发送|提交|删除|转账|支付|购买|退出|关闭|确认|清空|安装|卸载|密码|验证码|授权"
                  options:NSRegularExpressionSearch].location != NSNotFound) return NO;
  // Preserve the vocabulary-biased stream's final read when the fast path
  // heard a common homophone. A drawing can also be a literal user query.
  if (([words containsString:@"绘画"] && [session.transcript containsString:@"会话"]) ||
      ([words containsString:@"工作曲"] && [session.transcript containsString:@"工作区"])) return NO;
  if (quiet < .85 && ((unfinished && (words.length <= session.transcript.length ||
      PendingContinuation(session.transcript))) || PendingContinuation(words))) return YES;
  const BOOL clear = session.confidence >= .86;
  [self rotateCommand:session submit:YES];
  session.clearSpeech = clear;
  session.generation++;
  [session.task cancel];
  [self result:session text:words final:YES failed:NO];
  return YES;
}
#endif

- (void)tick:(SVVoiceSession *)session now:(double)now {
  if (![self current:session] || ![self inputHealthy:session]) return;
  if ([session.state isEqualToString:@"transcribing"]) {
    // A final callback is not guaranteed after endAudio (e.g. a recognizer
    // service interruption). Retain the last complete partial after a bound.
    if (now - session.stoppedAt >= 5) {
      if ([session.requestID hasPrefix:@"command-"]) [self error:@"incomplete" message:@"语音识别未完成，未执行指令。" session:session];
      else [self finishText:session];
    }
    return;
  }
  if (![session.state isEqualToString:@"listening"]) return;
  // Do not decide a pause while the next frame is waiting to be appended.
  if (session->deferredFrames.load()) return;
  if (session.onlineOnly) {
    VoiceEvent level;
    level.type = "level"; level.requestID = session.requestID.UTF8String;
    level.level = std::clamp(std::sqrt(std::max(0., session->peakRMS.exchange(0))) * 2, 0., 1.);
    [self emit:std::move(level)];
    [self onlineTick:session elapsed:now-session.startedAt];
    return;
  }
  // Freefall v0.3.0 MicrophoneAudioWatch: quiet PCM is healthy input. A
  // stalled tap must never act as a pause and submit a clipped command.
  if ([session.requestID hasPrefix:@"command-"]) {
    const double gap = now - session->lastPCM.load();
    if (gap >= 2.0 && !session->stalled) {
      session->stalled = true;
      [self resetStream:session];
#if SV_ANALYZER
      [session.analyzer cancel];
#endif
      session->analyzed = 0;
      session.candidate = nil;
      session.generation++;
      [session.task cancel];
      session.transcript = @"";
      SFSpeechAudioBufferRecognitionRequest *next = [self newAudioRequest:session];
      os_unfair_lock_lock(&session->audioLock);
      session.request = next;
      session->clip.reset();
      session->heardAudio.store(false);
      session->soundRunSeconds = 0;
      os_unfair_lock_unlock(&session->audioLock);
      VoiceEvent notice;
      notice.type = "input-stalled"; notice.requestID = session.requestID.UTF8String;
      [self emit:std::move(notice)];
    }
    if (gap >= 0.30) return;
    if (session->stalled) {
      session->stalled = false;
      session->background = {};
      session.startedAt = Now();
      session.lastSpeechAt = session.startedAt;
      session.heardSpeech = NO;
      [self recognize:session];
      VoiceEvent notice;
      notice.type = "input-restored"; notice.requestID = session.requestID.UTF8String;
      [self emit:std::move(notice)];
    }
  }
  VoiceEvent event;
  event.type = "level"; event.requestID = session.requestID.UTF8String;
  const double rms = std::max(0.0, session->peakRMS.exchange(0));
  event.level = std::clamp(std::sqrt(rms) * 2, 0.0, 1.0);
  const bool quiet = event.level < 0.19;
  [self emit:std::move(event)];
  const double elapsed = now - session.startedAt;
  const BOOL heardSpeech = session.heardSpeech || session->heardAudio.load();
  if ([session.requestID hasPrefix:@"command-"]) {
    [self streamCommand:session];
    // Recognition often revises the final word after the sound has stopped.
    // Count those intervals in parallel. Allow a longer pause mid-phrase.
    session->background.trackTail(rms, now);
    const bool steady = session->background.settled(rms, now);
    const bool backgroundPause = steady && session->background.peak >= session->background.high * 2.5;
    const double lastVoice = backgroundPause ? session->background.since : session->lastSoundTime.load();
    NSString *words = [session.transcript stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
    // A trailing comma from Speech isn't itself a missing verb or
    // object. Keep the longer pause for an actual unfinished clause.
    NSString *clause = [words stringByTrimmingCharactersInSet:
        [NSCharacterSet characterSetWithCharactersInString:@" ，,、：:"]];
    const BOOL punctuation = clause.length < words.length;
    // “搜索” normally needs a query, except for the name of the search panel.
    const BOOL searchPanel = [clause rangeOfString:@"^(?:请|帮我)?(?:打开|关闭|收起)(?:会话|对话|绘画)搜索[。！]?$"
                                        options:NSRegularExpressionSearch].location != NSNotFound;
    const BOOL needsObject = PendingContinuation(words) || (!searchPanel && [clause rangeOfString:@"(帮我|请|打开|进入|切换到|回到|新建|展开|收起|折叠|打开名为|按时间顺序|按工作区|奥德赛里?|搜索|搜一下|查找|点击|点开|点一下|选择|第[一二两三四五六七八九十0-9]*|在.{0,16}(搜索框|输入框|搜索栏|文本框|备注栏?)[中里内]?|输入|填写|填入|键入|发送后|关闭|关掉|然后|接着|并且|再|不要|把|的)$"
                                  options:NSRegularExpressionSearch].location != NSNotFound);
    const BOOL closedNavigation = session->streamed && quiet && !backgroundPause && !punctuation &&
      !session.caution && ClosedNavigation(words);
    // Bound the extra wait by actual quiet input. A fresh speech buffer
    // restarts the ordinary timer. Never defer the session length limit.
    if (session->streamed && !backgroundPause && elapsed < 89 && (!needsObject || closedNavigation)) {
      os_unfair_lock_lock(&session->audioLock);
      const CommandAudio &clip = session->clip;
      const bool eligible = clip.eligible();
      const double silence = eligible ? clip.quiet() : 0;
      const double span = eligible ? (clip.last - clip.first) / clip.rate : 0;
      os_unfair_lock_unlock(&session->audioLock);
      if (eligible && silence < .85 && clause.length <= 34 && [clause containsString:@"我"] &&
          ExampleLead(ClauseWords(clause), true)) return;
      if (eligible && silence < .90 && silence < AddressedPause(clause, span)) return;
      if (eligible && silence < .68 &&
          ((session.pauseAfterRewrite && clause.length) || HesitantCommand(clause) ||
           silence < ListLeadPause(clause, span, closedNavigation) || silence < SelectorGrace(clause, span))) return;
    }
    const BOOL unfinished = (needsObject && !closedNavigation) || punctuation;
    // A cloud turn has its own sample clock. A late rewrite from Speech
    // must not extend an actual pause into the next sentence. Keep time for
    // an unfinished object or conjunction, even if the room is silent.
    if (session->streamed && words.length && !backgroundPause) {
      os_unfair_lock_lock(&session->audioLock);
      const double silence = session->clip.eligible() ? session->clip.quiet() : 0;
      os_unfair_lock_unlock(&session->audioLock);
      const BOOL completeBlank = needsObject && [clause rangeOfString:@"(?:空白|空)的$"
        options:NSRegularExpressionSearch].location != NSNotFound;
      // 的 can also end a statement. A pause after unrelated speech
      // should not swallow the next command. Keep the longer deadline
      // for an incomplete operation or a reference awaiting its noun.
      const BOOL trailingParticle = needsObject && [clause hasSuffix:@"的"] &&
        [clause rangeOfString:@"打开|查看|进入|回到|切换|选择|搜索|查找|新建|创建|输入|点击|关闭|第|[这那]个|我[想要]|帮我|给我"
                      options:NSRegularExpressionSearch].location == NSNotFound;
      // An on-device partial can still end with 的 while the speaker has
      // finished a longer read-only question. Keep the full window for
      // unfinished commands, especially ordinals, targets and writes.
      const BOOL queryTail = needsObject && [clause hasSuffix:@"的"] &&
        [clause rangeOfString:@"^(?:先|再|接着)?(?:请你?|麻烦你?|帮我|帮忙|替我|我想知道)*(?:看|查|比较|对比|核对|检查|读|告诉我).{3,}(?:什么|多少|几[个号磅行列]|哪[个家页]|是否).{1,}的$"
                      options:NSRegularExpressionSearch].location != NSNotFound &&
        [clause rangeOfString:@"改|写|填|补|加|做|建|生成|输入|开[启关]|打开|关闭|选中|点击|发送|删除"
                      options:NSRegularExpressionSearch].location == NSNotFound;
      // A delayed local partial can end in 的 inside a protective or
      // withdrawn clause. Do not let its extended object timer consume
      // the next sentence. Close through the usual final/caution gate,
      // never submit an earlier valid-looking prefix.
      const bool guardedTail = needsObject && silence >= .55 && PendingObjection(clause);
      // The final 的 in a complete question about a control predicates
      // its purpose. It does not introduce the next sentence's object.
      const bool purposeTail = needsObject && [clause hasSuffix:@"的"] &&
        [clause rangeOfString:@"(?:干(?:什么|嘛|啥)|做(?:什么|啥)|(?:有|是|派)(?:什么|啥)用)的$"
                      options:NSRegularExpressionSearch].location != NSNotFound &&
        [clause rangeOfString:@"(?:打开|关掉|关闭|点[击开下]|按下|选中|输入(?!框)|切换到|改成|改为|然后|接着|不要|不是)"
                      options:NSRegularExpressionSearch].location == NSNotFound &&
        ClientObservationCandidate(clause);
      // Keep a full hesitant pause for a possible second constraint.
      const bool selector = needsObject && silence >= .68 && quiet && !punctuation &&
        !session.caution && !session.pauseAfterRewrite && ClosedSelectorTail(clause);
      const bool softPause = completeBlank || trailingParticle || guardedTail || queryTail || purposeTail || selector || (punctuation && !needsObject);
      const bool pairedPanes = needsObject && silence >= .58 && quiet && !punctuation &&
        !session.caution && !session.pauseAfterRewrite && AssignedSidebars(clause);
      if (pairedPanes || silence >= (softPause ? .53 : needsObject ? .85 : .43)) {
        [self rotateCommand:session submit:YES];
        return;
      }
    }
    // A late revision of a pane name must not consume the next command.
    // For complete navigation phrases use the actual quiet samples. The
    // last loud hardware buffer can end well after its last voiced sample.
    const BOOL navigation = quiet && !backgroundPause && !unfinished && !session.caution &&
      (searchPanel || closedNavigation || [words rangeOfString:@"^(?:请|帮我)?(?:奥德赛[，, ]*)?(?:打开|回到|返回|切换到|展开|折叠|收起)"
                           @"(?:工作首页|研究看板|笔记|表格|演示文稿|插件(?:市场)?|定时任务|知识库|聊天|侧边栏|左侧栏|底部面板|右侧屏|右侧的?(?:工作|文件|知识库)(?:页签)?)"
                           @"(?:[，, ]*(?:然后|再|接着)?(?:打开最近项目|展开底部面板|切换到经验记忆))?[。！]?$"
                   options:NSRegularExpressionSearch].location != NSNotFound);
    // The local partial can lag the final syllable (底部面) or repeat one
    // (底部面板面). End the audio on a real pause even then. The partial is
    // never completed here or submitted as a command.
    if (session->streamed && quiet && !backgroundPause && !unfinished && !session.caution &&
        now - session->background.lastTail >= .26) {
      os_unfair_lock_lock(&session->audioLock);
      const CommandAudio &clip = session->clip;
      const double silence = clip.eligible() ? clip.quiet() : 0;
      const double span = silence > 0 ? (clip.last - clip.first) / clip.rate : 0;
      os_unfair_lock_unlock(&session->audioLock);
      // A short break after a list destination often precedes a filter
      // or tab name. For slower Mandarin speech reserve two syllables of
      // real silence, capped by the normal endpoint. Count neither the
      // wake-up interval nor missing audio frames toward this pause.
      if (closedNavigation && silence >= .32 &&
          ([words containsString:@"插件中心"] || [words containsString:@"知识库"] ||
           [words containsString:@"定时任务"] || [words containsString:@"计划任务"])) {
        const double grace = std::min(.43, 2 * span / ClauseWords(words).length);
        if (silence < grace) return;
      }
      const BOOL pendingPane = silence >= .36 &&
          [words rangeOfString:@"^(?:请|帮我)?(?:展开|收起|折叠)(?:底部[面板]{0,3}|[左右]侧[栏屏]{0,2}|侧边栏?栏?)[。！]?$"
                       options:NSRegularExpressionSearch].location != NSNotFound;
      if ((silence >= .32 && (navigation || ClosedListChoice(words))) || pendingPane) {
        [self rotateCommand:session submit:YES];
        return;
      }
    }
#if SV_ANALYZER
    if (!backgroundPause && [self commandPause:session unfinished:unfinished]) return;
#endif
    if (navigation && now - lastVoice >= 0.42 && now - session->background.lastTail >= 0.38) {
      [self rotateCommand:session submit:YES];
      return;
    }
    if (session.transcript.length && (quiet || backgroundPause) &&
        (backgroundPause || now - session->background.lastTail >= 0.40) &&
        now - session.lastSpeechAt >= (backgroundPause ? 0.45 : 0.30) && now - lastVoice >= 0.48) {
      if (!unfinished || now - std::max(session.lastSpeechAt, lastVoice) >= 0.85) {
        [self rotateCommand:session submit:YES];
        return;
      }
    }
    if (elapsed >= 45 && !session.transcript.length && (quiet || steady)) {
      session.retriedIdle = NO;
      [self rotateCommand:session submit:NO];
    } else if (elapsed >= 90) {
      [self error:@"incomplete" message:@"指令过长，未执行，请分段说。" session:session];
    }
  } else if (!heardSpeech && elapsed >= 10) {
    [self error:@"no_speech" message:@"没有识别到语音，请重试。" session:session];
  } else if (elapsed >= 90) {
    [self stop:session.requestID];
  }
}

- (void)cancel:(NSString *)requestID {
  SVVoiceSession *session = _session;
  if (![self current:session] || ![session.requestID isEqualToString:requestID]) return;
  VoiceEvent event;
  event.type = "cancelled"; event.requestID = session.requestID.UTF8String;
  [self finish:session];
  [self emit:std::move(event)];
}

- (void)setEnabled:(BOOL)enabled {
  _enabled = enabled;
  if (!enabled) {
    [self resetFn];
  }
}

- (void)resetFn {
  _fnGeneration++; _fnHolding = NO; _fnDown = NO; _fnChord = NO; _fnPressedAt = 0; _fnLastTapAt = 0;
}

- (void)activateHold:(NSUInteger)generation {
  if (_disposed || !_enabled || !_fnDown || _fnChord || _fnHolding || _fnGeneration != generation || _session) return;
  _fnHolding = YES; _fnLastTapAt = 0;
  VoiceEvent event; event.type = "hold-start"; [self emit:std::move(event)];
}

- (BOOL)handleFn:(BOOL)down modifiers:(BOOL)modifiers keyDown:(BOOL)keyDown time:(double)time active:(BOOL)active {
  if (_disposed || !_enabled || !active) { [self resetFn]; return NO; }
  // A Fn release can arrive with Shift/Command/etc. still held. Clear the
  // chord before the modifier early return so it cannot poison the next tap.
  // Non-Fn modifier events pass the existing fnDown value from the monitor,
  // so they cannot enter this release branch while Fn remains held.
  if (!keyDown && !down && _fnDown && modifiers) { [self resetFn]; return NO; }
  if (keyDown || modifiers) {
    if (_fnDown || down) _fnChord = YES;
    _fnLastTapAt = 0;
    return NO;
  }
  if (down) {
    if (!_fnDown) {
      _fnDown = YES; _fnChord = NO; _fnPressedAt = time;
      const NSUInteger generation = ++_fnGeneration;
      __weak SVVoiceController *weakSelf = self;
      dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 350 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
        SVVoiceController *owner = weakSelf;
        [owner activateHold:generation];
      });
    }
    if (time - _fnPressedAt >= 0.35) [self activateHold:_fnGeneration];
    // Consume only isolated Fn flag events in the active research window.
    // Fn+key still arrives with its modifier bits and is never swallowed.
    return YES;
  }
  if (!_fnDown) return NO;
  _fnDown = NO; _fnGeneration++;
  if (_fnHolding) {
    _fnHolding = NO; _fnLastTapAt = 0;
    VoiceEvent event; event.type = "finish"; [self emit:std::move(event)];
    return YES;
  }
  if (_session && !_fnChord) {
    _fnLastTapAt = 0;
    VoiceEvent event; event.type = "finish"; [self emit:std::move(event)];
    return YES;
  }
  const BOOL valid = !_fnChord && time >= _fnPressedAt && time - _fnPressedAt <= 0.5;
  _fnChord = NO;
  if (!valid) { _fnLastTapAt = 0; return NO; }
  if (_fnLastTapAt > 0 && time > _fnLastTapAt && time - _fnLastTapAt <= 0.5) {
    _fnLastTapAt = 0;
    VoiceEvent event; event.type = "toggle"; [self emit:std::move(event)];
  } else _fnLastTapAt = time;
  return YES;
}

- (void)installMonitor {
  // A standalone Node smoke test has no NSApplication and needs no monitor.
  if (!NSApp) return;
  __weak SVVoiceController *weakSelf = self;
  _monitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskFlagsChanged | NSEventMaskKeyDown handler:^NSEvent *(NSEvent *event) {
    SVVoiceController *owner = weakSelf;
    if (!owner) return event;
    BOOL active = NSApp.active && NSApp.keyWindow != nil;
    const NSUInteger modifiers = event.modifierFlags & (NSEventModifierFlagCommand | NSEventModifierFlagControl | NSEventModifierFlagOption | NSEventModifierFlagShift);
    if (event.type == NSEventTypeKeyDown) {
      [owner handleFn:(event.modifierFlags & NSEventModifierFlagFunction) != 0 modifiers:modifiers != 0 keyDown:YES time:event.timestamp active:active];
      return event;
    }
    if (event.keyCode != 0x3F) {
      if (modifiers) [owner handleFn:owner.fnDown modifiers:YES keyDown:NO time:event.timestamp active:active];
      return event;
    }
    const BOOL consumed = [owner handleFn:(event.modifierFlags & NSEventModifierFlagFunction) != 0 modifiers:modifiers != 0 keyDown:NO time:event.timestamp active:active];
    return consumed ? nil : event;
  }];
  _blurObserver = [NSNotificationCenter.defaultCenter addObserverForName:NSApplicationDidResignActiveNotification object:NSApp queue:NSOperationQueue.mainQueue usingBlock:^(__unused NSNotification *notification) {
    [weakSelf resetFn];
  }];
}

- (void)dispose {
  if (_disposed) return;
  [self bindCommand:nil];
  _disposed = YES;
  _enabled = NO;
  [self resetFn];
  if (_session) [self finish:_session];
  if (_monitor) { [NSEvent removeMonitor:_monitor]; _monitor = nil; }
  if (_blurObserver) { [NSNotificationCenter.defaultCenter removeObserver:_blurObserver]; _blurObserver = nil; }
  if (_callback) {
    napi_release_threadsafe_function(_callback, napi_tsfn_abort);
    _callback = nullptr;
  }
}
@end

struct AddonState { __strong SVVoiceController *controller = nil; };

static napi_value Undefined(napi_env env) {
  napi_value value; napi_get_undefined(env, &value); return value;
}

static AddonState *State(napi_env env, bool initialized = true) {
  if (![NSThread isMainThread]) {
    napi_throw_error(env, nullptr, "Research voice must run in the Electron main process."); return nullptr;
  }
  AddonState *state = nullptr;
  napi_get_instance_data(env, reinterpret_cast<void **>(&state));
  if (!state || (initialized && (!state->controller || state->controller.disposed))) {
    napi_throw_error(env, nullptr, "Research voice init(callback) is required."); return nullptr;
  }
  return state;
}

static bool Arguments(napi_env env, napi_callback_info info, size_t count, napi_value *values) {
  size_t actual = count;
  if (napi_get_cb_info(env, info, &actual, values, nullptr, nullptr) != napi_ok || actual != count) {
    napi_throw_type_error(env, nullptr, "Invalid research voice arguments."); return false;
  }
  return true;
}

static NSString *StringArgument(napi_env env, napi_value value, const char *name, size_t maximum) {
  napi_valuetype type; size_t length = 0;
  if (napi_typeof(env, value, &type) != napi_ok || type != napi_string ||
      napi_get_value_string_utf8(env, value, nullptr, 0, &length) != napi_ok || length == 0 || length > maximum) {
    std::string message = std::string(name) + " must be a non-empty string of at most " + std::to_string(maximum) + " bytes.";
    napi_throw_type_error(env, nullptr, message.c_str()); return nil;
  }
  std::string text(length + 1, '\0');
  napi_get_value_string_utf8(env, value, text.data(), text.size(), &length);
  NSString *result = [[NSString alloc] initWithBytes:text.data() length:length encoding:NSUTF8StringEncoding];
  if (!result || [result rangeOfString:@"\0"].location != NSNotFound ||
      ![result stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length) {
    std::string message = std::string(name) + " is invalid.";
    napi_throw_type_error(env, nullptr, message.c_str()); return nil;
  }
  return result;
}

static bool BooleanArgument(napi_env env, napi_value value, bool *result) {
  if (napi_get_value_bool(env, value, result) != napi_ok) {
    napi_throw_type_error(env, nullptr, "Expected a boolean."); return false;
  }
  return true;
}

static napi_value Init(napi_env env, napi_callback_info info) {
  napi_value values[1];
  if (!Arguments(env, info, 1, values)) return nullptr;
  napi_valuetype type;
  napi_typeof(env, values[0], &type);
  if (type != napi_function) { napi_throw_type_error(env, nullptr, "init requires a callback function."); return nullptr; }
  AddonState *state = State(env, false);
  if (!state) return nullptr;
  [state->controller dispose];
  SVVoiceController *controller = [SVVoiceController new];
  napi_value name; napi_create_string_utf8(env, "SherlockResearchVoice", NAPI_AUTO_LENGTH, &name);
  napi_threadsafe_function callback = nullptr;
  if (napi_create_threadsafe_function(env, values[0], nullptr, name, 0, 1, nullptr, nullptr, nullptr, DeliverEvent, &callback) != napi_ok) {
    napi_throw_error(env, nullptr, "Could not initialize research voice events."); return nullptr;
  }
  napi_unref_threadsafe_function(env, callback);
  controller.callback = callback;
  state->controller = controller;
  [controller installMonitor];
  return Undefined(env);
}

static napi_value CommandKey(napi_env env, napi_callback_info info) {
  napi_value values[1], result;
  if (!Arguments(env, info, 1, values)) return nullptr;
  NSString *owner = StringArgument(env, values[0], "commandOwner", 128); if (!owner) return nullptr;
  AddonState *state = State(env); if (!state) return nullptr;
  BOOL ok = [state->controller bindCommand:[owner isEqualToString:@"off"] ? nil : owner];
  napi_get_boolean(env, ok, &result);
  return result;
}

static napi_value SetEnabled(napi_env env, napi_callback_info info) {
  napi_value values[1]; bool enabled;
  if (!Arguments(env, info, 1, values) || !BooleanArgument(env, values[0], &enabled)) return nullptr;
  AddonState *state = State(env); if (!state) return nullptr;
  state->controller.enabled = enabled;
  return Undefined(env);
}

static napi_value Start(napi_env env, napi_callback_info info) {
  napi_value values[2];
  if (!Arguments(env, info, 2, values)) return nullptr;
  NSString *requestID = StringArgument(env, values[0], "requestId", 256); if (!requestID) return nullptr;
  NSString *locale = StringArgument(env, values[1], "locale", 64); if (!locale) return nullptr;
  AddonState *state = State(env); if (!state) return nullptr;
  [state->controller start:requestID locale:locale online:NO];
  return Undefined(env);
}

static napi_value StartOnline(napi_env env, napi_callback_info info) {
  napi_value values[1];
  if (!Arguments(env, info, 1, values)) return nullptr;
  NSString *requestID = StringArgument(env, values[0], "requestId", 256); if (!requestID) return nullptr;
  if (![requestID hasPrefix:@"command-online-"]) {
    napi_throw_type_error(env, nullptr, "Invalid online request.");
    return nullptr;
  }
  AddonState *state = State(env); if (!state) return nullptr;
  [state->controller start:requestID locale:@"zh-CN" online:YES];
  return Undefined(env);
}

static napi_value Stop(napi_env env, napi_callback_info info) {
  napi_value values[1]; if (!Arguments(env, info, 1, values)) return nullptr;
  NSString *requestID = StringArgument(env, values[0], "requestId", 256); if (!requestID) return nullptr;
  AddonState *state = State(env); if (!state) return nullptr;
  [state->controller stop:requestID]; return Undefined(env);
}

static napi_value Cancel(napi_env env, napi_callback_info info) {
  napi_value values[1]; if (!Arguments(env, info, 1, values)) return nullptr;
  NSString *requestID = StringArgument(env, values[0], "requestId", 256); if (!requestID) return nullptr;
  AddonState *state = State(env); if (!state) return nullptr;
  [state->controller cancel:requestID]; return Undefined(env);
}

static napi_value Dispose(napi_env env, napi_callback_info) {
  AddonState *state = State(env, false); if (!state) return nullptr;
  [state->controller dispose]; state->controller = nil;
  return Undefined(env);
}

#if SHERLOCK_VOICE_TESTING
// These hooks exist only in the disposable test binary. They exercise the same
// cancellation, finalization, VAD and Fn state transitions without TCC or audio.
static napi_value TestAuthorize(napi_env env, napi_callback_info info) {
  napi_value values[1]; if (!Arguments(env, info, 1, values)) return nullptr;
  NSString *requestID = StringArgument(env, values[0], "requestId", 256); if (!requestID) return nullptr;
  AddonState *state = State(env); if (!state) return nullptr;
  SVVoiceSession *session = state->controller.session;
  if ([session.requestID isEqualToString:requestID]) [state->controller beginListening:session];
  return Undefined(env);
}

static napi_value TestConflictingCommand(napi_env env, napi_callback_info info) {
  napi_value values[2]; if (!Arguments(env, info, 2, values)) return nullptr;
  NSString *draft = StringArgument(env, values[0], "draft", 512); if (!draft) return nullptr;
  NSString *witness = StringArgument(env, values[1], "witness", 512); if (!witness) return nullptr;
  napi_value result;
  NSString *limit=PendingCanvasLimit(draft);
  napi_get_boolean(env, limit ? !FulfilledCanvasLimit(limit,witness) : ConflictingCommand(draft, witness), &result);
  return result;
}

static napi_value TestResult(napi_env env, napi_callback_info info) {
  napi_value values[4]; if (!Arguments(env, info, 4, values)) return nullptr;
  NSString *requestID = StringArgument(env, values[0], "requestId", 256); if (!requestID) return nullptr;
  size_t length = 0; napi_get_value_string_utf8(env, values[1], nullptr, 0, &length);
  std::string text(length + 1, '\0'); napi_get_value_string_utf8(env, values[1], text.data(), text.size(), &length);
  NSString *transcript = [[NSString alloc] initWithBytes:text.data() length:length encoding:NSUTF8StringEncoding];
  bool final, failed;
  if (!BooleanArgument(env, values[2], &final) || !BooleanArgument(env, values[3], &failed)) return nullptr;
  AddonState *state = State(env); if (!state) return nullptr;
  SVVoiceSession *session = state->controller.session;
  if ([session.requestID isEqualToString:requestID]) [state->controller result:session text:transcript final:final failed:failed];
  return Undefined(env);
}

static napi_value TestSpeechBuffer(napi_env env, napi_callback_info info) {
  napi_value values[3]; if (!Arguments(env, info, 3, values)) return nullptr;
  double rate=0, level=0;
  uint32_t channels=0;
  napi_get_value_double(env,values[0],&rate);
  napi_get_value_double(env,values[1],&level);
  napi_get_value_uint32(env,values[2],&channels);
  if (!(rate>=8000 && rate<=96000) || channels<1 || channels>2) return Undefined(env);
  AVAudioFormat *format=[[AVAudioFormat alloc] initStandardFormatWithSampleRate:rate channels:channels];
  AVAudioPCMBuffer *raw=[[AVAudioPCMBuffer alloc] initWithPCMFormat:format frameCapacity:512];
  raw.frameLength=512;
  for (uint32_t c=0;c<channels;++c)
    std::fill_n(raw.floatChannelData[c],512,static_cast<float>(level));
  CommandSpeech speech;
  AVAudioPCMBuffer *result=speech.buffer(raw,level);
  napi_value output, number;
  napi_create_array_with_length(env,3,&output);
  const float samples[]={raw.floatChannelData[0][0],result.floatChannelData[0][0],result.floatChannelData[0][511]};
  for (uint32_t i=0;i<3;i++) {
    napi_create_double(env,samples[i],&number);
    napi_set_element(env,output,i,number);
  }
  return output;
}

// Hold a real controller read across several deliveries. Reuse and change
// the same input buffer to catch copies that alias a later callback.
static napi_value TestAudioHandoff(napi_env env, napi_callback_info info) {
  napi_value values[2]; if (!Arguments(env, info, 2, values)) return nullptr;
  uint32_t count = 0;
  bool cancel = false;
  if (napi_get_value_uint32(env, values[0], &count) != napi_ok || count > 6 ||
      !BooleanArgument(env, values[1], &cancel)) return Undefined(env);
  SVVoiceSession *session = [SVVoiceSession new];
  session->acceptsAudio = YES;
  session->clip.prepare(16000);
  AVAudioFormat *format = [[AVAudioFormat alloc] initStandardFormatWithSampleRate:16000 channels:1];
  AVAudioPCMBuffer *raw = [[AVAudioPCMBuffer alloc] initWithPCMFormat:format frameCapacity:320];
  raw.frameLength = 320;
  auto send = [&](unsigned index) {
    std::fill_n(raw.floatChannelData[0], 320, static_cast<float>(index) / 16);
    ReceiveVoiceFrame(session, raw, NO);
  };
  send(1);
  os_unfair_lock_lock(&session->audioLock);
  for (unsigned i = 0; i < count; ++i) send(i + 2);
  std::fill_n(raw.floatChannelData[0], 320, 0.f);
  const unsigned queued = session->deferredFrames.load();
  if (cancel) session->acceptsAudio = NO;
  os_unfair_lock_unlock(&session->audioLock);
  DrainVoiceFrames(session);
  send(count + 2);
  napi_value result;
  napi_create_array(env, &result);
  unsigned i = 0;
  auto push = [&](unsigned n) {
    napi_value v;
    napi_create_uint32(env, n, &v);
    napi_set_element(env, result, i++, v);
  };
  push(queued);
  push(session->deferredFrames.load());
  push(session->audioFailed.load() ? 1 : 0);
  push(session->clip.total);
  for (size_t pos = 0; pos < session->clip.total; pos += 320)
    push(static_cast<unsigned>(session->clip.ring[pos] * 16));
  return result;
}

static napi_value TestCommandAudio(napi_env env, napi_callback_info info) {
  napi_value values[2]; if (!Arguments(env, info, 2, values)) return nullptr;
  AddonState *state = State(env); if (!state) return nullptr;
  SVVoiceSession *session = state->controller.session;
  double rate = 0;
  void *bytes = nullptr;
  size_t length = 0;
  napi_get_value_double(env,values[0],&rate);
  if (!session || !(rate>=8000 && rate<=96000) ||
      napi_get_buffer_info(env,values[1],&bytes,&length)!=napi_ok || length%sizeof(float)) return Undefined(env);
  session->clip.prepare(rate);
  session->clip.append(static_cast<float *>(bytes),length/sizeof(float));
  return Undefined(env);
}

static napi_value TestTick(napi_env env, napi_callback_info info) {
  napi_value values[5]; if (!Arguments(env, info, 5, values)) return nullptr;
  NSString *requestID = StringArgument(env, values[0], "requestId", 256); if (!requestID) return nullptr;
  double elapsed = 0, silence = 0, rms = 0; bool heard;
  napi_get_value_double(env, values[1], &elapsed); napi_get_value_double(env, values[2], &silence);
  if (!BooleanArgument(env, values[3], &heard)) return nullptr;
  napi_get_value_double(env, values[4], &rms);
  AddonState *state = State(env); if (!state) return nullptr;
  SVVoiceSession *session = state->controller.session;
  if ([session.requestID isEqualToString:requestID]) {
    const double now = session.startedAt + elapsed;
    session.heardSpeech = heard;
    session.lastSpeechAt = now - silence;
    session->lastSoundTime.store(now - silence);
    // A negative test sample means the hardware callback never arrived.
    if (rms >= 0) session->lastPCM.store(now);
    session->peakRMS.store(std::max(0.0, rms));
    [state->controller tick:session now:now];
    if ([session.state isEqualToString:@"transcribing"] && session.stoppedAt < session.startedAt + elapsed)
      session.stoppedAt = now;
  }
  return Undefined(env);
}

static napi_value TestFn(napi_env env, napi_callback_info info) {
  napi_value values[5]; if (!Arguments(env, info, 5, values)) return nullptr;
  bool down, modifiers, keyDown, active; double time = 0;
  if (!BooleanArgument(env, values[0], &down) || !BooleanArgument(env, values[1], &modifiers) ||
      !BooleanArgument(env, values[2], &keyDown) || !BooleanArgument(env, values[4], &active)) return nullptr;
  napi_get_value_double(env, values[3], &time);
  AddonState *state = State(env); if (!state) return nullptr;
  napi_value consumed;
  napi_get_boolean(env, [state->controller handleFn:down modifiers:modifiers keyDown:keyDown time:time active:active], &consumed);
  return consumed;
}
#endif

#if SHERLOCK_VOICE_PCM_LAB
#include "../siren-random/lab/pcm-frame.hpp"
#endif

static void Cleanup(void *data) {
  AddonState *state = static_cast<AddonState *>(data);
  [state->controller dispose];
  delete state;
}

static napi_value Register(napi_env env, napi_value exports) {
  auto state = std::make_unique<AddonState>();
  if (napi_set_instance_data(env, state.get(), nullptr, nullptr) != napi_ok ||
      napi_add_env_cleanup_hook(env, Cleanup, state.get()) != napi_ok) {
    napi_throw_error(env, nullptr, "Could not register research voice lifecycle."); return nullptr;
  }
  state.release();
  const napi_property_descriptor methods[] = {
    {"init", nullptr, Init, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"commandKey", nullptr, CommandKey, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"setEnabled", nullptr, SetEnabled, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"start", nullptr, Start, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"startOnline", nullptr, StartOnline, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"stop", nullptr, Stop, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"cancel", nullptr, Cancel, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"dispose", nullptr, Dispose, nullptr, nullptr, nullptr, napi_default, nullptr},
#if SHERLOCK_VOICE_PCM_LAB
    {"__fileFrame", nullptr, FileFrame, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"__fileTiming", nullptr, FileTiming, nullptr, nullptr, nullptr, napi_default, nullptr},
#endif
#if SHERLOCK_VOICE_TESTING
    {"__testAuthorize", nullptr, TestAuthorize, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"__testConflict", nullptr, TestConflictingCommand, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"__testResult", nullptr, TestResult, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"__testAudioHandoff", nullptr, TestAudioHandoff, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"__testCommandAudio", nullptr, TestCommandAudio, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"__testTick", nullptr, TestTick, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"__testSpeechBuffer", nullptr, TestSpeechBuffer, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"__testFn", nullptr, TestFn, nullptr, nullptr, nullptr, napi_default, nullptr},
#endif
  };
  napi_define_properties(env, exports, sizeof(methods) / sizeof(methods[0]), methods);
  return exports;
}

NAPI_MODULE(NODE_GYP_MODULE_NAME, Register)
