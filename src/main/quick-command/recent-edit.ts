// A preservation clause can disambiguate an elliptical "only the last
// one". It must refer to earlier actions, never to part of the most
// recent batch. Never remove a free-form "keep ..." clause.
const keep = '(?:之前|前面|先前)的?(?:操作|修改|改动|更改)(?:都|全部)?(?:保留|留着|保持原样|不变)'
const earlier = new RegExp('^' + keep + '|' + keep + '$', 'u')
const politeness = '(?:请你?|麻烦你?|帮我|给我|替我){0,3}'
const unit = '(?:一|1)(?:次|步|笔)'
const when = '(?:(?:最后|最近|刚刚|刚才)的?[那这]?' + unit + '|(?:最近|刚刚|刚才)的?[那这](?:次|步|笔)|上一步|上一次)'
const edit = '(?:修改|更改|改动|编辑)'
const reverse = '(?:撤销|撤回(?:来|去)?|撤掉)(?:一下)?'
// “刚才改的表格内容” names the last content change, not a worksheet
// rename, formatting, or the whole undo stack. Require an unambiguous
// write to a single cell. Keep every qualifier to compare the two reads.
const content = '(?:刚才|刚刚)(?:(?:改|修改|更改)(?:过)?的?表格(?:内容|数据|数值)|[那这][一1]?笔表格(?:修改|改动|更改))'
const revert = '(?:撤销|撤掉)(?:一下)?'
const rest = '(?:其他|其它|其余)(?:的|内容|数据|部分)?'
const contentChange = new RegExp('^' + politeness + '(?:' +
  revert + content + '|(?:把|将)' + content + '(?:帮我|给我)?' + revert +
  ')(?:就行|就好|吧)?(?:谢谢你?|保持' + rest + '不变|' + rest + '(?:都)?(?:保持不变|照旧|不变))?$', 'u')
// Bare 刚改的 is safe only when both readings locate it in this
// sheet and the latest receipt proves one numeric cell. Do not reduce
// its qualifiers to the generic 撤销上一步 command.
const inTable = '(?:这张)?表格?[里中]'
const just = '(?:刚才|刚刚|刚)'
const justChanged = '(?:(?:在)?' + inTable + just + '|' + just + '在' + inTable + ')(?:改|修改|更改)(?:过)?的'
const cellWording = '(?:[那这](?:[一1]?格|[一1]?个(?:数|数字)|[一1]?项数值))?'
const reverseCell = '(?:撤销掉?|撤回[来去]?|撤掉)(?:一下)?'
// Both readings must identify a single recent change inside this sheet.
// The position of the time and location phrases varies in speech. Keep the
// actual words and the action for comparison, dropping only a lead filler.
const sheetPlace = '(?:在)?(?:这张)?表格?[里中上]'
const timeInSheet = '(?:'+just+sheetPlace+'|'+sheetPlace+just+')'
const singleChange = timeInSheet+'(?:改|修改|更改|改动|动|弄)(?:过)?的'+
  '[那这](?:[一1](?:下|处|笔|项)|[一1]?条(?:记录)?)'
const sayUndo = '(?:我想|我想请你|帮我|给我|替我)?(?:'+reverseCell+'|撤销了(?=吧|就行|就好))'
const spokenChange = new RegExp('^'+politeness+'(?:[把将]?'+singleChange+sayUndo+
  '|'+reverseCell+singleChange+')(?:就好|就行|吧)?$','u')
const locatedValue = justChanged + cellWording
const recentValue = new RegExp('^' + politeness + '(?:' + reverseCell + locatedValue +
  '|(?:把|将)?' + locatedValue + '(?:给我|帮我|替我)?' + reverseCell + ')(?:吧|就好|就行)?$', 'u')
