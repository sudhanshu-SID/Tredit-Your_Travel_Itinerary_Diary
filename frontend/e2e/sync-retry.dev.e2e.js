import { test, expect } from '@playwright/test'

test('an online traveller can retry a failed connection from the saved diary', async ({page}) => {
  const url = '/e2e/moderation.fixture.html?view=journey&account=journey-sync&path=/explore'
  let unavailable = false
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (unavailable) return route.fulfill({status:503})
    if (path === '/api/profile') return route.fulfill({status:204})
    if (path === '/api/session') return route.fulfill({json:{viewerId:'journey-sync',trips:[],onboardingComplete:true}})
    return route.fulfill({json:[]})
  })
  await page.goto(url)
  await expect(page.getByText('Diary synced')).toBeVisible()
  unavailable = true
  await page.goto(url)
  await page.getByText('Sync needs attention').click()
  await expect(page.getByText(/Cannot reach Tredit/)).toBeVisible()
  unavailable = false
  await page.getByRole('button',{name:'Sync now'}).click()
  await expect(page.getByText('Diary synced')).toBeVisible()
})
