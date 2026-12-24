// Normalize just the name and the motion of an explicit pointer. Do not
// remove any other words: a qualifier like 刚才, a veto or an owner must
// stay visible to each complete-utterance parser.
export function pointingWords(text: string) {
  return text.replace(
    /(?:鼠标指针|鼠标光标|鼠标|光标|指针)(?:现在|正好|目前|正在|正)?(?:所指[向到]?|指[向着到]|停留在|停[着在]|悬停在?|悬在|放在)(?=的|[这那]|一个|按钮|控件|图标|入口|开关|标签|页签|选项|搜索框|下拉|筛选|$)/gu,
    '鼠标指着',
  )
}

// In colloquial speech the verb and its polite preface may also follow
// the control. Accept only a click, never a question or an unnamed ‘这个’.
export function pointingClick(input: string) {
  if (!/(?:鼠标|指针|光标)/u.test(input)) return false
  const phrase = pointingWords(input)
    .replace(/^(?:(?:来|好[的了]?|嗯|那|现在|接下来|再|就|请你?|麻烦你?|帮我|给我|替我|你|在客户端|客户端),?){0,5}/u,'')
    .replace(/,?(?:谢谢你?|吧|就行了?)[。!.]?$|,$/u,'')
  const match = /^(?:点击|点按|按下|按|点)(?:一下|下)?,?(.+)$/u.exec(phrase) ??
    /^(?:把|将)?(.+?),?(?:请你?|麻烦你?|帮我|给我|替我)?(?:点一下|按一下|点下|按下)$/u.exec(phrase)
  return !!match && /^(?:我|我的)?鼠标指着的?(?:这|那)?(?:一?个)?(?:按钮|控件|图标|入口|开关|选项卡?|页签|标签页?)?$/u.test(match[1]!)
}
