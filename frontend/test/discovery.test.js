import test from 'node:test'
import assert from 'node:assert/strict'
import {filterDiaries} from '../src/utils/discoveryFilters.js'

test('diary discovery filters combine duration, calendar season and visible travel style',()=>{
  const base={title:'Coastal trip',destination:'Goa',author:'Author',startDate:'2026-01-01',currentDay:3,pins:[{type:'transport',tipCategory:'transport'}]}
  const trips=[{...base,id:'one'},{...base,id:'two',currentDay:10},{...base,id:'three',startDate:'2026-07-01'},{...base,id:'four',pins:[{type:'transport',moderationState:'hidden'}]}]
  assert.deepEqual(filterDiaries(trips,{duration:'short',season:'winter',style:'transport',query:'Goa'}).map(t=>t.id),['one'])
})
