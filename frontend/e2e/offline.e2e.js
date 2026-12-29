import { test, expect } from '@playwright/test'
import { Buffer } from 'node:buffer'

async function prepareOffline(page, context, trips = []) {
  const origin = 'http://127.0.0.1:4178'
  await page.route(url => url.origin !== origin && url.hostname !== 'res.cloudinary.com', route => route.abort())
  // Keep browser fixtures independent of the external CDN.
  await context.route('https://res.cloudinary.com/**/tredit/catalog/*.jpg', route =>
    route.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"/>'}))
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 12.9, longitude: 77.6 })
  await page.goto('/')
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  await page.waitForFunction(() => document.documentElement.dataset.treditOfflineReady === 'true')
  await page.evaluate(async (trips) => {
    await navigator.serviceWorker.ready
    // Seed a synthetic account as if it had previously completed an online sign-in.
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('tredit-offline-v1', 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('accounts')
        request.result.createObjectStore('editors')
      }
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        const tx = db.transaction('accounts', 'readwrite')
        tx.objectStore('accounts').put({
          owner: { id: 'offline-traveller', name: 'Offline traveller' },
          trips, pending: [], blocked: null,
        }, 'offline-traveller')
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onerror = () => reject(tx.error)
      }
    })
    localStorage.setItem('tredit-offline-account', 'offline-traveller')
    localStorage.setItem('tredit-welcome-offline-traveller', '1')
  }, trips)
  await context.setOffline(true)
  // Older headless Chromium builds may keep navigator.onLine true on a
  // service-worker navigation even while the network is disabled. The fixture
  // explicitly exercises offline startup; HTTP still remains disabled.
  await context.addInitScript(()=>{
    if(navigator.onLine)Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false})
  })
  await page.evaluate(() => localStorage.setItem('tredit-offline-account', 'offline-traveller'))
}

test('About is public and its chapters, manifest and icons work offline', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route(url => url.origin !== 'http://127.0.0.1:4178', route => route.abort())
  await page.goto('/about')
  await expect(page.getByRole('heading', {name:'Meet Tredit'})).toBeVisible()
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.json')
  const info = await page.evaluate(async () => {
    const manifest = await (await fetch('/manifest.json')).json()
    const icons = await Promise.all(manifest.icons.map(async ({src}) => {
      const bitmap = await createImageBitmap(await (await fetch(src)).blob())
      return bitmap.width
    }))
    return { display: manifest.display, icons }
  })
  expect(info).toEqual({display:'standalone',icons:[192,512,512]})
  for (let i = 1; i < 7; i++) {
    await page.locator('.about footer button').click()
    await expect(page.locator('.about footer div')).toHaveText('0' + (i + 1) + ' / 07')
    if(i===3)await expect(page.getByRole('link',{name:'Find companions'})).toHaveAttribute('href','/explore?view=companions')
    await expect(page.locator('.about-story section').nth(i)).toBeInViewport({ratio:0.9})
  }
  await expect(page.getByRole('link', {name:'Start my diary'})).toHaveAttribute('href','/trip')
  await page.getByRole('button', {name:'Back to top'}).click()
  await expect(page.locator('.about footer div')).toHaveText('01 / 07')
  for (const [file,heading] of [['privacy','Privacy policy'],['terms','Terms and conditions'],['safety','Safety and reporting']]) {
    await page.goto('/'+file+'.html')
    await expect(page.locator('h1')).toHaveText(heading)
    await expect(page.locator('a[href^="mailto:"]')).toBeVisible()
  }
  await page.goto('/about')
  await expect(page.getByRole('heading',{name:'Meet Tredit'})).toBeVisible()
})

