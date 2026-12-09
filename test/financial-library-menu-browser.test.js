import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
const require=createRequire(import.meta.url)
const {FinancialLibrary,financialCanvasBounds,financialPopoverPosition}=require('../scripts/lib/financial-widget-client.mjs')
const {CustomLibrarySection,customLibraryRequest,customLibraryError}=require('../scripts/lib/custom-component-library.mjs')

it('opens categorized library items beside their parent and supports mouse, keyboard and narrow windows', async () => {
 const pw=await import(process.env.PLAYWRIGHT_MODULE_PATH?pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href:'playwright')
 const browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
 try{
  const page=await browser.newPage({viewport:{width:1200,height:720}})
  page.setDefaultTimeout(3500)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.setContent('<main data-ework-grid><div id="host"></div></main>')
  const styles=await Promise.all(['research-grid-workbench.css','financial-widget.css','custom-component-library.css'].map(name=>readFile('scripts/lib/'+name,'utf8')))
  await page.addStyleTag({content:styles.join('\n')+'body{margin:0} main{height:100vh} #host{position:fixed;left:26%;bottom:40px}'})
  const fixture=await build({stdin:{resolveDir:process.cwd(),contents:`
   import * as react from 'react'
   import * as react_dom from 'react-dom'
   import * as react_jsx_runtime from 'react/jsx-runtime'
   import {createRoot} from 'react-dom/client'
   import {componentLibraryBuiltins,componentLibraryMenuCategories} from './packages/dsh-research-task-runtime/component-library-catalog.js'
   import {financialWidgetDefaults} from './packages/dsh-research-task-runtime/financial-widget-contract.js'
   const financialCanvasBounds=${financialCanvasBounds.toString()}
   const financialPopoverPosition=${financialPopoverPosition.toString()}
   const useWorkbenchLocale=()=>{},workbenchText=value=>value,useCustomLibraryFeedback=()=>null,sherlockShared=()=>false
   const FinancialLibraryIcon=()=>null,revealWorkbenchNode=()=>{}
   const customLibraryRequest=${customLibraryRequest.toString()}
   const customLibraryError=${customLibraryError.toString()}
   const CustomLibrarySection=${CustomLibrarySection.toString()}
   window.savedComponents=[]
   window.dshDesktop={componentLibrary:{request:async ({action})=>action==='list'?window.savedComponents:undefined}}
   const FinancialLibrary=${FinancialLibrary.toString()}
   const workspace={createFinancialWidget:widget=>{document.body.dataset.placed=widget;return {id:widget}},updateSelection(){}}
   const rootRef={current:document.querySelector('main')}
   createRoot(document.querySelector('#host')).render(react.createElement(FinancialLibrary,{rootRef,workspace,sessionId:'qa'}))
  `},bundle:true,write:false,format:'iife',define:{'process.env.NODE_ENV':'"production"'}})
  await page.addScriptTag({content:fixture.outputFiles[0].text})
  const trigger=page.locator('[data-financial-library]')
  await trigger.click()
  const parent=page.getByRole('menu',{name:'组件库'}),row=parent.getByRole('menuitem',{name:'资讯与研报'})
  await row.hover()
  const submenu=page.getByRole('menu',{name:'资讯与研报'}),reports=submenu.getByRole('menuitem',{name:'看研报'})
  await reports.waitFor()
  const left=await parent.boundingBox(),right=await submenu.boundingBox()
  expect(right.x).toBeGreaterThanOrEqual(left.x+left.width-2)
  await reports.click()
  expect(await page.locator('body').getAttribute('data-placed')).toBe('research-reports')
  expect(await trigger.evaluate(el=>el===document.activeElement)).toBe(true)
  await page.keyboard.press('Enter')
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowRight')
  const financials=page.getByRole('menu',{name:'公司财务'})
  await expect.poll(()=>financials.getByRole('menuitem',{name:'财务摘要'}).evaluate(el=>el===document.activeElement)).toBe(true)
  await page.keyboard.press('End')
  const filings=financials.getByRole('menuitem',{name:'看财报'})
  expect(await filings.evaluate(el=>el===document.activeElement)).toBe(true)
  await page.keyboard.press('Escape')
  expect(await financials.count()).toBe(0)
  expect(await parent.getByRole('menuitem',{name:'公司财务'}).evaluate(el=>el===document.activeElement)).toBe(true)
  await page.keyboard.press('Escape')
  expect(await parent.count()).toBe(0)
  await trigger.click()
  const custom=parent.getByRole('menuitem',{name:'自定义',exact:true})
  const customItems=page.getByRole('menu',{name:'自定义',exact:true})
  await custom.hover()
  await expect.poll(()=>customItems.getByRole('status').textContent()).toBe('暂无自定义组件')
  const customBox=await customItems.boundingBox(),categoryBox=await parent.boundingBox()
  expect(customBox.x).toBeGreaterThanOrEqual(categoryBox.x+categoryBox.width-2)
  expect(await parent.locator('[data-custom-library], [role=separator]').count()).toBe(0)
  await page.evaluate(()=>{
   window.savedComponents=[{id:'saved',name:'估值输入 · 贵州茅台'}]
   window.dispatchEvent(new Event('ework-component-library-changed'))
  })
  const saved=customItems.getByRole('menuitem',{name:'估值输入 · 贵州茅台'})
  await saved.hover()
  expect(await custom.getAttribute('aria-expanded')).toBe('true')
  await customItems.getByRole('button',{name:/自定义组件更多操作/}).click()
  const actions=page.getByRole('menu',{name:'自定义组件操作'})
  await actions.getByRole('menuitem',{name:'重命名'}).waitFor()
  await page.keyboard.press('Escape')
  expect(await actions.count()).toBe(0)
  await page.keyboard.press('Escape')
  expect(await customItems.count()).toBe(0)
  await page.keyboard.press('Escape')
  expect(await parent.count()).toBe(0)

  await page.setViewportSize({width:380,height:500})
  await trigger.click()
  await parent.getByRole('menuitem',{name:'公司财务'}).hover()
  await financials.getByRole('menuitem',{name:'返回组件分类'}).waitFor()
  const narrow=await financials.boundingBox()
  expect(narrow.x).toBeGreaterThanOrEqual(8)
  expect(narrow.x+narrow.width).toBeLessThanOrEqual(372)
  await financials.getByRole('menuitem',{name:'返回组件分类'}).click()
  expect(await financials.count()).toBe(0)
  expect(errors).toEqual([])
 }finally{await browser.close()}
},20000)