// A short or contradictory account of the last change should prompt a
// clarification. It must not go to the open-ended planning fallback.
export function attemptedValueUndo(text:string){
  return /撤/u.test(text) && /刚/u.test(text) &&
    ((/表/u.test(text) && /改|更正|动|弄/u.test(text)) || (/格/u.test(text) && /调|改/u.test(text)))
}
// A specific change to the table, never the whole workbook. The
// singleCell gate compares both full readings and a fresh write receipt.
const tableStep = new RegExp('^(?:我后悔了|[哦嗯诶哎])?' + politeness + '[把将]?(?:' +
  '(?:刚刚|刚才|方才|最后)在(?:这张)?表格?[里中上](?:改|修改|更改)的[那这][一1]下|' +
  '(?:刚刚|刚才|方才)(?:对)?(?:这张)?表格的?[那这][一1]?(?:次|步|笔)(?:改动|修改|更改)|' +
  '(?:这张)?表格[里中上](?:刚才|刚刚|方才)[那这][一1]下)' +
  '(?:还是)?(?:帮我|给我|替我)(?:撤了|撤销掉?|撤回[去来]?|撤掉)(?:一下)?(?:吧|就好|就行)?$', 'u')
// A short "改表" can point to a cell only after a single-cell write.
// Keep the explicit table and time words for comparing both ASR finals.
const oneTableWrite = '(?:刚才|刚刚|方才)(?:的?[这那][一1]?(?:次|步|笔)改表格?|改表格?的?[那这][一1]?(?:次|步|笔|下)|对(?:这张)?表格的(?:修改|改动|更改))'
const revertWrite = '(?:撤销掉?|撤回(?:来|去)?|撤掉)(?:一下)?'
const oneTableStep = new RegExp('^[嗯哦啊诶]?(?:请你?|麻烦你?|帮我|给我|替我|赶紧){0,3}(?:' +
  revertWrite + oneTableWrite + '|[把将]?' + oneTableWrite + '(?:帮我|给我|替我)?' +
  '(?:' + revertWrite + '|撤销?了(?=吧|啊|就好|就行))|(?:赶紧|请你?|帮我|给我|替我)[把将]' + oneTableWrite + '撤销?了' +
  ')(?:吧|啊|哈|呗|就好|就行|麻烦了)?$', 'u')
// "刚才表里的那条修改" is one edit, not a request to remove
// a record. Keep the locative phrase, verb and count for both finals.
const changedInSheet = just+'(?:在)?(?:这张)?表格?[里中上]的?[那这][一1]?(?:条|步|处)(?:修改|改动|编辑|更改)'
const tableEditObject = new RegExp('^(?:先)?'+politeness+'(?:[把将]'+changedInSheet+'(?:帮我|给我|替我)?'+revertWrite+
  '|'+revertWrite+changedInSheet+')(?:吧|啊|哈|呗|就好|就行)?$','u')
// Verb-first "撤销刚才表格里那一处修改" describes one recent
// change, never a whole sheet. Only the locative particle is optional
// between recognizers; retain the verb, count, time and all qualifiers.
const tablePoint = '(?:刚才|刚刚|方才)(?:在|对)?(?:这张)?表格(?:里|中|上|的)?[那这][一1](?:次|处|笔)(?:改动|修改|更改)'
const singleTablePoint = new RegExp('^[嗯哦啊诶]?(?:快点?|赶紧|马上)?'+politeness+'(?:' +
  revertWrite+tablePoint+'|[把将]?'+tablePoint+'(?:给我|帮我|替我)?'+revertWrite+
  ')(?:吧|啊|就好|就行|谢谢你?)?$','u')
// In a sheet the immediately preceding step can also be a filter or
// selection. Only a fresh, single-cell write receipt may satisfy this
// elliptical command. Retain the whole phrase for two-reader agreement.
const lastTableStep = /^(?:请你?|麻烦你?|帮我|给我|替我)?(?:把|将)?在?(?:这张|当前)?表格?[里中上](?:刚才|刚刚)的?[那这][一1]步(?:修改|编辑|改动)?(?:请你?|麻烦你?|帮忙|帮我|给我)?(?:撤一下|撤回去?|撤掉|撤销掉?)(?:就好|就行|吧|啊)?$/u
// “表上刚改那一下” omits 的. “我刚调的那格” names a cell
// explicitly. Neither phrase can authorize a generic undo or a batch.
const spokenSingle = new RegExp('^(?:' + sheetPlace + just +
  '(?:改|修改|改动)[那这][一1](?:下|处|笔)|我'+just+'(?:调|改|调整|修改)的那[一1]?格)' +
  '(?:帮我|给我|替我|麻烦你?|请你?)(?:'+reverseCell+'|撤了(?=吧|就好|就行))(?:吧|就好|就行)?$', 'u')
