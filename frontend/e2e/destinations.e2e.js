import {test,expect} from '@playwright/test'
import {readFileSync} from 'node:fs'
import {destinationSights} from '../src/pages/Destination/sights.js'
import {visitSeason} from '../src/utils/visitSeason.js'

const catalog=JSON.parse(readFileSync(new URL('../../backend/src/db/catalog-seed.json',import.meta.url),'utf8').trim())

test('every catalog destination has four or five distinct Google Maps sights',()=>{
  for (const dest of catalog) {
    const {places}=destinationSights(dest)
    expect([4,5],dest.slug).toContain(places.length)
    expect(new Set(places.map(p=>p.name.toLowerCase())).size).toBe(places.length)
    for(const {name,href} of places){
      const url=new URL(href)
      expect(url.origin+url.pathname).toBe('https://www.google.com/maps/search/')
      expect(url.searchParams.get('query')).toContain(name)
      expect(url.searchParams.get('query')).toContain(dest.country)
    }
  }
})

test('guest can browse every Indian state and territory and return from a place guide',async({page,context},testInfo)=>{
  for(const place of catalog) expect(visitSeason(place)?.months,place.slug).toBeTruthy()
  await context.route(url=>url.hostname!=='127.0.0.1',route=>route.abort())
  await page.route('**/api/public/diaries**',route=>route.fulfill({json:{items:[],more:false}}))
  await page.route('**/api/catalog**',route=>{
    const url=new URL(route.request().url())
    const slug=url.pathname.split('/').at(-1)
    return route.fulfill({json:slug==='catalog'?catalog:catalog.find(item=>item.slug===slug)})
  })
  await page.setViewportSize({width:360,height:800})
  await page.goto('/explore?view=destinations')
  await expect(page.locator('.atlas-card')).toHaveCount(36)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await page.screenshot({path:testInfo.outputPath('states.png')})
  await page.getByRole('link',{name:/Rajasthan.*6 places/}).click()
  await expect(page.locator('.atlas-card')).toHaveCount(6)
  await page.getByRole('link',{name:/Jaipur.*Best time to visit/}).click()
  await expect(page.getByRole('region',{name:'Best time to visit'})).toContainText('Nov – Feb')
  const links=page.getByRole('region',{name:'Destination overview'}).locator('li a')
  await expect(links).toHaveCount(5)
  await expect(links.filter({hasText:'Nahargarh Fort'})).toHaveAttribute('href',/Nahargarh%20Fort.*Jaipur/)
  await page.getByRole('link',{name:'Back to destinations'}).click()
  await expect(page.getByRole('heading',{name:'Rajasthan'})).toBeVisible()
  await page.getByRole('link',{name:'All states & territories'}).click()
  await expect(page.locator('.atlas-card')).toHaveCount(36)
})
