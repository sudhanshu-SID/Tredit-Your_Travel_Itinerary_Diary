import { test, expect } from '@playwright/test'

test.use({viewport:{width:390,height:844}})

test.beforeEach(async ({context})=>{
  await context.route('**/api/public/**',route=>route.fulfill({json:{items:[],more:false}}))
  await context.route(url=>url.hostname!=='127.0.0.1',route=>route.abort())
})

test('mobile startup shows public home while sign-in is unreachable',async ({page})=>{
  await page.goto('/')
  await expect(page.getByPlaceholder('Where to next?')).toBeVisible()
  await page.goto('/profile')
  await expect(page.getByText('Connecting to sign in…')).toBeVisible()
  await expect(page.getByRole('button',{name:'Reload Tredit'})).toBeVisible({timeout:11000})
})

test('mobile startup reopens installed app without waiting for a stalled document request',async ({page,context})=>{
  await page.goto('/')
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller))
  await context.route('**/explore',()=>new Promise(()=>{}))
  const second=await context.newPage()
  await second.goto('/explore',{waitUntil:'domcontentloaded',timeout:5000})
  await expect(second.locator('main.explore-page')).toBeVisible()
})

test('mobile startup refresh checks for new HTML and keeps a working offline fallback',async ({page,context})=>{
  await page.goto('/')
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller))
  const url=page.url()
  await context.route(url,route=>route.fulfill({contentType:'text/html',body:'<h1>New release</h1>'}))
  await page.reload()
  await expect(page.getByRole('heading',{name:'New release'})).toBeVisible()
  await context.unroute(url)
  await context.route(url,()=>new Promise(()=>{}))
  await page.reload({waitUntil:'domcontentloaded',timeout:5000})
  await expect(page.getByPlaceholder('Where to next?')).toBeVisible()
})

test('mobile startup respects pending sign-out with a remembered account',async ({page})=>{
  await page.addInitScript(()=>{
    localStorage.setItem('tredit-offline-account','offline-traveller')
    localStorage.setItem('tredit-signout-pending','1')
  })
  await page.goto('/profile')
  await expect(page.getByText(/Your local diary is locked/)).toBeVisible()
  await expect(page.getByText('Open saved diary offline')).toHaveCount(0)
})
