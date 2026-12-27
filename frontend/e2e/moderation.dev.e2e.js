import { test, expect } from '@playwright/test'

test('moderation queue, report submission and appeal forms work with an isolated signed-in fixture', async ({ page }, testInfo) => {
  const owner = 'moderator-fixture'
  const origin = 'http://127.0.0.1:4178'
  const basePin = { id: 'refill-pin', day: 1, title: 'Refill station', type: 'spot', locationName: 'Palolem', ethicalNote: 'Ask your host about refilling water.', tipCategory: 'water', observedOn: '2026-12-10', lastConfirmedAt: '2026-12-18T10:00:00Z', votes: 4, confirmations: 2, moderationState: 'correction_requested' }
  const community = { id: 'coast-diary', createdByUserId: 'another-traveller', author: 'Demo contributor', title: 'Coastal trip', destination: 'Goa', status: 'archived', visibility: 'published', currentDay: 1, days: [], pins: [basePin], plannedStops: [], route: [], routeSamples: [], revision: '1' }
  const reported = { id: 'report-1', title: basePin.title, kind: 'outdated', details: 'The refill point may be closed.', createdAt: '2026-12-20T09:00:00Z', reportedVersion: 'before', version: 'current', moderationState: 'visible', place: 'Palolem', destination: 'Goa', advice: basePin.ethicalNote, observedOn: basePin.observedOn, hasPhoto: false }
  const appeal = { id: 'appeal-1', reportId: 'report-2', title: 'Step-free entrance', decision: 'hidden', originalDecision: 'Review the current access information.', details: 'I checked the entrance again.', createdAt: '2026-12-20T09:10:00Z', version: 'appeal-current', moderationState: 'hidden', advice: 'Ask about step-free access.', destination: 'Jaipur' }
  const signal = { kind: 'vote-burst', subject: 'demo-author', details: { votes: 10, readers: 5, windowMinutes: 10, demo: true }, lastSeen: '2026-12-20T09:10:00Z' }
  const queue = { viewerId: owner, reports: [reported], appeals: [appeal], signals: [signal], decisions: [] }
  const trust = { viewerId: owner, sent: [], received: [{ id: 'own-report', title: 'My demo entry', kind: 'correction', decision: 'hidden', decisionNote: 'Review the details before restoring.', status: 'resolved', canAppeal: true, createdAt: '2026-12-20T10:00:00Z' }], appeals: [] }
  const actions = []
  let travellerReports = [{id:'traveller-report',subject:'Demo traveller',reason:'spam',details:'Fictional report'}]
  await page.route(url => url.origin !== origin, route => route.abort())
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    const method = route.request().method()
    const body = route.request().postDataJSON()
    if (path === '/api/profile') return route.fulfill({ status: 204 })
    if (path === '/api/state') return route.fulfill({ json: { viewerId: owner, trips: [community], isModerator: true, unreadHelpful: 0 } })
    if (path === '/api/moderation/travellers' && method === 'GET') return route.fulfill({ json: travellerReports })
    if (path === '/api/moderation/interaction-feedback') return route.fulfill({ json: {responses:2,comments:1,questions:2,replies:1,immediate:0,digest:2,none:0,notes:['Demo feedback']} })
    if (path === '/api/moderation/travellers/traveller-report' && method === 'PUT') { travellerReports=[]; return route.fulfill({status:204}) }
    if (path === '/api/moderation' && method === 'GET') return route.fulfill({ json: queue })
    if (path === '/api/trust' && method === 'GET') return route.fulfill({ json: trust })
    if (path === '/api/recognition/unread') return route.fulfill({ json: { viewerId: owner, unread: 0 } })
    actions.push({ path, body })
    if (path === '/api/moderation/reports/report-1') {
      queue.reports = []
      queue.decisions.push({ kind: 'Report', decision: body.decision, note: body.note, reviewedAt: '2026-12-21T09:00:00Z' })
    } else if (path === '/api/moderation/appeals/appeal-1') queue.appeals = []
    else if (path === '/api/moderation/signals') queue.signals = []
    else if (path === '/api/trust/reports/own-report/appeal') {
      trust.received[0].canAppeal = false
      trust.appeals = [{ id: 'own-appeal', title: 'My demo entry', status: 'pending', details: body.details, createdAt: '2026-12-21T09:00:00Z' }]
    } else if (path !== '/api/pins/refill-pin/report') return route.fulfill({ status: 404, json: { error: 'Unexpected fixture request' } })
    return route.fulfill({ status: 204 })
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const pageErrors = []
  page.on('pageerror', error => pageErrors.push(error.message))
  await page.goto('/e2e/moderation.fixture.html')
  await expect(page.getByRole('heading', { name: 'Moderation queue' })).toBeVisible({ timeout: 15_000 }).catch(error => {
    throw new Error(`${error.message}\nBrowser errors: ${pageErrors.join('\n')}`)
  })
  await expect(page.getByRole('heading', { name: 'Pending reports (1)' })).toBeVisible()
  await expect(page.getByText('The entry has changed since this report was submitted.', { exact: false })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('moderation-desktop.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  await page.getByRole('region', { name: 'Pending reports' }).screenshot({ path: testInfo.outputPath('moderation-mobile.png') })
  const reportForm = page.getByRole('form', { name: 'Review report: Refill station' })
  await reportForm.getByLabel('Review decision').selectOption('correction_requested')
  await reportForm.getByLabel('Reason for decision').fill('Please update the current refill information.')
  await reportForm.getByRole('button', { name: 'Record decision' }).click()
  await expect(page.getByRole('heading', { name: 'Pending reports (0)' })).toBeVisible()
  expect(actions.find(action => action.path.endsWith('/report-1')).body.expectedVersion).toBe('current')
  await page.getByRole('button', { name: /^appeals \(1\)$/i }).click()
  const appealForm = page.getByRole('form', { name: 'Review appeal: Step-free entrance' })
  await appealForm.getByLabel('Review decision').selectOption('accepted')
  await appealForm.getByLabel('Reason for decision').fill('The entry has been reviewed.')
  await appealForm.getByRole('button', { name: 'Record decision' }).click()
  await expect(page.getByRole('heading', { name: 'Pending appeals (0)' })).toBeVisible()
  await page.getByRole('button', { name: /^signals \(1\)$/i }).click()
  const signalForm = page.getByRole('form', { name: 'Review Concentrated helpful votes' })
  await signalForm.getByLabel('Review notes').fill('Reviewed the test signal.')
  await signalForm.getByRole('button', { name: 'Mark reviewed' }).click()
  await expect(page.getByRole('heading', { name: 'Recognition signals (0)' })).toBeVisible()
  await page.getByText('Traveller reports and beta feedback', { exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Traveller reports', exact: true })).toBeVisible()
  await expect(page.getByText('Fictional report', {exact:true})).toBeVisible()
  await page.getByLabel('Review notes', {exact:true}).last().fill('Reviewed the demo traveller report.')
  await page.getByRole('button', {name:'Close traveller report'}).click()
  await expect(page.getByText('No pending traveller reports.')).toBeVisible()
  await expect(page.getByText('2 responses', {exact:true})).toBeVisible()
  await page.getByRole('button', { name: 'Reports & appeals', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Reports and appeals' })).toBeVisible()
  await page.getByText('Appeal this decision', { exact: true }).click()
  const authorForm = page.getByRole('form', { name: 'Appeal My demo entry' })
  await authorForm.getByLabel('Why should this decision be reconsidered?').fill('I reviewed and corrected the entry.')
  await authorForm.getByRole('button', { name: 'Submit appeal' }).click()
  await expect(page.getByText('I reviewed and corrected the entry.', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: /^explore$/i }).click()
  await page.getByRole('button', { name: 'Practical tips' }).click()
  await expect(page.getByText(/Visited or checked.*Last confirmed/)).toBeVisible()
  await expect(page.getByText(/Update requested\. Check current information/)).toBeVisible()
  await page.getByText('Report or suggest a correction', { exact: true }).click()
  const readerForm = page.getByRole('form', { name: 'Report Refill station' })
  await readerForm.getByRole('combobox', { name: 'Reason' }).selectOption('outdated')
  await readerForm.getByLabel('What should be reviewed?').fill('The refill point has closed.')
  await readerForm.getByRole('button', { name: 'Submit report' }).click()
  await expect(page.getByText('Report submitted. Track it under Profile → Reports & appeals.')).toBeVisible()
  expect(actions.find(action => action.path === '/api/pins/refill-pin/report').body).toEqual({ kind: 'outdated', details: 'The refill point has closed.' })
})
