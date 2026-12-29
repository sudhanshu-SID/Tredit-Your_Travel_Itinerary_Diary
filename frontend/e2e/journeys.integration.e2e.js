import {test,expect} from '@playwright/test'
import {randomUUID} from 'node:crypto'
import {fork} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import process from 'node:process'

const origin='http://127.0.0.1:4178'
const owner={id:'journey-owner-'+randomUUID(),name:'Journey owner'}
const reader={id:'journey-reader-'+randomUUID(),name:'Journey reader'}
const title='Solo coastal '+randomUUID().slice(0,8)
let api, port

test.beforeAll(async()=>{
  const env={...process.env}
  delete env.NODE_OPTIONS
  api=fork(fileURLToPath(new URL('../../backend/test-support/browser-api.js',import.meta.url)),
    [owner.id,reader.id],{env,execArgv:[],stdio:['ignore','inherit','inherit','ipc'],windowsHide:true})
  port=await new Promise((resolve,reject)=>{
    api.once('message',message=>resolve(message.port))
    api.once('error',reject)
    api.once('exit',code=>reject(new Error('Browser API exited before it was ready: '+code)))
  })
})

test.afterAll(async()=>{
  if(!api||api.exitCode!==null)return
  const exited=new Promise(resolve=>api.once('exit',resolve))
  const timer=setTimeout(()=>api.kill(),5000)
  try{
    if(api.connected)api.send('stop')
    await exited
  }finally{clearTimeout(timer)}
})

async function journeyPage(context,account,path='/'){
  const page=await context.newPage()
  await page.route(url=>url.origin!==origin,route=>route.abort())
  await page.route('**/api/**',async route=>{
    const url=new URL(route.request().url())
    const response=await route.fetch({url:'http://127.0.0.1:'+port+url.pathname+url.search})
    await route.fulfill({response})
  })
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.goto('/e2e/moderation.fixture.html?'+new URLSearchParams({view:'journey',account:account.id,name:account.name,path}))
  return page
}

const nav=(page,name)=>page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name,exact:true})
const synced=page=>expect(page.getByText('Diary synced',{exact:true})).toBeVisible({timeout:20000})

