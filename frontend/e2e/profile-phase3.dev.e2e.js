import { test, expect } from '@playwright/test'

test('profile privacy, personal map, private links, collaborative permissions and export',async({page},testInfo)=>{
  test.setTimeout(60000)
  const owner='moderator-fixture'
  const origin='http://127.0.0.1:4178'
  const base={status:'archived',visibility:'private',startDate:'2026-12-01T10:00:00Z',currentDay:2,days:[],plannedStops:[],route:[],routeSamples:[],revision:'1',author:'Demo reviewer',createdByUserId:owner,pins:[],treditScore:0}
  const diary={...base,id:'private-diary',title:'My private weekend',destination:'Goa'}
  const plan={...base,id:'own-draft',status:'draft',planDays:3,title:'My own plan',destination:'Jaipur'}
  const shared={...base,id:'shared-editor',status:'draft',planDays:3,title:'Editable shared plan',destination:'Jaipur',createdByUserId:'another',author:'Demo contributor',collaborationRole:'editor'}
  const viewer={...shared,id:'shared-viewer',title:'Read-only shared plan',collaborationRole:'viewer'}
  const readerDiary={...base,id:'shared-reader',title:'Shared private diary',destination:'Goa',createdByUserId:'another',author:'Demo contributor',pins:[{id:'reader-pin',title:'Refill station',type:'spot',ethicalNote:'Bring a bottle.',day:1}]}
  const person={id:owner,name:'Demo reviewer',bio:'Demo traveller',interests:['Nature'],preferences:'Trains',isPublic:false,showStats:false,showFollowers:false,showFollowing:false,showPreferences:false,stats:{contributions:2,score:4,confirmations:1},followers:[],following:[]}
  const visits={manual:[],recorded:[{id:'goa',name:'Goa',city:'',region:'Goa',country:'India',lat:15.2993,lng:74.124}],unmapped:[]}
  const actions=[]
  let links=[],collaborators=[],blocked=[],access=true,feedback=null
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.route(url=>url.origin!==origin,route=>route.abort())
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname
    const method=route.request().method()
    const body=route.request().postDataJSON()
    if(path==='/api/profile')return route.fulfill({status:204})
    if(path==='/api/session')return route.fulfill({json:{viewerId:owner,paging:true,trips:[diary,plan].map(trip=>({...trip,summary:true,pins:[],plannedStops:[],pinCount:trip.pins.length,stopCount:trip.plannedStops.length})),isModerator:true,unreadHelpful:0}})
    if(path==='/api/diaries'){
      const scope=new URL(route.request().url()).searchParams.get('scope')
      const rows=scope==='past'?[diary]:scope==='future'?[plan]:scope==='shared'?[shared,viewer,readerDiary]:[]
      return route.fulfill({json:{trips:rows.map(trip=>({...trip,summary:true,pins:[],plannedStops:[],pinCount:trip.pins.length,stopCount:trip.plannedStops.length})),more:false,nextOffset:24}})
    }
    if(path.endsWith('/detail')){
      const trip=[diary,plan,shared,viewer,readerDiary].find(trip=>path==='/api/trips/'+trip.id+'/detail')
      return trip&&(access||trip.createdByUserId===owner||trip.id===readerDiary.id)?route.fulfill({json:trip}):route.fulfill({status:404,json:{error:'Diary unavailable.'}})
    }
    if(path==='/api/state')return route.fulfill({json:{viewerId:owner,trips:[diary,plan,shared,viewer,readerDiary],isModerator:true,unreadHelpful:0}})
    if(path==='/api/catalog')return route.fulfill({json:[]})
    if(path==='/api/discovery/saved/ids')return route.fulfill({json:[]})
    if(path==='/api/recognition/unread')return route.fulfill({json:{viewerId:owner,unread:0}})
    if(path==='/api/me/profile'){
      if(method==='GET')return route.fulfill({json:person})
      Object.assign(person,body);return route.fulfill({status:204})
    }
    if(path==='/api/travellers/'+owner+'/profile')return route.fulfill({json:{id:person.id,name:person.name,bio:person.bio,interests:person.interests}})
    if(path==='/api/me/visits')return route.fulfill({json:visits})
    if(path.startsWith('/api/me/visits/')&&method==='PUT'){visits.manual.push({...body,id:path.split('/').at(-1)});return route.fulfill({status:204})}
    if(path==='/api/me/blocks')return route.fulfill({json:blocked})
    if(path==='/api/me/traveller-reports')return route.fulfill({json:[]})
    if(path.endsWith('/block')&&method==='PUT'){blocked=body.enabled?[{id:'another',name:'Demo contributor'}]:[];return route.fulfill({status:204})}
    if(path==='/api/me/export')return route.fulfill({json:{trips:[diary],pins:[],plannedStops:[]}})
    if(path==='/api/me/interaction-feedback'){if(method==='GET')return route.fulfill({json:feedback});feedback=body;return route.fulfill({status:204})}
    if(path==='/api/trips/private-diary/links'){if(method==='GET')return route.fulfill({json:links});links=[{id:'demo-link',name:'Demo recipient',expiresAt:'2026-12-29T00:00:00Z'}];return route.fulfill({json:{token:'a'.repeat(64)}})}
    if(path==='/api/trips/private-diary/links/demo-link'){links=[];return route.fulfill({status:204})}
    if(path==='/api/trips/own-draft/collaborators'){if(method==='GET')return route.fulfill({json:collaborators});collaborators=body.role?[{id:body.recipient,name:'Demo collaborator',role:body.role}]:[];return route.fulfill({status:204})}
    if(path==='/api/trips/shared-reader/access')return route.fulfill({json:{id:readerDiary.id,revision:readerDiary.revision,role:null}})
    if(path==='/api/trips/shared-editor/access'||path==='/api/trips/shared-viewer/access'){const trip=path.includes('editor')?shared:viewer;return access?route.fulfill({json:{id:trip.id,revision:trip.revision,role:trip.collaborationRole}}):route.fulfill({status:404,json:{error:'Diary unavailable.'}})}
    if(path==='/api/trips/shared-editor/collaborative-edit'){actions.push(body);shared.plannedStops=[{...body.fields,id:body.stopId,position:1}];shared.revision='2';return route.fulfill({status:204})}
    return route.fulfill({status:404,json:{error:'Unexpected fixture route'}})
  })
  await page.setViewportSize({width:1440,height:900})
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.goto('/e2e/moderation.fixture.html?view=profile-phase3')
  await expect(page.getByRole('heading',{name:'About you'})).toBeVisible({timeout:15000})
  await page.getByLabel('Biography').fill('Travelling with care.')
  await page.getByLabel('Allow signed-in travellers to open my profile').check()
  await page.getByRole('button',{name:'Save profile'}).click()
  await expect(page.getByRole('link',{name:'Open public profile'})).toBeVisible()
  await page.screenshot({path:testInfo.outputPath('profile-desktop.png'),fullPage:true})
  await page.getByRole('link',{name:'Open public profile'}).click()
  await expect(page).toHaveURL(/traveller\//)
  await expect(page.getByRole('paragraph').filter({hasText:'Travelling with care.'})).toBeVisible()
  await expect(page.getByText('Trains',{exact:true})).toHaveCount(0)
  await page.getByRole('link',{name:'Profile',exact:true}).click()
  await page.getByRole('button',{name:'Travel map',exact:true}).click()
  await expect(page.getByRole('region',{name:'Personal travel map'})).toBeVisible()
  await page.getByRole('button',{name:'Add a visit'}).click()
  const visit=page.getByRole('form',{name:'Private visit'})
  await visit.getByLabel('City or town').fill('Jaipur')
  await visit.getByLabel('State or region').fill('Rajasthan')
  await visit.getByLabel('Country').fill('India')
  await visit.getByLabel('Latitude').fill('26.9')
  await visit.getByLabel('Longitude').fill('75.8')
  await visit.getByRole('button',{name:'Save visit'}).click()
  await expect(page.getByRole('button',{name:/Jaipur, Rajasthan/})).toBeVisible()
  await page.setViewportSize({width:390,height:844})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  await page.screenshot({path:testInfo.outputPath('personal-map-mobile.png'),fullPage:true})
  await page.getByRole('button',{name:'Privacy & data'}).click()
  await page.getByLabel('@username',{exact:true}).fill('another')
  await page.getByRole('button',{name:'Block',exact:true}).click()
  await page.getByRole('dialog',{name:'Block this traveller?'}).getByRole('button',{name:'Block traveller'}).click()
  await expect(page.getByRole('button',{name:'Unblock'})).toBeVisible()
  const download=page.waitForEvent('download')
  await page.getByRole('button',{name:'Export records'}).click()
  expect((await download).suggestedFilename()).toBe('tredit-records.json')
  await page.getByLabel('Questions for contributors').check()
  await page.getByRole('button',{name:'Send feedback'}).click()
  await expect.poll(()=>feedback?.questions).toBe(true)
  await expect(page.getByRole('button',{name:'Permanently delete account'})).toBeDisabled()
  await page.getByLabel('Type DELETE MY ACCOUNT').fill('DELETE MY ACCOUNT')
  await page.getByRole('button',{name:'Permanently delete account'}).click()
  await expect(page.locator('html')).toHaveAttribute('data-test-deletion','DELETE MY ACCOUNT')
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'My trips',exact:true}).click()
  await page.getByRole('link',{name:/My private weekend/}).click()
  await page.getByText('Create or manage private links').click()
  await page.getByLabel('Recipient @username',{exact:true}).fill('another')
  await page.getByRole('button',{name:'Create private link'}).click()
  await expect(page.getByLabel('Diary share URL')).toHaveValue(/\/share\/[a-f0-9]{64}/)
  await page.getByRole('button',{name:'Revoke link'}).click()
  await expect(page.getByRole('button',{name:'Revoke link'})).toHaveCount(0)
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'My trips',exact:true}).click()
  await page.getByRole('button',{name:'Future',exact:true}).click()
  await page.getByRole('link',{name:/My own plan/}).click()
  const invite=page.getByRole('heading',{name:'Plan together'}).locator('..')
  await invite.getByLabel('@username').fill('another')
  await invite.getByRole('combobox',{name:'Permission'}).selectOption('editor')
  await invite.getByRole('button',{name:'Grant access'}).click()
  await expect(invite.getByText('Demo collaborator · editor')).toBeVisible()
  await page.getByRole('link',{name:'Profile',exact:true}).click()
  await page.getByRole('button',{name:'Shared with me'}).click()
  await page.getByRole('link',{name:/Shared private diary/}).click()
  await expect(page.getByText('Refill station',{exact:true})).toBeVisible()
  await expect(page.getByRole('button',{name:'Edit trip details'})).toHaveCount(0)
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Profile',exact:true}).click()
  await page.getByRole('button',{name:'Shared with me'}).click()
  await page.getByRole('link',{name:/Read-only shared plan/}).click()
  await expect(page.getByText('viewer access',{exact:true})).toBeVisible()
  await expect(page.getByRole('button',{name:'Add planned stop'})).toHaveCount(0)
  await page.getByRole('link',{name:'Shared with me',exact:true}).click()
  await page.getByRole('link',{name:/Editable shared plan/}).click()
  await page.getByRole('button',{name:'Add planned stop'}).click()
  await page.getByLabel('Stop name').fill('Heritage stop')
  await page.getByRole('button',{name:'Save stop'}).click()
  await expect(page.getByRole('heading',{name:'Heritage stop'})).toBeVisible()
  expect(actions).toHaveLength(1)
  access=false
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await expect(page.getByText('Diary unavailable.',{exact:true})).toBeVisible()
  expect(errors).toEqual([])
})
