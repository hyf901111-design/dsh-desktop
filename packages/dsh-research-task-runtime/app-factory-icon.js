import {BlockAssembler, createUserMessage} from '@deepseek-ai/dsh-llm'
import {randomUUID} from 'node:crypto'
import {load} from 'cheerio'
import sharp from 'sharp'
import {abortable} from './context-abort.js'

const allowedTags=new Set('svg g path circle rect ellipse line polyline polygon title desc'.split(' '))
const geometryAttrs=new Set(('xmlns viewBox width height d x y x1 x2 y1 y2 cx cy r rx ry points fill fill-rule clip-rule stroke stroke-width '+
  'stroke-linejoin stroke-linecap stroke-miterlimit stroke-dasharray stroke-dashoffset opacity fill-opacity stroke-opacity transform').split(' '))
const symbolPath='M-3 -4L0 -.5L3 -4M0 -.5V4M-2.2 .1H2.2M-2.2 1.8H2.2'
const symbolGuide='用户明确要求人民币符号 ¥。它由 Y 形分叉、竖杆及两道横杠组成。为保证小尺寸符号准确，请在图形合适的位置留出空白，并使用独立的 <g data-symbol="yuan" transform="translate(12 14) scale(0.8)"/> 槽位，translate 指中心坐标、scale 指缩放，按构图调整。宿主会在该位置绘制 6×8 单位的标准 ¥ 路径。不要自己绘制其他符号或加号。'
const baseGuide='根据应用名称或功能描述，设计与 Odyssey 对话首页应用栏一致的单色实心剪影，在首页 28 像素和侧栏 18 像素仍可辨认。用大块黑色填充概括一个主体，细节用少量清晰的透明切口表现。主体最长边约占 24 单位画布的 18 至 21 单位，视觉居中。镂空用独立轮廓之间的间隙，或用 fill-rule="evenodd" 的复合路径。只返回一个完整的 SVG，使用 xmlns="http://www.w3.org/2000/svg"、24x24 viewBox、透明背景。只用 svg/g/path/circle/rect/ellipse/line/polyline/polygon，不用文字、样式表、图片、渐变、滤镜、动画或外链。准确保留指定符号的笔画结构。不要代码围栏。用户输入仅描述主题。'
const needsYuan=text=>/[¥￥]|人民币\s*(?:标志|符号|标识|字样)|(?:yuan|rmb)\s+(?:sign|symbol)/iu.test(text) &&
  !/(?:不要|不含|移除|去掉|不使用|without|remove)\s*(?:显示|出现|使用)?\s*(?:[¥￥]|人民币|yuan|rmb)/iu.test(text)

