import {expect,it} from 'vitest'
import {writeFile} from 'node:fs/promises'
import {createExploreBrowserFixture} from './helpers/explore-menu-browser-fixture'

const {evidence,fixture,open,uiExpect}=createExploreBrowserFixture()

it.each([false,true])('opens sign-in directly from Explore after logout and matches the close controls, dark=%s',async dark=>{
 const {page,errors,close}=await fixture({dark})
 try {
  await open(page)
  const explore=page.locator('dialog.odyssey-explore')
  const account=explore.locator('.odyssey-explore-account')
  await account.click()
  await explore.getByRole('menuitem',{name:'退出登录',exact:true}).click()
  await uiExpect(explore).not.toBeVisible()
  await open(page)

  const styleOf=async(button:any)=>button.evaluate((node:HTMLButtonElement)=>{
   const style=getComputedStyle(node)
   return [style.width,style.height,style.border,style.borderRadius,style.backgroundColor,style.color,
    node.querySelector('svg path')?.getAttribute('d')]
  })
  const exploreClose=explore.getByRole('button',{name:'关闭探索'})
  const restingStyle=await styleOf(exploreClose)
  await exploreClose.hover()
  const hoveredStyle=await styleOf(exploreClose)
  await account.click()

  const auth=page.locator('dialog.sherlock-auth-dialog')
  await uiExpect(auth).toBeVisible({timeout:1500})
  await uiExpect(explore).not.toBeVisible()
  await uiExpect(page.locator('.sherlock-account-menu')).toHaveCount(0)
  await uiExpect(auth.locator('input[name=username]')).toBeFocused()
  expect(await account.getAttribute('aria-haspopup')).toBe('dialog')
  expect(await account.locator('img').count()).toBe(0)
  const authClose=auth.getByRole('button',{name:'关闭登录'})
  expect(await styleOf(authClose)).toEqual(restingStyle)
  await authClose.hover()
  expect(await styleOf(authClose)).toEqual(hoveredStyle)
  await authClose.click()
  await uiExpect(auth).not.toBeVisible()
  expect(errors).toEqual([])
 }finally{await close()}
},15000)

it.each([false,true])('follows the live client theme while the Explore account popover stays open, initially dark=%s',async initialDark=>{
 const f=await fixture({dark:initialDark});try{
  await open(f.page)
  const dialog=f.page.locator('dialog.odyssey-explore'),anchor=dialog.locator('.odyssey-explore-account')
  await anchor.click()
  const menu=dialog.getByRole('menu'),copy=menu.getByRole('menuitem',{name:'复制用户 ID',exact:true})
  await uiExpect(copy).toBeEnabled()
  const samples=[]
  for(const dark of [initialDark,!initialDark,initialDark]){
   await f.page.evaluate((dark:boolean)=>document.body.toggleAttribute('data-ds-dark-theme',dark),dark)
   await uiExpect(menu).toBeVisible()
   const material=await menu.evaluate((node:HTMLElement)=>{
    const css=getComputedStyle(node),row=node.querySelector<HTMLElement>('.odyssey-explore-account-id')!,icon=node.querySelector<SVGPathElement>('svg path')!,divider=node.querySelector<HTMLElement>('.odyssey-explore-account-divider')!,bounds=node.getBoundingClientRect()
    const glyphs=[...node.querySelectorAll('svg')]
    const iconColumns=[node.querySelector('.odyssey-explore-account-login svg'),row.parentElement!.querySelector('svg')]
      .map(glyph=>glyph?.getBoundingClientRect().x??-1)
    return{open:node.matches(':popover-open'),background:css.backgroundColor,color:css.color,border:css.borderColor,blur:css.backdropFilter,radius:css.borderRadius,width:bounds.width,height:bounds.height,muted:getComputedStyle(row).color,icon:getComputedStyle(icon).fill,divider:getComputedStyle(divider,'::after').backgroundColor,
      filled:glyphs.every(glyph=>glyph.querySelectorAll('[stroke]:not([stroke=none])').length===0&&getComputedStyle(glyph).fill===getComputedStyle(glyph).color),
      columnsAligned:iconColumns[0]===iconColumns[1]}
   })
   expect(material).toEqual({open:true,background:dark?'rgba(43, 43, 43, 0.68)':'rgba(255, 255, 255, 0.78)',color:dark?'rgb(229, 229, 229)':'rgb(37, 37, 37)',border:dark?'rgba(255, 255, 255, 0.1)':'rgba(0, 0, 0, 0.1)',blur:'blur(18px)',radius:'16px',width:224,height:152,muted:dark?'rgb(153, 153, 153)':'rgb(125, 125, 125)',icon:dark?'rgb(153, 153, 153)':'rgb(125, 125, 125)',divider:dark?'rgba(255, 255, 255, 0.1)':'rgba(0, 0, 0, 0.1)',filled:true,columnsAligned:true})
   const logout=menu.getByRole('menuitem',{name:'退出登录',exact:true})
   await logout.hover()
   expect(await logout.evaluate((node:HTMLElement)=>getComputedStyle(node).backgroundColor)).toBe(dark?'rgba(255, 255, 255, 0.075)':'rgba(0, 0, 0, 0.055)')
   await copy.click();await uiExpect(menu).toContainText('已复制')
   const hint=menu.locator('.odyssey-explore-account-copy-feedback')
   expect(await hint.evaluate((node:HTMLElement)=>getComputedStyle(node).backgroundColor)).toBe(material.background)
   await menu.screenshot({path:evidence+`/account-live-theme-${initialDark}-${dark}.png`})
   samples.push({dark,...material})
  }
  await writeFile(evidence+`/account-live-theme-${initialDark}.json`,JSON.stringify(samples,null,2))
  await f.page.evaluate(()=>document.documentElement.dataset.odysseyLocale='en')
  await uiExpect(menu.getByRole('menuitem',{name:'Copy user ID',exact:true})).toBeEnabled()
  await uiExpect(menu).toContainText('User ID: 1234567890')
  await dialog.click({position:{x:8,y:400}})
  await uiExpect(menu).not.toBeVisible();await uiExpect(dialog).toBeVisible()
  expect(f.errors).toEqual([])
 }finally{await f.close()}
},20000)
