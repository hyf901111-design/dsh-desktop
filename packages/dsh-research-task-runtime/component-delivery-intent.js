// Shared by the renderer's provisional progress and the runtime's execution
// policy. Keep dependencies inside so the packaged renderer can inline it.
export function classifyResearchCreationRequest(raw, scope = 'creation') {
  if (typeof raw !== 'string') return scope === 'creation' ? null : false
  const componentObject=/工作台|研究台|分析台|速查台|监测台|观察台|监控台|监控面板|行情面板|数据面板|研究面板|运营面板|分析面板|画布|看板|仪表盘|组件|卡片|表格|图表|蜡烛图|K\s*线|热力图|甘特图|研报列表|新闻列表|柱状图|折线图|散点图|明细表|数据表|可视化图|思维导图|组织架构图|关系图|流程图|\b(?:workbench|dashboard|canvas|component|card|table|chart)\b/iu
  const boardObject=/^(?:工作台|研究台|分析台|速查台|监测台|观察台|监控台|监控面板|行情面板|数据面板|研究面板|运营面板|分析面板|画布|看板|仪表盘|workbench|dashboard|canvas)$/iu
  const conversationScope=/(?:在|于)(?:(?:当前|本次|这段)(?:的)?)?(?:对话|会话|聊天)(?:中|里|内)?/u
  const documentObject=/\b(?:PPTX?|PowerPoint|DOCX?|Word|XLSX?|Excel|PDF)\b|演示文稿|幻灯片|报告文件|文档文件|电子表格文件/iu
  const fileObject=/\bCSV\b|\.[a-z][a-z\d]{1,7}\b|文件|附件|压缩包|\b(?:file|attachment|archive)\b/iu
  function normalizeComponentClause(text){
    const clause=text.replace(/📎\s*文件：`(?:\\`|[^`])+`/gu,'').trim().replace(/^(?:(?:另外|另行|同时|然后|但是|但|并且|并)\s*)+/u,'')
    const action=clause.replace(/^(?:(?:请|麻烦|帮我|现在|先|本轮|这次|直接)\s*)*(?:在|于)(?:(?:当前|本次|这段)(?:的)?)?(?:对话|会话|聊天)(?:中|里|内)?\s*/u,'')
    // Only the chat itself may be the insertion destination. Existing table rows,
    // document edits and quoted instructions keep their original intent.
    const chatAction=action===clause?action:action.replace(/^(?:插入|放入|放)(?=\s*(?:[一两二三四五六七八九十\d]+\s*[张个份]\s*)?(?:(?:新的?|原生|可交互|可编辑)\s*)*(?:表格|图表|卡片|组件|柱状图|折线图)(?:组件|卡片)?\s*(?:$|[，,。；;！？!?：:]|用来|用于|展示|并|然后|以便|标题))/u,'添加')
    return chatAction
      // In the research composer an imperative may ask for a board
      // without using 创建. Require the authored opening and the whole
      // object. A first-person plan, quote, caption or existing board
      // remains outside this shorthand.
      .replace(/^(?:(?:请你?|麻烦你?|帮我|帮忙|替我|为我|先|直接|现在)\s*)*(?:准备|新开|整)\s*一?[个张页块套]\s*([\p{L}\p{N}+ .-]{0,42}?(?:工作台|研究台|分析台|观察台|监测台|看板|仪表盘|监控面板))(?:吧)?\s*$/u,
        (all,noun)=>scope!=='research'||!raw.trimStart().startsWith(all.trimStart())||
          /当前|现有|已有|这个|上次|之前|原来|原有|演示|幻灯|汇报|文档|报告|PPTX?|DOCX?|截图|图示|教程|说明|建议|设计|草稿|原型|修改|删除|编辑|修复|调整|如何|怎么|不要|暂不|不必|禁止/iu.test(noun)||
          /^(?:[^，,。；;\n]*[?？])|(?:先别|先不|请勿|不必|不要|不需(?:要)?|不用|暂不|无需|禁止|取消)\s*(?:再|实际|直接|马上|真的?)?(?:创建|生成|搭建|新建|做|建|准备)|只(?:要|需|给|用|说|解释|介绍|提供|回答)(?:文字|建议|思路|步骤|方案|怎么|如何)|先不做/u.test(raw)
          ? all : '建一个'+noun)
      // A direct request can omit 我. Limit this shorthand to a new
      // dashboard as the result, not an explanation, screenshot or edit.
      .replace(/^(?:想要|希望有|想有)\s*(?:一[页张个块套]|个|张)\s*([\p{L}\p{N}+ .-]{0,42}?(?:工作台|研究台|分析台|观察台|监测台|看板|仪表盘|监控面板))(?=\s*$|用于|用来|展示|方便|跟踪|追踪|吧|：|:)/u,
        (all,noun)=>scope!=='research'||/当前|现有|已有|这个|原来|以前|之前|上次|刚才|演示|幻灯|报告|文档|PPTX?|DOCX?|截图|教程|说明|步骤|链接|地址|参考|介绍|示例|建议|如何|怎么|为何|不要|不想|不必|禁止|暂不|说过|修改|调整|修复|删除|导出/iu.test(noun)
          ? all : '建一个'+noun)
      // A board may be measured in pages. Retain the original qualifier
      // for the read-only checks and never infer a board from a slide about it.
      .replace(/^((?:(?:请|麻烦你?|帮我|给我|为我|替我|我想|我需要|顺便|先|再|只|仅|现在|直接)\s*)*(?:(?:用|根据|使用|基于|依据|按照|按|照)[^，,。；;！？!?：:\n“”「」]{1,48}?)?(?:做|搭|建|来|弄|搞))\s*一页([\p{L}\p{N}+ .-]{0,42}?(?:工作台|研究台|分析台|监测台|看板|仪表盘|监控面板))(?=\s*$|用于|用来|展示|方便|跟踪|追踪|吧|：|:)/u,
        (all,head,noun)=>/演示|幻灯|文稿|汇报|报告|文档|PPTX?|DOCX?|截图|教程|说明|手册|链接|地址|示例|建议|步骤|现有|已有|如何|怎么|不要|禁止|暂不|说过/iu.test(noun+head)
          ? all : head+'一个'+noun)
      // 一块 is a natural counter for a board. Normalize only direct requests
      // for that surface, never “一块数据”, a quote or a screenshot of a board.
      .replace(/^((?:(?:请|麻烦|帮我|给我|我想|替我|顺便|先|再|别|不要|不用|无需|不必|暂不)\s*)*(?:做|搭|建|弄|搞|来))\s*一?块(?=[^，,。；;！？!?\t\n“”「」]{0,48}?(?:看板|仪表盘|监控面板)(?:\s*$|用于|用来|展示|方便|跟踪|追踪|吧|：|:))/u,'$1一个')
      // A source qualifier may precede bare 建. Normalize only direct requests
      // naming the board as the result, keeping leading negation and the raw input.
      .replace(/^((?:(?:请|麻烦|帮我|给我|为我|替我|先|再|不要|不用|无需|别|暂不|禁止)\s*)*)(?:仅|只)?(?:使用|利用|根据|基于|依据|参照|按照|按|用)[^，,。；;！？!?：:\t\r\n“”「」]{0,48}?(?:资料|材料|数据|原型|记录|台账|清单|报告|附件|文件|底稿|明细|表格|表)[ ]*(?:来)?建(?=(?:一[张个套])?[\p{L}\p{N} -]{0,24}?(?:工作台|看板|仪表盘)(?:[，,。；;！？!?：:]|$))/u,'$1创建')
      // A spoken “弄个看板” requests the same delivery as “做个看板”.
      // Match the action at the start of the clause and retain its negation.
      .replace(/^((?:(?:请|麻烦|帮我|给我|为我|替我|先|再|顺便|现在|不要|不用|无需|别|暂不)\s*)*)(?:弄|搞|来)(?=一?[个张套份])(?!.{0,100}(?:看板|工作台|组件|图表|表格|卡片)(?:的)?(?:截图|链接|地址|生成方法|创建步骤|使用说明))/u,'$1做')
      // Chinese imperatives need no classifier/quantity after 做. Normalize
      // only the parser's view so the same negation, quotation and history
      // checks also cover “给团队做发布工作台”; retain the authored request.
      // 做出来 may describe an existing result before its noun; adding 一个
      // would turn that descriptive phrase into a false creation predicate.
      .replace(/做(?!出来|[一二两三四五六七八九十百零\d个套张份组版完好了过的得不])(?=[^，,。；;！？!?\n]{0,64}(?:工作台|研究台|分析台|速查台|监测台|观察台|监控台|看板|仪表盘|组件|表格|图表|思维导图|组织架构图|流程图))/gu,'做一个')
      .replace(/搭(?=\s*(?:工作台|看板|仪表盘)(?:\s|$))/gu,'搭建')
  }
  function deliveryClauses(text){return text.split(/[，,。；;！？!?\n]+|(?=另外|另行|同时|然后|但是|但|并且|并(?:创建|新建|新增|生成|建立|搭建|搭(?:一个|一套|一张|个|套|张)|制作|构建|添加|建(?:一个|一套|一张|个|套|张)))/u)}
  function authoredDeliveryText(text){
    // Quoted commands describe material to read; they do not authorize another
    // deliverable. Keep quoted titles and filenames that are not instructions.
    return text.replace(/```[\s\S]*?```/g,'').replace(/^>.*$/gm,'')
      .replace(/“[^”]*”|「[^」]*」|『[^』]*』|‘[^’]*’|"[^"\n]*"|'[^'\n]*'/gu,quote=>/^(?:(?:请|麻烦|帮我|给我|替我|为我|先|再|继续|如何|怎么|怎样|必须|需要)\s*)*(?:制作|创建|新建|新增|生成|建立|搭建|搭(?:一个|一套|一张|个|套|张)|构建|修复|修改|编辑|调整|优化|完成|导出|保存|交付|做(?:[一二两三四五六七八九十百零\d]+\s*[个套张份组版]|[个套张份组版])|\b(?:create|build|generate)\b)/iu.test(normalizeComponentClause(quote.slice(1,-1)))?'':quote)
  }
  function deliveryObjectText(tail){
    const phrase=tail.trim().replace(/^(?:成|为)?(?:至少|约)?(?:[一二三四五六七八九十\d]+\s*(?:个|张|套|份)?|an?\s+)\s*/iu,'')
    return /^(?:展示|显示|使用|利用|根据|基于|以|包含|带有|附有|含|比较|呈现|反映|分析|用于|用来).{0,160}的(.+)$/u.exec(phrase)?.[1]??phrase
  }
  function creationDenied(clause){
    clause=normalizeComponentClause(clause)
    if(/(?:不要|不用|无需|不需要|别|禁止|先不)(?:用|根据|基于).{1,80}搭建\s*(?:工作台|看板|仪表盘)/u.test(clause))return true
    if(/(?:暂不|先不|不要|不用|无需|不需要|别|禁止|不再)(?:再)?(?:把|将).{0,180}(?:做出来|搭出来|实现出来|还原出来|做成|转成|转换成|还原成|(?:梳理|整理)(?:成|为))/u.test(clause))return true
    return /(?:暂不|先不|本轮不|本次不|这次不|目前不|现在不|不要|不用|无需|不需要|别|禁止|不再|停止|取消|尚未|还未|没有|并未|未|不)(?:再|重新|继续|直接|让我|让你|进行|执行|修改|编辑|调整|修复|或|和|及|以及|并|与|\s)*(?:帮我|给我|替我|为我)?(?:创建|新建|新增|生成|建立|搭建|搭(?:一个|一套|一张|个|套|张)|制作|构建|添加|规划|展示|显示|呈现|绘制|提供|编写|撰写|修改|编辑|完成|导出|保存|交付|做(?:[一二两三四五六七八九十百零\d]+\s*[个套张份组版]|[个套张份组版])|建)/u.test(clause.replace(conversationScope,''))
  }
  function documentDeliveryClause(clause, includeFiles=false){
    const action=normalizeComponentClause(clause)
    const verbText=action.replace(/「[^」]*」|“[^”]*”|"[^"\n]*"|\x60[^\x60\n]*\x60|(?:https?:\/\/|~\/)[^\s，。]+/gu,match=>' '.repeat(match.length))
    const format=text=>text.match(documentObject)??(includeFiles?text.match(fileObject):null)
    if(!format(action)||creationDenied(action)||/^(?:(?:请|麻烦|帮我|只|仅|先)\s*)*(?:查看|看看|检查|解释|说明|介绍|如何|怎么|怎样|阅读|研读|引用)|\b(?:how (?:to|do|can)|explain how)\b/iu.test(action))return false
    if(/^(?:(?:请|麻烦|帮我|先|再)\s*)*(?:继续|完成|修复|修正|修改|更新|编辑|调整|优化|完善)/u.test(action))return true
    const predicate=verbText.match(/制作|创建|生成|新建|撰写|编写|做(?:成|[一二两三四五六七八九十百零\d]*\s*[个份套页张])|写(?:一份|份)|整理成|打包成|转换(?:成|为)|转成|导出(?:为|成)?|保存(?:为|成)?|交付|输出|\b(?:create|write|generate|make|export|produce|package|save as)\b/iu) ??
      (includeFiles ? null : verbText.match(/给我|提供|我想要|我要|需要/iu))
    if(!predicate)return false
    const target=deliveryObjectText(action.slice(predicate.index+predicate[0].length)),doc=format(target),object=target.match(componentObject)
    return !!doc&&(!object||doc.index<object.index)
  }
  function explicitUiClause(clause){
    const action=normalizeComponentClause(clause)
    if(!componentObject.test(action)||creationDenied(action)||readOnlyComponentDelivery(action)||/^(?:内容|正文|示例|例如|原文|引用|说明)(?:包括|包含|是|中|里|：|:)/u.test(action))return false
    const creation=explicitComponentCreation(action)
    if(creation?.target==='workbench'){
      const tail=action.slice(creation.index),doc=tail.match(documentObject),object=tail.match(componentObject)
      if(!doc||object&&object.index<doc.index)return true
    }
    return (conversationScope.test(clause)||/(?:对话|会话|聊天)(?:中|里|内)?(?:的)?(?:原生)?组件/u.test(action))&&/(?:创建|新建|新增|生成|制作|添加|展示|显示|呈现|画出|绘制|给我|提供)/u.test(action)
  }
  function deliveryScope(raw){
    const request=authoredDeliveryText(raw),clauses=deliveryClauses(request)
    const document=clauses.some(clause=>documentDeliveryClause(clause))
    // Internal document charts are not independent UI deliverables. Only a
    // separate explicit UI request can escape the authored document scope.
    const ui=document?clauses.filter(explicitUiClause):[]
    return {request:document?ui.join('；'):request,documentOnly:document&&!ui.length}
  }
  function explicitComponentCreation(action){
    // Users often put the deliverable before the verb (把原型里的看板做出来).
    // Do not infer a fresh task from a past-tense report or a how-to question.
    if(!/(?:已经?|刚才|刚刚|之前|曾经).{0,8}(?:把|将)/u.test(action)){
      const conversion=/(?:把|将).{1,140}?(?:做成|转成|转换成|还原成|(?:梳理|整理)(?:成|为))(.{1,60})$/u.exec(action)
      const object=conversion?.[1].match(componentObject)
      if(object)return{index:conversion.index,target:boardObject.test(object[0])?'workbench':'component'}
      const materialized=/(?:把|将)(.{1,160})(?:做出来|搭出来|实现出来|还原出来)(?:一下|吧|即可)?$/u.exec(action.trim())
      const target=materialized?.[1].match(componentObject)
      if(target)return{index:materialized.index,target:boardObject.test(target[0])?'workbench':'component'}
      // A provided prototype may describe ordinary domain pages without saying
      // 'component'. Resolve the real client mode before choosing its surface.
      if(materialized&&/(?:页签|页面|视图|pages?|tabs?|views?)/iu.test(materialized[1])&&/(?:原型|prototype|📎 文件：`[^`]+\.html?`)/iu.test(authoredDeliveryText(raw))&&!/(?:源码|源代码|仓库|项目代码|修改文件|编辑文件|写回|覆盖|保存到|导出|\b(?:source code|repository|write back|overwrite|export)\b)/iu.test(authoredDeliveryText(raw)))return{index:materialized.index,target:'component'}
    }
    const predicate=action.match(/创建|新建|新增|生成(?!(?:状态|进度|情况|率(?:统计|分析|报告)|速度|时长|成功率|失败|错误|耗时|时间|结果|记录|任务|日志|过程))|搭建|搭(?:一个|一套|一张|个|套|张)|制作|构建|做(?:[一二两三四五六七八九十百零\d]+\s*[个套张份组版]|[个套张份组版])|建(?:一个|一套|一张|个|套|张)|\b(?:create|build|generate)\b/iu)
    if(!predicate)return null
    const tail=action.slice(predicate.index+predicate[0].length).trim()
    if(/^(?:的)?(?:方法|方式|步骤|逻辑|规则|功能)/u.test(tail))return null
    const object=deliveryObjectText(tail).match(componentObject)
    return object?{index:predicate.index,target:boardObject.test(object[0])?'workbench':'component'}:null
  }
  function readOnlyComponentDelivery(text){
    const action=normalizeComponentClause(text),object=action.match(componentObject)
    if(!object)return false
    const readLead=/^(?:(?:请|麻烦|帮我|给我|为我|替我|我想要|我要|我?需要|提供|先|只读|只|仅)\s*)*(?:看看|看一下|看一看|查看|检查|查询|解释|说明|介绍|检视|了解|如何|怎么|怎样)/u
    if(readLead.test(action))return true
    // Requested instructions about making a board do not authorize it.
    if(boardObject.test(object[0])&&/^的?(?:创建|新建|制作|搭建|生成|使用)?(?:教程|方法|步骤|操作说明|使用说明|指南)(?:$|[，,。；;！？!?\s])/u.test(action.slice(object.index+object[0].length)))return true
    const creation=explicitComponentCreation(action)
    // Existing data may precede the creation predicate. A question about that
    // predicate stays read-only; an imperative still creates its declared target.
    if(creation){if(/(?:如何|怎样|怎么)/u.test(action.slice(0,creation.index)))return true;return false}
    const before=action.slice(0,object.index),after=action.slice(object.index+object[0].length)
    return /(?:当前|现有|已有|这个|此|原有|原来|刚才|上一个|上一张|之前)(?:的)?$/u.test(before)||/^(?:(?:中|里)?的(?:链接|地址|原始数据|数据|内容|详情|状态|来源|记录|历史|说明|解释|含义|用法|使用方法|创建方法|生成方法|创建步骤)|链接|地址|原始数据|创建方法|生成方法|如何|怎么|怎样)/u.test(after)
  }

  if (scope === 'read-only') return readOnlyComponentDelivery(raw)
  if (scope === 'file') {
    const text = authoredDeliveryText(raw)
    const clauses = deliveryClauses(text)
    if (clauses.some(clause => documentDeliveryClause(clause, true))) return true
    // An edit request can specify the deliverable separately from the verb.
    const revision = /^(?:(?:请|麻烦|帮我|再)\s*)*(?:修改|修订|更新|改写)(?:这份|刚才的|上面的)?(?:研报|报告|演示稿|文稿)/u
    return revision.test(text.trim()) && !clauses.some(creationDenied) &&
      clauses.some(clause => /^(?:单页|一页|\d+页)?\s*可编辑(?:的)?\s*(?:DOCX|PPTX)\s*(?:文件|附件)?$/iu.test(clause.trim()))
  }
  const {request,documentOnly}=deliveryScope(raw)
  if (scope === 'document') return documentOnly
  if (!request) return null
  const authoredClauses = deliveryClauses(request).map(normalizeComponentClause)
  // A manual draft or an edit inside a named destination already has an owner.
  const existingDestination = /(?:在|往|向)(?:当前|现有|已有|指定|选中|这[个张]|那[个张]|原来)(?:的)?(?:智能容器|容器草稿|组件|卡片|图表)(?:里|内|中|上)/u
  // An explicitly named container is a destination regardless of the next verb
  // (“用智能容器做/展示/算…”). Do not treat quoted instructions or a rejected
  // container as a request to open a manual draft.
  const manualDestination = /(?:用|通过|借助|采用|在|创建|新建|生成|建立|建|加|打开|放(?:进|入|到|在)?|拖(?:进|入|到)?)(?:(?:一[个张]|[个张]|新|空白|留白|手动|手工|刚才|刚建|指定|这[个张]|选中|当前|已有|现有|的)\s*)*(?:智能容器|手动容器|手工容器|容器草稿)|(?:智能容器|手动容器|手工容器|容器草稿)(?:里|内|中)/u
  const rejectsContainer = /(?:不要|不用|不使用|无需|无须|不必|别|禁止|跳过|不通过|不需要)(?:再|额外|手动|手工|任何|先|去|新建|创建|生成|打开|使用|用|通过|借助|一个|新的?|空白的?|智能的?)*\s*(?:智能容器|手动容器|手工容器|容器草稿)/u
  const manualClause = clause => clause.includes('\t') ? '' : clause.replace(/“[^”]+”|「[^」]+」|『[^』]+』|"[^"]+"/gu, quoted => /^(?:智能容器|手动容器|手工容器|容器草稿)$/u.test(quoted.slice(1,-1)) ? quoted.slice(1,-1) : '')
  const asksForManualDraft = clause => {
    if (creationDenied(clause) || rejectsContainer.test(clause) || /(?:吗|方法|步骤|教程|用法|需要多久)$/u.test(clause)) return false
    const action = clause.replace(/^(?:(?:请|帮我|给我|麻烦|我想|我要|我需要|在(?:研究)?看板上|先|再)\s*)+/u, '')
    return /^(?:创建|新建|新增|添加|打开|拖出|放入|使用|用|通过|借助|采用)(?:当前画布(?:的)?|画布(?:的)?)?(?:(?:一[张个]|[张个]|新的?|空白的?|手动的?|的)\s*)*(?:智能容器|手动容器|手工容器|容器草稿|空白组件草稿)/u.test(action) ||
      /^(?:please )?(?:create|add|insert|open|use) (?:an? |the )?(?:new |blank )*(?:(?:smart|manual) container|component draft)\b/iu.test(action)
  }
  if (scope === 'manual-container') return authoredClauses.map(manualClause).some(asksForManualDraft)
  const existingEdit = /^(?:(?:请|麻烦|帮我|先|只|继续)\s*)*(?:(?:编辑|修改|修复|更新|调整|优化)(?:当前|刚才|之前|已有|现有|指定|选中|这[个张]|那[个张])[^，。；;\n]{0,32}(?:组件|卡片|图表|智能容器)|(?:把|将)(?:刚才|之前|选中|当前|已有|现有|这[个张]|那[个张])[^，。；;\n]{0,32}(?:组件|卡片|图表|智能容器)[^，。；;\n]{0,20}(?:改成|改为|更新|修改|调整|编辑|重命名))/u
  const independentAddition = /(?:^|[，,。；;\n])\s*(?:另外|另行|同时|并且|并)(?:再)?(?:帮我)?(?:新建|新增|创建|做一|加一|生成)/u.test(request)
  if (!independentAddition && authoredClauses.map(manualClause).some(clause => clause && !creationDenied(clause) &&
      (existingDestination.test(clause) || existingEdit.test(clause) || asksForManualDraft(clause) || manualDestination.test(clause) && !rejectsContainer.test(clause)))) return null
  // A short imperative can name a new chart without saying “组件”. Strip only
  // the destination board, so “在这张卡片中” continues to address an existing card.
  const boardPrefix = /^(?:(?:请|麻烦|帮我|给我|我想|想|先|再|另外)\s*)*(?:(?:在|往|给)(?:当前|这个|现有|已有)?(?:的)?(?:研究)?(?:看板|工作台|画布)(?:上|里|内|中)?\s*)?(?:再|另外)?/u
  // A destination and a requested card can surround a business recipient or
  // a colon introducing the data question. Inspect the request head only.
  const placementSurface = /(?:研究看板|研究工作台|研究画布)/u
  const namedBoard = authoredClauses.some(clause => !clause.includes('\t') && !/[“”「」『』"‘’]/u.test(clause) && placementSurface.test(clause))
  const boardPlacement = (scope === 'research' || namedBoard) &&
    !authoredClauses.some(clause => /(?:不要|不用|无需|不需要|别|禁止|暂不|先不)(?:再|额外)?(?:创建|新建|新增|生成)(?:任何|新的?)?(?:卡片?|组件|便签|看板)?$/u.test(clause)) &&
    authoredClauses.some(clause => {
      if (clause.includes('\t') || /[“”「」『』"‘’]/u.test(clause)) return false
      const head = clause.split(/[：:]/u, 1)[0].trim()
      if (/(?:如何|怎么|怎样|假如|假设|如果|讨论|解释|建议|意味着|是否|引用|个人笔记|我的笔记)/u.test(head)) return false
      const command = head.replace(/^(?:(?:请|麻烦|帮我|先|再)\s*)*给[\p{L}\d ·-]{1,20}?(?=在(?:当前|这个)?(?:研究)?(?:看板|工作台|画布))/u, '').replace(boardPrefix, '')
      // The board is the destination of the supplied material. Moving an
      // existing card between boards still belongs to the canvas controls.
      const material = /^(?:把|将)(.{1,64}?)(?:整理|汇总|编排|收录|归集|放|添加|呈现|展示)(?:到|至|进|入|在)(?:当前|这个|我的)?(?:的)?(?:研究)?(?:看板|工作台|画布)(?:上|里|内|中)?$/u.exec(command)?.[1]
      if (material && !/(?:组件|卡片|容器|看板|工作台|画布|这张卡|那张卡)/u.test(material)) return true
      const placed = /^(?:留(?:下)?|放(?:上)?)(?:一[张个份]|[张个份])([\p{L}\d ·%-]{1,36}?)(?:吧|即可)?$/u.exec(command)
      if (placed && !/(?:[这那][张个]|同一|原来|现成|已有|现有|既有|原有|当前|选中|刚才|之前)/u.test(placed[1]) &&
          /(?:明细|交接便签|便签|卡片|卡|组件|图表|表格|明细表|折线图|柱[状形]图|条形图|散点图|趋势图|日历)$/u.test(placed[1])) return true
      // A requested ordering of supplied rows can specify the result inside an
      // unnamed card. A referenced, selected or existing card retains its owner.
      if (/(?:已有|现有|既有|原有|当前|选中|刚才|之前|原来|这[张个]|那[张个])[^，：:]{0,20}(?:卡片?|组件)(?:内|里|中|上)$/u.test(command)) return false
      return /^(?:(?:请|麻烦|帮我|先)\s*)*(?:让|把|将).{1,48}?(?:出现|显示|呈现|展示)在[^这那]{0,24}?(?:组件|卡片)(?:内|里|中|上)$/u.test(command)
    })
  const shortBoardCard = boardPlacement || scope === 'research' && authoredClauses.some(clause => {
    if (clause.includes('\t') || /[“”「」『』"‘’]/u.test(clause)) return false
    const action = clause.replace(boardPrefix, '').replace(/(?:吧|即可)$/u, '')
    if (/^画(?:一下|出)?(?:这|那)(?:组|些|几|[一二两三四五六七八九十\d]+个)?(?:数据点|点|读数|数值)(?:的图)?$/u.test(action)) return true
    const object = /^(?:(?:画|加|补|新增|添加|创建|做|生成)(?:一[个张份]|张|个)|绘制|画出)(.+)$/u.exec(action)?.[1]
    return object && object.length <= 64 && /(?:明细(?:表|卡)?|折线(?:图|卡)|柱(?:状|形)?图|条形图|散点图|趋势图|图表|表格|指标卡|日历|组件|卡片)$/u.test(object)
  })
  // Inspect only affirmative action clauses. Generation status is a noun,
  // and temporary negation must not suppress a separate requested addition.
  // The same classifier is serialized into the renderer.
  const boardVisual = /折线卡|柱状卡|行情卡|净值卡|指标卡|数据卡|条形图|柱图|曲线图|饼图|环形图|瀑布图|漏斗图|雷达图|箱线图|桑基图|时间线|热图|独立明细|交互网页|复盘网页|自包含网页/u
  const otherDeliverable = /(?:代码(?:片段|示例)?|脚本|图片|图像|插画|照片|海报|摘要|名称)(?:给我)?(?:吧|即可)?$/u
  const creationQuestion = /(?:生成|创建|绘制|制作)[^，。；;\n]{0,50}(?:需要多久|要多久|多长时间|要几分钟|要多少时间|为什么.{0,6}慢|的成功率(?:是|有)?多少)/u
  const targets=shortBoardCard ? [boardPlacement && namedBoard && scope === 'creation' ? 'workbench' : 'component'] : []
  // On a research surface, an expressly retained or periodically refreshed
  // reading collection with source and display requirements is a delivery.
  // Merely opening, reading or querying a board does not authorize creation.
  // A scheduled reading feed also has an implicit destination when the
  // user explicitly asks to track it inside Research. Require a cadence,
  // links and a way to navigate within the collection. A paper search,
  // subscription reminder or description of an existing view is not enough.
  const scheduledReading=scope==='research'&&request.length<1200&&
    /(?:期刊|杂志|论文|文献|研报|公告|新闻)/u.test(request)&&
    /(?:每天|每日|每周|每月|定期)(?:自动)?(?:检查|更新|刷新|追踪|跟踪)/u.test(request)&&
    /(?:链接|跳转|打开原文|点开原文|回到原文|原文入口)/u.test(request)&&
    /(?:按|根据)(?:作者|署名|机构|来源|日期|时间|公司|行业|栏目)(?:查看|看|切换|筛选|分组|查找|浏览|过滤)|(?:点选|点击|点开|选中)(?:作者|署名|机构|来源|日期|时间|公司|行业|栏目)/u.test(request)&&
    !/(?:为何|为什么|如何|怎样|怎么|能否|有没有|是否|能不能|可否|可不可以|[吗呢？?]|如果|假如|假设|设想|举例|例如|示例|解释|教程|咨询|问问|请问|转述|说过|(?:他|她|你|我|人|们)(?:也|曾)?说|原话|需求评审|举个例子|看看可行|在考虑|打算以后|不打算|刚才|之前|曾经|已有|现有|现在的|当前|原有|上次|[这那][个张块](?:组件|看板|工作台|卡片|页面|功能)|仅供|只(?:需|要|读|想|查|看)|暂不|先不|还没|不想|不用|不必|无需|不需要|禁止|取消|先别|不要做|暂缓|暂停|停止|修改|调整|修复|导出|文档|脚本|提醒|通知|定时任务|截图|独立网页|[“”「」『』"])/u.test(request)&&
    !/(?:不|别|不要)(?:再|帮我|给我|自动)?(?:检查|更新|刷新|跟踪|追踪|监测|执行|操作|做|建|搭|放)/u.test(request)&&!authoredClauses.some(creationDenied)
  const collection=scope==='research'&&
    /(?:保留为|保存为|留作|存为)(?:历史|长期|研究|永久)?(?:资料|档案|快照|记录)|(?:每天|每日|每周|每月|定期|持续)(?:自动)?(?:更新|跟踪|追踪|刷新)/u.test(request)&&
    /(?:ISSN|Crossref|期刊|论文|新闻|公告|研报|文献)/iu.test(request)&&
    /(?:展示|列出|显示|保留|标题.{0,14}(?:链接|打开|跳转|DOI)|作者.{0,10}(?:日期|时间))/iu.test(request)&&
    !/(?:为什么|如何|怎样|怎么|是否|能否|已有|现有|当前|原有|之前|刚才|这块|这个|那块|只读|仅查看|不要|不必|不需要|不用|无需|[？?]|手动容器|独立网页|导出)/u.test(request)&&
    !authoredClauses.some(creationDenied)
  // "Use a board to compare …" on the research surface can specify a
  // new study without saying "build". Require both a concrete data scope
  // and a requested interactive result. A question about the current UI,
  // an existing board or a request to inspect/export never authorizes it.
  // A fixed range can explicitly opt out of refresh. Only exempt a
  // standalone data-scope clause: "不用更新工作台" still refers to an
  // existing display, and "不要新建" must remain a veto.
  const studyInstructions=scope==='research'&&request.length<1600&&request.replace(/(?:^|[，,。；;\n])\s*(?:这段|这份|这部分|这批|上述|该)?(?:历史(?:数据|记录|区间)?|年报数据)(?:不用|无需|不需要|不必|不要)(?:自动|滚动|定时)?(?:刷新|更新)(?=\s*(?:[，,。；;！!\n]|$))/gu,'。')
  const interactiveStudy=scope==='research'&&request.length<1600&&
    /(?:\b(?:19|20)\d\d\b.{1,14}(?:19|20)\d\d|(?:近|过去|未来|最近)\s*\d+\s*(?:个)?(?:小时|日|天|周|月|年)|每(?:天|日|小时)(?:更新|刷新)|逐年|逐日)/u.test(request)&&
    (/(?:能|可以|可|允许|支持|让我|我能|想自己|自己)(?:自由|手动|自己|直接|来回)?(?:切换|点选|拖选|选择|选中|筛选|调整)(?:不同|任意|对照|起止)?(?:年份|年度|报告期|财年|日期|区间|时间段|参照|比较对象|行列|币种|公司|城市)/u.test(request)||
     /(?:^|[，,。；;\n])\s*(?:我|也|还|我也|我还)?(?:想|希望)(?:自己|直接|手动)?(?:切换|点选|选择|选中)(?:不同|任意)?(?:年份|年度|财年|日期|报告期|时间段|月份|城市|币种|公司)(?:后|来|再)?(?:查|看|读|对照|核对)/u.test(request))&&
    !/(?:不想|不希望|不允许|只是问|我自己操作|仅供|不用做|不打算|不可(?:以)?选中|不能|不支持|不执行)/u.test(request)&&
    !/(?:为什么|为何|如何|怎样|怎么|是否|能否|有没有|能不能|可不可以|[吗呢？?]|刚才|之前|已经|上次|原有|原来|已有|现有|当前|以前|做过|做完|这[个块张]|那[个块张]|只读|检查|只看一下|仅读|仅查看|不要|不必|不需要|不用|无需|别再|先不|手动容器|文件|网页|导出|截图|说明书|修复|优化|编辑|例子|例如|复述|他说|教程|解释|建议|句子|如果|假如|假设|无法|失败|不能|改一下|测试|示例|“|”|「|」|"|\t)/u.test(studyInstructions)&&
    !authoredClauses.some(creationDenied)
  // These two forms address the research surface without a creation
  // verb. Require either a new, counted board as the thing being placed,
  // or an explicit monitoring instruction with both cadence and display.
  // Do not treat an existing destination or a report of past action as one.
  const newStudy=scope==='research'&&request.length<1800&&
    !/(?:现有|已有|当前|之前|刚才|原有|上一个|上一张|[这那][张块个](?:的)?(?:研究)?(?:看板|仪表盘|工作台|组件|卡片|图表|画布|页面)|选中|如何|怎样|怎么|为什么|能否|是否可以|可不可以|能不能|请问|例如|例子|举例|教程|步骤|原话|假如|假设|转述|示例|代码|检查|修改|导出|截图|复制|移动|智能容器|手动容器|(?:不|不用|不要|禁止|别|取消)(?:再|立即|现在)?(?:执行|操作|放|摆|建|做|搭)|暂不处理|仅供|“|”|「|」|")/u.test(request)&&
    !authoredClauses.some(creationDenied)
  // “修复” may refer to the recovery of a drawdown, not an edit.
  const researchSetup=newStudy&&!/修复/u.test(request)
  // A ranked data question may be one part of an imperative tracking brief.
  // Ignore only its punctuation, not questions about the UI or whether the
  // assistant should do anything. Keep both cadence and output compulsory.
  const monitoring=researchSetup&&request.replace(/(?:哪(?:一?[个只项家支种]|些)|谁)[\p{L}\d %]{0,18}最(?:多|少|高|低|早|晚|快|慢|大|小|活跃)[？?]/gu,match=>match.slice(0,-1))
  const trackingDisplay=researchSetup&&
    /(?:每(?:隔)?\s*(?:[一二两三四五六七八九十半]|\d+)?\s*(?:分钟|小时|天|日|周|月)|定期|(?:收市|收盘|盘)(?:之)?后)(?:自动|定时)?(?:更新|刷新)/u.test(request)&&
    /(?:显示|展示|分组|排序|列出|画出|标出|标注|呈现|对照|可视化|矩阵|图表|折线|柱状|公[用共]的?零点|同一行(?:里)?(?:放|看|比较)|并排(?:放|看|比较))/u.test(request)&&
    !/(?:[？?]|[吗呢](?:[。！!\s]|$)|是不是|有没有|是否|为何|如果|转述|只(?:是问|查|读|看|答|回答|修改)|仅(?:问|查|查看|回答)|原来的|既有|做过|现成|原先|不要操作|不执行|别动|已经|失败|出错|无法|坏了|取消|停止|禁止|暂不|先不)/u.test(monitoring)&&
    !/(?:不|别|不要|无需|不必|不用|不需要)(?:再|在)?(?:每个交易日|交易日|收盘后|收市后|盘后|每(?:隔)?\s*(?:[一二两三四五六七八九十半]|\d+)?\s*(?:分钟|小时|天|日|周|月))?(?:定时|自动)?(?:更新|刷新|跟踪|盯|监测|追踪)/u.test(request)
  // In the research composer an explicitly requested *new* page can be
  // named by its subject instead of the word "dashboard". Keep this local
  // to the surface and don't rewrite the request the planner receives.
  const pageEligible=text=>!/(?:文档|文件|报告|幻灯|演示|海报|网页|网站|首页|登录|登陆|主页|HTML|PPT|转发|有人|(?:他|她|用户|同事|领导|客户)(?:说|问|想|提到|提出|要求)|比如|转述|引述|听说|回忆|举例|复述|原文[：:]|能不能|只看|链接地址|只读|查找|已有|不执行|不要做|不想|如果|送给|(?:页面?|看板|工作台)(?:失败|打不开|无法|不行|出错|有问题)|[吗呢](?:[。！？?!]|$)|页(?:面)?[？?])/iu.test(text)
  const pageRequest=researchSetup&&pageEligible(request)
  // A research-composer request may name the destination, the period and
  // an interaction in three separate clauses. A question, a static answer,
  // an existing display or the cadence alone do not authorize a new view.
  // The speaker names a single destination, a period, a presentation
  // and a drill-down. A comparison question or a reference to an
  // existing board on its own must never create another one.
  const comparisonBoard=pageRequest&&
    /^(?:(?:请|帮我|麻烦|我想|希望|我要|替我|我需要)\s*)+在\s*一[个张块]\s*(?:研究)?(?:看板|工作台|仪表盘)[里上中内]\s*(?:帮我|给我)?(?:比较|对比|对照|跟踪|追踪|观察).{2,}/u.test(request.trim())&&
    /(?:(?:过去|近|最近|未来|接下来)\s*[一二两三四五六七八九十\d]+\s*(?:个)?(?:小时|天|日|周|月|年)|(?:19|20)\d\d\s*年?\s*(?:到|至|[-~～—–])\s*(?:19|20)\d\d)/u.test(request)&&
    /(?:标出|突出|高亮|标注|分组|排序|排名|折线|对照表|柱状|并排|热力图)/u.test(request)&&
    /(?:点进[去来]|点开|点击|点选|点一(?:下|行)|切换|选择|选一(?:下|行))[^，。！？,;\n]{0,14}(?:查|看|读取?|显示|展开)[^，。！？,;\n]{0,14}(?:原始?值|详情|明细|记录|读数|原数|数据)/u.test(request)&&
    !/(?:[？?]|是否|为何|咨询|建议|设想|既有|上次|现成|打开|找出|已经|仅查|仅看|只[要需用]|只问|不必|不要|不想|无需|不能|不做|不建|不用|先不|(?<!分)别(?:再|去|动|做|给|新建|建|帮|生成|操作|执行)|禁止|取消|停止|暂不|暂时|目前|已做|做过|故障|坏了|不行|报错|失败|不支持|自己操作|不能用|截图|文字|复述|说明|解释|计划书|“|”|「|」|")/u.test(request)
  const appStudy=researchSetup&&
    /^(?:(?:请|帮我|麻烦|我想|希望|我要|替我|我需要)\s*)+在研究(?:区|应用|模式|页)?(?:里|中|内|上)\s*(?:帮我|给我)?(?:复盘|比较|对比|跟踪|追踪|监测|观察|每(?:天|日|周|月)(?:都要|都)?(?:扫一眼|看一眼|关注|看|盯)).{2,}/u.test(request.trim())&&
    pageEligible(request.replace(/只看(?:这段|这个区间的|上述区间的)历史(?:数据)?(?=[。；，,;！!\s]|$)/gu,''))&&
    !/(?:[？?]|为何|有没有|是否|假定|设想|建议|我自己操作|不能|无法|坏了|不行|失败|报错|出错|修好|哪儿|在哪|告诉我能|是不是|说过|解释|上次|既有|老的|原来|这[个张块幅]|那[个张块幅]|刚做|做过|现成|仅读|仅查看|只(?:要|需|回答|告诉|查询|查一下)|仅需|不用|不必|无需|不要|不想|禁止|取消|停止|暂不|先不|别(?:做|建|执行)|不需要|不可|还没|暂时没有|测试|模板|需求文档|(?:只|用)文字|截图|[吗呢]([。！；，\s]|$))/u.test(request)&&(
      /(?:19|20)\d\d\s*年?\s*(?:到|至|[-~～—–])\s*(?:19|20)\d\d/u.test(request)&&
      /(?:可以|可|能|支持|让我)(?:自由|自己|手动)?按(?:国家|地区|行业|经济体|城市|品种|公司|年份|年度|日期)(?:分别|自由|逐一|来回)?(?:查|看|切换|筛选|选择|点选).{0,12}(?:各年|中间|逐年|年份|明细|读数|原始值|单年|历年|详情)/u.test(request)||
      /(?:每天|每日|每周|每月|定期)/u.test(request)&&
      /(?:可以|可|能|支持|让我)(?:直接|自己)?在(?:曲线|折线|表格|图表?|列表)(?:里|内|中|上)?(?:选择|点选|定位|切换|筛选|拖选)(?:不同|任意|各个)?(?:期限|日期|交易日|区间|品种|月份|项目|指标|系列)/u.test(request)&&
      /(?:每天|每日|每周|每月|定期|(?:数据|数据公布|公布|发布|披露|开市|收盘)(?:之后|后|时))\s*(?:要|请)?(?:能|可以)?(?:跟着|自动|及时|同步|定时)?(?:更新|刷新)/u.test(request)
    )
  // A new comparison *page* with an explicit chart-to-record interaction
  // is a board request in the research composer. Neither a comparison on
  // its own nor a slide, a file, a code sample or an existing page is one.
  const linkedComparison=pageRequest&&
    !/(?:介绍|说明|教程|话术|讲稿|提纲|示意|截图|设计稿|原型|海报|摘要|文章|封面|插画|幻灯|表述|目录|代码|已有|原来|上次|现成|下载|发给|发送|程序|取消|停止|暂不|先不|不要|禁止|问一下|先别|(?:不(?:用|要|需要)?|无需|不必|无法|不能|别)(?:再|做|让)?(?:联动|联查|点击|点选|框选|选择|拖动)|[？?]|Excel|Word|CSV|PDF|React|JSX|PPT)/iu.test(request)&&
    /(?:20\d\d|19\d\d|逐[时日月年]|每[时日月年]|时间范围|日期|月份|年份|年度|近[一二三四五六七八九十\d]+[天周月年])/u.test(request)&&
    /(?:趋势|曲线|走势|折线|图中|图上|图形|图表|时间轴|排名|地图|热力图|柱图|柱状图)/u.test(request)&&
    /(?:原表|详情|明细|原始值|原值|数据表|记录|读数)/u.test(request)&&
    /(?:联动|联查|点选|框选|点击|选(?:择|个|定)?(?:日期|时间|年份|月份|时刻)|拖动(?:时间|日期|游标|滑块))/u.test(request)
  function researchPage(action){
    if(linkedComparison&&/^(?:(?:请|麻烦|帮我|给我|替我|为我)\s*)*(?:做|搭|建|创建|新建|搭建|生成|制作)\s*一页\s*(?:[\p{L}\d .·+-]{1,36}?(?:对照|对比|比较|分析|趋势|走势|复盘|跟踪)|(?:对照|对比|比较|分析|复盘|跟踪)[\p{L}\d .·+-]{1,36})(?:吧|即可)?$/u.test(action))return true
    return pageRequest&&(
      /^(?:(?:请|麻烦|帮我|给我|替我|我想)\s*)*在?研究(?:(?:应用|区|模式)[里中内上]?|[里中内上])\s*(?:帮我|给我)?(?:建|搭|做|新建|创建|生成|搭建)一?[个张页][\p{L}\d ·+.-]{1,36}?页(?:面)?(?:吧|即可)?$/u.test(action)||
      /^(?:(?:请|麻烦|帮我|给我|替我)\s*)*(?:我?想要|我需要|我要|希望有|建|搭|做|新建|创建|生成|搭建)(?:一[个张页]|个|张)[\p{L}\d ·+.-]{0,38}研究页(?:面)?(?:吧|即可)?$/u.test(action))
  }
  // A heading alone can be a reference to the open board. A new brief
  // also has a dated study, a requested filter and a way back to a source.
  const studyBrief=pageRequest&&
    /^研究(?:看板|工作台|仪表盘)\s*[,，:：\n]\s*(?:我?想|我需要|请帮我)(?:从.{1,18}?(?:上|中|里))?(?:看|比较|对比|了解|追踪|分析).{0,100}(?:过去|近|未来|最近)\s*(?:[一二两三四五六七八九十半]+|\d+)\s*个?(?:小时|日|天|周|月|年)/u.test(request.trim())&&
    /(?:能|可以|支持|想|可|让我)(?:自由|自己)?按.{1,18}(?:筛|过滤|分组|切换)/u.test(request)&&
    /(?:点|选中|点击).{1,24}(?:打开|查看|找回|回到|跳转|返回).{0,24}(?:详情|明细|原文|来源|链接)/u.test(request)&&
    !/(?:[吗呢]|告诉我|不能|无法|打不开|不想|不会|报错|不能用|用不了|有问题|是不是|请问|可否|能否|怎样|只回答|取消)/u.test(request)
  // A map linked to records, a scoped grouping and a schedule together
  // describe a new display. Requiring affirmative *whole* clauses keeps
  // unrelated follow-ups (edit, explain, send, etc.) on their normal path.
  function linkedMapMonitor(){
    if(!pageRequest||/(?:[?？\t]|是否|是不是|可否|原来|上次|既有|现成|正在|已经|失败|这个|这张|这块|老的|上面|上边|现在的|取消|不要|不用|无需|不必|不需要|先不|禁止|暂不|别再|不用动|不想|不做|先别|别做|不能|不允许|无法|只要|仅需|只需|仍然|改成|建议|方案|说明|解读|比如|演示|问一下|说过|文字|模板|截图|示意|设计稿|需求|帮我查|只查|只回答)/u.test(request)||componentObject.test(request))return false
    const [subject,...instructions]=authoredClauses.filter(Boolean)
    if(!/^(?:我?想|我要|我需要|请帮我|帮我)(?:看|监测|跟踪|观察|追踪).{2,110}$/u.test(subject??''))return false
    const group=/^(?:请|帮我)?(?:把|将)(?:最近|近|过去)\s*(?:[一二两三四五六七八九十半]+|\d+)\s*个?(?:小时|日|天|周|月).{0,30}按[^不别]{1,22}分组$/u
    const link=/^(?:让|需要)?地图(?:和|与)(?:(?:事件|记录|数据|明细)?列表|明细)(?:双向)?联动$/u
    const refresh=/^(?:每(?:隔)?\s*(?:[一二两三四五六七八九十半]+|\d+)?\s*(?:分钟|小时|天|日)(?:自动|定时)?(?:刷新|更新)(?:一次)?|半个?小时(?:自动)?(?:刷新|更新)一次)$/u
    const highlight=/^(?:重点|特别)?(?:标出|标注|突出显示).{1,30}$/u
    const remaining=new Set([group,link,refresh])
    for(const item of instructions){
      if(highlight.test(item))continue
      const rule=[...remaining].find(pattern=>pattern.test(item))
      if(!rule)return false
      remaining.delete(rule)
    }
    return remaining.size===0
  }
  const mapMonitor=linkedMapMonitor()
  let addsToCurrentBoard = false
  const text = deliveryClauses(request).filter(clause => {
    // Past creation describes an existing object; it is not a new action.
    const action = normalizeComponentClause(clause).replace(/已(?:经)?(?:创建|新建|新增|生成|建立|搭建|搭(?:一个|一套|一张|个|套|张)|制作|构建|添加|做(?:[一二两三四五六七八九十百零\d]+\s*[个套张份组版]|[个套张份组版]))/gu, '')
      .replace(/建立(?:数据|来源|刷新|现有|已有|当前|组件|卡片|的)*(?:绑定|映射|关联|连接|关系)/gu, '')
    // New build synonyms require an imperative head and a new canvas object.
    // Object-before-verb status/binding statements cannot establish this intent.
    const build = /^(?:(?:另外|另行|同时|然后|并且|并|请|麻烦|帮我|给我|替我|为我|我想|我需要|先|再|立即|马上)\s*)*(?:建立|建(?!议|筑|模))(.+)$/u.exec(action.trim())?.[1]
    const operand = build?.split(/(?:用于|用来|给|为|到|在)(?=(?:当前|现有|已有|这个|此)(?:的)?(?:工作台|研究台|分析台|速查台|监测台|观察台|监控台|监控面板|行情面板|数据面板|研究面板|运营面板|分析面板|画布|看板|仪表盘|组件|卡片))|(?:并且?|然后|同时)(?=(?:绑定|配置|添加|连接|关联|启用|设置))/u)[0]
    // Domain modifiers precede the canvas noun (客户关系管理工作台);
    // binding complements follow it (工作台的数据源绑定).
    const object = operand?.match(/工作台|研究台|分析台|速查台|监测台|观察台|监控台|监控面板|行情面板|数据面板|研究面板|运营面板|分析面板|画布|看板|仪表盘|组件|卡片|绑定|映射|关联|连接|关系/gu)?.at(-1)
    const createBuild = !!operand && !/^(?:当前|现有|已有|这个|此)(?:的)?(?:工作台|研究台|分析台|速查台|监测台|观察台|监控台|监控面板|行情面板|数据面板|研究面板|运营面板|分析面板|画布|看板|仪表盘|组件|卡片)/u.test(operand) && /^(?:工作台|研究台|分析台|速查台|监测台|观察台|监控台|监控面板|行情面板|数据面板|研究面板|运营面板|分析面板|画布|看板|仪表盘|组件|卡片)$/u.test(object ?? '')
    const delivery = /^(?:请|麻烦|帮我)?(?:给我|提供|我想要|我要|我需要|需要).{0,80}(?:工作台|研究台|分析台|速查台|监测台|观察台|监控台|监控面板|行情面板|数据面板|研究面板|运营面板|分析面板|画布|看板|仪表盘|组件|卡片|表格|图表)/u.test(action) || /^(?:请|麻烦|帮我)?(?:用|使用|通过).{0,16}(?:表格|图表|组件|卡片)(?:来)?(?:展示|显示|呈现|比较|对比|分析)/u.test(action) || /^(?:请|麻烦|帮我)?(?:展示|显示|呈现|画出|绘制).{0,80}(?:图表|表格|组件|卡片)/u.test(action)
    const explicit = explicitComponentCreation(action)
    const create = delivery || createBuild || !!explicit || /创建|新建|新增|生成(?!(?:状态|进度|情况|率(?:统计|分析|报告)|速度|时长|成功率|失败|错误|耗时|时间|结果|记录|任务|日志|过程))|搭建|搭(?:一个|一套|一张|个|套|张)|制作|构建|添加|做(?:[一二两三四五六七八九十百零\d]+\s*[个套张份组版]|[个套张份组版])|重新规划|\b(?:create|build|generate)\b/iu.test(action)
    const denied = creationDenied(clause) || (rejectsContainer.test(action) && /^(?:请|先)?(?:不要|不用|无需|别|禁止|不需要)/u.test(action))
    const inspection = /^(?:请|帮我|麻烦)?(?:只读|只需|只|仅|先)?(?:检查|查看|查询|解释|检视|核查|核对|审查|审阅|说明|汇总)/u.test(clause.trim())
    // “生成” also introduces ordinary text, images and code. A confirmed board
    // identifies the destination, while the human still authorizes the object.
    const readingDesk=collection&&!/(?:告诉我|请问|了解|梳理需求|假定|转述|没有说|只是问|不打算|说的是|介绍|解释|他说|原话|举例|例如|举个例子|假设|如果|问答|教程|截图|文档|用法|图片|“|”|「|」|")/u.test(request)&&
      /^(?:(?:请|麻烦|帮我|给我|我想|先)\s*)*(?:创建|做|搭|建|建立|新建|搭建)(?:一个|一张|一页|个|张|一块)?[\p{L}\d ·.-]{0,32}(?:阅读台|阅读面板|阅读清单)(?:吧|即可)?$/u.test(action.trim())
    const page=researchPage(action.trim())||(studyBrief||appStudy||comparisonBoard||mapMonitor)&&request.trimStart().startsWith(clause.trimStart())
    const feed=scheduledReading&&/^(?:(?:请|帮我|给我|替我|我想|想|希望|需要|我要|麻烦)\s*)+在研究(?:应用|模式|区|页|看板|工作台)?[里内中上]\s*(?:帮我|给我|替我)?(?:持续|长期|定期)?(?:跟踪|追踪|监测).{2,}/u.test(action.trim())
    // On the research surface a counted comparison table is itself a
    // card. Do not try to inspect a canvas to discover one to edit.
    const tableCard = researchSetup && request.trimStart().startsWith(clause.trimStart()) &&
      !/[？?]|吗|呢|假如|如果|引用|转述|说过|(?:只|仅|先)(?:要|给|说|讲|谈|讨论|解释|提供|回复|回答)|取消|先别|先不|暂不|不需要执行|文字答复|文件|markdown|excel|xlsx?/iu.test(request) &&
      /^(?:(?:请|麻烦|给我|帮我|替我|我想|想|我要|希望|我需要|先)\s*){0,4}(?:在研究(?:区|应用|模式|页|看板|工作台)?[里中内上]\s*)?(?:帮我|给我|替我)?(?:做|弄|建|新建|生成|加|添加|制作|创建)(?:一?[张个份])[^，,。：:\n\t“”「」]{0,52}(?:对比|比较|对照|行情|监测|速查|排名|跟踪|观察|汇总)表(?:吧|即可)?$/u.test(action.trim())
    // 一下 softens a request to make something. It is not a count.
    // Only a new board at the end of the first instruction is a target.
    const softened=newStudy&&request.trimStart().startsWith(clause.trimStart())&&pageEligible(request)&&
      !/^[^，,。；;\n]*[?？]|先别|先不|暂不|不用(?:建|搭|做|创建|生成)|取消|只(?:给|说|回答|介绍|讲|提供)|只需文字/u.test(request)&&
      !/上次|上[一版个]|原[来版]|这个|那个|这张|那张|曾经|已经|不要|禁止|清理|删除|移除|优化|覆盖|修复/u.test(action)&&
      /^(?:(?:请|麻烦你?|帮我|给我|替我|我想|先|再|直接)\s*)*(?:(?:使用|用|根据|基于|按照|按)[\p{L}\p{N} ·.+-]{1,42}?)?(?:帮我|替我|给我)?(?:做|搭)一下\s*[\p{L}\p{N} ·.+-]{0,56}?(?:工作台|看板|仪表盘|监控面板)(?:吧|即可)?$/u.test(action)
    const namesBoardOutput = tableCard || page || feed || readingDesk || explicit || componentObject.test(action) || boardVisual.test(action)
    const acceptsObject = scope !== 'research' || (namesBoardOutput && !clause.includes('\t') &&
      !otherDeliverable.test(action) && !creationQuestion.test(action))
    const placedCollection=collection&&/^(?:(?:请|帮我|我想|想|希望|需要)\s*)+在(?:研究)?(?:看板|工作台|画布)(?:上|里|内|中)(?:读|阅读|跟踪|追踪|关注|浏览|监测)/u.test(action.trim())
    const study=interactiveStudy&&request.trimStart().startsWith(clause.trimStart())&&
      /^(?:(?:请|麻烦|帮我|给我|我想|我要|希望)\s*)*(?:用|使用|通过)(?:一[个张页块]|[个张页块])?(?:研究)?(?:工作台|看板|仪表盘)(?:来)?(?:看|比较|对比|复盘|分析|观察|追踪|跟踪|监测|研究|展示)(?!看|一下|下).{3,}/u.test(action.trim())
    const setup=researchSetup&&request.trimStart().startsWith(clause.trimStart())&&
      !/^[^，,。；;\n]+(?:吗|呢|[？?])/u.test(request)&&(
        /^(?:(?:请|帮我|麻烦|给我|替我|我想)\s*)*在研究(?:区|应用|模式|页)?(?:里|中|内|上)?\s*(?:帮我|给我)?(?:放|摆)(?:上)?一?[张块个页][\p{L}\d ·.\-]{0,38}(?:看板|工作台|仪表盘|监控面板)(?:吧|即可)?$/u.test(action.trim())||
        trackingDisplay&&/^(?:(?:请|麻烦|帮我|用|使用|在)\s*)*研究(?:工作台|看板|仪表盘)\s*(?:请)?(?:[上里中内](?:帮我|给我|替我)?|帮我|给我|替我)(?:盯|监测|跟踪|追踪|监控).{2,}/u.test(action.trim()))
    const accepted=(create||softened||tableCard||feed||placedCollection||readingDesk||page||study||setup)&&acceptsObject&&!denied&&!inspection&&!readOnlyComponentDelivery(action)
    if (accepted) {
      const object = action.match(componentObject)
      targets.push(readingDesk || feed || setup || page ? 'workbench' : explicit?.target ?? (object && boardObject.test(object[0]) ? 'workbench' : 'component'))
      // “在当前看板创建一张图” adds a component. The existing board is the
      // destination of the affirmative verb, rather than an object to replace.
      if (scope === 'research' && explicit?.target === 'component') {
        const before = action.slice(0, explicit.index)
        if (/(?:在|向|往)(?:当前|这个|已有|现有|此)(?:的)?(?:研究)?(?:工作台|看板|画布|仪表盘)(?:上|里|中|内)?(?:直接|再|另外)?\s*$/u.test(before) &&
            !/(?:不|别|禁止|取消|停止|如果|假如|假设|曾经|刚才|之前|已经|说过|提到|[“「『"'])/u.test(before)) addsToCurrentBoard = true
      }
    }
    return accepted
  }).join('；')
  if ((!text && !shortBoardCard) || /(?:为什么|为何|如何|怎样|怎么|是否|能否|有没有|有无).{0,24}(?:创建|生成|建立|搭建|搭(?:一个|一套|一张|个|套|张)|制作|构建|规划|实现出来|还原出来|做[一二两三四五六七八九十百零\d]+\s*[个套张份组版]|建)/u.test(text)) return null
  if (/^(?:请|帮我|麻烦)?(?:继续|再)?(?:修复|修改|更新|编辑|调整|优化|完善|核对)(?:当前|现有|已有|原有|原来|这个|此)/u.test(request) && !/(?:另外|另行|同时|并).{0,8}(?:创建|新建|新增|生成|建立|搭建|搭(?:一个|一套|一张|个|套|张)|制作|做[一二两三四五六七八九十百零\d]+\s*[个套张份组版]|建)/u.test(text)) return null
  if (/(?:优化|调整|修复|解释|设计).{0,20}(?:组件生成|工作台生成|生成逻辑|生成规则|生成功能)/u.test(text)) return null
  if (!shortBoardCard && !addsToCurrentBoard && /(?:在|修改|更新|编辑|调整)(?:当前|现有|已有|这个|此)(?:的)?(?:工作台|研究台|分析台|速查台|监测台|观察台|监控台|监控面板|行情面板|数据面板|研究面板|运营面板|分析面板|画布|看板|仪表盘)/u.test(text) && !/(?:另(?:建|创建)|新(?:建|的)?(?:工作台|研究台|分析台|速查台|监测台|观察台|监控台|监控面板|行情面板|数据面板|研究面板|运营面板|分析面板|画布|看板|仪表盘))/u.test(text)) return null
  const board = targets.includes('workbench')
  const component = targets.includes('component') || /组件|卡片|表格|图表|蜡烛图|K\s*线|热力图|甘特图|研报列表|新闻列表|柱状图|折线图|散点图|明细表|数据表|可视化图|思维导图|组织架构图|关系图|流程图|\b(?:component|card|table|chart)\b/iu.test(text)
  // New canvas cards use the same host planning tool. Coding requests and
  // existing-board edits retain their original model controls and workflow.
  const framework = /\b(?:React|Vue|Svelte|SwiftUI|Angular|TSX|JSX)\b/iu.test(request)
  const sourceFile = /\.[cm]?[jt]sx?\b/iu.test(request)
  if ((framework && sourceFile) || /(?:组件|卡片).{0,12}(?:源码|源代码)/iu.test(request) || (!board && (framework || sourceFile))) return null
  if (!board && !component) return null
  const normalized = raw.trim().replace(/\s+/g, ' ')
  const types = [...new Set((normalized.match(/蜡烛图|K\s*线|热力图|甘特图|研报列表|新闻列表|柱状图|折线图|散点图|明细表|数据表|指标卡/gi) ?? []).map(value => value.replace(/\s+/g, '')))].slice(0, 6)
  return {kind:board?'workbench':'component',request:normalized,description:normalized.slice(0,100),types}
}