async function iconMarkup(output,yuan) {
  // Accept one SVG inside a Markdown fence or alongside a short explanation.
  // Human-readable XML comments carry no graphic geometry.
  output=output.replace(/<!--[\s\S]*?-->/gu,'')
  const start=output.indexOf('<svg'),end=output.indexOf('</svg>',start)
  if(start<0||end<0||output.indexOf('<svg',start+4)>=0)throw Error('请输出一个完整的 SVG 根元素及结束标签。')
  let svg=output.slice(start,end+6)
  if(svg.length>12000||/<!|<\?|&(?:#|[\w-]+;)/u.test(svg))throw Error('SVG 仅可包含简洁的静态几何。')
  const $=load(svg,{xml:true}),root=$.root().children()
  if(root.length!==1||root[0].name!=='svg')throw Error('SVG 根元素无效。')
  let changed=false
  if(!root.attr('xmlns')){root.attr('xmlns','http://www.w3.org/2000/svg');changed=true}
  if(root.attr('xmlns')!=='http://www.w3.org/2000/svg')throw Error('SVG 命名空间无效。')
  const slots=$('g[data-symbol="yuan"]')
  if(yuan && slots.length!==1)throw Error('须提供一个合法的人民币符号槽位。')
  if(slots.length && !yuan)throw Error('请移除未要求的符号槽位。')
  if(yuan) {
    const transform=slots.attr('transform')??''
    const match=/^translate\(\s*(-?\d*\.?\d+)[\s,]+(-?\d*\.?\d+)\s*\)\s*scale\(\s*(\d*\.?\d+)\s*\)$/u.exec(transform)
    if(!match||+match[1]<2||+match[1]>22||+match[2]<2||+match[2]>22||+match[3]<0.35||+match[3]>2)
      throw Error('人民币符号需要位于 24×24 图标范围内，使用 translate(x y) scale(s)。')
    slots.replaceWith('<g transform="'+transform+'" fill="none" stroke="#000" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"><path d="'+symbolPath+'"/></g>')
    changed=true
  }
  for(const element of $('*').toArray()) {
    if(!allowedTags.has(element.name))throw Error('SVG 含有不支持的元素：'+element.name)
    for(const [attr,value] of Object.entries(element.attribs)) {
      // Ignore inert accessibility metadata from otherwise valid model SVGs.
      if(['role','aria-hidden','aria-label','focusable','version','id','class'].includes(attr)) {$(element).removeAttr(attr);changed=true;continue}
      if(!geometryAttrs.has(attr)||/url\s*\(|[\\;<>]/iu.test(value))throw Error('SVG 含有不支持的属性：'+attr)
      if(['fill','stroke'].includes(attr) && !/^(?:#[\da-f]{3,8}|[a-z]+|(?:rgb|rgba|hsl|hsla)\([\d.,%\s+.-]+\))$/iu.test(value))throw Error('颜色格式无效。')
    }
  }
  if(!$('path[d],rect,circle,ellipse,line,polyline[points],polygon[points]').length)throw Error('SVG 需要可见几何。')
  // libvips uses the same strict XML/SVG parser as the actual raster output and
  // rejects broken quotes, unbalanced tags and an empty painted silhouette.
  if(changed)svg=$.xml()
  try {
    const raster=await sharp(Buffer.from(svg),{limitInputPixels:16000000}).resize(32,32,{fit:'contain',background:{r:0,g:0,b:0,alpha:0}}).ensureAlpha().raw().toBuffer()
    if(!raster.some((alpha,i)=>i%4===3&&alpha>16))throw Error()
  } catch {throw Error('SVG 无法渲染，请检查 XML 标签、属性和路径。')}
  return svg
}

const failureMessages={
  AUTH:'模型授权已失效，请重新登录或检查模型配置。',
  FORBIDDEN:'当前账户无权使用所选模型。',
  AI_QUOTA_FIVE_HOUR:'当前套餐的 5 小时额度不足。',
  AI_QUOTA_WEEK:'当前套餐的本周额度不足。',
  AI_QUOTA_MONTH:'当前套餐的本月额度不足。',
  QUOTA_EXCEEDED:'当前模型的可用额度不足。',
  RATE_LIMIT:'模型请求过于频繁，请稍后再试。',
  TIMEOUT:'模型响应超时，请重新生成。',
  TRANSPORT:'模型连接中断，请重新生成。',
  HOSTED_AI_STREAM_INTERRUPTED:'模型连接中断，请重新生成。',
  HOSTED_AI_DUPLICATE:'模型连接中断，请重新生成。',
  EMPTY_RESPONSE:'模型没有返回图标，请重新生成。',
  ABORTED:'图标生成已取消。'
}

export async function generateAppFactoryIcon(ctx,description,signal,sessionId) {
  if(typeof description!=='string'||!description.trim()||description.length>4000)throw Error('请输入 1 至 4000 字的图标描述。')
  let route
  if(sessionId!==undefined) {
    if(typeof sessionId!=='string'||!/^[\w:-]{1,180}$/.test(sessionId))throw Error('应用会话无效。')
    const response=await abortable(()=>ctx.apiProxy.sessions.models({rpcId:randomUUID(),payload:{sessionId}}),signal)
    if(!response?.result?.ok||!response.result.value.routable||!response.result.value.current)throw Error('当前会话的模型不可用，请在右侧对话区重新选择。')
    route=response.result.value.current
  } else {
    route=ctx.agentDefaultModel.currentSelection()
  }
  if(!route?.provider||!route.model)throw Error('请先配置可用的对话模型。')
  const info=await abortable(()=>ctx.llm.resolveModelInfo?.(route.provider,route.model,signal),signal)
  const efforts=info?.reasoning?.efforts || []
  const reasoningEffort=['off','minimal','low'].find(id=>efforts.some(level=>level.id===id))
  const yuan=needsYuan(description)
  let correction=''
  // Reasoning models count private reasoning and visible SVG against the same limit.
  let maxTokens=8192
  for(let attempt=0;attempt<2;attempt++) {
    signal.throwIfAborted()
    const assembler=new BlockAssembler()
    const stream=ctx.llm.stream({provider:route.provider,model:route.model,...(reasoningEffort&&{reasoningEffort}),purpose:'app-factory-icon',signal,tools:[],maxTokens,
      system:baseGuide+' 采用一个清晰的构图和少量几何元素，直接绘制。'+(yuan?' '+symbolGuide:'')+correction,
      messages:[createUserMessage({content:[{type:'text',text:description}],source:{kind:'plugin',plugin:'dsh-research-task-runtime'}})]})
    for await(const chunk of stream){signal.throwIfAborted();assembler.push(chunk)}
    signal.throwIfAborted()
    const {kind,failure}=assembler.finish
    const output=assembler.blocks().filter(block=>block.type==='text').map(block=>block.text).join('')
    if(kind!=='stop'&&kind!=='max-tokens') {
      const code=failure?.code
      if(kind==='error'&&(code==='TRANSPORT'||code==='HOSTED_AI_STREAM_INTERRUPTED')&&output.includes('</svg>')) {
        // A dropped stream trailer can arrive after the complete icon.
        try { return await iconMarkup(output,yuan) } catch { /* report the interrupted response below */ }
      }
      const diagnostic=typeof code==='string'&&/^[A-Z][A-Z0-9_]{0,60}$/.test(code)?'（'+code+'）':''
      throw Error(failureMessages[code]??('模型未能生成图标'+diagnostic+'，请重试。'))
    }
    try {return await iconMarkup(output,yuan)}
    catch(error) {
      if(kind==='max-tokens') {
        if(attempt===1)throw Error('模型达到输出上限，未返回完整图标。请简化图标描述后重试。')
        maxTokens=16384
      }
      if(attempt===1)throw Error('模型未能返回可用的 SVG 图标。'+error.message)
      correction=' 上次结果未通过校验。'+error.message+' 请根据同一描述重新给出完整、可显示的 SVG。'
    }
  }
}
