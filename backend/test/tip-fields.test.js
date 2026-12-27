import test from 'node:test'
import assert from 'node:assert/strict'
import { pinFields } from '../src/diary-fields.js'

test('tip categories are validated and compatible with older pin editors', () => {
  const body = { title: 'Refill point', type: 'spot', ethicalNote: 'Ask about refills' }
  assert.equal(pinFields(body).tipCategory, null)
  for (const tipCategory of ['water', 'waste', 'transport', 'local-economy', 'wildlife', 'culture', 'stays', 'accessibility']) {
    assert.equal(pinFields({ ...body, tipCategory }).tipCategory, tipCategory)
  }
  assert.equal(pinFields(body, { tipCategory: 'water' }).tipCategory, 'water')
  assert.equal(pinFields({ ...body, tipCategory: '' }, { tipCategory: 'water' }).tipCategory, null)
  assert.equal(pinFields({ ...body, ethicalNote: '  ', tipCategory: 'water' }).tipCategory, null)
  assert.throws(() => pinFields({ ...body, tipCategory: ['water'] }), error => error.status === 400)
  assert.throws(() => pinFields({ ...body, tipCategory: 'unknown' }), error => error.status === 400)
})

test('observation dates are explicit, validated and preserved by old editors', () => {
  const body = { title: 'Refill point', type: 'spot', ethicalNote: 'Ask about refills' }
  assert.equal(pinFields(body).observedOn, null)
  assert.equal(pinFields({ ...body, observedOn: '2024-02-29' }).observedOn, '2024-02-29')
  assert.equal(pinFields(body, { observedOn: '2024-02-29' }).observedOn, '2024-02-29')
  assert.equal(pinFields({ ...body, observedOn: '' }, { observedOn: '2024-02-29' }).observedOn, null)
  assert.throws(() => pinFields({ ...body, observedOn: '2025-02-29' }), error => error.status === 400)
  assert.throws(() => pinFields({ ...body, observedOn: '2999-01-01' }), error => error.status === 400)
})
