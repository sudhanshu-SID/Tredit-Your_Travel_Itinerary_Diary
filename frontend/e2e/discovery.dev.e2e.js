import { test,expect } from '@playwright/test'

test('expanded discovery finds destinations and saves an individual entry into a plan',async({page,context},testInfo)=>{
  const owner='moderator-fixture'
  const origin='http://127.0.0.1:4178'
  const pin={id:'pin-discovery',type:'spot',title:'Heritage walk',locationName:'Hawa Mahal',ethicalNote:'Respect local customs.',tipCategory:'culture',day:1,directionLat:26.9239,directionLng:75.8267}
  const base={status:'archived',visibility:'published',startDate:'2026-12-01T10:00:00Z',currentDay:2,days:[],plannedStops:[],route:[],routeSamples:[],revision:'1',author:'Demo traveller',createdByUserId:'other'}
  const diary={...base,saved:true,id:'discover-diary',title:'Heritage weekend',destination:'Jaipur',pins:[pin]}
  const long={...base,id:'long-trip',title:'Long mountain trip',destination:'Manali',currentDay:10,pins:[{...pin,id:'other-pin',title:'Wildlife trail',locationName:'Manali',tipCategory:'wildlife'}]}
  const plan={...base,source:diary.id,id:'own-plan',createdByUserId:owner,author:'Demo reviewer',status:'draft',visibility:'private',title:'My Jaipur plan',destination:'Jaipur',planDays:3,pins:[],plannedStops:[]}
  const dest={slug:'hawa-mahal',name:'Hawa Mahal',region:'Jaipur, Rajasthan',country:'India',kind:'landmark',lat:26.9239,lng:75.8267,zoom:15,guide:[{title:'Visit the old city',text:'Check local transport and respect customs.',source:'https://www.tourism.rajasthan.gov.in/hawa-mahal.html',sourceName:'Rajasthan Tourism',reviewedOn:'2026-12-21'}]}
  const entry={id:pin.id,kind:'diary',tripId:diary.id,title:pin.title,place:pin.locationName,category:'culture',type:'spot',author:diary.author,advice:pin.ethicalNote,lat:26.9239,lng:75.8267,destination:'Jaipur'}
  let saved=false
  const actions=[]
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.route(url=>url.origin!==origin && url.hostname!=='res.cloudinary.com',route=>route.abort())
  // Keep browser fixtures independent of the external CDN.
  await context.route('https://res.cloudinary.com/**/tredit/catalog/*.jpg', route =>
    route.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"/>'}))
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname
    const method=route.request().method()
    if(path==='/api/profile') return route.fulfill({status:204})
    if(path==='/api/state') return route.fulfill({json:{viewerId:owner,isModerator:false,unreadHelpful:0,trips:[diary,long,plan]}})
    if(path==='/api/recognition/unread')return route.fulfill({json:{viewerId:owner,unread:0}})
    if(path==='/api/catalog')return route.fulfill({json:[dest]})
    if(path==='/api/catalog/hawa-mahal')return route.fulfill({json:dest})
    if(path==='/api/spots')return route.fulfill({json:{clusters:[{...entry,spotId:entry.id,count:1}],truncated:false}})
    if(path==='/api/discovery/entries')return route.fulfill({json:{entries:[entry],more:false}})
    if(path==='/api/discovery/entries/'+entry.id)return route.fulfill({json:entry})
    if(path==='/api/discovery/saved/ids')return route.fulfill({json:saved?[entry.id]:[]})
    if(path==='/api/discovery/saved')return route.fulfill({json:{entries:saved?[entry]:[],unavailable:[]}})
    if(path.endsWith('/saved') && method==='PUT'){saved=route.request().postDataJSON().enabled;return route.fulfill({status:204})}
    if(path.endsWith('/plan') && method==='POST'){
      const body=route.request().postDataJSON()
      actions.push(body)
      plan.plannedStops=[{id:body.stopId,title:entry.title,locationName:entry.place,type:entry.type,ethicalNote:entry.advice,tipCategory:entry.category,sourceAuthor:entry.author,day:body.day,position:1}]
      return route.fulfill({status:204})
    }
    return route.fulfill({status:404,json:{error:'Unexpected fixture request'}})
  })
  await page.setViewportSize({width:1440,height:900})
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.goto('/e2e/moderation.fixture.html?view=discovery')
  const search=page.getByRole('searchbox',{name:'Search places'})
  await search.fill('Manali')
  await expect(page.getByText('Long mountain trip')).toBeVisible()
  await expect(page.getByText('Heritage weekend')).toHaveCount(0)
  await search.fill('Demo traveller')
  await expect(page.getByText('By Demo traveller')).toHaveCount(2)
  await expect(page.getByText('My Jaipur plan')).toHaveCount(0)
  await page.evaluate(()=>document.documentElement.classList.add('dark'))
  await expect.poll(()=>page.locator('.journey-cover img').evaluateAll(images=>images.filter(i=>i.naturalWidth).length)).toBe(2)
  await page.locator('.journey-card').first().screenshot({path:testInfo.outputPath('itineraries.png')})
  await search.fill('Hawa')
  await page.getByRole('link',{name:/Hawa Mahal.*landmark/i}).click()
  await expect(page.getByRole('heading',{name:'Travel responsibly in Hawa Mahal'})).toBeVisible()
  await expect(page.getByRole('link',{name:'Open Hawa Mahal in Google Maps'})).toHaveAttribute('href',/26.9239%2C75.8267/)
  await expect(page.getByRole('link',{name:'Rajasthan Tourism'})).toHaveAttribute('href',dest.guide[0].source)
  await expect.poll(()=>page.locator('main header img').evaluate(img=>img.naturalWidth)).toBeGreaterThan(0)
  await page.screenshot({path:testInfo.outputPath('destination-desktop.png'),fullPage:true})
  await page.getByRole('link',{name:'Find practical spots'}).click()
  await page.getByRole('button',{name:/Heritage walk/}).click()
  await expect(page.getByRole('heading',{name:'Heritage walk'})).toBeVisible()
  await page.getByRole('link',{name:'Explore',exact:true}).first().click()
  await page.getByRole('combobox',{name:'Duration'}).selectOption('short')
  await page.getByRole('combobox',{name:'Travel season'}).selectOption('winter')
  await page.getByRole('combobox',{name:'Travel style'}).selectOption('culture')
  await expect(page.getByRole('link',{name:/Heritage weekend/})).toBeVisible()
  await expect(page.getByRole('link',{name:/Long mountain trip/})).toHaveCount(0)
  await page.getByRole('button',{name:'Places & entries'}).click()
  await page.getByRole('searchbox',{name:'Search places'}).fill('heritage')
  await page.getByRole('button',{name:'Save entry'}).click()
  await expect(page.getByRole('button',{name:'Saved',exact:true})).toBeVisible()
  // Reduced motion should switch from the desktop sidebar to mobile in one layout.
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({width:1440,height:900})
    await page.evaluate(()=>document.body.offsetWidth)
    await page.setViewportSize({width,height:844})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1)
  }
  await page.screenshot({path:testInfo.outputPath('discovery-mobile.png'),fullPage:true})
  await page.getByRole('link',{name:'Profile',exact:true}).click()
  await page.getByRole('button',{name:'Saved diaries & copies'}).click()
  await expect(page.getByRole('link',{name:/Heritage weekend/})).toBeVisible()
  await expect(page.getByRole('link',{name:/My Jaipur plan/})).toBeVisible()
  await page.getByRole('group',{name:'Profile sections'}).getByRole('button',{name:'Saved places'}).click()
  await expect(page.getByRole('link',{name:/My Jaipur plan/})).toHaveCount(0)
  await page.getByRole('button',{name:'Add to plan'}).click()
  await page.getByRole('combobox',{name:'Upcoming plan'}).selectOption(plan.id)
  await page.getByRole('spinbutton',{name:'Day'}).fill('2')
  await page.getByRole('button',{name:'Add stop'}).click()
  await expect.poll(()=>actions.length).toBe(1)
  expect(actions[0].day).toBe(2)
  expect(errors).toEqual([])
})
