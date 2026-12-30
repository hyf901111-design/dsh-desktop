// A labeled creative brief can introduce a direct request. Keep ordinary prose,
// quoted instructions and aspect ratios in the original message intact.
export function imageBriefText(text) {
  return text.normalize('NFKC').trim()
    .replace(/^(?:[\p{L}\p{N} _-]{0,36}(?:执行|任务|需求|封面|海报|配图|brief|request|task)[\dA-Za-z_-]*)\s*:\s*/iu, '')
}

// An elliptical layout request in the image editor refers to the visible
// composition. Do not infer a document from the assistant's working directory.
export function canvasLayoutIntent(text) {
  const body = imageBriefText(text).replace(/“[^”]*”|「[^」]*」|"[^"]*"/gu, '…')
  if (/文档|表格|简历|文件|幻灯片|演示稿|报告|快评|网页|邮件|代码|文章|附件|工作簿|工作表|\b(?:word|excel|slides?|document|spreadsheet|files?|pptx?|docx?|xlsx?|pdf)\b/iu.test(body)) return
  // A short "tidy this poster" names the object, not the property to
  // change. Match the whole object in either order, never a request to
  // extract its copy, sort a set of files or make new artwork.
  const whole = /^(?:左侧|左边|当前|眼前|上面|这[个张幅份]?|整[个张幅]|此|的|宣传|活动|产品|品牌)*(?:海报|图片?|图像|模板|画面|封面|画稿|设计稿|作品|画布|画板|图层|元素|照片|宣传图|宣传页)$/u
  const tidyObject = body.split(/[，,。;；!！?？\n]/u).some(clause=>{
    const brief = clause.trim().replace(/^(?:(?:请你?|麻烦你?|帮我|给我|替我|能否|能不能|再|先|直接|重新|整体|把|将|对)\s*)+/u,'')
    if (/^(?:please\s+)?(?:tidy(?:\s+up)?|reorganize|straighten(?:\s+up)?)\s+(?:(?:this|the|my|current)\s+)*(?:poster|canvas|image|design|cover)(?:\s+up)?\.?$/iu.test(brief)) return true
    const parts = brief.replace(/\s+/gu,'').replace(/吧$/u,'').split(/(?:帮我|给我|请)?(?:再|重新|整体)?(?:整理|规整|重整|理一理|摆好|排好|排整齐|理顺)(?:一下|下|好)?/u)
    return parts.length===2 && (!parts[0] || !parts[1]) && whole.test(parts[0] || parts[1])
  })
  const layout = /排版|排布|排列|重排|版面|版式|布局|构图|间距|对齐|留白|边距|排一下|排一排|排得|排的|(?:整理|重整|摆好).{0,8}(?:画布|画板|图层|元素)|(?:画布|画板|图层|元素).{0,6}(?:整理|重整|摆好)|\b(?:layout|spacing|alignment|rearrange|reflow|realign|tidy up)\b/iu
  if (!tidyObject && !layout.test(body)) return
  if (/(?:提取|列出|列给我|整理成(?:文字|清单|列表))|(?:整理|梳理).{0,10}(?:画布|画板|图层|海报)[上中里的]*(?:文字|内容|文案)(?!的?(?:排版|对齐|间距))/u.test(body)) return 'discuss'
  if (/(?:别|不要|不用|无需|禁止)(?:再|先|直接|帮我|重新|动手)?(?:整理|调整|优化|重排|排版|改|动|执行)|(?:好不好|行不行|可以吗|好吗|吗|么)[。!！\s]*$/u.test(body)) return 'discuss'
  if (/建议|方案|思路|教程|解释|如何|怎么|为什么|觉得|是否|合适吗|只讨论|只分析|不要(?:动手|实际|执行|修改|调整|改图|排版|改动)|不(?:用|要|必)改[。!！,，\s]*$|先不|暂不|请勿|别改|[?？]|\b(?:how|suggest|explain|do not|don.t|advice)\b/iu.test(body)) return 'discuss'
  const direction=body.replace(/(布局|排版|版面|版式|构图|间距|留白|边距)(?:改成|改为|换成|调整为|换个)/gu,'$1调整')
  if (/生成|重新画|重绘|换(?:个|一张|掉|成)|替换|新建|做一|设计一|创建|修改文案|改成|改为|改写|删除|加上|\b(?:create|generate|replace|redraw)\b/iu.test(direction)) return
  const action = /^(?:(?:请你?|麻烦你?|能不能|能否|帮我|给我|把|将|对|再|重新|整体|一下|先|继续|直接|这个|这张|当前|整个|所有|的|上|里|中|下|画布|画板|图片|图像|模板|海报|图层|元素|文字|标题|版面|版式|排版|布局|构图|间距|边距|留白)\s*)*(?:整理|梳理|调整|优化|美化|改善|修改|重排|重做|重整|改进|对齐|排列|排布|排一下|排下|排一排|排得|排的|排版(?:一下|下|吧|$)|改一下|改下|调一下|调下)/u
  return tidyObject || direction.split(/[，,。;；!！\n]/u).some(part=>action.test(part.trim()) ||
    /^(?:please )?(?:rearrange|reflow|realign|tidy up|fix|improve|adjust|clean up|redo|optimize)\b/iu.test(part.trim())) ? 'edit' : 'discuss'
}

