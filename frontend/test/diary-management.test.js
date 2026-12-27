import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

test('the diary detail exposes management and publication preview only to its owner', async (t) => {
  const vite = await createServer({ server: { middlewareMode: true, ws: false }, logLevel: 'silent' })
  t.after(() => vite.close())
  const { default: TripDetail } = await vite.ssrLoadModule('/src/pages/TripDetail/TripDetail.jsx')
  const { useStore } = await vite.ssrLoadModule('/src/store/useStore.js')
  const trip = {
    id: 'sample',
    createdByUserId: 'author',
    author: 'Contributor',
    title: 'Coastal diary',
    destination: 'Goa',
    visibility: 'private',
    status: 'archived',
    days: [],
    pins: [{ id: 'pin', day: 1, title: 'Refill station', type: 'spot', ethicalNote: 'Carry a bottle' }],
  }
  const initial = useStore.getInitialState()
  const previous = { user: initial.user, trips: initial.trips }
  function render(user) {
    // Zustand uses its initial snapshot during server rendering.
    Object.assign(initial, { user: { id: user }, trips: [trip] })
    return renderToStaticMarkup(
      createElement(MemoryRouter, { initialEntries: ['/trip/sample'] },
        createElement(Routes, null, createElement(Route, {
          path: '/trip/:id',
          element: createElement(TripDetail),
        })),
      ),
    )
  }
  try {
    const owner = render('author')
    assert.match(owner, /Edit trip details/)
    assert.match(owner, /Delete diary/)
    assert.match(owner, /Edit pin/)
    assert.match(owner, /Preview and publish/)
    const reader = render('reader')
    // Shared content is withheld until a live access check succeeds.
    assert.match(reader, /Shared diary/)
    assert.doesNotMatch(reader, /Refill station|Carry a bottle/)
    assert.doesNotMatch(reader, /Edit trip details|Delete diary|Edit pin|Preview and publish|View private route/)
  } finally {
    Object.assign(initial, previous)
  }
})