// Normalize only syntax around an explicitly recent, singular action.
// Retain all words for agreement. Execution still needs the relevant
// live receipt (one numeric write or one property of one card).
function scopedRollback(surface:string,extra:string) {
  const noun='(?:[那这][一1]?(?:处|下|步|次|笔))'
  const change='(?:修改|编辑|改动|更改|调整)'
  const place='(?:在)?'+surface+'[里中上]?'
  // A single record (条) alone is not a change. Require a noun
  // such as 修改 to keep record deletion outside this grammar.
  const subject='(?:'+
    '(?:'+just+place+'|'+place+just+')(?:改|修改|改动|动)(?:过)?的'+noun+
    '|'+just+'对'+surface+'(?:做)?的(?:最后)?(?:'+noun+'(?:'+change+')?|[那这][一1]?条'+change+')'+
    '|'+just+place+'的?(?:'+noun+'|[那这][一1]?条)'+change+
    '|'+extra+')'
  const request='(?:你?(?:帮我|给我|替我)|麻烦你?|请你?|帮忙)'
  const now='(?:马上|快点?|赶快|赶紧|立刻)'
  const intro='^(?:哎[呀哟]?|哦|嗯|啊|诶)?(?:你(?=[把将]))?(?:'+request+'|'+now+'){0,3}'
  const verb='(?:撤销掉?|撤掉|撤回去?)(?:一下)?'
  const end='(?:吧|呗|啊|就好|就行)?(?:快点|我看看原先的)?$'
  return new RegExp(intro+'(?:'+verb+subject+'|[把将]?'+subject+'(?:'+request+'|'+now+'){0,2}'+
    '(?:'+verb+'|撤销?了(?=吧|就行|就好)))'+end,'u')
}
const rollbackCell=scopedRollback('(?:这张?)?表格?',
  just+'(?:填|改|动)表格?的?[那这][一1]?(?:下|次|步)|'+
  just+'(?:动|改|修改)(?:过)?的(?:这张)?表格?[那这][一1](?:下|处|步)|'+
  '(?:这张?)?表格(?:里)?最后的?[那这][一1]步|'+just+'表格?[里中上][那这][一1]步')
const rollbackCard=scopedRollback('(?:当前)?(?:画布|看板|卡片|组件)','(?:刚才|刚刚)的(?:编辑|修改|调整)')
const restorePrior=/^[把将](?:刚才|刚刚)的?(?:编辑|修改|调整)撤销?了直接恢复原状$/u

// A negative appraisal is part of the object only when the speaker
// names one very recent edit and then explicitly asks to undo it.
// Retain the entire wording for agreement. Never strip negation from
// a free-form utterance or let a bare “撤了” imply a command.
const recentlyEdited = just+'(?:改|调整|修改)(?:过)?的[那这][一1](?:下|步|笔|处)'
const oneLocation = '(?:'+just+sheetPlace+'|'+sheetPlace+just+')' +
  '(?:动|改|修改|调整)(?:过)?的[那这][一1]?格'
const editFeedback = '(?:改得?不太?合适|改完不太?好看|改错了)'
const oneUndo = '(?:'+reverseCell+'|撤销[一1]步)'
const addressedUndo = '(?:帮我|给我|替我|请你?|麻烦你?){1,2}(?:给?'+oneUndo+'|给撤了|撤了(?=吧|就行|就好))'
const directiveEnd = '(?:'+addressedUndo+'|'+oneUndo+'|撤销?了(?=吧|就好|就行))'
const undoLead = '^(?:哎[呀哟]?|哦|嗯|啊|诶)?'
const undoTail = '(?:吧|嘛|啊|呗|就好|就行)?$'
const revisedCell = new RegExp(undoLead+'(?:'+
  '(?:还是)?'+politeness+oneUndo+recentlyEdited+
  '|[把将]?(?:'+oneLocation+'|'+oneTableWrite+')(?:不对|'+editFeedback+')'+directiveEnd+
  '|[把将]?'+oneTableWrite+addressedUndo+
  ')'+undoTail,'u')
