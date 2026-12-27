import {test,expect} from '@playwright/test'

test('account opening exposes loading and recovery and invalid planning forms keep focus and input',async({page})=>{
  const origin='http://127.0.0.1:4178'
  const account='journey-recovery-fixture'
  let attempts=0
  let releaseFirst
  const firstResponse=new Promise(resolve=>{releaseFirst=resolve})
  await page.route(url=>url.origin!==origin,route=>route.abort())
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/api/profile')return route.fulfill({status:204})
    if(path==='/api/session'){
      attempts++
      if(attempts===1){await firstResponse;return route.fulfill({status:503,json:{error:'Service temporarily unavailable. Try again.'}})}
      return route.fulfill({json:{viewerId:account,paging:true,trips:[],onboardingComplete:true,score:0,unreadHelpful:0}})
    }
    if(path==='/api/catalog'||path==='/api/discovery/saved/ids')return route.fulfill({json:[]})
    return route.fulfill({status:404,json:{error:'Fixture unavailable'}})
  })
  await page.setViewportSize({width:390,height:844})
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.goto('/e2e/moderation.fixture.html?view=journey&account='+account)
  await expect(page.getByRole('status').filter({hasText:'Opening your diary'})).toBeVisible()
  releaseFirst()
  await expect(page.getByRole('alert')).toContainText('Service temporarily unavailable.')
  await expect(page.getByRole('button',{name:'Retry'})).toBeEnabled()
  await page.getByRole('button',{name:'Retry'}).click()
  await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeVisible()
  expect(attempts).toBe(2)
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link',{name:'Skip to content'})).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()
  await page.getByRole('link',{name:'Plan a trip',exact:true}).first().click()
  await expect(page.getByRole('heading',{name:'Plan a trip',exact:true})).toBeVisible()
  await page.getByLabel('Trip name').fill('Unfinished recovery plan')
  await page.getByLabel('Destination').fill('Goa')
  await page.getByLabel('Duration (days)').fill('0')
  await expect(page.getByRole('button',{name:'Create plan'})).toBeDisabled()
  await page.getByRole('button',{name:'Discard draft',exact:true}).click()
  const dialog=page.getByRole('dialog',{name:'Discard this plan draft?'})
  await expect(dialog.getByRole('button',{name:'Cancel'})).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByLabel('Trip name')).toHaveValue('Unfinished recovery plan')
  await expect(page.getByRole('button',{name:'Discard draft',exact:true})).toBeFocused()
})