test('solo plan and diary journey, followed by two-account publication, import, helpful vote, sharing and revocation',async({browser})=>{
  let ownerContext=await browser.newContext({viewport:{width:390,height:844}})
  let readerContext
  try{
    let author=await journeyPage(ownerContext,owner)
    await test.step('a new traveller understands the app and plans an independent trip',async()=>{
      await expect(author).toHaveURL(/\/onboarding$/)
      await author.getByText(/What do you love about travel/).click()
      await author.getByRole('button',{name:'Nature',exact:true}).click()
      await author.getByRole('button',{name:'Save interests'}).click()
      await expect(author.getByText('Interests saved.')).toBeVisible()
      await author.getByRole('link',{name:'Go to Home'}).click()
      await expect(author.getByRole('heading',{name:/Your travels.*Your diary/})).toBeVisible()
      await author.getByRole('link',{name:'Start planning',exact:true}).click()
      await expect(author.getByRole('heading',{name:'Plan a trip'})).toBeVisible()
      await expect(author.getByRole('button',{name:'Create plan'})).toBeDisabled()
      await author.getByLabel('Trip name').fill(title)
      await author.getByLabel('Destination').fill('Goa')
      await author.getByLabel('Duration (days)').fill('0')
      await expect(author.getByRole('button',{name:'Create plan'})).toBeDisabled()
      await author.getByLabel('Duration (days)').fill('2')
      await author.getByRole('button',{name:'Create plan'}).click()
      await expect(author.getByRole('heading',{name:title})).toBeVisible()
      await synced(author)
      const plan=author.getByRole('region',{name:'Itinerary plan'})
      await plan.getByRole('button',{name:'Add a stop'}).click()
      await plan.getByLabel('Stop name').fill('Refill station')
      await plan.getByLabel('Place name (optional)').fill('Palolem')
      await plan.getByRole('button',{name:'Save stop'}).click()
      await expect(plan.getByRole('heading',{name:'Refill station'})).toBeVisible()
      await synced(author)
    })
    let diaryPath=new URL(author.url()).pathname
    await test.step('the traveller records a private diary, finishes it, and publishes a reader preview',async()=>{
      await author.getByRole('button',{name:'Start this trip'}).click()
      await expect(author.getByRole('heading',{name:'Original itinerary'})).toBeVisible()
      await synced(author)
      await author.getByRole('button',{name:'Record visit'}).click()
      const pin=author.getByRole('dialog',{name:'Add a pin'})
      await expect(pin.getByRole('textbox',{name:'Pin title'})).toHaveValue('Refill station')
      await pin.getByRole('textbox',{name:'Notes'}).fill('Stopped for water after the coastal walk.')
      await pin.getByText('Travel tip & date').click()
      await pin.getByRole('textbox',{name:'Responsible travel tip (optional)'}).fill('Ask local staff about drinking-water refills.')
      await pin.getByRole('combobox',{name:/Tip category/}).selectOption('water')
      await pin.getByRole('button',{name:'ADD TO TIMELINE'}).click()
      await expect(pin).toHaveCount(0)
      await synced(author)
      await author.getByRole('button',{name:'Finish trip',exact:true}).click()
      await author.getByRole('dialog',{name:'Finish this trip?'}).getByRole('button',{name:'Finish trip'}).click()
      await expect(author.getByRole('heading',{name:'Trip History'})).toBeVisible()
      await synced(author)
      await author.getByRole('link',{name:new RegExp(title)}).click()
      await expect(author.getByRole('heading',{name:title})).toBeVisible()
      await author.getByRole('button',{name:'Preview and publish'}).click()
      await expect(author.getByRole('heading',{name:'Reader preview'})).toBeVisible()
      const publicUrl='http://127.0.0.1:'+port+'/api/public/diaries/'+diaryPath.split('/').pop()
      expect((await fetch(publicUrl)).status).toBe(404)
      await author.getByRole('button',{name:'Publish diary'}).click()
      await expect(author.getByRole('button',{name:'Make private'})).toBeVisible()
      diaryPath=new URL(author.url()).pathname
    })
    await test.step('signed-out readers can browse but actions require sign-in',async()=>{
      const visitor=await browser.newPage({viewport:{width:390,height:844}})
      try{
        await visitor.route(url=>url.origin!==origin,route=>route.abort())
        await visitor.route('**/api/**',async route=>{
          const url=new URL(route.request().url())
          const response=await route.fetch({url:'http://127.0.0.1:'+port+url.pathname+url.search})
          await route.fulfill({response})
        })
        await visitor.goto('/e2e/moderation.fixture.html?view=visitor')
        await expect(visitor.getByRole('heading',{name:/Your travels/})).toBeVisible()
        await visitor.getByRole('link',{name:new RegExp(title)}).click()
        await expect(visitor.getByText('Refill station',{exact:true})).toBeVisible()
        await visitor.getByText('Sign in to save this diary').click()
        await expect(visitor.getByText('Sign in required')).toBeVisible()
        await nav(visitor,'Home').click()
        await visitor.locator('.postcards a').first().click()
        await expect(visitor.getByRole('heading',{name:/Travel responsibly in/})).toBeVisible()
        await visitor.getByRole('link',{name:'Plan a trip'}).click()
        await expect(visitor.getByText('Sign in required')).toBeVisible()
        await nav(visitor,'Profile').click()
        await expect(visitor.getByText('Sign in required')).toBeVisible()
        const data=await (await fetch('http://127.0.0.1:'+port+'/api/public/diaries/'+diaryPath.split('/').pop())).json()
        expect(Object.keys(data).sort()).toEqual(['currentDay','destination','id','pins','title'])
        expect(Object.keys(data.pins[0]).sort()).toEqual(['day','ethicalNote','locationName','note','tipCategory','title','type'])
      }finally{await visitor.close()}
    })
    readerContext=await browser.newContext({viewport:{width:390,height:844}})
    let guest=await journeyPage(readerContext,reader)
    await test.step('a different account finds the public diary, votes, and imports the itinerary',async()=>{
      await guest.getByRole('link',{name:'Explore shared diaries'}).click()
      await guest.getByRole('searchbox',{name:'Search travel diaries'}).fill(title)
      await guest.getByRole('link',{name:new RegExp(title)}).click()
      await expect(guest.getByRole('heading',{name:title})).toBeVisible()
      await expect(guest.getByRole('button',{name:'Edit trip details'})).toHaveCount(0)
      await guest.getByRole('button',{name:/Mark tip helpful/}).click()
      await expect(guest.getByRole('button',{name:'Remove helpful vote (1)'})).toBeVisible()
      await guest.getByRole('button',{name:'Use as a trip plan'}).click()
      await expect(guest.getByRole('heading',{name:'Trip History'})).toBeVisible()
      await guest.getByRole('link',{name:new RegExp(title)}).click()
      await expect(guest.getByRole('heading',{name:'Your itinerary'})).toBeVisible()
      await expect(guest.getByRole('heading',{name:'Refill station'})).toBeVisible()
      await expect(guest.getByText(/From a diary by Journey owner/)).toBeVisible()
    })
    await test.step('onboarding follows the owner to a fresh browser and a private grant can be revoked',async()=>{
      await ownerContext.close()
      ownerContext=await browser.newContext({viewport:{width:390,height:844}})
      author=await journeyPage(ownerContext,owner)
      await expect(author.getByRole('navigation',{name:'Main navigation'})).toBeVisible()
      await expect(author.getByRole('link',{name:'Go to Home'})).toHaveCount(0)
      await nav(author,'My trips').click()
      await author.getByRole('link',{name:new RegExp(title)}).click()
      await expect(author.getByText('1 helpful vote · 0 confirmations')).toBeVisible()
      await author.getByRole('button',{name:'Make private'}).click()
      await expect(author.getByRole('button',{name:'Preview and publish'})).toBeVisible()
      expect((await fetch('http://127.0.0.1:'+port+'/api/public/diaries/'+diaryPath.split('/').pop())).status).toBe(404)
      // A new request for the previous public link must now fail.
      await guest.close()
      guest=await journeyPage(readerContext,reader,diaryPath)
      await expect(guest.getByRole('heading',{name:'Diary unavailable'})).toBeVisible()
      await author.getByText('Share with a traveller',{exact:true}).click()
      await author.getByLabel(/Recipient.s @username/).fill(reader.id)
      const grant=author.waitForResponse(res=>res.url().includes('/share')&&res.request().method()==='PUT'&&res.ok())
      await author.getByRole('button',{name:'Grant access'}).click()
      await grant
      await guest.close()
      guest=await journeyPage(readerContext,reader,diaryPath)
      await expect(guest.getByRole('heading',{name:title})).toBeVisible()
      await expect(guest.getByText('Refill station',{exact:true})).toBeVisible()
      const revoke=author.waitForResponse(res=>res.url().includes('/share')&&res.request().method()==='PUT'&&res.ok())
      await author.getByRole('button',{name:'Revoke access'}).click()
      await revoke
      await guest.evaluate(()=>window.dispatchEvent(new Event('focus')))
      await expect(guest.getByText('Diary unavailable.',{exact:true})).toBeVisible()
      await expect(guest.getByText('Refill station',{exact:true})).toHaveCount(0)
      await nav(guest,'My trips').click()
      await guest.getByRole('button',{name:'Future',exact:true}).click()
      await guest.getByRole('link',{name:new RegExp(title)}).click()
      await expect(guest.getByRole('heading',{name:'Your itinerary'})).toBeVisible()
      await expect(guest.getByRole('heading',{name:'Refill station'})).toBeVisible()
    })
  }finally{
    await ownerContext.close()
    await readerContext?.close()
  }
})