const thisChange = '(?:这[一1](?:下|步|次)|'+just+'[那这][一1]?(?:下|步|次))'
const revisedCard = new RegExp(undoLead+'(?:'+
  thisChange+editFeedback+directiveEnd+
  '|不对'+thisChange+addressedUndo+
  ')'+undoTail,'u')

// The classifier 个 sounds like 格. It cannot establish a cell on
// its own. Match the whole singular command, keep time, pronoun, verb
// and qualifiers, and require an explicit cell from at least one ASR.
// A single inferred question mark is possible on a final 吧 or 呗.
const recentPoint = '(?:我?'+just+'|'+sheetPlace+'我?(?:'+just+'|最后))'+
  '(?:动|改|改动|调|调整|修改)(?:过)?的[那这](?:一[格个]|格)'
const askUndo = '(?:替我|给我|帮我|请你?|麻烦你?)'
const reversePoint = '(?:'+reverseCell+'|退回[来去])'
const pointOrder = new RegExp(undoLead+'(?:'+
  '[把将]?'+recentPoint+askUndo+reversePoint+'|'+askUndo+reversePoint+recentPoint+
  ')(?:吧|呗|快点|就好|就行)?$','u')
function pointReading(text:string) {
  if (text.length>50 || !/撤|退回/u.test(text)) return
  const words=text.replace(/[ ，,]/gu,'').replace('1','一')
  const question=/[?？]$/u.test(words)
  if(question&&!/[吧呗][?？]$/u.test(words))return
  const statement=words.replace(/[?？。.!！]$/u,'')
  if(!pointOrder.test(statement))return
  return {question, explicit:/[这那]一?格/u.test(statement), words:statement.replace(/([那这]一)个/u,'$1格')}
}
export function pairedPointUndo(text:string,local?:string){
  if (!local) return false
  const a=pointReading(text), b=a&&pointReading(local)
  return !!(a && b && (a.explicit||b.explicit) && !(a.question&&b.question) && a.words===b.words)
}

export function spokenCellRollback(raw:string){
  if(raw.length>52||!raw.includes('撤')||/[\r\n?？]/u.test(raw))return
  const words=raw.replace(/[ ，,]/gu,'').replace(/[。.!！]$/u,'')
  if(revisedCell.test(words) || rollbackCell.test(words))return words.replace('1','一')
}

export function sheetContentUndo(raw:string) {
  if (raw.length > 52 || !/[表格]/u.test(raw) || !raw.includes('撤') || /[\r\n?？]/u.test(raw)) return
  const text = raw.replace(/[ ，,]/gu,'').replace(/[。.!！]$/u,'')
  // A short “刚对表格的修改” may elide only the singular
  // demonstrative. No entity or action can be elided, and the caller
  // still requires two matching requests and one verified value change.
  const recent = /^((?:请你?|麻烦你?|帮我|给我|替我){1,3})去?((?:撤销|撤回|撤掉)(?:一下)?刚(?:才|刚)?对(?:这张)?表格的)(?:[那这]一?处)?(修改|更改|改动)(吧|啊|就好|就行)?$/u.exec(text)
  if(recent)return recent[1]!+recent[2]!+recent[3]!+(recent[4]??'')
  if(singleTablePoint.test(text))return text.replace('1','一').replace(/表格[里中上的](?=[那这]一)/u,'表格')
  if (tableStep.test(text) || oneTableStep.test(text) || lastTableStep.test(text) || tableEditObject.test(text))return text.replace('1','一')
  const spoken=text.replace(/^[哦嗯啊诶哎]/u,'')
  if(spokenSingle.test(spoken))return spoken.replace('1','一')
  if(spokenChange.test(spoken))return spoken.replace('1','一').replace(/([这那])一[下项]/u,'$1一下')
  if (contentChange.test(text)||recentValue.test(text)) return text
}

