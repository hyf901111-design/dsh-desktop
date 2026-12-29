// A metric has room for roughly 40 Latin or 20 full-width characters.
// Saved host cards contain escaped text. Count each emitted entity once
// without decoding or reinserting any markup into the card.
export function foldMetricDetail(detail, escaped = false) {
  if (!detail) return false
  const text = escaped ? detail.replace(/&(?:amp|lt|gt|quot|#39);/g, '.') : detail
  let width = 0
  for (const char of text) {
    if (/[\p{Mark}\u200d]/u.test(char)) continue
    width += /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff01-\uff60]/u.test(char) ? 2 : 1
    if (width > 40) return true
  }
  return false
}
