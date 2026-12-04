import { ARK_PLAN_BASE } from './ark-catalog.js'

const planModel = 'doubao-embedding-vision'
const model = 'doubao-embedding-vision-251215'
const dimensions = 1024

export function embeddingKey(env, accountId) {
  const allowed = (env.ARK_EMBEDDING_ACCOUNT_IDS ?? '').split(',').map(id => id.trim())
  const key = env.ARK_AGENT_PLAN_KEY?.trim()
  if (env.ARK_ENABLE_EMBEDDINGS === 'true' && allowed.includes(accountId) && key && !/[\r\n]/u.test(key)) return key
}

export function embeddingTexts(value) {
  if (!Array.isArray(value?.texts) || Object.keys(value).length !== 1 ||
      value.texts.length < 2 || value.texts.length > 6 ||
      !value.texts.every(text => typeof text === 'string' && text.trim() && text.length <= 900)) {
    throw Error('Invalid embedding batch')
  }
  return value.texts
}

export async function embedDocuments(send, key, texts, requestSignal, readJson) {
  const controller = new AbortController()
  const signal = AbortSignal.any([requestSignal, controller.signal, AbortSignal.timeout(2200)])
  try {
    return { model, vectors: await Promise.all(texts.map(async (text, index) => {
      const instructions = index === 0
        ? 'Target_modality: text.\nInstruction:Retrieve text passages relevant to the search query.\nQuery:'
        : 'Target_modality: text.\nInstruction:Compress the text into one word.\nQuery:'
      const response = await send(ARK_PLAN_BASE + '/embeddings/multimodal', {
        method: 'POST', redirect: 'manual', signal,
        headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify({ model: planModel, dimensions, instructions, encoding_format: 'float', input: [{ type: 'text', text }] })
      })
      if (!response.ok) { await response.body?.cancel(); throw Error('Ark embeddings unavailable') }
      const vector = (await readJson(response, 70_000))?.data?.embedding
      if (!Array.isArray(vector) || vector.length !== dimensions || !vector.every(Number.isFinite)) {
        throw Error('Invalid Ark embedding')
      }
      return vector
    })) }
  } finally { controller.abort() }
}
