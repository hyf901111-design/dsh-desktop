import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { createTheaterPicker, RESEARCH_COMPONENT_THEME_CSS, researchComponentTypographyCss } from '../packages/dsh-research-task-runtime/html-artifact.js'
import { financialWidgetDefinitions } from './lib/financial-widget-client.mjs'
import { calendarToolDefinitions } from './lib/calendar-tool-client.mjs'
import { homeWorkbenchStudyCss, homeWorkbenchStudyDefinitions } from './lib/home-workbench-study.mjs'
import { ResearchContainerChart, ResearchInteractiveTable } from './lib/research-native-interactivity.mjs'

// This preload is only installed in the hidden, isolated projection window.
// A component running in either sandboxed child frame has no access to it.
export const boardPreload = `
const {contextBridge, ipcRenderer} = require('electron')
if (process.isMainFrame) contextBridge.exposeInMainWorld('theater', {
  request: (index, query) => ipcRenderer.invoke('theater:board', index, query)
})
`

export async function renderTheaterBoard() {
  const renderer = await readFile(new URL('./lib/theater-board.jsx', import.meta.url), 'utf8')
  const sheet = await readFile(new URL('./lib/theater-board.css', import.meta.url), 'utf8')
  const calendar = await readFile(new URL('./lib/calendar-tool.css', import.meta.url), 'utf8')
  const client = await readFile('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')
  const from = client.indexOf('function ResearchTableCell(')
  const to = client.indexOf('function ResearchInteractiveTable(', from)
  if (from < 0 || to < from) throw Error('Missing Research table renderer')
  // Reuse the installed component definitions, not a second charting library.
  const contents = [
    client.slice(from, to), ResearchContainerChart.toString(), ResearchInteractiveTable.toString(),
    financialWidgetDefinitions().definitions, homeWorkbenchStudyDefinitions(), calendarToolDefinitions(true),
    createTheaterPicker.toString(), renderer,
  ].join('\n')
  const result = await build({
    stdin: { contents, resolveDir: process.cwd(), loader: 'jsx' },
    platform: 'browser', target: 'chrome130', bundle: true, write: false, format: 'iife',
    minify: true, legalComments: 'inline', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
    logOverride: { 'duplicate-object-key': 'silent' },
  })
  const css = [RESEARCH_COMPONENT_THEME_CSS, researchComponentTypographyCss('.native', { notoFont: 'runtime' }),
    homeWorkbenchStudyCss(), calendar, sheet].join('\n')
  // The bundle is static. Board titles, data and HTML never enter this template.
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${css}</style></head>
    <body><main></main><script>${result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script></body></html>`
}
