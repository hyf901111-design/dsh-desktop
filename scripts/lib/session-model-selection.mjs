export function patchSessionModelSchema(source) {
  const schema = /((?:export )?const sessionSelectModelRequestSchema = ([\w$]+)\.object\(\{\s*)/
  if (!schema.test(source)) throw Error('Could not locate the session model selection schema')
  if (/sessionSelectModelRequestSchema = [\w$]+\.object\(\{\s*rememberDefault:/u.test(source)) return source
  return source.replace(schema, (_match, start, z) =>
    start + 'rememberDefault: ' + z + '.boolean().optional(),\n' + start.split('\n').at(-1))
}

export function patchSessionModelSelection(source) {
  const save = 'await defaults.saveDefaultModelSelection?.(selected);'
  const scoped = 'if (request.payload.rememberDefault !== false) ' + save
  if (source.includes(scoped)) return source
  if (!source.includes(save)) throw Error('Could not locate the default model setter')
  return source.replace(save, scoped)
}
