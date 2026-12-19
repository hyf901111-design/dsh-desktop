import {readFile,readdir} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {expect,it} from 'vitest'

it('keeps global and chat search readable over light and dark messages and shows the matched line',async()=>{
  const pw=await import(process.env.PLAYWRIGHT_MODULE_PATH?pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href:'playwright')
  const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
    import {mountDesktopShellStyles} from './src/preload/shell-style'
    import {mountDesktopMenuMaterial} from './src/preload/desktop-menu-material'
    import {installBoardUiStyles} from './src/preload/research-board-dialogs'
    import {showSidebarSessionSearch} from './src/preload/sidebar-session-search'
    mountDesktopShellStyles(document)
    installBoardUiStyles(document)
    mountDesktopMenuMaterial(document)
    window.searchFixture=(chatOnly)=>showSidebarSessionSearch(document,{
      chatOnly,results:()=>[],subscribe:()=>()=>{},open:async()=>{},
      messaging:{open:async()=>{},search:async()=>({items:[{kind:'message',accountId:'a',id:'m',conversationId:'direct:b',title:'林明',snippet:'关于蓝莓提案，周三复盘。',createdAt:1000}]})}
    })
    `},bundle:true,write:false,loader:{'.css':'text'}})
  const dir='node_modules/@deepseek-ai/dsh-web-frontend/dist/assets/'
  const css=await readFile(dir+(await readdir(dir)).find(name=>/^index-.*\.css$/.test(name)),'utf8')
  const browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try{
    const page=await browser.newPage({viewport:{width:940,height:610}})
    page.setDefaultTimeout(4000)
    await page.setContent('<!doctype html><body><div style="position:fixed;inset:0;background:linear-gradient(to right,#fafafa 50%,#181818 50%)"></div></body>')
    await page.addStyleTag({content:css})
    await page.addScriptTag({content:bundle.outputFiles[0]!.text})
    for(const dark of [true,false]){
      await page.evaluate((dark:boolean)=>{
        document.body.toggleAttribute('data-ds-dark-theme',dark)
        ;(window as any).searchFixture(dark)
      },dark)
      const dialog=page.locator('dialog.srb-session-search[open]')
      const input=dialog.locator('input')
      await input.waitFor()
      const stats=await dialog.evaluate((el:HTMLElement)=>{
        const field=el.querySelector('input')!,placeholder=getComputedStyle(field,'::placeholder')
        const hint=getComputedStyle(el.querySelector('.srb-session-search-empty')!)
        const numbers=(s:string)=>s.match(/[\d.]+/g)!.map(Number)
        const bg=numbers(getComputedStyle(el).backgroundColor)
        const luminance=(rgb:number[])=>rgb.slice(0,3).reduce((sum,v,i)=>{
          const x=v/255
          return sum+([.2126,.7152,.0722][i]!*(x<.04045?x/12.92:((x+.055)/1.055)**2.4))
        },0)
        function contrast(style:CSSStyleDeclaration){
          const color=numbers(style.color),opacity=Number(style.opacity)*(color[3]??1)
          return Math.min(...[0,255].map(behind=>{
            const backdrop=bg.slice(0,3).map(x=>behind+(x-behind)*(bg[3]??1))
            const text=backdrop.map((v,i)=>v+(color[i]!-v)*opacity)
            const a=luminance(text),b=luminance(backdrop)
            return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)
          }))
        }
        return {size:parseFloat(getComputedStyle(field).fontSize),hint:parseFloat(hint.fontSize),
          placeholder:parseFloat(placeholder.fontSize),ratios:[getComputedStyle(field),placeholder,hint].map(contrast)}
      })
      const folder=process.env.SEARCH_REVIEW_OUTPUT
      if(folder)await page.screenshot({path:folder+'/search-'+(dark?'dark':'light')+'.png'})
      await input.fill('蓝莓')
      const row=dialog.locator('button[data-history-match]')
      await row.waitFor()
      if(folder)await page.screenshot({path:folder+'/hit-'+(dark?'dark':'light')+'.png'})
      const size=await row.evaluate((el:HTMLElement)=>{
        const row=el.getBoundingClientRect(),title=el.querySelector('span')!.getBoundingClientRect()
        const line=el.querySelector('small')!.getBoundingClientRect()
        return {height:row.height,line:line.height,separate:line.top>=title.bottom-1 && line.bottom<=row.bottom}
      })
      expect.soft(Math.min(...stats.ratios),JSON.stringify(stats)).toBeGreaterThanOrEqual(4.5)
      expect.soft(stats.size).toBeGreaterThanOrEqual(16)
      expect.soft(stats.placeholder).toBeGreaterThanOrEqual(15)
      expect.soft(stats.hint).toBeGreaterThanOrEqual(13)
      expect.soft(size.separate,JSON.stringify(size)).toBe(true)
      expect.soft(size.line).toBeGreaterThanOrEqual(18)
      expect.soft(await row.locator('mark').textContent()).toBe('蓝莓')
      await dialog.evaluate((node:HTMLDialogElement)=>node.close())
      await dialog.waitFor({state:'detached'})
    }
  }finally{await browser.close()}
})
