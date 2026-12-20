// Numbers in a layout (page count, font size, list bullets) aren't
// evidence for real appointments, offers or contact information. Compare
// whole, unit-bearing spans against visible source copy, never a substring.
const claims =
  /(?:[0-9]{4}年)?[零〇一二两三四五六七八九十\d]{1,3}月[一二三四五六七八九十\d]{1,3}[日号]|(?<!\d)\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(?!\d)|(?:早上|上午|中午|下午|晚上|凌晨)?\d{1,2}:\d{2}(?::\d{2})?|(?:早上|上午|中午|下午|晚上|凌晨)[一二两三四五六七八九十\d]{1,3}[点时](?:半|[一二三四五六七八九十\d]{1,3}分)?|(?<!第)[一二两三四五六七八九十\d]{1,3}点(?:半|钟|[一二三四五六七八九十\d]{1,3}分|(?=起|至|到|前|后|开始|结束|集合))|(?<![\d.])[+-]?\d+(?:\.\d+)?(?:%|万?元|美元|欧元)|(?<!\d)(?:\+?\d{1,3}-?)?(?:\d{3,4}-)?\d{7,11}(?!\d)|[a-z0-9_.+-]+@[a-z0-9.-]+\.[a-z]{2,}|https?:\/\/[^\s，。；]+/giu
const details =
  /(?:^|[\n，。；,;])(?:具体|活动|会议|集合|签到)?(?:地点|地址|联系方式|联系人|电话|费用)\s*[:：]\s*([^，。；,;\n]{2,72})/gu

function facts(text: string) {
  const normalized = text.normalize('NFKC').replace(/[ \t]/gu, '')
  const result: string[] = normalized.match(claims) ?? []
  for (const item of normalized.matchAll(details)) {
    const value = item[1]!.trim()
    if (!/^(?:另行通知|待[确补定填]|尚未|暂未|未提供|未确定|未说明|未指定|请[补填确])/.test(value)) result.push(value)
  }
  return result
}

export function unsupportedSlideFacts(instruction: string, fields: string[], pages: string[]) {
  const available = new Set([instruction, ...fields].flatMap(facts))
  return pages.some((text) => facts(text).some((f) => !available.has(f)))
}
