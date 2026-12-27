import {test,expect} from '@playwright/test'

test('paged discovery and on-demand diary details avoid snapshot reload after bookmarking',async({page})=>{
  const origin='http://127.0.0.1:4178',owner='moderator-fixture'
  const base={status:'archived',visibility:'published',startDate:'2026-12-01',currentDay:2,days:[],plannedStops:[],route:[],routeSamples:[],revision:'1',author:'Another traveller',createdByUserId:'another',destination:'Goa',pins:[],treditScore:0,pinCount:1,pinTypes:['spot'],summary:true}
  const first={...base,id:'first-page',title:'Goa first page'}
  const second={...base,id:'second-page',title:'Goa second page'}
  const pin={id:'public-pin',title:'Refill tip',day:1,type:'spot',ethicalNote:'Ask about drinking water',tipCategory:'water',votes:0,confirmations:0}
  const calls=[]
  let bookmarked=false
  await page.route(url=>url.origin!==origin,route=>route.abort())
  await page.route('**/api/**',async route=>{
    const url=new URL(route.request().url()),path=url.pathname,method=route.request().method()
    calls.push({path,method,query:url.search})
    if(path==='/api/profile')return route.fulfill({status:204})
    if(path==='/api/session')return route.fulfill({json:{viewerId:owner,paging:true,trips:[first],score:0,unreadHelpful:0}})
    if(path==='/api/catalog'||path==='/api/discovery/saved/ids')return route.fulfill({json:[]})
    if(path==='/api/diaries'){
      const offset=Number(url.searchParams.get('offset')||0)
      return route.fulfill({json:{trips:[offset?second:first],more:!offset,nextOffset:24}})
    }
    if(path==='/api/diaries/tips')return route.fulfill({json:{tips:[{trip:second,pin}],more:false,nextOffset:24}})
    if(path==='/api/trips/second-page/detail')return route.fulfill({json:{...second,summary:false,saved:bookmarked,pins:[pin]}})
    if(path==='/api/trips/second-page/access')return route.fulfill({json:{id:second.id,revision:'1',role:null}})
    if(path==='/api/trips/second-page/bookmark'&&method==='PUT'){bookmarked=true;return route.fulfill({status:204})}
    return route.fulfill({status:404,json:{error:'Fixture unavailable'}})
  })
  await page.setViewportSize({width:390,height:844})
  await page.goto('/e2e/moderation.fixture.html?view=ux')
  await page.getByRole('link',{name:'Explore shared diaries'}).click()
  await expect(page.getByRole('heading',{name:'Goa first page'})).toBeVisible()
  await page.getByRole('searchbox',{name:'Search travel diaries'}).fill('Goa')
  await expect.poll(()=>calls.some(call=>call.path==='/api/diaries'&&call.query.includes('q=Goa'))).toBe(true)
  await page.getByRole('button',{name:'Next page'}).click()
  await page.getByRole('link',{name:/Goa second page/}).click()
  await expect(page.getByRole('heading',{name:'Refill tip'})).toBeVisible()
  const before=calls.filter(call=>call.path.endsWith('/detail')).length
  await page.getByRole('button',{name:'Bookmark diary'}).click()
  await expect(page.getByRole('button',{name:'Remove bookmark'})).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  expect(calls.filter(call=>call.path==='/api/session').length).toBe(1)
  expect(calls.filter(call=>call.path==='/api/state').length).toBe(0)
  expect(calls.filter(call=>call.path.endsWith('/detail')).length).toBe(before)
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Explore',exact:true}).click()
  await page.getByRole('button',{name:'Practical tips'}).click()
  await expect(page.getByRole('heading',{name:'Refill tip'})).toBeVisible()
})
