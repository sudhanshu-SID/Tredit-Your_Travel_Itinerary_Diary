import {test,expect} from '@playwright/test'

test('a locally created diary does not fetch a route before the server accepts it', async ({page})=>{
  const account='journey-new-diary'
  const premature=[]
  let release, accepted=false
  const wait=new Promise(resolve=>{release=resolve})
  await page.route(url=>url.hostname!=='127.0.0.1',route=>route.abort())
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/api/profile')return route.fulfill({status:204})
    if(path==='/api/session')return route.fulfill({json:{viewerId:account,paging:true,trips:[],onboardingComplete:true,activeId:null}})
    if(path==='/api/sync'){
      await wait
      accepted=true
      return route.fulfill({json:{revision:'1'}})
    }
    if(path.startsWith('/api/trips/')&&!accepted){
      premature.push(path.split('/').pop())
      return route.fulfill({status:404,json:{error:'Trip not found'}})
    }
    return route.fulfill({json:[]})
  })
  await page.goto('/e2e/moderation.fixture.html?view=journey&account='+account+'&path=/trip')
  await page.getByLabel('Trip name').fill('Evening walk')
  await page.getByLabel('Destination',{exact:true}).fill('Manali')
  const syncing=page.waitForRequest(req=>new URL(req.url()).pathname==='/api/sync')
  await page.getByRole('button',{name:'Start my trip'}).click()
  await syncing
  await page.getByRole('button',{name:'Add a pin'}).click()
  await expect(page.getByLabel('Pin title')).toBeVisible()
  release()
  expect(premature).toEqual([])
})