// View-only requests can include the visible scene even when no edit is
// authorized. No implicit file lookup, canvas history or unrelated uploads.
export function canvasReadIntent(text, automatic = false) {
  const body = imageBriefText(text).replace(/“[^”]*”|「[^」]*」|"[^"]*"/gu,'…')
  if (/文档|表格|文件|附件|目录|文件夹|网页|链接|上一张|另一张|其他会话|怎么(?:新建|创建|打开)|如何(?:新建|创建|打开)|不要(?:读取|看|使用)|不(?:用|要)参考|https?:\/\//iu.test(body)) return false
  const current = /画布|画板|图层|(?:这[个张幅份]?|左侧|左边|上面|当前|眼前|此|正在编辑).{0,9}(?:海报|图片?|图像|照片|模板|画面|封面|设计稿|作品|宣传页)|\b(?:canvas|this (?:poster|image|picture|design|cover))\b/iu
  const read = /看|读|分析|识别|检查|提取|整理|总结|评价|描述|概括|列出|列给|有哪些|什么|多少|几个|哪里|问题|建议|吗|[?？]|\b(?:read|see|look|review|describe|what|analy[sz]e|extract|check)\b/iu
  if (current.test(body)) return read.test(body) || canvasLayoutIntent(body)==='discuss'
  // The visible scope badge supplies the missing object in short follow-ups.
  // A new task, a supplied file or a request for external sources stays independent.
  return automatic && !/(?:换个话题|换成.{0,4}回答|切换到|切换至|联网|搜一下|搜索|查一下|查询|查找|知识库|浏览器|工作表|演示稿|PPT|视频|语音|从头生成|新建|(?:另|重新)做一|^(?:你好|嗨|谢谢|好的|收到|明白了|ok|thanks|hello)[。.！!\s]*$|\b(?:search|web|look up|new topic|new image|new poster)\b)/iu.test(body)
}

// Only a direct edit binds a writable canvas. Read-only references are separate.
export function imageFactoryNeedsCanvas(text, targeted = false, currentCanvas = false) {
  const layout = canvasLayoutIntent(text)
  if (layout) return layout === 'edit' && (targeted || currentCanvas)
  const brief = imageBriefText(text)
  const quotes=/“[^”]*”|「[^」]*」|『[^』]*』|‘[^’]*’|"[^"]*"/gu
  const breaks=/[。！？!?；;，,\n]|然后|接着|\bthen\b/iu
  const clauses = brief.replace(/〔图层 [0-9]+[:：][^〕]*〕/gu, '')
    .replace(quotes, quoted=>quoted.replace(new RegExp(breaks.source,'giu'),' ')).split(breaks)
  // A later instruction may admit an edit after discussion, or withdraw an earlier request.
  const deferred = clauses.findLastIndex(clause=>/(?:只(?:讨论|提问|给(?:出)?(?:建议|方案|思路))|(?:不要|不用|并不)实际(?:改|执行)|请勿(?:动手|修改|执行)|暂不动手|先不改图)|\b(?:just discuss|don.t (?:edit|change) (?:it|anything)|do not (?:edit|change) (?:it|anything))\b/iu.test(clause.replace(quotes,'')))
  const artwork = /图(?:片|像|标|形|画)?|照片|海报|插画|封面|配图|壁纸|背景|效果图|banner/iu
  const visualOutput = /\b(?:image|photo|picture|poster|illustration|banner|cover|icon|logo|background)s?\b/iu
  return clauses.slice(deferred+1).some(clause => {
    const instruction = clause.trim().replace(/^按(?:照)?(?:刚才|刚刚|之前|上面|这个|这套|讨论好?的|刚讨论的).{0,32}?(?:方案|构图|配色|风格|建议)\s*(?=(?:现在|请|直接|开始|生成|绘制|出图))/u, '')
    const request = instruction.replace(/^(?:(?:请(?:你)?|麻烦(?:你)?|能否|能不能|可不可以|可以|我(?:想要?|需要|希望你|要)|帮我|给我|替我|现在|立即|直接|接下来|开始|继续|重新|先|再)\s*)+/u, '')
      .replace(/^(?:(?:please|(?:can|could|would) you|help me|let's|now|go ahead and)\s+)+/iu, '')
    // Limiters narrow a specific edit. Keep “只看”, “只读” and “只讨论” intact.
    const edit = targeted || currentCanvas
      ? request.replace(/^(?:只|仅仅?|只需)\s*(?=把|将|修改|改|调整|替换|换|移动|删除|放大|缩小)/u, '')
      : request
    const output = edit.split(/(?:并且?|然后|\b(?:and|then)\b)/iu, 1)[0]
    const direction=output.replace(quotes,'…')
    const editCopy=(targeted||currentCanvas) && /^(?:(?:(?:把|将)\s*)?(?:海报|画板|画布|模板)?(?:里|上)?的?文案.{0,30}(?:改成|改为|换成|替换|删除)|(?:修改|编辑|替换)(?:一下|现有)?(?:海报|模板)?的?文案(?:里|中|上)的)/u.test(output)
    if (!editCopy && /文案|\bcopy\b/iu.test(direction)) return false
    if (/(?:提示词|教程|方案|思路|建议|步骤|如何|怎么|怎样|需要多久|要多长时间|的(?:时间|费用|价格|限制|步骤|流程)|是什么原理)|\b(?:prompt|tutorial|ideas?|suggestions?|instructions?|how to)\b/iu.test(direction)) return false
    if ((targeted || currentCanvas) && /怎么样|好不好|行不行|(?:适合|合适|可行|好看|可以)吗|要不要|是否应该/u.test(direction)) return false
    if (targeted && (editCopy || /^(?:修改|编辑|更改)(?:一下)?(?:当前)?(?:选中|引用)的?(?:主标题|副标题|标题|文字|文本|颜色|字号|图层)/u.test(output))) return true
    // Elliptical edits rely on a canvas already present for this conversation.
    if (currentCanvas && !/(?:怎么样|好不好|行不行|可行吗|合适吗|适合吗|你觉得|会不会|是否|有什么|好看吗|话题|聊天|回复|回答|模型|输入法|对话语言)|\b(?:topic of conversation|chat topic|reply|answer|language model)\b/iu.test(direction)) {
      if (/^(?:换成|换为|改成|改为|更改成|更改为|更换为|更换成|替换成|替换为|调整为|调整成|改换成)\s*[^\s。！？?]/u.test(output)) return true
      if (editCopy) return true
      const element=/^(?:(?:把|将)\s*)?(?:(?:这个|这张|当前|整张|整幅|整个|现有|原有)\s*)?(?:模板|主题|画板|画布|背景|布局|版式|配色|颜色|标题|副标题|字体|文字|图层|字号|色调|风格|底色)/u
      if (!/[?？]|吗|么|建议|讨论|不要|先不|只看|只读/u.test(direction) &&
          /^(?:把|将|让|给)?(?:这个|这张|当前|画面中|画布上|画板上|左侧|左边)?(?:的)?(?:主标题|副标题|标题|文字|正文|底图|背景|色块|标识|图标|图片|图层|字号|字体|logo|第.{1,3}行)(?:再|稍微|往|向|整体|都|的|[上下左右]){0,5}(?:挪|移动|移|调|加粗|变[大小]|大一?点|小一?点|缩小|放大|改[为成]|换[为成]|居中|去掉|删除|移除)/iu.test(output)) return true
      if (element.test(output) && /(?:换成|换为|改成|改为|换一下|改一下|替换|调整|改大|改小|放大|缩小|移到|移动|删除|去掉|居中|对齐)/u.test(output)) return true
      if (/^(?:更换|调整|替换|修改|重做|改变)(?:一下|整个|当前|这个|这张|画布的|模板的)?(?:配色|主题|版式|字体|字号|标题|背景色|色调|风格)/u.test(output)) return true
      if (/^(?:(?:change|switch|convert|adapt|turn|make) (?:it|this|its theme|the theme|the title|the layout|the colou?r scheme) (?:to|into|a |an )|retheme (?:it|this)\b)/iu.test(output)) return true
    }
    if (/^(?:生图|出图|去背景|抠图)/u.test(output)) return true
    if (/^(?:画|绘制)(?:出)?一(?:张|幅|个|只|条)/u.test(output) || /^draw\s/iu.test(output)) return true
    if (/^(?:生成|制作|创建|画|绘制|设计|做|弄|来|输出|修改|编辑|优化|调整|替换|重绘|重做|更换)/u.test(output) && artwork.test(output)) return true
    if (/^(?:把|将|给|为).*(?:换|改|调|移|删除|去掉|加上|替换|裁剪|重绘)/u.test(output) && (targeted || artwork.test(output))) return true
    if (targeted && /^(?:改|换|调|移|替换|缩放|放大|缩小|删除|去掉|加上|居中|对齐)/u.test(output)) return true
    return /^(?:generate|create|make|render|design|adapt|edit|retouch|recolor|crop|replace|remove)\s/iu.test(output) && (targeted || visualOutput.test(output))
  })
}

export function startsNewImage(prompt) {
  const text = imageBriefText(prompt).replace(/^(?:(?:现在|立即|直接|开始|请你|请|帮我)\s*)+/u, '')
  return /^(?:请(?:帮我)?|帮我)?\s*(?:(?:另|从头|从零)(?:生成|制作|设计|创建|做|画)\s*一[张幅]|(?:生成|制作|设计|创建|做|画)\s*一[张幅]\s*(?:全新的?|新的))/u.test(text) ||
    /^(?:please\s+)?(?:generate|create|make|draw|design)\s+a\s+(?:brand[- ]new|new)\s+(?:(?:square|landscape|portrait|\d+:\d+)\s+)?(?:image|poster|illustration|cover|graphic)\b/iu.test(text)
}
