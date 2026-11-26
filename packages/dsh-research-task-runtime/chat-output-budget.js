// When a tokenizer is unavailable, allow roughly one token per three ASCII
// characters and more for multibyte text. Callers exclude image transport data.
export function availableChatOutput(contextWindow, requested, textBytes, textChars, messageCount, imageTokens = 0) {
  const estimatedText = Math.ceil((textBytes + (textBytes - textChars)) / 3)
  const margin = Math.min(4096, Math.ceil(contextWindow * 0.02))
  const available = contextWindow - estimatedText - messageCount * 24 - imageTokens - margin
  return Math.min(requested, Math.max(1, available))
}
