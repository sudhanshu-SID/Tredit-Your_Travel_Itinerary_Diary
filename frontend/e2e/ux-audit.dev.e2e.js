import { test, expect } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

test('screen audit across narrow mobile and desktop', async ({ page }, testInfo) => {
  test.setTimeout(150000)
  const origin = 'http://127.0.0.1:4178'
  const user = 'moderator-fixture'
  const pin = { id:'pin-audit', title:'Refill station', type:'spot', day:1, locationName:'Palolem', ethicalNote:'Ask about refills.', tipCategory:'water', lat:15.01, lng:74.02, observedOn:'2026-12-10', votes:2, confirmations:1 }
  const planStop = { id:'stop-audit', title:'Morning walk', type:'spot', day:1, position:1, locationName:'Palolem', note:'Walk the coast.', visitStatus:'pending' }
  const base = {createdByUserId:user, author:'Demo reviewer', destination:'Goa', startDate:'2026-12-01', currentDay:1, days:[], pins:[pin], plannedStops:[], route:[], routeSamples:[], revision:'1', visibility:'private', treditScore:2}
  const archived = {...base, id:'archive-audit', title:'My coastal diary', status:'archived'}
  const active = {...base, id:'active-audit', title:'Currently exploring Goa', status:'active', planDays:3, plannedStops:[planStop]}
  const draft = {...base, id:'draft-audit', title:'Future Goa itinerary', status:'draft', pins:[], planDays:3, plannedStops:[planStop]}
  const community = {...base, id:'community-audit', title:'Shared coastal diary', author:'Demo contributor', createdByUserId:'another', visibility:'published', status:'archived', pins:[{...pin,id:'public-audit'}]}
  const dest={slug:'goa',name:'Goa',region:'Goa',country:'India',kind:'region',lat:15.2993,lng:74.124,zoom:10,guide:[{title:'Travel responsibly',text:'Ask local hosts about refill options.',source:'https://www.goa.gov.in/',sourceName:'Government of Goa',reviewedOn:'2026-12-21'}]}
  const spot={id:'spot-audit',ownerId:'another',author:'Demo contributor',title:'Refill inquiry',place:'Goa',category:'water',lat:15.01,lng:74.02,advice:'Ask about current refill options.',details:'Availability unknown.',published:true,moderationState:'visible',confirmations:2,votes:3}
  const entry={...spot,kind:'spot',type:'spot',destination:'Goa'}
  const profile={id:user,name:'Demo reviewer',bio:'Demo profile',interests:['Nature'],preferences:'Slow travel',isPublic:false,showFollowers:false,showFollowing:false,showStats:false,showPreferences:false,stats:{contributions:1,score:2,confirmations:1},followers:[],following:[]}
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.route(url=>url.origin!==origin,route=>route.abort())
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/api/profile') return route.fulfill({status:204})
    if(path==='/api/state') return route.fulfill({json:{viewerId:user,trips:[active,archived,draft,community],isModerator:true,unreadHelpful:0}})
    const responses={
      '/api/catalog':[dest], '/api/catalog/goa':dest, '/api/discovery/saved/ids':[spot.id], '/api/discovery/entries':{entries:[entry],more:false}, '/api/discovery/saved':{entries:[entry],unavailable:[]},
      '/api/recognition/unread':{viewerId:user,unread:0}, '/api/recognition':{viewerId:user,unread:0,score:2,contributions:[],notifications:[]}, '/api/spots':{clusters:[{...spot,spotId:spot.id,count:1}],truncated:false}, '/api/spots/spot-audit':spot,
      '/api/me/profile':profile, '/api/me/visits':{manual:[],recorded:[{id:'goa',name:'Goa',region:'Goa',country:'India',lat:15.3,lng:74.1}],unmapped:[]}, '/api/me/blocks':[], '/api/me/traveller-reports':[], '/api/me/interaction-feedback':null,
      '/api/travellers/another/profile':{id:'another',name:'Demo contributor',bio:'Local travel ideas',interests:['Nature']},
      '/api/trust':{viewerId:user,sent:[],received:[],appeals:[]}, '/api/moderation':{viewerId:user,reports:[],appeals:[],signals:[],decisions:[]},
      '/api/trips/archive-audit/links':[], '/api/trips/draft-audit/collaborators':[], '/api/trips/community-audit/access':{id:'community-audit',revision:'1',role:null},
    }
    if(Object.hasOwn(responses,path))return route.fulfill({json:responses[path]})
    return route.fulfill({status:404,json:{error:'Fixture endpoint unavailable'}})
  })
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.goto('/e2e/moderation.fixture.html?view=ux')
  await expect(page.getByRole('heading').first()).toBeVisible({timeout:15000})
  await page.evaluate(()=>localStorage.setItem('tredit-welcome-moderator-fixture','1'))
  const routes=[
    ['onboarding','/onboarding'],['home','/'],['diary','/trip'],['past','/ledger'],['upcoming','/ledger?tab=future'],['plan','/plan/new'],
    ['diary-detail','/trip/archive-audit'],['published-detail','/trip/community-audit'],['itinerary','/trip/draft-audit'],['explore','/explore'],['destinations','/explore?view=destinations'],['tips','/explore?view=tips'],['entries','/explore?view=entries'],
    ['destination','/destination/goa'],['community-map','/explore/map'],['map-detail','/explore/map?spot=spot-audit'],['profile','/profile?tab=about'],['private-map','/profile?tab=travel-map'],['saved-places','/profile?tab=saved-places'],['privacy','/profile?tab=privacy-%26-data'],['contributions','/profile?tab=contributions'],['trust','/profile?tab=trust'],['moderation','/profile?tab=moderation'],['public-profile','/traveller/another'],['private-link','/share/'+'a'.repeat(64)]
  ]
  const report=[]
  for(const [size,width,height] of [['mobile',320,640],['desktop',1440,900]]) {
    await page.setViewportSize({width,height})
    for(const [name,path] of routes){
      await page.evaluate(path=>{history.pushState(null,'',path);window.dispatchEvent(new PopStateEvent('popstate'))},path)
      await expect(page.getByRole("heading").first()).toBeVisible({timeout:15000})
      if(name==="diary")await expect(page.getByRole("heading",{name:"Currently exploring Goa"})).toBeVisible()
      await page.waitForTimeout(300)
      await page.evaluate(()=>window.scrollTo(0,0))
      const measurement=await page.evaluate(()=>{
        const interactive=[...document.querySelectorAll('button,a[href],input,select,textarea,summary')].filter(el=>el.getClientRects().length && getComputedStyle(el).visibility!=='hidden'&&!el.disabled)
        return {heading:[...document.querySelectorAll('h1,h2')].slice(0,3).map(el=>el.textContent.trim()),width:document.documentElement.scrollWidth,viewport:innerWidth,
          shortControls:interactive.filter(el=>{const r=el.getBoundingClientRect();return r.width<24||r.height<24}).length,
          shortControlLabels:interactive.filter(el=>{const r=el.getBoundingClientRect();return r.width<24||r.height<24}).map(el=>({tag:el.tagName,label:el.getAttribute("aria-label")||el.textContent.trim()||el.labels?.[0]?.textContent?.trim()||el.title,type:el.type})),
          unlabeled:interactive.filter(el=>{if(el.getAttribute('aria-label')||el.getAttribute('aria-labelledby')||el.title||el.textContent?.trim()||el.labels?.length||el.tagName==='INPUT'&&['checkbox','radio'].includes(el.type))return false;return true}).map(el=>el.outerHTML.slice(0,100))}
      })
      report.push({size,name,...measurement})
      if(['onboarding','home','diary','plan','explore','community-map','profile','private-map','privacy','past','diary-detail','itinerary'].includes(name))await page.screenshot({path:testInfo.outputPath(size+'-'+name+'.png')})
    }
  }
  await writeFile(testInfo.outputPath('screen-audit.json'),JSON.stringify({report,errors},null,2))
  expect(errors).toEqual([])
  expect(report.filter(item=>item.width>item.viewport+1)).toEqual([])
  expect(report.filter(item=>item.unlabeled.length>0)).toEqual([])
})