// A field used in place of a card name constrains both the property
// and the age of the receipt. Reject a competing card name at commit.
const property = /^(?:请你?|麻烦你?|帮我|给我|把|将|只){0,4}(?:刚才|刚刚|刚)(?:改|修改|调|调整|设置)(?:过)?(?:卡片的?)?(高度|宽度|标题|名称)的(?:最后|那|这)[一1]步(?:请你?|替我|帮我|给我)?(?:撤销|撤回|撤掉|撤了)(?:一下)?(?:吧|就行|就好)?$/u
export function latestBoardField(text:string) {
  if (text.length<=48 && text.includes('撤'))
    return property.exec(text.replace(/[ ，,]/gu,'').replace(/[。！!]$/u,''))?.[1]
}
const inSheet = '在?(?:这[个张]?)?表格(?:里|中|上)'
const request = (sheet: boolean) => {
  const place = sheet ? inSheet : ''
  const target = when + '的?' + (sheet ? edit : '(?:' + edit + '|操作)?')
  return new RegExp('^' + politeness + '(?:就|只|仅|就只)?(?:' +
    (sheet ? place + '(?:只|就)?' : '') + reverse + target + '|' +
    (sheet ? '(?:' + place + '(?:把|将)?|(?:把|将)' + place + ')' : '(?:把|将)?') +
    target + '(?:帮我|给我)?' + reverse + ')(?:就行|就好)?[吧哈啊呗]?$', 'u')
}
const scoped = request(true)
const single = request(false)

// “最后改的那一处” cannot authorize undoing several cards or
// properties at once. Retain that distinction until the receipt is read.
const boardPlace = '在?(?:看板|画布|画板)[上里中]'
const now = '(?:刚才|刚刚)'
const point = '(?:(?:' + boardPlace + now + '|' + now + '(?:' + boardPlace + ')?)' +
  '(?:最后(?:改|修改|调整|改动)(?:过)?的[那这](?:一|1)?处|(?:改|修改|调整|改动)(?:过)?的最后[一1]处))'
const boardStep = '(?:刚才|刚刚)的?(?:看板|画布|画板)(?:操作|修改|改动|调整)'
const earlierPart = '(?:之前|前面|先前)的(?:东西|修改|操作|改动)'
const earlierWork = '(?:之前|前面|先前)(?:改|做|调整)的你?(?:别|不要)动'
const untouched = '(?:(?:别|不要)(?:改|动)' + earlierPart + '|(?:' + earlierPart +
  '|(?:其[他它]|其余|别的)(?:地方|内容|部分)?)(?:都|全部)?(?:不动|不要动|别动|不变|照旧|保持原样|保持不变|保留))'
const preserved = '(?:' + untouched + '|' + earlierWork + ')'
const exceptRest = new RegExp('^' + preserved + '|' + preserved + '$', 'u')
const soleTarget = '(?:' + point + '|' + boardStep + '|' + now + '[那这][一1]下|' + when + '(?:的?(?:编辑|操作|修改|改动))?)'
const reverseOne = '(?:撤销掉?|撤回(?:来)?|撤掉|撤了)(?:一下)?'
const justOne = new RegExp('^(?:[嗯诶哎嘿哦])?(?:请你?|帮我|给我|麻烦你?|替我|赶紧|快点?|马上|只|就){0,4}' +
  '(?:' + reverseOne + soleTarget + '|(?:把|将)?' + soleTarget + '(?:帮我|给我?)?' + reverseOne +
  '|[把将]' + point + '撤销了)(?:就好|就行)?[吧哈啊呗]?$', 'u')

