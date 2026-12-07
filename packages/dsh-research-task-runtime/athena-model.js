export const defaultAthenaModel = Object.freeze({ provider: 'ework-ark', model: 'deepseek-v4.1-flash' })

export function readAthenaModel(value) {
  if (value === undefined) return undefined
  const { provider, model } = value ?? {}
  const valid = id => typeof id === 'string' && id.length <= 512 && !!id.trim() && !/\p{Cc}/u.test(id)
  if (!valid(provider) || !valid(model)) throw Error('助手模型设置无效。')
  return { provider, model }
}
