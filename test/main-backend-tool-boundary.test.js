import {resolve} from 'node:path'
import {resolveConfig} from 'electron-vite'
import {build,normalizePath} from 'vite'
import {expect,it} from 'vitest'

it('keeps the backend tool SDK and its package-relative LLM metadata out of the Electron main process', async () => {
  const {config} = await resolveConfig({configFile:resolve('electron.vite.config.ts'),logLevel:'silent'},'build','production')
  const result = await build({...config.main,configFile:false,logLevel:'silent',build:{...config.main.build,write:false}})
  const chunks = [result].flat().flatMap(bundle => bundle.output).filter(file => file.type === 'chunk')
  expect(chunks.some(chunk => chunk.isEntry && chunk.facadeModuleId === normalizePath(resolve('src/main/index.ts')))).toBe(true)
  const dependencies = chunks.flatMap(chunk => [...Object.keys(chunk.modules),...chunk.imports,...chunk.dynamicImports])
  expect(dependencies.filter(id => /(?:^|\/)@deepseek-ai\/dsh-(?:tools|llm)(?:\/|$)/u.test(id))).toEqual([])
},30000)