// "Keep the earlier ones" can be used with a named recent edit. A bare
// "that one" needs both an immediate qualifier and a direct reconsideration.
// Preserve every word for agreement; the caller still verifies one card,
// one field, the selection and the live, short-lived application receipt.
const moments = '(?:刚才|刚刚|方才)'
const oneAction = moments + '的?[那这][一1]?(?:次|步|下|笔)的?(?:调整|修改|改动|编辑|更改)'
const undoAction = '(?:撤掉|撤了|撤销掉?|撤回来?|退回去)(?:一下)?'
const keepRest = '(?:(?:别|不要)(?:改|动)(?:别的|其[他它](?:的|地方)?)|(?:之前|前面|先前|其他|其它|别)的(?:都|全部)?(?:留着|保留|保持原样|不变))'
const listener = '(?:请你?|帮我|替我|给我|麻烦你?)'
const singleAction = new RegExp('^[嗯诶哎嘿哦]?(?:还是)?' + listener + '?(?:' +
  undoAction + oneAction + '|[把将]?' + oneAction + '(?:还是)?' + listener + '?' + undoAction +
  ')(?:就行|就好)?[吧哈呗]?' + keepRest + '?$', 'u')
const reconsider = new RegExp('^[嗯诶哎嘿哦]?还是' + listener + '?(?:撤掉|撤了|撤销掉?)' +
  moments + '[那这][一1]下(?:吧|就好|就行)$', 'u')
// “刚才这个编辑” and “刚才那一步” both refer to one recent
// change. They use the one-card, one-field, same-focus receipt.
const lastCardEdit = moments + '(?:的?[那这](?:[一1]步|个(?:修改|改动|编辑))|改卡片的?[这那][一1]?(?:步|次|下))'
const backOne = '(?:撤销掉?|撤掉|撤回[去来]?)(?:一下)?'
const deicticCardEdit = new RegExp('^[嗯诶哎嘿哦]?' + politeness + '(?:' +
  backOne + lastCardEdit + '|[把将]?' + lastCardEdit + listener + '?(?:' + backOne + '|撤了(?=吧|啊|就好|就行))' +
  ')(?:吧|啊|就行|就好)?$', 'u')
// A trailing “我再看看” leaves verification to the speaker. Do not
// extend this to requests to perform a second action or a named edit.
const returnStep = new RegExp('^(?:[嗯诶哎嘿哦啊](?:对[了啦]?)?)?' + politeness +
  '[把将]我?(?:刚才|刚刚|刚)(?:改|调整|修改)(?:过)?的[这那][一1]?步' +
  '(?:'+listener+'|给)?(?:撤回[去来]?|撤销掉?|撤掉|撤了(?=吧|就好|就行)|退回[来去])(?:一下)?(?:吧|就好|就行)?(?:我再看看)?$', 'u')
// Reconsidering the last edit still needs a singular reference and an
// explicit undo. Never strip a negative or an open-ended request such as
// “刚才那个好”. These forms share the one-field receipt guard.
const spokenUndo = '(?:撤销掉?|撤回[来去]?|撤掉|撤一下)'
const politeUndo = '(?:请你?|麻烦你?|给我|帮忙|帮我|替我|先){0,2}' + spokenUndo
const oneChange = new RegExp('^[嗯哦哎诶嘿]?(?:' +
  '(?:不太?好看|不合适|还是原来好)[把将]?' + moments + '[那这][一1]?步' + politeUndo +
  '|还是(?:原来|刚才|刚刚)(?:那个|的)好[把将][这那][一1]?次' + edit + politeUndo +
  '|(?:你|请你?|麻烦你?)?[把将](?:上一[次步]|刚才[那这][一1]?次)的?' + edit + politeUndo +
  '|[把将]?' + moments + '我(?:请|让|叫)你(?:做|改)的' + edit + politeUndo +
  ')(?:就行|就好)?[啊吧呗]?$', 'u')
// A repair phrased as “刚才改的那一下” still identifies only one
// recent field. Never accept an unqualified feasibility question.
const justEdited = moments + '(?:修改|调整|改)(?:过)?的?[这那][一1]?(?:下|步)'
const revertRequest = new RegExp('^[把将]?' + justEdited +
  '(?:(?:'+listener+'|帮忙)(?:' + spokenUndo + '|撤了)|' + spokenUndo + ')(?:就行|吧|呗)?(?:我?还(?:想|是想)(?:用|要)原来的)?$', 'u')
const rejectedEdit = new RegExp('^(?:不行不行|不合适|还是原来好)' + justEdited +
  '能不能' + spokenUndo + '[啊呢]?[？?]?$', 'u')
