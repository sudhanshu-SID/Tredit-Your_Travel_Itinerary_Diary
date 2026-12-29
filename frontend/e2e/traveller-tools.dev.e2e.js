import {test,expect} from '@playwright/test'
test.use({hasTouch:true,isMobile:true})

test('home, menu, catalogue and quick diary drafts',async({page,context},testInfo)=>{
  test.setTimeout(50000)
  page.setDefaultTimeout(8000)
  const id='journey-traveller'
  const trip={id:'my-trip',title:'My holiday',status:'active',visibility:'private',createdByUserId:id,author:'Traveller',currentDay:1,revision:'1',destination:'Goa',routeSamples:[],route:[],days:[],pins:[],plannedStops:[]}
  const url='/e2e/moderation.fixture.html?view=journey&account='+id+'&path='
  const catalog=[{name:'Kyoto',slug:'kyoto',country:'Japan',region:'Kyoto'},{name:'Panaji',slug:'panaji',country:'India',region:'Goa'}]
  await page.route(u=>u.origin!=='http://127.0.0.1:4178' && u.hostname!=='res.cloudinary.com',r=>r.abort())
  // Keep browser fixtures independent of the external CDN.
  await context.route('https://res.cloudinary.com/**/tredit/catalog/*.jpg', route =>
    route.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"/>'}))
  await page.route('**/api/**',r=>{
    const path=new URL(r.request().url()).pathname
    if(path==='/api/profile')return r.fulfill({status:204})
    if(path==='/api/session')return r.fulfill({json:{viewerId:id,trips:[trip],onboardingComplete:true}})
    if(path==='/api/catalog/kyoto')return r.fulfill({json:catalog[0]})
    if(path==='/api/catalog')return r.fulfill({json:catalog})
    if(path==='/api/me/profile')return r.fulfill({json:{name:'Rina',handle:'rina',bio:'Walking India',followers:[],following:[],interests:[]}})
    return r.fulfill({json:[]})
  })
  await page.setViewportSize({width:1440,height:960})
  await page.goto(url+'/')
  await expect(page.getByRole('heading',{name:/Your travels.*Your diary/})).toBeVisible()
  await page.evaluate(()=>document.fonts.ready)
  await page.screenshot({path:testInfo.outputPath('desktop.jpg')})
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path:testInfo.outputPath('mobile.jpg')})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.getByLabel('Menu',{exact:true}).click()
  await page.getByRole('switch',{name:'Dark appearance'}).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('link',{name:'Open my profile'}).click()
  await expect(page.getByText('@rina',{exact:true})).toBeVisible()
  await page.getByRole('link',{name:'Explore',exact:true}).click()
  await page.getByRole('button',{name:'Destinations',exact:true}).click()
  await page.getByRole('combobox',{name:'Country'}).selectOption('Japan')
  await page.getByRole('link',{name:/Kyoto.*1 place/}).click()
  await page.getByRole('link',{name:/Kyoto.*Best time to visit/}).click()
  await expect(page.getByRole('heading',{name:'Best time to visit'})).toBeVisible()
  await expect(page).toHaveURL(/destination\/kyoto/)
  await expect(page.getByRole('heading',{name:'Kyoto',exact:true})).toBeVisible()
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({latitude:15.12,longitude:73.78,accuracy:7})
  await page.goto(url+'/trip')
  const shortcuts=page.getByRole('group',{name:'New entry by type'})
  const sheet=page.getByRole('dialog',{name:'Add a pin'})
  const viewport=page.viewportSize()
  await page.setViewportSize({width:357,height:608})
  const newEntry=page.getByText('New entry',{exact:true})
  await expect(newEntry).toBeInViewport()
  await expect(page.getByRole('button',{name:'Pin my location'})).toBeInViewport()
  await expect(page.getByRole('button',{name:'Start GPS'})).toBeInViewport()
  const before=await newEntry.boundingBox()
  await page.getByRole('button',{name:'Map and timeline'}).tap()
  await expect(page.locator('.leaflet-container')).toHaveCSS('touch-action','auto')
  expect((await newEntry.boundingBox()).y).toBeCloseTo(before.y,0)
  await newEntry.tap()
  await expect(sheet.getByLabel('Pin title')).toBeVisible()
  await expect(sheet.getByRole('button',{name:'ADD TO TIMELINE'})).toBeInViewport({ratio:1})
  await page.screenshot({path:testInfo.outputPath('quick-entry.png')})
  await sheet.getByRole('button',{name:'Close',exact:true}).tap()
  await page.getByRole('button',{name:'Timeline',exact:true}).tap()
  await page.screenshot({path:testInfo.outputPath('quick-tools.png')})
  for(const width of [390,320]){
    await page.setViewportSize({width,height:720})
    await page.getByText('New entry',{exact:true}).tap()
    await expect(sheet.getByLabel('Pin title')).toBeInViewport()
    await sheet.getByLabel('Pin title').fill('Morning walk')
    await page.setViewportSize({width,height:300})
    await expect(sheet.getByLabel('Pin title')).toBeInViewport({ratio:0.9})
    await page.setViewportSize({width,height:720})
    await sheet.getByRole('button',{name:'Close',exact:true}).tap()
    await expect(sheet).toHaveCount(0)
  }
  await page.setViewportSize(viewport)
  for (const [shortcut,type,draft] of [
    ['Food & drink','food','Breakfast'],
    ['Stay','stay','Guest house'],
    ['Place','spot',''],
    ['Transport','transport',''],
    ['Journal','note',''],
  ]) {
    await shortcuts.getByRole('button',{name:shortcut,exact:true}).click()
    await expect(sheet.getByLabel('Pin title')).toBeFocused()
    await expect(sheet.locator('[aria-pressed=true]')).toHaveText(type)
    await expect(sheet.getByLabel('Pin title')).toHaveValue('')
    if (draft) await sheet.getByLabel('Pin title').fill(draft)
    await page.keyboard.press('Escape')
  }
  await page.goto(url+'/trip')
  await shortcuts.getByRole('button',{name:'Stay'}).click()
  await expect(sheet.getByLabel('Pin title')).toHaveValue('Guest house')
  await expect(sheet.locator('[aria-pressed=true]')).toHaveText('stay')
  await page.keyboard.press('Escape')
  const note=page.getByLabel('Quick note (optional)')
  for (const n of [1,2]){
    if(n===2){
      await page.getByRole('button',{name:/Pin drafts/}).tap()
      await note.fill('Return here at sunset')
    }
    await page.getByRole('button',{name:'Pin my location'}).click()
    await expect(page.getByText('Pin drafts ('+n+')')).toBeVisible()
  }
  await page.goto(url+'/trip')
  await expect(page.getByText('Pin drafts (2)')).toBeVisible()
  await page.getByRole('button',{name:/Pin drafts/}).tap()
  await expect(page.getByText('Return here at sunset')).toBeVisible()
  await expect(note).toHaveValue('')
  await page.getByRole('region',{name:'Diary pin drafts'}).screenshot({path:testInfo.outputPath('drafts.png')})
  await page.getByRole('button',{name:'Finish pin'}).first().click()
  await expect(page.getByText(/Location attached/)).toBeVisible()
  await expect(page.getByLabel('Notes',{exact:true})).toHaveValue('Return here at sunset')
  await page.getByLabel('Pin title').fill('Sunrise')
  await context.setOffline(true)
  await page.getByRole('button',{name:'ADD TO TIMELINE'}).click()
  await expect(page.getByText('Pin drafts (1)')).toBeVisible()
  await expect(page.getByText('Sunrise',{exact:true}).first()).toBeVisible()
})
