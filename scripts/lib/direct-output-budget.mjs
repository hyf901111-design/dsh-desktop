import { availableChatOutput } from '../../packages/dsh-research-task-runtime/chat-output-budget.js'
import { ARK_PLAN_BASE, ARK_TEXT_MODELS } from '../../services/hosted-ai/ark-catalog.js'

// https://api-docs.deepseek.com/quick_start/pricing/
// https://github.com/deepseek-ai/awesome-deepseek-agent/blob/main/docs/pi_mono.md
function officialDeepSeekLimits(baseURL, id) {
  if (!/^https:\/\/api\.deepseek\.com(?:\/v1)?\/?$/i.test(baseURL)) return
  if (['deepseek-v4-pro','deepseek-flash','deepseek-v4-flash','deepseek-v4-flash-vision-exp'].includes(id)) {
    return { contextWindow:1000000, maxTokens:384000 }
  }
}

function negotiatedChatCapacity(declared, routeDefault, registry, official, fallback) {
  if (official === undefined) return declared ?? registry ?? routeDefault ?? fallback
  return Math.min(declared ?? routeDefault ?? official, official)
}

function replaceRequired(source, needle, replacement) {
  if (!source.includes(needle)) throw Error('Model output budget patch anchor missing: ' + needle)
  return source.replace(needle, replacement)
}

export function patchDeepSeekOutputBudget(source) {
  const marker = '/* sherlock:deepseek-output-budget:v1 */'
  if (source.includes(marker)) return source
  const schema = 'maxTokens: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER)'
  source = replaceRequired(source, schema + '.default(DEFAULT_MAX_TOKENS)', schema)
  const resolver = 'function resolveAdapterOptions(config, environment) {'
  source = replaceRequired(source, resolver, [marker, officialDeepSeekLimits.toString(), negotiatedChatCapacity.toString(),
    availableChatOutput.toString(), resolver].join('\n'))
  source = replaceRequired(source, 'maxTokens: config.maxTokens ?? 256e3,',
    'maxTokens: config.maxTokens ?? DEFAULT_MAX_TOKENS, useModelOutputDefault: config.maxTokens === void 0,')
  const limit = (entry, id) => `negotiatedChatCapacity(${entry}?.maxTokens, connection.useModelOutputDefault ? undefined : connection.maxTokens,
    undefined, officialDeepSeekLimits(connection.baseURL, ${id})?.maxTokens, connection.maxTokens)`
  source = replaceRequired(source, 'defaultMaxTokens: configured?.maxTokens ?? connection.maxTokens',
    'defaultMaxTokens: ' + limit('configured', 'model'))
  const wire = 'const body = serializeRequest(options, connection.defaults);'
  return replaceRequired(source, wire, wire + `
    const entry = connection.models.find(model => model.id === options.model);
    const contextWindow = entry?.contextWindow ?? connection.defaultContextWindow;
    const limit = ${limit('entry', 'options.model')};
    const prompt = JSON.stringify([body.messages, body.tools]);
    body.max_tokens = availableChatOutput(contextWindow, Math.min(options.maxTokens ?? limit, limit),
      new TextEncoder().encode(prompt).length, prompt.length, body.messages.length);`)
}

export function patchPiOutputBudget(source) {
  const marker = '/* sherlock:pi-output-budget:v1 */'
  const catalog = ARK_TEXT_MODELS.map(({id,contextWindow,maxOutputTokens}) => [id,{contextWindow,maxTokens:maxOutputTokens}])
  const limits = `const arkChatLimits = new Map(${JSON.stringify(catalog)});`
  if (source.includes(marker)) {
    const declaration = source.match(/^const arkChatLimits = new Map\([^\n]*\);$/m)?.[0]
    if (!declaration) throw Error('Patched model output budget is missing its Ark catalog')
    return source.replace(declaration, limits)
  }
  const resolver = 'function resolveRouteModels(request) {'
  source = replaceRequired(source, resolver, [marker, officialDeepSeekLimits.toString(), negotiatedChatCapacity.toString(), limits, resolver].join('\n'))
  for (const [field, constant, fallback] of [['defaultContextWindow','DEFAULT_CONTEXT_WINDOW',262144], ['defaultMaxTokens','DEFAULT_MAX_TOKENS',32768]]) {
    const schema = field + ': z.number().step(1).min(1)'
    source = replaceRequired(source, schema + '.default(' + constant + ')', schema)
    source = replaceRequired(source, field + ': source.' + field + ' ?? ' + fallback, field + ': source.' + field)
  }
  source = replaceRequired(source, 'const contextWindow = entry.contextWindow ?? base?.contextWindow ?? request.defaultContextWindow;',
    `const endpoint = baseUrl.replace(/\\/$/, '');
    const official = endpoint === ${JSON.stringify(ARK_PLAN_BASE)} ? arkChatLimits.get(entry.id) : officialDeepSeekLimits(endpoint, entry.id);
    const contextWindow = negotiatedChatCapacity(entry.contextWindow, request.defaultContextWindow, base?.contextWindow, official?.contextWindow, DEFAULT_CONTEXT_WINDOW);`)
  source = replaceRequired(source, 'const maxTokens = entry.maxTokens ?? base?.maxTokens ?? request.defaultMaxTokens;',
    'const maxTokens = negotiatedChatCapacity(entry.maxTokens, request.defaultMaxTokens, base?.maxTokens, official?.maxTokens, DEFAULT_MAX_TOKENS);')
  source = replaceRequired(source, 'configuredMaxTokens.set(entry.id, entry.maxTokens)', 'configuredMaxTokens.set(entry.id, maxTokens)')
  const compat = 'resolveModelCompat(provider, entry, request.compat, base, api)'
  source = replaceRequired(source, '...'+compat, '...wireCompat')
  const explicit = 'if (entry.maxTokens !== void 0) configuredMaxTokens.set(entry.id, maxTokens);'
  source = replaceRequired(source, explicit, explicit+`
    const wireCompat = ${compat};
    if (official && api === "openai-completions") wireCompat.compat = { ...base?.compat, ...wireCompat.compat, maxTokensField: "max_tokens" };`)
  const option = '...options.maxTokens === void 0 ? {} : { maxTokens: options.maxTokens },'
  return replaceRequired(source, option, '...options.maxTokens === void 0 ? {} : { maxTokens: Math.min(options.maxTokens, model.maxTokens) },')
}