// The object is a just-completed change, never a named widget or a
// message. Keep the pronoun, recency, object and verb in the proof. An
// elided “那步” still needs an explicit request addressed to the listener.
const cardEditLead = '^' + politeness + '(?:就|只)?[把将][我你]?' + moments + '对(?:卡片|组件)做'
const cardEditScope = '(?:[这那][一1]?(?:次|处))?'
const recentCardAction = new RegExp(cardEditLead + '的' + cardEditScope + '(?:修改|调整|改动|更改)' +
  listener + '?(?:撤回[去来]?|撤销掉?|撤掉)(?:一下)?[吧呀啊]?$','u')
const recentStep = new RegExp('^[嗯啊哦诶哎]?[把将]?' + moments + '[这那]步' + listener +
  '(?:' + backOne + '|退回[去来])[啊吧呗]?$','u')

// A single relative step can be expressed as a completed edit of
// a card. Preserve the entire target (including the verb) for the final
// agreement, and route it to the one-property receipt, never a batch.
const relativeLead = '^' + politeness + '先?[把将]' + moments + '(?:修改|改|调整|编辑)'
const relativeCard = relativeLead + '(?:卡片|组件)的[这那][一1]'
const relativeStep = new RegExp(relativeCard + '(?:步|次|下)' + listener + '?' + backOne + '[吧啊呗]?$', 'u')
const relativePrefix = new RegExp(relativeCard + '(?:步|次|下|项)?撤(?:[销回掉](?:来|去|一)?)?$','u')
const restoredStep = new RegExp('^' + politeness + '[把将]' + oneAction + backOne +
  '(?:恢复|还原)到?(?:先前|原先|之前|原来)的(?:样子|状态)$','u')
const relativeObject = new RegExp('(' + relativeCard + ')([步次下项]?)撤([销回掉])$','u')
const shortCard = new RegExp(relativeLead + '卡的$','u')

// In a growing partial the recognizer may finish 卡片 after 的, then
// insert a classifier before 撤. No free deletion, negation, different
// number or change of object is an alignment. Final readings stay literal.
function relativeExtension(before:string,after:string) {
  if(shortCard.test(before))return after.startsWith(before.slice(0,-1)+'片的')
  const a=relativeObject.exec(before),b=relativeObject.exec(after)
  if(!a||!b||a[1]!==b[1])return false
  if(a[2]===b[2])return a[3]==='销'&&b[3]==='回'
  return (!a[2]||a[2]==='项')&&!!b[2]&&a[3]===b[3]
}

// Buffer a possible undo ending on device. A false start such as
// “撤回一…” cannot start a stream or supply the missing word.
const editTail = new RegExp(cardEditLead + '[的得]' + cardEditScope +
  '(修改|调整|改动|更改)(?:\\1)?撤(?:[回销掉](?:撤|一)?)?$','u')
export function pendingCardUndo(text: string) {
  return text.length <= 54 && text.includes('撤') && (editTail.test(text) || relativePrefix.test(text))
}

export function completeCardUndo(text: string) {
  if (text.length > 54) return false
  const words=text.replace(/[。.!！]$/u,'')
  return recentCardAction.test(words)||relativeStep.test(words)
}

// Keep the full original subject and scope. Allow only 做得 → 做的
// and a repeated noun or verb fragment during word alignment.
const editPrefix = new RegExp(cardEditLead + '(?=[得的])','u')
export function continuesCardUndo(before: string, after: string) {
  if (!before || before.length > 54 || after.length > 54) return false
  if (!before.includes('做')) return relativeExtension(before,after)
  const lead = editPrefix.exec(before)?.[0]
  if (!lead || !after.startsWith(lead + '的')) return false
  const previous = before.slice(lead.length + 1)
    .replace(/^(修改|调整|改动|更改)\1(?=撤)/u,'$1')
    .replace(/^(修改|调整|改动|更改)(撤[销回掉])撤$/u,'$1$2')
  const next = after.slice(lead.length + 1)
  return next.startsWith(previous) && /^(?:修改|调整|改动|更改)(?:撤(?:[销回掉](?:撤|一下?)?)?)?$/u.test(next)
}