test('mobile travellers opt in, join an outing, chat and withdraw',async({browser},testInfo)=>{
  const day=new Date(Date.now()+7*86400000).toISOString().slice(0,10)
  const contexts=await Promise.all([320,390].map(width=>browser.newContext({viewport:{width,height:844}})))
  const button=(page,name)=>page.getByRole('button',{name,exact:true})
  try{
    const pages=[]
    for(const [index,account] of [owner,reader].entries()){
      const page=await journeyPage(contexts[index],account,'/plan/new')
      pages.push(page)
      await page.getByLabel('Trip name').fill('Mountain break')
      await page.getByLabel('Destination').fill('Manali')
      await page.getByLabel('Departure date').fill(day)
      await button(page,'Create plan').click()
      await expect(page.getByRole('heading',{name:'Mountain break'})).toBeVisible()
      await synced(page)
      await nav(page,'My trips').click()
      await page.getByRole('link',{name:/Travel companions/}).click()
      await button(page,'Photography').click()
      if(!index){
        await page.getByLabel('Host a micro adventure').selectOption('Photo walk')
        await page.getByLabel('Activity day').fill(day)
      }
      await expect(button(page,'Join companion discovery')).toBeDisabled()
      if(!index)await page.screenshot({path:testInfo.outputPath('host-form.png'),fullPage:true})
      await page.getByLabel(/18 or older/).check()
      await button(page,'Join companion discovery').click()
      await expect(button(page,'Withdraw')).toBeVisible()
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width+1)
    }
    const [host,guest]=pages
    await guest.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}))
    await guest.screenshot({path:testInfo.outputPath('companion-match.png'),fullPage:true})
    await button(guest,'Request to join').click()
    await expect(guest.getByText('Request sent')).toBeVisible()
    await button(host,'Refresh matches').click()
    await button(host,'Accept 1 for outing').click()
    await button(host,'Start chat').click()
    await host.getByPlaceholder('Write a message').fill('Meet in the square?')
    await button(host,'Send message').click()
    await expect(host.getByRole('log')).toContainText('Meet in the square?')
    await button(guest,'Refresh matches').click()
    await button(guest,'View messages').click()
    await expect(guest.getByRole('log')).toContainText('Meet in the square?')
    await button(host,'Withdraw').click()
    await host.getByRole('dialog').getByRole('button',{name:'Continue'}).click()
    await expect(button(host,'Join companion discovery')).toBeVisible()
    await button(guest,'Refresh matches').click()
    await expect(guest.getByText(/No matches yet/)).toBeVisible()
  }finally{await Promise.all(contexts.map(c=>c.close()))}
})
