const maxStreamBytes = 2_000_000

export async function readFactoryAiStream(response: Response): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) throw Error('托管模型没有返回文本。')
  const decoder = new TextDecoder()
  let buffer = '', output = '', bytes = 0, complete = false
  const consume = (line: string) => {
    if (!line.startsWith('data:')) return
    const data = line.slice(5).trim()
    if (data === '[DONE]') { complete = true; return }
    const event = JSON.parse(data)
    if (event?.error) throw Error('托管模型未能完成本次请求。')
    const text = event?.choices?.[0]?.delta?.content
    if (typeof text === 'string') output += text
  }
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxStreamBytes) throw Error('托管模型返回的内容过长。')
      const lines = (buffer + decoder.decode(value, { stream: true })).split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) consume(line)
    }
    consume(buffer + decoder.decode())
    if (!complete || !output.trim()) throw Error('托管模型没有返回完整的文本。')
    return output.trim()
  } finally {
    await reader.cancel().catch(() => {})
  }
}