// A closing 下 or directional 来/去 may arrive after the pause. The final preview and
// both final readings must still match the peer before a single undo.
export function endsCardUndo(part: string, peer: string) {
  if(!completeCardUndo(peer))return false
  const words=peer.replace(/[。.!！]$/u,'')
  if(relativeStep.test(words))return part.endsWith('撤回')&&(words===part+'来'||words===part+'去')
  return /撤[销回掉]一$/u.test(part)&&words===part+'下'
}

export function singleBoardUndo(raw: string) {
  if (raw.length > 54 || /[\r\n]/u.test(raw) || !/撤|退回[去来]/u.test(raw)) return
  const text=raw.replace(/[ ，,]/gu,'').replace(/[。！!.]$/u,'')
  if (rejectedEdit.test(text) || revertRequest.test(text)) return text.replace(/[？?]$/u,'').replace('1','一')
  if (/[？?]/u.test(raw)) return
  // Both the earlier state and a literal single undo must be present.
  // Do not infer undo from “取消”, silence or a change of mind alone.
  if (/^(?:我(?:现在)?(?:想要?|要))?(?:回到|恢复到)(?:刚才)?(?:改|修改|编辑)(?:动)?之?前(?:的样子|那样|原样)(?:请你?|帮我|给我)?撤销(?:掉)?上(?:一|1)步(?:修改|操作)?[吧啊呗]?$/u.test(text))return text.replace('1','一')
  if (revisedCard.test(text) || rollbackCard.test(text) || restorePrior.test(text)) return text.replace('1','一')
  if (recentCardAction.test(text) || recentStep.test(text) || relativeStep.test(text) || restoredStep.test(text)) return text.replace('1','一')
  if (oneChange.test(text) || singleAction.test(text) || reconsider.test(text) || deicticCardEdit.test(text) || returnStep.test(text)) return text.replace('1','一')
}

export function protectedBoardUndo(text: string) {
  if (singleBoardUndo(text)) return 'point'
  if (text.length > 55 || /[\r\n?？]/u.test(text) || !text.includes('撤')) return
  const words = text.replace(/[ ，,]/gu, '').replace(/[。！!.]$/u, '')
  const action = words.replace(exceptRest,'')
  if (words === action || !justOne.test(action)) return
  return action.includes('处') ? 'point' : 'step'
}

// “前面改的那一处” is more specific than “earlier changes”. Require
// evidence for two different saved cells. Do not treat the reference
// as a generic undo of a batch or as a board operation.
const previousCell = '(?:前面|之前|先前)(?:改|修改|调整)(?:过|好)?的[那这](?:一|1)?(?:处|格|个单元格)(?:保留|留着|保持原样|不变)'
// “上一笔照旧” needs the same two independent write receipts. Do not
// infer two writes from a bare step, a plural or an earlier field name.
const previousWrite = '(?:(?:上|前)[一1]笔|(?:前头|前面|之前)的?那[一1]?笔)(?:保留|留着|保持原样|照旧|不变)'
const preserveCell = new RegExp('^(?:' + previousCell + '|' + previousWrite + ')|(?:' + previousCell + '|' + previousWrite + ')$', 'u')
const stepBack = new RegExp('^' + politeness + '(?:把|将)?' + now + '[那这][一1]步退回来(?:就好|就行|吧)?$', 'u')
export function latestDistinctCell(text: string) {
  if (text.length > 54 || /[\r\n?？]/u.test(text) || !/撤|退回来/u.test(text)) return false
  const words = text.replace(/[ ，,]/gu,'').replace(/[。！!.]$/u,'')
  const action = words.replace(preserveCell, '')
  return action !== words && (single.test(action) || scoped.test(action) || contentChange.test(action) || stepBack.test(action))
}
export function latestEditOnly(text: string, context: 'board' | 'sheet') {
  if (text.length > 54 || /[\r\n]/u.test(text) || !text.includes('撤')) return false
  const words = text.replace(/[ ，,]/gu, '').replace(/[。！!.]$/u, '')
  const action = words.replace(earlier, '')
  if (context === 'sheet' && scoped.test(action)) return true
  return action !== words && single.test(action)
}