test('homepage mission explains Tredit on desktop and mobile', async ({ page, context }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await prepareOffline(page, context)
  await page.goto('/')
  const headline = page.getByRole('heading', { name: /Your travels.*Your diary/ })
  await expect(headline).toBeVisible()
  await expect(page.getByRole('link', { name: 'Start my diary' })).toHaveAttribute('href', '/trip')
  await expect(page.locator('.postcards a')).toHaveCount(3)
  const destination = page.getByPlaceholder('Where to next?')
  await destination.click()
  await expect(destination).toHaveCSS('outline-style','none')
  await expect(destination).toHaveCSS('box-shadow','none')
  await expect(page.getByText('~A fellow traveller SID')).toBeVisible()
  const background = await page.locator('.travel-hero').evaluate(el => getComputedStyle(el).backgroundImage)
  expect(background).toContain('zanskar')
  expect(await page.evaluate(async url => (await fetch(url)).ok, background.match(/url\("([^"]+)"\)/)[1])).toBe(true)
  const mission = page.getByRole('region', { name: 'Every journey can help the next.' })
  const learnMore = page.getByRole('link', { name: 'How Tredit works' })
  await expect(learnMore).toHaveAttribute('href', '#how-tredit-works')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.screenshot({ path: testInfo.outputPath('home-desktop.png') })
  await learnMore.click()
  await expect(mission).toBeInViewport()
  await expect(mission.getByRole('heading', { name: 'Before you travel' })).toBeVisible()
  await expect(mission.getByRole('heading', { name: 'While you travel' })).toBeVisible()
  await expect(mission.getByRole('heading', { name: 'After your trip' })).toBeVisible()
  await expect(mission.getByRole('link', { name: 'Plan a trip' })).toHaveAttribute('href', '/plan/new')
  await expect(mission.getByRole('link', { name: 'Start a travel diary' })).toHaveAttribute('href', '/trip')
  await expect(mission.getByRole('link', { name: 'Open your trip history' })).toHaveAttribute('href', '/ledger')
  await expect(mission.getByRole('link', { name: 'Explore community diaries' })).toHaveAttribute('href', '/explore')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1441)
  await mission.screenshot({ path: testInfo.outputPath('mission-desktop.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(headline).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  await page.screenshot({ path: testInfo.outputPath('home-mobile.png') })
  await learnMore.click()
  await expect(mission).toBeInViewport()
  await mission.screenshot({ path: testInfo.outputPath('mission-mobile.png') })
  await mission.getByRole('link', { name: 'Plan a trip' }).click()
  await expect(page.getByLabel('Trip name')).toBeVisible()
})

test('practical tips can be searched by category, destination and original advice', async ({ page, context }, testInfo) => {
  const base = { createdByUserId: 'offline-traveller', author: 'Offline traveller', status: 'archived', visibility: 'published', startDate: '2026-12-01T10:00:00Z', currentDay: 1, route: [], routeSamples: [], days: [], plannedStops: [], revision: '1' }
  const trips = [
    { ...base, id: 'goa-diary', title: 'Goa memories', destination: 'Goa', pins: [
      { id: 'public-water', day: 1, title: 'Refill station', locationName: 'Palolem', type: 'spot', ethicalNote: 'Ask your host about drinking-water refills.', tipCategory: 'water', votes: 4, observedOn: '2026-01-12', lastConfirmedAt: '2026-02-10T09:00:00Z' },
      { id: 'legacy-tip', day: 1, title: 'Market advice', type: 'food', ethicalNote: 'Bring a reusable shopping bag.', votes: 0 },
      { id: 'hidden-tip', day: 1, title: 'Hidden refill', type: 'spot', ethicalNote: 'Removed advice', tipCategory: 'water', moderationState: 'hidden' },
    ] },
    { ...base, id: 'jaipur-diary', title: 'Jaipur memories', destination: 'Jaipur', pins: [{ id: 'public-access', title: 'Step-free access', type: 'spot', day: 1, ethicalNote: 'Ask about accessible entrances.', tipCategory: 'accessibility', votes: 0 }] },
    { ...base, id: 'private-diary', title: 'Private Goa memories', destination: 'Goa', visibility: 'private', pins: [{ id: 'private-water', title: 'Private refill', type: 'spot', day: 1, ethicalNote: 'Refill here', tipCategory: 'water' }] },
  ]
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await prepareOffline(page, context, trips)
  await page.setViewportSize({ width: 360, height: 780 })
  await page.goto('/')
  const community = page.getByRole('region', { name: 'Community Diaries' })
  await expect(community.getByRole('link', { name: /Goa memories/ })).toHaveAttribute('href', '/trip/goa-diary')
  await expect(community.getByText('Private Goa memories')).toHaveCount(0)
  await community.getByRole('link', { name: 'Explore diaries' }).click()
  const filters = page.getByRole('button', { name: /Filters/ })
  await filters.click()
  await page.getByRole('combobox', { name: 'Duration' }).selectOption('short')
  await filters.click()
  await expect(filters).toHaveAttribute('aria-expanded', 'false')
  await expect(page).toHaveURL(/duration=short/)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/explore?view=tips')
  await expect(page.getByRole('heading', { name: 'Find practical travel tips' })).toBeVisible()
  await expect(page.getByText('3 tips found')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Private refill' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Hidden refill' })).toHaveCount(0)
  await expect(page.getByText(/Visited or checked.*Last confirmed/)).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('tips-desktop.png') })
  await page.getByRole('combobox', { name: 'Tip category' }).selectOption('water')
  await expect(page.getByText('1 tip found')).toBeVisible()
  await page.getByRole('searchbox', { name: 'Search tips' }).fill('goa refill')
  await expect(page.getByRole('heading', { name: 'Refill station' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('searchbox', { name: 'Search tips' })).toHaveValue('goa refill')
  await expect(page.getByRole('combobox', { name: 'Tip category' })).toHaveValue('water')
  await page.getByRole('link', { name: 'Read tip in diary: Refill station' }).click()
  await expect(page).toHaveURL(/goa-diary#pin-public-water$/)
  await expect(page.locator('#pin-public-water')).toBeFocused()

  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => localStorage.setItem('tredit-theme', 'dark'))
  await page.goto('/destination/goa')
  await expect(page.getByRole('heading', { name: 'Practical tips for Goa' })).toBeVisible()
  await expect(page.getByText('2 tips found')).toBeVisible()
  await page.getByRole('combobox', { name: 'Tip category' }).selectOption('general')
  await expect(page.getByRole('heading', { name: 'Market advice' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Refill station' })).toHaveCount(0)
  await page.getByRole('searchbox', { name: 'Search tips' }).fill('no matches')
  await expect(page.getByRole('heading', { name: 'No matching tips' })).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByText('2 tips found')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  await page.goto('/explore?view=tips&category=water')
  await expect(page.getByRole('heading', { name: 'Refill station' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('tips-mobile.png') })
})

test('contribution history shows earned points and confirmations separately on desktop and mobile', async ({ page, context }, testInfo) => {
  const base = { createdByUserId: 'offline-traveller', author: 'Offline traveller', status: 'archived', visibility: 'published', startDate: '2026-12-01T10:00:00Z', currentDay: 1, route: [], routeSamples: [], days: [], plannedStops: [], revision: '1' }
  const trips = [
    { ...base, id: 'contribution-diary', title: 'Coastal memories', destination: 'Goa', pins: [
      { id: 'water-tip', day: 1, title: 'Refill station', type: 'spot', ethicalNote: 'Refill your bottle', tipCategory: 'water', votes: 4, confirmations: 2, timestamp: '2026-12-01T10:00:00Z' },
      { id: 'waste-tip', day: 1, title: 'Waste collection', type: 'spot', ethicalNote: 'Ask about waste collection', tipCategory: 'waste', votes: 2, confirmations: 1 },
      { id: 'copied-tip', day: 1, title: 'Copied advice', type: 'spot', ethicalNote: 'Copied advice', sourceAuthor: 'Original author', votes: 99 },
    ] },
    { ...base, id: 'private-contribution', title: 'Private memories', destination: 'Goa', visibility: 'private', pins: [{ id: 'private-tip', title: 'Private tip', type: 'spot', day: 1, ethicalNote: 'Private advice', votes: 99 }] },
  ]
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await prepareOffline(page, context, trips)
  await page.goto('/profile?tab=contributions')
  const contributions = page.getByRole('region', { name: 'Your contributions' })
  await expect(contributions).toBeVisible()
  await expect(contributions.getByText('6', { exact: true })).toBeVisible()
  await expect(contributions.getByText('3', { exact: true })).toBeVisible()
  await expect(contributions.getByText('First tip shared')).toBeVisible()
  await expect(contributions.getByText('Advice confirmed by a traveller')).toBeVisible()
  await expect(contributions.getByRole('row', { name: /Water conservation/ })).toContainText('4')
  await expect(contributions.getByRole('row', { name: /Waste management/ })).toContainText('2')
  await expect(contributions.getByRole('region', { name: 'Published tip history' }).getByRole('link', { name: 'Refill station' })).toHaveAttribute('href', '/trip/contribution-diary#pin-water-tip')
  await expect(contributions.getByRole('link', { name: 'Copied advice' })).toHaveCount(0)
  await expect(contributions.getByRole('link', { name: 'Private tip' })).toHaveCount(0)
  await expect(contributions.getByText('Connect to see helpful vote activity.')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('recognition-desktop.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => localStorage.setItem('tredit-theme', 'dark'))
  await page.reload()
  await expect(contributions).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  await contributions.screenshot({ path: testInfo.outputPath('recognition-mobile.png') })
  await contributions.getByRole('link', { name: 'Refill station' }).click()
  await expect(page.locator('#pin-water-tip')).toBeFocused()
  await expect(page.getByText('4 helpful votes · 2 confirmations')).toBeVisible()
})

test('a previously opened diary can capture offline and reload without Clerk or the API', async ({ page, context }) => {
  await prepareOffline(page, context)
  await page.goto('/trip')
  await expect(page.getByRole('heading', { name: 'Start a diary' })).toBeVisible({ timeout: 12_000 })
  await page.getByLabel('Trip name').fill('Offline journey')
  await page.getByLabel('Destination').fill('Goa')
  await page.getByRole('button', { name: 'Start my trip' }).click()
  await page.getByRole('button', { name: 'Map and timeline' }).click()
  await page.getByRole('button', { name: 'Get current location' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Current location' })).toBeVisible()
  const recordedBeforeConsent = await page.evaluate(() => new Promise(resolve => {
    const open = indexedDB.open('tredit-offline-v1', 1)
    open.onsuccess = () => {
      const db = open.result
      const read = db.transaction('accounts').objectStore('accounts').get('offline-traveller')
      read.onsuccess = () => { resolve(read.result.pending.some(op => op.kind === 'route')); db.close() }
    }
  }))
  expect(recordedBeforeConsent).toBe(false)
  await expect(page.locator('.app-content')).toHaveCSS('background-image', /terrain\.svg/)
  await page.getByRole('button', { name: 'Add a pin' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Pin title' }).fill('Refill stop')
  await dialog.getByText('Place & GPS').click()
  await dialog.getByRole('textbox', { name: 'Place name' }).fill('Station')
  await dialog.getByText('Travel tip & date').click()
  await dialog.getByRole('textbox', { name: 'Responsible travel tip (optional)' }).fill('Ask the host about refilling water bottles.')
  await dialog.getByRole('combobox', { name: /Tip category/ }).selectOption('water')
  await dialog.getByLabel(/Date visited or checked/).fill('2026-01-12')
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'refill.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jJtoAAAAASUVORK5CYII=', 'base64'),
  })
  await dialog.getByRole('button', { name: 'ADD TO TIMELINE' }).click()
  await expect(page.getByRole('heading', { name: 'Refill stop' })).toBeVisible()
  await page.getByRole('button', { name: /start GPS/i }).click()
  await expect.poll(async () => page.evaluate(async () => {
    return new Promise(resolve => {
      const open = indexedDB.open('tredit-offline-v1', 1)
      open.onsuccess = () => {
        const db = open.result
        const read = db.transaction('accounts').objectStore('accounts').get('offline-traveller')
        read.onsuccess = () => { resolve(read.result.pending.some(op => op.kind === 'route')); db.close() }
      }
    })
  })).toBe(true)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByText('Paused while hidden', { exact: true })).toBeVisible()
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByRole('button', { name: /start GPS/i })).toBeVisible()
  await page.getByRole('button', { name: /start GPS/i }).click()
  await expect.poll(async () => page.evaluate(() => new Promise(resolve => {
    const open = indexedDB.open('tredit-offline-v1', 1)
    open.onsuccess = () => {
      const db = open.result
      const read = db.transaction('accounts').objectStore('accounts').get('offline-traveller')
      read.onsuccess = () => {
        resolve(new Set(read.result.pending.filter(op => op.kind === 'route').map(op => op.body.segmentId)).size)
        db.close()
      }
    }
  }))).toBe(2)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Refill stop' })).toBeVisible()
  await expect(page.getByText('Water conservation', { exact: true })).toBeVisible()
  await expect(page.getByText(/Visited or checked/)).toBeVisible()
  await expect(page.getByRole('img', { name: 'Refill stop' })).toHaveAttribute('src', /^data:image\/png;base64,/)
  await expect(page.getByRole('button', { name: /start GPS/i })).toBeVisible()
  await page.getByRole('button', { name: 'Edit pin' }).click()
  await page.getByRole('dialog').getByRole('textbox', { name: 'Pin title' }).fill('Refill station')
  await page.getByRole('dialog').getByText(/Place & GPS/).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Use latest recorded point' }).click()
  await expect(page.getByText('Recorded route point attached', { exact: false })).toBeVisible()
  await page.getByLabel('Allow readers to open this saved map point for directions').check()
  // The editor's unsaved input survives a separate reload.
  await expect.poll(async () => page.evaluate(async () => new Promise(resolve => {
    const request = indexedDB.open('tredit-offline-v1', 1)
    request.onsuccess = () => {
      const db = request.result
      const all = db.transaction('editors').objectStore('editors').getAll()
      all.onsuccess = () => { resolve(all.result.some(draft => draft.title === 'Refill station')); db.close() }
    }
  }))).toBe(true)
  await page.reload()
  await page.getByRole('button', { name: 'Edit pin' }).click()
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Pin title' })).toHaveValue('Refill station')
  await expect(page.getByText('Recorded route point attached', { exact: false })).toBeVisible()
  await expect(page.getByLabel('Allow readers to open this saved map point for directions')).toBeChecked()
  await page.getByRole('button', { name: 'SAVE CHANGES' }).click()
  await expect(page.getByRole('heading', { name: 'Refill station' })).toBeVisible()
  await expect(page.getByText('Linked to a recorded route point', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Finish trip', exact:true }).click()
  await page.getByRole('dialog', {name:'Finish this trip?'}).getByRole('button',{name:'Finish trip'}).click()
  await expect(page.getByRole('heading', { name: 'Trip History' })).toBeVisible()
  await page.reload()
  await expect(page.getByText('Offline journey', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: /Offline journey/ }).click()
  await page.getByRole('button', { name: 'View private route' }).click()
  await expect(page.getByLabel('Route day')).toBeVisible()
  await page.getByLabel('Route day').selectOption('1')
  await expect(page.getByRole('region', { name: 'Recorded route summary' }).getByText('Recorded distance')).toBeVisible()
  await page.getByRole('button', { name: 'Preview and publish' }).click()
  await expect(page.getByRole('link', { name: 'Directions in Google Maps' })).toHaveAttribute('href', /destination=12.9%2C77.6/)
  const cachedUrls = await page.evaluate(async () =>
    (await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url)))).flat(),
  )
  expect(cachedUrls.every(url => !new URL(url).pathname.startsWith('/api/'))).toBe(true)
  await page.close()
  const reopened = await context.newPage()
  await reopened.goto('/ledger')
  await expect(reopened.getByText('Offline journey', { exact: true })).toBeVisible()
  await reopened.goto('/profile')
  await reopened.getByRole('button', { name: 'Sign out' }).click()
  await reopened.getByRole('dialog',{name:'Sign out of Tredit?'}).getByRole('button',{name:'Sign out'}).click()
  await expect(reopened.getByRole('heading', { name: 'Your diary is locked' })).toBeVisible()
  await reopened.reload()
  await expect(reopened.getByRole('heading', { name: 'Your diary is locked' })).toBeVisible()
})

test('an independent offline itinerary can be customized, started and compared with the actual diary', async ({ page, context }) => {
  await prepareOffline(page, context)
  await page.goto('/ledger?tab=future')
  await page.getByRole('link', { name: 'Plan a trip' }).click()
  await page.getByLabel('Trip name').fill('Kerala weekend')
  await page.getByLabel('Destination').fill('Kerala')
  await page.getByLabel('Departure date (optional)').fill('2027-01-10')
  await page.getByLabel('Duration (days)').fill('3')
  await page.getByRole('button', { name: 'Create plan' }).click()
  await expect(page.getByRole('heading', { name: 'Kerala weekend' })).toBeVisible()
  const plan = page.getByRole('region', { name: 'Itinerary plan' })
  await expect(plan.getByText(/3 days/)).toBeVisible()

  await plan.getByRole('button', { name: 'Add a stop' }).click()
  let form = plan.getByRole('form', { name: 'Add planned stop' })
  await form.getByLabel('Stop name').fill('Local café')
  await form.getByLabel('Place name (optional)').fill('Old town')
  await form.getByRole('button',{name:'Close editor'}).click()
  await plan.getByRole('button',{name:'Add a stop'}).click()
  await expect(form.getByLabel('Stop name')).toHaveValue('Local café')
  await expect(form.getByLabel('Place name (optional)')).toHaveValue('Old town')
  await form.getByRole('button', { name: 'Save stop' }).click()
  await expect(plan.getByRole('heading', { name: 'Local café' })).toBeVisible()

  await plan.getByRole('button', { name: 'Add a stop' }).click()
  form = plan.getByRole('form', { name: 'Add planned stop' })
  await form.getByLabel('Stop name').fill('Beach walk')
  await form.getByLabel('Planning notes').fill('Check the tide before leaving')
  await form.getByLabel('Planned day').selectOption('2')
  await form.getByRole('button', { name: 'Save stop' }).click()
  await expect(plan.getByRole('heading', { name: 'Beach walk' })).toBeVisible()
  await expect(plan.getByLabel('Itinerary day')).toHaveValue('2')
  await plan.getByRole('button', { name: 'Edit stop' }).click()
  const editing = plan.getByRole('form', { name: 'Edit planned stop' })
  await editing.getByLabel('Planned day').selectOption('1')
  await editing.getByRole('button', { name: 'Save stop' }).click()
  await expect(plan.getByLabel('Itinerary day')).toHaveValue('1')
  await plan.getByRole('button', { name: 'Move Beach walk up' }).click()
  await expect(plan.locator('article h3')).toHaveText(['Beach walk', 'Local café'])
  await plan.getByRole('button', { name: 'Edit dates' }).click()
  await plan.getByLabel('Duration (days)').fill('2')
  await plan.getByRole('button',{name:'Close editor'}).click()
  await plan.getByRole('button',{name:'Edit dates'}).click()
  await expect(plan.getByLabel('Duration (days)')).toHaveValue('2')
  await plan.getByRole('button', { name: 'Save dates' }).click()
  await expect(plan.getByText(/2 days/)).toBeVisible()

  await page.reload()
  await expect(plan.locator('article h3')).toHaveText(['Beach walk', 'Local café'])
  await page.getByRole('button', { name: 'Start this trip' }).click()
  await expect(page.getByRole('heading', { name: 'Original itinerary' })).toBeVisible()
  await expect(page.getByText('Your diary is empty.', { exact: false })).toBeVisible()
  const beach = plan.locator('article').filter({ hasText: 'Beach walk' })
  await beach.getByRole('button', { name: 'Skipped', exact: true }).click()
  await expect(beach.getByRole('button', { name: 'Skipped', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: /END DAY 1 & START NEXT/i }).click()
  await expect(plan.getByLabel('Itinerary day')).toHaveValue('2')
  await plan.getByLabel('Itinerary day').selectOption('1')
  const cafe = plan.locator('article').filter({ hasText: 'Local café' })
  await cafe.getByRole('button', { name: 'Record visit' }).click()
  const pin = page.getByRole('dialog')
  await expect(pin.getByRole('textbox', { name: 'Pin title' })).toHaveValue('Local café')
  await expect(pin.getByRole('textbox', { name: 'Notes' })).toHaveValue('')
  await pin.getByRole('textbox', { name: 'Notes' }).fill('Had tea after arriving a day late')
  await pin.getByRole('button', { name: 'ADD TO TIMELINE' }).click()
  await expect(pin).toBeHidden()
  await expect(cafe.getByRole('button', { name: 'Visited', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(cafe.getByText('Day 2 · Local café')).toBeVisible()
  await expect(page.getByText('Had tea after arriving a day late', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Finish trip', exact:true }).click()
  await page.getByRole('dialog', {name:'Finish this trip?'}).getByRole('button',{name:'Finish trip'}).click()
  await page.getByRole('link', { name: /Kerala weekend/ }).click()
  await expect(page.getByRole('heading', { name: 'Original itinerary' })).toBeVisible()
  await expect(page.getByText('Had tea after arriving a day late', { exact: true })).toBeVisible()
  await plan.getByLabel('Itinerary day').selectOption('1')
  await expect(plan.getByText('Day 2 · Local café')).toBeVisible()
  await expect(plan.getByText(/1 visited · 1 skipped · 0 pending/)).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Original itinerary' })).toBeVisible()
  await expect(page.getByText('Had tea after arriving a day late', { exact: true })).toBeVisible()
})

test('denied GPS permission still permits manual places and map-picked pin locations', async ({ page, context }) => {
  await prepareOffline(page, context)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition(_success, fail) { queueMicrotask(() => fail({ code: 1 })) },
        watchPosition(_success, fail) { queueMicrotask(() => fail({ code: 1 })); return 1 },
        clearWatch() {},
      },
    })
  })
  await page.goto('/trip')
  await page.getByLabel('Trip name').fill('Manual journey')
  await page.getByLabel('Destination').fill('Goa')
  await page.getByRole('button', { name: 'Start my trip' }).click()
  await page.getByRole('button', { name: /start GPS/i }).click()
  await expect(page.getByText('Permission denied', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /start GPS/i })).toBeVisible()
  await page.getByRole('button', { name: 'Place', exact: true }).click()
  let pin = page.getByRole('dialog')
  await expect(pin.getByRole('button', { name: 'spot', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await pin.getByText(/Place & GPS/).click()
  await pin.getByRole('button', { name: 'Attach current GPS location' }).click()
  await pin.getByRole('textbox', { name: 'Pin title' }).fill('Manual waterfall stop')
  await pin.getByRole('textbox', { name: 'Place name' }).fill('Village trail')
  await pin.getByRole('button', { name: 'ADD TO TIMELINE' }).click()
  await expect(pin).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Manual waterfall stop' })).toBeVisible()
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  const search = page.getByRole('searchbox', { name: 'Search diary entries' })
  await search.fill('unmatched')
  await expect(page.getByText('No matching entries')).toBeVisible()
  await search.fill('village')
  await expect(page.getByRole('heading', { name: 'Manual waterfall stop' })).toBeVisible()
  await page.getByRole('button', { name: 'Timeline', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Directions in Google Maps' })).toHaveAttribute('href', /destination=Village\+trail%2C\+Goa/)
  await page.getByRole('button', { name: /END DAY 1 & START NEXT/i }).click()
  await page.getByRole('button', { name: 'Undo last day' }).click()
  await expect(page.getByRole('button', { name: /END DAY 1 & START NEXT/i })).toBeVisible()
  await page.getByRole('button', { name: /END DAY 1 & START NEXT/i }).click()
  await expect(page.getByRole('button', { name: /END DAY 2 & START NEXT/i })).toBeVisible()

  await page.getByRole('button', { name: 'Add a pin' }).click()
  pin = page.getByRole('dialog')
  await pin.getByRole('textbox', { name: 'Pin title' }).fill('Map location')
  await pin.getByText(/Place & GPS/).click()
  await pin.getByRole('button', { name: 'Choose location on map' }).click()
  const picker = pin.getByRole('region', { name: 'Choose a map location' })
  await picker.locator('.leaflet-container').click({ position: { x: 120, y: 100 } })
  await picker.getByRole('button', { name: 'Use selected location' }).click()
  await expect(pin.getByText('Approximate map position attached')).toBeVisible()
  await pin.getByRole('button', { name: 'ADD TO TIMELINE' }).click()
  await expect(pin).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Map location' })).toBeVisible()
  await page.getByRole('button', { name: 'Undo last day' }).click()
  await page.getByRole('dialog', {name:'Undo day 2?'}).getByRole('button',{name:'Undo day'}).click()
  await expect(page.getByRole('button', { name: /END DAY 1 & START NEXT/i })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Map location' })).toBeVisible()
  const pending = await page.evaluate(() => new Promise(resolve => {
    const open = indexedDB.open('tredit-offline-v1', 1)
    open.onsuccess = () => {
      const db = open.result
      const read = db.transaction('accounts').objectStore('accounts').get('offline-traveller')
      read.onsuccess = () => { resolve(read.result.pending); db.close() }
    }
  }))
  expect(pending.some(op => op.kind === 'route')).toBe(false)
  expect(pending.find(op => op.body.title === 'Manual waterfall stop').body.lat).toBeUndefined()
  expect(pending.find(op => op.body.title === 'Map location').body.locationSource).toBe('map')
})

test('community map draft is retained offline and can be queued for publication', async ({ page, context }) => {
  await prepareOffline(page, context)
  await page.goto('/explore/map')
  await page.getByRole('button', { name: 'Add a spot' }).click()
  let form = page.getByRole('form', { name: 'Practical spot details' })
  await form.getByLabel('Spot name').fill('Offline refill')
  await form.getByLabel('Place or neighbourhood').fill('Goa')
  await form.getByRole('combobox', { name: 'Category' }).selectOption('water')
  await form.getByLabel('Useful advice').fill('Ask nearby staff about refills.')
  await form.getByRole('button', { name: 'Use my location' }).click()
  await expect(form.getByText('12.90000, 77.60000')).toBeVisible()
  await form.getByRole('button', { name: 'Save draft and close', exact: true }).last().click()
  await page.reload()
  await page.getByRole('button', { name: 'Resume draft' }).click()
  form = page.getByRole('form', { name: 'Practical spot details' })
  await expect(form.getByLabel('Spot name')).toHaveValue('Offline refill')
  await form.getByRole('checkbox').check()
  await form.getByRole('button', { name: 'Save for publishing when connected' }).click()
  await expect(page.getByRole('heading', { name: 'My spots' })).toBeVisible()
  await expect(page.getByText('Waiting to publish')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: /My spots.*pending/ }).click()
  await expect(page.getByRole('heading', { name: 'Offline refill' })).toBeVisible()
})

test('first visit, browser back and keyboard diary editing preserve unfinished work', async ({ page, context }) => {
  await page.setViewportSize({width:320,height:640})
  await page.emulateMedia({reducedMotion:'reduce'})
  await prepareOffline(page, context)
  await page.evaluate(()=>localStorage.removeItem('tredit-welcome-offline-traveller'))
  await page.goto('/')
  await expect(page).toHaveURL(/\/onboarding$/)
  await page.getByRole('link',{name:'Go to Home'}).click()
  await expect(page.getByRole('heading',{name:/Your travels.*Your diary/})).toBeVisible()
  await page.getByRole('link',{name:'Start planning',exact:true}).click()
  await expect(page.locator('#main-content')).toBeFocused()
  await expect(page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'My trips'})).toHaveAttribute('aria-current','page')
  const name=page.getByLabel('Trip name')
  await name.fill('Unfinished coast plan')
  await page.getByLabel('Destination').fill('Goa')
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Home',exact:true}).click()
  await page.goBack()
  await expect(name).toHaveValue('Unfinished coast plan')
  await page.reload()
  await expect(name).toHaveValue('Unfinished coast plan')
  await expect(page.getByLabel('Destination')).toHaveValue('Goa')
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Diary',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Start a diary'})).toBeVisible()
  await page.getByLabel('Trip name').fill('Travel diary draft')
  await page.getByLabel('Destination').fill('Goa')
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Home',exact:true}).click()
  await page.goBack()
  await expect(page.getByRole('heading',{name:'Start a diary'})).toBeVisible()
  await expect(page.getByLabel('Trip name')).toHaveValue('Travel diary draft')
  await page.getByRole('button',{name:'Start my trip'}).click()
  const add=page.getByRole('button',{name:'Add a pin'})
  await add.click()
  const dialog=page.getByRole('dialog',{name:'Add a pin'})
  const title=dialog.getByRole('textbox',{name:'Pin title'})
  await expect(title).toBeFocused()
  await title.fill('Unfinished pin')
  await page.keyboard.press('Tab')
  expect(await page.evaluate(()=>Boolean(document.activeElement.closest('dialog[open]')))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(add).toBeFocused()
  await add.click()
  await expect(title).toHaveValue('Unfinished pin')
})

test('narrow mobile shell under a simulated slower connection and CPU', async ({page,context},testInfo)=>{
  test.setTimeout(120000)
  await page.setViewportSize({width:360,height:700})
  const cdp=await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:75000})
  const started=Date.now()
  await prepareOffline(page,context)
  const shellReadyMs=Date.now()-started
  const startedOffline=Date.now()
  await cdp.send('Network.emulateNetworkConditions',{offline:true,latency:150,downloadThroughput:200000,uploadThroughput:75000})
  await page.goto('/plan/new')
  await expect(page.getByRole('heading',{name:'Plan a trip'})).toBeVisible({timeout:20000})
  await expect(page.getByLabel('Trip name')).toBeEnabled({timeout:20000})
  const offlinePlanReadyMs=Date.now()-startedOffline
  await testInfo.attach('mobile-performance',{body:JSON.stringify({cpuSlowdown:4,latencyMs:150,downloadBytesPerSecond:200000,shellReadyMs,offlinePlanReadyMs}),contentType:'application/json'})
  console.log({shellReadyMs,offlinePlanReadyMs})
})

test('destination photos and credits work offline without replacing the app shell', async ({page,context})=>{
  await prepareOffline(page,context)
  await page.goto('/destination/goa')
  await expect.poll(()=>page.locator('main header img').evaluate(img=>img.naturalWidth)).toBeGreaterThan(0)
  await page.getByRole('link',{name:'Photo credit',exact:true}).click()
  await expect(page.locator('article#goa')).toBeVisible()
  await page.goto('/destination/goa')
  await expect(page.getByRole('heading',{name:'Goa at a glance'})).toBeVisible()
})
