const prototypeOnly = /(?:先|只|仅|暂时)\s*(?:帮我|给我)?\s*(?:画(?!板|布)|绘制|起草|搭(?:建|个)?(?:低保真|高保真)?(?:原型|线框))|(?:不要|先不|暂不|不必|不用|别)\s*(?:现在|直接|先)?\s*(?:生成|构建|实现|开发|部署)[^，。；！？\n]{0,18}(?:应用|游戏|成品|预览)|\b(?:wireframe only|prototype only|(?:do not|don't|not yet)\s+(?:build|generate|implement|deploy)[^.,;!\n]{0,65}\b(?:app(?:lication)?|game|preview|code|website)\b)/iu
const sketchOutput = /(?:原型(?:草稿|图)?|线框(?:图|稿)?|草图|静态稿)(?:\s*(?:即可|就好|看看))?\s*$|\b(?:wireframe|mockup|sketch|prototype)(?:\s+only)?\s*$/iu
const drawOnBoard = /在(?:当前|现有|左侧|中间|中央|这个)?(?:的)?(?:原型)?画板(?:上|里|中)\s*(?:帮我|快速|先)?\s*(?:画|绘制|生成|起草|创建|设计|添加|修改)|(?:画|绘制|起草)[^，。；！？\n]{0,25}(?:到|在)(?:原型)?画板(?:上|里|中)/u
const build = /(?:生成|构建|创建|开发|实现|做成|转(?:成|为)|变成|制作)[^，。；！？\n]{0,30}(?:应用|软件|游戏|网页|网站|HTML|成品)|(?:生成|实现|做成|制作)[^，。；！？\n]{0,20}(?:可运行|可交互|可玩)|(?:构建|生成|实现)(?:应用)?预览|部署[^，。；！？\n]{0,24}(?:GitHub|仓库|项目)/iu
const buildEnglish = /\b(?:build|implement|create|generate|turn|convert|deploy)\b[^.!?;\n]{0,85}\b(?:app(?:lication)?|game|website|preview|html|github|repo(?:sitory)?)\b/iu

export function requestsFactoryPrototype(prompt: string): boolean {
  if (drawOnBoard.test(prompt)) return true
  return /(?:生成|画出|绘制|起草|创建|制作)[^，。；！？\n]{0,22}(?:可编辑的)?(?:应用)?(?:原型|线框)|\b(?:draw|sketch|generate|create)\s+(?:an?\s+)?(?:editable\s+)?(?:prototype|wireframe)\b/iu.test(prompt)
    && !requestsFactoryAppFromPrototype(prompt)
}

/** The board is the default destination. An app build needs an explicit request. */
export function requestsFactoryAppFromPrototype(prompt: string): boolean {
  if (prototypeOnly.test(prompt) || drawOnBoard.test(prompt)) return false
  return prompt.split(/[，。；！？,;!?.\n]+/u).some(part =>
    !sketchOutput.test(part) && (build.test(part) || buildEnglish.test(part)))
}
